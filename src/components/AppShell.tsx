import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Gamepad2,
  Gauge,
  History,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
  Wrench,
  X,
  ReceiptText,
  BanknoteArrowDown,
  Flag,
  ScrollText,
  Database,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Avatar, Badge, Logo } from './ui'
import { cn, formatINR, isBanned, banLabel } from '../lib/utils'

function navGroups(profile: ReturnType<typeof useAuth>['profile']) {
  const groups: Array<{ title: string; items: Array<{ to: string; label: string; icon: typeof Trophy; end?: boolean }> }> = [
    {
      title: 'Player',
      items: [
        { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/app/tournaments', label: 'Tournaments', icon: Trophy },
        { to: '/app/wallet', label: 'Wallet', icon: Wallet },
        { to: '/app/history', label: 'History', icon: History },
        { to: '/app/notifications', label: 'Notifications', icon: Bell },
        { to: '/app/support', label: 'Support', icon: LifeBuoy },
        { to: '/app/settings', label: 'Settings', icon: Settings },
      ],
    },
  ]

  if (profile?.can_organise && profile?.organise_on) {
    groups.push({
      title: 'Organiser',
      items: [
        { to: '/organiser', label: 'Organiser desk', icon: Gauge, end: true },
        { to: '/organiser/create', label: 'Create tournament', icon: PlusCircle },
      ],
    })
  }
  if (profile?.can_check && profile?.check_on) {
    groups.push({
      title: 'Checker',
      items: [{ to: '/checker', label: 'Scam checker desk', icon: ShieldCheck, end: true }],
    })
  }
  if (profile?.is_admin && profile?.admin_access) {
    groups.push({
      title: 'Admin',
      items: [
        { to: '/admin', label: 'Overview', icon: Gauge, end: true },
        { to: '/admin/users', label: 'Users & roles', icon: Users },
        { to: '/admin/payments', label: 'Deposits', icon: ReceiptText },
        { to: '/admin/withdrawals', label: 'Withdrawals', icon: BanknoteArrowDown },
        { to: '/admin/tournaments', label: 'Tournaments', icon: Trophy },
        { to: '/admin/complaints', label: 'Complaints', icon: Flag },
        { to: '/admin/wanted', label: 'Wanted list', icon: ShieldAlert },
        { to: '/admin/games', label: 'Games', icon: Gamepad2 },
        { to: '/admin/audit', label: 'Money audit', icon: ScrollText },
        { to: '/admin/settings', label: 'Platform settings', icon: Wrench },
        { to: '/admin/cleanup', label: 'Data cleanup', icon: Database },
      ],
    })
  }
  return groups
}

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const { profile, wallet, logout, settings } = useAuth()
  const groups = navGroups(profile)
  const navigate = useNavigate()

  return (
    <div className="side-inner">
      <Link to="/app" className="side-brand" onClick={onNavigate}>
        <Logo size={36} wordmark />
      </Link>

      <div className="side-scroll">
        {groups.map((group) => (
          <div className="side-group" key={group.title}>
            <span className="side-title">{group.title}</span>
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cn('side-link', isActive && 'active')}
                onClick={onNavigate}
              >
                <item.icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </div>

      <div className="side-foot">
        {settings?.maintenance_mode && (
          <div className="side-maintenance">
            <Wrench size={14} /> Maintenance mode
          </div>
        )}
        <Link to="/app/wallet" className="side-balance" onClick={onNavigate}>
          <span>Wallet balance</span>
          <b>{formatINR(wallet.balance)}</b>
          <ChevronRight size={16} />
        </Link>
        <div className="side-user">
          <Link to="/app/settings" onClick={onNavigate} className="side-user-main">
            <Avatar name={profile?.username} url={profile?.avatar_url} size={36} />
            <span>
              <b>{profile?.username}</b>
              <small>
                {profile?.is_admin && profile?.admin_access
                  ? 'Admin'
                  : profile?.can_check
                    ? 'Checker'
                    : profile?.can_organise
                      ? 'Organiser'
                      : 'Player'}
              </small>
            </span>
          </Link>
          <button
            className="icon-btn"
            aria-label="Log out"
            onClick={async () => {
              await logout()
              navigate('/login')
            }}
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>
    </div>
  )
}

export function AppShell() {
  const { profile, wallet, unread, settings } = useAuth()
  const [drawer, setDrawer] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setDrawer(false)
  }, [location.pathname])

  useEffect(() => {
    document.body.style.overflow = drawer ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [drawer])

  const banned = profile ? isBanned(profile.banned_until, profile.is_banned) : false

  return (
    <div className="shell">
      <aside className="sidebar">
        <SideNav />
      </aside>

      {drawer && (
        <div className="drawer-backdrop" onMouseDown={() => setDrawer(false)}>
          <div className="drawer" onMouseDown={(e) => e.stopPropagation()}>
            <button className="drawer-close icon-btn" onClick={() => setDrawer(false)} aria-label="Close menu">
              <X size={20} />
            </button>
            <SideNav onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn mobile-only" onClick={() => setDrawer(true)} aria-label="Open menu">
            <Menu size={21} />
          </button>
          <Link to="/app" className="topbar-logo mobile-only">
            <Logo size={28} wordmark />
          </Link>

          <div className="topbar-actions">
            <Link to="/app/wallet" className="balance-chip">
              <Wallet size={15} />
              <span>{formatINR(wallet.balance)}</span>
            </Link>
            <Link to="/app/notifications" className="icon-btn bell" aria-label="Notifications">
              <Bell size={19} />
              {unread > 0 && <i className="bell-dot">{unread > 9 ? '9+' : unread}</i>}
            </Link>
            <Link to="/app/settings" className="topbar-avatar">
              <Avatar name={profile?.username} url={profile?.avatar_url} size={33} />
            </Link>
          </div>
        </header>

        <main className="content">
          {banned && (
            <div className="banner-alert danger">
              <ShieldAlert size={18} />
              <div>
                <b>Account restricted</b>
                <span>
                  {profile?.ban_reason || 'Contact support for details.'} · {banLabel(profile?.banned_until ?? null)}
                </span>
              </div>
              <Link to="/app/support">Appeal</Link>
            </div>
          )}
          {settings?.maintenance_mode && !(profile?.is_admin && profile?.admin_access) ? (
            <div className="maintenance-screen">
              <Wrench size={48} />
              <h2>Under Maintenance</h2>
              <p>{settings.maintenance_message || 'We are performing scheduled maintenance. Please check back later.'}</p>
              <Link to="/app/support" className="btn btn-ghost btn-sm">Contact Support</Link>
            </div>
          ) : (
            <>
              {profile && profile.strikes > 0 && profile.can_organise && (
                <div className="banner-alert warn">
                  <ShieldAlert size={18} />
                  <div>
                    <b>{profile.strikes} organiser strike{profile.strikes > 1 ? 's' : ''}</b>
                    <span>3 strikes suspend organiser tools automatically. Points: {profile.points}.</span>
                  </div>
                </div>
              )}
              <Outlet />
              <div className="content-pad" />
            </>
          )}
        </main>

        <nav className="bottom-nav">
          <NavLink to="/app" end className={({ isActive }) => cn('bn-item', isActive && 'active')}>
            <LayoutDashboard size={21} />
            <span>Home</span>
          </NavLink>
          <NavLink to="/app/tournaments" className={({ isActive }) => cn('bn-item', isActive && 'active')}>
            <Trophy size={21} />
            <span>Play</span>
          </NavLink>
          <NavLink to="/app/wallet" className={({ isActive }) => cn('bn-item', isActive && 'active')}>
            <Wallet size={21} />
            <span>Wallet</span>
          </NavLink>
          <NavLink to="/app/notifications" className={({ isActive }) => cn('bn-item', isActive && 'active')}>
            <span className="bn-icon">
              <Bell size={21} />
              {unread > 0 && <i className="bn-dot" />}
            </span>
            <span>Alerts</span>
          </NavLink>
          <button className="bn-item" onClick={() => setDrawer(true)}>
            <Menu size={21} />
            <span>Menu</span>
          </button>
        </nav>
      </div>
    </div>
  )
}

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <div className="auth-ambient" />
      <div className="auth-shell-body">{children}</div>
      <footer className="auth-foot">
        <span>© {new Date().getFullYear()} Apka Tournament</span>
      </footer>
    </div>
  )
}
