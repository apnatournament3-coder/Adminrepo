import { useState } from 'react'
import {
  Check,
  Gamepad2,
  ImagePlus,
  Layers,
  Plus,
  Power,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminUpsertGame, getGames, uploadPublic } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import {
  Alert,
  Badge,
  Button,
  Empty,
  Field,
  Input,
  Modal,
  PageHead,
  Spinner,
  Switch,
} from '../../components/ui'
import { compressImage } from '../../lib/auth'
import { cn, errorMessage, gameTone } from '../../lib/utils'
import type { Game } from '../../lib/types'

interface Draft {
  id?: string
  name: string
  slug: string
  banner_url: string | null
  modes: string
  team_types: string
  is_active: boolean
  sort_order: string
}

const emptyDraft: Draft = {
  name: '',
  slug: '',
  banner_url: null,
  modes: 'Battle Royale, Clash Squad',
  team_types: 'Solo, Duo, Squad',
  is_active: true,
  sort_order: '0',
}

export function AdminGames() {
  const { profile } = useAuth()
  const { toast, success } = useToast()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)

  const { data, loading, error, reload } = useAsync(() => getGames(true), [])

  const openNew = () => setDraft({ ...emptyDraft, sort_order: String((data?.length ?? 0) + 1) })
  const openEdit = (g: Game) =>
    setDraft({
      id: g.id,
      name: g.name,
      slug: g.slug,
      banner_url: g.banner_url,
      modes: g.modes.join(', '),
      team_types: g.team_types.join(', '),
      is_active: g.is_active,
      sort_order: String(g.sort_order),
    })

  const uploadBanner = async (file: File | null) => {
    if (!file || !profile || !draft) return
    setUploading(true)
    try {
      const img = await compressImage(file, 1200, 0.82)
      const url = await uploadPublic('banners', img, profile.id)
      setDraft({ ...draft, banner_url: url })
      success('Game banner uploaded.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setUploading(false)
    }
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft) return
    if (draft.name.trim().length < 2) return toast('Game name is required.', 'error')
    const modes = draft.modes.split(',').map((m) => m.trim()).filter(Boolean)
    const teams = draft.team_types.split(',').map((m) => m.trim()).filter(Boolean)
    if (!modes.length) return toast('Add at least one mode.', 'error')
    if (!teams.length) return toast('Add at least one team type.', 'error')
    setBusy(true)
    try {
      await adminUpsertGame({
        ...(draft.id ? { id: draft.id } : {}),
        name: draft.name.trim(),
        slug: draft.slug.trim(),
        banner_url: draft.banner_url,
        modes,
        team_types: teams,
        is_active: draft.is_active,
        sort_order: Number(draft.sort_order) || 0,
      })
      success(draft.id ? 'Game updated.' : 'Game added and visible to organisers.')
      setDraft(null)
      await reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (g: Game) => {
    try {
      await adminUpsertGame({
        id: g.id,
        name: g.name,
        slug: g.slug,
        banner_url: g.banner_url,
        modes: g.modes,
        team_types: g.team_types,
        is_active: !g.is_active,
        sort_order: g.sort_order,
      })
      success(`${g.name} ${g.is_active ? 'hidden from' : 'visible to'} organisers.`)
      await reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <div className="stack">
      <PageHead
        title="Games & modes"
        sub="Add the games, modes and team types organisers can use. Inactive games disappear from creation."
        right={<Button size="sm" icon={Plus} onClick={openNew}>Add game</Button>}
      />

      {error && <Alert tone="danger" title="Could not load games">{error}</Alert>}
      <Alert tone="info" title="Modes are enforced">
        Organisers can only pick modes and team types listed on the game. Keep names consistent with how players know them.
      </Alert>

      {loading ? (
        <Spinner label="Loading game catalogue" />
      ) : !data || data.length === 0 ? (
        <Empty icon={Gamepad2} title="No games yet" text="Add Free Fire, BGMI, Ludo, Carrom or any other title." action={<Button onClick={openNew} icon={Plus}>Add first game</Button>} />
      ) : (
        <div className="game-admin-grid">
          {data.map((g) => (
            <div className={cn('game-admin-card', !g.is_active && 'inactive')} key={g.id}>
              <div className={cn('game-admin-art', `tone-${gameTone(g)}`)}>
                {g.banner_url ? <img src={g.banner_url} alt="" /> : <span>{g.name.slice(0, 2).toUpperCase()}</span>}
                <Badge tone={g.is_active ? 'success' : 'muted'}>{g.is_active ? 'Active' : 'Hidden'}</Badge>
              </div>
              <div className="game-admin-body">
                <div className="game-admin-title">
                  <div>
                    <h3>{g.name}</h3>
                    <small>/{g.slug} · order {g.sort_order}</small>
                  </div>
                  <button className="icon-btn" onClick={() => toggleActive(g)} aria-label="Toggle active">
                    <Power size={16} />
                  </button>
                </div>
                <div className="game-tags">
                  {g.modes.map((m) => <span key={m}><Layers size={11} /> {m}</span>)}
                </div>
                <div className="game-tags teams">
                  {g.team_types.map((t) => <span key={t}><ShieldCheck size={11} /> {t}</span>)}
                </div>
                <Button size="sm" variant="outline" block onClick={() => openEdit(g)}>Edit game</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(draft)}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Edit game' : 'Add game'}
        sub="Saved games are available to every organiser immediately."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
            <Button icon={Save} loading={busy} onClick={save}>Save game</Button>
          </>
        }
      >
        {draft && (
          <form onSubmit={save} className="form">
            <div className="banner-upload game-banner-edit">
              <div className={cn('banner-preview small', `tone-${gameTone({ name: draft.name, slug: draft.slug })}`)}>
                {draft.banner_url ? <img src={draft.banner_url} alt="" /> : <b>{draft.name || 'New game'}</b>}
              </div>
              <label className="file-drop compact">
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => uploadBanner(e.target.files?.[0] ?? null)} />
                <ImagePlus size={17} />
                <span>{uploading ? 'Uploading…' : 'Upload banner'}</span>
              </label>
            </div>
            <div className="form-two">
              <Field label="Game name"><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Free Fire" /></Field>
              <Field label="Slug" hint="Lowercase, URL friendly"><Input value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: e.target.value.replace(/[^a-z0-9-]/g, '') })} placeholder="free-fire" /></Field>
            </div>
            <Field label="Modes" hint="Comma separated">
              <Input value={draft.modes} onChange={(e) => setDraft({ ...draft, modes: e.target.value })} placeholder="Battle Royale, Clash Squad" />
            </Field>
            <Field label="Team types" hint="Comma separated">
              <Input value={draft.team_types} onChange={(e) => setDraft({ ...draft, team_types: e.target.value })} placeholder="Solo, Duo, Squad" />
            </Field>
            <div className="form-two">
              <Field label="Sort order"><Input type="number" value={draft.sort_order} onChange={(e) => setDraft({ ...draft, sort_order: e.target.value })} /></Field>
              <div className="field">
                <span className="field-label">Visibility</span>
                <div className="inline-switch">
                  <Switch checked={draft.is_active} onChange={(v) => setDraft({ ...draft, is_active: v })} label="Game active" />
                  <span>{draft.is_active ? <><Check size={14} /> Active</> : <><Power size={14} /> Hidden</>}</span>
                </div>
              </div>
            </div>
            <div className="publish-note"><Sparkles size={13} /> Banner, modes and team types are shown on the tournament card and creation form.</div>
          </form>
        )}
      </Modal>
    </div>
  )
}
