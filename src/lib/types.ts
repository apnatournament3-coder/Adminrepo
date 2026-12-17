export type TournamentStatus =
  | 'upcoming'
  | 'full'
  | 'live'
  | 'awaiting_verification'
  | 'disputed'
  | 'completed'
  | 'cancelled'

export type PayoutStatus = 'pending' | 'credited'
export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'paid'
export type TxnKind =
  | 'deposit'
  | 'withdrawal'
  | 'withdrawal_refund'
  | 'entry_fee'
  | 'refund'
  | 'prize'
  | 'organiser_share'
  | 'checker_share'
  | 'admin_share'
  | 'admin_adjust'
  | 'bonus'
  | 'penalty'
  | 'tournament_create_fee'
  | 'tournament_promotion'
export type ComplaintStatus = 'open' | 'in_review' | 'resolved' | 'dismissed'
export type RoleName = 'organiser' | 'checker' | 'admin'

export interface Profile {
  id: string
  username: string
  email: string
  phone: string
  full_name: string | null
  avatar_url: string | null
  points: number
  strikes: number
  can_organise: boolean
  organise_on: boolean
  can_check: boolean
  check_on: boolean
  can_set_tournament_password: boolean
  can_set_custom_splits: boolean
  can_create_user_tournaments: boolean
  is_admin: boolean
  admin_access: boolean
  is_banned: boolean
  banned_until: string | null
  ban_reason: string | null
  created_at: string
}

export interface PublicProfile {
  id: string
  username: string
  avatar_url: string | null
  points: number
  can_organise: boolean
  can_check: boolean
}

export interface Wallet {
  user_id: string
  balance: number
  locked: number
  updated_at?: string
}

export interface WalletTxn {
  id: number
  user_id: string
  kind: TxnKind
  amount: number
  balance_after: number
  status: 'completed' | 'locked' | 'released'
  release_at: string | null
  reference_type: string | null
  reference_id: string | null
  note: string | null
  created_at: string
}

export interface Game {
  id: string
  name: string
  slug: string
  banner_url: string | null
  modes: string[]
  team_types: string[]
  is_active: boolean
  sort_order: number
}

export interface Tournament {
  id: string
  organiser_id: string
  game_id: string
  title: string
  mode: string
  team_type: string
  total_slots: number
  entry_fee: number
  start_time: string
  status: TournamentStatus
  banner_url: string | null
  rules: string | null
  custom_rules: string | null
  joined_count: number
  winner_id: string | null
  proof_video_url: string | null
  proof_screenshot_url: string | null
  result_note: string | null
  result_submitted_at: string | null
  verified_by: string | null
  verified_at: string | null
  rejection_reason: string | null
  cancelled_reason: string | null
  settled_at: string | null
  payout_total: number | null
  created_at: string
  updated_at: string
  game?: Game | null
  organiser?: PublicProfile | null
  winner?: PublicProfile | null
  is_private: boolean
  join_code?: string | null
  promoted_until?: string | null
  split_winner_pct: number | null
  split_organiser_pct: number | null
  split_checker_pct: number | null
  split_admin_pct: number | null
  started_at: string | null
  ended_at: string | null
  my_entry?: Participant | null
  is_user_created: boolean
  checker_id?: string | null
}

export interface Participant {
  id: string
  tournament_id: string
  user_id: string
  slot_no: number
  ign: string
  game_uid: string
  joined_at: string
  refunded: boolean
  prize: number
  checked_in?: boolean
  checked_in_at?: string | null
  username?: string
  avatar_url?: string | null
}

export interface Payout {
  id: string
  tournament_id: string
  user_id: string
  role: 'winner' | 'organiser' | 'checker' | 'admin'
  percent: number
  amount: number
  status: PayoutStatus
  created_at: string
  username?: string
}

export interface Deposit {
  id: string
  user_id: string
  amount: number
  utr: string
  screenshot_url: string | null
  status: PaymentStatus
  admin_note: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  username?: string
}

export interface Withdrawal {
  id: string
  user_id: string
  amount: number
  upi_id: string
  qr_url: string | null
  phone: string
  status: PaymentStatus
  admin_note: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  username?: string
}

export interface Notification {
  id: number
  user_id: string
  title: string
  body: string
  kind: 'info' | 'success' | 'warning' | 'payment' | 'match' | 'ban' | 'admin'
  link: string | null
  read: boolean
  created_at: string
}

export interface Complaint {
  id: string
  from_user: string
  against_user: string | null
  category: string
  subject: string
  message: string
  attachment_url: string | null
  status: ComplaintStatus
  admin_reply: string | null
  handled_by: string | null
  created_at: string
  updated_at: string
  from_username?: string
  against_username?: string
}

export interface AuditEntry {
  id: number
  actor_id: string | null
  action: string
  target_type: string | null
  target_id: string | null
  details: Record<string, unknown> | null
  created_at: string
  actor_username?: string
}

export interface WantedEntry {
  user_id: string
  reason: string
  added_by: string | null
  created_at: string
  username?: string
  is_banned?: boolean
}

export interface AppSettings {
  id: number
  upi_id: string
  upi_name: string
  upi_qr_url: string | null
  winner_share: number
  organiser_share: number
  checker_share: number
  admin_share: number
  maintenance_mode: boolean
  maintenance_message: string | null
  min_deposit: number
  min_withdrawal: number
  razorpay_enabled: boolean
  razorpay_key_id: string | null
  stripe_enabled: boolean
  stripe_pk: string | null
  privacy_policy: string | null
  terms: string | null
  support_email: string | null
  announcement: string | null
  app_version: string | null
  min_app_version: string | null
  update_url: string | null
  force_update: boolean
  auto_notify: boolean
  logo_tap_admin: boolean
  enable_admin_cleanup: boolean
  enable_user_tournament_create: boolean
  user_tournament_create_fee: number
  tournament_promotion_fee: number
  tournament_promotion_minutes: number
  promo_show_always: boolean
  allow_private_tournaments: boolean
  allow_custom_splits_user_tournaments: boolean
  user_tournaments_admin_verify_no_checker: boolean
  user_tournament_winner_share: number
  org_min_start_lead_minutes: number
  user_min_start_lead_minutes: number
  join_close_minutes_before_start: number
  room_reveal_minutes_before_start: number
  room_add_grace_minutes_after_start: number
  result_deadline_hours: number
  org_join_close_minutes: number
  user_join_close_minutes: number
  org_room_reveal_minutes: number
  user_room_reveal_minutes: number
  org_room_add_grace_minutes: number
  user_room_add_grace_minutes: number
  org_result_deadline_hours: number
  user_result_deadline_hours: number
  org_start_open_minutes: number
  user_start_open_minutes: number
  org_start_grace_minutes: number
  user_start_grace_minutes: number
  org_verify_extra_hours: number
  user_verify_extra_hours: number
  prize_hold_hours: number
  report_window_hours: number
  updated_at: string
}

export interface AdminStats {
  total_wallet: number
  user_balance: number
  organiser_balance: number
  checker_balance: number
  admin_balance: number
  held_amount: number
  collected_fees: number
  deposits_pending: number
  withdrawals_pending: number
  withdrawals_locked: number
  tournaments_active: number
  tournaments_verify: number
  complaints_open: number
  users: number
  organisers: number
  checkers: number
  banned: number
}

export interface UserDetail {
  profile: Profile
  wallet: Wallet
  stats: {
    tournaments_joined: number
    tournaments_organised: number
    tournaments_won: number
    checks_done: number
    deposits_total: number
    withdrawals_total: number
  }
  transactions: WalletTxn[]
  tournaments: Tournament[]
}

export interface AuthResult {
  access_token: string
  refresh_token: string
  user_id: string
}

export interface JoinResult {
  tournament_id: string
  slot_no: number
  entry_fee: number
  wallet_balance: number
}
