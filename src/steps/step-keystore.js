import inquirer from 'inquirer';
import { execa } from 'execa';
import fs from 'fs-extra';
import path from 'path';
import chalk from 'chalk';
import { log } from '../utils/logger.js';
import {
  ensureDirs,
  getKeystoresDir,
  discoverKeystores,
  registerKeystore,
  touchKeystore,
  savePasswordsToKeychain,
  loadPasswordsFromKeychain,
  verifyKeystorePassword,
  listAliases,
  keychainSupported,
} from '../utils/keystore-store.js';

function fmtDate(iso) {
  if (!iso) return 'unknown';
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return iso;
  }
}

function formatEntry(entry) {
  const parts = [];
  parts.push(chalk.bold(entry.label));
  if (entry.alias) parts.push(chalk.dim('alias=' + entry.alias));
  if (entry.appIds && entry.appIds.length) {
    parts.push(chalk.dim('apps=' + entry.appIds.length));
  }
  if (entry.lastUsedAt) parts.push(chalk.dim('last ' + fmtDate(entry.lastUsedAt)));
  if (entry.discovered) parts.push(chalk.yellow('(discovered)'));
  return parts.join('  ') + '\n     ' + chalk.dim(entry.path);
}

async function promptPasswords(defaults = {}) {
  return inquirer.prompt([
    {
      type: 'password',
      name: 'storePassword',
      message: 'Keystore password:',
      mask: '*',
      default: defaults.storePassword,
      validate: (v) => (v && v.length >= 6 ? true : 'Min 6 chars'),
    },
    {
      type: 'password',
      name: 'keyPassword',
      message: 'Key password (press Enter to use keystore password):',
      mask: '*',
      default: defaults.keyPassword,
    },
  ]);
}

async function useExistingKeystore({ appId }) {
  const entries = await discoverKeystores();

  const choices = [];
  for (const e of entries) choices.push({ name: formatEntry(e), value: e, short: e.label });
  choices.push(new inquirer.Separator());
  choices.push({ name: 'Browse for file...', value: '__browse__' });
  choices.push({ name: 'Cancel', value: '__cancel__' });

  if (entries.length === 0) {
    log.dim('No keystores found yet.');
  } else {
    log.info('Found ' + entries.length + ' keystore(s):');
  }

  const { selection } = await inquirer.prompt([
    {
      type: 'list',
      name: 'selection',
      message: 'Select a keystore:',
      choices,
      pageSize: 15,
    },
  ]);

  if (selection === '__cancel__') return null;

  let entry;
  if (selection === '__browse__') {
    const { keystorePath } = await inquirer.prompt([
      {
        type: 'input',
        name: 'keystorePath',
        message: 'Full path to .jks/.keystore file:',
        validate: async (v) => ((await fs.pathExists(v)) ? true : 'File does not exist'),
      },
    ]);
    entry = {
      id: null,
      label: path.basename(keystorePath, path.extname(keystorePath)),
      path: keystorePath,
      alias: null,
      discovered: true,
    };
  } else {
    entry = selection;
  }

  let storePassword;
  let keyPassword;

  if (entry.id) {
    const saved = await loadPasswordsFromKeychain(entry.id);
    if (saved) {
      log.dim('Loaded passwords from macOS Keychain.');
      storePassword = saved.storePassword;
      keyPassword = saved.keyPassword;
    }
  }

  if (!storePassword) {
    const pw = await promptPasswords();
    storePassword = pw.storePassword;
    keyPassword = pw.keyPassword || pw.storePassword;
  }

  log.dim('Verifying keystore password...');
  let aliases = await listAliases(entry.path, storePassword);
  if (aliases.length === 0) {
    log.error('Could not read keystore — password wrong, or not a valid keystore.');
    const { retry } = await inquirer.prompt([
      { type: 'confirm', name: 'retry', message: 'Re-enter passwords?', default: true },
    ]);
    if (!retry) return null;
    const pw = await promptPasswords();
    storePassword = pw.storePassword;
    keyPassword = pw.keyPassword || pw.storePassword;
    aliases = await listAliases(entry.path, storePassword);
    if (aliases.length === 0) {
      log.error('Still cannot read keystore. Aborting.');
      return null;
    }
  }

  let keyAlias;
  if (entry.alias && aliases.includes(entry.alias)) {
    keyAlias = entry.alias;
  } else if (aliases.length === 1) {
    keyAlias = aliases[0];
    log.dim('Using alias: ' + keyAlias);
  } else {
    const { a } = await inquirer.prompt([
      {
        type: 'list',
        name: 'a',
        message: 'Select key alias:',
        choices: aliases,
      },
    ]);
    keyAlias = a;
  }

  const registered = await registerKeystore({
    keystorePath: entry.path,
    alias: keyAlias,
    label: entry.label,
    appId,
  });

  if (keychainSupported() && !(await loadPasswordsFromKeychain(registered.id))) {
    const { saveKc } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'saveKc',
        message: 'Save passwords to macOS Keychain for next build? (recommended)',
        default: true,
      },
    ]);
    if (saveKc) {
      const ok = await savePasswordsToKeychain(registered.id, {
        storePassword,
        keyPassword,
      });
      if (ok) log.success('Passwords saved to macOS Keychain.');
      else log.warn('Could not save to Keychain — will prompt again next build.');
    }
  }

  await touchKeystore(registered.id, appId);

  return {
    keystorePath: entry.path,
    keystorePassword: storePassword,
    keyAlias,
    keyPassword,
  };
}

async function generateNewKeystore({ appId }) {
  const dir = getKeystoresDir();
  await fs.ensureDir(dir);

  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'label',
      message: 'Label for this keystore (used as filename):',
      default: appId,
      validate: (v) => (/^[a-zA-Z0-9._-]+$/.test(v) ? true : 'Use letters, digits, dot, dash, underscore'),
    },
    { type: 'input', name: 'keyAlias', message: 'Key alias:', default: 'upload-key' },
    {
      type: 'password',
      name: 'storePassword',
      message: 'Keystore password (min 6):',
      mask: '*',
      validate: (v) => (v && v.length >= 6 ? true : 'Min 6 chars'),
    },
    {
      type: 'password',
      name: 'confirmStore',
      message: 'Confirm keystore password:',
      mask: '*',
      validate: function (v) {
        if (v !== this.answers.storePassword) return 'Passwords do not match';
        return true;
      },
    },
    {
      type: 'confirm',
      name: 'sameKey',
      message: 'Use same password for the key? (recommended — simpler)',
      default: true,
    },
    {
      type: 'password',
      name: 'keyPassword',
      message: 'Key password (min 6):',
      mask: '*',
      when: (a) => !a.sameKey,
      validate: (v) => (v && v.length >= 6 ? true : 'Min 6 chars'),
    },
    { type: 'input', name: 'dname', message: 'Your name / organization:', default: 'Developer' },
  ]);

  const keystorePath = path.join(dir, answers.label + '.jks');

  if (await fs.pathExists(keystorePath)) {
    const { overwrite } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'overwrite',
        message: keystorePath + ' already exists. Overwrite?',
        default: false,
      },
    ]);
    if (!overwrite) {
      log.warn('Aborted. Choose a different label or pick "Use existing keystore".');
      return null;
    }
    await fs.remove(keystorePath);
  }

  const keyPassword = answers.sameKey ? answers.storePassword : answers.keyPassword;
  const dname =
    'CN=' + answers.dname +
    ', OU=Mobile, O=' + answers.dname +
    ', L=City, S=State, C=US';

  try {
    log.info('Generating keystore with keytool...');
    await execa('keytool', [
      '-genkeypair', '-v',
      '-keystore', keystorePath,
      '-alias', answers.keyAlias,
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-storepass', answers.storePassword,
      '-keypass', keyPassword,
      '-dname', dname,
    ]);
    try { await fs.chmod(keystorePath, 0o600); } catch {}
    log.success('Keystore created: ' + keystorePath);
  } catch (e) {
    log.error('keytool failed: ' + (e.shortMessage || e.message));
    log.dim('Make sure Java JDK is installed (not just JRE).');
    throw e;
  }

  const registered = await registerKeystore({
    keystorePath,
    alias: answers.keyAlias,
    label: answers.label,
    appId,
  });

  if (keychainSupported()) {
    const { saveKc } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'saveKc',
        message: 'Save passwords to macOS Keychain? (recommended — never written to disk)',
        default: true,
      },
    ]);
    if (saveKc) {
      const ok = await savePasswordsToKeychain(registered.id, {
        storePassword: answers.storePassword,
        keyPassword,
      });
      if (ok) log.success('Passwords saved to macOS Keychain.');
      else log.warn('Could not save to Keychain.');
    }
  }

  log.blank();
  log.warn('BACK UP THIS KEYSTORE NOW: ' + keystorePath);
  log.dim('Losing it means you cannot update this app on Play Store.');
  log.blank();

  return {
    keystorePath,
    keystorePassword: answers.storePassword,
    keyAlias: answers.keyAlias,
    keyPassword,
  };
}

export async function stepKeystore({ workDir, appId }) {
  log.step(3, 4, 'Signing keystore');
  log.warn('IMPORTANT: Keep your keystore safe. Losing it means you cannot update your app.');
  log.blank();

  await ensureDirs();

  const existing = await discoverKeystores();

  const choices = [];
  if (existing.length > 0) {
    choices.push({
      name: 'Use existing keystore (' + existing.length + ' found)',
      value: 'existing',
    });
  } else {
    choices.push({ name: 'Use existing keystore (browse for file)', value: 'existing' });
  }
  choices.push({ name: 'Generate new keystore', value: 'new' });

  const { mode } = await inquirer.prompt([
    { type: 'list', name: 'mode', message: 'Keystore:', choices, default: existing.length > 0 ? 'existing' : 'new' },
  ]);

  let result = null;
  if (mode === 'existing') {
    result = await useExistingKeystore({ appId });
    if (!result) {
      const { fallback } = await inquirer.prompt([
        { type: 'confirm', name: 'fallback', message: 'Generate a new keystore instead?', default: true },
      ]);
      if (fallback) result = await generateNewKeystore({ appId });
    }
  } else {
    result = await generateNewKeystore({ appId });
  }

  if (!result) throw new Error('No keystore selected');
  return result;
}
