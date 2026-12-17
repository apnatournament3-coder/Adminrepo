import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarClock, Gamepad2, Users } from 'lucide-react'
import type { Tournament, AppSettings } from '../lib/types'
import { cn, countdown, formatDateTime, formatINR, gameTone, statusMeta } from '../lib/utils'
import { Badge, Progress, StatusBadge } from './ui'

export function GameGlyph({ name, size = 18 }: { name?: string | null; size?: number }) {
  const letter = (name || 'A').slice(0, 1).toUpperCase()
  return (
    <span className="game-glyph" style={{ width: size + 16, height: size + 16, fontSize: size * 0.72 }}>
      {letter}
    </span>
  )
}

export function TournamentCard({
  tournament,
  settings,
  joined,
}: {
  tournament: Tournament
  settings?: AppSettings | null
  joined?: boolean
}) {
  const tone = gameTone(tournament.game)
  const winnerShare = tournament.split_winner_pct != null
    ? Number(tournament.split_winner_pct)
    : tournament.is_user_created
      ? Math.max(50, Math.min(100, settings?.user_tournament_winner_share ?? 50))
      : (settings?.winner_share ?? 40)
  const pool = tournament.entry_fee * tournament.joined_count
  const winnerPrize = Math.floor((pool * winnerShare) / 100)
  const started = new Date(tournament.start_time).getTime() <= Date.now()
  const isOpen = tournament.status === 'upcoming' && !started
  const meta = statusMeta[tournament.status]

  return (
    <Link to={`/app/tournaments/${tournament.id}`} className="t-card">
      <div className={cn('t-banner', `tone-${tone}`)}>
        {tournament.banner_url ? (
          <img src={tournament.banner_url} alt="" className="t-banner-img" loading="lazy" />
        ) : (
          <>
            <span className="t-banner-orb orb-a" />
            <span className="t-banner-orb orb-b" />
            <span className="t-banner-mark">{tournament.game?.name?.slice(0, 2).toUpperCase() ?? 'AT'}</span>
          </>
        )}
        <div className="t-banner-top">
          <Badge tone="dark">{tournament.game?.name ?? 'Game'}</Badge>
          <span style={{display:'flex',gap:6}}>
            {tournament.promoted_until && new Date(tournament.promoted_until) > new Date() && <Badge tone="gold">Promoted</Badge>}
            <span className={`status-pill status-${meta.tone}`}>
              {tournament.status === 'live' && <i className="dot" />}
              {meta.label}
            </span>
          </span>
        </div>
        <div className="t-banner-bottom">
          <div>
            <span className="t-kicker">
              {tournament.mode} · {tournament.team_type}
            </span>
            <h3>{tournament.title}</h3>
            <span className="t-org">by @{tournament.organiser?.username ?? 'organiser'}</span>
          </div>
        </div>
      </div>

      <div className="t-body">
        <div className="t-info-row">
          <span>
            <CalendarClock size={14} />
            {formatDateTime(tournament.start_time)}
          </span>
          <span className={cn('t-countdown', started && 'live')}>
            {started ? (tournament.status === 'completed' ? 'Finished' : 'Started') : countdown(tournament.start_time)}
          </span>
        </div>

        <div className="t-slots">
          <div className="t-slots-label">
            <span>
              <Users size={14} /> Slots
            </span>
            <b>
              {tournament.joined_count}<em>/{tournament.total_slots}</em>
            </b>
          </div>
          <Progress value={tournament.joined_count} total={tournament.total_slots} />
        </div>

        <div className="t-foot">
          <div>
            <small>Entry</small>
            <strong className={tournament.entry_fee === 0 ? 'free' : ''}>
              {tournament.entry_fee === 0 ? 'FREE' : formatINR(tournament.entry_fee)}
            </strong>
          </div>
          <div>
            <small>Winner prize</small>
            <strong className="prize">
              {tournament.entry_fee === 0 ? '—' : formatINR(winnerPrize)}
            </strong>
          </div>
          <span className={cn('t-cta', !isOpen && 'muted')}>
            {joined ? 'Joined' : isOpen ? 'Join' : 'View'} <ArrowUpRight size={15} />
          </span>
        </div>
      </div>
    </Link>
  )
}

export function TournamentRow({ tournament, right }: { tournament: Tournament; right?: React.ReactNode }) {
  return (
    <Link to={`/app/tournaments/${tournament.id}`} className="t-row">
      <span className={cn('t-row-art', `tone-${gameTone(tournament.game)}`)}>
        <Gamepad2 size={17} />
      </span>
      <span className="t-row-main">
        <b>{tournament.title}</b>
        <small>
          {tournament.game?.name} · {tournament.mode} · {tournament.team_type}
        </small>
        <span className="t-row-meta">
          <StatusBadge status={tournament.status} />
          <em>
            {tournament.joined_count}/{tournament.total_slots}
          </em>
          <em>{formatDateTime(tournament.start_time)}</em>
        </span>
      </span>
      {right ?? <ArrowUpRight size={17} className="t-row-arrow" />}
    </Link>
  )
}
