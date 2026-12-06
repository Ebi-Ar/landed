# Local Root

Formerly Landed; renamed on 2026-12-02. Live at https://localroot.ca (the old `landed-nb.vercel.app` address still works).

New Brunswick fishers and farmers list food, buyers find it on a map and order for pickup, and anyone can scan a label to check where it came from. Built by Fundy Five for H2A Canada.

All people, prices and places in the seed data are **sample data** until the pilot.

## Stack

- React 18, Vite, TypeScript, Tailwind 4, React Router, TanStack Query
- Supabase: Auth (email and password), Postgres with row-level security, Storage (batch photos), Realtime (live pins and orders), pg_cron (nightly Price Index)
- MapLibre with OpenFreeMap vector tiles (OpenStreetMap data), Recharts, qrcode.react, html5-qrcode
- Vercel: the web app plus three edge functions: `api/label.ts` handles label lookups, `api/inbound-email.ts` takes in email sent to Local Root, and `api/stop-emails.ts` handles one-click unsubscribes

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL and keys
npm run dev
```

Without the Supabase variables, the app shows a "not connected" screen instead of crashing.

## Set up Supabase (once)

1. Create a project at supabase.com (the free plan is fine) and keep the database password.
2. Link this folder to it and push the schema, thresholds and sample world:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push --include-seed
   ```
3. Go to **Authentication → URL configuration** and set the Site URL to your Vercel URL. **Confirm email** is on (`enable_confirmations = true` in `supabase/config.toml`, pushed with `supabase config push`): every account email (confirm your email, password resets, email changes) goes through Local Root's own sender via the Send Email hook (`[auth.hook.send_email]`), so switch the sender on in **Admin → Email** first, or nobody can finish signing up. Supabase's own mailer reaches only the project team. The project can send 10 account emails an hour while it's on free plans (`[auth.rate_limit] email_sent`; Supabase's own mailer allows 2). Raise it when sign-ups pick up. Example accounts are created already confirmed.
4. Give the admin account a password in the **SQL editor**. The repo never contains it:
   ```sql
   update auth.users set encrypted_password = extensions.crypt('<a strong password>', extensions.gen_salt('bf'))
   where email = 'admin@example.com';
   ```
   You can also make any real account an admin: `update public.profiles set is_admin = true where id = '<user id>';`
5. Copy the keys from **Project settings → API** into `.env.local` and into Vercel (see below).

## Deploy (Vercel)

Vercel deploys from GitHub as before. In **Project → Settings → Environment Variables**, set:

| Variable | Where it's used |
| --- | --- |
| `VITE_SUPABASE_URL` | Browser |
| `VITE_SUPABASE_ANON_KEY` | Browser. This public key is limited by row-level security. |
| `VITE_PUBLIC_URL` | The domain printed in QR labels, e.g. `https://localroot.ca` |
| `VITE_DEMO_LOGINS` | `true` shows the demo sign-in buttons; set `false` for the pilot |
| `SUPABASE_URL` | Label API, server side |
| `SUPABASE_SERVICE_ROLE_KEY` | Label API, server side only. Never prefix it with `VITE_`. |
| `LABEL_HASH_SALT` | Any long random string, used to hash device ids for scans |

## Demo accounts (sample data)

| Who | Email | Password |
| --- | --- | --- |
| Buyer (Sam Gallant) | `buyer@example.com` | `landed-demo` |
| Marc Leblanc, fisher | `marc@example.com` | `landed-demo` |
| Lise Ouellette, farmer | `lise@example.com` | `landed-demo` |
| Local Root team (admin) | `admin@example.com` | set it yourself (step 4 above) |

The **Try Local Root** page (`/try`, linked from the home page and footer) has one-tap buttons for the first three. Set `VITE_DEMO_LOGINS=false` to hide them. Marc and Lise each have a demo set of 50 blank labels. The codes stay the same after every reset, so a printed sheet keeps working. To print it, go to **Admin → Labels → Print**.

**Admin → Demo → Reset demo** restores the sample world before each pitch, with times relative to now, so "Landed 2 h ago" is true again. It replaces only example data: real sellers and buyers keep their accounts, labels, batches, orders, scans and sales. The server also does this by itself every morning at 6 a.m. Moncton time (pg_cron), so anyone who opens the live site later still sees fresh listings. Change the hour or turn it off with `demo.reset_hour` and `demo.nightly_reset` in `supabase/thresholds.sql`.

On the demo phones, open the site and use **Add to Home Screen** (Safari's share menu, or Chrome's menu). Local Root then opens full screen with its own icon: sellers land on **Today**, everyone else on the map.

## Demo script (about 3 minutes, two phones)

1. **Buyer phone:** open **Shop** and tap **Show map**. Point out the farm, wharf, pickup and market pins. A filled pin means the seller is there now.
2. **Seller phone (Marc):** switch **At the wharf now** off and on. The pin changes on the buyer phone.
3. Marc checks **Prices**: today's fair range for his catch, then for lobster. Report a price with **Report a price**.
4. Marc taps **Add batch**, scans a blank label from the printed sheet, picks what's in season, enters an amount at a fair price, takes a photo and watches the checks pass. Marc's example catch follows the real seasons: lobster (LFA 25) from about August 10 to October 12, snow crab from April to July, smelt from October to mid-March. Out-of-season foods are marked in the picker and are held for review if listed. To show that, pick lobster in winter.
5. **Buyer phone:** the new batch appears in Shop, on the map and in the list. Order 5 lb for pickup at the wharf.
6. Marc confirms, then marks it ready. The buyer phone updates.
7. Hand a judge the labelled box. They scan it with their own phone camera and see the verified journey.
8. Scan the copied label `LR-0X4K8L` and a fake one such as `LR-QQ7Z2W` to show the warnings.

## How labels and trust work

- A label is a random code (`LR-` plus 6 characters, with no look-alike characters) and the QR only links to `/l/<code>`. The server makes every code. Approved sellers can print their own (Profile → Labels, on Letter or A4: small, 20 a page at about 5 × 5 cm, or large, 6 a page at about 9 × 8.5 cm; at most 300 blank at a time) or order a roll, which an admin issues, prints and mails.
- **Signing up to sell** is six short steps (`src/pages/sell/Join.tsx`). For each licence or registration the seller types the number, sends a photo of it, or both. Photos are re-encoded on the phone (no camera metadata) and kept in the private `seller-documents` bucket, in a folder per person, which only that person and the team can open. In **Admin → Sellers** the team sees the photos. Approving deletes them (the files through Storage, then `admin_forget_licence_photos`), and "Delete licence photos" does it for anyone else. Farm registration is voluntary in New Brunswick, so farmers without one can apply as **small producers**. The team checks them another way (a call or a visit). Buyers see **Licensed** or **Small producer** on the seller, and small producers' farm food passes the "seller approved" check.
- **Add batch:** the server checks that the label exists, is blank and belongs to this seller. It then runs the automatic checks: seller approved, right product, in season, realistic amount, fresh in-app photo, photo place, and label belongs to the seller. If everything passes, the label activates and the batch goes live. Otherwise the batch is **held** off the map until an admin reviews it.
- **Label page:** every view looks the code up on the server and records a scan with only an approximate city and a hashed device id. Copy-detection rules flag codes that were never issued, blank labels, too many phones for the batch size, scans far from the sale, and scans long after the food should be gone.
- To tune any threshold, edit `supabase/thresholds.sql` and run it again in the SQL editor.

## Security and privacy

- Every table has row-level security. Sellers can change only their own pin, batches and orders. Buyers see only their own orders. Credentials are visible only to the seller and admins.
- The browser never writes to labels, batches, orders, scans or flags. Those changes go through server functions (`supabase/migrations/*_functions.sql`) that check who is calling. Label lookups, received emails and one-click unsubscribes use the service-role key, and only inside `api/label.ts`, `api/inbound-email.ts` and `api/stop-emails.ts`.
- If a seller uses a pickup spot, their farm or wharf location is stored only in the private schema, never in a public table. Phone numbers come back only when **Show my phone number** is on.
- Photos are taken in the app and re-encoded on the phone, which strips EXIF and GPS data. The photo's coordinates are never stored; only the result of the photo-place check is kept.
- Sign-up, label checks, new batches, orders and label lookups are rate limited. Admin actions are logged in `private.admin_log`. No card data exists anywhere: buyers pay at pickup.

## Email

One sender, [Resend](https://resend.com) (free up to 3,000 emails a month), sends everything: password resets and other account emails (the Supabase Send Email hook calls `public.send_auth_email`), order updates for buyers, new-order emails for sellers, seller approvals, the daily email to people who follow a seller, and notes to the team about new applications and contact messages. It's off until you switch it on in **Admin → Email**:

1. Create a Resend account, add your domain under **Domains** and add the DNS records it shows at your domain provider.
2. Create an API key with full access (sending access is enough to send, but replies need full access to be read). In **Admin → Email**, paste the key (it goes into Supabase Vault and is never shown again) and a sender on that domain, e.g. `Local Root <hello@your-domain.ca>`.
3. Press **Send me a test**. The list below it shows what Resend did with every email.

Replies come back the same way. When someone replies to a Local Root email or writes to the sender address, it lands in **Admin → Messages** and the team gets a note. The team answers from there, so every answer goes out from the Local Root address. To switch it on:

1. In Resend, open **Domains → your domain**, switch on **Receiving** and add the MX record it shows (on the bare domain; Local Root has no other mailbox there).
2. In Resend, open **Webhooks → Add Webhook** with the address `https://<your site>/api/inbound-email` and the event `email.received`. The function reads each email back from Resend with the saved key, so a made-up call can't add anything. It keeps only the new text (quoted earlier messages are cut off), skips out-of-office replies, mailing lists, bounces and spoofed senders, and saves at most 10 emails an hour from one sender.
3. Send an email to the sender address. **Admin → Email → Replies** shows when the last one arrived, or why one couldn't be read.

Until then nothing is sent and every email is logged as "not sent". Without your own domain, Resend's test sender only delivers to the address you signed up to Resend with. Example accounts (`@example.com`) never get email. Supabase's own limit of `email_sent` per hour (`[auth.rate_limit]`) still applies to account emails.

## Follow a seller

Every seller has a public page, `/s/<id>`, like a social profile: how many batches are for sale now, how many foods they sell and how many people follow them (never who), then their foods, what's for sale and where to find them (`seller_stats`). The pin, the listing and Account link to it.

Buyers tap **Follow** there, or on a seller's pin or listing (signed out, it asks them to sign in first). Following only follows: it adds the seller to **Account → Sellers you follow** and to the Shop's **Following** filter. Like turning on post notifications on Instagram, the buyer turns on notifications themselves with the bell next to **Following**: some of the seller's foods, or "anything new they list" (`set_follow_notify`, stored in `follows.notify` / `follows.notify_all`). Notifications go out by email, at most one a day. Nothing picked means off. The seller has no part in this. Only the buyer sees who they follow. A seller's **Today** page shows only how many people follow them (`my_followers`), never who or what they picked. The seller app's top bar has a notifications bell, like Instagram's: a number for what's new since the seller last opened it, and the list. For now it only holds "New follower" with when, never who (`my_follower_notices`; opening it calls `seen_follower_notices`). Other kinds of notifications can go there later.

Once a day, at `follow.email_hour` (4 p.m. Moncton time), each buyer gets **one** email with the batches of the foods they picked that the sellers they follow listed since the last one (at most a day back) that are still for sale (`private.send_follow_emails`, run by the pg_cron job `local-root-follow-emails`). Example sellers' listings never go out, and example accounts never get email. To leave room on Resend's free plan (about 100 emails a day) for orders and password resets, at most `follow.max_emails_per_day` (50) go out in a day; anyone left over is first in line the next day. Set `follow.emails` to `false` in `supabase/thresholds.sql` to stop them all.

Every email has a **Stop these emails** link (`/stop-emails?t=<code>`) that works with one tap and no sign-in, and a `List-Unsubscribe` header, so mail apps' own Unsubscribe button works too (`api/stop-emails.ts`, which uses the same `SUPABASE_URL` and service-role key as the label API). The demo buyer, Sam, starts out following Marc for smelt and lobster after every reset; real people's follows of example sellers are kept through the reset.

## Errors (Admin → Errors)

When a screen crashes, a script error goes unhandled, or a server function answers with an error nobody expected (a missing function, a permission problem, a timeout), the live site sends a short report (`src/lib/errors.ts` → `report_error`). The same problem on the same page is counted on one card, with how often it happened, the page, the browser, the site version (the commit Vercel built) and the account if someone was signed in. The team gets an email the first time a new problem appears, or when one marked fixed comes back, at most 5 a day. Plain answers people are meant to see ("Your seller account is waiting for approval"), weak signal and browser-extension noise are left out. Reports come only from the live site (`LIVE_HOSTS`); set `VITE_REPORT_ERRORS=true` to send them from anywhere. Each visitor can send 30 an hour, and reports are deleted 90 days after the problem was last seen.

A tab left open while a new version goes live can't load the old version's files. The site then reloads once to pick up the new version instead of showing an error.

## Traction (Admin → Traction)

Real visitors, accounts, sellers, orders, label scans and price reports, with daily charts, where visits come from and the most-viewed pages. **Copy summary** gives a few lines for a deck. Visits are counted on the live site only (`LIVE_HOSTS` in `src/lib/site.ts`), without cookies: the server hashes the network address and browser with a salt that changes every day, never stores the address, and leaves out bots and admins. Example accounts and the team are left out of every count. Add `?ref=<name>` to links you share (posters, emails, the pitch deck) to see them as a source.

## Foods and seasons

`products.sellable` and `products.rules_note` hold what Local Root can sell and why (checked against DFO on 2026-12-02): Atlantic mackerel (commercial fishery closed since 2022) and striped bass (no commercial fishery since 1996) are not sellable; herring is fall only; haddock is sold whole, because filleting needs a processing licence. `public.product_seasons` holds seasons by fishing area (lobster LFAs 23, 25, 35, 36 and 38) and for smelt; other foods use `season_months`. A fisher picks their lobster area when applying, and each batch's "In season" check uses it. DFO moves the dates a few days each year, so check them each season.

## Tests

The database tests run on a plain local Postgres; Docker isn't needed. They apply every migration and the seed to a throwaway database, then check row-level security and the server functions as anon, buyer, Marc, Lise, a new seller and an admin. "Today" is pinned to September 1 (lobster season) so the example world is the same on every run; set `LANDED_TODAY=YYYY-MM-DD` to build it for another day:

```bash
PGHOST=localhost PGPORT=5432 PGUSER=postgres npm run db:test
```

`npm run check` runs the typecheck, the linter (`npm run lint`) and the production build. GitHub runs the same checks on every push to `main` or `landed` and on every pull request (`.github/workflows/checks.yml`).

## Project layout

```
api/label.ts                 label lookup (Vercel edge function, service-role key)
api/inbound-email.ts         received email → Admin → Messages (Resend webhook, service-role key)
api/stop-emails.ts           one-click "stop these emails" for mail apps (follower emails, service-role key)
src/label/                   public label page, loaded on its own so it stays small
src/pages/                   app screens (Shop, Prices, Orders…); sell/ for sellers; admin/
src/pages/site/              public pages: for sellers, try, about, contact, privacy, terms
src/lib/site.ts              company name, contact email and legal date used on public pages
src/lib/                     Supabase client, auth, queries, prices, formatting
supabase/migrations/         schema + RLS, server functions, sample world, storage/realtime/cron, emails
supabase/thresholds.sql      every tunable number in one place
supabase/seed.sql            loads the sample world (re-runnable)
supabase/tests/              local Postgres test harness and checks
scripts/images/              sources for the link preview (og.png) and home-screen icons; rebuild with make.sh
```

The link preview points at `https://localroot.ca/og.png` (set in `index.html`). Change it there if the live address changes.

## Before the pilot

- **Backups.** The Supabase project is on the free plan, which keeps no backups. Before the first real seller's orders, move it to Supabase Pro (daily backups kept 7 days) or start a regular copy of the database. Admin shows this reminder once a real seller is approved.

- The map uses OpenFreeMap (free, no key, no usage cap, but no uptime guarantee). If the pilot needs one, self-host the tiles or move to a paid provider.
- Set `checks.demo_skip_photo_place` and `demo.nightly_reset` to `false` in `supabase/thresholds.sql` once the example sellers are no longer needed. The morning reset only replaces example data, so real sellers are safe either way.
- Check the lobster and smelt dates in `public.product_seasons` against DFO each season, and confirm the open questions (clams, mussels, gaspereau, shucked scallops) with DFO and NB Health.
- The daily email to followers counts as a commercial email under Canada's anti-spam law (CASL), which asks for a mailing address in each one. Add Local Root's address to the email footer (`private.email_html`) before real buyers follow real sellers.
- Have a lawyer review `/privacy` and `/terms` (plain-language drafts written from what the code collects) before real sellers join.
- The "Preview" notice at the top of every page and on label pages says the data is examples. Remove `PreviewBanner` and the line in `src/label/LabelPage.tsx` once real sellers are live.
