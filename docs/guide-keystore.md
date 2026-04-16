# Guide: Keystore Management

Your keystore is the single most critical file in your Android publishing workflow. This guide covers how ShipDroid manages keystores and how to keep them safe.

---

## What is a keystore?

A Java Keystore (`.jks`) is a file containing a cryptographic key pair. Google Play uses it to verify that app updates come from the original developer. Every APK/AAB you upload must be signed with the same keystore.

**If you lose your keystore, you lose the ability to update your app.** Google cannot recover it. You'd have to publish a completely new app with a new package ID, losing all reviews, ratings, and install count.

---

## How ShipDroid stores keystores

```
~/.shipdroid/
├── keystores/                  # Central keystore directory
│   ├── com.example.app.jks     # One file per app
│   └── com.other.app.jks
├── keystores.json              # Registry (paths, aliases, app IDs — no secrets)
└── projects/
    └── <repo>/
        └── keystore/           # Legacy per-project location (auto-discovered)
```

ShipDroid auto-discovers all `.jks` and `.keystore` files in both locations and shows them as a list when you select "Use existing keystore."

---

## Where passwords are stored

**macOS:** Passwords are stored in **macOS Keychain** under the service name `shipdroid`. They are encrypted by the OS and protected by your login password / Touch ID.

**Other OS:** Passwords are prompted each build and never saved.

Passwords are **never** written to:
- `~/.shipdroid/config.json`
- `~/.shipdroid/keystores.json`
- `.shipdroid.json` in your repo
- Any log file

The only file that temporarily contains passwords is `android/key.properties`, which is written during build and should be in `.gitignore` (ShipDroid adds it automatically).

---

## Viewing saved keychain entries

```sh
# List all shipdroid entries in Keychain
security dump-keychain -d | grep -A5 "shipdroid"

# Get a specific password (macOS will prompt for access)
security find-generic-password -s shipdroid -a "<entry-id>:store" -w
```

---

## Backing up your keystore

### Option 1: Copy to secure cloud storage

```sh
cp ~/.shipdroid/keystores/com.yourname.app.jks ~/Google\ Drive/keystores/
# or
cp ~/.shipdroid/keystores/com.yourname.app.jks ~/Dropbox/keystores/
```

### Option 2: Export to password manager

Many password managers (1Password, Bitwarden) support file attachments. Store the `.jks` file along with:
- Keystore password
- Key alias
- Key password

### Option 3: USB backup

```sh
cp ~/.shipdroid/keystores/com.yourname.app.jks /Volumes/USB_DRIVE/keystores/
```

> Store the passwords separately from the keystore file for maximum security.

---

## Using an existing keystore from another tool

If you have a keystore from Android Studio, Fastlane, or another build tool:

1. Run ShipDroid and select **"Use existing keystore"**
2. Choose **"Browse for file..."**
3. Enter the full path to your `.jks` or `.keystore` file
4. ShipDroid will verify it and auto-detect the key alias
5. The keystore stays where it is — ShipDroid just references the path

---

## Google Play App Signing

Google Play offers [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756) which manages your signing key on Google's servers. If you opt in:

- Google holds the **app signing key** (the one that signs the final APK delivered to users)
- You hold an **upload key** (used to sign what you upload to Play Console)
- If you lose your upload key, Google can reset it

**ShipDroid generates upload keys by default**, which is compatible with Play App Signing. When you first upload to Play Console, you'll be asked if you want to opt in — we recommend saying yes.

---

## Rotating or resetting keys

### Lost keystore with Play App Signing enabled
Contact Google via Play Console: Setup > App signing > "Request upload key reset"

### Lost keystore without Play App Signing
You cannot update the app. You must publish a new app with a new package ID.

### Compromised keystore
If someone else has your keystore and passwords, request an upload key reset through Play Console immediately.

---

## Removing keystore data from ShipDroid

```sh
# Remove a specific keystore from registry (doesn't delete the .jks file)
# Edit ~/.shipdroid/keystores.json manually

# Remove passwords from Keychain
security delete-generic-password -s shipdroid -a "<entry-id>:store"
security delete-generic-password -s shipdroid -a "<entry-id>:key"

# Nuclear option: remove everything
rm -rf ~/.shipdroid
```
