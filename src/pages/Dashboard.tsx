import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Gamepad2,
  Hash,
  History,
  LifeBuoy,
  Plus,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet as WalletIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { getGames, getMyEntries, getMyTransactions, getTournamentByJoinCode, getTournaments } from '../lib/api'
import { useAsync } from '../hooks/useAsync'
import { Alert, Badge, Button, Countdown, Empty, Input, Modal, PageHead, Progress, Spinner, StatCard } from '../components/ui'
import { TournamentCard } from '../components/TournamentCard'
import { cn, errorMessage, formatDateTime, formatINR, gameTone } from '../lib/utils'
import { useToast } from '../context/ToastContext'
import type { Game } from '../lib/types'

export function Dashboard() {
  const { profile, wallet, settings } = useAuth()
  const navigate = useNavigate()
  const { error: toastError } = useToast()
  const [showPromo, setShowPromo] = useState(false)
  const [codeInput, setCodeInput] = useState('')
  const [codeBusy, setCodeBusy] = useState(false)

  const canCreateUserTournament = Boolean(
    profile && !profile.can_organise && (profile.can_create_user_tournaments || settings?.enable_user_tournament_create),
  )
  const canCreateTournament = Boolean(profile?.can_organise || canCreateUserTournament)
  const joinByCode = async () => {
    const code = codeInput.trim()
    if (!code) return
    setCodeBusy(true)
    try {
      const res = await getTournamentByJoinCode(code)
      navigate(`/app/tournaments/${res.id}`)
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      setCodeBusy(false)
    }
  }

  useEffect(() => {
    if (!canCreateUserTournament) return
    if (settings?.promo_show_always) {
      setShowPromo(true)
      return
    }
    const key = 'hideCreatePromoSession'
    if (sessionStorage.getItem(key)) return
    setShowPromo(true)
  }, [canCreateUserTournament, settings?.promo_show_always])

  const { data, loading, error, reload } = useAsync(async () => {
    if (!profile) return null
    const [tournaments, entries, txs, games] = await Promise.all([
      getTournaments({ status: ['upcoming', 'full', 'live'], limit: 16 }),
      getMyEntries(profile.id),
      getMyTransactions(profile.id, 40),
      getGames(),
    ])
    return { tournaments, entries, txs, games }
  }, [profile?.id])

  if (loading || !data) {
    return (
      <div>
        <PageHead title={`Ready, ${profile?.username ?? 'player'}?`} sub="Loading your arena…" />
        <Spinner label="Fetching tournaments and wallet" />
      </div>
    )
  }

  const joinedIds = new Set(data.entries.map((e) => e.participant.tournament_id))
  const activeEntries = data.entries.filter(
    (e) => e.tournament && ['upcoming', 'full', 'live'].includes(e.tournament.status),
  )
  const nextEntry = [...activeEntries].sort((a, b) => {
    const aLive = a.tournament?.status === 'live' ? 0 : 1
    const bLive = b.tournament?.status === 'live' ? 0 : 1
    if (aLive !== bLive) return aLive - bLive
    return new Date(a.tournament!.start_time).getTime() - new Date(b.tournament!.start_time).getTime()
  })[0]
  const wins = data.entries.filter((e) => e.tournament?.winner_id === profile?.id).length
  const prizes = data.txs.filter((t) => t.kind === 'prize').reduce((sum, t) => sum + t.amount, 0)
  const upcoming = data.tournaments.filter((t) => t.status === 'upcoming' || t.status === 'full').slice(0, 6)
  const live = data.tournaments.filter((t) => t.status === 'live')

  return (
    <div className="stack">
      <Modal
        open={showPromo}
        onClose={() => {
          if (!settings?.promo_show_always) sessionStorage.setItem('hideCreatePromoSession', '1')
          setShowPromo(false)
        }}
        title="Create your own tournament"
        footer={
          <>
            <Button variant="ghost" onClick={() => {
              if (!settings?.promo_show_always) sessionStorage.setItem('hideCreatePromoSession', '1')
              setShowPromo(false)
            }}>Close</Button>
            <Button onClick={() => {
              if (!settings?.promo_show_always) sessionStorage.setItem('hideCreatePromoSession', '1')
              setShowPromo(false)
              navigate('/app/create-tournament')
            }}>Create now</Button>
          </>
        }
      >
        <p>Create and run your own tournament (paid). Share with friends and manage it from the app.</p>
        {settings?.user_tournament_create_fee != null && settings.user_tournament_create_fee > 0 && (
          <p className="small-copy">Creation fee: {formatINR(settings.user_tournament_create_fee)} (from wallet).</p>
        )}
      </Modal>
      <PageHead
        title={`Ready, ${profile?.username ?? 'player'}?`}
        sub="Your next clutch is one tap away."
        right={
          <Link to="/app/tournaments" className="btn btn-outline btn-sm">
            Browse all <ArrowRight size={15} />
          </Link>
        }
      />

      {error && <Alert tone="danger" title="Could not load everything">{error} <button className="inline-link" onClick={reload}>Retry</button></Alert>}
      {profile && profile.strikes > 0 && (
        <Alert tone="warn" title={`${profile.strikes} strike${profile.strikes > 1 ? 's' : ''} on your account`}>
          Points: {profile.points}. Three strikes pause organiser access automatically.
        </Alert>
      )}
      {settings?.announcement && (
        <div className="announcement">
          <Sparkles size={18} />
          <div>
            <b>Announcement</b>
            <span>{settings.announcement}</span>
          </div>
        </div>
      )}

      <section className="dash-hero">
        <div className="dash-hero-glow" />
        <div className="dash-hero-main">
          <div className="dash-balance-label">
            <span>Total wallet</span>
            <Badge tone="success" dot>Secured</Badge>
          </div>
          <div className="dash-balance">{formatINR(wallet.balance + wallet.locked)}</div>
          <div className="dash-balance-split">
            <span>Available <b>{formatINR(wallet.balance)}</b></span>
            <span>Locked prize <b>{formatINR(wallet.locked)}</b></span>
          </div>
          <div className="dash-hero-actions">
            <Link to="/app/wallet?tab=deposit" className="btn btn-primary btn-sm"><Plus size={16} /> Add money</Link>
            <Link to="/app/wallet?tab=withdraw" className="btn btn-outline btn-sm"><ArrowDownToLine size={16} /> Withdraw</Link>
            <Link to="/app/history" className="btn btn-ghost btn-sm"><History size={16} /> History</Link>
          </div>
        </div>
        <div className="dash-hero-side">
          <div className="hero-mini-stat"><Trophy size={16} /><span><small>Matches</small><b>{data.entries.length}</b></span></div>
          <div className="hero-mini-stat"><ShieldCheck size={16} /><span><small>Wins</small><b>{wins}</b></span></div>
          <div className="hero-mini-stat"><WalletIcon size={16} /><span><small>Prize money</small><b>{formatINR(prizes)}</b></span></div>
        </div>
      </section>

      {nextEntry && nextEntry.tournament && (
        <section className="next-match">
          <div className="next-match-art">
            <span className={cn('next-art-inner', `tone-${gameTone(nextEntry.tournament.game)}`)}>
              <Gamepad2 size={30} />
            </span>
          </div>
          <div className="next-match-main">
            <span className="eyebrow">
              {nextEntry.tournament.status === 'live' ? 'Live now' : 'Your next match'}
            </span>
            <h3>{nextEntry.tournament.title}</h3>
            <div className="next-meta">
              <span><Users size={14} /> Slot #{nextEntry.participant.slot_no}</span>
              <span><CalendarClock size={14} /> {formatDateTime(nextEntry.tournament.start_time)}</span>
            </div>
            <div className="next-note">
              Room ID &amp; password unlock {nextEntry.tournament.is_user_created
                ? (settings?.user_room_reveal_minutes ?? settings?.room_reveal_minutes_before_start ?? 5)
                : (settings?.org_room_reveal_minutes ?? settings?.room_reveal_minutes_before_start ?? 5)}{' '}
              minute{((nextEntry.tournament.is_user_created
                ? (settings?.user_room_reveal_minutes ?? settings?.room_reveal_minutes_before_start ?? 5)
                : (settings?.org_room_reveal_minutes ?? settings?.room_reveal_minutes_before_start ?? 5)) === 1) ? '' : 's'} before start.
            </div>
          </div>
          <div className="next-match-cta">
            <Countdown target={nextEntry.tournament.start_time} className="big-countdown" />
            <Link to={`/app/tournaments/${nextEntry.tournament.id}`} className="btn btn-primary btn-sm">
              Open match <ArrowUpRight size={15} />
            </Link>
          </div>
        </section>
      )}

      <section className="quick-grid">
        <Link to="/app/wallet?tab=deposit" className="quick-tile">
          <span className="quick-icon green"><Plus size={19} /></span>
          <b>Add money</b>
          <small>UPI + UTR verification</small>
        </Link>
        <Link to="/app/wallet?tab=withdraw" className="quick-tile">
          <span className="quick-icon orange"><ArrowDownToLine size={19} /></span>
          <b>Withdraw</b>
          <small>Manual UPI payout</small>
        </Link>
        <Link to="/app/history" className="quick-tile">
          <span className="quick-icon blue"><History size={19} /></span>
          <b>History</b>
          <small>Every rupee movement</small>
        </Link>
        {canCreateTournament && (
          <Link to="/app/create-tournament" className="quick-tile">
            <span className="quick-icon green"><Trophy size={19} /></span>
            <b>Create tournament</b>
            <small>{profile?.can_organise ? 'Organiser' : `Paid ₹${settings?.user_tournament_create_fee ?? 0}`}</small>
          </Link>
        )}
        <Link to="/app/support" className="quick-tile">
          <span className="quick-icon purple"><LifeBuoy size={19} /></span>
          <b>Support</b>
          <small>Complain or appeal</small>
        </Link>
      </section>
      {settings?.allow_private_tournaments !== false && (
      <section className="card" style={{ padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Hash size={18} />
          <b>Join by code</b>
        </div>
        <p className="small-copy" style={{ marginBottom: 10 }}>Enter the private tournament code shared with you.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
            placeholder="Enter code (e.g. 123456)"
            inputMode="numeric"
            maxLength={8}
            style={{ flex: '1 1 180px', minWidth: 180 }}
          />
          <Button onClick={joinByCode} loading={codeBusy} disabled={!codeInput.trim()}>
            Join
          </Button>
        </div>
      </section>
      )}

      {live.length > 0 && (
        <section>
          <div className="section-line">
            <h2><span className="live-dot" /> Live right now</h2>
            <Link to="/app/tournaments">View all</Link>
          </div>
          <div className="t-grid">
            {live.slice(0, 3).map((t) => (
              <TournamentCard key={t.id} tournament={t} settings={settings} joined={joinedIds.has(t.id)} />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="section-line">
          <h2>Upcoming tournaments</h2>
          <Link to="/app/tournaments">See all <ArrowRight size={14} /></Link>
        </div>
        {upcoming.length ? (
          <div className="t-grid">
            {upcoming.map((t) => (
              <TournamentCard key={t.id} tournament={t} settings={settings} joined={joinedIds.has(t.id)} />
            ))}
          </div>
        ) : (
          <Empty
            icon={Trophy}
            title="No open tournaments yet"
            text="New matches are added by verified organisers. Check back soon or ask admin."
            action={<Link to="/app/tournaments" className="btn btn-outline btn-sm">Refresh</Link>}
          />
        )}
      </section>

      <section className="game-row-wrap">
        <div className="section-line">
          <h2>Choose your game</h2>
          <span className="muted-note">More titles added by admin</span>
        </div>
        <div className="game-row">
          {(data.games as Game[]).map((g) => (
            <Link key={g.id} to={`/app/tournaments?game=${g.slug}`} className={cn('game-tile', `tone-${gameTone(g)}`)}>
              <span className="game-tile-art">{g.name.slice(0, 2).toUpperCase()}</span>
              <b>{g.name}</b>
              <small>{g.modes[0]}</small>
            </Link>
          ))}
        </div>
      </section>

      <section className="split-strip">
        <div>
          <span className="eyebrow">Fair & automatic</span>
          <h3>Prizes are calculated automatically</h3>
          <p>The entry fees build the prize pool, and the winner prize is calculated by the system and credited to the wallet automatically.</p>
        </div>
      </section>

      <div className="content-hint">
        <ShieldCheck size={15} /> Money is held server-side. The app can never edit a balance directly.
      </div>
    </div>
  )
}
