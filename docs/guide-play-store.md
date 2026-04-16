# Guide: Publishing to Google Play Store

This guide covers what you need to prepare before and after your ShipDroid build to successfully publish on Google Play.

---

## Before you build

### 1. Google Play Console account

- Sign up at [play.google.com/console](https://play.google.com/console)
- One-time $25 registration fee
- Takes 24-48 hours for account verification

### 2. Prepare your assets

Google Play requires these before you can publish:

| Asset | Spec | Notes |
|---|---|---|
| App icon | 512x512 PNG | ShipDroid generates this for you |
| Feature graphic | 1024x500 PNG/JPG | Shown at top of store listing |
| Screenshots | Min 2, up to 8 per device type | Phone screenshots required |
| Short description | Max 80 chars | One-liner for search results |
| Full description | Max 4000 chars | Detailed app description |
| Privacy policy | URL | Required for all apps |

### 3. Prepare your app icon

ShipDroid handles Android launcher icons, but you also need:

- **Play Store icon** (512x512) — ShipDroid saves this at `~/.shipdroid/projects/<repo>/icons/play-store-icon.png`
- **Feature graphic** (1024x500) — You must create this yourself. Use Canva, Figma, or any design tool.

### 4. Take screenshots

The easiest way:
1. Run your web app on a phone-sized browser window
2. Take screenshots (Cmd+Shift+4 on macOS)
3. Or use Android Studio's emulator with `npx cap run android`

Requirements:
- Minimum 2 screenshots
- 16:9 or 9:16 aspect ratio
- Between 320px and 3840px on each side
- PNG or JPG

---

## Creating your app listing

### Step 1: Create the app

1. Open [Play Console](https://play.google.com/console)
2. Click **"Create app"**
3. Fill in:
   - **App name**: What users see on the store
   - **Default language**: Your primary language
   - **App or Game**: Usually "App"
   - **Free or Paid**: Can't change later for free apps
4. Accept the declarations

### Step 2: Complete the dashboard checklist

Play Console shows a checklist. Complete all items:

- **App access**: Does your app need login? If yes, provide test credentials
- **Ads**: Does your app contain ads?
- **Content rating**: Fill out the IARC questionnaire (takes ~5 minutes)
- **Target audience**: Select age groups
- **News app**: Is this a news app?
- **COVID-19**: Is this related to COVID-19?
- **Data safety**: Declare what data your app collects
- **Government apps**: Is this a government app?

### Step 3: Store listing

Go to **Grow > Store listing > Main store listing**:

1. Add your **app icon** (use the one from `~/.shipdroid/projects/<repo>/icons/play-store-icon.png`)
2. Add the **feature graphic**
3. Add **screenshots** (at least 2 for phone)
4. Write the **short description** (80 chars)
5. Write the **full description** (4000 chars)
6. Save

### Step 4: Set up pricing

Go to **Monetize > App pricing**:
- Choose free or paid
- Select countries to distribute in

---

## Uploading your build

### Internal testing (recommended for first upload)

1. Go to **Release > Testing > Internal testing**
2. Click **"Create new release"**
3. When asked about Play App Signing, click **"Continue"** (recommended)
4. Upload your `.aab` file from `~/.shipdroid/projects/<repo>/output/`
5. Add release notes (e.g., "Initial release")
6. Click **"Review release"**
7. Click **"Start rollout to Internal testing"**

Internal testing:
- Available within minutes (no review)
- Up to 100 testers via email list
- Great for verifying the app works on real devices before going public

### Production release

1. Go to **Release > Production**
2. Click **"Create new release"**
3. Upload the `.aab` file
4. Add release notes
5. Click **"Review release"**
6. Click **"Start rollout to Production"**

Production review takes **a few hours to a few days** for new apps.

---

## Common rejection reasons

| Reason | Fix |
|---|---|
| Default/placeholder icon | Use the ShipDroid icon step to set a real icon |
| Missing privacy policy | Create one at [privacypolicygenerator.info](https://www.privacypolicygenerator.info/) and link it |
| App crashes on launch | Test with `npx cap run android` on an emulator first |
| Metadata policy violation | Don't use competitor names or misleading descriptions |
| Broken functionality | Make sure all features work in the WebView |
| Missing data safety form | Complete the data safety section in Play Console |

---

## Updating your app

1. Make changes in your Lovable app (or code)
2. Push to GitHub
3. Run:
   ```sh
   shipdroid --rebuild
   ```
4. Upload the new `.aab` to Play Console
5. The version code must be higher than the previous upload

---

## Release tracks

| Track | Review time | Audience |
|---|---|---|
| Internal testing | Minutes | Up to 100 testers (by email) |
| Closed testing | Hours | Invite-only testers |
| Open testing | Hours-days | Anyone can opt in |
| Production | Hours-days | Everyone on Play Store |

**Recommended flow:** Internal testing → Closed testing → Production

You can promote a release from one track to the next without re-uploading.
