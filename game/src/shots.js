// Screenshot scenes behind ?shot=flight|title|landing|debrief. Each one puts
// the real sortie state into a moment a player actually reaches — mid-valley
// with a ring ahead, the title over the dawn, short final over the strip,
// and a completed debrief — so the frames are the game's own renders.

import { createSortie } from './flight.js';
import { MISSIONS } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

export function stageShot(name) {
  if (name === 'title') {
    const state = createSortie(MISSIONS[1]);
    Object.assign(state, {
      x: -160, y: 300, z: 430, heading: 0.46, bank: 0.3, pitch: 0.04,
      speed: 58, throttle: 0.68, time: 42,
    });
    state.rings[0].taken = true;
    state.rings[1].taken = true;
    state.ringIndex = 2;
    return { state, screen: SCREEN_TITLE, missionIndex: 1, time: 18.4 };
  }
  if (name === 'landing') {
    const state = createSortie(MISSIONS[0]);
    Object.assign(state, {
      x: 8, y: 148, z: 1830, heading: 0.01, bank: -0.05, pitch: -0.07,
      speed: 39, throttle: 0.3, gear: true, fuel: 58, hull: 96, time: 138,
    });
    state.rings.forEach((ring) => { ring.taken = true; });
    state.ringIndex = state.rings.length;
    state.message = 'Final approach — gear down, land north';
    state.messageTime = 3;
    return { state, screen: SCREEN_PLAY, missionIndex: 0, time: 31.7 };
  }
  if (name === 'debrief') {
    const state = createSortie(MISSIONS[1]);
    Object.assign(state, {
      x: 6, y: 50, z: 2680, heading: 0.01, bank: 0, pitch: 0,
      speed: 0, throttle: 0, gear: true, fuel: 47, hull: 94, time: 151, crates: 0,
      score: 4385, grade: 'A',
      landed: { points: 864, label: 'Butter-smooth', centre: 4, alignment: 0.01 },
      dropScore: 812,
      breakdown: [
        ['Rings threaded', '7 / 7', 2800],
        ['Supply drop', 'on the beacon', 812],
        ['Landing', 'Butter-smooth', 864],
        ['Fuel remaining', '47%', 188],
        ['Airframe', '94%', 282],
        ['Time bonus', '2:31', 84],
      ],
    });
    state.rings.forEach((ring) => { ring.taken = true; });
    state.ringIndex = state.rings.length;
    return { state, screen: SCREEN_OVER, missionIndex: 1, time: 44.2 };
  }
  // The cover: mid-valley, banked gently toward the next ring, village below.
  const state = createSortie(MISSIONS[1]);
  Object.assign(state, {
    x: -70, y: 322, z: 1040, heading: 0.382, bank: 0.36, pitch: 0.05,
    speed: 62, throttle: 0.72, fuel: 81, hull: 100, time: 57,
  });
  state.rings[0].taken = true;
  state.rings[1].taken = true;
  state.rings[2].taken = true;
  state.rings[3].taken = true;
  state.ringIndex = 4;
  state.message = 'Ring 4 of 7 — clean through';
  state.messageTime = 2.6;
  for (let i = 0; i < 46; i += 1) {
    state.trail.push({
      x: state.x - Math.sin(state.heading) * i * 7,
      y: state.y - i * 0.55,
      z: state.z - Math.cos(state.heading) * i * 7,
      bank: state.bank,
    });
  }
  return { state, screen: SCREEN_PLAY, missionIndex: 1, time: 24.6 };
}
