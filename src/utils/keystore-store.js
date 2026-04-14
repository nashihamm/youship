import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execa } from 'execa';

const HOME = os.homedir();
const SHIPDROID_DIR = path.join(HOME, '.shipdroid');
const KEYSTORES_DIR = path.join(SHIPDROID_DIR, 'keystores');
const PROJECTS_DIR = path.join(SHIPDROID_DIR, 'projects');
const REGISTRY_FILE = path.join(SHIPDROID_DIR, 'keystores.json');
const KEYCHAIN_SERVICE = 'shipdroid';
const IS_MAC = process.platform === 'darwin';

export function getKeystoresDir() {
  return KEYSTORES_DIR;
}

export async function ensureDirs() {
  await fs.ensureDir(KEYSTORES_DIR);
  await fs.ensureDir(SHIPDROID_DIR);
}

export async function loadRegistry() {
  if (!(await fs.pathExists(REGISTRY_FILE))) return { keystores: [] };
  try {
    const data = await fs.readJson(REGISTRY_FILE);
    if (!data.keystores) data.keystores = [];
    return data;
  } catch {
    return { keystores: [] };
  }
}

export async function saveRegistry(data) {
  await fs.ensureDir(SHIPDROID_DIR);
  await fs.writeJson(REGISTRY_FILE, data, { spaces: 2 });
  try {
    await fs.chmod(REGISTRY_FILE, 0o600);
  } catch {}
}

function makeId() {
  return crypto.randomBytes(6).toString('hex');
}

export async function registerKeystore({ keystorePath, alias, label, appId }) {
  const reg = await loadRegistry();
  const existing = reg.keystores.find((k) => k.path === keystorePath && k.alias === alias);
  if (existing) {
    existing.lastUsedAt = new Date().toISOString();
    if (appId && !existing.appIds.includes(appId)) existing.appIds.push(appId);
    if (label) existing.label = label;
    await saveRegistry(reg);
    return existing;
  }
  const entry = {
    id: makeId(),
    label: label || path.basename(keystorePath, path.extname(keystorePath)),
    path: keystorePath,
    alias,
    appIds: appId ? [appId] : [],
    createdAt: new Date().toISOString(),
    lastUsedAt: new Date().toISOString(),
  };
  reg.keystores.push(entry);
  await saveRegistry(reg);
  return entry;
}

export async function touchKeystore(id, appId) {
  const reg = await loadRegistry();
  const entry = reg.keystores.find((k) => k.id === id);
  if (!entry) return;
  entry.lastUsedAt = new Date().toISOString();
  if (appId && !entry.appIds.includes(appId)) entry.appIds.push(appId);
  await saveRegistry(reg);
}

export async function discoverKeystores() {
  const reg = await loadRegistry();
  const byPath = new Map();
  for (const k of reg.keystores) {
    if (await fs.pathExists(k.path)) byPath.set(k.path, k);
  }

  const scanDirs = [KEYSTORES_DIR];
  if (await fs.pathExists(PROJECTS_DIR)) {
    const projects = await fs.readdir(PROJECTS_DIR);
    for (const p of projects) {
      scanDirs.push(path.join(PROJECTS_DIR, p, 'keystore'));
    }
  }

  for (const dir of scanDirs) {
    if (!(await fs.pathExists(dir))) continue;
    let files;
    try {
      files = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const f of files) {
      if (!/\.(jks|keystore)$/i.test(f)) continue;
      const full = path.join(dir, f);
      if (byPath.has(full)) continue;
      byPath.set(full, {
        id: null,
        label: path.basename(f, path.extname(f)) + ' (discovered)',
        path: full,
        alias: null,
        appIds: [],
        createdAt: null,
        lastUsedAt: null,
        discovered: true,
      });
    }
  }

  return Array.from(byPath.values()).sort((a, b) => {
    const aT = a.lastUsedAt || a.createdAt || '';
    const bT = b.lastUsedAt || b.createdAt || '';
    return bT.localeCompare(aT);
  });
}

function keychainAccount(entryId, which) {
  return entryId + ':' + which;
}

export async function savePasswordsToKeychain(entryId, { storePassword, keyPassword }) {
  if (!IS_MAC) return false;
  try {
    await execa('security', [
      'add-generic-password',
      '-a', keychainAccount(entryId, 'store'),
      '-s', KEYCHAIN_SERVICE,
      '-w', storePassword,
      '-U',
    ]);
    await execa('security', [
      'add-generic-password',
      '-a', keychainAccount(entryId, 'key'),
      '-s', KEYCHAIN_SERVICE,
      '-w', keyPassword,
      '-U',
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function loadPasswordsFromKeychain(entryId) {
  if (!IS_MAC || !entryId) return null;
  try {
    const store = await execa('security', [
      'find-generic-password',
      '-a', keychainAccount(entryId, 'store'),
      '-s', KEYCHAIN_SERVICE,
      '-w',
    ]);
    const key = await execa('security', [
      'find-generic-password',
      '-a', keychainAccount(entryId, 'key'),
      '-s', KEYCHAIN_SERVICE,
      '-w',
    ]);
    return {
      storePassword: store.stdout.trim(),
      keyPassword: key.stdout.trim(),
    };
  } catch {
    return null;
  }
}

export async function deletePasswordsFromKeychain(entryId) {
  if (!IS_MAC || !entryId) return;
  for (const which of ['store', 'key']) {
    try {
      await execa('security', [
        'delete-generic-password',
        '-a', keychainAccount(entryId, which),
        '-s', KEYCHAIN_SERVICE,
      ]);
    } catch {}
  }
}

export async function verifyKeystorePassword(keystorePath, alias, storePassword) {
  try {
    const result = await execa('keytool', [
      '-list',
      '-keystore', keystorePath,
      '-alias', alias,
      '-storepass', storePassword,
    ]);
    return { ok: true, output: result.stdout };
  } catch (e) {
    const msg = String(e.stderr || e.stdout || e.message || '');
    if (/does not exist/i.test(msg) && /alias/i.test(msg)) {
      return { ok: false, stage: 'alias', error: msg };
    }
    return { ok: false, stage: 'store', error: msg };
  }
}

export async function listAliases(keystorePath, storePassword) {
  try {
    const { stdout } = await execa('keytool', [
      '-list',
      '-keystore', keystorePath,
      '-storepass', storePassword,
    ]);
    const aliases = [];
    for (const line of stdout.split('\n')) {
      const m = line.match(/^([^,]+),\s*.*,\s*(?:PrivateKeyEntry|TrustedCertEntry)/);
      if (m) aliases.push(m[1].trim());
    }
    return aliases;
  } catch {
    return [];
  }
}

export function keychainSupported() {
  return IS_MAC;
}
