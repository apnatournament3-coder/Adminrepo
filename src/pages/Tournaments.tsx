import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Gamepad2, Hash, Search, SlidersHorizontal, Trophy, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getGames, getMyEntries, getTournamentByJoinCode, getTournaments } from '../lib/api'
import { useAsync } from '../hooks/useAsync'
import { Alert, Empty, Input, PageHead, Spinner, Tabs } from '../components/ui'
import { TournamentCard } from '../components/TournamentCard'
import { cn, gameTone, errorMessage } from '../lib/utils'
import { useToast } from '../context/ToastContext'

type Tab = 'all' | 'open' | 'joined' | 'live' | 'finished'

export function Tournaments() {
  const { profile, settings } = useAuth()
  const navigate = useNavigate()
  const { error: toastError } = useToast()
  const [params] = useSearchParams()
  const [gameSlug, setGameSlug] = useState(params.get('game') ?? 'all')
  const [tab, setTab] = useState<Tab>('open')
  const [search, setSearch] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [codeBusy, setCodeBusy] = useState(false)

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

  const { data, loading, error } = useAsync(async () => {
    const [tournaments, games, entries] = await Promise.all([
      getTournaments({ limit: 100 }),
      getGames(),
      getMyEntries(),
    ])
    return { tournaments, games, entries }
  }, [])

  const joinedIds = useMemo(
    () => new Set((data?.entries ?? []).map((e) => e.participant.tournament_id)),
    [data],
  )

  const tournaments = useMemo(() => {
    if (!data) return []
    const game = data.games.find((g) => g.slug === gameSlug)
    const now = Date.now()
    return data.tournaments
      .filter((t) => {
        if (game && t.game_id !== game.id) return false
        if (search && !`${t.title} ${t.game?.name} ${t.mode} ${t.team_type}`.toLowerCase().includes(search.toLowerCase())) return false
        switch (tab) {
          case 'open':
            return t.status === 'upcoming' && new Date(t.start_time).getTime() > now
          case 'joined':
            return joinedIds.has(t.id)
          case 'live':
            return t.status === 'live' || t.status === 'full' || t.status === 'awaiting_verification'
          case 'finished':
            return t.status === 'completed' || t.status === 'cancelled'
          default:
            return true
        }
      })
      .sort((a, b) => {
        const af = a.entry_fee === 0 ? 0 : 1
        const bf = b.entry_fee === 0 ? 0 : 1
        if (af !== bf) return af - bf
        return new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
      })
  }, [data, gameSlug, tab, search, joinedIds])

  const counts = useMemo(() => {
    const list = data?.tournaments ?? []
    const now = Date.now()
    return {
      all: list.length,
      open: list.filter((t) => t.status === 'upcoming' && new Date(t.start_time).getTime() > now).length,
      joined: joinedIds.size,
      live: list.filter((t) => ['live', 'full', 'awaiting_verification'].includes(t.status)).length,
      finished: list.filter((t) => ['completed', 'cancelled'].includes(t.status)).length,
    }
  }, [data, joinedIds])

  return (
    <div className="stack">
      <PageHead title="Tournaments" sub="Pick a game, check the split and lock your slot." />

      <div className="filter-bar">
        <div className="search-wrap">
          <Search size={17} />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tournament, game or mode"
            aria-label="Search tournaments"
          />
          {search && (
            <button className="search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={15} />
            </button>
          )}
        </div>
        <div className="join-code-wrap" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="search-wrap" style={{ flex: '1 1 200px', minWidth: 200 }}>
            <Hash size={17} />
            <Input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Private code"
              aria-label="Enter tournament code"
              maxLength={12}
            />
          </div>
          <button className="btn btn-outline btn-sm" onClick={joinByCode} disabled={codeBusy || !codeInput.trim()}>
            {codeBusy ? '...' : 'Join by code'}
          </button>
        </div>
        <div className="game-filter">
          <SlidersHorizontal size={15} />
          <div className="game-scroll">
            <button className={cn('chip', gameSlug === 'all' && 'active')} onClick={() => setGameSlug('all')}>
              All games
            </button>
            {data?.games.map((g) => (
              <button
                key={g.id}
                className={cn('chip', `chip-${gameTone(g)}`, gameSlug === g.slug && 'active')}
                onClick={() => setGameSlug(g.slug)}
              >
                <Gamepad2 size={14} /> {g.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'open', label: 'Open', count: counts.open },
          { id: 'joined', label: 'Joined', count: counts.joined },
          { id: 'live', label: 'In progress', count: counts.live },
          { id: 'finished', label: 'Finished', count: counts.finished },
          { id: 'all', label: 'All', count: counts.all },
        ]}
      />

      {error && <Alert tone="danger" title="Could not load tournaments">{error}</Alert>}
      {loading ? (
        <Spinner label="Finding tournaments…" />
      ) : tournaments.length ? (
        <div className="t-grid">
          {tournaments.map((t) => (
            <TournamentCard key={t.id} tournament={t} settings={settings} joined={joinedIds.has(t.id)} />
          ))}
        </div>
      ) : (
        <Empty
          icon={Trophy}
          title="Nothing here yet"
          text={
            tab === 'joined'
              ? 'You have not joined a tournament yet. Open the Open tab and grab a slot.'
              : 'No tournaments match these filters. Try another game or tab.'
          }
          action={
            <button className="btn btn-outline btn-sm" onClick={() => { setTab('all'); setGameSlug('all'); setSearch('') }}>
              Clear filters
            </button>
          }
        />
      )}

      <div className="content-hint">
        <Gamepad2 size={15} /> Free tournaments show <b>FREE</b> instead of a fee. Your game name and UID are required to join.
      </div>
    </div>
  )
}
