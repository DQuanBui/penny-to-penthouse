// User settings, persisted in localStorage independently of save slots.

const KEY = 'p2p.settings.v1';

export const DEFAULT_SETTINGS = {
  graphics: 'medium', // low | medium | high
  autoQuality: true, // auto-downgrade when FPS stays low
  showFps: false,
  sensitivity: 1,
  invertY: false,
  cameraMode: 'hold', // hold (drag mouse) | lock (pointer lock)
  timeSpeed: 1, // multiplier on the in-game clock
  master: 0.8,
  music: 0.5,
  sfx: 0.8,
  uiScale: 1,
  autosave: true,
  reduceFlashes: false, // lightning dims to a soft glow
  // accessibility
  colorblind: 'off', // off | redgreen (blue/orange for good/bad) | bluey (tritan-safe)
  contrast: false, // high-contrast HUD and panels
  reduceMotion: 'auto', // auto (follows the OS) | on | off: no UI animations or transitions
  toastTime: 1, // how long notifications stay (×)
  runToggle: false, // Shift toggles running instead of holding it
  touch: 'auto', // on-screen controls: auto (touch screens) | on | off
  keys: {}, // rebound keys { actionId: code } (core/Input.js ACTIONS)
  padLook: 1, // gamepad right-stick look speed
  touchLook: 1, // look speed when dragging on a touch screen
  haptics: true, // vibrate on touch buttons
};

export class Settings {
  constructor(events) {
    this.events = events;
    this.values = { ...DEFAULT_SETTINGS };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) Object.assign(this.values, JSON.parse(raw));
    } catch {
      /* storage unavailable: keep defaults */
    }
  }
  get(k) {
    return this.values[k];
  }
  set(k, v) {
    if (this.values[k] === v) return;
    this.values[k] = v;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.values));
    } catch {
      /* ignore */
    }
    this.events?.emit('settings', { key: k, value: v });
  }
}
