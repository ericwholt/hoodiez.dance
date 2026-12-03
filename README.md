# hoodiez.dance

One Cloudflare Worker on the free plan. It serves `public/` as static files and
handles `/api/*` with Effect. `alchemy.run.ts` (Alchemy v2) deploys it and also
creates the Stripe webhook and a restricted Stripe key for the Worker.

- `src/worker.ts`: the home page and routes (`/api/checkout`, `/api/notify`, `/api/verify-session`, `/api/webhook`)
- `src/class-info.ts`: the class fields, stored in a KV namespace (`src/content.ts`). Defaults apply until the admin page saves a class.
- `public/_pages/`: the home page for each class status (`open`, `wrapped`, `standby`). `src/render.ts` fills the `data-slot` parts from KV.
- `src/registrations.ts`: Google Sheet layout
- `src/sheets.ts`: Google Sheets REST client
- `public/_headers`: security headers for static files

## Deploy

Cloudflare and Stripe logins live in your Alchemy profile (`~/.alchemy`), which
every repo on this machine shares. Set it up once:

```bash
bun install
bun node_modules/alchemy/bin/alchemy.js profile edit --add Cloudflare --add Stripe
```

Then put the Google values in `.env` (see `.env.example`) and deploy:

```bash
bun run deploy:dev   # test stage, workers.dev URL only; use a Stripe test key
bun run deploy       # prod stage on hoodiez.dance
```

Pushes to `main` deploy `prod` through `.github/workflows/deploy.yml`. It needs
the repo secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `STRIPE_API_KEY`,
the three Google values and `ADMIN_EMAILS`. The Cloudflare token needs write
access to Workers Scripts, Workers Routes, Workers KV, Secrets Store, DNS,
Dynamic Redirects, and Access apps and policies.

## Admin site

`src/admin/worker.ts` is a second Worker for posting, editing and ending
classes. Cloudflare Access guards the whole Worker, so only the addresses in
`ADMIN_EMAILS` (in `.env`, and as a CI secret) can sign in. Its URL is printed
after each deploy, and it becomes `admin.hoodiez.dance` once the domain is on
Cloudflare. Sign-in uses the Zero Trust One-time PIN login method, which must
be turned on in the Zero Trust dashboard.

Saved classes show on the site within about a minute. Uploaded flyers are
stored in the same KV namespace (25 MB each) and served from `/media/`.

Alchemy keeps its deploy state in a small `alchemy-state-store` Worker on the
Cloudflare account. That Worker uses Secrets Store, which works on the free plan.

## Moving from Vercel (one time)

1. Test with `bun run deploy:dev` and a Stripe test key.
2. Add `hoodiez.dance` to Cloudflare (Free plan). Cloudflare imports the current
   DNS records. At Namecheap, change the nameservers to the two Cloudflare gives you.
3. Delete the dev stage while the profile still has the test Stripe key (its
   Stripe webhook and key only exist in test mode):
   `bun node_modules/alchemy/bin/alchemy.js destroy --stage dev`.
4. When the zone is active, write down the Vercel `A`/`CNAME` records for
   `hoodiez.dance` and `www`, then delete them. Switch the Alchemy profile to
   the live Stripe key and run `bun run deploy`. Alchemy attaches the domain and
   301-redirects `www` to the apex domain. If the deploy fails, add the Vercel
   records back. Vercel keeps serving the old site until `main` changes.
5. In the Stripe dashboard, delete the old webhook that points at Vercel's
   `/api/webhook`. Alchemy created a new one, and its secret is already bound.
6. Disconnect the Vercel project.
