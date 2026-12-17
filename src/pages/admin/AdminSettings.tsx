import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Clock,
  Coins,
  Download,
  ImagePlus,
  Landmark,
  Megaphone,
  Percent,
  Save,
  Settings2,
  ShieldCheck,
  Smartphone,
  Trophy,
  UserCog,
  Wrench,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminSendAnnouncement, adminToggleMaintenance, adminUpdateSettings, uploadPublic } from '../../lib/api'
import { compressImage } from '../../lib/auth'
import { privacyPolicy, terms } from '../../lib/legal'
import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  Modal,
  PageHead,
  Switch,
  Textarea,
} from '../../components/ui'
import { errorMessage, formatINR } from '../../lib/utils'

interface FormState {
  upi_id: string
  upi_name: string
  upi_qr_url: string
  // Organiser-created tournament defaults
  winner_share: string
  organiser_share: string
  checker_share: string
  admin_share: string
  org_min_start_lead_minutes: string
  org_join_close_minutes: string
  org_room_reveal_minutes: string
  org_room_add_grace_minutes: string
  org_result_deadline_hours: string
  org_start_open_minutes: string
  org_start_grace_minutes: string
  org_verify_extra_hours: string
  // User-created tournament defaults
  enable_user_tournament_create: boolean
  user_tournament_create_fee: string
  user_tournament_winner_share: string
  allow_private_tournaments: boolean
  allow_custom_splits_user_tournaments: boolean
  user_tournaments_admin_verify_no_checker: boolean
  tournament_promotion_fee: string
  tournament_promotion_minutes: string
  promo_show_always: boolean
  user_min_start_lead_minutes: string
  user_join_close_minutes: string
  user_room_reveal_minutes: string
  user_room_add_grace_minutes: string
  user_result_deadline_hours: string
  user_start_open_minutes: string
  user_start_grace_minutes: string
  user_verify_extra_hours: string
  // Shared rules
  prize_hold_hours: string
  report_window_hours: string
  // Wallet & payments
  min_deposit: string
  min_withdrawal: string
  razorpay_enabled: boolean
  razorpay_key_id: string
  stripe_enabled: boolean
  stripe_pk: string
  support_email: string
  announcement: string
  app_version: string
  min_app_version: string
  update_url: string
  force_update: boolean
  auto_notify: boolean
  logo_tap_admin: boolean
  enable_admin_cleanup: boolean
  maintenance_message: string
  privacy_policy: string
  terms: string
}

const blank: FormState = {
  upi_id: '',
  upi_name: '',
  upi_qr_url: '',
  winner_share: '40',
  organiser_share: '20',
  checker_share: '20',
  admin_share: '20',
  org_min_start_lead_minutes: '10',
  org_join_close_minutes: '5',
  org_room_reveal_minutes: '5',
  org_room_add_grace_minutes: '15',
  org_result_deadline_hours: '6',
  org_start_open_minutes: '10',
  org_start_grace_minutes: '5',
  org_verify_extra_hours: '1',
  enable_user_tournament_create: false,
  user_tournament_create_fee: '0',
  user_tournament_winner_share: '50',
  allow_private_tournaments: false,
  allow_custom_splits_user_tournaments: false,
  user_tournaments_admin_verify_no_checker: true,
  tournament_promotion_fee: '10',
  tournament_promotion_minutes: '30',
  promo_show_always: false,
  user_min_start_lead_minutes: '10',
  user_join_close_minutes: '5',
  user_room_reveal_minutes: '5',
  user_room_add_grace_minutes: '15',
  user_result_deadline_hours: '6',
  user_start_open_minutes: '10',
  user_start_grace_minutes: '5',
  user_verify_extra_hours: '1',
  prize_hold_hours: '24',
  report_window_hours: '10',
  min_deposit: '10',
  min_withdrawal: '100',
  razorpay_enabled: false,
  razorpay_key_id: '',
  stripe_enabled: false,
  stripe_pk: '',
  support_email: '',
  announcement: '',
  app_version: '1.0.0',
  min_app_version: '1.0.0',
  update_url: '',
  force_update: false,
  auto_notify: true,
  logo_tap_admin: true,
  enable_admin_cleanup: false,
  maintenance_message: '',
  privacy_policy: privacyPolicy,
  terms,
}

export function AdminSettings() {
  const { profile, settings, refreshSettings } = useAuth()
  const { toast, success } = useToast()
  const [form, setForm] = useState<FormState>(blank)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [maintenanceOpen, setMaintenanceOpen] = useState(false)
  const [announceOpen, setAnnounceOpen] = useState(false)
  const [annTitle, setAnnTitle] = useState('')
  const [annBody, setAnnBody] = useState('')
  const [annLink, setAnnLink] = useState('/app/tournaments')
  const [annBusy, setAnnBusy] = useState(false)

  useEffect(() => {
    if (!settings) return
    setForm({
      upi_id: settings.upi_id ?? '',
      upi_name: settings.upi_name ?? '',
      upi_qr_url: settings.upi_qr_url ?? '',
      winner_share: String(settings.winner_share),
      organiser_share: String(settings.organiser_share),
      checker_share: String(settings.checker_share),
      admin_share: String(settings.admin_share),
      org_min_start_lead_minutes: String(settings.org_min_start_lead_minutes ?? 10),
      org_join_close_minutes: String(settings.org_join_close_minutes ?? settings.join_close_minutes_before_start ?? 5),
      org_room_reveal_minutes: String(settings.org_room_reveal_minutes ?? settings.room_reveal_minutes_before_start ?? 5),
      org_room_add_grace_minutes: String(settings.org_room_add_grace_minutes ?? settings.room_add_grace_minutes_after_start ?? 15),
      org_result_deadline_hours: String(settings.org_result_deadline_hours ?? settings.result_deadline_hours ?? 6),
      org_start_open_minutes: String(settings.org_start_open_minutes ?? 10),
      org_start_grace_minutes: String(settings.org_start_grace_minutes ?? 5),
      org_verify_extra_hours: String(settings.org_verify_extra_hours ?? 1),
      enable_user_tournament_create: settings.enable_user_tournament_create ?? false,
      user_tournament_create_fee: String(settings.user_tournament_create_fee ?? 0),
      user_tournament_winner_share: String(settings.user_tournament_winner_share ?? 50),
      allow_private_tournaments: settings.allow_private_tournaments ?? false,
      allow_custom_splits_user_tournaments: settings.allow_custom_splits_user_tournaments ?? false,
      user_tournaments_admin_verify_no_checker: settings.user_tournaments_admin_verify_no_checker ?? true,
      tournament_promotion_fee: String(settings.tournament_promotion_fee ?? 10),
      tournament_promotion_minutes: String(settings.tournament_promotion_minutes ?? 30),
      promo_show_always: settings.promo_show_always ?? false,
      user_min_start_lead_minutes: String(settings.user_min_start_lead_minutes ?? 10),
      user_join_close_minutes: String(settings.user_join_close_minutes ?? settings.join_close_minutes_before_start ?? 5),
      user_room_reveal_minutes: String(settings.user_room_reveal_minutes ?? settings.room_reveal_minutes_before_start ?? 5),
      user_room_add_grace_minutes: String(settings.user_room_add_grace_minutes ?? settings.room_add_grace_minutes_after_start ?? 15),
      user_result_deadline_hours: String(settings.user_result_deadline_hours ?? settings.result_deadline_hours ?? 6),
      user_start_open_minutes: String(settings.user_start_open_minutes ?? 10),
      user_start_grace_minutes: String(settings.user_start_grace_minutes ?? 5),
      user_verify_extra_hours: String(settings.user_verify_extra_hours ?? 1),
      prize_hold_hours: String(settings.prize_hold_hours ?? 24),
      report_window_hours: String(settings.report_window_hours ?? 10),
      min_deposit: String(settings.min_deposit),
      min_withdrawal: String(settings.min_withdrawal),
      razorpay_enabled: settings.razorpay_enabled,
      razorpay_key_id: settings.razorpay_key_id ?? '',
      stripe_enabled: settings.stripe_enabled,
      stripe_pk: settings.stripe_pk ?? '',
      support_email: settings.support_email ?? '',
      announcement: settings.announcement ?? '',
      app_version: settings.app_version ?? '1.0.0',
      min_app_version: settings.min_app_version ?? '1.0.0',
      update_url: settings.update_url ?? '',
      force_update: settings.force_update ?? false,
      auto_notify: settings.auto_notify ?? true,
      logo_tap_admin: settings.logo_tap_admin ?? true,
      enable_admin_cleanup: settings.enable_admin_cleanup ?? false,
      maintenance_message: settings.maintenance_message ?? '',
      privacy_policy: settings.privacy_policy || privacyPolicy,
      terms: settings.terms || terms,
    })
  }, [settings])

  const shares = ['winner_share', 'organiser_share', 'checker_share', 'admin_share'].reduce(
    (sum, key) => sum + (Number(form[key as keyof FormState]) || 0),
    0,
  )

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const num = (key: keyof FormState) => Number(form[key] || 0)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (shares !== 100) return toast(`Organiser-created prize shares add up to ${shares}%. They must total 100%.`, 'error')
    if (num('user_tournament_winner_share') < 50 || num('user_tournament_winner_share') > 100) {
      return toast('User-created tournament winner share must be between 50% and 100%.', 'error')
    }
    if (!/^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/.test(form.upi_id.trim())) return toast('Enter a valid admin UPI ID.', 'error')
    if (num('user_tournament_create_fee') < 0) return toast('Creation fee cannot be negative.', 'error')
    if (num('tournament_promotion_fee') <= 0) return toast('Promotion fee must be greater than 0.', 'error')
    if (num('tournament_promotion_minutes') < 1 || num('tournament_promotion_minutes') > 1440) {
      return toast('Promotion duration must be between 1 and 1440 minutes.', 'error')
    }
    if (num('prize_hold_hours') < 0) return toast('Prize hold hours cannot be negative.', 'error')
    if (num('report_window_hours') < 1) return toast('Report window must be at least 1 hour.', 'error')
    const timingChecks: Array<[keyof FormState, number, string]> = [
      ['org_min_start_lead_minutes', 1, 'Organiser minimum start lead'],
      ['user_min_start_lead_minutes', 1, 'User minimum start lead'],
      ['org_result_deadline_hours', 1, 'Organiser result deadline'],
      ['user_result_deadline_hours', 1, 'User result deadline'],
    ]
    for (const [key, min, label] of timingChecks) {
      if (num(key) < min) return toast(`${label} must be at least ${min}.`, 'error')
    }
    const nonNegative: Array<[keyof FormState, string]> = [
      ['org_join_close_minutes', 'Organiser join close'],
      ['user_join_close_minutes', 'User join close'],
      ['org_room_reveal_minutes', 'Organiser room reveal'],
      ['user_room_reveal_minutes', 'User room reveal'],
      ['org_room_add_grace_minutes', 'Organiser room grace'],
      ['user_room_add_grace_minutes', 'User room grace'],
      ['org_start_open_minutes', 'Organiser start open window'],
      ['user_start_open_minutes', 'User start open window'],
      ['org_start_grace_minutes', 'Organiser start grace window'],
      ['user_start_grace_minutes', 'User start grace window'],
      ['org_verify_extra_hours', 'Organiser verification extra time'],
      ['user_verify_extra_hours', 'User verification extra time'],
    ]
    for (const [key, label] of nonNegative) {
      if (num(key) < 0) return toast(`${label} cannot be negative.`, 'error')
    }
    setBusy(true)
    try {
      await adminUpdateSettings({
        upi_id: form.upi_id.trim(),
        upi_name: form.upi_name.trim(),
        upi_qr_url: form.upi_qr_url,
        winner_share: num('winner_share'),
        organiser_share: num('organiser_share'),
        checker_share: num('checker_share'),
        admin_share: num('admin_share'),
        min_deposit: num('min_deposit'),
        min_withdrawal: num('min_withdrawal'),
        razorpay_enabled: form.razorpay_enabled,
        razorpay_key_id: form.razorpay_key_id,
        stripe_enabled: form.stripe_enabled,
        stripe_pk: form.stripe_pk,
        support_email: form.support_email,
        announcement: form.announcement,
        app_version: form.app_version.trim(),
        min_app_version: form.min_app_version.trim(),
        update_url: form.update_url.trim(),
        force_update: form.force_update,
        auto_notify: form.auto_notify,
        logo_tap_admin: form.logo_tap_admin,
        enable_admin_cleanup: form.enable_admin_cleanup,
        maintenance_message: form.maintenance_message,
        privacy_policy: form.privacy_policy,
        terms: form.terms,
        // Organiser-created defaults
        org_min_start_lead_minutes: num('org_min_start_lead_minutes'),
        org_join_close_minutes: num('org_join_close_minutes'),
        org_room_reveal_minutes: num('org_room_reveal_minutes'),
        org_room_add_grace_minutes: num('org_room_add_grace_minutes'),
        org_result_deadline_hours: num('org_result_deadline_hours'),
        org_start_open_minutes: num('org_start_open_minutes'),
        org_start_grace_minutes: num('org_start_grace_minutes'),
        org_verify_extra_hours: num('org_verify_extra_hours'),
        // Legacy mirrors of organiser timings
        join_close_minutes_before_start: num('org_join_close_minutes'),
        room_reveal_minutes_before_start: num('org_room_reveal_minutes'),
        room_add_grace_minutes_after_start: num('org_room_add_grace_minutes'),
        result_deadline_hours: num('org_result_deadline_hours'),
        // User-created defaults
        enable_user_tournament_create: form.enable_user_tournament_create,
        user_tournament_create_fee: num('user_tournament_create_fee'),
        user_tournament_winner_share: num('user_tournament_winner_share'),
        allow_private_tournaments: form.allow_private_tournaments,
        allow_custom_splits_user_tournaments: form.allow_custom_splits_user_tournaments,
        user_tournaments_admin_verify_no_checker: form.user_tournaments_admin_verify_no_checker,
        tournament_promotion_fee: num('tournament_promotion_fee'),
        tournament_promotion_minutes: num('tournament_promotion_minutes'),
        promo_show_always: form.promo_show_always,
        user_min_start_lead_minutes: num('user_min_start_lead_minutes'),
        user_join_close_minutes: num('user_join_close_minutes'),
        user_room_reveal_minutes: num('user_room_reveal_minutes'),
        user_room_add_grace_minutes: num('user_room_add_grace_minutes'),
        user_result_deadline_hours: num('user_result_deadline_hours'),
        user_start_open_minutes: num('user_start_open_minutes'),
        user_start_grace_minutes: num('user_start_grace_minutes'),
        user_verify_extra_hours: num('user_verify_extra_hours'),
        // Shared
        prize_hold_hours: num('prize_hold_hours'),
        report_window_hours: num('report_window_hours'),
      })
      await refreshSettings()
      success('Platform settings saved.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const uploadQr = async (file: File | null) => {
    if (!file || !profile) return
    setUploading(true)
    try {
      const img = await compressImage(file, 900, 0.9)
      const url = await uploadPublic('banners', img, profile.id)
      setForm((prev) => ({ ...prev, upi_qr_url: url }))
      success('UPI QR uploaded. Save settings to publish it.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setUploading(false)
    }
  }

  const toggleMaintenance = async () => {
    if (!settings) return
    const next = !settings.maintenance_mode
    setBusy(true)
    try {
      await adminToggleMaintenance(next)
      await refreshSettings()
      success(next ? 'Maintenance mode on. Active tournaments were cancelled and refunded.' : 'Maintenance mode off. Platform is live.')
      setMaintenanceOpen(false)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const announce = async () => {
    if (annTitle.trim().length < 3 || annBody.trim().length < 3) return toast('Add a title and message.', 'error')
    setAnnBusy(true)
    try {
      await adminSendAnnouncement(annTitle.trim(), annBody.trim(), annLink.trim() || null)
      success('Announcement sent to every active account.')
      setAnnounceOpen(false)
      setAnnTitle('')
      setAnnBody('')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setAnnBusy(false)
    }
  }

  const hold = num('prize_hold_hours')
  const reportWindow = num('report_window_hours')

  return (
    <div className="stack">
      <PageHead
        title="Platform settings"
        sub="UPI, prize splits, timings, payment limits, gateways, maintenance and legal text."
        right={<Badge tone={settings?.maintenance_mode ? 'danger' : 'success'} dot>{settings?.maintenance_mode ? 'Maintenance' : 'Live'}</Badge>}
      />

      {settings?.maintenance_mode && (
        <Alert tone="danger" title="Maintenance mode is ON">
          Players cannot join or create tournaments. Turn it off below when the platform is ready.
        </Alert>
      )}

      <form onSubmit={save} className="settings-admin-layout">
        <div className="settings-admin-main">
          <section className="card">
            <div className="card-head"><h2><Smartphone size={17} /> Admin UPI</h2><Badge tone="info">Manual deposits</Badge></div>
            <div className="form">
              <div className="form-two">
                <Field label="UPI ID">
                  <Input value={form.upi_id} onChange={(e) => update('upi_id', e.target.value)} placeholder="apkatournament@upi" autoCapitalize="none" />
                </Field>
                <Field label="Payee name">
                  <Input value={form.upi_name} onChange={(e) => update('upi_name', e.target.value)} placeholder="Apka Tournament" />
                </Field>
              </div>
              <div className="qr-upload-row">
                <div className="qr-admin-preview">
                  {form.upi_qr_url ? <img src={form.upi_qr_url} alt="UPI QR" /> : <span>No QR uploaded</span>}
                </div>
                <div className="qr-upload-side">
                  <label className="file-drop compact">
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => uploadQr(e.target.files?.[0] ?? null)} />
                    <ImagePlus size={18} />
                    <span>{uploading ? 'Uploading…' : form.upi_qr_url ? 'Replace QR' : 'Upload UPI QR'}</span>
                  </label>
                  {form.upi_qr_url && (
                    <button type="button" className="text-link" onClick={() => update('upi_qr_url', '')}>Remove QR</button>
                  )}
                  <small className="muted-note">If no QR is uploaded, the wallet shows an auto-generated QR from the UPI ID.</small>
                </div>
              </div>
              <div className="form-two">
                <Field label="Minimum deposit (₹)">
                  <Input type="number" min={1} value={form.min_deposit} onChange={(e) => update('min_deposit', e.target.value)} />
                </Field>
                <Field label="Minimum withdrawal (₹)">
                  <Input type="number" min={1} value={form.min_withdrawal} onChange={(e) => update('min_withdrawal', e.target.value)} />
                </Field>
              </div>
            </div>
          </section>

          {/* ============ ORGANISER-CREATED TOURNAMENTS ============ */}
          <section className="card">
            <div className="card-head">
              <h2><UserCog size={17} /> Organiser-created tournaments</h2>
              <Badge tone="brand">Organiser flow</Badge>
            </div>
            <p className="small-copy">
              These settings apply only to tournaments created by approved organisers (<code>can_organise</code> accounts).
              User-created tournaments have separate splits, commission and timings below.
            </p>

            <div className="card-head" style={{ marginTop: 14 }}>
              <h2><Percent size={17} /> Organiser default prize split</h2>
              <Badge tone={shares === 100 ? 'success' : 'danger'}>Total {shares}%</Badge>
            </div>
            <p className="small-copy">Default split for organiser-created tournaments. Must total exactly 100%.</p>
            <div className="share-inputs">
              {([
                ['winner_share', 'Winner'],
                ['organiser_share', 'Organiser'],
                ['checker_share', 'Scam checker'],
                ['admin_share', 'Admin / platform'],
              ] as const).map(([key, label]) => (
                <Field key={key} label={label}>
                  <div className="percent-input">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={form[key]}
                      onChange={(e) => update(key, e.target.value)}
                    />
                    <span>%</span>
                  </div>
                </Field>
              ))}
            </div>
            <div className="split-preview-row winner">
              <span>Example: ₹10 × 50 slots = ₹500</span>
              <b>
                winner {formatINR((500 * (Number(form.winner_share) || 0)) / 100)} · organiser {formatINR((500 * (Number(form.organiser_share) || 0)) / 100)}
              </b>
            </div>
            <div className="breakdown-note"><Coins size={13} /> A partially filled tournament uses the same percentages on the actual collected pool.</div>

            <div className="card-head" style={{ marginTop: 20 }}>
              <h2><Clock size={17} /> Organiser-created timings</h2>
              <Badge tone="info">Organiser only</Badge>
            </div>
            <p className="small-copy">
              Timing rules shown to organisers and enforced on organiser-created matches. These are independent from user-created timings.
            </p>
            <div className="form">
              <div className="form-two">
                <Field label="Minimum start lead (minutes)" hint="How far in advance an organiser must schedule the start time.">
                  <Input type="number" min={1} value={form.org_min_start_lead_minutes} onChange={(e) => update('org_min_start_lead_minutes', e.target.value)} />
                </Field>
                <Field label="Joining closes before start (minutes)" hint="Players cannot join once this many minutes remain before start.">
                  <Input type="number" min={0} value={form.org_join_close_minutes} onChange={(e) => update('org_join_close_minutes', e.target.value)} />
                </Field>
              </div>
              <div className="form-two">
                <Field label="Room details reveal (minutes before start)" hint="Joined players see room ID and password this many minutes before start.">
                  <Input type="number" min={0} value={form.org_room_reveal_minutes} onChange={(e) => update('org_room_reveal_minutes', e.target.value)} />
                </Field>
                <Field label="Room details grace after start (minutes)" hint="Organiser can add or update room details until this many minutes after start.">
                  <Input type="number" min={0} value={form.org_room_add_grace_minutes} onChange={(e) => update('org_room_add_grace_minutes', e.target.value)} />
                </Field>
              </div>
              <div className="form-two">
                <Field label="Start button opens before start (minutes)" hint="Organiser can press Start from this many minutes before the scheduled time.">
                  <Input type="number" min={0} value={form.org_start_open_minutes} onChange={(e) => update('org_start_open_minutes', e.target.value)} />
                </Field>
                <Field label="Start grace after start (minutes)" hint="If Start is not pressed within this window after start time, the match auto-cancels and refunds.">
                  <Input type="number" min={0} value={form.org_start_grace_minutes} onChange={(e) => update('org_start_grace_minutes', e.target.value)} />
                </Field>
              </div>
              <div className="form-two">
                <Field label="Result deadline (hours from match start)" hint="Organiser must end the match and submit winner proof within this time.">
                  <Input type="number" min={1} value={form.org_result_deadline_hours} onChange={(e) => update('org_result_deadline_hours', e.target.value)} />
                </Field>
                <Field label="Extra verification time (hours)" hint="Extra time allowed for approval after proof submission, capped by the result deadline.">
                  <Input type="number" min={0} value={form.org_verify_extra_hours} onChange={(e) => update('org_verify_extra_hours', e.target.value)} />
                </Field>
              </div>
            </div>
          </section>

          {/* ============ USER-CREATED TOURNAMENTS ============ */}
          <section className="card">
            <div className="card-head">
              <h2><Trophy size={17} /> User-created tournaments (paid)</h2>
              <Badge tone={form.enable_user_tournament_create ? 'success' : 'muted'}>{form.enable_user_tournament_create ? 'Open to all users' : 'Invite/permission only'}</Badge>
            </div>
            <p className="small-copy">
              These settings apply only to tournaments created by non-organiser users. They use their own payout model
              (winner + creator share) and their own timings, completely separate from organiser tournaments.
            </p>
            <div className="form">
              <div className="gateway-row">
                <div>
                  <b>Allow all users to create paid tournaments</b>
                  <small>When on, any logged-in user can create a tournament and pays the creation fee. When off, only users individually granted the “create user tournaments” permission can use it.</small>
                </div>
                <Switch checked={form.enable_user_tournament_create} onChange={(v) => update('enable_user_tournament_create', v)} label="Enable user tournament create" />
              </div>
              <div className="form-two">
                <Field label="Creation fee (₹)" hint="Charged from the creator’s wallet when they publish a user tournament (0 = free). Non-refundable.">
                  <Input type="number" min={0} value={form.user_tournament_create_fee} onChange={(e) => update('user_tournament_create_fee', e.target.value)} />
                </Field>
                <Field label="Default winner share (%)" hint="Winner receives this % of the collected pool (50–100). The creator receives the rest. Fees/commission are not split among checker or admin.">
                  <Input type="number" min={50} max={100} value={form.user_tournament_winner_share} onChange={(e) => update('user_tournament_winner_share', e.target.value)} />
                </Field>
              </div>
              <div className="split-preview-row winner">
                <span>Example: ₹10 × 50 slots = ₹500</span>
                <b>
                  winner {formatINR((500 * (Number(form.user_tournament_winner_share) || 50)) / 100)} · creator {formatINR(500 - (500 * (Number(form.user_tournament_winner_share) || 50)) / 100)}
                </b>
              </div>
              <div className="gateway-row">
                <div>
                  <b>Allow private tournaments</b>
                  <small>When ON, creators can mark tournaments as private (hidden from public lists, join by link/code/password). Private tournaments are always admin-verified.</small>
                </div>
                <Switch checked={form.allow_private_tournaments} onChange={(v) => update('allow_private_tournaments', v)} label="Allow private tournaments" />
              </div>
              <div className="gateway-row">
                <div>
                  <b>Allow custom splits for user tournaments</b>
                  <small>When ON, creators with the “custom splits” permission can override the default winner share (must stay 50–100%).</small>
                </div>
                <Switch checked={form.allow_custom_splits_user_tournaments} onChange={(v) => update('allow_custom_splits_user_tournaments', v)} label="Allow custom splits for user tournaments" />
              </div>
              <div className="gateway-row">
                <div>
                  <b>Admin-only verification (no checker)</b>
                  <small>When ON, user-created tournaments are verified by an admin only. No scam checker is assigned and no checker share is paid. Organiser-created tournaments keep the checker flow.</small>
                </div>
                <Switch checked={form.user_tournaments_admin_verify_no_checker} onChange={(v) => update('user_tournaments_admin_verify_no_checker', v)} label="Admin verifies user-created tournaments (no checker)" />
              </div>
              <div className="form-two">
                <Field label="Promotion fee (₹)" hint="Cost to boost a tournament to the top of the list.">
                  <Input type="number" min={1} value={form.tournament_promotion_fee} onChange={(e) => update('tournament_promotion_fee', e.target.value)} />
                </Field>
                <Field label="Promotion duration (minutes)" hint="How long a boost stays active (1–1440).">
                  <Input type="number" min={1} max={1440} value={form.tournament_promotion_minutes} onChange={(e) => update('tournament_promotion_minutes', e.target.value)} />
                </Field>
              </div>
              <div className="gateway-row">
                <div>
                  <b>Show create popup every time</b>
                  <small>When ON, users see the create-your-own-tournament popup on every app open (if the feature is available to them).</small>
                </div>
                <Switch checked={form.promo_show_always} onChange={(v) => update('promo_show_always', v)} label="Show create popup every time" />
              </div>
            </div>

            <div className="card-head" style={{ marginTop: 20 }}>
              <h2><Clock size={17} /> User-created timings</h2>
              <Badge tone="info">User-created only</Badge>
            </div>
            <p className="small-copy">
              Timing rules shown to user creators and enforced on user-created matches. These do not affect organiser-created tournaments.
            </p>
            <div className="form">
              <div className="form-two">
                <Field label="Minimum start lead (minutes)" hint="How far in advance a user creator must schedule the start time.">
                  <Input type="number" min={1} value={form.user_min_start_lead_minutes} onChange={(e) => update('user_min_start_lead_minutes', e.target.value)} />
                </Field>
                <Field label="Joining closes before start (minutes)" hint="Players cannot join once this many minutes remain before start.">
                  <Input type="number" min={0} value={form.user_join_close_minutes} onChange={(e) => update('user_join_close_minutes', e.target.value)} />
                </Field>
              </div>
              <div className="form-two">
                <Field label="Room details reveal (minutes before start)" hint="Joined players see room ID and password this many minutes before start.">
                  <Input type="number" min={0} value={form.user_room_reveal_minutes} onChange={(e) => update('user_room_reveal_minutes', e.target.value)} />
                </Field>
                <Field label="Room details grace after start (minutes)" hint="Creator can add or update room details until this many minutes after start.">
                  <Input type="number" min={0} value={form.user_room_add_grace_minutes} onChange={(e) => update('user_room_add_grace_minutes', e.target.value)} />
                </Field>
              </div>
              <div className="form-two">
                <Field label="Start button opens before start (minutes)" hint="Creator can press Start from this many minutes before the scheduled time.">
                  <Input type="number" min={0} value={form.user_start_open_minutes} onChange={(e) => update('user_start_open_minutes', e.target.value)} />
                </Field>
                <Field label="Start grace after start (minutes)" hint="If Start is not pressed within this window after start time, the match auto-cancels and refunds.">
                  <Input type="number" min={0} value={form.user_start_grace_minutes} onChange={(e) => update('user_start_grace_minutes', e.target.value)} />
                </Field>
              </div>
              <div className="form-two">
                <Field label="Result deadline (hours from match start)" hint="Creator must end the match and submit winner proof within this time.">
                  <Input type="number" min={1} value={form.user_result_deadline_hours} onChange={(e) => update('user_result_deadline_hours', e.target.value)} />
                </Field>
                <Field label="Extra verification time (hours)" hint="Extra time allowed for admin approval after proof submission, capped by the result deadline.">
                  <Input type="number" min={0} value={form.user_verify_extra_hours} onChange={(e) => update('user_verify_extra_hours', e.target.value)} />
                </Field>
              </div>
            </div>
          </section>

          {/* ============ SHARED TIMING POLICIES ============ */}
          <section className="card">
            <div className="card-head"><h2><Clock size={17} /> Shared payout & reporting rules</h2><Badge tone="info">All tournaments</Badge></div>
            <p className="small-copy">These rules apply to both organiser-created and user-created tournaments.</p>
            <div className="form">
              <div className="form-two">
                <Field label="Winner prize hold (hours)" hint="Winners can withdraw prize money after this many hours. Set 0 to credit immediately.">
                  <Input type="number" min={0} max={720} value={form.prize_hold_hours} onChange={(e) => update('prize_hold_hours', e.target.value)} />
                </Field>
                <Field label="Unfair-play report window (hours)" hint="How long after a match ends players/checkers can report cheating and trigger a ban review.">
                  <Input type="number" min={1} max={720} value={form.report_window_hours} onChange={(e) => update('report_window_hours', e.target.value)} />
                </Field>
              </div>
              <div className="breakdown-note">
                <Coins size={13} /> Currently: winner prizes are held for {hold === 0 ? 'no hold (credited immediately)' : `${hold} hour${hold === 1 ? '' : 's'}`}; unfair-play reports stay open for {reportWindow} hour{reportWindow === 1 ? '' : 's'} after match end.
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2><Landmark size={17} /> Online gateways</h2><Badge tone="muted">Optional</Badge></div>
            <p className="small-copy">
              Manual UPI always works. Enable Razorpay or Stripe only when you have configured server-side verification in
              Supabase. Public keys are safe to store here; secret keys belong in Supabase secrets.
            </p>
            <div className="gateway-row">
              <div>
                <b>Razorpay</b>
                <small>UPI, cards and netbanking for Indian users</small>
              </div>
              <Switch checked={form.razorpay_enabled} onChange={(v) => update('razorpay_enabled', v)} label="Razorpay enabled" />
            </div>
            {form.razorpay_enabled && (
              <Field label="Razorpay key ID"><Input value={form.razorpay_key_id} onChange={(e) => update('razorpay_key_id', e.target.value)} placeholder="rzp_live_…" /></Field>
            )}
            <div className="gateway-row">
              <div>
                <b>Stripe</b>
                <small>International cards (where permitted)</small>
              </div>
              <Switch checked={form.stripe_enabled} onChange={(v) => update('stripe_enabled', v)} label="Stripe enabled" />
            </div>
            {form.stripe_enabled && (
              <Field label="Stripe publishable key"><Input value={form.stripe_pk} onChange={(e) => update('stripe_pk', e.target.value)} placeholder="pk_live_…" /></Field>
            )}
          </section>

          <section className="card">
            <div className="card-head"><h2><Megaphone size={17} /> Announcement & support</h2></div>
            <div className="form">
              <Field label="Dashboard announcement" hint="Shown at the top of every player dashboard">
                <Textarea value={form.announcement} onChange={(e) => update('announcement', e.target.value)} rows={2} placeholder="e.g. Free Fire Friday cup at 9 PM — 50 slots" maxLength={400} />
              </Field>
              <Field label="Support email"><Input type="email" value={form.support_email} onChange={(e) => update('support_email', e.target.value)} placeholder="apnatournament3@gmail.com" /></Field>
              <div className="gateway-row">
                <div>
                  <b>Auto notifications</b>
                  <small>Random promo/new tournament notifications to users (max 2/day).</small>
                </div>
                <Switch checked={form.auto_notify} onChange={(v) => update('auto_notify', v)} label="Auto notifications" />
              </div>
              <div className="gateway-row">
                <div>
                  <b>Logo tap admin access</b>
                  <small>When off, admin unlock cannot be opened from the logo tap.</small>
                </div>
                <Switch checked={form.logo_tap_admin} onChange={(v) => update('logo_tap_admin', v)} label="Logo tap admin access" />
              </div>
              <div className="gateway-row">
                <div>
                  <b>Enable admin data cleanup</b>
                  <small>When ON, admin can delete old test tournaments/transactions from Data Cleanup page. Keep OFF in normal use.</small>
                </div>
                <Switch checked={form.enable_admin_cleanup} onChange={(v) => update('enable_admin_cleanup', v)} label="Enable admin data cleanup" />
              </div>
              <Button type="button" size="sm" variant="outline" icon={Megaphone} onClick={() => setAnnounceOpen(true)}>Send push announcement</Button>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2><Download size={17} /> App updates</h2><Badge tone="info">In-app updater</Badge></div>
            <p className="small-copy">
              Players below the latest version can use "Check for updates" in Settings. Players below the minimum version
              must update before continuing.
            </p>
            <div className="form">
              <div className="form-two">
                <Field label="Latest app version" hint="e.g. 1.0.7">
                  <Input value={form.app_version} onChange={(e) => update('app_version', e.target.value)} placeholder="1.0.7" />
                </Field>
                <Field label="Minimum required version" hint="Below this the update gate blocks the app">
                  <Input value={form.min_app_version} onChange={(e) => update('min_app_version', e.target.value)} placeholder="1.0.7" />
                </Field>
              </div>
              <Field label="Update download URL" hint="Direct APK / release link opened by the update button">
                <Input value={form.update_url} onChange={(e) => update('update_url', e.target.value)} placeholder="https://github.com/.../apka-tournament.apk" />
              </Field>
              <div className="gateway-row">
                <div>
                  <b>Force update gate</b>
                  <small>Show the update popup automatically (dismissible unless below minimum version).</small>
                </div>
                <Switch checked={form.force_update} onChange={(v) => update('force_update', v)} label="Force update gate" />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2><ShieldCheck size={17} /> Legal text</h2><Badge tone="muted">Shown in app</Badge></div>
            <div className="form">
              <Field label="Privacy policy">
                <Textarea value={form.privacy_policy} onChange={(e) => update('privacy_policy', e.target.value)} rows={8} />
              </Field>
              <Field label="Terms of use">
                <Textarea value={form.terms} onChange={(e) => update('terms', e.target.value)} rows={8} />
              </Field>
            </div>
          </section>
        </div>

        <aside className="settings-admin-side">
          <section className="card sticky-card">
            <div className="card-head"><h2><Save size={17} /> Save changes</h2></div>
            <Button type="submit" block size="lg" loading={busy} icon={Save}>Save all settings</Button>
            <div className="publish-note"><AlertTriangle size={13} /> Prize splits, fees and timings are validated on the server. Invalid values are rejected.</div>
            <div className="current-split">
              <div><span>Organiser winner</span><b>{form.winner_share}%</b></div>
              <div><span>Organiser</span><b>{form.organiser_share}%</b></div>
              <div><span>Checker</span><b>{form.checker_share}%</b></div>
              <div><span>Admin</span><b>{form.admin_share}%</b></div>
              <div><span>User winner</span><b>{form.user_tournament_winner_share}%</b></div>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2><Wrench size={17} /> Maintenance mode</h2></div>
            <p className="small-copy">
              Turns off joins and tournament creation. Enabling it cancels every active tournament and refunds all entry
              fees automatically.
            </p>
            <div className="maintenance-row">
              <Badge tone={settings?.maintenance_mode ? 'danger' : 'success'} dot>
                {settings?.maintenance_mode ? 'ON' : 'OFF'}
              </Badge>
              <Button
                type="button"
                size="sm"
                variant={settings?.maintenance_mode ? 'success' : 'danger'}
                onClick={() => setMaintenanceOpen(true)}
              >
                {settings?.maintenance_mode ? 'Turn off' : 'Turn on'}
              </Button>
            </div>
            <Field label="Maintenance message">
              <Textarea value={form.maintenance_message} onChange={(e) => update('maintenance_message', e.target.value)} rows={3} placeholder="We are upgrading the arena. Entries are refunded." maxLength={400} />
            </Field>
          </section>

          <section className="card">
            <div className="card-head"><h2><Settings2 size={17} /> Platform state</h2></div>
            <ul className="side-list">
              <li><span>Mode</span><b>{settings?.maintenance_mode ? 'Maintenance' : 'Live'}</b></li>
              <li><span>User create</span><b>{settings?.enable_user_tournament_create ? `On (${formatINR(settings?.user_tournament_create_fee ?? 0)})` : 'Permission only'}</b></li>
              <li><span>User verification</span><b>{settings?.user_tournaments_admin_verify_no_checker ? 'Admin only' : 'Checker flow'}</b></li>
              <li><span>Private tournaments</span><b>{settings?.allow_private_tournaments ? 'Allowed' : 'Disabled'}</b></li>
              <li><span>Min deposit</span><b>{formatINR(settings?.min_deposit)}</b></li>
              <li><span>Min withdrawal</span><b>{formatINR(settings?.min_withdrawal)}</b></li>
              <li><span>UPI</span><b>{settings?.upi_id || 'Not set'}</b></li>
              <li><span>App version</span><b>{settings?.app_version ?? '1.0.0'}</b></li>
            </ul>
          </section>

          <section className="card caution-card">
            <ShieldCheck size={19} />
            <div>
              <b>Admin security</b>
              <small>Hide this panel by turning admin access off in Settings. Only 3 admin password attempts are allowed per day.</small>
            </div>
          </section>
        </aside>
      </form>

      <Modal
        open={maintenanceOpen}
        onClose={() => setMaintenanceOpen(false)}
        title={settings?.maintenance_mode ? 'Turn off maintenance?' : 'Turn on maintenance?'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setMaintenanceOpen(false)}>Cancel</Button>
            <Button variant={settings?.maintenance_mode ? 'success' : 'danger'} loading={busy} onClick={toggleMaintenance}>
              {settings?.maintenance_mode ? 'Go live' : 'Cancel active tournaments & refund'}
            </Button>
          </>
        }
      >
        <div className="form">
          {settings?.maintenance_mode ? (
            <Alert tone="info" title="Platform will reopen">
              Joins and tournament creation will be available again immediately.
            </Alert>
          ) : (
            <Alert tone="danger" title="This cancels active tournaments">
              Every tournament in upcoming, full or live status is cancelled. All entry fees are refunded to players&apos;
              wallets automatically. Completed matches are untouched.
            </Alert>
          )}
          <p className="modal-copy">The maintenance message currently set is:</p>
          <blockquote>{form.maintenance_message || 'We are upgrading the arena. Entries are refunded.'}</blockquote>
        </div>
      </Modal>

      <Modal
        open={announceOpen}
        onClose={() => setAnnounceOpen(false)}
        title="Send announcement"
        sub="Delivered as an in-app notification to every active account."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAnnounceOpen(false)}>Cancel</Button>
            <Button icon={Megaphone} loading={annBusy} onClick={announce}>Send to all</Button>
          </>
        }
      >
        <div className="form">
          <Field label="Title"><Input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Friday cup is live" maxLength={120} /></Field>
          <Field label="Message"><Textarea value={annBody} onChange={(e) => setAnnBody(e.target.value)} rows={4} placeholder="Tell players what is new" maxLength={600} /></Field>
          <Field label="Link (optional)" hint="In-app path such as /app/tournaments"><Input value={annLink} onChange={(e) => setAnnLink(e.target.value)} placeholder="/app/tournaments" /></Field>
          <Alert tone="warn">Banned accounts are skipped. The broadcast is recorded in the audit log.</Alert>
        </div>
      </Modal>
    </div>
  )
}
