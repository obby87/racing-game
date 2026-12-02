// Ember Ridge Grand Prix — input: keyboard driving plus mouse clicks on the
// menus. One place owns the key map so the help text and the code agree.

export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  handbrake: ['Space'],
  reset: ['KeyR'],
  pause: ['KeyP', 'Escape'],
  mute: ['KeyM'],
  confirm: ['Enter'],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.pressed = new Set();   // keys pressed since the last frame was read
    this.mouse = { x: 0, y: 0, clicked: false };
    this.onKey = null;          // (code) => void, set by the game for gestures

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      if (this.onKey) this.onKey(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => { this.down.clear(); });

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
      this.mouse.clicked = true;
      if (this.onKey) this.onKey('MouseClick');
    });
  }

  held(codes) {
    return codes.some((c) => this.down.has(c));
  }

  wasPressed(codes) {
    return codes.some((c) => this.pressed.has(c));
  }

  // Driving input for this frame: steering -1..1, throttle 0..1, brake, handbrake.
  driving() {
    const left = this.held(KEYS.left) ? 1 : 0;
    const right = this.held(KEYS.right) ? 1 : 0;
    return {
      steer: right - left,
      throttle: this.held(KEYS.up) ? 1 : 0,
      brake: this.held(KEYS.down),
      handbrake: this.held(KEYS.handbrake),
    };
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }
}
