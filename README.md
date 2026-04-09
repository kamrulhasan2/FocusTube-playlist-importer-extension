# FocusTube Playlist Importer (Chromium Extension)

A production-ready Manifest V3 extension that detects YouTube playlists and imports them into FocusTube with a single click.

## UX Intent
The popup mirrors FocusTube’s dark, high-contrast interface, keeping the call-to-action dominant while progressively revealing status and errors without disrupting flow. The result is a frictionless “one-click” moment that still feels trustworthy and premium.

## Features
- Real-time playlist detection on YouTube playlist pages
- One-click import + auto-enroll flow
- Auth-aware UI with login redirect
- Robust error handling (401, 409, 429, 404)
- Lightweight popup UI with FocusTube branding
- Badge indicator when a playlist is detected

## Project Structure
```
public/
  icons/
  images/

src/
  popup/
  content/
  background/
  utils/

dist/
  popup/
  content/
  background/
  utils/

manifest.json
```

## Setup (Chrome / Chromium)
1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the project root (`FocusTube-playlist-importer-extension`).

The extension loads from `dist/` and is ready to use.

## Configuration
By default, the extension expects:
- API base URL: `http://localhost:4000/api/v1`
- Web app origin: `http://localhost:3000`

You can override these values in `chrome.storage.sync`:

```js
chrome.storage.sync.set({
  focustube_api_base_url: "https://your-api-domain.com/api/v1",
  focustube_web_origin: "https://your-web-app-domain.com"
});
```

## Authentication
The extension reads the JWT from a FocusTube cookie named `focustube_token` (recommended). If unavailable, it falls back to `chrome.storage.local` key `focustube_token`.

## API Flow
1. `POST /api/v1/playlists/import` with `{ url }`
2. `POST /api/v1/library/enroll` with `{ playlist_id }`

## Build Notes
`src/` contains the TypeScript sources. `dist/` contains ready-to-load JavaScript used by the manifest.

## License
See `LICENSE`.
