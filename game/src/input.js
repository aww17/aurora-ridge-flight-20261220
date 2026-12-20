// Keyboard and mouse, merged into one pilot's hands. Held keys steer;
// one-shot presses (gear, crate, camera, pause) queue up and are taken once
// by the loop, so a tap between frames is never lost or counted twice.

export const ACTION_GEAR = 1;
export const ACTION_DROP = 2;
export const ACTION_CAMERA = 4;
export const ACTION_PAUSE = 8;
export const ACTION_RESTART = 16;
export const ACTION_CONFIRM = 32;
export const ACTION_MUTE = 64;

const HELD = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyW: 'throttleUp',
  KeyS: 'throttleDown',
  ShiftLeft: 'boost', ShiftRight: 'boost',
  KeyB: 'brake',
};

const TAPS = {
  KeyG: ACTION_GEAR,
  Space: ACTION_DROP,
  KeyC: ACTION_CAMERA,
  KeyP: ACTION_PAUSE, Escape: ACTION_PAUSE,
  KeyR: ACTION_RESTART,
  Enter: ACTION_CONFIRM,
  KeyM: ACTION_MUTE,
};

export function createInput(canvas) {
  const held = {};
  let actions = 0;
  let missionPick = -1;
  const mouse = { down: false, x: 0.5, y: 0.5 };

  window.addEventListener('keydown', (event) => {
    if (HELD[event.code]) {
      held[HELD[event.code]] = true;
      event.preventDefault();
    } else if (TAPS[event.code]) {
      if (!event.repeat) actions |= TAPS[event.code];
      event.preventDefault();
    } else if (event.code === 'Digit1') missionPick = 0;
    else if (event.code === 'Digit2') missionPick = 1;
    else if (event.code === 'Digit3') missionPick = 2;
  });
  window.addEventListener('keyup', (event) => {
    if (HELD[event.code]) held[HELD[event.code]] = false;
  });
  window.addEventListener('blur', () => {
    for (const key of Object.keys(held)) held[key] = false;
    mouse.down = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    mouse.down = true;
    mouse.x = event.clientX / window.innerWidth;
    mouse.y = event.clientY / window.innerHeight;
    actions |= ACTION_CONFIRM;
  });
  window.addEventListener('pointermove', (event) => {
    mouse.x = event.clientX / window.innerWidth;
    mouse.y = event.clientY / window.innerHeight;
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });

  return {
    /** The pilot's hands right now, in the shape stepFlight expects. */
    hands() {
      let bank = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      let pitch = (held.up ? 1 : 0) - (held.down ? 1 : 0);
      if (mouse.down && bank === 0 && pitch === 0) {
        bank = Math.max(-1, Math.min(1, (mouse.x - 0.5) * 2.6));
        pitch = Math.max(-1, Math.min(1, (0.5 - mouse.y) * 2.6));
      }
      return {
        bank,
        pitch,
        throttle: (held.throttleUp ? 1 : 0) - (held.throttleDown ? 1 : 0),
        boost: Boolean(held.boost),
        brake: Boolean(held.brake),
      };
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeMissionPick() {
      const pick = missionPick;
      missionPick = -1;
      return pick;
    },
  };
}
