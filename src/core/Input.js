// Keyboard + mouse + gamepad state. Polled by controllers each frame; one-shot
// presses are consumed through pressed(). Typing in form fields never leaks into
// gameplay. Gameplay code asks for the DEFAULT key codes ('KeyE', 'Space'...);
// rebinding (Settings 'keys': { actionId: code }) translates the physical key
// into that default code, and a gamepad presses the same codes.

/** Rebindable actions and their default keys. */
export const ACTIONS = [
  { id: 'forward', label: 'Move forward', key: 'KeyW' },
  { id: 'back', label: 'Move back', key: 'KeyS' },
  { id: 'left', label: 'Move left', key: 'KeyA' },
  { id: 'right', label: 'Move right', key: 'KeyD' },
  { id: 'run', label: 'Run', key: 'ShiftLeft' },
  { id: 'jump', label: 'Jump', key: 'Space' },
  { id: 'interact', label: 'Interact', key: 'KeyE' },
  { id: 'vehicle', label: 'Enter / exit vehicle', key: 'KeyF' },
  { id: 'phone', label: 'Phone', key: 'Tab' },
  { id: 'map', label: 'Map', key: 'KeyM' },
  { id: 'wait', label: 'Wait / skip time', key: 'KeyT' },
  { id: 'bike', label: 'Bike', key: 'KeyG' },
  { id: 'emotes', label: 'Actions & emotes', key: 'KeyX' },
  { id: 'photo', label: 'Photo mode', key: 'KeyH' },
  { id: 'build', label: 'Build mode', key: 'KeyB' },
];

const NAMES = { Space: 'Space', Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', Backspace: 'Bksp', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', AltRight: 'R-Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps', Semicolon: ';', Quote: '"', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`' };
/** A short label for a key code ('KeyE' -> 'E', 'Digit1' -> '1', 'ShiftLeft' -> 'Shift'). */
export function keyName(code) {
  if (!code) return '—';
  if (NAMES[code]) return NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Num ' + code.slice(6);
  return code;
}

// Standard-mapping gamepad buttons -> the key code they press (held while down).
export const PAD_BUTTONS = [
  [0, 'Space', 'A / Cross', 'Jump'],
  [1, 'Escape', 'B / Circle', 'Close / back'],
  [2, 'KeyE', 'X / Square', 'Interact'],
  [3, 'KeyF', 'Y / Triangle', 'Vehicle'],
  [4, 'KeyM', 'LB / L1', 'Map'],
  [5, 'Tab', 'RB / R1', 'Phone'],
  [7, 'ShiftLeft', 'RT / R2', 'Run (hold)'],
  [8, 'KeyT', 'Back / Share', 'Wait'],
  [9, 'Escape', 'Start / Options', 'Pause'],
  [11, 'KeyH', 'R3', 'Photo mode'],
  [14, 'KeyX', 'D-pad left', 'Actions & emotes'],
  [15, 'KeyG', 'D-pad right', 'Bike'],
];
const PAD_DEAD = 0.18;

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.justPressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.buttons = 0;
    this.locked = false;
    this.cameraMode = 'hold'; // 'hold' = hold right mouse, 'lock' = pointer lock
    this.gameplay = false; // true only while the 3D world accepts input

    const typing = (e) => {
      const t = e.target;
      return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    };

    this.remap = new Map(); // physical code -> default code (null = unbound)
    this.bindings = {};
    this.pad = { connected: false, prev: [], id: '', zoomHeld: false };
    this.padHeld = new Set();
    this.axisFromPad = false;
    this.capture = null; // (e) => true swallows a key (the rebind dialog listening)
    window.addEventListener('keydown', (e) => {
      if (typing(e) || this.capture?.(e)) return;
      const code = this.remap.has(e.code) ? this.remap.get(e.code) : e.code;
      if (code === 'Tab' || code === 'Space' || e.code === 'Tab' || e.code === 'Space' || e.code === 'F1') e.preventDefault();
      if (!code) return;
      if (!e.repeat) this.justPressed.add(code);
      this.down.add(code);
      // run toggle (accessibility): a tap of Shift switches running on and off
      if (this.runToggle && !e.repeat && (code === 'ShiftLeft' || code === 'ShiftRight')) this.runLatch = !this.runLatch;
    });
    window.addEventListener('keyup', (e) => {
      const code = this.remap.has(e.code) ? this.remap.get(e.code) : e.code;
      if (code) this.down.delete(code);
    });
    window.addEventListener('gamepadconnected', (e) => {
      this.pad.connected = true;
      this.pad.id = e.gamepad?.id || 'Gamepad';
      this.onPad?.(true, this.pad.id);
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.pad.connected = false;
      for (const c of this.padHeld) this.down.delete(c);
      this.padHeld.clear();
      if (this.axisFromPad) {
        this.axis = null;
        this.axisFromPad = false;
      }
      this.onPad?.(false);
    });
    window.addEventListener('blur', () => {
      this.down.clear();
      this.buttons = 0;
    });

    canvas.addEventListener('mousedown', (e) => {
      this.buttons |= 1 << e.button;
      if (this.cameraMode === 'lock' && this.gameplay && !this.locked) canvas.requestPointerLock?.();
    });
    window.addEventListener('mouseup', (e) => {
      this.buttons &= ~(1 << e.button);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      const orbiting = this.locked || (this.cameraMode === 'hold' && this.buttons & 0b110) || (this.cameraMode === 'hold' && this.buttons & 1);
      if (orbiting && this.gameplay) {
        this.mouseDX += e.movementX || 0;
        this.mouseDY += e.movementY || 0;
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.gameplay) this.wheel += Math.sign(e.deltaY);
        e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
  }

  /** Apply rebinds ({ actionId: code }). A moved default key is unbound unless another action took it. */
  setBindings(map = {}) {
    this.bindings = { ...map };
    this.remap.clear();
    for (const a of ACTIONS) {
      const k = map[a.id];
      if (k && k !== a.key) this.remap.set(a.key, null);
    }
    for (const a of ACTIONS) {
      const k = map[a.id];
      if (k && k !== a.key) this.remap.set(k, a.key);
    }
    this.down.clear();
  }
  /** The physical key bound to an action (by id or by its default code). */
  keyFor(idOrCode) {
    const a = ACTIONS.find((x) => x.id === idOrCode || x.key === idOrCode);
    return a ? this.bindings[a.id] || a.key : idOrCode;
  }
  /** Display label for an action or default code, after rebinding. */
  label(idOrCode) {
    return keyName(this.keyFor(idOrCode));
  }

  /** Read the first connected gamepad (once per frame, before the controllers). */
  poll(dt = 1 / 60) {
    const pads = navigator.getGamepads?.() || [];
    let gp = null;
    for (const p of pads) if (p && p.connected && !gp) gp = p;
    if (!gp) return;
    this.pad.connected = true;
    const btn = (i) => !!gp.buttons[i]?.pressed;
    // buttons press the same codes as their default keys
    for (const [i, code] of PAD_BUTTONS) {
      const now = btn(i);
      const was = !!this.pad.prev[i];
      if (now && !was) {
        this.justPressed.add(code);
        this.down.add(code);
        this.padHeld.add(code);
      } else if (!now && was) {
        this.down.delete(code);
        this.padHeld.delete(code);
      }
      this.pad.prev[i] = now;
    }
    // left stick walks (analog), right stick orbits the camera, d-pad up/down and LT zoom
    const lx = gp.axes[0] || 0;
    const ly = gp.axes[1] || 0;
    const m = Math.hypot(lx, ly);
    if (m > PAD_DEAD) {
      this.axis = { x: lx, y: ly, m };
      this.axisFromPad = true;
    } else if (this.axisFromPad) {
      this.axis = null;
      this.axisFromPad = false;
    }
    // cars and bikes read WASD: mirror the stick onto them (as the touch joystick does)
    const hold = (code, on) => {
      if (on && !this.padHeld.has(code)) {
        this.down.add(code);
        this.padHeld.add(code);
      } else if (!on && this.padHeld.has(code) && !PAD_BUTTONS.some(([i, c]) => c === code && this.pad.prev[i])) {
        this.down.delete(code);
        this.padHeld.delete(code);
      }
    };
    hold('KeyW', ly < -0.35);
    hold('KeyS', ly > 0.35);
    hold('KeyA', lx < -0.35);
    hold('KeyD', lx > 0.35);
    if (!this.gameplay) return;
    const rx = gp.axes[2] || 0;
    const ry = gp.axes[3] || 0;
    const look = this.padLook || 1;
    if (Math.abs(rx) > PAD_DEAD) this.mouseDX += rx * 900 * dt * look;
    if (Math.abs(ry) > PAD_DEAD) this.mouseDY += ry * 600 * dt * look;
    const zin = btn(12);
    const zout = btn(13) || btn(6);
    if ((zin || zout) && !this.pad.zoomHeld) this.wheel += zin ? -1 : 1;
    this.pad.zoomHeld = zin || zout;
  }

  isDown(code) {
    return this.down.has(code);
  }
  /** Running: Shift held, or toggled on when the run-toggle setting is on. */
  running() {
    return this.runLatch || this.down.has('ShiftLeft') || this.down.has('ShiftRight');
  }
  /** True once per key press. */
  pressed(code) {
    return this.justPressed.has(code);
  }
  releaseLock() {
    if (this.locked) document.exitPointerLock?.();
  }
  /** Call at the end of every frame. */
  endFrame() {
    this.justPressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}
