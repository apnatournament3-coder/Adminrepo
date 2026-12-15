-- Seed catalog + default legal copy. Safe to re-run.

insert into public.games (name, slug, modes, team_types, is_active, sort_order)
values
  ('Free Fire', 'free-fire', array['Battle Royale','Clash Squad','Lone Wolf','Free For All'], array['Solo','Duo','Squad'], true, 1),
  ('BGMI', 'bgmi', array['Battle Royale','Clash Squad','TDM','Arena'], array['Solo','Duo','Squad'], true, 2),
  ('Ludo', 'ludo', array['Classic','Quick Ludo','Team Ludo'], array['Solo','Duo','Squad'], true, 3),
  ('Carrom', 'carrom', array['Classic','Freestyle','Disc Pool'], array['Solo','Duo'], true, 4),
  ('Call of Duty Mobile', 'cod-mobile', array['Battle Royale','Multiplayer','Search & Destroy'], array['Solo','Duo','Squad'], true, 5),
  ('Valorant', 'valorant', array['Competitive','Deathmatch','Spike Rush'], array['Solo','Duo','Squad'], true, 6)
on conflict (name) do update set
  slug = excluded.slug,
  modes = excluded.modes,
  team_types = excluded.team_types,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

update public.app_settings set
  upi_id = coalesce(nullif(upi_id, ''), 'apkatournament@upi'),
  upi_name = coalesce(nullif(upi_name, ''), 'Apka Tournament'),
  support_email = coalesce(support_email, 'support@apkatournament.com'),
  privacy_policy = coalesce(privacy_policy, $policy$
APKA TOURNAMENT — PRIVACY POLICY

Last updated: 15 December 2026

1. Who we are
Apka Tournament is a skill-based online tournament platform for games such as Free Fire, BGMI, Ludo, Carrom, Call of Duty Mobile and Valorant. We operate the app, website and wallet used to join tournaments and receive payouts.

2. Information we collect
• Account details: username, full name, email address, mobile number and password (stored only as a secure hash by our authentication provider).
• Gaming details: in-game name and game UID submitted when joining a tournament.
• Payments: UPI ID, UPI QR images, UTR/reference numbers, payment screenshots, withdrawal details and wallet transaction history.
• Match proof: winner screenshots, screen-recordings links and room credentials shared for verification.
• Support and safety data: complaints, reports, device/browser information, IP-based rate limits and admin audit logs.

3. Why we use it
• To create and secure your account, verify logins and recover access.
• To collect entry fees, credit prizes and process manual deposits and withdrawals.
• To run tournaments, share room ID/password at the right time and assign slots.
• To investigate cheating, fake payment proof, abusive behaviour and collusion.
• To comply with applicable Indian laws, tax and payment-partner requirements.

4. Payments
Deposits are verified manually against the UTR and screenshot you submit. Withdrawals are paid manually to the UPI ID you provide after review. We never ask for your UPI PIN, OTP, card CVV or banking password. Wallet balances are ledgered; every credit and debit is recorded.

5. Sharing
We share data only with service providers that host the app and database (Supabase), deliver the app (Cloudflare), process payments where enabled (Razorpay/Stripe), and with law enforcement when legally required. We do not sell personal data.

6. Retention and security
Data is retained while your account is active and for the period required for fraud prevention, disputes and legal compliance. Access is protected by row-level security, server-side wallet functions, rate limits and an admin audit log. No system is perfectly secure; report concerns immediately.

7. Your choices
You may update your profile, change your password, disable organiser/checker tools, raise a complaint or request account deletion from Settings/Support. Some records (payments, audits) may be retained where legally necessary.

8. Age and fair play
You must be 18 or older to add money or withdraw. One account per person. Boosting, account sharing, teaming, fake proof, modified apps and abusing room credentials can lead to warnings, point deductions, suspension or a permanent ban. Entry fees may be forfeited where a player is removed for cheating, subject to admin review.

9. Refunds
If a tournament is cancelled by the organiser, admin or the automatic 1-hour safety rule, entry fees are returned automatically to the wallet. Approved deposits and wallet balances are non-transferable. Withdrawal requests are reviewed manually.

10. Contact
Use in-app Support or email support@apkatournament.com. Grievance requests are acknowledged within 48 hours.
$policy$),
  terms = coalesce(terms, $terms$
APKA TOURNAMENT — TERMS OF USE

1. Apka Tournament is a platform for skill-based gaming competitions. You must be 18+ to transact.
2. One account per person. Your username, phone and email must be accurate and unique.
3. Entry fees are deducted from your wallet when you join. Slots are assigned randomly.
4. Room ID and password unlock 5 minutes before the scheduled start. Sharing them with non-participants is prohibited.
5. The organiser must submit the winner and full-match recording within 1 hour. A scam checker (not the organiser) verifies the proof. If proof is missing or not approved within 1 hour, the match is cancelled and every entry fee is refunded automatically.
6. Prize split is calculated by the platform from the actual collected pool: winner, organiser, checker and platform shares are shown before you join. A partially filled tournament is split using the same percentages.
7. Winner prizes are held for 24 hours before withdrawal. All withdrawals are paid manually after review to the UPI ID provided.
8. Abuse, fake UTRs, duplicate accounts, collusion, hacking, account sharing or fake proof can lead to balance holds, bans and forfeiture. Admin decisions on cheating are final after review.
9. Organisers receive a strike for cancellations or rejected proof. Three strikes suspend organiser tools.
10. The platform may enter maintenance mode. Affected tournaments are cancelled and entry fees refunded automatically.
$terms$),
  announcement = coalesce(announcement, 'Welcome to Apka Tournament. Add money, join a match and play fair. Room details unlock 5 minutes before start.'),
  maintenance_message = coalesce(maintenance_message, 'We are improving the app. All affected entry fees are refunded automatically. Please check back soon.')
where id = 1;
