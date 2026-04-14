import inquirer from 'inquirer';
import chalk from 'chalk';
import { log } from '../utils/logger.js';
import { loadProjectConfig } from '../utils/config-store.js';

const PERMISSION_CHOICES = [
  { name: 'Camera', value: 'android.permission.CAMERA' },
  { name: 'Microphone', value: 'android.permission.RECORD_AUDIO' },
  { name: 'Location coarse', value: 'android.permission.ACCESS_COARSE_LOCATION' },
  { name: 'Location fine', value: 'android.permission.ACCESS_FINE_LOCATION' },
  { name: 'Push notifications', value: 'android.permission.POST_NOTIFICATIONS' },
  { name: 'Read storage', value: 'android.permission.READ_EXTERNAL_STORAGE' },
];

async function fullForm({ repo, saved }) {
  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'appName',
      message: 'App display name:',
      default: saved?.appName || repo.name,
    },
    {
      type: 'input',
      name: 'appId',
      message: 'Application ID (package name):',
      default:
        saved?.appId ||
        'com.' + repo.name.replace(/[^a-zA-Z0-9]/g, '.').toLowerCase(),
      validate: (v) =>
        /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(v)
          ? true
          : 'Must be like com.example.app (lowercase, dot-separated)',
    },
    {
      type: 'input',
      name: 'versionName',
      message: 'Version name:',
      default: saved?.versionName || '1.0.0',
      validate: (v) => (/^\d+\.\d+\.\d+$/.test(v) ? true : 'Format: X.Y.Z'),
    },
    {
      type: 'input',
      name: 'versionCode',
      message: 'Version code (integer):',
      default: String(saved ? saved.versionCode + 1 : 1),
      validate: (v) => (/^\d+$/.test(v) ? true : 'Must be a positive integer'),
    },
    {
      type: 'list',
      name: 'minSdk',
      message: 'Minimum Android SDK:',
      choices: [
        { name: 'API 24 (Android 7.0)', value: 24 },
        { name: 'API 26 (Android 8.0)', value: 26 },
        { name: 'API 29 (Android 10)', value: 29 },
      ],
      default: saved?.minSdk || 24,
    },
    {
      type: 'checkbox',
      name: 'permissions',
      message: 'Android permissions:',
      choices: PERMISSION_CHOICES.map((c) => ({
        ...c,
        checked: saved?.permissions?.includes(c.value) || false,
      })),
    },
  ]);
  return {
    appName: answers.appName,
    appId: answers.appId,
    versionName: answers.versionName,
    versionCode: parseInt(answers.versionCode, 10),
    minSdk: answers.minSdk,
    permissions: answers.permissions,
  };
}

function showSummary(cfg) {
  log.blank();
  log.info('Configuration summary:');
  log.dim('  App name:    ' + cfg.appName);
  log.dim('  Package:     ' + cfg.appId);
  log.dim('  Version:     ' + cfg.versionName + ' (' + cfg.versionCode + ')');
  log.dim('  Min SDK:     ' + cfg.minSdk);
  log.dim('  Permissions: ' + (cfg.permissions.length ? cfg.permissions.join(', ') : 'none'));
  log.blank();
}

export async function stepConfig({ repo, repoDir }) {
  log.step(2, 4, 'App configuration');

  const saved = await loadProjectConfig(repoDir);

  if (saved) {
    log.info('Found saved configuration:');
    log.dim('  App name: ' + saved.appName);
    log.dim('  Package:  ' + saved.appId);
    log.dim('  Version:  ' + saved.versionName + ' (' + saved.versionCode + ')');
    log.dim('  Saved at: ' + (saved.savedAt || 'unknown'));
    log.blank();

    const { mode } = await inquirer.prompt([
      {
        type: 'list',
        name: 'mode',
        message: 'What would you like to do?',
        choices: [
          { name: 'Use saved', value: 'use' },
          { name: 'Edit', value: 'edit' },
          { name: 'Start fresh', value: 'fresh' },
        ],
      },
    ]);

    if (mode === 'use') {
      const { bump } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'bump',
          message: 'Bump version code? (current: ' + saved.versionCode + ')',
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
            message: 'New version name:',
            default: saved.versionName,
            validate: (v) => (/^\d+\.\d+\.\d+$/.test(v) ? true : 'Format: X.Y.Z'),
          },
        ]);
        versionName = newName;
        versionCode = saved.versionCode + 1;
      }
      const cfg = {
        appName: saved.appName,
        appId: saved.appId,
        versionName,
        versionCode,
        minSdk: saved.minSdk,
        permissions: saved.permissions || [],
      };
      showSummary(cfg);
      return cfg;
    }

    if (mode === 'edit') {
      const cfg = await fullForm({ repo, saved });
      showSummary(cfg);
      const { ok } = await inquirer.prompt([
        { type: 'confirm', name: 'ok', message: 'Looks good?', default: true },
      ]);
      if (!ok) return stepConfig({ repo, repoDir });
      return cfg;
    }
  }

  const cfg = await fullForm({ repo, saved: null });
  showSummary(cfg);
  const { ok } = await inquirer.prompt([
    { type: 'confirm', name: 'ok', message: 'Looks good?', default: true },
  ]);
  if (!ok) return stepConfig({ repo, repoDir });
  return cfg;
}
