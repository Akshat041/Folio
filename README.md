# Folio

Small pieces of a life in progress. Folio is a personal multimedia journal for capturing, preserving and rediscovering your own entries.

## Run locally

Use Node.js 22.12+ and npm. From this repository:

```sh
npm ci
npm run dev
```

Without Supabase environment variables, Folio uses IndexedDB in the current browser profile and starts with sample entries. Set the display name in Settings; it is saved in this browser. Keep a ZIP backup before clearing browser data. Production mode is enabled when Supabase configuration is present and requires both values. It never falls back to demo data on a service error.

## Set up a private cloud archive

1. Create a Supabase project. In Authentication settings, turn off new user sign-ups and enable email/password authentication.
2. Run [the migration](supabase/migrations/20261205000000_init.sql) in the Supabase SQL Editor, or link your project with the Supabase CLI and run `supabase db push`.
3. Under Authentication → Users, create the owner account with a strong, unique password and confirm the email. Keep public sign-ups disabled.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` using the project URL and publishable or legacy anon key. Keep service-role keys out of Vite.
5. Restart the dev server. Confirm that signed-out visitors see a sign-in screen and authenticated owners see their archive.

## Deploy to Vercel

Import the repository with the Vite preset and set both Supabase variables in Vercel before building. The checked-in configuration runs `npm ci` and `npm run build`, then serves `dist`. Add the deployment URL to your Supabase Auth site settings. Verify sign-in, media playback, and owner isolation on your own deployment before storing private material. Browser microphone recording and PWA installation require a secure context such as HTTPS or localhost.

## Deploy to GitHub Pages

The `Deploy to GitHub Pages` workflow publishes the demo on pushes to `main`. For free GitHub Pages hosting, make the repository public, then open **Settings → Pages** and select **GitHub Actions** as the build and deployment source. After the workflow succeeds, the site is available at `https://akshat041.github.io/Folio/`. The Pages build uses the repository subpath and starts in demo mode; entries are stored only in each visitor's browser.

## Backup, restore, and migrate

In Settings, choose **Export archive** to download a ZIP with `archive.json`, `archive.md`, and the original files under `media/`. Keep backups somewhere private. To restore, select the ZIP in Settings. The app preserves identifiers, timestamps, tag associations, and attachment order. Existing entry IDs are skipped, so interrupted imports can be retried. For a clean demo-to-cloud migration, export in demo mode and restore after signing in to the configured cloud app.

To migrate to another provider, upload the files under `media/` to private object storage and use `archive.json` as the import manifest. Each media record carries its relative filename, MIME type, and byte length. Links carry their original URL. Assign an owner in the destination system and apply the destination’s access controls before serving media.

## Checks

```sh
npm run check
npm run lint
npm run build
```

With the demo dev server running on port 3000, run `npm test`. Set `CHROMIUM_PATH` if Chromium is installed outside `/usr/bin/chromium`. Set `FOLIO_TEST_VIDEO` to a short Chromium-compatible video file to exercise video playback. Set `FOLIO_SCREENSHOTS` to an existing directory to capture desktop and mobile screenshots.

To test the production PWA locally, run `npm run build`, then `npm exec vite preview -- --host 127.0.0.1 --port 4173` in a separate terminal. Set `FOLIO_PWA_URL=http://127.0.0.1:4173` when running `npm test`. The share target requires installation on a browser and operating system that support Web Share Target.
