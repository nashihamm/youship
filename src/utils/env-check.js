import { execa } from 'execa';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { log } from './logger.js';

async function checkNode() {
  try {
    const { stdout } = await execa('node', ['--version']);
    const major = parseInt(stdout.replace(/^v/, '').split('.')[0], 10);
    return { ok: major >= 18, version: stdout, name: 'Node.js >= 18' };
  } catch {
    return { ok: false, version: 'not found', name: 'Node.js >= 18' };
  }
}

async function checkJava() {
  try {
    const result = await execa('java', ['-version']);
    const output = (result.stderr || '') + (result.stdout || '');
    const match = output.match(/version "(\d+)(?:\.(\d+))?/);
    let major = 0;
    if (match) {
      major = parseInt(match[1], 10);
      if (major === 1 && match[2]) major = parseInt(match[2], 10);
    }
    const first = output.split('\n')[0] || 'unknown';
    return { ok: major >= 17, version: first.trim(), name: 'Java JDK >= 17' };
  } catch {
    return { ok: false, version: 'not found', name: 'Java JDK >= 17' };
  }
}

async function checkAndroid() {
  const home = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!home) {
    return { ok: false, version: 'ANDROID_HOME not set', name: 'Android SDK' };
  }
  try {
    const { stdout } = await execa('adb', ['--version']);
    const first = stdout.split('\n')[0] || 'adb ok';
    return { ok: true, version: first.trim() + ' (' + home + ')', name: 'Android SDK' };
  } catch {
    return { ok: false, version: 'adb not runnable', name: 'Android SDK' };
  }
}

async function checkGit() {
  try {
    const { stdout } = await execa('git', ['--version']);
    return { ok: true, version: stdout.trim(), name: 'Git' };
  } catch {
    return { ok: false, version: 'not found', name: 'Git' };
  }
}

const FIXES = {
  'Java JDK >= 17': 'brew install openjdk@17',
  'Android SDK':
    'Install Android Studio -> SDK Manager, then: export ANDROID_HOME=$HOME/Library/Android/sdk',
  Git: 'brew install git',
  'Node.js >= 18': 'Install Node 18+ from https://nodejs.org',
};

export async function runEnvCheck() {
  log.step(0, 4, 'Environment check');
  const checks = await Promise.all([checkNode(), checkJava(), checkAndroid(), checkGit()]);

  for (const c of checks) {
    const tag = c.ok ? chalk.green('[ok]') : chalk.red('[!!]');
    console.log('  ' + tag + ' ' + c.name.padEnd(18) + ' ' + chalk.dim(c.version));
  }

  const failing = checks.filter((c) => !c.ok);
  if (failing.length > 0) {
    log.blank();
    log.warn('Some requirements are missing:');
    for (const f of failing) {
      log.dim('  - ' + f.name + ': ' + (FIXES[f.name] || ''));
    }
    log.blank();
    const { cont } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'cont',
        message: 'Continue anyway? (builds will fail)',
        default: false,
      },
    ]);
    if (!cont) process.exit(1);
  }
}
