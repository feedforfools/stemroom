# Deploy runbook

One-time setup of the production app: Vercel (web), Neon (Postgres), Cloudflare R2 (audio, already set up). All on free plans (NFR-13). Do the steps in order.

## 1. Neon database

1. Create a Neon project (region `aws-eu-central-1`, Frankfurt: `apps/web/vercel.json` runs the app in the same city). One database, e.g. `stemroom`.
2. Copy two connection strings from the Neon dashboard ("Connect"):
   - **pooled** (host contains `-pooler`): for Vercel, `DATABASE_URL`.
   - **direct** (no `-pooler`): only for running migrations from your computer.
3. Run the migrations from your computer against the direct string:

   ```bash
   DATABASE_URL='<direct connection string>' pnpm db:migrate
   ```

## 2. Secrets for production

Make new values; do not reuse the local ones.

```bash
pnpm --filter @stemroom/web hash-password '<band password>'
```

```bash
pnpm --filter @stemroom/web hash-password '<admin password>'
```

```bash
openssl rand -hex 32
```

Run `openssl rand -hex 32` twice: one value for `SESSION_SECRET`, one for `ADMIN_API_TOKEN`.

## 3. Vercel project

1. Push the repository to GitHub (`git push`), then in Vercel: **Add New → Project**, import the repository.
2. **Root Directory**: `apps/web`. Framework: Next.js (detected). Leave build and install commands empty (pnpm is detected from the lockfile).
3. **Settings → General → Node.js Version**: 24.x.
4. **Environment Variables** (Production and Preview):

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon **pooled** string |
   | `R2_ACCOUNT_ID` | same as local |
   | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | the **read-only** R2 token (same as `apps/web/.env.local`) |
   | `R2_BUCKET` | same as local |
   | `BAND_PASSWORD_HASH`, `ADMIN_PASSWORD_HASH` | from step 2 |
   | `SESSION_SECRET`, `ADMIN_API_TOKEN` | from step 2 |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1`, so that Vercel uses the pnpm version of `package.json` |

5. Deploy. Note the URL, e.g. `https://stemroom-xyz.vercel.app`.

## 4. R2 CORS

In Cloudflare: **R2 → your bucket → Settings → CORS policy**, add the Vercel URL to `AllowedOrigins` next to the local ones:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "http://localhost:3100", "https://stemroom-xyz.vercel.app"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 86400
  }
]
```

Port 3100 is the e2e suite. Preview deployments get other URLs; add one only if you test on a preview.

## 5. First content

1. Open the app, enter the band password, then go to `/admin` with the admin password and add the members (Members page).
2. Import songs from your computer. In `tools/ingest/.env` set `APP_URL` to the Vercel URL and `ADMIN_API_TOKEN` to the production token, then (see `docs/setlist-folder.md`):

   ```bash
   pnpm ingest "<setlist folder>"
   ```

   Files already in R2 (same content hash) are not uploaded again.
3. `setlist.txt` in that folder gives the order.

## 6. Check

- `https://<url>/robots.txt` disallows everything, and responses carry `X-Robots-Tag: noindex`.
- Open a song on a phone and a laptop, then fill in `docs/device-report.md`.

## Changing passwords later

Change `BAND_PASSWORD_HASH` (and `SESSION_SECRET` to log everyone out) in Vercel, then redeploy (**Deployments → … → Redeploy**).
