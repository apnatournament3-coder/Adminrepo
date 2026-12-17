import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarClock,
  Gamepad2,
  Info,
  Save,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { createTournament, getGames } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import { Alert, Badge, Button, Field, Input, PageHead, Select, Spinner, Switch, Textarea } from '../../components/ui'
import { cn, errorMessage, formatDateTime, formatINR, gameTone, minStartTime } from '../../lib/utils'

const defaultRules = `1. Join the room with the exact in-game name and UID you registered.
2. Room ID and password are shared in the app 5 minutes before the start time. Do not share them with anyone.
3. Teaming, hacking, modified clients, emulators (where prohibited) and abusive behaviour lead to disqualification without refund.
4. The match must start on time. Late players may not be accommodated.
5. The organiser submits the winner screenshot and full-match recording. An independent scam checker verifies the result.
6. If the result is not approved within 6 hours of the start time, the match is cancelled and every entry fee is refunded automatically.
7. Admin decisions on cheating and disputes are final.`

export function CreateTournament({ backTo = '/organiser' }: { backTo?: string } = {}) {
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
  const [joinPassword, setJoinPassword] = useState('')
  const [isPrivate, setIsPrivate] = useState(false)
  const [useCustomSplits, setUseCustomSplits] = useState(false)
  const [splitW, setSplitW] = useState('40')
  const [splitO, setSplitO] = useState('20')
  const [splitC, setSplitC] = useState('20')
  const [splitA, setSplitA] = useState('20')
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
  const isPaidCreator = !profile?.can_organise && settings?.enable_user_tournament_create
  const canUseCustom = Boolean(profile?.can_set_custom_splits && useCustomSplits && (!isPaidCreator || settings?.allow_custom_splits_user_tournaments))
  const wShare = isPaidCreator
    ? (canUseCustom ? Math.max(50, Number(splitW) || 50) : Math.max(50, settings?.user_tournament_winner_share ?? 50))
    : (canUseCustom ? (Number(splitW) || 0) : (settings?.winner_share ?? 40))
  const oShare = isPaidCreator ? (100 - wShare) : (canUseCustom ? (Number(splitO) || 0) : (settings?.organiser_share ?? 20))
  const cShare = isPaidCreator ? 0 : (canUseCustom ? (Number(splitC) || 0) : (settings?.checker_share ?? 20))
  const aShare = isPaidCreator ? 0 : (canUseCustom ? (Number(splitA) || 0) : (settings?.admin_share ?? 20))
  const startDate = start ? new Date(start) : null
  const minLeadMin = profile?.can_organise ? (settings?.org_min_start_lead_minutes ?? 10) : (settings?.user_min_start_lead_minutes ?? 10)
  const tooSoon = !startDate || startDate.getTime() < Date.now() + (minLeadMin - 0.5) * 60_000
  const tooFar = Boolean(startDate && startDate.getTime() > Date.now() + 30 * 86400_000)


  const fail = (msg: string) => { setError(msg); toast(msg, 'error'); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!game) return fail('Choose a game.')
    if (title.trim().length < 3) return fail('Tournament name must be at least 3 characters.')
    if (!mode) return fail('Choose a mode.')
    if (!teamType) return fail('Choose a team type.')
    if (slotsNum < 2) return fail('There must be at least 2 slots.')
    if (feeNum < 0) return fail('Entry fee cannot be negative.')
    if (!startDate || tooSoon) return fail(`Start time must be at least ${minLeadMin} minutes from now.`)
    if (tooFar) return fail('Start time must be within 30 days.')
    setBusy(true)
    try {
      let splits: {splitWinner?: number; splitOrganiser?: number; splitChecker?: number; splitAdmin?: number} = {}
      if (profile?.can_set_custom_splits && useCustomSplits) {
        if (isPaidCreator) {
          const w = Number(splitW)
          if (!Number.isFinite(w) || w < 50 || w > 100) return fail('Winner share must be between 50% and 100%.')
          splits = { splitWinner: w, splitOrganiser: 100 - w, splitChecker: 0, splitAdmin: 0 }
        } else {
          const w = Number(splitW), o = Number(splitO), c = Number(splitC), a = Number(splitA)
          if (![w,o,c,a].every(n => Number.isFinite(n) && n >= 0)) return fail('Split percentages must be numbers.')
          if (Math.round((w+o+c+a)*100)/100 !== 100) return fail('Split percentages must total 100%.')
          splits = { splitWinner: w, splitOrganiser: o, splitChecker: c, splitAdmin: a }
        }
      }
      const { id } = await createTournament({
        gameId: game.id,
        title: title.trim(),
        mode,
        teamType,
        totalSlots: slotsNum,
        entryFee: feeNum,
        startTime: startDate.toISOString(),
        bannerUrl: game.banner_url ?? null,
        rules,
        customRules: custom.trim() || null,
        joinPassword: profile?.can_set_tournament_password && joinPassword.trim() ? joinPassword.trim() : undefined,
        isPrivate,
        ...splits,
      })
      await refreshWallet()
      success('Tournament created. Players can join now.')
      navigate(`/app/tournaments/${id}`)
    } catch (err) {
      const msg = errorMessage(err)
      setError(msg)
      toast(msg, 'error')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (loading) return
    const allowed = Boolean(profile?.can_organise || settings?.enable_user_tournament_create)
    if (!allowed) {
      toast('Creating tournaments is currently not available.', 'error')
      navigate(backTo, { replace: true })
    }
  }, [loading, profile?.can_organise, settings?.enable_user_tournament_create, backTo, navigate, toast])

  if (loading) {
    return (
      <div className="stack">
        <PageHead title="Create tournament" back={backTo} />
        <Spinner label="Loading games" />
      </div>
    )
  }

  const canCreateHere = Boolean(profile?.can_organise || settings?.enable_user_tournament_create)
  if (!canCreateHere) {
    return (
      <div className="stack">
        <PageHead title="Create tournament" back={backTo} />
        <Alert tone="danger" title="Not available">
          Creating tournaments is currently turned off by the admin.
        </Alert>
        <Link to={backTo} className="btn btn-outline">Go back</Link>
      </div>
    )
  }

  return (
    <div className="stack">
      <PageHead
        title="Create tournament"
        sub="Set the match, slots and fee. Start time must be at least 10 minutes ahead."
        back={backTo}
      />

      {settings?.maintenance_mode && (
        <Alert tone="warn" title="Maintenance mode is active">Creating tournaments is paused until admin turns it off.</Alert>
      )}
      {!profile?.can_organise && settings?.enable_user_tournament_create && (settings?.user_tournament_create_fee ?? 0) > 0 && (
        <Alert tone="info" title="Creation fee">
          A creation fee of {formatINR(settings?.user_tournament_create_fee ?? 0)} will be deducted from your wallet when you create this tournament.
        </Alert>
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
              <Field label="Start date & time" hint={`At least ${minLeadMin} minutes ahead, within 30 days`}>
                <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              {startDate && <div className="muted-note">Selected: {formatDateTime(startDate.toISOString())}</div>}
              {tooSoon && <span className="field-warn"><AlertTriangle size={13} /> Pick a start time at least {minLeadMin} minutes from now.</span>}
              {profile?.can_set_tournament_password && (
                <Field label="Tournament join password (optional)" hint="3-40 characters. Share this with players to let them join.">
                  <Input value={joinPassword} onChange={(e) => setJoinPassword(e.target.value)} placeholder="e.g. 1234" maxLength={40} />
                </Field>
              )}
              {settings?.allow_private_tournaments !== false && (
                <div className="gateway-row">
                  <div>
                    <b>Private tournament</b>
                    <small>Not shown in public lists. Share the link with friends to join.</small>
                  </div>
                  <Switch checked={isPrivate} onChange={setIsPrivate} label="Private tournament" />
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2><Trophy size={17} /> Banner & rules</h2>
              <Badge tone="muted">Auto banner</Badge>
            </div>
            <div className="form">
              <div className="banner-upload">
                <div className={cn('banner-preview', `tone-${gameTone(game)}`)}>
                  {game?.banner_url ? (
                    <img src={game.banner_url} alt="Banner preview" />
                  ) : (
                    <>
                      <span className="banner-orb" />
                      <b>{title || 'Your tournament'}</b>
                      <small>{game?.name ?? 'Game'} · {mode || 'Mode'}</small>
                    </>
                  )}
                </div>
                <div className="banner-upload-side">
                  <small className="muted-note">The game banner will be applied automatically.</small>
                </div>
              </div>

              <Field label="Default rules" hint="Players can read these before joining">
                <Textarea value={rules} onChange={(e) => setRules(e.target.value)} rows={8} />
              </Field>
              <Field label="Extra custom rules (optional)" hint="Appended as organiser-specific rules">
                <Textarea
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  rows={3}
                  placeholder="e.g. Only mobile players. No emulator."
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
                {game?.banner_url && <img src={game.banner_url} alt="" />}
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

            {profile?.can_set_custom_splits && (!isPaidCreator || settings?.allow_custom_splits_user_tournaments) && (
              <div className="card-soft" style={{padding:'12px', marginBottom:12}}>
                <label style={{display:'flex', gap:8, alignItems:'center', fontSize:13}}>
                  <input type="checkbox" checked={useCustomSplits} onChange={e=>setUseCustomSplits(e.target.checked)} /> {isPaidCreator ? 'Set winner percentage (you get the rest)' : 'Use custom splits (must total 100%)'}
                </label>
                {useCustomSplits && (
                  <div className="form" style={{marginTop:10}}>
                    {isPaidCreator && <small className="muted-note">Winner must be at least 50%. You receive the remaining pool amount.</small>}
                    <Field label="Winner %"><Input type="number" min={isPaidCreator ? 50 : 0} max={100} value={splitW} onChange={e=>setSplitW(e.target.value)} /></Field>
                    {!isPaidCreator && (
                      <>
                        <Field label="Organiser %"><Input type="number" min={0} max={100} value={splitO} onChange={e=>setSplitO(e.target.value)} /></Field>
                        <Field label="Checker %"><Input type="number" min={0} max={100} value={splitC} onChange={e=>setSplitC(e.target.value)} /></Field>
                        <Field label="Platform %"><Input type="number" min={0} max={100} value={splitA} onChange={e=>setSplitA(e.target.value)} /></Field>
                        <small className="muted-note">Total: {Number(splitW||0)+Number(splitO||0)+Number(splitC||0)+Number(splitA||0)}%</small>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="split-preview">
              <span className="eyebrow"><Trophy size={13} /> Prize preview</span>
              <div className="split-preview-total">
                <span>Collected pool</span>
                <b>{formatINR(pool)}</b>
              </div>
              {isPaidCreator ? (
                <>
                  <div className="split-preview-row winner"><span><Trophy size={14} /> Winner receives</span><b>{formatINR(Math.round((pool * wShare) / 100))}</b></div>
                  <div className="split-preview-row"><span><Wallet size={14} /> You receive</span><b>{formatINR(Math.round((pool * oShare) / 100))}</b></div>
                  <div className="breakdown-note">
                    <Info size={13} /> Amounts calculated from the collected pool (filled slots). Tournament creation fee (paid in advance) is non-refundable.
                  </div>
                </>
              ) : (
                <>
                  <div className="split-preview-row winner"><span><Trophy size={14} /> Winner</span><b>{formatINR(Math.round((pool * wShare) / 100))}</b></div>
                  <div className="split-preview-row"><span><ShieldCheck size={14} /> Checker</span><b>{formatINR(Math.round((pool * cShare) / 100))}</b></div>
                  <div className="split-preview-row"><span><Sparkles size={14} /> Platform</span><b>{formatINR(Math.round((pool * aShare) / 100))}</b></div>
                  <div className="split-preview-row"><span><Wallet size={14} /> You</span><b>{formatINR(Math.round((pool * oShare) / 100))}</b></div>
                  <div className="breakdown-note">
                    <Info size={13} /> Only filled slots are counted. Prize money is calculated automatically.
                  </div>
                </>
              )}
            </div>

            <Button type="submit" block size="lg" loading={busy} icon={Save} disabled={settings?.maintenance_mode}>
              {isPaidCreator && (settings?.user_tournament_create_fee ?? 0) > 0
                ? `Pay ${formatINR(settings?.user_tournament_create_fee ?? 0)} & Publish`
                : 'Publish tournament'}
            </Button>
            <Link to={backTo} className="btn btn-ghost btn-sm btn-block">Cancel</Link>
            {isPaidCreator ? (
              <div className="publish-note">
                <ShieldCheck size={13} /> Creation fee is paid in advance from your wallet (non-refundable). If enough players do not join or any issue happens, admin/platform is not responsible; you are responsible for sharing/joining. Follow all rules.
              </div>
            ) : (
              <div className="publish-note">
                <ShieldCheck size={13} /> You must submit room details and winner proof on time. Late results auto-refund every player.
              </div>
            )}
          </section>
        </aside>
      </form>
    </div>
  )
}
