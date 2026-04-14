const PATTERNS = [
  {
    re: /SDK location not found/i,
    message: 'Android SDK not found.',
    fix: 'export ANDROID_HOME=$HOME/Library/Android/sdk and add $ANDROID_HOME/platform-tools to PATH',
  },
  {
    re: /Installed Build Tools revision .* is corrupted/i,
    message: 'Build Tools corrupted.',
    fix: 'Open Android Studio -> SDK Manager -> SDK Tools, uninstall then reinstall "Android SDK Build-Tools"',
  },
  {
    re: /Could not resolve com\.android/i,
    message: 'Gradle could not download dependencies.',
    fix: 'Check your internet connection or proxy settings and retry',
  },
  {
    re: /compileSdkVersion .* requires JDK/i,
    message: 'Wrong JDK version.',
    fix: 'brew install openjdk@17 and set JAVA_HOME to it',
  },
  {
    re: /Keystore file .* not found/i,
    message: 'Keystore file not found.',
    fix: 'Re-run the shipdroid keystore step to generate or locate your keystore',
  },
  {
    re: /failed to find target with hash string/i,
    message: 'Missing Android SDK platform.',
    fix: 'Open Android Studio -> SDK Manager and install API 34',
  },
  {
    re: /execution failed for task.*lint/i,
    message: 'Lint check failed.',
    fix: 'In android/app/build.gradle add: android { lintOptions { abortOnError false } }',
  },
  {
    re: /JAVA_HOME/i,
    message: 'JAVA_HOME not set.',
    fix: 'export JAVA_HOME=$(brew --prefix openjdk@17)',
  },
  {
    re: /permission denied/i,
    message: 'gradlew not executable.',
    fix: 'chmod +x android/gradlew',
  },
  {
    re: /could not find com\.capacitorjs/i,
    message: 'Capacitor Android missing.',
    fix: 'npm install @capacitor/android',
  },
];

export function parseGradleError(errorOutput) {
  if (!errorOutput) return null;
  for (const p of PATTERNS) {
    if (p.re.test(errorOutput)) {
      return { message: p.message, fix: p.fix };
    }
  }
  const lines = errorOutput.split('\n');
  let last = null;
  for (const l of lines) {
    if (/FAILED|error:/i.test(l)) last = l.trim();
  }
  if (last) {
    return { message: last, fix: 'Run with DEBUG=1 for full output' };
  }
  return null;
}
