import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

let ready = false

export async function ensureNotificationPermission() {
  if (!Capacitor.isNativePlatform()) {
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission() } catch {}
    }
    return
  }
  try {
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') {
      await LocalNotifications.requestPermissions()
    }
    ready = true
  } catch {
    /* ignore */
  }
}

export async function showLocalNotification(title: string, body: string) {
  try {
    if (Capacitor.isNativePlatform()) {
      if (!ready) await ensureNotificationPermission()
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483647),
            title,
            body,
            smallIcon: 'ic_launcher',
            iconColor: '#d7ff63',
          },
        ],
      })
      return
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/logo.png' })
    }
  } catch {
    /* ignore */
  }
}
