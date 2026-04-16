import { execa } from 'execa';
import inquirer from 'inquirer';
import chalk from 'chalk';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { Octokit } from '@octokit/rest';
import { log } from '../utils/logger.js';
import { loadGlobalConfig, saveGlobalConfig } from '../utils/config-store.js';
import {
  savePasswordsToKeychain,
  loadPasswordsFromKeychain,
  keychainSupported,
} from '../utils/keystore-store.js';

const GH_TOKEN_KEYCHAIN_ID = 'github-token';

async function spin(label, fn) {
  process.stdout.write('  ' + chalk.cyan('… ' + label));
  try {
    const result = await fn();
    process.stdout.write('\r');
    console.log('  ' + chalk.green('ok ') + label + '           ');
    return result;
  } catch (e) {
    process.stdout.write('\r');
    console.log('  ' + chalk.red('!! ') + label + '           ');
    throw e;
  }
}

async function validateToken(token) {
  try {
    const octo = new Octokit({ auth: token });
    await octo.users.getAuthenticated();
    return true;
  } catch {
    return false;
  }
}

async function getToken() {
  try {
    const { stdout } = await execa('gh', ['auth', 'token']);
    if (stdout && stdout.trim()) return stdout.trim();
  } catch {}
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;

  // Try macOS Keychain first
  if (keychainSupported()) {
    const saved = await loadPasswordsFromKeychain(GH_TOKEN_KEYCHAIN_ID);
    if (saved?.storePassword) {
      if (await validateToken(saved.storePassword)) {
        log.dim('Using GitHub token from macOS Keychain');
        return saved.storePassword;
      }
      log.warn('Saved GitHub token is invalid or expired — asking for a new one.');
    }
  }

  // Migrate legacy plain-text token from config.json to Keychain
  const global = await loadGlobalConfig();
  if (global.githubToken) {
    if (await validateToken(global.githubToken)) {
      log.dim('Migrating GitHub token from config.json to macOS Keychain...');
      if (keychainSupported()) {
        await savePasswordsToKeychain(GH_TOKEN_KEYCHAIN_ID, {
          storePassword: global.githubToken,
          keyPassword: 'unused',
        });
        delete global.githubToken;
        await saveGlobalConfig(global);
        log.success('Token moved to Keychain. Removed from config.json.');
      }
      return global.githubToken || (await loadPasswordsFromKeychain(GH_TOKEN_KEYCHAIN_ID))?.storePassword;
    }
    log.warn('Saved GitHub token is invalid or expired — removing it.');
    delete global.githubToken;
    await saveGlobalConfig(global);
  }

  log.dim('Create a token at: https://github.com/settings/tokens (scope: repo)');
  const { token } = await inquirer.prompt([
    {
      type: 'password',
      name: 'token',
      message: 'Paste your GitHub personal access token:',
      mask: '*',
      validate: (v) => (v && v.length > 10 ? true : 'Token looks too short'),
    },
  ]);

  if (keychainSupported()) {
    const { remember } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'remember',
        message: 'Save this token to macOS Keychain for next time?',
        default: true,
      },
    ]);
    if (remember) {
      const ok = await savePasswordsToKeychain(GH_TOKEN_KEYCHAIN_ID, {
        storePassword: token,
        keyPassword: 'unused',
      });
      if (ok) log.success('Token saved to macOS Keychain.');
      else log.warn('Could not save to Keychain.');
    }
  } else {
    const { remember } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'remember',
        message: 'Save this token to ~/.shipdroid/config.json? (plaintext)',
        default: false,
      },
    ]);
    if (remember) {
      await saveGlobalConfig({ ...global, githubToken: token });
      log.dim('Token saved to config.json.');
    }
  }

  return token;
}

function fmtDate(iso) {
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

async function showCommits(cwd) {
  try {
    const { stdout } = await execa('git', ['log', '--oneline', '-5'], { cwd });
    log.dim('Last 5 commits:');
    stdout.split('\n').forEach((l) => log.dim('  ' + l));
  } catch {}
}

export async function stepGithub() {
  log.step(1, 4, 'GitHub repository');

  const token = await getToken();
  const octokit = new Octokit({ auth: token });

  const repos = await spin('Fetching your repos', async () => {
    const { data } = await octokit.repos.listForAuthenticatedUser({
      sort: 'updated',
      per_page: 50,
      type: 'all',
    });
    return data;
  });

  const choices = repos.map((r) => {
    const topics = r.topics || [];
    const isLovable =
      /lovable/i.test(r.name) ||
      /lovable/i.test(r.description || '') ||
      topics.some((t) => /lovable/i.test(t));
    const prefix = isLovable ? chalk.green('[Lovable] ') : '';
    const name = prefix + r.full_name;
    const updated = chalk.dim(' ' + fmtDate(r.updated_at));
    return {
      name: name + updated,
      value: r,
      short: r.full_name,
    };
  });

  const { repo } = await inquirer.prompt([
    {
      type: 'list',
      name: 'repo',
      message: 'Select a repository:',
      choices,
      pageSize: 15,
    },
  ]);

  const repoName = repo.name;
  const workDir = path.join(os.homedir(), '.shipdroid', 'projects', repoName);
  const repoDir = path.join(workDir, 'repo');
  await fs.ensureDir(workDir);

  const hasGit = await fs.pathExists(path.join(repoDir, '.git'));

  if (hasGit) {
    const { action } = await inquirer.prompt([
      {
        type: 'list',
        name: 'action',
        message: 'Repository already cloned. What would you like to do?',
        choices: [
          { name: 'Pull latest', value: 'pull' },
          { name: 'Re-clone', value: 'reclone' },
          { name: 'Use as-is', value: 'asis' },
        ],
      },
    ]);
    if (action === 'pull') {
      await spin('git pull origin ' + repo.default_branch, () =>
        execa('git', ['pull', 'origin', repo.default_branch], { cwd: repoDir })
      );
      await showCommits(repoDir);
    } else if (action === 'reclone') {
      await spin('Removing existing clone', () => fs.remove(repoDir));
      const cloneUrl = repo.clone_url.replace('https://', 'https://' + token + '@');
      await spin('Cloning ' + repo.full_name, () =>
        execa('git', ['clone', cloneUrl, repoDir])
      );
      await showCommits(repoDir);
    } else {
      log.dim('Using existing clone as-is.');
    }
  } else {
    const cloneUrl = repo.clone_url.replace('https://', 'https://' + token + '@');
    await spin('Cloning ' + repo.full_name, () =>
      execa('git', ['clone', cloneUrl, repoDir])
    );
    await showCommits(repoDir);
  }

  return {
    repo: {
      name: repo.name,
      fullName: repo.full_name,
      cloneUrl: repo.clone_url,
      defaultBranch: repo.default_branch,
    },
    repoDir,
    workDir,
    token,
  };
}
