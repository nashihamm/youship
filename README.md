# ShipDroid

An interactive CLI that turns a Lovable-built React + Vite web app (from your GitHub) into a signed Android App Bundle (`.aab`) — ready to upload to Google Play Console.

No Android experience needed. Run one command, answer a few questions, get a bundle.

---

## What it does

1. Authenticates with GitHub and clones your repo
2. Asks for app name, package ID, version, and permissions
3. Generates (or reuses) a signing keystore
4. Installs Capacitor and wraps your web app as a native Android app
5. Builds a signed `.aab` with Gradle
6. Drops the file in `~/.shipdroid/projects/<repo>/output/`

---

## Requirements

| Tool | Version | Notes |
|---|---|---|
| Node.js | 18+ | |
| Java JDK | 17+ | Full JDK, not just JRE |
| Android SDK | API 34 | Via Android Studio |
| Git | any | |

### macOS setup (if starting from scratch)

```sh
# Install Homebrew if you don't have it
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install Java and Git
brew install openjdk@17 git

# Install Android Studio from https://developer.android.com/studio
# Then in Android Studio → SDK Manager, install:
#   - Android API 34
#   - Android SDK Build-Tools

# Add to your ~/.zshrc or ~/.bashrc:
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH=$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/tools/bin
export JAVA_HOME=$(brew --prefix openjdk@17)
```

Reload your shell or run `source ~/.zshrc` after editing.

---

## Installation

### Option A — Run without installing (recommended for first try)

```sh
git clone https://github.com/YOUR_USERNAME/shipdroid.git
cd shipdroid
npm install
node index.js
```

### Option B — Install globally

```sh
git clone https://github.com/YOUR_USERNAME/shipdroid.git
cd shipdroid
npm install -g .

# Then from anywhere:
shipdroid
```

### Option C — Install via npm (once published)

```sh
npm install -g shipdroid
shipdroid
```

---

## Usage

```sh
shipdroid          # Start the interactive wizard
shipdroid --list   # Show saved projects and last build info
shipdroid --help   # Show help and available env vars
```

### Step-by-step walkthrough

**1. Run the wizard**

```sh
shipdroid
```

**2. GitHub authentication**

ShipDroid will try to authenticate in this order:
- `gh` CLI (if installed and logged in — recommended)
- `GITHUB_TOKEN` environment variable
- Manual token prompt (you'll be asked to paste a token)

To set up a token manually:
- Go to GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)
- Generate a token with `repo` scope
- Run: `export GITHUB_TOKEN=your_token_here`

**3. Select your repo**

You'll see a list of your GitHub repos. Pick the one that contains your Lovable web app (must have a `package.json` and Vite build setup).

**4. App configuration**

You'll be prompted for:
- App name (shown on device, e.g. `My App`)
- Package ID (e.g. `com.yourname.myapp`) — must be unique on Play Store
- Version name (e.g. `1.0.0`)
- Version code (integer, e.g. `1`) — must increase with each release
- Min Android SDK (default: 24, supports ~94% of devices)
- Permissions (camera, location, etc.)

If you've built this app before, you can reuse the saved config.

**5. Keystore**

ShipDroid will generate a signing keystore for you or let you reuse an existing one.

> **Important:** Back up your keystore. If you lose it, you cannot publish updates to the same Play Store listing.

Keystores are stored at:
```
~/.shipdroid/projects/<repo-name>/keystore/<appId>.jks
```

Passwords are never saved to disk.

**6. Build**

Confirm and the build runs. Gradle output is hidden unless there's an error. It usually takes 2–5 minutes on first run (dependencies are cached after that).

**7. Output**

Your signed `.aab` ends up at:
```
~/.shipdroid/projects/<repo-name>/output/<appId>-<versionName>-<timestamp>.aab
```

---

## Upload to Google Play

1. Go to [play.google.com/console](https://play.google.com/console)
2. Create your app if you haven't yet
3. Go to **Release → Production** (or **Internal testing** to start)
4. Create a new release → upload the `.aab` file
5. Fill in release notes → submit for review

---

## Debugging

If a build fails:

```sh
DEBUG=1 shipdroid
```

This prints the full Gradle output and stack traces. ShipDroid also translates common errors (wrong JDK, missing SDK, unexecutable `gradlew`) into a readable message with a suggested fix.

### Common issues

| Error | Fix |
|---|---|
| `ANDROID_HOME not set` | Add `export ANDROID_HOME=$HOME/Library/Android/sdk` to your shell profile |
| `Java version mismatch` | Ensure `JAVA_HOME` points to JDK 17 |
| `gradlew: Permission denied` | Run `chmod +x android/gradlew` inside your cloned repo |
| `SDK location not found` | Open Android Studio, go to SDK Manager, and note the SDK path |
| GitHub auth fails | Try `gh auth login` or set `GITHUB_TOKEN` |

---

## Environment variables

| Variable | Description |
|---|---|
| `GITHUB_TOKEN` | GitHub personal access token (fallback if `gh` CLI not available) |
| `DEBUG=1` | Print full Gradle output and stack traces on error |

---

## Project structure

```
shipdroid/
├── index.js               # CLI entry point
└── src/
    ├── steps/
    │   ├── step-github.js    # GitHub auth + repo clone
    │   ├── step-config.js    # App config wizard
    │   ├── step-keystore.js  # Keystore generation/reuse
    │   └── step-build.js     # Capacitor setup + Gradle build
    └── utils/
        ├── logger.js         # Styled terminal output
        ├── env-check.js      # Pre-flight checks (Node, Java, SDK)
        ├── config-store.js   # Save/load app config per project
        ├── keystore-store.js # Keystore path management
        └── gradle-errors.js  # Friendly error translation
```

---

## Contributing

Pull requests are welcome. For significant changes, open an issue first to discuss what you'd like to change.

```sh
git clone https://github.com/YOUR_USERNAME/shipdroid.git
cd shipdroid
npm install
node index.js  # test your changes
```

---

## License

MIT
