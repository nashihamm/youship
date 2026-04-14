#!/usr/bin/env node
import 'dotenv/config';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { log } from './src/utils/logger.js';
import { runEnvCheck } from './src/utils/env-check.js';
import { stepGithub } from './src/steps/step-github.js';
import { stepConfig } from './src/steps/step-config.js';
import { stepKeystore } from './src/steps/step-keystore.js';
import { stepBuild } from './src/steps/step-build.js';
import { listSavedProjects } from './src/utils/config-store.js';

const args = process.argv.slice(2);
const showHelp = args.includes('--help') || args.includes('-h');
const showList = args.includes('--list') || args.includes('-l');

function printHelp() {
  log.banner();
  log.info('Usage:');
  log.dim('  shipdroid           Run the interactive build wizard');
  log.dim('  shipdroid --list    Show saved projects and last build');
  log.dim('  shipdroid --help    Show this help');
  log.blank();
  log.info('Environment variables:');
  log.dim('  GITHUB_TOKEN        GitHub token (fallback if gh CLI not installed)');
  log.dim('  DEBUG=1             Print full stack traces and command output');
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

async function main() {
  if (showHelp) return printHelp();
  if (showList) return printList();

  log.banner();
  await runEnvCheck();

  const { repo, repoDir, workDir } = await stepGithub();
  const config = await stepConfig({ repo, repoDir });
  const keystore = await stepKeystore({ workDir, appId: config.appId });

  log.blank();
  log.divider();
  log.info('Ready to build:');
  log.dim('  Repo:     ' + repo.fullName);
  log.dim('  App:      ' + config.appName);
  log.dim('  Package:  ' + config.appId);
  log.dim('  Version:  ' + config.versionName + ' (' + config.versionCode + ')');
  log.dim('  Keystore: ' + keystore.keystorePath);
  log.divider();
  log.blank();

  const { go } = await inquirer.prompt([
    { type: 'confirm', name: 'go', message: 'Start build?', default: true },
  ]);
  if (!go) {
    log.warn('Build cancelled.');
    return;
  }

  await stepBuild({ repoDir, workDir, config, keystore });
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
