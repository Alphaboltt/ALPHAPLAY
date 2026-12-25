# ALPHAPLAY

ALPHAPLAY is a streaming platform with a Netflix-style browsing flow: inset hero with countdown trailer, artwork rails, Top 10, genre rows, detail view with episodes, search, My List and Continue Watching. The interface follows the 1Flow layout structure with an iOS 26 glass finish in royal purple (`#0A0A0F`, `#7C3AED` to `#A855F7`).

- Live site: https://alphaplay.vercel.app
- Repository: https://github.com/Alphaboltt/ALPHAPLAY (private, branch `main`)

## Stack

- React 18 + Vite customer app (`src/`), separate admin app (`apps/admin/`)
- Node.js + Express API (`backend/`), deployed single-origin on Vercel (`api/`, `vercel.json`)
- PostgreSQL + Prisma (`prisma/`)
- TMDB for catalogue metadata: trending, popular, top rated, genres, anime, film-logo artwork, trailers. The backend proxies TMDB at `/api/tmdb` and adds the key server-side; the key is never in frontend code.

## Playback

Playback is modular and provider-independent (`src/lib/playbackProviders.js`). Each provider is an adapter with TMDB-ID URL builders for movies and TV (season/episode). The watch page resolves the first enabled provider, with provider selection, loading, error and retry states, fullscreen and resume. Trailers play meanwhile.

A Vidy iframe integration is present in the registry with movie and TV URL builders. Activation is controlled by its `enabled` flag in `src/lib/playbackProviders.js`, pending documentary verification of commercial embedding rights naming ALPHAPLAY, the catalogue covered, territory and term.

## Environment variables

Names only. Values live in Vercel Environment Variables (Production) and a local `.env` that is never committed. See `.env.example`.

- `DATABASE_URL`
- `TMDB_API_KEY`
- `CSRF_SECRET` (at least 32 bytes)
- `CLIENT_ORIGIN`
- `ADMIN_ORIGIN`
- `NODE_ENV`
- `PORT`
- `RESEND_API_KEY`
- `EMAIL_FROM`

## Local development

```bash
npm install
cp .env.example .env   # fill in your own values, never commit .env
npx prisma generate
npm run dev
```

## Tests and build

```bash
npm test
npm run build
```

## Deployment

Pushes to `main` auto-deploy on Vercel (project `alphaplay`). Set the environment variables above in Vercel before the first deploy, then redeploy.

## Platform packaging

- **Admin** (`/admin/`): dashboard, movie/TV catalogue management, users,
  administrators and analytics (registrations, title opens, top titles,
  watchlist totals) from live account/activity records.
- **SEO**: canonical/Open Graph/Twitter metadata, JSON-LD, per-route titles,
  `robots.txt` and `sitemap.xml`.
- **PWA**: installable manifest with shortcuts, service worker app shell,
  offline page.
- **Search & filters**: title search with suggestions; genre, year, rating,
  original-language and sort filters, shareable via URL query.
- **Profiles**: display name/avatar, password change, device preferences and
  a download-my-data export.
- **Watchlist sync**: guests save to this device; signing in merges the guest
  list into the account list, which then syncs across devices.
- **Notifications**: bell panel derived from Continue Watching and My List
  activity on this account/device, with read state. No push service yet.
- **Error & legal**: 404 page, error boundary, offline page, and
  `/about`, `/privacy`, `/terms`, `/dmca`.
