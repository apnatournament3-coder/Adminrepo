import { Capacitor } from '@capacitor/core'

let ready = false

export async function ensureNotificationPermission() {
  try {
    if (Capacitor.isNativePlatform()) {
      // Native local-notification plugin not bundled in this build.
      ready = true
      return
    }
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission()
    }
    ready = true
  } catch {
    /* ignore */
  }
}

export async function showLocalNotification(title: string, body: string) {
  try {
    if (!ready) await ensureNotificationPermission()
    if (!Capacitor.isNativePlatform() && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/logo.png', badge: '/logo.png' })
    }
  } catch {
    /* ignore */
  }
}
