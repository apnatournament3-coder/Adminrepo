import { supabase } from './supabase'
import type {
  AdminStats,
  AppSettings,
  AuditEntry,
  Complaint,
  Deposit,
  Game,
  JoinResult,
  Notification,
  Participant,
  Payout,
  Profile,
  PublicProfile,
  Tournament,
  UserDetail,
  Wallet,
  WalletTxn,
  WantedEntry,
  Withdrawal,
} from './types'

type Row = any

const num = (v: unknown) => Number(v ?? 0)

function fail(error: { message?: string } | null | undefined): never {
  throw new Error(error?.message || 'Request failed. Please try again.')
}

export async function rpc<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) fail(error)
  return data as T
}

const profileCache = new Map<string, PublicProfile>()
let gameCache: Game[] = []

export function clearApiCache() {
  profileCache.clear()
  gameCache = []
}

const toGame = (r: Row): Game => ({
  id: r.id,
  name: r.name,
  slug: r.slug,
  banner_url: r.banner_url,
  modes: r.modes ?? [],
  team_types: r.team_types ?? [],
  is_active: r.is_active,
  sort_order: r.sort_order ?? 0,
})

const toProfile = (r: Row): Profile => ({
  ...r,
  points: num(r.points),
  strikes: num(r.strikes),
})

export const toTournament = (r: Row): Tournament => ({
  ...r,
  total_slots: num(r.total_slots),
  entry_fee: num(r.entry_fee),
  joined_count: num(r.joined_count),
  payout_total: r.payout_total == null ? null : num(r.payout_total),
})

export async function getGames(includeInactive = false): Promise<Game[]> {
  if (!includeInactive && gameCache.length) return gameCache
  let query = supabase.from('games').select('*').order('sort_order', { ascending: true })
  if (!includeInactive) query = query.eq('is_active', true)
  const { data, error } = await query
  if (error) fail(error)
  const games = (data ?? []).map(toGame)
  if (!includeInactive) gameCache = games
  return games
}

export async function getSettings(): Promise<AppSettings | null> {
  const { data, error } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle()
  if (error) fail(error)
  if (!data) return null
  return {
    ...data,
    winner_share: num(data.winner_share),
    organiser_share: num(data.organiser_share),
    checker_share: num(data.checker_share),
    admin_share: num(data.admin_share),
    min_deposit: num(data.min_deposit),
    min_withdrawal: num(data.min_withdrawal),
    user_tournament_create_fee: num(data.user_tournament_create_fee),
    tournament_promotion_fee: num(data.tournament_promotion_fee),
    tournament_promotion_minutes: num(data.tournament_promotion_minutes),
    user_tournament_winner_share: num(data.user_tournament_winner_share),
    org_min_start_lead_minutes: num(data.org_min_start_lead_minutes),
    user_min_start_lead_minutes: num(data.user_min_start_lead_minutes),
    join_close_minutes_before_start: num(data.join_close_minutes_before_start),
    room_reveal_minutes_before_start: num(data.room_reveal_minutes_before_start),
    room_add_grace_minutes_after_start: num(data.room_add_grace_minutes_after_start),
    result_deadline_hours: num(data.result_deadline_hours),
    org_join_close_minutes: num(data.org_join_close_minutes),
    user_join_close_minutes: num(data.user_join_close_minutes),
    org_room_reveal_minutes: num(data.org_room_reveal_minutes),
    user_room_reveal_minutes: num(data.user_room_reveal_minutes),
    org_room_add_grace_minutes: num(data.org_room_add_grace_minutes),
    user_room_add_grace_minutes: num(data.user_room_add_grace_minutes),
    org_result_deadline_hours: num(data.org_result_deadline_hours),
    user_result_deadline_hours: num(data.user_result_deadline_hours),
    org_start_open_minutes: num(data.org_start_open_minutes),
    user_start_open_minutes: num(data.user_start_open_minutes),
    org_start_grace_minutes: num(data.org_start_grace_minutes),
    user_start_grace_minutes: num(data.user_start_grace_minutes),
    org_verify_extra_hours: num(data.org_verify_extra_hours),
    user_verify_extra_hours: num(data.user_verify_extra_hours),
    prize_hold_hours: num(data.prize_hold_hours),
    report_window_hours: num(data.report_window_hours),
    enable_admin_cleanup: Boolean(data.enable_admin_cleanup),
  }
}

async function getPublicProfiles(ids: string[]): Promise<Map<string, PublicProfile>> {
  const missing = [...new Set(ids.filter((id) => id && !profileCache.has(id)))]
  if (missing.length) {
    const { data, error } = await supabase
      .from('public_profiles')
      .select('*')
      .in('id', missing)
    if (error) fail(error)
    for (const p of data ?? []) {
      profileCache.set(p.id, { ...p, points: num(p.points) })
    }
  }
  const out = new Map<string, PublicProfile>()
  for (const id of ids) {
    const p = profileCache.get(id)
    if (p) out.set(id, p)
  }
  return out
}

export async function hydrateTournaments(rows: Row[]): Promise<Tournament[]> {
  const gameIds = [...new Set(rows.map((r) => r.game_id).filter(Boolean))]
  const { data: games } = await supabase.from('games').select('*').in('id', gameIds)
  const gameMap = new Map<string, Game>((games ?? []).map((g) => [g.id, toGame(g)]))
  const people = await getPublicProfiles(
    rows.flatMap((r) => [r.organiser_id, r.winner_id]).filter(Boolean) as string[],
  )
  const promoMap = new Map<string, string>()
  if (rows.length) {
    const ids = rows.map((r) => r.id as string)
    const { data: promos } = await supabase
      .from('tournament_promotions')
      .select('tournament_id, ends_at')
      .in('tournament_id', ids)
      .gt('ends_at', new Date().toISOString())
    for (const p of promos ?? []) {
      const cur = promoMap.get(p.tournament_id)
      if (!cur || new Date(p.ends_at) > new Date(cur)) promoMap.set(p.tournament_id, p.ends_at)
    }
  }
  return rows.map((row) => {
    const t = toTournament(row)
    t.game = gameMap.get(t.game_id) ?? null
    t.organiser = people.get(t.organiser_id) ?? null
    t.winner = t.winner_id ? people.get(t.winner_id) ?? null : null
    ;(t as any).promoted_until = promoMap.get(t.id) ?? null
    return t
  })
}

export interface TournamentFilters {
  status?: string[]
  gameId?: string
  organiserId?: string
  search?: string
  includePrivate?: boolean
  limit?: number
}

export async function getTournaments(filters: TournamentFilters = {}): Promise<Tournament[]> {
  let query = supabase
    .from('tournaments')
    .select('*')
    .order('start_time', { ascending: true })
    .limit(filters.limit ?? 100)
  if (!filters.includePrivate && !filters.organiserId) query = query.eq('is_private', false)
  if (filters.status?.length) query = query.in('status', filters.status)
  if (filters.gameId) query = query.eq('game_id', filters.gameId)
  if (filters.organiserId) query = query.eq('organiser_id', filters.organiserId)
  if (filters.search) query = query.ilike('title', `%${filters.search}%`)
  const { data, error } = await query
  if (error) fail(error)
  const list = await hydrateTournaments(data ?? [])
  list.sort((a, b) => {
    const ap = a.promoted_until && new Date(a.promoted_until) > new Date() ? 1 : 0
    const bp = b.promoted_until && new Date(b.promoted_until) > new Date() ? 1 : 0
    if (ap !== bp) return bp - ap
    return new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
  })
  return list
}

export async function getTournamentByJoinCode(code: string): Promise<{ id: string; title: string; join_code: string; is_private: boolean; status: string }> {
  const { data, error } = await supabase.rpc('get_tournament_by_join_code', { p_code: code })
  if (error) fail(error)
  return data as any
}

export async function getTournament(id: string, userId?: string): Promise<Tournament | null> {
  const { data, error } = await supabase.from('tournaments').select('*').eq('id', id).maybeSingle()
  if (error) fail(error)
  if (!data) return null
  const [tournament] = await hydrateTournaments([data])
  if (userId) {
    const { data: entry } = await supabase
      .from('tournament_participants')
      .select('*')
      .eq('tournament_id', id)
      .eq('user_id', userId)
      .maybeSingle()
    if (entry) tournament.my_entry = toParticipant(entry)
  }
  return tournament
}

const toParticipant = (r: Row): Participant => ({
  ...r,
  slot_no: num(r.slot_no),
  prize: num(r.prize),
})

export async function getMyEntry(tournamentId: string, userId: string): Promise<Participant | null> {
  const { data, error } = await supabase
    .from('tournament_participants')
    .select('*')
    .eq('tournament_id', tournamentId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) fail(error)
  return data ? toParticipant(data) : null
}

export interface MyEntry {
  participant: Participant
  tournament: Tournament | null
}

export async function getMyEntries(userId: string): Promise<MyEntry[]> {
  const { data, error } = await supabase
    .from('tournament_participants')
    .select('*, tournament:tournaments(*)')
    .eq('user_id', userId)
    .order('joined_at', { ascending: false })
    .limit(120)
  if (error) fail(error)
  const rows = data ?? []
  const rawTournaments = rows.map((r) => r.tournament).filter(Boolean) as Row[]
  const hydrated = await hydrateTournaments(rawTournaments)
  const byId = new Map(hydrated.map((t) => [t.id, t]))
  return rows.map((r) => ({
    participant: toParticipant(r),
    tournament: byId.get(r.tournament_id) ?? null,
  }))
}

export async function getParticipants(tournamentId: string): Promise<Participant[]> {
  const { data, error } = await supabase
    .from('tournament_participants')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('slot_no', { ascending: true })
  if (error) fail(error)
  const rows = data ?? []
  const people = await getPublicProfiles(rows.map((r) => r.user_id))
  return rows.map((r) => ({
    ...toParticipant(r),
    username: people.get(r.user_id)?.username,
    avatar_url: people.get(r.user_id)?.avatar_url,
  }))
}

export interface RoomCredentials {
  room_id: string
  room_pass: string
  reveal_at: string
  revealed: boolean
}

export async function getRoomCredentials(tournamentId: string): Promise<RoomCredentials> {
  return rpc<RoomCredentials>('get_room_credentials', { p_tournament: tournamentId })
}

export async function joinTournament(
  tournamentId: string,
  ign: string,
  gameUid: string,
  joinPassword?: string,
): Promise<JoinResult> {
  return rpc<JoinResult>('join_tournament', {
    p_tournament: tournamentId,
    p_ign: ign,
    p_uid: gameUid,
    p_join_password: joinPassword ?? null,
  })
}

// ---------------- wallet ----------------

export async function getWallet(userId: string): Promise<Wallet> {
  try {
    const data = await rpc<Row>('get_my_wallet')
    if (data) return { ...data, balance: num(data.balance), locked: num(data.locked) } as Wallet
  } catch {
    // fall through to direct read
  }
  const { data, error } = await supabase.from('wallets').select('*').eq('user_id', userId).maybeSingle()
  if (error) fail(error)
  return data
    ? { ...data, balance: num(data.balance), locked: num(data.locked) }
    : { user_id: userId, balance: 0, locked: 0 }
}

const toTxn = (r: Row): WalletTxn => ({ ...r, amount: num(r.amount), balance_after: num(r.balance_after) })

export async function getMyTransactions(userId: string, limit = 60): Promise<WalletTxn[]> {
  const { data, error } = await supabase
    .from('wallet_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) fail(error)
  return (data ?? []).map(toTxn)
}

const toDeposit = (r: Row): Deposit => ({ ...r, amount: num(r.amount) })

export async function getMyDeposits(userId: string): Promise<Deposit[]> {
  const { data, error } = await supabase
    .from('deposits')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) fail(error)
  return (data ?? []).map(toDeposit)
}

const toWithdrawal = (r: Row): Withdrawal => ({ ...r, amount: num(r.amount) })

export async function getMyWithdrawals(userId: string): Promise<Withdrawal[]> {
  const { data, error } = await supabase
    .from('withdrawals')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) fail(error)
  return (data ?? []).map(toWithdrawal)
}

export async function createDeposit(amount: number, utr: string, screenshotPath: string | null) {
  return rpc<{ id: string }>('create_deposit', {
    p_amount: amount,
    p_utr: utr,
    p_screenshot: screenshotPath,
  })
}

export async function requestWithdrawal(input: {
  amount: number
  upiId: string
  phone: string
  qrPath: string | null
}) {
  return rpc<{ id: string }>('request_withdrawal', {
    p_amount: input.amount,
    p_upi: input.upiId,
    p_phone: input.phone,
    p_qr: input.qrPath,
  })
}

// ---------------- notifications ----------------

export async function getMyNotifications(userId: string, limit = 80): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) fail(error)
  return data ?? []
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('read', false)
  if (error) fail(error)
  return count ?? 0
}

export async function markNotificationsRead(): Promise<void> {
  await rpc('mark_notifications_read')
}

export async function markNotificationRead(id: number): Promise<void> {
  await rpc('mark_notification_read', { p_id: id })
}

export function subscribeToNotifications(userId: string, onInsert: (n: Notification) => void) {
  try {
    const channel = supabase
      .channel(`notify-${userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => onInsert(payload.new as Notification),
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') {
          console.warn('Notification realtime subscription error')
        }
      })
    return () => {
      void supabase.removeChannel(channel)
    }
  } catch (err) {
    console.warn('Notification realtime unavailable', err)
    return () => {}
  }
}

// ---------------- sessions / devices ----------------

export interface UserSession {
  session_id: string
  created_at: string
  last_active: string
  device: string | null
  ip: string | null
}

export async function mySessions(): Promise<UserSession[]> {
  const data = await rpc<UserSession[]>('my_sessions')
  return data ?? []
}

export async function revokeMySession(sessionId: string): Promise<number> {
  return rpc<number>('revoke_my_session', { p_session: sessionId })
}

export async function revokeOtherSessions(keepSessionId: string | null = null): Promise<number> {
  return rpc<number>('revoke_other_sessions', { p_keep: keepSessionId })
}

export async function adminUserSessions(userId: string): Promise<UserSession[]> {
  const data = await rpc<UserSession[]>('admin_user_sessions', { p_user: userId })
  return data ?? []
}

export async function adminRevokeUserSessions(userId: string): Promise<number> {
  return rpc<number>('admin_revoke_user_sessions', { p_user: userId })
}

// ---------------- profile / roles ----------------

export async function updateProfile(input: { fullName: string; avatarUrl: string | null }) {
  await rpc('update_profile', { p_full_name: input.fullName, p_avatar_url: input.avatarUrl })
}

export async function toggleMyRole(role: 'organiser' | 'checker' | 'admin', enabled: boolean) {
  await rpc('toggle_my_role', { p_role: role, p_enabled: enabled })
}

export async function fileComplaint(input: {
  againstUsername: string | null
  category: string
  subject: string
  message: string
  attachmentPath: string | null
}) {
  return rpc<{ id: string }>('file_complaint', {
    p_against_username: input.againstUsername || null,
    p_category: input.category,
    p_subject: input.subject,
    p_message: input.message,
    p_attachment: input.attachmentPath,
  })
}

export async function getMyComplaints(userId: string): Promise<Complaint[]> {
  const { data, error } = await supabase
    .from('complaints')
    .select('*')
    .eq('from_user', userId)
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) fail(error)
  return data ?? []
}

// ---------------- organiser ----------------

export interface CreateTournamentInput {
  gameId: string
  title: string
  mode: string
  teamType: string
  totalSlots: number
  entryFee: number
  startTime: string
  bannerUrl: string | null
  rules: string
  customRules: string | null
}

export async function createTournament(input: CreateTournamentInput & {
  joinPassword?: string
  splitWinner?: number
  splitOrganiser?: number
  splitChecker?: number
  splitAdmin?: number
  isPrivate?: boolean
}): Promise<{ id: string }> {
  return rpc<{ id: string }>('create_tournament', {
    p_game: input.gameId,
    p_title: input.title,
    p_mode: input.mode,
    p_team_type: input.teamType,
    p_total_slots: input.totalSlots,
    p_entry_fee: input.entryFee,
    p_start_time: input.startTime,
    p_banner: input.bannerUrl,
    p_rules: input.rules,
    p_custom_rules: input.customRules,
    p_join_password: input.joinPassword ?? null,
    p_split_winner: input.splitWinner ?? null,
    p_split_organiser: input.splitOrganiser ?? null,
    p_split_checker: input.splitChecker ?? null,
    p_split_admin: input.splitAdmin ?? null,
    p_is_private: input.isPrivate ?? false,
  })
}

export async function submitCredentials(tournamentId: string, roomId: string, roomPass: string) {
  await rpc('submit_credentials', {
    p_tournament: tournamentId,
    p_room_id: roomId,
    p_room_pass: roomPass,
  })
}

export async function submitTournamentResult(input: {
  tournamentId: string
  winnerUserId: string
  videoUrl: string
  screenshotPath: string
  note: string
}) {
  await rpc('submit_result', {
    p_tournament: input.tournamentId,
    p_winner: input.winnerUserId,
    p_video: input.videoUrl,
    p_screenshot: input.screenshotPath,
    p_note: input.note,
  })
}

export async function cancelTournament(tournamentId: string, reason: string) {
  await rpc('cancel_tournament', { p_tournament: tournamentId, p_reason: reason })
}

export async function promoteTournament(tournamentId: string): Promise<{ ends_at: string; fee?: number; minutes?: number }> {
  return rpc<{ ends_at: string; fee?: number; minutes?: number }>('promote_tournament', { p_tournament: tournamentId })
}

export async function organiserSetCheckin(participantId: string, checked: boolean) {
  await rpc('organiser_set_checkin', { p_participant: participantId, p_checked: checked })
}

export async function organiserStartMatch(tournamentId: string) {
  await rpc('organiser_start_match', { p_tournament: tournamentId })
}

export async function organiserEndMatch(tournamentId: string) {
  await rpc('organiser_end_match', { p_tournament: tournamentId })
}

export async function reportAndBanCheater(tournamentId: string, playerUserId: string, reason: string, penaliseOrganiser = false) {
  await rpc('report_and_ban_cheater', { p_tournament: tournamentId, p_player: playerUserId, p_reason: reason, p_penalise_organiser: penaliseOrganiser })
}

export async function getTournamentJoinPassword(tournamentId: string): Promise<string | null> {
  const data = await rpc<string | null>('get_tournament_join_password', { p_tournament: tournamentId })
  return data ?? null
}

export async function adminSetTournamentPrivate(tournamentId: string, isPrivate: boolean) {
  await rpc('admin_set_tournament_private', { p_tournament: tournamentId, p_private: isPrivate })
}

export async function verifyTournament(tournamentId: string, approve: boolean, reason: string) {
  await rpc('verify_tournament', {
    p_tournament: tournamentId,
    p_approve: approve,
    p_reason: reason,
  })
}

export async function getCheckedTournaments(userId: string): Promise<Tournament[]> {
  const { data, error } = await supabase
    .from('tournaments')
    .select('*')
    .eq('verified_by', userId)
    .order('verified_at', { ascending: false })
    .limit(50)
  if (error) fail(error)
  return hydrateTournaments(data ?? [])
}

export async function getPayouts(tournamentId: string): Promise<Payout[]> {
  const { data, error } = await supabase
    .from('payouts')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('role')
  if (error) fail(error)
  const rows = data ?? []
  const people = await getPublicProfiles(rows.map((r) => r.user_id))
  return rows.map((r) => ({
    ...r,
    amount: num(r.amount),
    percent: num(r.percent),
    username: people.get(r.user_id)?.username,
  }))
}

// ---------------- admin ----------------

export async function adminStats(): Promise<AdminStats> {
  const data = await rpc<Row>('admin_stats')
  const out = {} as AdminStats
  for (const key of Object.keys(data ?? {})) {
    ;(out as any)[key] = num((data as Row)[key])
  }
  return out
}

export interface AdminUserRow {
  profile: Profile
  balance: number
  locked: number
  joined: number
  organised: number
}

export async function adminSearchUsers(search: string): Promise<AdminUserRow[]> {
  let query = supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(40)
  const q = search.trim().replace(/["()]/g, ' ').replace(/,/g, ' ')
  if (q) query = query.or(`username.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,full_name.ilike.%${q}%`)
  const { data, error } = await query
  if (error) fail(error)
  const profiles = (data ?? []).map(toProfile)
  if (!profiles.length) return []
  const ids = profiles.map((p) => p.id)
  const [{ data: wallets }, { data: joins }, { data: orgs }] = await Promise.all([
    supabase.from('wallets').select('user_id,balance,locked').in('user_id', ids),
    supabase.from('tournament_participants').select('user_id').in('user_id', ids),
    supabase.from('tournaments').select('organiser_id').in('organiser_id', ids),
  ])
  const walletMap = new Map((wallets ?? []).map((w) => [w.user_id, w]))
  const joinCount = new Map<string, number>()
  for (const j of joins ?? []) joinCount.set(j.user_id, (joinCount.get(j.user_id) ?? 0) + 1)
  const orgCount = new Map<string, number>()
  for (const o of orgs ?? []) orgCount.set(o.organiser_id, (orgCount.get(o.organiser_id) ?? 0) + 1)
  return profiles.map((profile) => ({
    profile,
    balance: num(walletMap.get(profile.id)?.balance),
    locked: num(walletMap.get(profile.id)?.locked),
    joined: joinCount.get(profile.id) ?? 0,
    organised: orgCount.get(profile.id) ?? 0,
  }))
}

export async function adminUserDetail(userId: string): Promise<UserDetail> {
  const data = await rpc<Row>('admin_user_detail', { p_user: userId })
  const profile = toProfile(data.profile)
  return {
    profile,
    wallet: {
      ...data.wallet,
      balance: num(data.wallet?.balance),
      locked: num(data.wallet?.locked),
    },
    stats: {
      tournaments_joined: num(data.stats?.tournaments_joined),
      tournaments_organised: num(data.stats?.tournaments_organised),
      tournaments_won: num(data.stats?.tournaments_won),
      checks_done: num(data.stats?.checks_done),
      deposits_total: num(data.stats?.deposits_total),
      withdrawals_total: num(data.stats?.withdrawals_total),
    },
    transactions: (data.transactions ?? []).map(toTxn),
    tournaments: (data.tournaments ?? []).map(toTournament),
  }
}

export async function adminGetDeposits(status?: string): Promise<Deposit[]> {
  let query = supabase.from('deposits').select('*').order('created_at', { ascending: false }).limit(100)
  if (status) query = query.eq('status', status)
  const { data, error } = await query
  if (error) fail(error)
  const rows = data ?? []
  const people = await getPublicProfiles(rows.map((r) => r.user_id))
  return rows.map((r) => ({ ...toDeposit(r), username: people.get(r.user_id)?.username }))
}

export async function adminGetWithdrawals(status?: string): Promise<Withdrawal[]> {
  let query = supabase.from('withdrawals').select('*').order('created_at', { ascending: false }).limit(100)
  if (status) query = query.eq('status', status)
  const { data, error } = await query
  if (error) fail(error)
  const rows = data ?? []
  const people = await getPublicProfiles(rows.map((r) => r.user_id))
  return rows.map((r) => ({ ...toWithdrawal(r), username: people.get(r.user_id)?.username }))
}

export async function adminReviewDeposit(id: string, approve: boolean, note: string) {
  await rpc('admin_review_deposit', { p_id: id, p_approve: approve, p_note: note })
}

export async function adminReviewWithdrawal(id: string, action: 'paid' | 'reject', note: string) {
  await rpc('admin_review_withdrawal', { p_id: id, p_action: action, p_note: note })
}

export async function adminAdjustBalance(userId: string, amount: number, note: string) {
  await rpc('admin_adjust_balance', { p_user: userId, p_amount: amount, p_note: note })
}

export async function adminAdjustPoints(userId: string, delta: number, reason: string) {
  await rpc('admin_adjust_points', { p_user: userId, p_delta: delta, p_reason: reason })
}

export async function adminAdjustStrikes(userId: string, delta: number, reason: string) {
  await rpc('admin_adjust_strikes', { p_user: userId, p_delta: delta, p_reason: reason })
}

export async function adminSetRole(
  userId: string,
  role: 'organiser' | 'checker' | 'admin',
  granted: boolean,
) {
  await rpc('admin_set_role', { p_user: userId, p_role: role, p_granted: granted })
}

export async function adminSetUserTournamentCreate(userId: string, allowed: boolean) {
  await rpc('admin_set_user_tournament_create', { p_user: userId, p_allowed: allowed })
}

export async function adminSetTournamentPasswordPermission(userId: string, granted: boolean) {
  await rpc('admin_set_tournament_password_permission', { p_user: userId, p_granted: granted })
}

export async function adminSetCustomSplitsPermission(userId: string, granted: boolean) {
  await rpc('admin_set_custom_splits_permission', { p_user: userId, p_granted: granted })
}

export async function adminBanUser(
  userId: string,
  duration: '24h' | '7d' | '1m' | '1y' | 'permanent' | 'lift',
  reason: string,
) {
  await rpc('admin_ban_user', { p_user: userId, p_duration: duration, p_reason: reason })
}

export async function adminAddWanted(userId: string, reason: string) {
  await rpc('admin_add_wanted', { p_user: userId, p_reason: reason })
}

export async function adminRemoveWanted(userId: string) {
  await rpc('admin_remove_wanted', { p_user: userId })
}

export async function adminGetWanted(): Promise<WantedEntry[]> {
  const { data, error } = await supabase
    .from('wanted_list')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) fail(error)
  const rows = data ?? []
  const people = await getPublicProfiles(rows.map((r) => r.user_id))
  return rows.map((r) => ({
    ...r,
    username: people.get(r.user_id)?.username,
  }))
}

export async function adminGetComplaints(status?: string): Promise<Complaint[]> {
  let query = supabase.from('complaints').select('*').order('created_at', { ascending: false }).limit(100)
  if (status) query = query.eq('status', status)
  const { data, error } = await query
  if (error) fail(error)
  const rows = data ?? []
  const people = await getPublicProfiles(
    rows.flatMap((r) => [r.from_user, r.against_user]).filter(Boolean) as string[],
  )
  return rows.map((r) => ({
    ...r,
    from_username: people.get(r.from_user)?.username,
    against_username: r.against_user ? people.get(r.against_user)?.username : undefined,
  }))
}

export async function adminResolveComplaint(
  id: string,
  status: 'in_review' | 'resolved' | 'dismissed',
  reply: string,
) {
  await rpc('admin_resolve_complaint', { p_id: id, p_status: status, p_reply: reply })
}

export async function adminGetAudit(limit = 100): Promise<AuditEntry[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) fail(error)
  const rows = data ?? []
  const people = await getPublicProfiles(rows.map((r) => r.actor_id).filter(Boolean) as string[])
  return rows.map((r) => ({
    ...r,
    actor_username: r.actor_id ? people.get(r.actor_id)?.username : 'system',
  }))
}

export async function adminToggleMaintenance(enabled: boolean) {
  await rpc('admin_toggle_maintenance', { p_enabled: enabled })
}

export async function adminUpdateSettings(patch: Record<string, unknown>) {
  await rpc('admin_update_settings', { p_patch: patch })
}

export async function adminResolveDispute(tournamentId: string, action: 'settle' | 'cancel') {
  await rpc('admin_resolve_dispute', { p_tournament: tournamentId, p_action: action })
}

export async function adminUpsertGame(game: Partial<Game> & { name: string }) {
  return rpc<{ id: string }>('admin_upsert_game', { p_game: game })
}

export async function adminSendAnnouncement(title: string, body: string, link: string | null) {
  await rpc('admin_announce', { p_title: title, p_body: body, p_link: link })
}

export interface CleanupTransactionsInput {
  olderThanDays?: number | null
  userId?: string | null
  includeLocked?: boolean
}

export interface CleanupTransactionsResult {
  deleted: number
  released_locked: number
}

export async function adminDeleteWalletTxn(txnId: number): Promise<void> {
  await rpc('admin_delete_wallet_txn', { p_txn_id: txnId })
}

export async function adminCleanupTransactions(input: CleanupTransactionsInput): Promise<CleanupTransactionsResult> {
  const data = await rpc<Row>('admin_cleanup_transactions', {
    p_older_than_days: input.olderThanDays ?? null,
    p_user: input.userId ?? null,
    p_include_locked: input.includeLocked ?? false,
  })
  return {
    deleted: num(data?.deleted),
    released_locked: num(data?.released_locked),
  }
}

export interface CleanupTournamentsInput {
  statuses: string[]
  olderThanDays?: number | null
  deleteTransactions?: boolean
  force?: boolean
}

export interface CleanupTournamentsResult {
  tournaments: number
  transactions: number
  participants: number
  payouts: number
  promotions: number
  released_locked: number
}

export async function adminCleanupTournaments(input: CleanupTournamentsInput): Promise<CleanupTournamentsResult> {
  const data = await rpc<Row>('admin_cleanup_tournaments', {
    p_statuses: input.statuses,
    p_older_than_days: input.olderThanDays ?? null,
    p_delete_transactions: input.deleteTransactions ?? true,
    p_force: input.force ?? false,
  })
  return {
    tournaments: num(data?.tournaments),
    transactions: num(data?.transactions),
    participants: num(data?.participants),
    payouts: num(data?.payouts),
    promotions: num(data?.promotions),
    released_locked: num(data?.released_locked),
  }
}

export async function adminDeleteTournament(tournamentId: string, deleteTransactions = true): Promise<void> {
  await rpc('admin_delete_tournament', {
    p_tournament: tournamentId,
    p_delete_transactions: deleteTransactions,
  })
}

// ---------------- storage ----------------

export async function uploadPublic(bucket: 'avatars' | 'banners', file: File, userId: string) {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const path = `${userId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '31536000',
    upsert: true,
    contentType: file.type,
  })
  if (error) fail(error)
  const { data } = supabase.storage.from(bucket).getPublicUrl(path)
  return data.publicUrl
}

export async function uploadPrivate(
  bucket: 'receipts' | 'proofs' | 'videos',
  file: File,
  userId: string,
  prefix = '',
) {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const path = `${userId}/${prefix}${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  })
  if (error) fail(error)
  return path
}

const signedCache = new Map<string, string>()

export async function mediaUrl(value: string | null | undefined, bucket: 'receipts' | 'proofs' | 'videos') {
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return value
  const key = `${bucket}:${value}`
  if (signedCache.has(key)) return signedCache.get(key)!
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(value, 3600)
  if (error || !data) return null
  signedCache.set(key, data.signedUrl)
  return data.signedUrl
}
