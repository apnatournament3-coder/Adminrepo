// Apka Tournament — secure auth bridge.
// Handles username/phone/email login, verified password recovery,
// hidden admin unlock (3 tries/day) and admin password rotation.
//
// Secrets required in Supabase:
//   ADMIN_PASSWORD_HASH + ADMIN_PASSWORD_SALT  (preferred)
//   or ADMIN_SETUP_TOKEN (first-time setup only)
//
// Deploy: supabase functions deploy auth-api --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const authClient = createClient(SUPABASE_URL, ANON_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim()
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: 210_000, hash: 'SHA-256' },
    key,
    256,
  )
  return bytesToHex(new Uint8Array(bits))
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function getAdminHash(): Promise<{ hash: string; salt: string } | null> {
  const { data } = await admin
    .from('app_secrets')
    .select('admin_password_hash, admin_password_salt')
    .eq('id', 1)
    .maybeSingle()
  if (data?.admin_password_hash && data?.admin_password_salt) {
    return { hash: data.admin_password_hash, salt: data.admin_password_salt }
  }
  const envHash = Deno.env.get('ADMIN_PASSWORD_HASH')
  const envSalt = Deno.env.get('ADMIN_PASSWORD_SALT')
  if (envHash && envSalt) return { hash: envHash, salt: envSalt }
  return null
}

async function saveAdminHash(hash: string, salt: string) {
  await admin.from('app_secrets').upsert({
    id: 1,
    admin_password_hash: hash,
    admin_password_salt: salt,
    updated_at: new Date().toISOString(),
  })
}

function randomSalt(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return bytesToHex(bytes)
}

async function getAuthUser(req: Request) {
  const header = req.headers.get('Authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token) return null
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return null
  return data.user
}

async function bumpThrottle(key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = Date.now()
  const { data } = await admin.from('auth_throttle').select('*').eq('key', key).maybeSingle()
  if (data) {
    const started = new Date(data.window_start).getTime()
    if (now - started < windowMs && data.attempts >= limit) return false
    if (now - started < windowMs) {
      await admin.from('auth_throttle').update({ attempts: data.attempts + 1 }).eq('key', key)
    } else {
      await admin
        .from('auth_throttle')
        .update({ window_start: new Date(now).toISOString(), attempts: 1 })
        .eq('key', key)
    }
  } else {
    await admin.from('auth_throttle').insert({ key, window_start: new Date(now).toISOString(), attempts: 1 })
  }
  return true
}

async function findProfile(identifier: string) {
  const id = identifier.trim()
  const columns = 'id, username, email, phone, is_admin, is_banned, banned_until, ban_reason'

  const { data: byUsername } = await admin.from('profiles').select(columns).eq('username', id).maybeSingle()
  if (byUsername) return byUsername

  if (id.includes('@')) {
    const { data: byEmail } = await admin
      .from('profiles')
      .select(columns)
      .eq('email', id.toLowerCase())
      .maybeSingle()
    if (byEmail) return byEmail
  }

  const { data: byPhone } = await admin.from('profiles').select(columns).eq('phone', id).maybeSingle()
  return byPhone ?? null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let body: Record<string, any>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request body.' }, 400)
  }

  const action = String(body.action || '')
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'

  try {
    // ---------------------------------------------------------------- login
    if (action === 'login') {
      const identifier = String(body.identifier || '').trim()
      const password = String(body.password || '')
      if (identifier.length < 3 || password.length < 1) {
        return json({ error: 'Enter your username/email/phone and password.' }, 400)
      }
      const allowed = await bumpThrottle(`login:${ip}:${identifier.toLowerCase()}`, 10, 15 * 60_000)
      if (!allowed) return json({ error: 'Too many attempts. Please wait 15 minutes.' }, 429)

      const profile = await findProfile(identifier)
      if (!profile) return json({ error: 'Wrong username/email/phone or password.' }, 401)

      const { data: signIn, error: signErr } = await authClient.auth.signInWithPassword({
        email: profile.email,
        password,
      })
      if (signErr || !signIn.session) {
        const msg = (signErr?.message || '').toLowerCase()
        if (msg.includes('email not confirmed')) {
          return json({ error: 'Email confirm nahi hua hai. Apna email inbox check karo ya support se contact karo.' }, 401)
        }
        return json({ error: 'Wrong username/email/phone or password.' }, 401)
      }
      await admin.from('auth_throttle').delete().eq('key', `login:${ip}:${identifier.toLowerCase()}`)
      return json({
        access_token: signIn.session.access_token,
        refresh_token: signIn.session.refresh_token,
        user_id: profile.id,
        banned: profile.is_banned,
      })
    }

    // --------------------------------------------------------------- forgot
    if (action === 'forgot') {
      const username = String(body.username || '').trim()
      const phone = String(body.phone || '').trim()
      const email = String(body.email || '').trim().toLowerCase()
      const newPassword = String(body.new_password || '')
      if (!username || !phone || !email) {
        return json({ error: 'Username, phone and registered email are all required.' }, 400)
      }
      if (newPassword.length < 8) return json({ error: 'New password must be at least 8 characters.' }, 400)

      const allowed = await bumpThrottle(`forgot:${ip}:${username.toLowerCase()}`, 5, 24 * 60 * 60_000)
      if (!allowed) return json({ error: 'Too many recovery attempts. Try again tomorrow.' }, 429)

      const { data: profile } = await admin
        .from('profiles')
        .select('id, username, email, phone, is_banned')
        .eq('username', username)
        .maybeSingle()

      if (
        !profile ||
        profile.phone !== phone ||
        String(profile.email).toLowerCase() !== email
      ) {
        return json({ error: 'Details do not match. Use the exact username, phone and email on the account.' }, 400)
      }

      const { error: updateErr } = await admin.auth.admin.updateUserById(profile.id, { password: newPassword })
      if (updateErr) return json({ error: 'Could not update password. Contact support.' }, 500)

      // Force every device/session of this user to log in again with the new password.
      await admin.rpc('service_revoke_user_sessions', { p_user: profile.id })

      await admin.from('notifications').insert({
        user_id: profile.id,
        title: 'Password recovered',
        body: 'Your password was reset using username + phone + email verification. If this was not you, contact support immediately.',
        kind: 'warning',
        link: '/app/support',
      })
      await admin.from('audit_logs').insert({
        actor_id: null,
        action: 'password_recovered',
        target_type: 'profile',
        target_id: profile.id,
        details: { ip },
      })
      return json({ ok: true })
    }

    // ---------------------------------------------------------- admin unlock
    if (action === 'admin-unlock') {
      const user = await getAuthUser(req)
      if (!user) return json({ error: 'Please log in again.' }, 401)
      const ipAllowed = await bumpThrottle(`admin-unlock-ip:${ip}`, 10, 24 * 60 * 60_000)
      if (!ipAllowed) return json({ error: 'Too many admin unlock attempts from this network. Try again tomorrow.' }, 429)
      const password = String(body.password || '')
      if (!password) return json({ error: 'Enter the admin password.' }, 400)

      const today = new Date().toISOString().slice(0, 10)
      const { data: attemptRow } = await admin
        .from('admin_attempts')
        .select('attempts')
        .eq('user_id', user.id)
        .eq('day', today)
        .maybeSingle()
      const used = attemptRow?.attempts ?? 0
      if (used >= 3) return json({ error: 'Daily admin attempts exhausted. Try again tomorrow.' }, 429)

      const stored = await getAdminHash()
      if (!stored) {
        return json({ error: 'Admin password is not configured. Run the one-time setup.' }, 503)
      }

      const computed = await hashPassword(password, stored.salt)
      const ok = safeEqual(computed, stored.hash)

      await admin.from('admin_attempts').upsert({
        user_id: user.id,
        day: today,
        attempts: used + 1,
      })

      if (!ok) {
        return json({ error: `Wrong admin password. ${2 - used} attempt(s) left today.` }, 401)
      }

      await admin
        .from('profiles')
        .update({ is_admin: true, admin_access: true })
        .eq('id', user.id)
      const { data: settings } = await admin.from('app_settings').select('owner_id').eq('id', 1).maybeSingle()
      if (!settings?.owner_id) {
        await admin.from('app_settings').update({ owner_id: user.id }).eq('id', 1)
      }
      await admin.from('audit_logs').insert({
        actor_id: user.id,
        action: 'admin_unlocked',
        target_type: 'profile',
        target_id: user.id,
        details: { ip },
      })
      return json({ ok: true, remaining: Math.max(0, 2 - used) })
    }

    // --------------------------------------------------- admin change password
    if (action === 'admin-change-password') {
      const user = await getAuthUser(req)
      if (!user) return json({ error: 'Please log in again.' }, 401)
      const { data: profile } = await admin
        .from('profiles')
        .select('is_admin, admin_access')
        .eq('id', user.id)
        .maybeSingle()
      if (!profile?.is_admin || !profile?.admin_access) return json({ error: 'Admin access required.' }, 403)

      const current = String(body.current_password || '')
      const next = String(body.new_password || '')
      if (next.length < 10) return json({ error: 'New admin password must be at least 10 characters.' }, 400)
      const stored = await getAdminHash()
      if (!stored) return json({ error: 'Admin password is not configured.' }, 503)
      const computed = await hashPassword(current, stored.salt)
      if (!safeEqual(computed, stored.hash)) return json({ error: 'Current admin password is wrong.' }, 401)

      const salt = randomSalt()
      const hash = await hashPassword(next, salt)
      await saveAdminHash(hash, salt)
      await admin.from('audit_logs').insert({
        actor_id: user.id,
        action: 'admin_password_changed',
        target_type: 'settings',
        target_id: '1',
        details: { ip },
      })
      return json({ ok: true })
    }

    // --------------------------------------------------- admin set user password
    if (action === 'admin-set-user-password') {
      const user = await getAuthUser(req)
      if (!user) return json({ error: 'Please log in again.' }, 401)
      const { data: profile } = await admin
        .from('profiles')
        .select('is_admin, admin_access')
        .eq('id', user.id)
        .maybeSingle()
      if (!profile?.is_admin || !profile?.admin_access) return json({ error: 'Admin access required.' }, 403)

      const targetUserId = String(body.user_id || '').trim()
      const newPassword = String(body.new_password || '')
      if (!targetUserId) return json({ error: 'Missing user_id.' }, 400)
      if (newPassword.length < 6 || newPassword.length > 72) return json({ error: 'Password must be 6-72 characters.' }, 400)

      const { error: upErr } = await admin.auth.admin.updateUserById(targetUserId, { password: newPassword })
      if (upErr) return json({ error: upErr.message || 'Failed to update password.' }, 400)

      // Password reset logs out every device currently logged into that account.
      const { data: revoked } = await admin.rpc('service_revoke_user_sessions', { p_user: targetUserId })

      await admin.from('audit_logs').insert({
        actor_id: user.id,
        action: 'admin_user_password_reset',
        target_type: 'profile',
        target_id: targetUserId,
        details: { ip, sessions_revoked: revoked ?? 0 },
      })
      return json({ ok: true, sessions_revoked: revoked ?? 0 })
    }

    // ------------------------------------------------------ first-time setup
    if (action === 'admin-setup') {
      const user = await getAuthUser(req)
      if (!user) return json({ error: 'Please log in again.' }, 401)
      const setupToken = Deno.env.get('ADMIN_SETUP_TOKEN')
      if (!setupToken || String(body.setup_token || '') !== setupToken) {
        return json({ error: 'Invalid setup token.' }, 403)
      }
      if (await getAdminHash()) return json({ error: 'Admin password already configured.' }, 409)
      const password = String(body.password || '')
      if (password.length < 10) return json({ error: 'Admin password must be at least 10 characters.' }, 400)

      const salt = randomSalt()
      const hash = await hashPassword(password, salt)
      await saveAdminHash(hash, salt)
      await admin.from('profiles').update({ is_admin: true, admin_access: true }).eq('id', user.id)
      await admin.from('app_settings').update({ owner_id: user.id }).eq('id', 1)
      await admin.from('audit_logs').insert({
        actor_id: user.id,
        action: 'admin_bootstrapped',
        target_type: 'settings',
        target_id: '1',
        details: { ip },
      })
      return json({ ok: true })
    }

    return json({ error: 'Unknown action.' }, 400)
  } catch (err) {
    console.error('auth-api error', err)
    return json({ error: 'Secure service error. Please try again.' }, 500)
  }
})
