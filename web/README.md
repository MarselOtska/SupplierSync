# SupplierSync web app

The root route presents the product and a recorded recovery test. The console loads separately at `/console` and uses the running API. The replay shows a measured local run. Console results come from the current import.

## Development

Start the stack from the repository root, then use Node.js 24 and npm inside `web`.

```sh
docker compose up -d --build
docker compose stop web
cd web
npm ci
npm run dev
```

Open http://localhost:15173. Keep this origin for direct uploads because the local S3 bucket allows it through CORS. Vite proxies `/api` to port 15080. The production web container uses nginx. Both add the API token on the server. A signed upload goes straight to the storage endpoint on port 14566.

The default closing action opens the console. To offer an audit by email, set `VITE_CONTACT_EMAIL` to a public contact address before rebuilding the web service. Vite includes that address in the browser bundle.

## Verification

Run the following inside `web` with the stack running. The browser test uses installed Chrome by default. To use Playwright Chromium, run `npx playwright install chromium` and set `PW_CHANNEL=chromium`.

```sh
npm run build
npm run lint
node e2e/e2e.mjs
```

The test covers desktop and mobile layouts, reduced motion and transparency, console navigation, upload, rejected rows and outage recovery. Screenshots are saved in `web/shots`. The optional format test accepts two paths, one XLSX and one JSON feed, each with a single invalid record.

## Design and assets

Instrument Serif sets the display headings, DM Sans handles interface copy and IBM Plex Mono identifies data. Fontsource packages serve all three locally. The Blender hero has a pause control and respects reduced motion. The workflow below it connects each step to a sample inventory table. The theme toggle saves the preference locally.

The console adapts counter, tooltip, text navigation and blur interactions from [Skiper UI](https://skiper-ui.com). The source is in `src/components/ui/skiper-ui`. The console footer credits Skiper UI.


Run `node e2e/review.mjs` to check PDF approval, CSV mapping, theme persistence, integration and pricing pages, and the sample recovery flow. The [operator guide](../docs/operations.md) covers workspace access and file limits. The standalone sandbox in `public/sandbox/index.html` runs without the API.
