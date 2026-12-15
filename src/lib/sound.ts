const BG_KEY = 'apka_bg_music'
const TAP_KEY = 'apka_tap_sound'

export function getBgMusicOn() {
  return localStorage.getItem(BG_KEY) !== '0'
}
export function getTapSoundOn() {
  return localStorage.getItem(TAP_KEY) !== '0'
}
export function setBgMusicOn(v: boolean) {
  localStorage.setItem(BG_KEY, v ? '1' : '0')
  applyBgMusic()
}
export function setTapSoundOn(v: boolean) {
  localStorage.setItem(TAP_KEY, v ? '1' : '0')
}

let bgAudio: HTMLAudioElement | null = null
let tapAudio: HTMLAudioElement | null = null
let unlocked = false

function ensureBg() {
  if (!bgAudio) {
    bgAudio = new Audio('/bg.mp3')
    bgAudio.loop = true
    bgAudio.volume = 0.28
    bgAudio.preload = 'auto'
  }
  return bgAudio
}

function ensureTap() {
  if (!tapAudio) {
    tapAudio = new Audio('/tap.mp3')
    tapAudio.volume = 0.55
    tapAudio.preload = 'auto'
  }
  return tapAudio
}

export async function applyBgMusic() {
  const audio = ensureBg()
  if (getBgMusicOn()) {
    try {
      await audio.play()
    } catch {
      // Autoplay blocked until user interaction.
    }
  } else {
    audio.pause()
  }
}

export function playTap() {
  if (!getTapSoundOn()) return
  try {
    const a = ensureTap()
    a.currentTime = 0
    void a.play().catch(() => {})
  } catch {
    /* ignore */
  }
}

function unlock() {
  if (unlocked) return
  unlocked = true
  void applyBgMusic()
  document.removeEventListener('pointerdown', unlock)
  document.removeEventListener('keydown', unlock)
}

export function initSoundSystem() {
  ensureBg()
  ensureTap()
  document.addEventListener('pointerdown', unlock)
  document.addEventListener('keydown', unlock)

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null
    if (!target) return
    const el = target.closest('button, a, [role="button"], .btn, .nav-item, .bn-item, .quick-tile, .chip, .tab, .switch, .list-row')
    if (el) playTap()
  })
}
