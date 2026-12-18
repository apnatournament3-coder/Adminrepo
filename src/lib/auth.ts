import { functionsUrl, isConfigured, supabase, supabaseAnonKey } from './supabase'
import type { AuthResult } from './types'

type Json = Record<string, unknown>

export class ApiError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

async function authApi<T = Json>(action: string, payload: Json = {}, token?: string): Promise<T> {
  if (!isConfigured) throw new ApiError('App is not connected to Supabase yet.', 500)
  let res: Response
  try {
    res = await fetch(`${functionsUrl}/auth-api`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token || supabaseAnonKey}`,
      },
      body: JSON.stringify({ action, ...payload }),
    })
  } catch {
    throw new ApiError('Cannot reach the secure login service. Check your internet connection.', 503)
  }
  let data: any = {}
  try {
    data = await res.json()
  } catch {
    data = {}
  }
  if (!res.ok) {
    throw new ApiError(data?.error || 'Request failed. Please try again.', res.status)
  }
  return data as T
}

export interface SignUpInput {
  username: string
  fullName: string
  email: string
  phone: string
  password: string
}

export async function signUp(input: SignUpInput) {
  const { data: available, error } = await supabase.rpc('check_signup_available', {
    p_username: input.username.trim(),
    p_email: input.email.trim().toLowerCase(),
    p_phone: input.phone.trim(),
  })
  if (error) throw new Error(error.message)
  if (available === false) throw new Error('That username, email or phone is already registered.')

  const { data, error: signErr } = await supabase.auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: {
        username: input.username.trim(),
        full_name: input.fullName.trim(),
        phone: input.phone.trim(),
      },
      emailRedirectTo: `${window.location.origin}/login`,
    },
  })
  if (signErr) {
    const msg = signErr.message.toLowerCase()
    if (msg.includes('already registered') || msg.includes('already exists')) {
      throw new Error('This email is already registered. Please log in instead.')
    }
    throw new Error(signErr.message)
  }
  return { needsEmailConfirm: !data.session }
}

export async function signIn(identifier: string, password: string) {
  const id = identifier.trim()
  const isEmail = id.includes('@')
  try {
    const data = await authApi<AuthResult>('login', { identifier: id, password })
    const { error } = await supabase.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    })
    if (error) throw new Error(error.message)
    return
  } catch (err) {
    // If the edge function is not deployed yet, email logins still work directly.
    if (isEmail && err instanceof ApiError && (err.status === 404 || err.status === 503 || err.status === 500)) {
      const { error } = await supabase.auth.signInWithPassword({
        email: id.toLowerCase(),
        password,
      })
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message)
      return
    }
    throw err
  }
}

export async function forgotPassword(input: {
  username: string
  phone: string
  email: string
  newPassword: string
}) {
  await authApi('forgot', {
    username: input.username.trim(),
    phone: input.phone.trim(),
    email: input.email.trim().toLowerCase(),
    new_password: input.newPassword,
  })
}

export async function changePassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) throw new Error(error.message)
  // Password changed: keep this device logged in, log out every other device.
  try {
    await supabase.auth.signOut({ scope: 'others' })
  } catch {
    /* other sessions may already have been revoked by the server */
  }
}

export async function adminUnlock(password: string) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError('Please log in again.', 401)
  return authApi<{ ok: true; remaining: number }>('admin-unlock', { password }, token)
}

export async function adminChangePassword(currentPassword: string, newPassword: string) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError('Please log in again.', 401)
  return authApi<{ ok: true }>(
    'admin-change-password',
    { current_password: currentPassword, new_password: newPassword },
    token,
  )
}

export async function adminSetupPassword(newPassword: string, setupToken: string) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError('Please log in again.', 401)
  return authApi<{ ok: true }>('admin-setup', { password: newPassword, setup_token: setupToken }, token)
}

export async function adminSetUserPassword(userId: string, newPassword: string) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError('Please log in again.', 401)
  await authApi('admin-set-user-password', { user_id: userId, new_password: newPassword }, token)
}

export async function signOut() {
  // Log out from all devices.
  try {
    await supabase.rpc('revoke_other_sessions', { p_keep: null })
  } catch {
    /* ignore */
  }
  try {
    await supabase.auth.signOut({ scope: 'global' })
  } catch {
    try {
      await supabase.auth.signOut()
    } catch {
      /* ignore */
    }
  }
}

export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
    return file
  }
  if (file.size < 350_000) return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    )
    if (!blob) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' })
  } catch {
    return file
  }
}
