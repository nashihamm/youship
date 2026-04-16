#!/usr/bin/env node
import 'dotenv/config';
import inquirer from 'inquirer';
import chalk from 'chalk';
import path from 'path';
import os from 'os';
import fs from 'fs-extra';
import { log } from './src/utils/logger.js';
import { runEnvCheck } from './src/utils/env-check.js';
import { stepGithub } from './src/steps/step-github.js';
import { stepConfig } from './src/steps/step-config.js';
import { stepKeystore } from './src/steps/step-keystore.js';
import { stepIcon } from './src/steps/step-icon.js';
import { stepBuild } from './src/steps/step-build.js';
import { listSavedProjects, loadProjectConfig } from './src/utils/config-store.js';
import { discoverKeystores, loadPasswordsFromKeychain, keychainSupported } from './src/utils/keystore-store.js';

const args = process.argv.slice(2);
const showHelp = args.includes('--help') || args.includes('-h');
const showList = args.includes('--list') || args.includes('-l');
const doRebuild = args.includes('--rebuild') || args.includes('-r');

function printHelp() {
  log.banner();
  log.info('Usage:');
  log.dim('  shipdroid              Run the interactive build wizard');
  log.dim('  shipdroid --rebuild    Rebuild last project (skip wizard, just bump & build)');
  log.dim('  shipdroid --list       Show saved projects and last build');
  log.dim('  shipdroid --help       Show this help');
  log.blank();
  log.info('Environment variables:');
  log.dim('  GITHUB_TOKEN           GitHub token (fallback if gh CLI not installed)');
  log.dim('  DEBUG=1                Print full stack traces and command output');
  log.blank();
}

async function printList() {
  log.banner();
  log.info('Saved projects:');
  log.blank();
  const projects = await listSavedProjects();
  if (projects.length === 0) {
    log.dim('  (none yet — run shipdroid to create one)');
    return;
  }
  for (const p of projects) {
    console.log('  ' + chalk.bold.cyan(p.cfg.appName || p.dir));
    log.dim('    Package:    ' + (p.cfg.appId || 'n/a'));
    log.dim('    Version:    ' + (p.cfg.versionName || 'n/a') + ' (' + (p.cfg.versionCode || '?') + ')');
    log.dim('    Saved at:   ' + (p.cfg.savedAt || 'n/a'));
    log.dim('    Last build: ' + (p.lastBuild || '(no build yet)'));
    log.blank();
  }
}

async function rebuild() {
  log.banner();

  const projects = await listSavedProjects();
  if (projects.length === 0) {
    log.error('No saved projects. Run shipdroid first to set up a project.');
    process.exit(1);
  }

  let selected;
  if (projects.length === 1) {
    selected = projects[0];
    log.info('Rebuilding: ' + chalk.bold(selected.cfg.appName));
  } else {
    const { pick } = await inquirer.prompt([
      {
        type: 'list',
        name: 'pick',
        message: 'Which project to rebuild?',
        choices: projects.map((p) => ({
          name: (p.cfg.appName || p.dir) + chalk.dim(' (' + p.cfg.appId + ' v' + p.cfg.versionName + ')'),
          value: p,
          short: p.cfg.appName || p.dir,
        })),
      },
    ]);
    selected = pick;
  }

  const projectDir = path.join(os.homedir(), '.shipdroid', 'projects', selected.dir);
  const repoDir = path.join(projectDir, 'repo');

  if (!(await fs.pathExists(repoDir))) {
    log.error('Repo directory not found: ' + repoDir);
    log.dim('Run shipdroid (full wizard) to re-clone.');
    process.exit(1);
  }

  await runEnvCheck();

  // Pull latest
  const { pull } = await inquirer.prompt([
    { type: 'confirm', name: 'pull', message: 'Pull latest from GitHub?', default: true },
  ]);
  if (pull) {
    const { execa } = await import('execa');
    try {
      const branch = selected.cfg.defaultBranch || 'main';
      await execa('git', ['pull', 'origin', branch], { cwd: repoDir });
      log.ok('Pulled latest');
    } catch (e) {
      log.warn('git pull failed: ' + (e.shortMessage || e.message));
    }
  }

  // Bump version
  const saved = selected.cfg;
  const { bump } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'bump',
      message: 'Bump version? (current: ' + saved.versionName + ' code ' + saved.versionCode + ')',
      default: true,
    },
  ]);

  let versionName = saved.versionName;
  let versionCode = saved.versionCode;
  if (bump) {
    const { newName } = await inquirer.prompt([
      {
        type: 'input',
        name: 'newName',
        message: 'Version name:',
        default: saved.versionName,
        validate: (v) => (/^\d+\.\d+\.\d+$/.test(v) ? true : 'Format: X.Y.Z'),
      },
    ]);
    versionName = newName;
    versionCode = saved.versionCode + 1;
  }

  const config = {
    appName: saved.appName,
    appId: saved.appId,
    versionName,
    versionCode,
    minSdk: saved.minSdk || 24,
    permissions: saved.permissions || [],
  };

  // Resolve keystore
  const keystorePath = saved.keystorePath;
  const keyAlias = saved.keyAlias;
  if (!keystorePath || !(await fs.pathExists(keystorePath))) {
    log.error('Keystore not found at: ' + keystorePath);
    log.dim('Run shipdroid (full wizard) to re-configure keystore.');
    process.exit(1);
  }

  let keystorePassword, keyPassword;

  // Try Keychain
  if (keychainSupported()) {
    const keystores = await discoverKeystores();
    const entry = keystores.find((k) => k.path === keystorePath);
    if (entry?.id) {
      const kc = await loadPasswordsFromKeychain(entry.id);
      if (kc) {
        keystorePassword = kc.storePassword;
        keyPassword = kc.keyPassword;
        log.dim('Loaded keystore passwords from macOS Keychain');
      }
    }
  }

  if (!keystorePassword) {
    const pw = await inquirer.prompt([
      { type: 'password', name: 'storePassword', message: 'Keystore password:', mask: '*' },
      { type: 'password', name: 'keyPassword', message: 'Key password (Enter = same):', mask: '*' },
    ]);
    keystorePassword = pw.storePassword;
    keyPassword = pw.keyPassword || pw.storePassword;
  }

  const keystore = { keystorePath, keystorePassword, keyAlias, keyPassword };

  // Check for existing icons
  const iconDir = path.join(projectDir, 'icons');
  const hasIcons = await fs.pathExists(path.join(iconDir, 'mipmap-xxxhdpi'));

  log.blank();
  log.divider();
  log.info('Rebuild summary:');
  log.dim('  App:      ' + config.appName);
  log.dim('  Package:  ' + config.appId);
  log.dim('  Version:  ' + config.versionName + ' (' + config.versionCode + ')');
  log.dim('  Keystore: ' + keystorePath);
  log.dim('  Icons:    ' + (hasIcons ? 'custom' : 'default'));
  log.divider();
  log.blank();

  const { go } = await inquirer.prompt([
    { type: 'confirm', name: 'go', message: 'Start build?', default: true },
  ]);
  if (!go) {
    log.warn('Build cancelled.');
    return;
  }

  await stepBuild({
    repoDir,
    workDir: projectDir,
    config,
    keystore,
    iconDir: hasIcons ? iconDir : null,
  });
}

async function main() {
  if (showHelp) return printHelp();
  if (showList) return printList();
  if (doRebuild) return rebuild();

  log.banner();
  await runEnvCheck();

  const { repo, repoDir, workDir } = await stepGithub();
  const config = await stepConfig({ repo, repoDir });
  const keystore = await stepKeystore({ workDir, appId: config.appId });
  const { iconDir } = await stepIcon({ repoDir, workDir });

  log.blank();
  log.divider();
  log.info('Ready to build:');
  log.dim('  Repo:     ' + repo.fullName);
  log.dim('  App:      ' + config.appName);
  log.dim('  Package:  ' + config.appId);
  log.dim('  Version:  ' + config.versionName + ' (' + config.versionCode + ')');
  log.dim('  Keystore: ' + keystore.keystorePath);
  log.dim('  Icon:     ' + (iconDir ? 'custom' : 'default'));
  log.divider();
  log.blank();

  const { go } = await inquirer.prompt([
    { type: 'confirm', name: 'go', message: 'Start build?', default: true },
  ]);
  if (!go) {
    log.warn('Build cancelled.');
    return;
  }

  await stepBuild({ repoDir, workDir, config, keystore, iconDir });
}

main().catch((err) => {
  log.blank();
  log.error('Error: ' + (err?.message || String(err)));
  if (process.env.DEBUG === '1') {
    console.error(err);
  } else {
    log.dim('Run with DEBUG=1 for full stack trace.');
  }
  process.exit(1);
});
