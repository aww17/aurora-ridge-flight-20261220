// Boot and the one loop. The title screen flies itself down the valley as a
// backdrop; a sortie runs the flight model in fixed steps whatever the
// display rate, and the renderer paints the result.

import { MISSIONS } from './config.js';
import { createSortie, dropCrate, stepFlight } from './flight.js';
import {
  EVENT_CRASHED, EVENT_DROP, EVENT_LANDED, EVENT_RING, EVENT_SCRAPE, EVENT_STALL,
} from './flight.js';
import {
  ACTION_CAMERA, ACTION_CONFIRM, ACTION_DROP, ACTION_GEAR, ACTION_MUTE,
  ACTION_PAUSE, ACTION_RESTART, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, createRenderer } from './render.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);

function announce(message) {
  status.textContent = message;
}

if (shot) {
  const scene = stageShot(shot);
  let painted = 0;
  const paint = () => {
    renderer.draw(scene.state, scene.screen, {
      time: scene.time, missionIndex: scene.missionIndex, camera: 'chase',
    });
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  const input = createInput(canvas);
  const audio = createAudio();
  let missionIndex = 0;
  let state = createSortie(MISSIONS[missionIndex]);
  let screen = SCREEN_TITLE;
  let camera = 'chase';
  let accumulator = 0;
  let last = performance.now();
  let clock = 0;

  // The title backdrop: a gentle autopilot holding the valley centreline.
  function attractStep(dt) {
    const targetHeading = Math.atan2(Math.sin(state.z * 0.00105) * 170 - state.x, 900);
    const bank = Math.max(-0.5, Math.min(0.5, (targetHeading - state.heading) * 1.6));
    stepFlight(state, { bank, pitch: 0.05, throttle: 0, boost: false, brake: false }, dt);
    if (state.z > 2050 || state.crashed || state.landed) {
      state = createSortie(MISSIONS[missionIndex]);
    }
  }

  function startSortie() {
    state = createSortie(MISSIONS[missionIndex]);
    screen = SCREEN_PLAY;
    accumulator = 0;
    audio.start();
    announce(`${MISSIONS[missionIndex].name}. ${MISSIONS[missionIndex].brief}`);
  }

  function handleActions() {
    const pick = input.takeMissionPick();
    if (pick >= 0 && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      missionIndex = pick;
      state = createSortie(MISSIONS[missionIndex]);
      screen = SCREEN_TITLE;
      announce(`${MISSIONS[missionIndex].name} selected. Press Enter to fly.`);
    }
    const actions = input.takeActions();
    if (!actions) return;
    audio.start();
    if (actions & ACTION_MUTE) announce(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) startSortie();
      return;
    }
    if (screen === SCREEN_OVER) {
      if (actions & (ACTION_CONFIRM | ACTION_RESTART)) startSortie();
      return;
    }
    if (actions & ACTION_PAUSE) {
      screen = screen === SCREEN_PAUSED ? SCREEN_PLAY : SCREEN_PAUSED;
      announce(screen === SCREEN_PAUSED ? 'Paused.' : 'Flying.');
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_GEAR) {
      state.gear = !state.gear;
      announce(state.gear ? 'Gear down.' : 'Gear up.');
    }
    if (actions & ACTION_DROP) {
      if (dropCrate(state)) announce('Crate away.');
    }
    if (actions & ACTION_CAMERA) {
      camera = camera === 'chase' ? 'cockpit' : 'chase';
      announce(camera === 'cockpit' ? 'Cockpit view.' : 'Chase view.');
    }
    if (actions & ACTION_RESTART) startSortie();
  }

  function react(events) {
    if (events & EVENT_RING) { audio.ring(); announce(state.message); }
    if (events & EVENT_DROP) { audio.drop(); announce(state.message); }
    if (events & EVENT_SCRAPE) { audio.thud(); announce(state.message); }
    if (events & EVENT_STALL) { audio.stall(); announce('Stall. Nose down, add power.'); }
    if (events & EVENT_LANDED) {
      audio.fanfare();
      screen = SCREEN_OVER;
      announce(`Landed. ${state.landed.label}. Score ${state.score}, grade ${state.grade}.`);
    }
    if (events & EVENT_CRASHED) {
      audio.thud();
      screen = SCREEN_OVER;
      announce(`Crashed. Score ${state.score}. Press Enter to fly again.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    clock += elapsed;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        if (screen === SCREEN_TITLE) attractStep(STEP);
        else react(stepFlight(state, input.hands(), STEP));
        accumulator -= STEP;
        if (screen !== SCREEN_TITLE && screen !== SCREEN_PLAY) break;
      }
    } else {
      accumulator = 0;
    }
    audio.update(state, screen === SCREEN_PLAY);
    renderer.draw(state, screen, { time: clock, missionIndex, camera });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Aurora Ridge. Press 1, 2 or 3 to choose a sortie, Enter to fly.');
  requestAnimationFrame(frame);
}
