# AFLIX

Streaming application built with React + Vite, with an Express API and PostgreSQL account/library foundation.

## Stack

- **React 18** + **Vite**
- **Node.js** + **Express**
- **PostgreSQL** + **Prisma**
- **TMDB API** — movie/show metadata, posters, ratings
- **CodeSpecters Embed API** — streaming player

## Setup

```bash
npm install
npm run dev
```

The unified development command serves the customer app at `http://localhost:3000/`, the admin app below `/admin`, and proxies `/api/*` to Express. It starts the customer Vite server, admin Vite server, and API process together; stop all three with Ctrl+C. It sets both allowed browser origins to `http://localhost:3000`.

For isolated development, `npm run customer:dev` starts the customer Vite server and `npm run admin:dev` starts the admin Vite server. The API can be started separately with `npm run server` (or `npm run server:dev` for Node watch mode). The unified app is the supported path for verifying same-origin cookies and CSRF.

## Vidy playback feature flag

Vidy playback is disabled by default. Enable it only after commercial embedding rights have been verified:

```env
VIDY_ENABLED=true
```

Set `VIDY_ENABLED=false` or remove the variable to disable playback again. The server publishes this setting through `/api/config`; the watch page fails closed and continues to use trailers when the flag is off or the configuration request fails. Restart the API after changing the environment variable. Do not use a `VITE_` variable because this setting must remain server-side.

## Intro sound

The cinematic intro uses an original 7.6-second stereo WAV at `public/audio/aflix-intro.wav`; the PWA shell caches it with the other local assets. AFLIX attempts autoplay when the intro begins, but browsers can require a visitor gesture. If blocked, the first pointer or keyboard interaction unlocks playback and the intro offers a “Tap to enable sound” control. Muting is remembered in `localStorage` under `aflix-intro-muted`. Reduced-motion preference suppresses automatic sound and shortens the intro; explicit sound controls remain available.

The homepage’s **Recently Added** row comes from published movie and TV catalogue entries, ordered by their existing Prisma `createdAt` timestamp. TMDB trending discovery is not persisted as AFLIX catalogue entries and is not included in this row. No schema migration is required.

## Database configuration

Configure `DATABASE_URL` for the AFLIX Supabase PostgreSQL project. Supabase remains the central database in development and production. Keep `.env` untracked and never expose server credentials through `VITE_*` variables. Prisma 7 uses `prisma.config.ts` for migration connection configuration and the PostgreSQL driver adapter in `backend/database.js` for runtime access.

No database migration is run automatically. Do not reset Supabase or use `prisma db push`. For each approved schema change:

1. Update `prisma/schema.prisma`.
2. Generate a reviewable SQL migration with `npx prisma migrate dev --create-only --name <description>`.
3. Inspect the generated SQL and check the existing Supabase schema and `_prisma_migrations` history for duplicate or conflicting objects.
4. Obtain approval before applying it.
5. Apply with `npx prisma migrate deploy`.
6. Verify with `npx prisma migrate status` and read-only database checks. If deployment fails, stop and do not assume the database was updated.

Generate Prisma Client with `npm run db:generate` as needed. `npm run db:migrate` is a development migration command and must not be used as a substitute for the reviewed deployment workflow.

## Vercel deployment

The Vercel project is configured for one origin:

- Customer application: `/`, including direct refreshes on `/watch/*`.
- Admin application: `/admin/`, including `/admin/login` and other admin routes.
- Express API: `/api/*`.

Use the repository root as the Vercel project root. The configured build command is `npm run vercel:build`; it generates Prisma Client without connecting to a database, builds both Vite applications, and stages the admin output under the customer `dist/admin/` directory. Only `dist/` is the static output directory. Generated build files remain ignored and should not be committed.

`api/index.js` exports the existing Express application as a Vercel Function. The API rewrite restores the `/api/...` path with an unnamed regex capture so Vercel does not append a routing capture as a public query parameter. The Express adapter receives the original path and client query string. Vercel serves the static frontend assets; the function does not use `express.static()`. The CA certificate is explicitly included in the function bundle.

Configure these production server-side environment variable **names** in Vercel; do not use `VITE_` prefixes:

- `DATABASE_URL`
- `CSRF_SECRET`
- `CLIENT_ORIGIN`
- `ADMIN_ORIGIN`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `TMDB_API_KEY`
- `NODE_ENV`

Set `CLIENT_ORIGIN` and `ADMIN_ORIGIN` to the exact same public HTTPS origin when both frontends and the API are served by this project. Configure preview origins separately; the API does not accept wildcard origins. Keep database and TMDB credentials server-side. The build's Prisma Client generation uses a local placeholder database URL only for loading `prisma.config.ts`; it does not connect to a database. No migration or database operation is run by the deployment build.

Use the Vercel Node.js 22.x runtime (Prisma CLI requires Node.js 22.12 or newer within that major line). Keep the default npm install command so Vercel uses the root `package-lock.json`. Do not enable a separate root directory for `apps/admin`.

### Vercel rate-limit limitation

Authentication, TMDB, and admin rate limiters use the in-memory `express-rate-limit` store. Their counters are not shared across independent Vercel Function instances and reset when an instance is recycled. The Vercel Function trusts one proxy hop for `X-Forwarded-For`; rate-limit keys use Express's resolved `request.ip` and ignore the unsupported `Forwarded` header. Local and standalone Express use zero trusted proxy hops by default. This is per-instance IP attribution, not deployment-wide rate limiting; a shared store requires a separate approved change.

Before production, validate a Vercel preview for database connections, Argon2 native-binary loading, API routing/query preservation, direct customer/admin route refreshes, authentication/CSRF cookies, library operations, PWA assets, and movie/TV watch routes. Local builds do not prove Vercel function packaging or production database connectivity.

## Project structure

```
api/
└── index.js              # Vercel Function adapter for the existing Express app
apps/
└── admin/
    ├── index.html
    ├── vite.config.js    # Admin /admin/ base and isolated build
    └── src/
backend/
├── app.js                # Express application, security and API routing
├── server.js             # Persistent local/standalone server
├── database.js           # PostgreSQL-backed Prisma client
└── ...
prisma/
├── schema.prisma
└── migrations/
scripts/
└── vercel-build.js       # Prisma generation, both frontend builds, output staging
src/
├── lib/
│   └── api.js             # Existing TMDB + embed URL helpers
├── App.jsx
└── ...
vercel.json               # Vercel build, function packaging, and route configuration
```

## Authentication and administrator access

Passwords use Argon2id. The API stores only SHA-256 hashes of cryptographically random session tokens in PostgreSQL; the raw session is held in an HttpOnly cookie. Production cookies are Secure. Authentication mutations require a same-origin request and a signed double-submit CSRF token. Customer and admin sessions use separate cookies and CSRF tokens.

Customer password recovery uses a one-time, 256-bit random token. Only its SHA-256 hash is stored; the token expires after 30 minutes and is invalidated when the password changes. Reset links carry the token in the URL fragment so it is not sent in the page request. Resetting a password revokes the user's existing sessions. Recovery email is sent through Resend's HTTPS API. For development/testing, `.env.example` uses `EMAIL_FROM="AFLIX <onboarding@resend.dev>"`; configure your own server-side `RESEND_API_KEY` in the ignored local `.env` file. Resend restricts this testing sender to the Resend account owner's email address. This integration does not bypass that restriction: other recipient addresses may be rejected, and the recovery response only says a link will be sent if an account exists and delivery is available. To send recovery email to arbitrary customer addresses, verify a custom domain with Resend and configure a sender on that domain. Do not use the onboarding sender for production customer recovery. `CLIENT_ORIGIN` is used to construct the reset link. If the required email settings are missing, the recovery endpoint explicitly reports that delivery is unavailable.

New accounts receive the `USER` role. Public registration cannot choose a role. Administrator API access is checked against the current database role on every request. To promote an existing account, run `npm run admin:promote -- account@example.com` in an interactive terminal and type the exact account email when prompted.

Administrator sign-in is separate at `POST /api/admin/login`. The admin session uses a distinct HttpOnly cookie scoped to `/api/admin`, SameSite=Strict, Secure in production, and expires after 30 minutes. Deploy both applications and the API on the same HTTPS origin so the existing cookies and CSRF checks continue to work.
