// Drawing only: a chase camera over a dawn valley, painted with plain canvas.
// The terrain mesh, river, village, rings and runway are projected from the
// same world functions the flight model uses, so what you see is what you hit.

import { CONTROLS, MISSIONS, PALETTE, VIEW, clamp, headingDeg, lerp, wrapAngle } from './config.js';
import { DROP_TARGET, RUNWAY, VILLAGE, hash2, riverX, terrainHeight, villageHouses } from './world.js';
import { distanceToRing, nextRing } from './flight.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const HOUSES = villageHouses();
const FOCAL = 760;

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function mix(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    view.x = (canvas.width - VIEW.width * view.scale) / 2;
    view.y = (canvas.height - VIEW.height * view.scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  function text(value, x, y, size, color, align = 'left', weight = 600) {
    ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }

  function panel(x, y, w, h, radius = 14) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = PALETTE.panel;
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // --- camera ---------------------------------------------------------------
  function makeCamera(state, cockpit) {
    const pitchCam = cockpit ? state.pitch : state.pitch * 0.42 - 0.055;
    const sinH = Math.sin(state.heading);
    const cosH = Math.cos(state.heading);
    const fwd = {
      x: sinH * Math.cos(pitchCam),
      y: Math.sin(pitchCam),
      z: cosH * Math.cos(pitchCam),
    };
    let right = { x: cosH, y: 0, z: -sinH };
    let up = {
      x: fwd.y * right.z - fwd.z * right.y,
      y: fwd.z * right.x - fwd.x * right.z,
      z: fwd.x * right.y - fwd.y * right.x,
    };
    // Roll the camera a little with the bank so turns feel like turns.
    const roll = state.bank * (cockpit ? 0.85 : 0.34);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const r2 = {
      x: right.x * cr + up.x * sr,
      y: right.y * cr + up.y * sr,
      z: right.z * cr + up.z * sr,
    };
    const u2 = {
      x: up.x * cr - right.x * sr,
      y: up.y * cr - right.y * sr,
      z: up.z * cr - right.z * sr,
    };
    right = r2;
    up = u2;
    const back = cockpit ? -3 : 46;
    const lift = cockpit ? 3.4 : 15;
    const pos = {
      x: state.x - sinH * back,
      y: state.y + lift,
      z: state.z - cosH * back,
    };
    return {
      pos, fwd, right, up, pitchCam, sinH, cosH,
      project(x, y, z) {
        const dx = x - pos.x;
        const dy = y - pos.y;
        const dz = z - pos.z;
        const cz = dx * fwd.x + dy * fwd.y + dz * fwd.z;
        if (cz < 3) return null;
        const cx = dx * right.x + dy * right.y + dz * right.z;
        const cy = dx * up.x + dy * up.y + dz * up.z;
        return {
          x: VIEW.width / 2 + (cx / cz) * FOCAL,
          y: VIEW.height / 2 - (cy / cz) * FOCAL,
          scale: FOCAL / cz,
          depth: cz,
        };
      },
    };
  }

  // --- sky ------------------------------------------------------------------
  function drawSky(state, cam, time) {
    const horizonY = VIEW.height / 2 + Math.tan(cam.pitchCam) * FOCAL;
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
    sky.addColorStop(0, '#101d3d');
    sky.addColorStop(0.38, '#27456e');
    sky.addColorStop(0.68, '#5d7fa8');
    sky.addColorStop(0.88, '#d99a7c');
    sky.addColorStop(1, '#f6c391');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    // Stars, thinning toward the dawn.
    for (let i = 0; i < 150; i += 1) {
      const sx = hash2(i, 11) * VIEW.width;
      const sy = hash2(i, 12) * horizonY * 0.62;
      const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(time * 0.7 + i * 1.7));
      ctx.fillStyle = `rgba(235,244,255,${0.75 * twinkle * (1 - sy / (horizonY * 0.75))})`;
      const r = hash2(i, 13) > 0.92 ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Aurora ribbons over the ridge.
    for (let band = 0; band < 3; band += 1) {
      ctx.beginPath();
      for (let x = -40; x <= VIEW.width + 40; x += 32) {
        const wave = Math.sin(x * 0.004 + time * 0.22 + band * 1.9) * 34
          + Math.sin(x * 0.011 - time * 0.13 + band) * 14;
        const y = 96 + band * 46 + wave + Math.sin(state.heading * 2 + band) * 8;
        if (x === -40) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const grad = ctx.createLinearGradient(0, 0, 0, 300);
      const colours = ['rgba(94,242,192,', 'rgba(99,216,255,', 'rgba(255,150,200,'];
      grad.addColorStop(0, `${colours[band]}0)`);
      grad.addColorStop(0.55, `${colours[band]}${0.34 - band * 0.07})`);
      grad.addColorStop(1, `${colours[band]}0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 40 - band * 8;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // The sun, low in the east, wherever east currently is.
    const relEast = wrapAngle(Math.PI / 2 - state.heading);
    if (Math.abs(relEast) < 1.35) {
      const sunX = VIEW.width / 2 + Math.tan(relEast) * FOCAL;
      const sunY = horizonY - 26;
      const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 330);
      glow.addColorStop(0, 'rgba(255,224,168,0.95)');
      glow.addColorStop(0.16, 'rgba(255,183,110,0.55)');
      glow.addColorStop(1, 'rgba(255,160,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunX - 340, sunY - 340, 680, 680);
      ctx.fillStyle = '#ffe9bd';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 21, 0, Math.PI * 2);
      ctx.fill();
    }

    // Far ridge silhouettes, two layers deep, snow catching first light.
    for (let layer = 0; layer < 2; layer += 1) {
      const base = horizonY + 6 + layer * 26;
      const amp = 118 - layer * 34;
      ctx.beginPath();
      ctx.moveTo(-20, VIEW.height);
      for (let x = -20; x <= VIEW.width + 20; x += 18) {
        const u = (x / VIEW.width + state.heading / (Math.PI * 2)) * (5.2 + layer * 2.3);
        const peak = Math.abs(Math.sin(u * 3.1 + layer * 2.4)) * 0.72
          + Math.abs(Math.sin(u * 7.7 + layer)) * 0.28;
        ctx.lineTo(x, base - peak * amp);
      }
      ctx.lineTo(VIEW.width + 20, VIEW.height);
      ctx.closePath();
      ctx.fillStyle = layer === 0 ? 'rgba(58,74,112,0.85)' : 'rgba(40,58,84,0.92)';
      ctx.fill();
    }
    return horizonY;
  }

  // --- terrain ----------------------------------------------------------------
  function groundColour(x, y, z, dist, slope) {
    let base;
    if (Math.abs(x - riverX(z)) < 34 && y < 64) base = '#6d7a52';
    else if (y > 605) base = '#e9eff8';
    else if (y > 475) base = '#767b8f';
    else if (y > 300) base = '#3a5a4c';
    else if (y > 140) base = '#2d5a43';
    else base = '#4a7350';
    const variation = 0.92 + hash2(Math.round(x / 90), Math.round(z / 90)) * 0.16;
    const lit = clamp((1.06 - slope * 0.012) * variation, 0.68, 1.18);
    const fogged = mix(base, '#8ba3c2', clamp(dist / 3400, 0, 0.72));
    return shade(fogged.startsWith('#') ? fogged : base, 1) === fogged && slope === 0
      ? fogged : applyLight(fogged, lit);
  }

  function applyLight(rgb, factor) {
    const parts = rgb.match(/\d+/g).map(Number);
    return `rgb(${clamp(Math.round(parts[0] * factor), 0, 255)},${clamp(Math.round(parts[1] * factor), 0, 255)},${clamp(Math.round(parts[2] * factor), 0, 255)})`;
  }

  function drawTerrain(state, cam) {
    const rows = [24, 40, 62, 92, 132, 184, 248, 326, 420, 532, 668, 832, 1030, 1270, 1560, 1910, 2340, 2860, 3480];
    const cols = [];
    for (let c = -12; c <= 12; c += 1) cols.push(c * 0.135);
    const grid = rows.map((dist) => cols.map((lat) => {
      const wx = cam.pos.x + cam.sinH * dist + cam.cosH * lat * dist;
      const wz = cam.pos.z + cam.cosH * dist - cam.sinH * lat * dist;
      const wy = terrainHeight(wx, wz);
      return { wx, wy, wz, p: cam.project(wx, wy, wz) };
    }));
    for (let r = rows.length - 2; r >= 0; r -= 1) {
      for (let c = 0; c < cols.length - 1; c += 1) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const d = grid[r + 1][c + 1];
        const e = grid[r + 1][c];
        if (!a.p || !b.p || !d.p || !e.p) continue;
        const midY = (a.wy + b.wy + d.wy + e.wy) / 4;
        const midX = (a.wx + d.wx) / 2;
        const midZ = (a.wz + d.wz) / 2;
        const slope = Math.abs(b.wy - a.wy) + Math.abs(e.wy - a.wy);
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y);
        ctx.lineTo(b.p.x, b.p.y);
        ctx.lineTo(d.p.x, d.p.y);
        ctx.lineTo(e.p.x, e.p.y);
        ctx.closePath();
        ctx.fillStyle = groundColour(midX, midY, midZ, rows[r], slope / Math.max(rows[r] * 0.12, 8));
        ctx.fill();
        ctx.strokeStyle = 'rgba(20,40,50,0.10)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  // --- valley furniture -------------------------------------------------------
  function drawPines(state, cam) {
    const cell = 55;
    const range = 17;
    const cx = Math.floor(state.x / cell);
    const cz = Math.floor(state.z / cell);
    const pines = [];
    for (let ix = cx - range; ix <= cx + range; ix += 1) {
      for (let iz = cz - range; iz <= cz + range; iz += 1) {
        const r = hash2(ix, iz);
        if (r > 0.62) continue;
        const x = ix * cell + hash2(ix, iz + 900) * 44;
        const z = iz * cell + hash2(ix + 900, iz) * 44;
        const dx = x - state.x;
        const dz = z - state.z;
        if (dx * cam.sinH + dz * cam.cosH < -40) continue;
        const dist = Math.hypot(dx, dz);
        if (dist > 1250) continue;
        if (Math.abs(x - riverX(z)) < 46) continue;
        const y = terrainHeight(x, z);
        if (y > 560 || y < 34) continue;
        pines.push({ x, y, z, size: 13 + r * 17, tone: hash2(ix, iz + 300), dist });
      }
    }
    pines.sort((a, b) => b.dist - a.dist);
    for (const pine of pines.slice(0, 430)) {
      const base = cam.project(pine.x, pine.y, pine.z);
      const top = cam.project(pine.x, pine.y + pine.size, pine.z);
      if (!base || !top) continue;
      const h = base.y - top.y;
      if (h < 4 || base.x < -60 || base.x > VIEW.width + 60) continue;
      const w = h * 0.34;
      const fog = clamp(pine.dist / 1500, 0, 0.65);
      ctx.fillStyle = mix('#1d4034', '#7e97b4', fog);
      for (let tier = 0; tier < 3; tier += 1) {
        const ty = base.y - h * (0.16 + tier * 0.27);
        const tw = w * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(base.x - tw, ty);
        ctx.lineTo(base.x, ty - h * 0.42);
        ctx.lineTo(base.x + tw, ty);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = `rgba(240,246,255,${0.75 - fog * 0.5})`;
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.18, base.y - h * 0.86);
      ctx.lineTo(base.x, base.y - h);
      ctx.lineTo(base.x + w * 0.18, base.y - h * 0.86);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawVillage(state, cam, time) {
    if (Math.hypot(state.x - VILLAGE.x, state.z - VILLAGE.z) > 2600) return;
    const sorted = [...HOUSES].sort((a, b) =>
      Math.hypot(b.x - state.x, b.z - state.z) - Math.hypot(a.x - state.x, a.z - state.z));
    for (const house of sorted) {
      const base = cam.project(house.x, house.y, house.z);
      if (!base || base.x < -80 || base.x > VIEW.width + 80) continue;
      const w = Math.max(house.w * base.scale, 2);
      const h = Math.max(house.h * base.scale, 2);
      if (w < 3) continue;
      ctx.fillStyle = house.warm > 0.5 ? '#6b5548' : '#5d5a63';
      ctx.fillRect(base.x - w / 2, base.y - h, w, h);
      ctx.fillStyle = '#3c3542';
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.62, base.y - h);
      ctx.lineTo(base.x, base.y - h - w * 0.34);
      ctx.lineTo(base.x + w * 0.62, base.y - h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(238,244,252,0.9)';
      ctx.fillRect(base.x - w * 0.62, base.y - h - 1.5, w * 1.24, 2);
      // Lit windows: Kestrel is awake and waiting for that crate.
      const flicker = 0.75 + 0.25 * Math.sin(time * 2.1 + house.x);
      ctx.fillStyle = `rgba(255,196,96,${flicker})`;
      const win = Math.max(w * 0.13, 1.4);
      ctx.fillRect(base.x - w * 0.28, base.y - h * 0.62, win, win * 1.25);
      ctx.fillRect(base.x + w * 0.14, base.y - h * 0.62, win, win * 1.25);
    }
    // Church spire, the village landmark.
    const spireBase = cam.project(VILLAGE.x - 40, terrainHeight(VILLAGE.x - 40, VILLAGE.z + 30), VILLAGE.z + 30);
    if (spireBase && spireBase.scale > 0.02) {
      const w = 16 * spireBase.scale;
      const h = 52 * spireBase.scale;
      ctx.fillStyle = '#e8e2d4';
      ctx.fillRect(spireBase.x - w / 2, spireBase.y - h * 0.62, w, h * 0.62);
      ctx.fillStyle = '#2e4a5e';
      ctx.beginPath();
      ctx.moveTo(spireBase.x - w * 0.7, spireBase.y - h * 0.62);
      ctx.lineTo(spireBase.x, spireBase.y - h);
      ctx.lineTo(spireBase.x + w * 0.7, spireBase.y - h * 0.62);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawClouds(state, cam) {
    const cell = 460;
    const cx = Math.floor(state.x / cell);
    const cz = Math.floor(state.z / cell);
    const clouds = [];
    for (let ix = cx - 5; ix <= cx + 5; ix += 1) {
      for (let iz = cz - 5; iz <= cz + 5; iz += 1) {
        if (hash2(ix, iz + 41) > 0.38) continue;
        const x = ix * cell + hash2(ix, iz + 42) * 380;
        const z = iz * cell + hash2(ix + 42, iz) * 380;
        const y = 640 + hash2(ix, iz + 43) * 300;
        const ahead = (x - state.x) * cam.sinH + (z - state.z) * cam.cosH;
        if (ahead < 60) continue;
        clouds.push({ x, y, z, size: 150 + hash2(ix, iz + 44) * 190, seed: ix * 7 + iz });
      }
    }
    clouds.sort((a, b) => Math.hypot(b.x - state.x, b.z - state.z) - Math.hypot(a.x - state.x, a.z - state.z));
    for (const cloud of clouds) {
      const p = cam.project(cloud.x, cloud.y, cloud.z);
      if (!p) continue;
      const w = cloud.size * p.scale;
      if (w < 24 || p.x < -w || p.x > VIEW.width + w) continue;
      for (let puff = 0; puff < 5; puff += 1) {
        const off = (puff - 2) * w * 0.26;
        const lift = Math.sin(puff * 1.9 + cloud.seed) * w * 0.045;
        const grad = ctx.createRadialGradient(p.x + off, p.y + lift, 2, p.x + off, p.y + lift, w * 0.3);
        grad.addColorStop(0, 'rgba(255,240,230,0.26)');
        grad.addColorStop(0.7, 'rgba(226,232,246,0.11)');
        grad.addColorStop(1, 'rgba(226,232,246,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(p.x + off, p.y + lift, w * 0.3, w * 0.115, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function ringPath(cam, ring, radiusScale = 1) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 44; i += 1) {
      const a = (i / 44) * Math.PI * 2;
      const p = cam.project(
        ring.x + Math.cos(a) * ring.radius * radiusScale,
        ring.y + Math.sin(a) * ring.radius * radiusScale,
        ring.z,
      );
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
  }

  function drawRings(state, cam, time) {
    const next = nextRing(state);
    for (let i = state.rings.length - 1; i >= 0; i -= 1) {
      const ring = state.rings[i];
      if (ring.taken) continue;
      const centre = cam.project(ring.x, ring.y, ring.z);
      if (!centre) continue;
      const isNext = ring === next;
      const pulse = isNext ? 1 + Math.sin(time * 3.4) * 0.035 : 1;
      if (isNext) {
        const ground = cam.project(ring.x, terrainHeight(ring.x, ring.z), ring.z);
        if (ground) {
          const beam = ctx.createLinearGradient(0, centre.y, 0, ground.y);
          beam.addColorStop(0, 'rgba(94,242,192,0.30)');
          beam.addColorStop(1, 'rgba(94,242,192,0)');
          ctx.strokeStyle = beam;
          ctx.lineWidth = Math.max(centre.scale * 7, 2);
          ctx.beginPath();
          ctx.moveTo(centre.x, centre.y);
          ctx.lineTo(ground.x, ground.y);
          ctx.stroke();
        }
      }
      ctx.save();
      ctx.shadowColor = isNext ? PALETTE.mint : 'rgba(99,216,255,0.7)';
      ctx.shadowBlur = isNext ? 26 : 10;
      ringPath(cam, ring, pulse);
      ctx.strokeStyle = isNext ? '#7dffd4' : 'rgba(140,220,255,0.55)';
      ctx.lineWidth = clamp(centre.scale * (isNext ? 4.4 : 2.8), 1.6, 10);
      ctx.stroke();
      ringPath(cam, ring, pulse * 0.9);
      ctx.strokeStyle = isNext ? 'rgba(255,209,102,0.95)' : 'rgba(255,209,102,0.35)';
      ctx.lineWidth = clamp(centre.scale * 1.7, 1, 5);
      ctx.stroke();
      ctx.restore();
      if (isNext && centre.scale > 0.05) {
        text(`${Math.round(distanceToRing(state))} m`, centre.x, centre.y - ring.radius * centre.scale - 18,
          17, PALETTE.mint, 'center', 800);
      }
    }
  }

  function drawRiver(state, cam) {
    // A smooth ribbon of water over the valley floor, far bank first.
    const segments = [];
    for (let z = Math.floor((state.z - 500) / 70) * 70; z < state.z + 3200; z += 70) {
      segments.push(z);
    }
    for (let i = segments.length - 2; i >= 0; i -= 1) {
      const z1 = segments[i];
      const z2 = segments[i + 1];
      const midX = riverX((z1 + z2) / 2);
      const ahead = (midX - state.x) * cam.sinH + ((z1 + z2) / 2 - state.z) * cam.cosH;
      if (ahead < 190) continue;
      if (Math.abs(midX) < 70 && z2 > RUNWAY.zStart - 80 && z1 < RUNWAY.zEnd + 80) continue;
      const points = [
        cam.project(riverX(z1) - 17, 42.5, z1),
        cam.project(riverX(z1) + 17, 42.5, z1),
        cam.project(riverX(z2) + 17, 42.5, z2),
        cam.project(riverX(z2) - 17, 42.5, z2),
      ];
      if (points.some((p) => !p)) continue;
      const dist = Math.abs(z1 - state.z);
      ctx.beginPath();
      points.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.save();
      ctx.globalAlpha = clamp((ahead - 190) / 320, 0, 1);
      ctx.fillStyle = mix('#2f7ea6', '#8ba3c2', clamp(dist / 3200, 0, 0.7));
      ctx.fill();
      ctx.restore();
    }
  }

  function drawRunway(state, cam, time) {
    const half = RUNWAY.width / 2;
    const thresholdDist = Math.hypot(state.x - RUNWAY.x, state.z - RUNWAY.zStart);
    ctx.save();
    ctx.globalAlpha = clamp(1.05 - thresholdDist / 1300, 0.12, 1);
    const corners = [
      [RUNWAY.x - half, RUNWAY.zStart], [RUNWAY.x + half, RUNWAY.zStart],
      [RUNWAY.x + half, RUNWAY.zEnd], [RUNWAY.x - half, RUNWAY.zEnd],
    ].map(([x, z]) => cam.project(x, RUNWAY.elevation + 0.4, z));
    if (corners.some((p) => !p)) { ctx.restore(); return; }
    ctx.beginPath();
    corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = '#333b47';
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,246,255,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const line = (x1, z1, x2, z2, colour, width) => {
      const a = cam.project(x1, RUNWAY.elevation + 0.7, z1);
      const b = cam.project(x2, RUNWAY.elevation + 0.7, z2);
      if (!a || !b) return;
      ctx.strokeStyle = colour;
      ctx.lineWidth = clamp(width * a.scale, 1, 9);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    // Threshold piano keys and centreline dashes.
    for (let i = -3; i <= 3; i += 1) {
      if (i === 0) continue;
      line(RUNWAY.x + i * 6.4, RUNWAY.zStart + 14, RUNWAY.x + i * 6.4, RUNWAY.zStart + 74, '#eef4fb', 3.4);
    }
    for (let z = RUNWAY.zStart + 120; z < RUNWAY.zEnd - 60; z += 92) {
      line(RUNWAY.x, z, RUNWAY.x, z + 46, 'rgba(238,244,251,0.92)', 2.6);
    }
    // Edge lights and approach strobes running south from the threshold.
    for (let z = RUNWAY.zStart; z <= RUNWAY.zEnd; z += 80) {
      for (const side of [-1, 1]) {
        const p = cam.project(RUNWAY.x + side * (half + 4), RUNWAY.elevation + 1.6, z);
        if (!p) continue;
        ctx.fillStyle = '#ffd98a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(p.scale * 1.5, 1.2, 4.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 1; i <= 6; i += 1) {
      const z = RUNWAY.zStart - i * 62;
      const p = cam.project(RUNWAY.x, terrainHeight(RUNWAY.x, z) + 2.4, z);
      if (!p) continue;
      const chase = (Math.floor(time * 5) + i) % 6 === 0;
      ctx.fillStyle = chase ? '#ffffff' : 'rgba(255,214,130,0.75)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * (chase ? 2.6 : 1.5), 1.2, 6), 0, Math.PI * 2);
      ctx.fill();
    }
    const numbers = cam.project(RUNWAY.x, RUNWAY.elevation + 1, RUNWAY.zStart + 118);
    if (numbers && numbers.scale > 0.12) {
      text('36', numbers.x, numbers.y, clamp(34 * numbers.scale, 10, 54), 'rgba(238,244,251,0.92)', 'center', 900);
    }
    ctx.restore();
  }

  function drawDropZone(state, cam, time) {
    if (!state.mission.drop) return;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 40; i += 1) {
      const a = (i / 40) * Math.PI * 2;
      const x = DROP_TARGET.x + Math.cos(a) * DROP_TARGET.radius;
      const z = DROP_TARGET.z + Math.sin(a) * DROP_TARGET.radius;
      const p = cam.project(x, terrainHeight(x, z) + 2, z);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = `rgba(255,180,84,${0.65 + Math.sin(time * 3) * 0.3})`;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    const beacon = cam.project(DROP_TARGET.x, terrainHeight(DROP_TARGET.x, DROP_TARGET.z) + 2, DROP_TARGET.z);
    const top = cam.project(DROP_TARGET.x, terrainHeight(DROP_TARGET.x, DROP_TARGET.z) + 190, DROP_TARGET.z);
    if (beacon && top) {
      const beam = ctx.createLinearGradient(0, top.y, 0, beacon.y);
      beam.addColorStop(0, 'rgba(255,180,84,0)');
      beam.addColorStop(1, 'rgba(255,180,84,0.4)');
      ctx.strokeStyle = beam;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(beacon.x, beacon.y);
      ctx.stroke();
    }
    // Predicted impact point if the crate goes now, so the drop is a skill
    // of timing rather than a guess.
    if (state.crates > 0 && !state.crate) {
      let px = state.x;
      let py = state.y - 4;
      let pz = state.z;
      let vy = state.vertical * 0.5;
      const vx = Math.sin(state.heading) * state.speed * 0.82;
      const vz = Math.cos(state.heading) * state.speed * 0.82;
      for (let i = 0; i < 220 && py > terrainHeight(px, pz) + 2; i += 1) {
        vy -= 26 * 0.05;
        px += vx * 0.05;
        pz += vz * 0.05;
        py += vy * 0.05;
      }
      const impact = cam.project(px, terrainHeight(px, pz) + 3, pz);
      if (impact) {
        const onTarget = Math.hypot(px - DROP_TARGET.x, pz - DROP_TARGET.z) < DROP_TARGET.radius;
        ctx.strokeStyle = onTarget ? PALETTE.mint : 'rgba(255,240,220,0.9)';
        ctx.lineWidth = 3;
        const s = clamp(9 * impact.scale, 7, 26);
        ctx.beginPath();
        ctx.moveTo(impact.x - s, impact.y - s * 0.55);
        ctx.lineTo(impact.x + s, impact.y + s * 0.55);
        ctx.moveTo(impact.x + s, impact.y - s * 0.55);
        ctx.lineTo(impact.x - s, impact.y + s * 0.55);
        ctx.stroke();
        text('DROP', impact.x, impact.y - s - 12, 13, onTarget ? PALETTE.mint : PALETTE.text, 'center', 900);
      }
    }
    const crate = state.crate;
    if (crate) {
      const p = cam.project(crate.x, crate.y, crate.z);
      if (p) {
        const s = clamp(11 * p.scale, 4, 34);
        if (!crate.landed) {
          ctx.strokeStyle = 'rgba(255,240,220,0.9)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y - s * 1.25, s * 1.05, Math.PI, 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(p.x - s * 1.05, p.y - s * 1.25);
          ctx.lineTo(p.x, p.y - s * 0.4);
          ctx.lineTo(p.x + s * 1.05, p.y - s * 1.25);
          ctx.stroke();
        }
        ctx.fillStyle = '#b07a3f';
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 0.82);
        ctx.strokeStyle = '#7c5226';
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s * 0.82);
        ctx.beginPath();
        ctx.moveTo(p.x - s / 2, p.y - s / 2);
        ctx.lineTo(p.x + s / 2, p.y + s * 0.32);
        ctx.moveTo(p.x + s / 2, p.y - s / 2);
        ctx.lineTo(p.x - s / 2, p.y + s * 0.32);
        ctx.stroke();
      }
    }
  }

  function drawTrail(state, cam) {
    if (state.trail.length < 4) return;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      let started = false;
      state.trail.forEach((point, i) => {
        const rx = Math.cos(state.heading) * side * 7.4;
        const rz = -Math.sin(state.heading) * side * 7.4;
        const p = cam.project(point.x + rx, point.y - 0.4, point.z + rz);
        if (!p) { started = false; return; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
        void i;
      });
      ctx.strokeStyle = 'rgba(240,248,255,0.20)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  // --- the aeroplane ------------------------------------------------------------
  function drawPlane(state, cam, time, offsetX = 0) {
    // Ground shadow first, so height above the valley reads at a glance.
    const groundY = terrainHeight(state.x, state.z);
    const clearance = state.y - groundY;
    if (clearance < 320) {
      const shadow = cam.project(state.x + 14, groundY + 1.2, state.z + 8);
      if (shadow) {
        ctx.fillStyle = `rgba(10,24,30,${clamp(0.34 - clearance / 1100, 0.05, 0.3)})`;
        ctx.beginPath();
        ctx.ellipse(shadow.x, shadow.y, clamp(15 * shadow.scale, 6, 90),
          clamp(4.4 * shadow.scale, 2, 26), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const cx = VIEW.width / 2 + offsetX;
    const cy = VIEW.height * 0.635 - state.pitch * 64;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.bank * 0.58);
    ctx.scale(1.06, 0.84);
    const bob = Math.sin(time * 7.3) * 1.6 + (state.stalled ? Math.sin(time * 31) * 3 : 0);
    ctx.translate(0, bob);

    // Propeller disc, seen past the nose.
    ctx.fillStyle = 'rgba(220,235,250,0.13)';
    ctx.beginPath();
    ctx.ellipse(0, -46, 58, 64, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,242,252,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const propAngle = time * (16 + state.throttle * 46);
    ctx.strokeStyle = 'rgba(40,48,60,0.55)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let blade = 0; blade < 3; blade += 1) {
      const a = propAngle + (blade * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.lineTo(Math.cos(a) * 54, -46 + Math.sin(a) * 60);
      ctx.stroke();
    }

    // Wings, with ailerons deflecting against the bank.
    for (const side of [-1, 1]) {
      const wingGrad = ctx.createLinearGradient(0, -18, side * 205, 34);
      wingGrad.addColorStop(0, '#f3e9d2');
      wingGrad.addColorStop(0.55, '#d8c9a4');
      wingGrad.addColorStop(1, '#1f6f74');
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(side * 16, -22);
      ctx.lineTo(side * 196, 2);
      ctx.quadraticCurveTo(side * 214, 8, side * 208, 20);
      ctx.lineTo(side * 188, 30);
      ctx.lineTo(side * 22, 26);
      ctx.quadraticCurveTo(side * 8, 2, side * 16, -22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(70,58,38,0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Aileron hinge line, deflected.
      const deflect = state.bank * side * 9;
      ctx.strokeStyle = 'rgba(60,50,34,0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(side * 118, 14 + deflect * 0.4);
      ctx.lineTo(side * 190, 24 + deflect);
      ctx.stroke();
      // Roundel-ish rescue stripe near the tip.
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.ellipse(side * 168, 13, 17, 6.5, side * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f6f1e2';
      ctx.beginPath();
      ctx.ellipse(side * 168, 13, 8, 3.4, side * 0.1, 0, Math.PI * 2);
      ctx.fill();
      // Navigation lights: red to port, green to starboard.
      const light = side < 0 ? '#ff4b4b' : '#39ff8e';
      ctx.save();
      ctx.shadowColor = light;
      ctx.shadowBlur = 16;
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.arc(side * 207, 14, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Tailplane.
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#e6d9ba';
      ctx.beginPath();
      ctx.moveTo(side * 8, 58);
      ctx.lineTo(side * 76, 70);
      ctx.lineTo(side * 72, 82);
      ctx.lineTo(side * 10, 76);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(70,58,38,0.35)';
      ctx.stroke();
    }

    // Fuselage: cream over teal, tapering to the tail.
    const bodyGrad = ctx.createLinearGradient(-34, 0, 34, 0);
    bodyGrad.addColorStop(0, '#b9a67f');
    bodyGrad.addColorStop(0.32, '#f6edd6');
    bodyGrad.addColorStop(0.62, '#efe2c4');
    bodyGrad.addColorStop(1, '#a68f66');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -72);
    ctx.quadraticCurveTo(30, -58, 33, -18);
    ctx.quadraticCurveTo(34, 30, 20, 66);
    ctx.quadraticCurveTo(10, 86, 0, 88);
    ctx.quadraticCurveTo(-10, 86, -20, 66);
    ctx.quadraticCurveTo(-34, 30, -33, -18);
    ctx.quadraticCurveTo(-30, -58, 0, -72);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,64,40,0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Teal cheatline sweeping to the tail.
    ctx.fillStyle = '#1f6f74';
    ctx.beginPath();
    ctx.moveTo(-32, 8);
    ctx.quadraticCurveTo(0, 22, 32, 8);
    ctx.quadraticCurveTo(28, 34, 18, 62);
    ctx.quadraticCurveTo(0, 50, -18, 62);
    ctx.quadraticCurveTo(-28, 34, -32, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.fillRect(-31, 2, 62, 5);

    // Canopy glass with a dawn glint.
    const glass = ctx.createLinearGradient(-18, -58, 20, -6);
    glass.addColorStop(0, '#bfe6ff');
    glass.addColorStop(0.45, '#2d5a7a');
    glass.addColorStop(1, '#142c44');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -34, 19, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,248,255,0.65)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-7, -48, 5.5, 13, 0.35, 0, Math.PI * 2);
    ctx.fill();
    // Pilot's helmet, just visible.
    ctx.fillStyle = '#f2f0e6';
    ctx.beginPath();
    ctx.arc(0, -30, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.fillRect(-8.5, -34, 17, 4);

    // Fin and rudder, kicked over in the turn.
    ctx.fillStyle = '#1f6f74';
    ctx.beginPath();
    ctx.moveTo(-4, 34);
    ctx.quadraticCurveTo(-6, -2, 2, -14);
    ctx.quadraticCurveTo(13, -8, 15, 30);
    ctx.quadraticCurveTo(8, 58, 2, 72);
    ctx.quadraticCurveTo(-4, 56, -4, 34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffb454';
    ctx.beginPath();
    ctx.moveTo(-3, 6);
    ctx.quadraticCurveTo(5, 2, 13, 8);
    ctx.lineTo(14, 24);
    ctx.quadraticCurveTo(5, 18, -3, 22);
    ctx.closePath();
    ctx.fill();
    const rudderKick = clamp(state.bank, -1, 1) * 7;
    ctx.strokeStyle = 'rgba(10,40,44,0.6)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(10, 18);
    ctx.lineTo(10 + rudderKick, 66);
    ctx.stroke();
    text('AR-1', 4, 44, 11, '#f6edd6', 'center', 900);

    // Gear legs and wheels when she is dressed for landing.
    if (state.gear) {
      for (const side of [-1, 1]) {
        ctx.strokeStyle = '#39424e';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(side * 20, 30);
        ctx.lineTo(side * 34, 66);
        ctx.stroke();
        ctx.fillStyle = '#20262e';
        ctx.beginPath();
        ctx.ellipse(side * 36, 74, 8, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c8cfd8';
        ctx.beginPath();
        ctx.arc(side * 36, 74, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Exhaust puffs and the tail strobe.
    for (let i = 0; i < 5; i += 1) {
      const age = ((time * 2.6 + i / 5) % 1);
      ctx.fillStyle = `rgba(235,240,246,${0.20 * (1 - age)})`;
      ctx.beginPath();
      ctx.arc(24 + age * 26, 40 + age * 34, 4 + age * 11, 0, Math.PI * 2);
      ctx.fill();
    }
    if (Math.floor(time * 1.6) % 2 === 0) {
      ctx.save();
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 88, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawCockpit(state, time) {
    // Cowling and prop arc.
    ctx.fillStyle = 'rgba(220,235,250,0.10)';
    ctx.beginPath();
    ctx.ellipse(VIEW.width / 2, VIEW.height * 0.72, 240, 250, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    const nose = ctx.createLinearGradient(0, VIEW.height * 0.62, 0, VIEW.height);
    nose.addColorStop(0, '#e9dcbc');
    nose.addColorStop(1, '#8f7c58');
    ctx.fillStyle = nose;
    ctx.beginPath();
    ctx.moveTo(VIEW.width / 2 - 190, VIEW.height);
    ctx.quadraticCurveTo(VIEW.width / 2 - 120, VIEW.height * 0.66, VIEW.width / 2, VIEW.height * 0.645);
    ctx.quadraticCurveTo(VIEW.width / 2 + 120, VIEW.height * 0.66, VIEW.width / 2 + 190, VIEW.height);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1f6f74';
    ctx.fillRect(VIEW.width / 2 - 8, VIEW.height * 0.66, 16, VIEW.height * 0.34);
    void time;
    void state;
  }

  // --- instruments ---------------------------------------------------------------
  function drawCompass(state) {
    const cx = VIEW.width / 2;
    const y = 34;
    panel(cx - 230, 12, 460, 46, 12);
    const deg = headingDeg(state.heading);
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    const firstTick = Math.floor((deg - 60) / 5) * 5;
    for (let tick = firstTick; tick <= deg + 60; tick += 5) {
      const d = tick - deg;
      const value = ((tick % 360) + 360) % 360;
      const x = cx + d * 3.55;
      const major = value % 45 === 0;
      ctx.strokeStyle = major ? PALETTE.gold : 'rgba(200,226,248,0.55)';
      ctx.lineWidth = major ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y + 12);
      ctx.lineTo(x, y + (major ? 0 : 6));
      ctx.stroke();
      if (names[value]) text(names[value], x, y - 12, 17, PALETTE.gold, 'center', 900);
      else if (value % 30 === 0) text(String(value / 10).padStart(2, '0'), x, y - 12, 13, PALETTE.dim, 'center', 700);
    }
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.moveTo(cx - 8, 8);
    ctx.lineTo(cx + 8, 8);
    ctx.lineTo(cx, 20);
    ctx.closePath();
    ctx.fill();
    panel(cx - 34, 58, 68, 30, 8);
    text(`${String(deg).padStart(3, '0')}°`, cx, 74, 19, PALETTE.text, 'center', 900);
  }

  function drawTape(x, label, value, unit, step, colour, warn) {
    const cy = VIEW.height / 2 + 42;
    panel(x - 44, cy - 168, 88, 336, 14);
    text(label, x, cy - 146, 14, PALETTE.dim, 'center', 800);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x - 40, cy - 128, 80, 256, 10);
    ctx.clip();
    const base = Math.round(value / step) * step;
    for (let i = -7; i <= 7; i += 1) {
      const v = base + i * step;
      if (v < 0) continue;
      const y = cy - (v - value) * (128 / (step * 3.4));
      ctx.strokeStyle = 'rgba(200,226,248,0.6)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - 34, y);
      ctx.lineTo(x - 18, y);
      ctx.stroke();
      text(String(v), x + 12, y, 15, PALETTE.text, 'center', 700);
    }
    ctx.restore();
    panel(x - 42, cy - 21, 84, 42, 9);
    text(String(Math.round(value)), x, cy - 3, 25, warn ? PALETTE.coral : colour, 'center', 900);
    text(unit, x, cy + 14, 11, PALETTE.dim, 'center', 800);
  }

  function drawAttitude(state, x, y, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(x, y);
    ctx.rotate(-state.bank);
    const pitchPx = clamp(state.pitch * r * 1.7, -r, r);
    const skyGrad = ctx.createLinearGradient(0, -r, 0, r);
    skyGrad.addColorStop(0, '#3d7ab8');
    skyGrad.addColorStop(0.5, '#9fc6e8');
    skyGrad.addColorStop(0.52, '#8a6a44');
    skyGrad.addColorStop(1, '#5d4630');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 3);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 1.5, pitchPx);
    ctx.lineTo(r * 1.5, pitchPx);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    for (const rung of [-20, -10, 10, 20]) {
      const ry = pitchPx - rung * r / 34;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, ry);
      ctx.lineTo(r * 0.34, ry);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(180,220,250,0.8)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    // Fixed aircraft symbol.
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.62, y);
    ctx.lineTo(x - r * 0.2, y);
    ctx.lineTo(x - r * 0.2, y + r * 0.14);
    ctx.moveTo(x + r * 0.62, y);
    ctx.lineTo(x + r * 0.2, y);
    ctx.lineTo(x + r * 0.2, y + r * 0.14);
    ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.arc(x, y, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBar(x, y, w, label, value, colour) {
    text(label, x, y, 12.5, PALETTE.dim, 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.beginPath();
    ctx.roundRect(x + 52, y - 6, w, 12, 6);
    ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(x + 52, y - 6, Math.max(w * clamp(value, 0, 1), value > 0 ? 8 : 0), 12, 6);
    ctx.fill();
  }

  function drawInstrumentCluster(state) {
    const x = VIEW.width / 2 - 252;
    const y = VIEW.height - 118;
    panel(x, y, 504, 104, 16);
    drawAttitude(state, x + 62, y + 52, 42);
    drawBar(x + 122, y + 26, 128, 'THR', state.throttle, PALETTE.amber);
    drawBar(x + 122, y + 52, 128, 'FUEL', state.fuel / 100, state.fuel < 22 ? PALETTE.coral : PALETTE.mint);
    drawBar(x + 122, y + 78, 128, 'HULL', state.hull / 100, state.hull < 40 ? PALETTE.coral : PALETTE.cyan);
    // Gear lamps.
    text('GEAR', x + 352, y + 26, 12.5, PALETTE.dim, 'left', 800);
    for (let i = 0; i < 3; i += 1) {
      ctx.save();
      if (state.gear) { ctx.shadowColor = '#39ff8e'; ctx.shadowBlur = 10; }
      ctx.fillStyle = state.gear ? '#39ff8e' : 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(x + 408 + i * 24, y + 26, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    text(state.gear ? 'DOWN' : 'UP — G', x + 352, y + 48, 13, state.gear ? PALETTE.mint : PALETTE.dim, 'left', 800);
    // Wind readout with a sideways arrow.
    const windKt = Math.round(Math.abs(state.wind) * 1.94);
    text('WIND', x + 352, y + 74, 12.5, PALETTE.dim, 'left', 800);
    text(`${windKt} kt ${state.wind >= 0 ? '→' : '←'}`, x + 408, y + 74, 15,
      windKt > 12 ? PALETTE.amber : PALETTE.text, 'left', 800);
    if (state.boosting) text('BOOST', x + 352, y + 94, 12, PALETTE.gold, 'left', 900);
    if (state.braking) text('BRAKE', x + 420, y + 94, 12, PALETTE.coral, 'left', 900);
  }

  function drawMinimap(state) {
    const x = VIEW.width - 308;
    const y = 76;
    const w = 168;
    const h = 196;
    panel(x, y, w, h, 14);
    text('VALLEY', x + w / 2, y + 17, 12.5, PALETTE.dim, 'center', 800);
    const mapX = (wx) => x + w / 2 + wx * 0.052;
    const mapY = (wz) => y + h - 16 - (wz + 700) * 0.041;
    // River.
    ctx.strokeStyle = 'rgba(99,216,255,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let z = -700; z <= 3600; z += 160) {
      const px = mapX(riverX(z));
      const py = mapY(z);
      if (z === -700) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    // Runway and village.
    ctx.fillStyle = '#e8eef6';
    ctx.fillRect(mapX(RUNWAY.x) - 3, mapY(RUNWAY.zEnd), 6, mapY(RUNWAY.zStart) - mapY(RUNWAY.zEnd));
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(mapX(VILLAGE.x), mapY(VILLAGE.z), 4.4, 0, Math.PI * 2);
    ctx.fill();
    if (state.mission.drop) {
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(mapX(DROP_TARGET.x), mapY(DROP_TARGET.z), 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const ring of state.rings) {
      ctx.fillStyle = ring.taken ? 'rgba(94,242,192,0.35)' : PALETTE.mint;
      ctx.beginPath();
      ctx.arc(mapX(ring.x), mapY(ring.z), ring === nextRing(state) ? 5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // The plane, as a heading triangle.
    ctx.save();
    ctx.translate(mapX(state.x), mapY(state.z));
    ctx.rotate(state.heading);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.4, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.4, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text('N ↑', x + w - 24, y + 17, 12, PALETTE.gold, 'center', 900);
  }

  function objectiveText(state) {
    if (state.mission.drop && state.crates > 0 && state.z > 1120 && state.z < 1850) {
      return 'Drop the crate on the village beacon (Space)';
    }
    const ring = nextRing(state);
    if (ring) {
      return ring.final ? 'Land north on runway 36 — gear down'
        : `Ring ${state.ringIndex + 1} of ${state.rings.length} · ${Math.round(distanceToRing(state))} m`;
    }
    if (state.mission.drop && state.crates > 0) return 'Drop the crate on the village beacon (Space)';
    return 'Land north on runway 36';
  }

  function drawMissionCard(state) {
    panel(22, 76, 300, 104, 14);
    text(state.mission.name.toUpperCase(), 40, 98, 16, PALETTE.gold, 'left', 900);
    text(objectiveText(state), 40, 124, 15.5, PALETTE.text, 'left', 700);
    const mins = Math.floor(state.time / 60);
    const secs = String(Math.floor(state.time % 60)).padStart(2, '0');
    text(`TIME ${mins}:${secs}`, 40, 152, 14, PALETTE.dim, 'left', 800);
    // Ring pips.
    state.rings.forEach((ring, i) => {
      ctx.fillStyle = ring.taken ? PALETTE.mint
        : ring === nextRing(state) ? PALETTE.gold : 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(150 + i * 19, 152, 6, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawTargetMarker(state, cam) {
    const ring = nextRing(state);
    const target = ring || (state.mission.drop && state.crates > 0
      ? { x: DROP_TARGET.x, y: terrainHeight(DROP_TARGET.x, DROP_TARGET.z) + 30, z: DROP_TARGET.z }
      : { x: RUNWAY.x, y: RUNWAY.elevation + 26, z: RUNWAY.zStart + 200 });
    const p = cam.project(target.x, target.y, target.z);
    const behind = !p;
    const rel = wrapAngle(Math.atan2(target.x - state.x, target.z - state.z) - state.heading);
    const mx = behind ? VIEW.width / 2 + Math.sign(rel || 1) * 430
      : clamp(p.x, 90, VIEW.width - 90);
    const my = behind ? VIEW.height / 2 : clamp(p.y, 120, VIEW.height - 190);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = PALETTE.mint;
    ctx.lineWidth = 2.6;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    const dist = Math.round(Math.hypot(target.x - state.x, target.z - state.z));
    text(`${dist} m`, mx, my + 30, 14, PALETTE.mint, 'center', 800);
  }

  function drawHud(state, cam, time) {
    drawCompass(state);
    drawTape(74, 'SPEED', state.speed * 1.944, 'KNOTS', 20, PALETTE.cyan, state.stalled);
    drawTape(VIEW.width - 74, 'ALTITUDE', state.y * 3.281, 'FEET', 500, PALETTE.text, false);
    drawMissionCard(state);
    drawMinimap(state);
    drawInstrumentCluster(state);
    drawTargetMarker(state, cam);

    // Flight-path marker and a whisper of pitch ladder at screen centre.
    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2 - 26;
    ctx.strokeStyle = 'rgba(140,255,205,0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy);
    ctx.lineTo(cx - 15, cy);
    ctx.moveTo(cx + 15, cy);
    ctx.lineTo(cx + 34, cy);
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx, cy - 24);
    ctx.stroke();

    const clearance = state.y - terrainHeight(state.x, state.z);
    const warnings = [];
    if (state.stalled) warnings.push(['STALL', PALETTE.coral]);
    else if (clearance < 85 && state.vertical < -4) warnings.push(['TERRAIN', PALETTE.amber]);
    if (state.fuel < 18) warnings.push(['LOW FUEL', PALETTE.amber]);
    const ring = nextRing(state);
    if (ring && ring.final && !state.gear) warnings.push(['GEAR — PRESS G', PALETTE.amber]);
    warnings.forEach(([label, colour], i) => {
      if (Math.floor(time * 2.4) % 2 === 0 || label !== 'STALL') {
        panel(cx - 112, 104 + i * 44, 224, 38, 10);
        text(label, cx, 124 + i * 44, 19, colour, 'center', 900);
      }
    });

    if (state.messageTime > 0 && state.message) {
      const alpha = clamp(state.messageTime / 0.7, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      panel(cx - 300, VIEW.height - 176, 600, 42, 12);
      text(state.message, cx, VIEW.height - 154, 19, PALETTE.text, 'center', 800);
      ctx.restore();
    }
  }

  // --- screens ---------------------------------------------------------------------
  function drawTitle(state, missionIndex) {
    const shadeGrad = ctx.createLinearGradient(0, 0, VIEW.width * 0.72, 0);
    shadeGrad.addColorStop(0, 'rgba(6,16,30,0.78)');
    shadeGrad.addColorStop(0.62, 'rgba(6,16,30,0.34)');
    shadeGrad.addColorStop(1, 'rgba(6,16,30,0)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    text('DAWN RESCUE FLIGHT', 56, 92, 19, PALETTE.mint, 'left', 900);
    text('AURORA', 52, 152, 84, '#ffffff', 'left', 900);
    text('RIDGE', 52, 232, 84, PALETTE.gold, 'left', 900);
    text('Thread the aurora rings down a waking valley,', 56, 292, 21, PALETTE.text, 'left', 650);
    text('drop supplies to Kestrel village, and land her whole.', 56, 322, 21, PALETTE.text, 'left', 650);
    text('Throttle and turn discipline keep her flying. The ridge does the rest.', 56, 356, 16.5, PALETTE.dim, 'left', 600);

    // Mission cards.
    MISSIONS.forEach((mission, i) => {
      const x = 52 + i * 286;
      const y = VIEW.height - 196;
      const selected = i === missionIndex;
      ctx.save();
      if (selected) { ctx.shadowColor = 'rgba(94,242,192,0.55)'; ctx.shadowBlur = 22; }
      panel(x, y, 268, 132, 16);
      ctx.restore();
      if (selected) {
        ctx.strokeStyle = PALETTE.mint;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.roundRect(x, y, 268, 132, 16);
        ctx.stroke();
      }
      text(mission.name, x + 20, y + 30, 20, selected ? PALETTE.mint : PALETTE.text, 'left', 900);
      const words = mission.short.split(' ');
      let line = '';
      let ly = y + 60;
      for (const word of words) {
        if ((line + word).length > 30) {
          text(line.trim(), x + 20, ly, 15, PALETTE.dim, 'left', 600);
          line = '';
          ly += 21;
        }
        line += `${word} `;
      }
      text(line.trim(), x + 20, ly, 15, PALETTE.dim, 'left', 600);
      text(selected ? '▶ ENTER TO FLY' : `press ${i + 1}`, x + 20, y + 112, 14,
        selected ? PALETTE.gold : PALETTE.dim, 'left', 900);
    });

    // Controls, top right.
    panel(VIEW.width - 316, 52, 264, 318, 16);
    text('CONTROLS', VIEW.width - 292, 82, 16, PALETTE.gold, 'left', 900);
    CONTROLS.forEach(([key, action], i) => {
      const y = 112 + i * 21.5;
      text(key, VIEW.width - 292, y, 13.5, PALETTE.text, 'left', 800);
      text(action, VIEW.width - 172, y, 13.5, PALETTE.dim, 'left', 600);
    });
    void state;
  }

  function drawDebrief(state) {
    ctx.fillStyle = 'rgba(6,16,30,0.42)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const x = VIEW.width / 2 - 330;
    const y = 92;
    panel(x, y, 660, 520, 22);
    text(state.crashed ? 'SORTIE LOST' : 'SORTIE COMPLETE', x + 44, y + 52, 19,
      state.crashed ? PALETTE.coral : PALETTE.mint, 'left', 900);
    text(state.mission.name, x + 44, y + 92, 34, '#ffffff', 'left', 900);
    text(state.crashed ? 'She is down in the pines — the valley keeps her.'
      : (state.landed ? state.landed.label : ''), x + 44, y + 128, 17, PALETTE.dim, 'left', 650);

    // Grade medallion.
    const gx = x + 552;
    const gy = y + 96;
    ctx.save();
    ctx.shadowColor = 'rgba(255,209,102,0.6)';
    ctx.shadowBlur = 26;
    ctx.fillStyle = state.crashed ? '#5a3a3a' : '#8a6a1f';
    ctx.beginPath();
    ctx.arc(gx, gy, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(gx, gy, 52, 0, Math.PI * 2);
    ctx.stroke();
    text(state.grade || '—', gx, gy + 2, 54, '#fff6dd', 'center', 900);
    text('GRADE', gx, gy + 72, 12, PALETTE.dim, 'center', 800);

    let ry = y + 196;
    for (const [label, detail, points] of state.breakdown || []) {
      text(label, x + 44, ry, 17, PALETTE.text, 'left', 700);
      text(detail, x + 300, ry, 15, PALETTE.dim, 'left', 600);
      text(`+${points}`, x + 616, ry, 17, PALETTE.mint, 'right', 900);
      ctx.strokeStyle = 'rgba(160,205,240,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 44, ry + 17);
      ctx.lineTo(x + 616, ry + 17);
      ctx.stroke();
      ry += 42;
    }
    text('TOTAL', x + 44, ry + 16, 20, PALETTE.gold, 'left', 900);
    text(String(state.score), x + 616, ry + 16, 30, '#ffffff', 'right', 900);
    text('ENTER — fly again      1 / 2 / 3 — choose sortie', VIEW.width / 2, y + 484, 16,
      PALETTE.dim, 'center', 800);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6,16,30,0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    panel(VIEW.width / 2 - 210, VIEW.height / 2 - 84, 420, 168, 20);
    text('PAUSED', VIEW.width / 2, VIEW.height / 2 - 34, 40, '#ffffff', 'center', 900);
    text('The dawn will wait. Press P to fly on.', VIEW.width / 2, VIEW.height / 2 + 14, 16, PALETTE.dim, 'center', 650);
    text('R — restart sortie', VIEW.width / 2, VIEW.height / 2 + 46, 15, PALETTE.gold, 'center', 800);
  }

  /** Paint one frame: the valley, the aeroplane, then the screen's furniture. */
  function draw(state, screen, options = {}) {
    const time = options.time || 0;
    const cockpit = options.camera === 'cockpit' && screen !== SCREEN_TITLE;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, VIEW.height);
    ctx.clip();

    const cam = makeCamera(state, cockpit);
    drawSky(state, cam, time);
    drawTerrain(state, cam);
    drawRiver(state, cam);
    drawRunway(state, cam, time);
    drawDropZone(state, cam, time);
    drawVillage(state, cam, time);
    drawPines(state, cam);
    drawRings(state, cam, time);
    drawClouds(state, cam);
    drawTrail(state, cam);
    if (cockpit) drawCockpit(state, time);
    else drawPlane(state, cam, time, screen === SCREEN_TITLE ? 168 : 0);

    if (screen === SCREEN_TITLE) drawTitle(state, options.missionIndex || 0);
    else if (screen === SCREEN_OVER) drawDebrief(state);
    else {
      drawHud(state, cam, time);
      if (screen === SCREEN_PAUSED) drawPaused();
    }
    ctx.restore();
  }

  return { draw };
}
