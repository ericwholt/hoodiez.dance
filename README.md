# hoodiez.dance

One Cloudflare Worker on the free plan. It serves `public/` as static files and
handles `/api/*` with Effect. `alchemy.run.ts` (Alchemy v2) deploys it and also
creates the Stripe webhook and a restricted Stripe key for the Worker.

- `src/worker.ts`: routes (`/api/checkout`, `/api/notify`, `/api/verify-session`, `/api/webhook`) and the current class details
- `src/registrations.ts`: Google Sheet layout
- `src/sheets.ts`: Google Sheets REST client
- `public/_headers`: security headers for static files

## Deploy

```bash
bun install
cp .env.example .env   # fill it in
bun run deploy         # alchemy deploy
```

Pushes to `main` deploy `prod` through `.github/workflows/deploy.yml`. Add the
same values as repo secrets, and `SITE_DOMAIN` as a repo variable.

The Cloudflare API token needs Workers Scripts edit, Workers custom domains or
routes edit, DNS edit and **Secrets Store write**. Alchemy keeps its deploy state
in a small Worker on your account, and that Worker uses Secrets Store. The first
local deploy creates it. CI fails if it does not exist yet.

## Moving from Vercel (one time)

1. Deploy with `SITE_DOMAIN` empty. Test the `workers.dev` URL with a Stripe
   test key first if you can.
2. Add `hoodiez.dance` to Cloudflare (Free plan). Cloudflare imports the current
   DNS records. At Namecheap, change the nameservers to the two Cloudflare gives you.
3. When the zone is active, delete the old Vercel `A`/`CNAME` records for
   `hoodiez.dance` and `www`. Set `SITE_DOMAIN=hoodiez.dance` and deploy again.
   Alchemy attaches the domain and 301-redirects `www` to the apex domain.
4. In the Stripe dashboard, delete the old webhook that points at Vercel's
   `/api/webhook`. Alchemy created a new one, and its secret is already bound.
5. Disconnect the Vercel project.
