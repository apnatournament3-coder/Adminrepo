import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarClock,
  Gamepad2,
  ImagePlus,
  Info,
  Percent,
  Save,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { createTournament, getGames, uploadPublic } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import { Alert, Badge, Button, Field, Input, PageHead, Select, Spinner, Textarea } from '../../components/ui'
import { compressImage } from '../../lib/auth'
import { cn, errorMessage, formatDateTime, formatINR, gameTone, minStartTime } from '../../lib/utils'

const defaultRules = `1. Join the room with the exact in-game name and UID you registered.
2. Room ID and password are shared in the app 5 minutes before the start time. Do not share them with anyone.
3. Teaming, hacking, modified clients, emulators (where prohibited) and abusive behaviour lead to disqualification without refund.
4. The match must start on time. Late players may not be accommodated.
5. The organiser submits the winner screenshot and full-match recording. An independent scam checker verifies the result.
6. If the result is not approved within 1 hour of the start time, the match is cancelled and every entry fee is refunded automatically.
7. Admin decisions on cheating and disputes are final.`

export function CreateTournament() {
  const { profile, settings, refreshWallet } = useAuth()
  const { toast, success } = useToast()
  const navigate = useNavigate()

  const { data: games, loading } = useAsync(() => getGames(), [])
  const [gameId, setGameId] = useState('')
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState('')
  const [teamType, setTeamType] = useState('')
  const [slots, setSlots] = useState('50')
  const [fee, setFee] = useState('10')
  const [start, setStart] = useState(minStartTime(60))
  const [rules, setRules] = useState(defaultRules)
  const [custom, setCustom] = useState('')
  const [bannerUrl, setBannerUrl] = useState<string | null>(null)
  const [bannerBusy, setBannerBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const game = useMemo(() => games?.find((g) => g.id === gameId) ?? null, [games, gameId])

  useEffect(() => {
    if (!game) return
    if (!game.modes.includes(mode)) setMode(game.modes[0] ?? '')
    if (!game.team_types.includes(teamType)) setTeamType(game.team_types[0] ?? '')
  }, [game])

  useEffect(() => {
    if (!gameId && games?.length) setGameId(games[0].id)
  }, [games, gameId])

  const slotsNum = Math.max(0, Math.min(200, Number(slots) || 0))
  const feeNum = Math.max(0, Math.min(10000, Number(fee) || 0))
  const pool = slotsNum * feeNum
  const wShare = settings?.winner_share ?? 40
  const oShare = settings?.organiser_share ?? 20
  const cShare = settings?.checker_share ?? 20
  const aShare = settings?.admin_share ?? 20
  const startDate = start ? new Date(start) : null
  const tooSoon = !startDate || startDate.getTime() < Date.now() + 9.5 * 60_000
  const tooFar = Boolean(startDate && startDate.getTime() > Date.now() + 30 * 86400_000)

  const pickBanner = async (file: File | null) => {
    if (!file || !profile) return
    setBannerBusy(true)
    try {
      const img = await compressImage(file, 1400, 0.82)
      setBannerUrl(await uploadPublic('banners', img, profile.id))
      success('Banner uploaded.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBannerBusy(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!game) return setError('Choose a game.')
    if (title.trim().length < 3) return setError('Tournament name must be at least 3 characters.')
    if (!mode) return setError('Choose a mode.')
    if (!teamType) return setError('Choose a team type.')
    if (slotsNum < 2) return setError('There must be at least 2 slots.')
    if (feeNum < 0) return setError('Entry fee cannot be negative.')
    if (!startDate || tooSoon) return setError('Start time must be at least 10 minutes from now.')
    if (tooFar) return setError('Start time must be within 30 days.')
    setBusy(true)
    try {
      const { id } = await createTournament({
        gameId: game.id,
        title: title.trim(),
        mode,
        teamType,
        totalSlots: slotsNum,
        entryFee: feeNum,
        startTime: startDate.toISOString(),
        bannerUrl,
        rules,
        customRules: custom.trim() || null,
      })
      await refreshWallet()
      success('Tournament created. Players can join now.')
      navigate(`/app/tournaments/${id}`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="stack">
        <PageHead title="Create tournament" back="/organiser" />
        <Spinner label="Loading games" />
      </div>
    )
  }

  return (
    <div className="stack">
      <PageHead
        title="Create tournament"
        sub="Set the match, slots and fee. Start time must be at least 10 minutes ahead."
        back="/organiser"
      />

      {settings?.maintenance_mode && (
        <Alert tone="warn" title="Maintenance mode is active">Creating tournaments is paused until admin turns it off.</Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}

      <form onSubmit={submit} className="create-layout">
        <div className="create-main">
          <section className="card">
            <div className="card-head"><h2><Gamepad2 size={17} /> Game & format</h2></div>
            <div className="form">
              <Field label="Game" hint="Only games added and activated by admin are shown">
                <div className="game-pick-grid">
                  {games?.map((g) => (
                    <button
                      type="button"
                      key={g.id}
                      className={cn('game-pick', `tone-${gameTone(g)}`, gameId === g.id && 'active')}
                      onClick={() => setGameId(g.id)}
                    >
                      <span>{g.name.slice(0, 2).toUpperCase()}</span>
                      <b>{g.name}</b>
                      {gameId === g.id && <Sparkles size={14} />}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Tournament name">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Friday Night Clash" maxLength={90} />
              </Field>
              <div className="form-two">
                <Field label="Mode">
                  <Select value={mode} onChange={(e) => setMode(e.target.value)} disabled={!game}>
                    {(game?.modes ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
                  </Select>
                </Field>
                <Field label="Team type">
                  <Select value={teamType} onChange={(e) => setTeamType(e.target.value)} disabled={!game}>
                    {(game?.team_types ?? []).map((t) => <option key={t} value={t}>{t}</option>)}
                  </Select>
                </Field>
              </div>
              <div className="form-two">
                <Field label="Total slots" hint="Between 2 and 200">
                  <Input type="number" min={2} max={200} value={slots} onChange={(e) => setSlots(e.target.value)} />
                </Field>
                <Field label="Entry fee (₹)" hint="Set 0 for a FREE tournament">
                  <Input type="number" min={0} max={10000} value={fee} onChange={(e) => setFee(e.target.value)} />
                </Field>
              </div>
              <Field label="Start date & time" hint="At least 10 minutes ahead, within 30 days">
                <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              {tooSoon && <span className="field-warn"><AlertTriangle size={13} /> Pick a start time at least 10 minutes from now.</span>}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2><ImagePlus size={17} /> Banner & rules</h2>
              <Badge tone="muted">Optional banner</Badge>
            </div>
            <div className="form">
              <div className="banner-upload">
                <div className={cn('banner-preview', `tone-${gameTone(game)}`)}>
                  {bannerUrl ? (
                    <img src={bannerUrl} alt="Banner preview" />
                  ) : (
                    <>
                      <span className="banner-orb" />
                      <b>{title || 'Your tournament'}</b>
                      <small>{game?.name ?? 'Game'} · {mode || 'Mode'}</small>
                    </>
                  )}
                </div>
                <div className="banner-upload-side">
                  <label className="file-drop compact">
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickBanner(e.target.files?.[0] ?? null)} />
                    <ImagePlus size={18} />
                    <span>{bannerBusy ? 'Uploading…' : bannerUrl ? 'Replace banner' : 'Upload banner'}</span>
                  </label>
                  {bannerUrl && (
                    <button type="button" className="text-link" onClick={() => setBannerUrl(null)}>Remove banner</button>
                  )}
                  <small className="muted-note">Wide image works best (16:9). If skipped, a styled game card is used.</small>
                </div>
              </div>

              <Field label="Default rules" hint="Players can read these before joining">
                <Textarea value={rules} onChange={(e) => setRules(e.target.value)} rows={10} />
              </Field>
              <Field label="Extra custom rules (optional)" hint="Appended as organiser-specific rules">
                <Textarea
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  rows={4}
                  placeholder="e.g. Only mobile players. No emulator. Revive not allowed after zone 3."
                />
              </Field>
            </div>
          </section>
        </div>

        <aside className="create-side">
          <section className="card sticky-card">
            <div className="card-head"><h2>Publish summary</h2><Badge tone="brand">Live preview</Badge></div>
            <div className="publish-card">
              <div className={cn('publish-banner', `tone-${gameTone(game)}`)}>
                {bannerUrl && <img src={bannerUrl} alt="" />}
                <span>{game?.name ?? 'Select a game'}</span>
                <b>{title || 'Tournament name'}</b>
                <small>{mode || 'Mode'} · {teamType || 'Team type'}</small>
              </div>
              <div className="publish-rows">
                <div><span><CalendarClock size={14} /> Start</span><b>{startDate ? formatDateTime(startDate.toISOString()) : '—'}</b></div>
                <div><span><Users size={14} /> Slots</span><b>{slotsNum}</b></div>
                <div><span><Wallet size={14} /> Entry</span><b>{feeNum === 0 ? 'FREE' : formatINR(feeNum)}</b></div>
              </div>
            </div>

            <div className="split-preview">
              <span className="eyebrow"><Percent size={13} /> Prize split at full slots</span>
              <div className="split-preview-total">
                <span>Collected pool</span>
                <b>{formatINR(pool)}</b>
              </div>
              <div className="split-preview-row winner"><span><Trophy size={14} /> Winner</span><b>{formatINR(Math.round((pool * wShare) / 100))} · {wShare}%</b></div>
              <div className="split-preview-row"><span><ShieldCheck size={14} /> Checker</span><b>{formatINR(Math.round((pool * cShare) / 100))} · {cShare}%</b></div>
              <div className="split-preview-row"><span><Sparkles size={14} /> Platform</span><b>{formatINR(Math.round((pool * aShare) / 100))} · {aShare}%</b></div>
              <div className="split-preview-row"><span><Wallet size={14} /> You</span><b>{formatINR(Math.round((pool * oShare) / 100))} · {oShare}%</b></div>
              <div className="breakdown-note">
                <Info size={13} /> Only filled slots count. If 40 of 50 slots fill, the same percentages apply to ₹{formatINR(feeNum * 40)}.
              </div>
            </div>

            <Button type="submit" block size="lg" loading={busy} icon={Save} disabled={settings?.maintenance_mode}>
              Publish tournament
            </Button>
            <Link to="/organiser" className="btn btn-ghost btn-sm btn-block">Cancel</Link>
            <div className="publish-note">
              <ShieldCheck size={13} /> You must submit room details and winner proof on time. Late results auto-refund every player.
            </div>
          </section>
        </aside>
      </form>
    </div>
  )
}
