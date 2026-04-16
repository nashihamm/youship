import inquirer from 'inquirer';
import fs from 'fs-extra';
import path from 'path';
import { execa } from 'execa';
import chalk from 'chalk';
import { log } from '../utils/logger.js';

const REQUIRED_ICONS = [
  { dir: 'mipmap-mdpi', size: 48 },
  { dir: 'mipmap-hdpi', size: 72 },
  { dir: 'mipmap-xhdpi', size: 96 },
  { dir: 'mipmap-xxhdpi', size: 144 },
  { dir: 'mipmap-xxxhdpi', size: 192 },
];

const PLAY_STORE_SIZE = 512;

async function hasSips() {
  try {
    await execa('sips', ['--help']);
    return true;
  } catch {
    return false;
  }
}

async function resizeWithSips(src, dest, size) {
  await execa('sips', ['-z', String(size), String(size), src, '--out', dest]);
}

async function getImageSize(filePath) {
  try {
    const { stdout } = await execa('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', filePath]);
    const w = stdout.match(/pixelWidth:\s*(\d+)/);
    const h = stdout.match(/pixelHeight:\s*(\d+)/);
    if (w && h) return { width: parseInt(w[1], 10), height: parseInt(h[1], 10) };
  } catch {}
  return null;
}

function findIconInProject(repoDir) {
  const candidates = [
    'public/icon-512.png',
    'public/icon.png',
    'public/app-icon.png',
    'public/logo512.png',
    'public/logo.png',
    'src/assets/icon.png',
    'src/assets/app-icon.png',
    'src/assets/logo.png',
    'assets/icon.png',
    'icon.png',
    'public/favicon-512.png',
    'public/pwa-512x512.png',
    'public/pwa-192x192.png',
  ];
  for (const c of candidates) {
    const full = path.join(repoDir, c);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

export async function stepIcon({ repoDir, workDir }) {
  log.blank();
  log.info('App icon');
  log.divider();

  const canResize = await hasSips();
  if (!canResize) {
    log.warn('sips not available (macOS only). Skipping icon generation.');
    log.dim('You can manually place icons in android/app/src/main/res/mipmap-*/');
    return { iconPath: null };
  }

  const found = findIconInProject(repoDir);
  let iconSource = null;

  const choices = [];
  if (found) {
    choices.push({
      name: 'Use detected icon: ' + chalk.dim(path.relative(repoDir, found)),
      value: 'detected',
    });
  }
  choices.push({ name: 'Provide custom icon path', value: 'custom' });
  choices.push({ name: 'Skip (use default Capacitor icon)', value: 'skip' });

  const { mode } = await inquirer.prompt([
    {
      type: 'list',
      name: 'mode',
      message: 'App icon (PNG, min 512x512 recommended):',
      choices,
    },
  ]);

  if (mode === 'skip') {
    log.warn('Using default icon. Play Store may reject apps with default icons.');
    return { iconPath: null };
  }

  if (mode === 'detected') {
    iconSource = found;
  } else {
    const { customPath } = await inquirer.prompt([
      {
        type: 'input',
        name: 'customPath',
        message: 'Path to your icon PNG (512x512 or larger):',
        validate: async (v) => {
          if (!(await fs.pathExists(v))) return 'File not found';
          if (!v.toLowerCase().endsWith('.png')) return 'Must be a PNG file';
          return true;
        },
      },
    ]);
    iconSource = customPath;
  }

  const dims = await getImageSize(iconSource);
  if (dims) {
    log.dim('Icon: ' + dims.width + 'x' + dims.height + 'px');
    if (dims.width < 512 || dims.height < 512) {
      log.warn('Icon is smaller than 512x512. Quality may be poor after scaling.');
    }
    if (dims.width !== dims.height) {
      log.warn('Icon is not square (' + dims.width + 'x' + dims.height + '). It will be stretched.');
    }
  }

  const iconDir = path.join(workDir, 'icons');
  await fs.ensureDir(iconDir);

  const playStoreIcon = path.join(iconDir, 'play-store-icon.png');
  await resizeWithSips(iconSource, playStoreIcon, PLAY_STORE_SIZE);
  log.ok('Play Store icon (512x512) -> ' + chalk.dim(playStoreIcon));

  for (const { dir, size } of REQUIRED_ICONS) {
    const outDir = path.join(iconDir, dir);
    await fs.ensureDir(outDir);
    await resizeWithSips(iconSource, path.join(outDir, 'ic_launcher.png'), size);
    await resizeWithSips(iconSource, path.join(outDir, 'ic_launcher_round.png'), size);
    await resizeWithSips(
      iconSource,
      path.join(outDir, 'ic_launcher_foreground.png'),
      size
    );
  }
  log.ok('Android launcher icons generated (mdpi -> xxxhdpi)');

  return { iconPath: iconSource, iconDir };
}

export async function applyIcons(androidDir, iconDir) {
  if (!iconDir) return;
  const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
  for (const { dir } of REQUIRED_ICONS) {
    const src = path.join(iconDir, dir);
    const dest = path.join(resDir, dir);
    if (!(await fs.pathExists(src))) continue;
    await fs.ensureDir(dest);
    const files = await fs.readdir(src);
    for (const f of files) {
      await fs.copy(path.join(src, f), path.join(dest, f), { overwrite: true });
    }
  }
  log.ok('Icons copied to android/app/src/main/res/');
}
