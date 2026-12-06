# Hisaab for Android

An Android app that reuses the live Hisaab interface and backend at
`https://splitwise-trust.vercel.app/`. It installs directly from an APK and does
not use Chrome's PWA/WebAPK installation service. Android System WebView renders
the screens. Existing accounts, groups, expenses and balances use the same
server and database as the website.

## First build

The APK is a **debug build for device testing**, displayed as Hisaab.
It has a separate package ID (`app.hisaab.android.debug`) from the release app
(`app.hisaab.android`). It is not a Play Store release.

Copy the APK to an Android 8.0 or newer phone, open it, and allow installation
from that browser or file manager if Android prompts. Open Hisaab and
sign in with Discord. Sign-in opens in the phone's browser, where an existing
Discord browser session can be reused. After authorization, the browser returns
to Hisaab; tap **Open Hisaab** if the browser blocks the automatic return.
Having the Discord app installed does not guarantee a shared browser session.

## Included

- Full-screen Hisaab UI with the existing server-backed features.
- Launcher icon and Android system-bar/keyboard insets.
- Android Back navigates page history, then exits at the first page.
- Persistent login cookies and restored navigation on activity recreation.
- Page-loading indicator and a retry screen for failed page loads.
- External links open in their normal Android handler.
- HTTPS-only embedded navigation, safe browsing, no JavaScript/native bridge,
  no file/content access, and no Android backup of app session data.

Discord sign-in uses an Android Custom Tab and the website's existing OAuth
callback. The app saves a random verifier privately before opening the browser.
The server binds the verifier's SHA-256 challenge to the OAuth state in an
encrypted, HttpOnly cookie. After login it returns an opaque code, valid for two
minutes, targeted to the preview or release app's package. The app POSTs that code
and its verifier to `/api/auth/mobile/exchange`, which atomically consumes it and
sets the app's HttpOnly session cookie. Wrong proofs cannot consume codes, and
codes cannot be reused. Discord tokens never appear in the return link. No
credentials or server secrets are bundled in the APK.

## Deploying browser sign-in (1.1.0)

The backend must be deployed before distributing this APK:

1. Run `npm run migrate:mobile` from the repository root with `DATABASE_URL`
   configured. This only creates the handoff table and expiry index. The normal
   `npm run migrate` command also includes this schema for fresh installations.
2. Deploy the updated Next.js application to the existing Vercel project. Keep
   its existing `SESSION_SECRET` and Discord credentials. The Discord Developer
   Portal callback URL stays `/api/auth/callback`; no extra callback is needed.
3. Install the version 1.1.1 APK over the previous preview using the same signing
   key. Its package ID is unchanged and version code is now 3, preserving the
   existing installation and login. Sign out to test the new browser flow.

Pending proofs survive app process death for up to ten minutes, but are excluded
from Android backups. Expired server handoffs are pruned on the next handoff.
Browser login cancellation returns to the app without creating a session.

The live site supplies the interface, so deploying a website change updates the
app's screens too. Internet is required; this build does not provide offline
expense editing, push notifications, or background sync. An APK alone does not
add these features.

## Build locally

Use JDK 17, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to
your SDK directory, or create an ignored `local.properties` containing
`sdk.dir=/absolute/path/to/your/android-sdk`.

From this directory:

```bash
./gradlew testDebugUnitTest lintDebug assembleDebug
```

Output: `app/build/outputs/apk/debug/app-debug.apk`.

Open this directory in Android Studio to develop and run the app. The Java
navigation-policy tests check trusted origins and reject lookalike domains,
unsafe schemes, credentials in URLs and unexpected ports.

## Release signing

Use Android Studio's **Generate Signed Bundle / APK** to create and securely
back up a release signing key. Keep the same key for every update. Never commit
it. For command-line release builds, create an ignored `signing.properties`:

```properties
storeFile=/absolute/path/to/hisaab-release.jks
storePassword=YOUR_KEYSTORE_PASSWORD
keyAlias=YOUR_KEY_ALIAS
keyPassword=YOUR_KEY_PASSWORD
```

Then run `./gradlew assembleRelease` for an APK, or `./gradlew bundleRelease`
for a Play Store app bundle. Without signing properties the release artifact is
unsigned and cannot be installed. Increment `versionCode` in `app/build.gradle`
for each distributed update. Direct APK distribution requires users to install
updates manually. Store publishing requires its own setup and review.

## Device acceptance checks

Run the backend tests with `npm run test:mobile`. To also exercise expiry,
wrong-verifier rejection and concurrent replay against the configured database:

```bash
MOBILE_AUTH_DATABASE_TEST=1 npm run test:mobile
```

To exercise the HTTP routes against a local production build:

```bash
npm run build
npm start -- --hostname 127.0.0.1 --port 3035
# In another terminal:
MOBILE_AUTH_TEST_URL=http://127.0.0.1:3035 node --test tests/mobile-auth-http.test.mjs
```

Database/HTTP tests use disposable fake identities and never modify account,
expense or balance data. They check state validation, browser cancellation,
ordinary web login, one-time redemption, and secure HttpOnly cookie issuance.
The Android tests check navigation boundaries, the RFC 7636 PKCE test vector,
pending-login expiry and strict callback matching. Real Discord login (including
captcha/MFA) and authenticated account operations still need a device check.

Before sharing a release, verify on a real Android phone:

1. Fresh install, Discord login (including MFA/captcha), and return to Hisaab.
2. The same groups and balances appear as on the website.
3. Add an expense, edit it, and record a settlement in a test group.
4. Back navigation, keyboard visibility, rotation, and relaunch after force-stop.
5. Sign out and confirm that protected data requires login again.
6. Disable connectivity, navigate/reload, then retry after reconnecting.
7. Install a newer APK signed with the same key and verify the session survives.
