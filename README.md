# Our Side Quests 😉️😉️

Shared bucket list and memory log web app for **K** and **D**, combining Apple Reminders-style upcoming quests, a Letterboxd-style Memory Diary, and a Polaroid Highlights view.

## Files

- [`index.html`](index.html) — App shell, PWA/iOS/Android meta tags, mobile-only download gate, passcode gate, adaptive sheets/modals, and photo lightbox
- [`styles.css`](styles.css) — Warm charcoal/espresso dark-mode design tokens, `100dvh` & safe-area insets, `>= 16px` input sizing, `44px` touch targets, and Polaroid framing
- [`app.js`](app.js) — Passcode gate (salted SHA-256 hash only; re-asked on each launch), mobile-only install enforcement, Firebase Firestore real-time `onSnapshot` sync + `localStorage` fallback, and HTML5 Canvas EXIF-aware JPEG photo compression (`<= 800px`)
- [`manifest.webmanifest`](manifest.webmanifest) & [`sw.js`](sw.js) — Standalone mobile app manifest and offline-capable service worker
- [`icons/`](icons/) — Custom mobile app logo (`icon-512.png`, `icon-maskable-512.png`, `icon-192.png`, `apple-touch-icon.png`, `logo.svg`)

## Mobile App Install (Phone-Only Standalone Mode)

When deployed over HTTPS (GitHub Pages, Netlify, Vercel, or Firebase Hosting):
- **Desktop / Laptop:** Opens directly in the browser.
- **Phones (iOS & Android):** Opening the URL in a mobile browser tab shows the **Download Mobile App** gate with the custom logo instead of running inside the browser UI.
  - **Android:** Tap **Download Mobile App** (or browser menu → *Install app*) to install it as a standalone app.
  - **iPhone:** Open in Safari → tap **Share** → **Add to Home Screen**, then launch **Side Quests** from your Home Screen.

## Quick Start (Local Mode)

The app works out of the box using `localStorage` even before Firebase keys are configured:

```bash
cd /home/xephyr/our-side-quests
python3 -m http.server 8080
```

Open `http://localhost:8080` and unlock with the shared passcode.

## Enable Free Real-Time Sync Across Devices (Firebase Spark Plan)

1. Go to [Firebase Console](https://console.firebase.google.com/) and create a project.
2. Open **Build → Firestore Database → Create database** (free Spark plan — no Storage bucket needed).
3. Under **Project Settings → Your apps**, register a Web app (`</>`).
4. Copy `firebaseConfig` into the top of `app.js` and redeploy to GitHub Pages, Netlify, Vercel, or Firebase Hosting.
5. On iPhone Safari (`Share → Add to Home Screen`) or Android Chrome (`Menu → Install app / Add to Home screen`), pin it for a full-screen native-feeling experience.

## Troubleshooting sync / writes

If the sync badge shows **Sync Error** (hover or tap for the exact reason) or saves fail:

1. **Firestore → Rules**: paste the contents of [`firestore.rules`](firestore.rules) and click **Publish**. Test-mode rules expire after 30 days, after which every read and write is rejected.
2. **Firestore Database** must be created (Build → Firestore Database → Create database).
3. Photos: **Take Photo** opens the camera, **Choose Photo** opens the photo library.
