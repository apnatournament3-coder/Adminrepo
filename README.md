# Apka Tournament

**Apka Tournament** is a tournament app for mobile games (Free Fire, BGMI, Ludo, Carrom, COD Mobile, Valorant, …) with four roles — **Admin**, **Organiser**, **Scam Checker** and **Player** — manual UPI/UTR payments, automatic percentage-based prize settlement, wallet history, complaints, bans and a full audit trail.

## Features (as requested)

- **Roles** — Admin, Organiser, Checker (Scam Checker), Player.
- **Payments** — Manual deposits (UTR + screenshot) and withdrawals (UPI ID, phone, UPI QR image), all manually approved by admin.
  - Max **5 payment requests per 24h** and a **30-minute cooldown** between requests.
- **Prizes** — Percentages of the collected pool are split server-side (winner 40%, organiser 20%, checker 20%, admin 20% by default; editable in Admin settings, must total 100%). Winner's prize is locked for 24h. Partially filled tournaments work the same (e.g. 40 entries × 10 = 400 → 160/80/80/80).
- **Flows** — join by game name + UID (wallet must be funded first, entry fee auto-deducted, random slot assigned); room ID/password set by organiser, revealed 5 minutes before start; popup to joined players; sharing credentials = banned; match must start on time; result window is 1 hour; unapproved results auto-cancel and refund everyone.
- **Verification** — organiser submits result + full-screen recording link + winner screenshot; checker (not organiser) approves; organiser strike on mistakes/self-cancel; 3 strikes → points deducted + access revoked; admin can resolve disputes (settle/cancel).
- **Hidden admin** — tap the app logo 10 times in Settings → admin password prompt, max 3 attempts/day.
- **Admin panel** — overview (total money, own share, users' money, organiser money, checker money, all rupee movements per username), users, deposits, withdrawals, tournaments, complaints, wanted list, games, settings (UPI QR/ID, shares, payment limits, Razorpay/Stripe toggle, privacy policy, terms, support email, announcement), audit log, role grants (organiser/checker/admin), ban for 24h/7d/1m/1y/permanent (or lift), maintenance mode (cancels active tournaments + refunds).
- **Security** — RLS everywhere; internal SQL functions revoked from `anon`/`authenticated`; Supabase edge function for login/recovery/admin password (PBKDF2-SHA256, 210k iterations); forgot password needs exact username + phone + email.

## Tech stack

- Frontend: Vite + React 19 + TypeScript + react-router-dom 7 + Supabase JS + lucide-react + react-qr-code.
- Backend: Supabase (Postgres, RLS, security-definer RPCs, pg_cron tick every 2 min, realtime, storage).
- Hosting: Cloudflare Pages (static) or any static host.
- Android: Capacitor (`com.apkatournament.app`).

## Quick start (local web)

```bash
cd apka-tournament
pnpm install
cp .env.example .env      # then fill in your Supabase project URL + anon key
pnpm dev
```

Without Supabase keys the app shell still loads, but login/wallet/tournaments need a connected backend.

## Database setup

Using Supabase CLI:

```bash
supabase init   # if no project link yet
supabase link --project-ref <ref>
supabase db push
supabase functions deploy auth-api --no-verify-jwt
supabase db reset   # seeds games + legal copy
```

Or run the SQL manually in order:
1. `supabase/migrations/20261215000100_init.sql`
2. `supabase/migrations/20261215000200_functions.sql`
3. `supabase/seed.sql`

Required Supabase extensions: `pgcrypto`, `citext`, `pg_cron` (cron part is optional and skipped gracefully if unavailable). Storage buckets `avatars`, `banners`, `receipts`, `proofs` are created by the migration.

Edge function secrets (set with `supabase secrets set` or Dashboard → Settings → Edge Functions):

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (auto-injected by Supabase).
- First-time admin: `ADMIN_SETUP_TOKEN=your-secret` (or set `ADMIN_PASSWORD_HASH` + `ADMIN_PASSWORD_SALT`).
- After setup, admin password can be changed from Settings (admin workspace → Change admin password).

## Deploy to Cloudflare Pages

Push to GitHub; the repo contains `.github/workflows/deploy-web.yml`, which builds and runs `wrangler pages deploy dist`. Required repo secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. (Or deploy `dist/` manually to a Pages project.)

## Android APK

The repo contains `.github/workflows/android.yml`, which builds a debug APK in GitHub Actions (needs `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` secrets). The artifact appears under the workflow run ("apka-tournament-apk"). Locally:

```bash
pnpm build
pnpm exec cap sync android
cd android && ./gradlew assembleDebug
```

## Roles & test flow

1. Sign up (username, full name, email, phone, password).
2. Deposit money (UTR + screenshot) → admin approves from Admin → Payments.
3. Admin grants "Organiser tools" / "Scam checker" access from Admin → Users (role grant) or Settings.
4. Funded player creates a tournament (start ≥10 min, ≤30 days ahead), sets mode/team type/slots/fee.
5. Players join (in-game name + UID), fee auto-deducted, slots assigned.
6. Organiser enters room ID + password (before start).
7. At start time, match goes live automatically; players see room details 5 minutes before start.
8. Organiser submits winner + recording link + screenshot within 1 hour.
9. Checker approves → payouts settle automatically; winner prize unlocks after 24h.

## Example (from requirements)

10 entry fee × 50 players = **500** → winner **200**, organiser **100**, checker **100**, admin **100** (40/20/20/20). Partially filled: 40 × 10 = 400 → 160 / 80 / 80 / 80.

## Project structure

```
src/            React app (pages for each role, lib, contexts, styles)
supabase/       migrations, seed, edge function (auth-api)
scripts/        icon generators (no native deps)
public/         logo, manifest, redirects
android/        Capacitor Android project
.github/workflows  Cloudflare Pages + APK build
```

## Notes / production checklist

- `admin_secrets` / `app_secrets` hold the admin password hash (PBKDF2-SHA256, salt random).
- Internal DB functions (wallet_credit, wallet_debit, settle_tournament, cancel_tournament_internal, system_tick, notify, write_audit, settings_row) are revoked from `anon`/`authenticated`.
- `admin_update_settings` validates the whitelist and forces shares to total 100.
- Withdrawals are debited at request, refunded if admin rejects.
- Winner prize locked for 24h; a periodic tick releases it.
