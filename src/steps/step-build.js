import { execa } from 'execa';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import chalk from 'chalk';
import { log } from '../utils/logger.js';
import { saveProjectConfig } from '../utils/config-store.js';
import { parseGradleError } from '../utils/gradle-errors.js';
import { applyIcons } from './step-icon.js';

const CAP_VERSION = '8.1.0';

let CURRENT_LOG_FILE = null;

function setLogFile(p) {
  CURRENT_LOG_FILE = p;
}

async function appendLog(label, text) {
  if (!CURRENT_LOG_FILE) return;
  try {
    await fs.appendFile(
      CURRENT_LOG_FILE,
      '\n==== ' + label + ' @ ' + new Date().toISOString() + ' ====\n' + text + '\n'
    );
  } catch {}
}

async function run(label, cmd, args, opts = {}) {
  const { stream = false, ...execOpts } = opts;
  console.log('  ' + chalk.cyan('>> ' + label));

  const debug = process.env.DEBUG === '1';
  const shouldStream = stream || debug;

  try {
    const child = execa(cmd, args, { all: true, ...execOpts });
    let captured = '';
    if (child.all) {
      child.all.on('data', (chunk) => {
        const text = chunk.toString();
        captured += text;
        if (shouldStream) {
          process.stdout.write(
            text
              .split('\n')
              .map((l, i, arr) => (l && i < arr.length - 1 ? chalk.dim('     ' + l) : l))
              .join('\n')
          );
        }
      });
    }
    const result = await child;
    await appendLog(label + ' [ok]', captured || result.all || '');
    console.log('  ' + chalk.green('ok ' + label));
    return result;
  } catch (e) {
    const output = e.all || e.stderr || e.stdout || '';
    await appendLog(label + ' [FAILED]', String(output));
    console.log('  ' + chalk.red('!! ' + label));

    const parsed = parseGradleError(output);
    if (parsed) {
      log.error(parsed.message);
      log.dim('Fix: ' + parsed.fix);
      log.blank();
    }

    const lines = String(output).split('\n').filter((l) => l.length > 0);
    const tail = lines.slice(-30);
    if (tail.length > 0) {
      log.dim('── last ' + tail.length + ' lines of output ──');
      for (const l of tail) console.log(chalk.dim('     ' + l));
      log.dim('────────────────────────────');
    }

    if (CURRENT_LOG_FILE) {
      log.dim('Full log: ' + CURRENT_LOG_FILE);
    }
    if (!debug) {
      log.dim('Re-run with DEBUG=1 shipdroid to stream output live.');
    }

    throw new Error('Step failed: ' + label);
  }
}

async function ensureLocalProperties(androidDir) {
  const file = path.join(androidDir, 'local.properties');
  if (await fs.pathExists(file)) return;
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) return;
  await fs.writeFile(file, 'sdk.dir=' + sdk + '\n');
  log.dim('Wrote android/local.properties (sdk.dir=' + sdk + ')');
}

function detectJavaHome() {
  if (process.env.JAVA_HOME) return process.env.JAVA_HOME;
  const candidates = [
    '/opt/homebrew/opt/openjdk@17',
    '/usr/local/opt/openjdk@17',
    '/opt/homebrew/opt/openjdk@21',
    '/usr/local/opt/openjdk@21',
    '/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home',
    '/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home',
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(path.join(c, 'bin', 'java'))) return c;
    } catch {}
  }
  return null;
}

async function detectWebDir(repoDir) {
  for (const name of ['vite.config.ts', 'vite.config.js']) {
    const p = path.join(repoDir, name);
    if (await fs.pathExists(p)) {
      const content = await fs.readFile(p, 'utf8');
      const m = content.match(/outDir\s*:\s*['"]([^'"]+)['"]/);
      if (m) return m[1];
    }
  }
  return 'dist';
}

async function writeCapacitorConfig(repoDir, { appId, appName, webDir }) {
  const hasTs = await fs.pathExists(path.join(repoDir, 'tsconfig.json'));
  if (hasTs) {
    const tsContent =
      "import type { CapacitorConfig } from '@capacitor/cli';\n\n" +
      'const config: CapacitorConfig = {\n' +
      "  appId: '" + appId + "',\n" +
      "  appName: '" + appName.replace(/'/g, "\\'") + "',\n" +
      "  webDir: '" + webDir + "',\n" +
      '  server: {\n' +
      "    androidScheme: 'https'\n" +
      '  }\n' +
      '};\n\n' +
      'export default config;\n';
    await fs.writeFile(path.join(repoDir, 'capacitor.config.ts'), tsContent);
  } else {
    const jsContent =
      'module.exports = {\n' +
      "  appId: '" + appId + "',\n" +
      "  appName: '" + appName.replace(/'/g, "\\'") + "',\n" +
      "  webDir: '" + webDir + "',\n" +
      '  server: {\n' +
      "    androidScheme: 'https'\n" +
      '  }\n' +
      '};\n';
    await fs.writeFile(path.join(repoDir, 'capacitor.config.js'), jsContent);
  }
}

const MARK_LOADER_START = '// shipdroid:keystoreProps:start';
const MARK_LOADER_END = '// shipdroid:keystoreProps:end';
const MARK_SIGNING_START = '// shipdroid:signingConfigs:start';
const MARK_SIGNING_END = '// shipdroid:signingConfigs:end';
const MARK_SIGNREF = '// shipdroid:signingConfigRef';

function stripMarked(content) {
  const pairs = [
    [MARK_LOADER_START, MARK_LOADER_END],
    [MARK_SIGNING_START, MARK_SIGNING_END],
  ];
  for (const [start, end] of pairs) {
    const re = new RegExp(
      start.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
        '[\\s\\S]*?' +
        end.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
        '\\n?',
      'g'
    );
    content = content.replace(re, '');
  }
  const refLine = new RegExp(
    '^\\s*signingConfig\\s+signingConfigs\\.release\\s*' +
      MARK_SIGNREF.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '\\s*$\\n?',
    'gm'
  );
  content = content.replace(refLine, '');
  return content;
}

async function patchBuildGradle(gradleFile, { versionCode, versionName, minSdk }) {
  let content = await fs.readFile(gradleFile, 'utf8');

  content = stripMarked(content);

  content = content.replace(/versionCode\s+\d+/, 'versionCode ' + versionCode);
  content = content.replace(/versionName\s+"[^"]*"/, 'versionName "' + versionName + '"');
  content = content.replace(/minSdkVersion\s+\d+/, 'minSdkVersion ' + minSdk);

  const loaderBlock =
    MARK_LOADER_START + '\n' +
    'def keystorePropertiesFile = rootProject.file("key.properties")\n' +
    'def keystoreProperties = new Properties()\n' +
    'if (keystorePropertiesFile.exists()) {\n' +
    '    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))\n' +
    '}\n' +
    MARK_LOADER_END + '\n\n';
  content = loaderBlock + content;

  const signingReplacement =
    MARK_SIGNING_START + '\n' +
    '    signingConfigs {\n' +
    '        release {\n' +
    "            keyAlias keystoreProperties['keyAlias']\n" +
    "            keyPassword keystoreProperties['keyPassword']\n" +
    "            storeFile keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null\n" +
    "            storePassword keystoreProperties['storePassword']\n" +
    '        }\n' +
    '    }\n' +
    MARK_SIGNING_END + '\n' +
    '    buildTypes {\n' +
    '        release {\n' +
    '            signingConfig signingConfigs.release ' + MARK_SIGNREF;

  const buildTypesRe = /buildTypes\s*\{\s*release\s*\{/;
  if (buildTypesRe.test(content)) {
    content = content.replace(buildTypesRe, signingReplacement);
  } else {
    throw new Error(
      'Could not find buildTypes { release { } in build.gradle — file may have an unexpected structure.'
    );
  }

  await fs.writeFile(gradleFile, content);
}

async function patchManifest(manifestFile, permissions) {
  if (!permissions || permissions.length === 0) return;
  if (!(await fs.pathExists(manifestFile))) return;
  let content = await fs.readFile(manifestFile, 'utf8');
  const additions = [];
  for (const perm of permissions) {
    if (!content.includes('android:name="' + perm + '"')) {
      additions.push('    <uses-permission android:name="' + perm + '" />');
    }
  }
  if (additions.length === 0) return;
  content = content.replace(
    /(\s*)<application/,
    '\n' + additions.join('\n') + '\n$1<application'
  );
  await fs.writeFile(manifestFile, content);
}

async function hasDep(repoDir, depName) {
  try {
    const pkg = await fs.readJson(path.join(repoDir, 'package.json'));
    return !!(
      (pkg.dependencies && pkg.dependencies[depName]) ||
      (pkg.devDependencies && pkg.devDependencies[depName])
    );
  } catch {
    return false;
  }
}

export async function stepBuild({ repoDir, workDir, config, keystore, iconDir }) {
  log.step(4, 4, 'Build Android AAB');

  const logsDir = path.join(workDir, 'logs');
  await fs.ensureDir(logsDir);
  const logFile = path.join(
    logsDir,
    'build-' + new Date().toISOString().replace(/[:.]/g, '-') + '.log'
  );
  await fs.writeFile(logFile, 'ShipDroid build log\n');
  setLogFile(logFile);
  log.dim('Build log: ' + logFile);

  const javaHome = detectJavaHome();
  if (javaHome && !process.env.JAVA_HOME) {
    process.env.JAVA_HOME = javaHome;
    log.dim('JAVA_HOME: ' + javaHome);
  }
  const androidSdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (androidSdk) {
    process.env.ANDROID_HOME = androidSdk;
    process.env.ANDROID_SDK_ROOT = androidSdk;
  }

  await saveProjectConfig(repoDir, {
    appName: config.appName,
    appId: config.appId,
    versionName: config.versionName,
    versionCode: config.versionCode,
    minSdk: config.minSdk,
    permissions: config.permissions,
    keystorePath: keystore.keystorePath,
    keyAlias: keystore.keyAlias,
    savedAt: new Date().toISOString(),
  });

  await run('npm install', 'npm', ['install'], { cwd: repoDir });
  await run('npm run build', 'npm', ['run', 'build'], { cwd: repoDir });

  if (!(await hasDep(repoDir, '@capacitor/core'))) {
    await run('Install Capacitor', 'npm', [
      'install',
      '@capacitor/core@' + CAP_VERSION,
      '@capacitor/cli@' + CAP_VERSION,
    ], { cwd: repoDir });
  }
  if (!(await hasDep(repoDir, '@capacitor/android'))) {
    await run('Install @capacitor/android', 'npm', [
      'install',
      '@capacitor/android@' + CAP_VERSION,
    ], { cwd: repoDir });
  }

  // Verify versions match, fix mismatch
  try {
    const pkg = await fs.readJson(path.join(repoDir, 'package.json'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const coreVer = deps['@capacitor/core'] || '';
    const androidVer = deps['@capacitor/android'] || '';
    const coreSem = coreVer.replace(/[\^~]/, '');
    const androidSem = androidVer.replace(/[\^~]/, '');
    if (coreSem !== androidSem && coreSem && androidSem) {
      log.warn('Capacitor version mismatch: core@' + coreSem + ' vs android@' + androidSem);
      log.dim('Aligning both to @' + CAP_VERSION + '...');
      await run('Align Capacitor versions', 'npm', [
        'install',
        '@capacitor/core@' + CAP_VERSION,
        '@capacitor/cli@' + CAP_VERSION,
        '@capacitor/android@' + CAP_VERSION,
      ], { cwd: repoDir });
    }
  } catch {}

  const webDir = await detectWebDir(repoDir);
  log.dim('Detected webDir: ' + webDir);

  await writeCapacitorConfig(repoDir, {
    appId: config.appId,
    appName: config.appName,
    webDir,
  });

  const androidDir = path.join(repoDir, 'android');
  const gradleFile = path.join(androidDir, 'app', 'build.gradle');
  let needsRegen = false;
  if (await fs.pathExists(gradleFile)) {
    const existing = await fs.readFile(gradleFile, 'utf8');
    const hasMarkers = existing.includes('shipdroid:signingConfigs:start');
    const hasLegacy =
      !hasMarkers &&
      (existing.includes('keystorePropertiesFile') ||
        /signingConfigs\s*\{\s*release\s*\{\s*signingConfig\s+signingConfigs\.release/.test(
          existing
        ));
    if (hasLegacy) {
      log.warn('Detected broken/legacy shipdroid patch in android/app/build.gradle.');
      log.dim('Regenerating android/ folder...');
      await fs.remove(androidDir);
      needsRegen = true;
    }
  }

  if (!(await fs.pathExists(androidDir))) {
    await run('Add Android platform', 'npx', ['cap', 'add', 'android'], { cwd: repoDir });
  } else if (needsRegen) {
    await run('Add Android platform', 'npx', ['cap', 'add', 'android'], { cwd: repoDir });
  } else {
    log.dim('Android platform already present');
  }

  await run('Capacitor sync', 'npx', ['cap', 'sync', 'android'], { cwd: repoDir });

  await ensureLocalProperties(androidDir);

  if (iconDir) {
    await applyIcons(androidDir, iconDir);
  }

  const keyProps =
    'storePassword=' + keystore.keystorePassword + '\n' +
    'keyPassword=' + keystore.keyPassword + '\n' +
    'keyAlias=' + keystore.keyAlias + '\n' +
    'storeFile=' + keystore.keystorePath + '\n';
  await fs.writeFile(path.join(androidDir, 'key.properties'), keyProps);

  await patchBuildGradle(gradleFile, {
    versionCode: config.versionCode,
    versionName: config.versionName,
    minSdk: config.minSdk,
  });

  const manifestFile = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  await patchManifest(manifestFile, config.permissions);

  try {
    await fs.chmod(path.join(androidDir, 'gradlew'), 0o755);
  } catch {}

  log.blank();
  log.info('Running Gradle bundleRelease — this takes 2-5 minutes on first run...');
  log.blank();

  await run(
    'gradlew bundleRelease',
    './gradlew',
    ['bundleRelease', '--stacktrace', '--no-daemon'],
    { cwd: androidDir, stream: true }
  );

  const aabSource = path.join(
    androidDir,
    'app',
    'build',
    'outputs',
    'bundle',
    'release',
    'app-release.aab'
  );

  if (!(await fs.pathExists(aabSource))) {
    log.error('AAB not found at expected path:');
    log.dim('  ' + aabSource);
    process.exit(1);
  }

  const outputDir = path.join(workDir, 'output');
  await fs.ensureDir(outputDir);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const aabPath = path.join(
    outputDir,
    config.appId + '-' + config.versionName + '-' + timestamp + '.aab'
  );
  await fs.copy(aabSource, aabPath);

  const stat = await fs.stat(aabPath);
  const mb = (stat.size / 1024 / 1024).toFixed(1);

  log.blank();
  log.divider();
  log.success('BUILD SUCCESS (' + mb + ' MB)');
  log.divider();
  console.log('  ' + chalk.bold.cyan(aabPath));
  log.blank();
  log.info('Next steps:');
  log.dim('  1. Go to https://play.google.com/console');
  log.dim('  2. Create or open your app, navigate to Production (or Internal testing)');
  log.dim('  3. Upload the .aab file above');
  log.dim('  4. Submit for review');
  log.blank();
  log.warn('Keep your keystore safe — losing it means you cannot update this app.');
  log.dim('Keystore: ' + keystore.keystorePath);
  log.blank();

  return { aabPath };
}
