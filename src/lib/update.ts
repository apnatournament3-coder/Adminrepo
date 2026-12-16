import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import type { AppSettings } from './types'
import { APP_VERSION, isVersionLower } from './utils'

export const DEFAULT_UPDATE_URL = 'https://github.com/apnatournament3-coder/Adminrepo/releases/latest'

export interface UpdateStatus {
  current: string
  latest: string
  min: string
  mustUpdate: boolean
  hasUpdate: boolean
  url: string
}

export async function getCurrentAppVersion(): Promise<string> {
  if (!Capacitor.isNativePlatform()) return APP_VERSION
  try {
    const info = await CapApp.getInfo()
    return (info.version || '').trim() || APP_VERSION
  } catch {
    return APP_VERSION
  }
}

export function getUpdateStatus(settings: AppSettings | null, current: string): UpdateStatus {
  const cur = (current || APP_VERSION).trim()
  const min = (settings?.min_app_version || '').trim()
  const latest = (settings?.app_version || min || APP_VERSION).trim()
  const mustUpdate = Boolean(min) && isVersionLower(cur, min)
  const hasUpdate = mustUpdate || (Boolean(latest) && isVersionLower(cur, latest))
  const url = (settings?.update_url || '').trim() || DEFAULT_UPDATE_URL
  return { current: cur, latest, min, mustUpdate, hasUpdate, url }
}

export async function checkForUpdate(settings: AppSettings | null): Promise<UpdateStatus> {
  return getUpdateStatus(settings, await getCurrentAppVersion())
}

export function openUpdateUrl(url: string) {
  if (!url) return
  if (Capacitor.isNativePlatform()) {
    // Navigating the WebView to an external URL makes Capacitor hand it to the
    // system browser/downloader. window.open does not open external APK links
    // reliably inside the Android WebView.
    window.location.assign(url)
    return
  }
  const opened = window.open(url, '_blank')
  if (opened) {
    try {
      opened.opener = null
    } catch {
      /* cross-origin */
    }
    return
  }
  window.location.assign(url)
}

type UpdateListener = (status: UpdateStatus) => void
let updateListener: UpdateListener | null = null

export function openUpdateModal(status: UpdateStatus) {
  updateListener?.(status)
}

export function registerUpdateModal(listener: UpdateListener) {
  updateListener = listener
  return () => {
    if (updateListener === listener) updateListener = null
  }
}
