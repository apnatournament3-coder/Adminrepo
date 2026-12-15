import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

let ready = false

async function ensureChannel() {
  if (!Capacitor.isNativePlatform()) return
  try {
    await LocalNotifications.createChannel({
      id: 'apka-alerts',
      name: 'Apka Tournament Alerts',
      description: 'Match, room and tournament alerts',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
      lights: true,
      lightColor: '#D7FF63',
    })
  } catch { /* ignore */ }
}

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
    await ensureChannel()
    ready = true
  } catch {
    /* ignore */
  }
}

export async function showLocalNotification(title: string, body: string) {
  try {
    if (Capacitor.isNativePlatform()) {
      if (!ready) await ensureNotificationPermission()
      await ensureChannel()
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483647),
            title,
            body,
            smallIcon: 'ic_stat_notify',
            largeIcon: 'ic_launcher',
            iconColor: '#D7FF63',
            channelId: 'apka-alerts',
          },
        ],
      })
      return
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/logo.png', badge: '/logo.png' })
    }
  } catch {
    /* ignore */
  }
}
