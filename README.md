# Fusion Edge — Storefront

Customer-facing product catalog for Fusion Edge. Customers browse building
products, save them to a library and download Revit families. The same site also
runs inside the **CIM Revit plugin** (WebView2 docked panel), where users drag
products straight into their Revit model.

**Stack:** React 19 · Vite 8 · React Router 7 · Supabase (Postgres, RLS, Auth) · plain CSS · Vercel

Related repos:

- Admin panel (manages the catalog): [`CIM-Technologies-Inc/fusion-edge-panel`](https://github.com/CIM-Technologies-Inc/fusion-edge-panel)
- CIM Revit plugin (C#): separate repository

## How it works

- **No backend of our own.** The browser talks to Supabase directly with the
  public anon key. Row-level security (RLS) in Postgres decides what each user
  can read or write.
- **One shared Supabase project** with the admin panel. The admin panel writes
  the catalog; this site reads it and writes customer data (saved items,
  download history, view counts).
- **Customer accounts only.** Staff and admin accounts are signed out here
  (`isCustomerAccount()` in `src/lib/auth.js`).
- **Two places, one codebase.** `isEmbeddedInCim()` detects the Revit plugin
  panel and hides the promo strip and the Log in / Sign out controls there.

## Getting started

### Prerequisites

- Node.js **20.19+** and npm
- The Supabase project URL and **anon** key (Supabase → Project Settings → API)

### Install and run

```bash
git clone https://github.com/CIM-Technologies-Inc/fusion-edge-front-catalog.git
cd fusion-edge-front-catalog
npm install
cp .env.example .env      # then fill in the two values below
npm run dev
```

`.env`:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

Use the **anon** key only — never the service-role key. Everything in `.env` is
compiled into the browser bundle. Restart `npm run dev` after editing `.env`.

Without a `.env` the app still starts, but every query fails quietly and pages
show empty states.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload (http://localhost:5173) |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Lint with oxlint |
| `node check.mjs <port>` | Load the running dev server in a real browser (Playwright) and check the page rendered |
| `node supabase/verify.mjs` | Run the schema and RLS migrations in an in-memory Postgres and test the rules |

## Project structure

```
src/
  main.jsx            Entry: BrowserRouter, ToastProvider, AuthProvider
  App.jsx             Route table
  pages/              Home, Shop, Products, Product, Library, Dashboard,
                      SignIn, ForgotPassword, ResetPassword
  components/         Layout (header, nav, account menu, footer), ProductCard,
                      Breadcrumbs, Skeleton, Reveal, Icons, Logo
  lib/
    supabase.js       Supabase client
    queries.js        All data access (products, saved items, downloads, plan)
    auth.js           Sign-in/up, password reset, customer check, Revit bridge
    useAuth.jsx       AuthProvider: current user, kept in sync with the plugin
    useAsync.js       { data, loading, error } loader used by every page
    toast.jsx         Toast messages
  App.css             All styles, grouped by section comments
supabase/
  migrations/         0001 schema · 0002 RLS · 0003 view counts · 0004 download history
  licensing-sim/      Plans seed, simulate_subscribe, grace days, token hook
  *.sql               One-off data scripts (add a product, images)
  verify.mjs          SQL tests (PGlite)
```

## Routes

| URL | Page | Sign-in needed |
|---|---|---|
| `/` | Home | No |
| `/shop` | Product grid with category chips and filters (`?category=`) | No |
| `/products` | Search results (`?q=`) | No |
| `/product/:slug` | Product detail, options, save, download | Save/download only |
| `/library` | Saved items | Yes |
| `/dashboard` | Plan, saves chart, download history | Yes |
| `/signin` | Sign in / sign up | No |
| `/forgot-password`, `/reset-password` | Password reset | No / recovery link |

## Key rules

- **Prices are integer centavos** (₱113.79 → `11379`). Display with
  `formatPrice()` / `formatPriceRange()`.
- **Data access lives in `src/lib/queries.js`.** Functions throw on error; pages
  load data with `useAsync`.
- **Security lives in Postgres.** A new table needs RLS enabled and policies
  before the site uses it. Test as a customer, not in the SQL Editor (it ignores
  RLS).
- **Downloads:** no Download button for the Paint category; the "Revit Plugin
  only" plan cannot download.

## Revit plugin integration

**Session sync.** The site and plugin exchange the Supabase session over the
WebView2 bridge so the user signs in once (`postSessionToCimPlugin()` and
`listenForCimSession()` in `src/lib/auth.js`):

| Message | Direction | When |
|---|---|---|
| `cim-request-session` | site → plugin | Site is signed out: on load, focus, or when shown |
| `cim-set-session` | plugin → site | Plugin answers, signs in, or refreshes its token |
| `cim-auth` | site → plugin | Site signed in or refreshed its token |
| `cim-sign-out` | plugin → site | User signed out in the plugin |

Each step is logged to the console with a `[cim]` prefix (F12 in the panel).

**Product data for drag-and-drop.** On product pages the main image carries
`data-cim-*` attributes (brand, price, selected colour, `.rfa` URL, …), built by
`dataAttributesFor()` in `src/pages/Product.jsx`. The plugin reads them when a
product is dragged into Revit. Attribute names come from the admin panel's
`requiredAttributes.json`; change them only together with the plugin team.

## Database

SQL files are run by hand in the Supabase SQL Editor, in order:
`supabase/migrations/0001` → `0004`, then `licensing-sim/06` → `08`. The admin
panel repo holds further migrations (brands, companies, roles, approvals,
inventory). `SETUP.sql` sets up a fresh project; never run its RESET block on
production.

`simulate_subscribe()` lets a signed-in user grant themselves a plan without
payment. It exists for testing and **must be removed** before real payments go
live.

## Deployment

Hosted on **Vercel**. Pushing to `main` builds and deploys. `vercel.json`
rewrites all paths to `index.html` so deep links work. Set
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel project's
environment variables.

**Rollback:** Vercel → Deployments → last good deployment → Promote to
Production. Database changes are not rolled back by Vercel.

Supabase Auth must allow the `/reset-password` URL (Authentication → URL
Configuration → Redirect URLs) for localhost and the live domain.

## Troubleshooting

| Problem | Fix |
|---|---|
| No products locally | Check `.env`, restart the dev server |
| Build passes but page is blank | `node check.mjs <port>` and read the console |
| Staff/admin "can't sign in" | By design — use a customer account |
| Reset email link fails | Add `/reset-password` to Supabase Redirect URLs |
| Product won't drag into Revit | Two attributes produce the same `data-cim-*` key — fix the product data in the admin panel |
| All logins fail: `Error running hook URI` | Grant `supabase_auth_admin` SELECT on `subscriptions` and `plans` (see `licensing-sim/08_custom_access_token_hook.sql`) |
| Signed in to Revit but no profile in the panel | Read the `[cim]` console lines; the plugin must answer `cim-request-session` |
