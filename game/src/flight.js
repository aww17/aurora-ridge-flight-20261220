// Flight model and sortie rules. The plane is a forgiving rescue taildragger:
// bank to turn, pitch to trade speed for height, watch the fuel, and mind the
// stall — she mushes and drops her nose when flown too slowly uphill.

import { PLANE, clamp, lerp, wrapAngle } from './config.js';
import { DROP_TARGET, RUNWAY, clampToValley, isRunway, makeRings, terrainHeight } from './world.js';

export const EVENT_RING = 1;
export const EVENT_DROP = 2;
export const EVENT_LANDED = 4;
export const EVENT_CRASHED = 8;
export const EVENT_SCRAPE = 16;
export const EVENT_STALL = 32;

export function createSortie(mission) {
  return {
    mission,
    x: -60, y: 330, z: -520,
    heading: 0.06, pitch: 0.02, bank: 0,
    speed: 54, throttle: 0.62, vertical: 0,
    fuel: mission.fuel, hull: 100,
    gear: false, braking: false, boosting: false,
    rings: makeRings(mission.rings),
    ringIndex: 0,
    crates: mission.drop ? 1 : 0,
    crate: null, dropScore: null,
    time: 0, score: 0,
    wind: 0, gust: 0,
    stalled: false, landed: null, crashed: false,
    message: '', messageTime: 0,
    trail: [],
  };
}

function say(state, text) {
  state.message = text;
  state.messageTime = 3.2;
}

export function nextRing(state) {
  return state.rings[state.ringIndex] || null;
}

export function distanceToRing(state) {
  const ring = nextRing(state);
  if (!ring) return 0;
  return Math.hypot(ring.x - state.x, ring.y - state.y, ring.z - state.z);
}

/** Grade a touchdown: gentle, slow, centred and straight earns the butter. */
export function gradeLanding(state) {
  const centre = Math.abs(state.x - RUNWAY.x);
  const alignment = Math.abs(wrapAngle(state.heading - RUNWAY.heading));
  let points = 1000;
  points -= Math.max(0, state.speed - 34) * 18;
  points -= Math.max(0, -state.vertical - 2.2) * 130;
  points -= centre * 9;
  points -= alignment * 900;
  if (!state.gear) points -= 420;
  points = Math.max(0, Math.round(points));
  const label = points > 820 ? 'Butter-smooth' : points > 620 ? 'Firm and tidy'
    : points > 400 ? 'A arrival, technically' : 'The strip survived. Barely.';
  return { points, label, centre, alignment };
}

function finishSortie(state, events) {
  const ringPoints = state.ringIndex * 400;
  const fuelPoints = Math.round(state.fuel) * 4;
  const hullPoints = Math.round(state.hull) * 3;
  const timeBonus = Math.max(0, Math.round((state.mission.par - state.time) * 6));
  const dropPoints = state.dropScore || 0;
  const landingPoints = state.landed ? state.landed.points : 0;
  state.score = ringPoints + fuelPoints + hullPoints + timeBonus + dropPoints + landingPoints;
  state.breakdown = [
    ['Rings threaded', `${state.ringIndex} / ${state.rings.length}`, ringPoints],
    ...(state.mission.drop ? [['Supply drop', state.dropScore === null ? 'never dropped' : 'on the beacon', dropPoints]] : []),
    ['Landing', state.landed ? state.landed.label : 'did not land', landingPoints],
    ['Fuel remaining', `${Math.round(state.fuel)}%`, fuelPoints],
    ['Airframe', `${Math.round(state.hull)}%`, hullPoints],
    ['Time bonus', `${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}`, timeBonus],
  ];
  const ratio = state.score / 5600;
  state.grade = state.crashed ? '—' : ratio > 0.86 ? 'S' : ratio > 0.7 ? 'A'
    : ratio > 0.52 ? 'B' : ratio > 0.34 ? 'C' : 'D';
  return events;
}

/**
 * Advance one step. `input` is {bank, pitch, throttle, boost, brake} in
 * -1..1 / boolean form, already merged from keyboard and mouse by main.js.
 */
export function stepFlight(state, input, dt) {
  if (state.landed || state.crashed) return 0;
  let events = 0;
  state.time += dt;
  if (state.messageTime > 0) state.messageTime -= dt;

  // --- controls -----------------------------------------------------------
  const bankTarget = input.bank * PLANE.maxBank;
  state.bank = lerp(state.bank, bankTarget, 1 - Math.exp(-dt * 3.4));
  const pitchTarget = input.pitch * PLANE.maxPitch;
  state.pitch = lerp(state.pitch, pitchTarget, 1 - Math.exp(-dt * 2.6));
  state.throttle = clamp(state.throttle + input.throttle * dt * 0.55, 0, 1);
  state.boosting = input.boost && state.fuel > 0;
  state.braking = input.brake;

  // Gusts arrive as a slow swell plus a quicker chop, strongest on sortie 3.
  const w = state.mission.wind;
  state.gust = w * (Math.sin(state.time * 0.55) * 0.7 + Math.sin(state.time * 1.9 + 1.3) * 0.45);
  state.wind = state.gust;

  // --- speed, stall, fuel ---------------------------------------------------
  let target = PLANE.minSpeed + state.throttle * (PLANE.cruiseSpeed - PLANE.minSpeed);
  if (state.boosting) target = PLANE.boostSpeed;
  if (state.braking) target = Math.min(target, 30);
  if (state.gear) target -= 5;
  target -= Math.sin(state.pitch) * 30; // climbing bleeds speed, diving buys it
  const accel = target > state.speed ? 9 : 15;
  state.speed += clamp(target - state.speed, -accel * dt, accel * dt);

  const wasStalled = state.stalled;
  state.stalled = state.speed < PLANE.stallSpeed;
  if (state.stalled && !wasStalled) { events |= EVENT_STALL; say(state, 'STALL — nose down, add power'); }
  if (state.stalled) state.pitch = lerp(state.pitch, -0.34, dt * 1.6);

  const burn = PLANE.fuelBurn * (0.35 + state.throttle) + (state.boosting ? PLANE.boostBurn : 0);
  state.fuel = Math.max(0, state.fuel - burn * dt);
  if (state.fuel === 0) state.throttle = 0;

  // --- motion ---------------------------------------------------------------
  const turn = Math.sin(state.bank) * PLANE.turnRate * clamp(state.speed / 52, 0.45, 1.25);
  state.heading = wrapAngle(state.heading + turn * dt);
  const forwardX = Math.sin(state.heading);
  const forwardZ = Math.cos(state.heading);
  const groundSpeed = Math.cos(state.pitch) * state.speed;
  state.x += (forwardX * groundSpeed + state.wind) * dt;
  state.z += forwardZ * groundSpeed * dt;
  state.vertical = Math.sin(state.pitch) * state.speed - (state.stalled ? 11 : 0);
  state.y += state.vertical * dt;
  state.y = Math.min(state.y, 1250);
  clampToValley(state);

  // Wingtip trail history for the renderer.
  state.trail.push({ x: state.x, y: state.y, z: state.z, bank: state.bank });
  if (state.trail.length > 90) state.trail.shift();

  // --- rings ----------------------------------------------------------------
  const ring = nextRing(state);
  if (ring && distanceToRing(state) < ring.radius) {
    ring.taken = true;
    state.ringIndex += 1;
    events |= EVENT_RING;
    say(state, ring.final ? 'Final approach — gear down, land north'
      : `Ring ${state.ringIndex} of ${state.rings.length} — clean through`);
  }

  if (state.mission.drop && state.crates > 0 && !state.dropWarned && state.z > 900) {
    state.dropWarned = true;
    say(state, 'Kestrel beacon ahead — line up the drop marker, Space to release');
  }

  // --- supply crate -----------------------------------------------------------
  if (state.crate && !state.crate.landed) {
    const crate = state.crate;
    crate.vy -= 26 * dt;
    crate.x += crate.vx * dt;
    crate.z += crate.vz * dt;
    crate.y += crate.vy * dt;
    crate.spin += dt * 2.4;
    const ground = terrainHeight(crate.x, crate.z);
    if (crate.y <= ground + 2) {
      crate.y = ground + 2;
      crate.landed = true;
      const miss = Math.hypot(crate.x - DROP_TARGET.x, crate.z - DROP_TARGET.z);
      state.dropScore = Math.max(0, Math.round(900 - miss * 7));
      events |= EVENT_DROP;
      say(state, miss < DROP_TARGET.radius
        ? 'Crate on the beacon — Kestrel eats tonight'
        : `Crate down ${Math.round(miss)} m from the beacon`);
    }
  }

  // --- ground -----------------------------------------------------------------
  const ground = terrainHeight(state.x, state.z);
  const clearance = state.y - ground;
  // Ground effect settles her the last few metres on the strip: a pilot who
  // flares level over the runway touches down instead of floating forever.
  const settling = isRunway(state.x, state.z) && state.gear && clearance <= 6.5
    && state.vertical < 1.6 && state.speed < 54 && Math.abs(state.bank) < 0.42;
  if (clearance <= 3.2 || settling) {
    const onStrip = isRunway(state.x, state.z);
    const gentle = state.vertical > -9 && state.speed < 54 && Math.abs(state.bank) < 0.42;
    if (onStrip && gentle) {
      state.y = ground + 3.2;
      state.landed = gradeLanding(state);
      events |= EVENT_LANDED;
      say(state, state.landed.label);
      return finishSortie(state, events);
    }
    if (gentle && state.speed < 42 && Math.abs(state.bank) < 0.3) {
      // A rough-field arrival: she stops, bent but whole, and the sortie ends.
      state.y = ground + 3.2;
      state.hull = Math.max(8, state.hull - 34);
      state.landed = { points: 120, label: 'Off-strip arrival, walked away', centre: 0, alignment: 0 };
      events |= EVENT_LANDED;
      return finishSortie(state, events);
    }
    state.hull -= 26 + Math.max(0, -state.vertical) * 2.4;
    events |= EVENT_SCRAPE;
    if (state.hull <= 0 || state.vertical < -17 || state.speed > 80) {
      state.crashed = true;
      state.hull = Math.max(0, state.hull);
      events |= EVENT_CRASHED;
      say(state, 'She is down in the pines. Walk out and try again.');
      return finishSortie(state, events);
    }
    state.y = ground + 14;
    state.pitch = Math.max(state.pitch, 0.16);
    state.speed *= 0.82;
    say(state, 'Scraped the ridge — climb, climb');
  }
  return events;
}

export function dropCrate(state) {
  if (state.crates <= 0 || state.crate) return false;
  state.crates -= 1;
  state.crate = {
    x: state.x, y: state.y - 4, z: state.z,
    vx: Math.sin(state.heading) * state.speed * 0.82,
    vz: Math.cos(state.heading) * state.speed * 0.82,
    vy: state.vertical * 0.5,
    spin: 0, landed: false,
  };
  say(state, 'Crate away');
  return true;
}
