import re

p = '/data/user/0/ai.antigem/files/home/projects/apka-tournament/src/components/AppShell.tsx'
with open(p) as f:
    s = f.read()

old = '''        <main className="content">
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
          {settings?.maintenance_mode && !(profile?.is_admin && profile?.admin_access) && (
            <div className="banner-alert warn">
              <Wrench size={18} />
              <div>
                <b>Maintenance mode</b>
                <span>{settings.maintenance_message || 'New joins and deposits are paused. Affected entries are refunded.'}</span>
              </div>
            </div>
          )}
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
        </main>'''

new = '''        <main className="content">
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
        </main>'''

if old not in s:
    print('NOT FOUND')
else:
    s = s.replace(old, new)
    with open(p, 'w') as f:
        f.write(s)
    print('OK')
