-- ============================================================
-- Consistent no-organiser-strike policy for user-created
-- tournaments, and checker reporting exclusion for admin-only
-- user-created tournaments.
-- ============================================================

-- 1. Cancelling a user-created tournament never adds an organiser strike.
create or replace function public.cancel_tournament_internal(p_tournament uuid, p_reason text, p_by uuid, p_strike boolean default false)
returns void
language plpgsql
security definer
set search_path to public, pg_temp
as $$
declare
  v_t public.tournaments;
  v_player record;
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then return; end if;
  if v_t.status in ('completed','cancelled') then return; end if;

  update public.tournaments
  set status = 'cancelled', cancelled_reason = p_reason, cancelled_by = p_by, settled_at = now()
  where id = p_tournament;

  for v_player in select * from public.tournament_participants where tournament_id = p_tournament loop
    if v_t.entry_fee > 0 and not v_player.refunded then
      perform public.wallet_credit(v_player.user_id, v_t.entry_fee, 'refund', 'tournament', v_t.id::text,
        'Refund — ' || v_t.title || ' cancelled', null, p_by);
      update public.tournament_participants set refunded = true where id = v_player.id;
    end if;
    perform public.notify(
      v_player.user_id,
      'Tournament cancelled — refunded',
      '"' || v_t.title || '" was cancelled. ' ||
        case when v_t.entry_fee > 0 then 'Your entry fee was returned to your wallet.' else 'No entry fee was charged.' end,
      'warning',
      '/app/wallet'
    );
  end loop;

  perform public.notify(v_t.organiser_id, 'Tournament cancelled',
    '"' || v_t.title || '" was cancelled. Reason: ' || p_reason, 'warning',
    '/organiser/tournaments/' || p_tournament);

  if p_strike and not coalesce(v_t.is_user_created, false) then
    perform public.apply_strike(v_t.organiser_id, 'Tournament cancelled by organiser: ' || p_reason);
  end if;

  perform public.write_audit('tournament_cancelled', 'tournament', p_tournament::text,
    jsonb_build_object('reason', p_reason, 'refunded_count', v_t.joined_count));
end;
$$;

-- 2. Reporting: checkers cannot report in admin-only user-created
--    tournaments, and user-created tournaments never add organiser strikes.
create or replace function public.report_and_ban_cheater(p_tournament uuid, p_player uuid, p_reason text, p_penalise_organiser boolean default false)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_p public.profiles;
  v_part record;
  v_is_admin boolean;
  v_is_checker boolean;
  v_s public.app_settings;
  v_window int;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Give a reason (at least 3 characters).';
  end if;

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;

  v_is_admin := public.is_admin();
  v_is_checker := public.is_checker();
  v_s := public.settings_row();

  if not (
    v_is_admin
    or v_t.organiser_id = v_user
    or (
      v_is_checker
      and not v_t.is_private
      and not (coalesce(v_t.is_user_created, false) and coalesce(v_s.user_tournaments_admin_verify_no_checker, false))
      and (v_t.status in ('awaiting_verification', 'disputed') or v_t.checker_id = v_user)
    )
  ) then
    raise exception 'You are not allowed to report in this tournament.';
  end if;

  v_window := coalesce(v_s.report_window_hours, 10);
  if v_t.ended_at is null then raise exception 'Match has not ended yet.'; end if;
  if now() > v_t.ended_at + make_interval(hours => v_window) then
    raise exception 'The %-hour report window has closed.', v_window;
  end if;

  if p_player is null or p_player = v_user then raise exception 'Choose a different player.'; end if;
  if p_player = v_t.organiser_id then raise exception 'Cannot ban the organiser from this action.'; end if;
  if not exists (
    select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_player
  ) then raise exception 'Player is not part of this tournament.'; end if;

  select * into v_p from public.profiles where id = p_player for update;
  if not found then raise exception 'Player not found.'; end if;
  if v_p.is_admin then raise exception 'Cannot ban an admin account from this action.'; end if;
  if public.is_banned_now(p_player) then raise exception 'This player is already banned.'; end if;

  update public.profiles
  set is_banned = true, banned_until = null, ban_reason = trim(p_reason), points = 0
  where id = p_player;

  insert into public.bans (user_id, banned_by, reason, until)
  values (p_player, v_user, trim(p_reason), null);

  perform public.notify(p_player, 'Account banned',
    'Your account was banned for unfair play (suspected cheating/hacking) in "' || v_t.title || '".',
    'ban', '/app/support');

  if v_t.status not in ('completed','cancelled') and v_t.entry_fee > 0 then
    for v_part in
      select user_id from public.tournament_participants where tournament_id = p_tournament and user_id <> p_player
    loop
      perform public.wallet_credit(v_part.user_id, v_t.entry_fee, 'refund', 'tournament', v_t.id::text,
        'Refund: match ended unfair due to suspected cheating/hacking.', null);
      perform public.notify(v_part.user_id, 'Refund issued',
        'Match "' || v_t.title || '" ended unfair due to suspected cheating/hacking. Your entry fee has been refunded.',
        'payment', '/app/wallet');
    end loop;
    update public.tournaments set status = 'cancelled', cancelled_reason = 'Cancelled: cheating reported', settled_at = now() where id = p_tournament;
  end if;

  if p_penalise_organiser and v_t.organiser_id is not null and not coalesce(v_t.is_user_created, false) then
    perform public.apply_strike(v_t.organiser_id, 'Reported for unfair match handling: ' || v_t.title);
  end if;

  perform public.write_audit('player_banned_fair_report', 'tournament', p_tournament::text,
    jsonb_build_object(
      'banned_user', p_player,
      'reported_by', v_user,
      'reason', left(trim(p_reason), 500),
      'penalise_organiser', coalesce(p_penalise_organiser, false) and not coalesce(v_t.is_user_created, false)
    ));
  perform public.notify(v_t.organiser_id, 'Player banned (report)',
    'A player was banned for unfair play in "' || v_t.title || '". Refunds issued to others where applicable.',
    'warning', '/organiser/tournaments/' || p_tournament::text);
end;
$$;

-- 3. Auto-cancel in system_tick never adds organiser strikes for
--    user-created tournaments.
create or replace function public.system_tick()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s public.app_settings;
  v_t record;
  v_player record;
  v_deadline_hours int;
  v_verify_extra int;
  v_grace int;
  v_reveal int;
begin
  perform public.release_all_locked();
  v_s := public.settings_row();

  -- auto cancel if match was not started within grace window
  for v_t in
    select t.id, t.title, t.organiser_id, t.start_time, t.is_user_created,
           exists(select 1 from public.tournament_credentials c where c.tournament_id=t.id) as has_creds
    from public.tournaments t
    where t.status in ('upcoming','full')
      and t.started_at is null
      and t.start_time < now()
  loop
    v_grace := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_start_grace_minutes, 5) else coalesce(v_s.org_start_grace_minutes, 5) end;
    if now() > v_t.start_time + make_interval(mins => v_grace) then
      perform public.cancel_tournament_internal(
        v_t.id,
        case when not v_t.has_creds
          then 'Auto-cancelled: room ID/password were not added before start time.'
          else 'Auto-cancelled: organiser did not start the match within ' || v_grace || ' minutes of start time.' end,
        null,
        false
      );
      if not coalesce(v_t.is_user_created, false) then
        perform public.apply_strike(
          v_t.organiser_id,
          case when not v_t.has_creds
            then 'Room details missing at start time: ' || v_t.title
            else 'Did not start match on time: ' || v_t.title end
        );
      end if;
    end if;
  end loop;

  -- room unlock notification at configured reveal time
  for v_t in
    select t.id, t.title, t.start_time, t.is_user_created, c.room_id, c.room_pass
    from public.tournaments t
    join public.tournament_credentials c on c.tournament_id = t.id
    where t.status in ('upcoming','full')
      and t.start_time > now()
      and t.start_time - interval '1 day' <= now()
  loop
    v_reveal := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_room_reveal_minutes, 5) else coalesce(v_s.org_room_reveal_minutes, 5) end;
    if now() >= v_t.start_time - make_interval(mins => v_reveal) then
      for v_player in
        select p.user_id, p.slot_no from public.tournament_participants p
        where p.tournament_id = v_t.id
          and not exists (
            select 1 from public.notifications n
            where n.user_id = p.user_id
              and n.link = '/app/tournaments/' || v_t.id
              and n.title = 'Room unlocked'
          )
      loop
        perform public.notify(
          v_player.user_id,
          'Room unlocked',
          'Slot #' || v_player.slot_no || ' | "' || v_t.title || '" | Room ID: ' || v_t.room_id || ' | Password: ' || v_t.room_pass,
          'match',
          '/app/tournaments/' || v_t.id
        );
      end loop;
    end if;
  end loop;

  -- live matches not completed within result deadline
  for v_t in
    select id, title, start_time, started_at, is_user_created from public.tournaments where status = 'live'
  loop
    v_deadline_hours := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_result_deadline_hours, 6) else coalesce(v_s.org_result_deadline_hours, 6) end;
    if coalesce(v_t.started_at, v_t.start_time) + make_interval(hours => v_deadline_hours) < now() then
      perform public.cancel_tournament_internal(
        v_t.id,
        'Auto-cancelled: the match was not completed within ' || v_deadline_hours || ' hours of start time.',
        null,
        false
      );
    end if;
  end loop;

  -- submitted results not verified in time
  for v_t in
    select id, title, start_time, started_at, result_submitted_at, is_user_created
    from public.tournaments where status in ('awaiting_verification','disputed')
  loop
    v_deadline_hours := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_result_deadline_hours, 6) else coalesce(v_s.org_result_deadline_hours, 6) end;
    v_verify_extra := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_verify_extra_hours, 1) else coalesce(v_s.org_verify_extra_hours, 1) end;
    if greatest(
         coalesce(v_t.started_at, v_t.start_time) + make_interval(hours => v_deadline_hours),
         coalesce(v_t.result_submitted_at, now()) + make_interval(hours => v_verify_extra)
       ) < now() then
      perform public.cancel_tournament_internal(
        v_t.id,
        'Auto-cancelled: the submitted result was not approved within the verification window.',
        null,
        false
      );
    end if;
  end loop;
end;
$$;

-- 4. Align live stored terms, privacy policy and announcement with the
--    configurable rules shown in the app.
update public.app_settings
set privacy_policy = $privacy_068$APKA TOURNAMENT — PRIVACY POLICY
Last updated: 15 December 2026

1. Who we are
Apka Tournament is a skill-based online tournament platform for games such as Free Fire, BGMI, Ludo, Carrom, Call of Duty Mobile and Valorant. We operate the app, website and wallet used to join tournaments and receive payouts.

2. Information we collect
• Account details: username, full name, email address, mobile number and password (stored as a secure hash by our authentication provider).
• Gaming details: in-game name and game UID submitted when joining a tournament.
• Payments: UPI ID, UPI QR images, UTR/reference numbers, payment screenshots, withdrawal details and wallet transaction history.
• Match proof: winner screenshots, screen-recording links and room credentials shared for verification.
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
You must be 18 or older to add money or withdraw. One account per person. Boosting, account sharing, teaming, fake proof, modified apps and abusing room credentials can lead to warnings, point deductions, suspension or a permanent ban.

9. Refunds
If a tournament is cancelled by the organiser, admin or the automatic result deadline set by the platform, entry fees are returned automatically to the wallet. Withdrawal requests are reviewed manually.

10. Contact
Use in-app Support or email apnatournament3@gmail.com. Grievance requests are acknowledged within 48 hours.

11. User-created (paid) tournaments
If you create a tournament using the “Create your own tournament” feature, the creation fee shown at publish time is charged from your wallet immediately and is non-refundable. Prize amounts shown in the preview are calculated from the collected pool of filled slots. If your tournament does not fill enough players, or if any issue occurs due to your actions (for example not providing room details on time, sharing wrong details, or poor management), the platform and admin are not responsible. You are solely responsible for your tournament. The platform does not guarantee participants or outcomes for user-created tournaments.$privacy_068$,
    terms = $terms_068$APKA TOURNAMENT — TERMS OF USE
Last updated: 15 December 2026

1. Apka Tournament is a platform for skill-based gaming competitions. You must be 18+ to transact.
2. One account per person. Your username, phone and email must be accurate and unique.
3. Entry fees are deducted from your wallet when you join. Slots are assigned randomly.
4. Room ID and password unlock shortly before the scheduled start (as set by the platform). Sharing them with non-participants is prohibited.
5. The organiser must submit the winner and full-match recording within the allowed time after start (as set by the platform). A scam checker (not the organiser) or an admin verifies the proof; private tournaments and admin-only user-created tournaments are verified by admin only. If proof is not submitted/approved in time, the match may be cancelled and entry fees refunded as per rules.
6. Prize split is calculated by the platform from the actual collected pool: winner, organiser, checker and platform shares are shown before you join. A partially filled tournament is split using the same percentages.
7. Winner prizes are held for the platform-configured hold period before withdrawal (or credited immediately when no hold is configured). All withdrawals are paid manually after review to the UPI ID provided.
8. Abuse, fake UTRs, duplicate accounts, collusion, hacking, account sharing or fake proof can lead to balance holds, bans and forfeiture. Admin decisions on cheating are final after review.
9. Organiser-created tournaments receive a strike for cancellations, missed start windows, rejected proof, or when an admin adds a strike after reviewing an unfair-play report. User-created tournaments do not add organiser strikes. Three strikes suspend organiser tools.
10. The platform may enter maintenance mode. Affected tournaments are cancelled and entry fees refunded automatically.
11. Disputes are reviewed using the uploaded proof and audit trail. Attempting to fake a screenshot, submit another match's recording or collude with a checker is grounds for a permanent ban and forfeiture of the disputed amount.
12. Payments are manual. We are not responsible for delays caused by incorrect UPI details supplied by you.
13. This app is not affiliated with Garena, Krafton, Ludo King, Carrom Pool, Activision or Riot Games. All game names are trademarks of their respective owners.$terms_068$
where id = 1;

