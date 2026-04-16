# Guide: Your First Build (Lovable to Play Store)

This walks you through turning a Lovable web app into a signed Android `.aab` and uploading it to Google Play — from zero to published.

---

## Before you start

Make sure you have:

- [ ] A Lovable web app pushed to GitHub (must have `package.json` and a Vite build)
- [ ] Node.js 18+ installed (`node --version`)
- [ ] Java JDK 17+ installed (`java -version`)
- [ ] Android SDK installed via Android Studio with API 34
- [ ] `ANDROID_HOME` set in your shell profile
- [ ] A Google Play Console account ($25 one-time fee)

If anything is missing, see the [macOS setup section in the README](../README.md#macos-setup-if-starting-from-scratch).

---

## Step 1: Run ShipDroid

```sh
cd shipdroid
node index.js
```

ShipDroid runs a pre-flight check. If everything is green, you're good:

```
[ok] Node.js >= 18      v24.x.x
[ok] Java JDK >= 17     openjdk version "21.x.x"
[ok] Android SDK        Android Debug Bridge version 1.0.41
[ok] Git                git version 2.x.x
```

---

## Step 2: Connect GitHub

ShipDroid tries `gh auth token` first. If you don't have the GitHub CLI:

1. Go to https://github.com/settings/tokens
2. Generate a **classic** token with `repo` scope
3. Paste it when prompted

Say **yes** to save it to macOS Keychain — you won't be asked again.

---

## Step 3: Pick your repo

You'll see your 50 most recently updated repos. Lovable repos are tagged in green. Select yours and ShipDroid clones it.

---

## Step 4: Configure your app

| Field | What to enter | Example |
|---|---|---|
| App name | What shows on the home screen | `My Store` |
| Package ID | Unique ID on Play Store (can't change later!) | `com.yourname.mystore` |
| Version name | Semantic version shown to users | `1.0.0` |
| Version code | Integer, must increase each release | `1` |
| Min SDK | API 24 covers ~94% of devices | `24` |
| Permissions | Only check what your app actually uses | (none for basic apps) |

> **Important:** Your **package ID** is permanent. Once published, you can never change it. Use a real domain you own, reversed: `com.yourdomain.appname`.

---

## Step 5: Create a keystore

Choose **"Generate new keystore"** for your first build.

- Pick a password you'll remember (min 6 chars)
- Say **yes** to save passwords to Keychain

> **Back up your keystore.** If you lose `~/.shipdroid/keystores/<appId>.jks`, you can never update this app on Play Store. Copy it to a USB drive, cloud storage, or password manager.

---

## Step 6: Set your app icon

ShipDroid auto-detects icons in your project. If none found, provide a PNG:

- **Minimum:** 512x512 pixels
- **Ideal:** 1024x1024 pixels, square, no transparency
- **Format:** PNG

If you skip this, the default Capacitor icon is used. Play Store reviewers may flag it.

---

## Step 7: Build

Confirm and wait. First build downloads Gradle dependencies (~2-5 minutes). Subsequent builds are faster (~1-2 minutes).

When done:

```
BUILD SUCCESS (12.3 MB)
~/.shipdroid/projects/my-store/output/com.yourname.mystore-1.0.0-2026-04-16T...aab
```

---

## Step 8: Upload to Google Play Console

1. Go to [play.google.com/console](https://play.google.com/console)
2. Click **"Create app"**
3. Fill in:
   - App name
   - Default language
   - App or game
   - Free or paid
4. Complete the **Dashboard checklist** (privacy policy, content rating, etc.)
5. Go to **Release > Production** (or **Internal testing** for your first try)
6. Click **"Create new release"**
7. Upload the `.aab` file
8. Add release notes
9. Click **"Review release"** > **"Start rollout"**

> **Tip:** Start with **Internal testing** first. You can promote to production later. Internal testing doesn't require review and is available within minutes.

---

## Step 9: Next release

For updates, use the quick rebuild:

```sh
node index.js --rebuild
```

This skips the full wizard — just pulls latest code, bumps the version, and builds. Passwords load from Keychain automatically.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `BUILD FAILED` with no details | Run `DEBUG=1 node index.js` for full Gradle output |
| `SDK location not found` | `echo "sdk.dir=$ANDROID_HOME" > android/local.properties` |
| `JAVA_HOME not set` | `export JAVA_HOME=$(brew --prefix openjdk@17)` |
| Build succeeds but AAB not found | Check `android/app/build/outputs/bundle/release/` manually |
| Play Store rejects APK | You need to upload the `.aab` file, not an APK |
| "Version code already used" | Bump version code (must be higher than any previous upload) |
| App crashes on device | Test with `npx cap run android` before building release |
