# Guide: Troubleshooting

Common issues and fixes when building with ShipDroid.

---

## Debug mode

Always start here:

```sh
DEBUG=1 node index.js
```

This streams all command output live and prints full stack traces.

Build logs are also saved to:
```
~/.shipdroid/projects/<repo>/logs/build-<timestamp>.log
```

---

## Build failures

### `BUILD FAILED` with no useful message

Run Gradle directly for raw output:

```sh
cd ~/.shipdroid/projects/<repo-name>/repo/android
./gradlew bundleRelease --stacktrace --info
```

### `SDK location not found`

**Cause:** `ANDROID_HOME` not set, or `local.properties` missing.

**Fix:**
```sh
# Add to ~/.zshrc
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH=$PATH:$ANDROID_HOME/platform-tools

# Or manually create local.properties
echo "sdk.dir=$HOME/Library/Android/sdk" > android/local.properties
```

### `JAVA_HOME is not set`

**Fix:**
```sh
export JAVA_HOME=$(brew --prefix openjdk@17)
```

### `compileSdkVersion requires JDK 17`

**Cause:** Old Java version active.

**Fix:**
```sh
java -version  # Check what's active
brew install openjdk@17
export JAVA_HOME=$(brew --prefix openjdk@17)
```

### `failed to find target with hash string 'android-34'`

**Cause:** API 34 not installed in Android SDK.

**Fix:** Open Android Studio → SDK Manager → SDK Platforms → Install "Android 14.0 (API 34)"

### `Installed Build Tools revision is corrupted`

**Fix:** Open Android Studio → SDK Manager → SDK Tools → Uninstall and reinstall "Android SDK Build-Tools"

### `gradlew: Permission denied`

**Fix:**
```sh
chmod +x ~/.shipdroid/projects/<repo>/repo/android/gradlew
```

ShipDroid does this automatically, but if you re-clone or reset the android folder it may need to be re-applied.

### `Could not find buildTypes { release { } in build.gradle`

**Cause:** The Android Gradle Plugin version generated a build.gradle with a different structure than expected.

**Fix:** Delete the android folder and let ShipDroid regenerate it:
```sh
rm -rf ~/.shipdroid/projects/<repo>/repo/android
# Then re-run shipdroid
```

### `Execution failed for task ':app:lintVitalRelease'`

**Cause:** Android lint found issues it considers release-blocking.

**Fix:** Add to `android/app/build.gradle` inside the `android { }` block:
```groovy
lintOptions {
    abortOnError false
}
```

ShipDroid's error parser suggests this automatically.

---

## Capacitor issues

### `@capacitor/core version doesn't match @capacitor/android version`

ShipDroid pins both to the same version (8.1.0). If you see a mismatch:

```sh
cd ~/.shipdroid/projects/<repo>/repo
npm install @capacitor/core@8.1.0 @capacitor/cli@8.1.0 @capacitor/android@8.1.0
```

### `Could not find com.capacitorjs`

**Fix:**
```sh
cd ~/.shipdroid/projects/<repo>/repo
npm install @capacitor/android
```

### App shows blank white screen

**Cause:** `webDir` in capacitor config doesn't match Vite's output directory.

**Fix:** Check your `vite.config.ts`:
```ts
export default defineConfig({
  build: {
    outDir: 'dist',  // This must match webDir in capacitor.config.ts
  },
})
```

ShipDroid auto-detects `outDir` from your Vite config. If it defaults to `dist` but your project uses something different, edit `capacitor.config.ts` after build.

### PWA service worker causing issues

If your Lovable app has a PWA service worker (`vite-plugin-pwa`), it may conflict with Capacitor's WebView.

**Fix:** Add to `capacitor.config.ts`:
```ts
server: {
  androidScheme: 'https',
  // Optionally clear service workers on app start
}
```

Or disable the PWA plugin for the Capacitor build by adding to your `vite.config.ts`:
```ts
const isCapacitor = process.env.CAP_BUILD === '1';

export default defineConfig({
  plugins: [
    !isCapacitor && VitePWA({ ... }),
  ].filter(Boolean),
})
```

---

## GitHub issues

### `gh auth token` fails

If you don't have the GitHub CLI installed, set the token manually:

```sh
export GITHUB_TOKEN=ghp_xxxxx
```

Or let ShipDroid prompt you — it saves to macOS Keychain.

### Token expired or invalid

ShipDroid validates the token before use. If it's expired:

1. Go to https://github.com/settings/tokens
2. Regenerate the token
3. ShipDroid will ask you to paste the new one

To clear the old token from Keychain:
```sh
security delete-generic-password -s shipdroid -a "github-token:store"
```

---

## Keystore issues

### `Keystore file not found`

**Cause:** Keystore was moved or deleted.

**Fix:** Check `~/.shipdroid/keystores/` and `~/.shipdroid/keystores.json`. If the file is truly gone and you don't have a backup, you need to generate a new keystore — but you won't be able to update the existing Play Store listing.

### `Could not read keystore — password wrong`

ShipDroid verifies the keystore password before building. If it fails:

1. Make sure you're entering the correct password
2. If passwords are in Keychain, they may be stale — clear and re-enter:
   ```sh
   security delete-generic-password -s shipdroid -a "<entry-id>:store"
   security delete-generic-password -s shipdroid -a "<entry-id>:key"
   ```
3. Re-run ShipDroid and enter passwords manually

---

## Performance

### First build is very slow (5+ minutes)

Normal. Gradle downloads dependencies and builds the cache. Subsequent builds take 1-2 minutes.

### Build keeps re-downloading dependencies

Add `--no-daemon` to prevent stale Gradle daemon issues (ShipDroid does this by default).

### Out of memory during build

Set Gradle memory in `android/gradle.properties`:
```
org.gradle.jvmargs=-Xmx4096m
```

---

## Nuclear options

If nothing works, reset and start fresh:

```sh
# Delete the android folder (keeps your config and keystore)
rm -rf ~/.shipdroid/projects/<repo>/repo/android

# Delete everything for this project
rm -rf ~/.shipdroid/projects/<repo>

# Delete all ShipDroid data
rm -rf ~/.shipdroid
```

Then re-run `node index.js`.
