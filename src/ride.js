// Riding physics, tricks and score. Knows nothing about the screen or headset.
import { sample, rails, BOUND } from './park.js';

const G = 9.8, MAX_SPEED = 9;

export const TRICKS = {
  whip: { name: 'Tailwhip', time: 0.5, points: 300 },
  bar: { name: 'Barspin', time: 0.45, points: 200 },
  back: { name: 'Backflip', time: 0.7, points: 600 },
  front: { name: 'Front flip', time: 0.7, points: 600 },
  nohand: { name: 'No-hander', time: 0.5, points: 250 },
};

export function createRide(emit) {
  const s = {
    x: 0, y: 0, z: 10, vx: 0, vy: 0, vz: 0,
    heading: 0, // 0 = facing -z
    mode: 'ground', // ground | air | grind | bail
    airTime: 0, vert: null, trick: null, done: [], grindT: 0, rail: null, railDir: 1,
    bailTime: 0, takeoffHeading: 0, spin: 0, steer: 0, turnRate: 0, score: 0, best: 0, pending: 0, railCooldown: 0,
  };
  try { s.best = +localStorage.getItem('stuntpark-best') || 0; } catch {}

  const fwd = () => [-Math.sin(s.heading), -Math.cos(s.heading)];
  const speed = () => Math.hypot(s.vx, s.vy, s.vz);

  s.reset = (all) => {
    Object.assign(s, { x: 0, y: 0, z: 10, vx: 0, vy: 0, vz: 0, heading: 0, mode: 'ground', trick: null, done: [], vert: null, pending: 0, rail: null });
    if (all) s.score = 0;
  };

  function bank() {
    const tricks = s.done;
    if (tricks.length || s.pending >= 10) {
      const base = tricks.reduce((n, k) => n + TRICKS[k].points, 0) + Math.round(s.pending);
      const mult = Math.max(1, new Set(tricks).size);
      const total = base * mult;
      s.score += total;
      if (s.score > s.best) { s.best = s.score; try { localStorage.setItem('stuntpark-best', s.best); } catch {} }
      const names = tricks.map((k) => TRICKS[k].name).join(' + ') || 'Grind';
      emit('score', `${names}  +${total}${mult > 1 ? `  (x${mult})` : ''}`);
    }
    s.done = []; s.pending = 0;
  }

  function bail(why) {
    s.mode = 'bail'; s.bailTime = 1.4; s.trick = null; s.done = []; s.pending = 0; s.vert = null;
    emit('bail', why);
  }

  s.doTrick = (k) => {
    if (s.mode !== 'air' || s.trick) return false;
    if ((k === 'back' || k === 'front') && s.y + (s.vy > 0 ? s.vy * s.vy / 19.6 : 0) - sample(s.x, s.z).h < 1.4) return false;
    s.trick = { k, t: 0 };
    emit('trick', TRICKS[k].name);
    return true;
  };

  function takeOff() { s.mode = 'air'; s.airTime = 0; s.takeoffHeading = s.heading; s.spin = 0; }

  s.hop = (power = 1) => {
    if (s.mode !== 'ground' && s.mode !== 'grind') return;
    s.vy = Math.max(s.vy, 0) + 3 + 1.1 * power;
    s.y += 0.03;
    if (s.mode === 'grind') s.railCooldown = 0.35;
    takeOff(); s.rail = null;
    emit('hop');
  };

  // Change speed along the current direction of travel.
  function boost(amount) {
    const v = speed();
    if (v < 0.05) {
      if (amount <= 0) return;
      const [fx, fz] = fwd();
      s.vx += fx * amount; s.vz += fz * amount;
      return;
    }
    const n = Math.max(0, Math.min(MAX_SPEED, v + amount)) / v;
    s.vx *= n; s.vy *= n; s.vz *= n;
  }
  s.push = () => {
    if (s.mode !== 'ground') return;
    const [fx, fz] = fwd();
    // A push always drives you the way you face, even if you were rolling back.
    if (s.vx * fx + s.vz * fz < -0.5 && !s.slope) { s.vx = s.vz = 0; }
    boost(Math.max(0.3, 2.4 * (1 - speed() / 9)));
    emit('push');
  };

  function ground(dt, input) {
    const here = { ...sample(s.x, s.z) };
    const nl = Math.hypot(here.gx, 1, here.gz);
    const nx = -here.gx / nl, ny = 1 / nl, nz = -here.gz / nl;
    s.slope = Math.acos(ny) > 0.05;
    // Gravity along the surface.
    s.vx += G * ny * nx * dt;
    s.vy += (-G + G * ny * ny) * dt;
    s.vz += G * ny * nz * dt;
    // Wheels: velocity follows the scooter's direction, forwards or backwards.
    let [fx, fz] = fwd();
    let fy = here.gx * fx + here.gz * fz;
    const fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    const along = s.vx * fx + s.vy * fy + s.vz * fz;
    const grip = 1 - Math.exp(-9 * dt);
    s.vx += (fx * along - s.vx) * grip;
    s.vy += (fy * along - s.vy) * grip;
    s.vz += (fz * along - s.vz) * grip;
    boost(-(0.12 + (input.brake ? 6 : 0)) * dt);
    if (input.pump > 0) boost(input.pump * (s.slope ? 6 : 1.2) * dt);

    const x = s.x + s.vx * dt, z = s.z + s.vz * dt;
    const next = sample(x, z);

    // Flying out of a quarter pipe: go straight up and come back down into it.
    const f = here.f;
    if (f && f.lip !== null && here.u < f.lip) {
      const u = (x - f.x) * f.ux + (z - f.z) * f.uz;
      if (u >= f.lip && s.vy > 0) {
        const into = s.vx * f.ux + s.vz * f.uz;
        const up = Math.min(MAX_SPEED, speed());
        s.vx -= f.ux * (into + 0.45); s.vz -= f.uz * (into + 0.45);
        s.vy = up * 0.95;
        s.vert = f;
        takeOff();
        return;
      }
    }
    // Riding off the top of a slope: if the ground turns away from your path, you fly.
    const rise = here.gx * s.vx + here.gz * s.vz;
    const then = next.gx * s.vx + next.gz * s.vz;
    if (s.y > 0.15 && rise > 0.9 && then < rise * 0.3 && next.h - s.y < 0.2) {
      s.vy = rise;
      s.x = x; s.z = z; s.y = Math.max(next.h, s.y) + 0.01;
      takeOff();
      return;
    }
    if (next.h - s.y > 0.2) { // ran into the side of something
      if (speed() > 6) return bail('Crash!');
      s.vx *= -0.3; s.vz *= -0.3; s.vy = 0;
      return emit('bump');
    }
    const ballistic = s.y + s.vy * dt - G * dt * dt;
    s.x = x; s.z = z;
    if (next.h < ballistic - 0.012) { takeOff(); s.y = ballistic; return; }
    s.y = next.h;
    // Turn the velocity to follow the new slope without gaining or losing speed.
    const before = speed();
    s.vy = next.gx * s.vx + next.gz * s.vz;
    const after = speed();
    if (after > 1e-4) { const k = before / after; s.vx *= k; s.vy *= k; s.vz *= k; }
  }

  function air(dt, input) {
    s.airTime += dt;
    s.vy -= G * dt;
    const x = s.x + s.vx * dt, z = s.z + s.vz * dt, y = s.y + s.vy * dt;
    // You only turn when you turn the bar. Once you start, it helps you finish the 180.
    if (Math.abs(input.steer) > 0.3) s.spin += input.steer * 5.2 * dt;
    else if (Math.abs(s.spin) > 0.6) {
      const goal = Math.sign(s.spin) * Math.PI * Math.max(1, Math.round(Math.abs(s.spin) / Math.PI));
      s.spin += Math.max(-4.5 * dt, Math.min(4.5 * dt, goal - s.spin));
    }
    s.heading = s.takeoffHeading + s.spin;
    if (s.trick) {
      s.trick.t += dt / TRICKS[s.trick.k].time;
      if (s.trick.t >= 1) { s.done.push(s.trick.k); s.trick = null; }
    }
    if (s.vy <= 0 && s.railCooldown <= 0 && tryGrind(x, y, z)) return;
    const next = sample(x, z);
    if (y <= next.h) {
      if (next.h - s.y > 0.3) { // hit a wall in the air: slide down it
        s.vx *= -0.2; s.vz *= -0.2; s.y = y;
        return;
      }
      return land(x, z, next);
    }
    s.x = x; s.y = y; s.z = z;
  }

  function land(x, z, surf) {
    s.x = x; s.z = z; s.y = surf.h; s.vert = null;
    if (s.trick && s.trick.t < 0.8) return bail(`${TRICKS[s.trick.k].name} not finished`);
    if (s.trick) { s.done.push(s.trick.k); s.trick = null; }
    const halves = Math.round(s.spin / Math.PI);
    if (Math.abs(s.spin - halves * Math.PI) > 1.05) return bail('Landed sideways');
    s.heading = s.takeoffHeading + halves * Math.PI;
    if (halves) {
      const deg = Math.abs(halves) * 180;
      s.done.push(`spin${deg}`);
      TRICKS[`spin${deg}`] = { name: `${deg}`, points: Math.abs(halves) * 200 };
    }
    s.spin = 0;
    // Keep only the speed that runs along the surface.
    const nl = Math.hypot(surf.gx, 1, surf.gz);
    const nx = -surf.gx / nl, ny = 1 / nl, nz = -surf.gz / nl;
    const dot = s.vx * nx + s.vy * ny + s.vz * nz;
    s.vx -= nx * dot; s.vy -= ny * dot; s.vz -= nz * dot;
    s.mode = 'ground';
    if (s.airTime > 0.25) { emit('land'); if (s.done.length) s.pending += s.airTime * 100; }
    bank();
  }

  function tryGrind(x, y, z) {
    for (const r of rails) {
      const dx = r.b.x - r.a.x, dy = r.b.y - r.a.y, dz = r.b.z - r.a.z;
      const len2 = dx * dx + dz * dz;
      const t = ((x - r.a.x) * dx + (z - r.a.z) * dz) / len2;
      if (t < 0 || t > 1) continue;
      const ry = r.a.y + dy * t;
      // Passing down through the rail's height, close enough sideways.
      if (Math.hypot(x - r.a.x - dx * t, z - r.a.z - dz * t) > 0.45 || s.y < ry - 0.1 || y > ry + 0.12) continue;
      if (s.trick && s.trick.t < 0.8) continue;
      if (s.trick) { s.done.push(s.trick.k); s.trick = null; }
      const len = Math.sqrt(len2);
      const along = (s.vx * dx + s.vz * dz) / len;
      s.rail = r; s.grindT = t; s.railDir = along >= 0 ? 1 : -1;
      s.railSpeed = Math.max(2.5, Math.abs(along));
      s.mode = 'grind'; s.vert = null;
      s.heading = Math.atan2(-dx * s.railDir, -dz * s.railDir);
      emit('grind');
      return true;
    }
    return false;
  }

  function grind(dt) {
    const r = s.rail;
    const dx = r.b.x - r.a.x, dy = r.b.y - r.a.y, dz = r.b.z - r.a.z;
    const len = Math.hypot(dx, dy, dz);
    s.railSpeed += (-G * (dy / len) * s.railDir - 0.4) * dt;
    s.railSpeed = Math.max(1.5, s.railSpeed);
    s.grindT += (s.railSpeed * s.railDir * dt) / len;
    s.x = r.a.x + dx * s.grindT; s.y = r.a.y + dy * s.grindT; s.z = r.a.z + dz * s.grindT;
    s.vx = (dx / len) * s.railSpeed * s.railDir;
    s.vz = (dz / len) * s.railSpeed * s.railDir;
    s.vy = 0;
    s.pending += 180 * dt;
    if (s.grindT < 0 || s.grindT > 1) { s.rail = null; s.vy = 1.2; s.railCooldown = 0.3; takeOff(); }
  }

  s.update = (dt, input) => {
    s.railCooldown -= dt;
    if (s.mode === 'bail') {
      s.bailTime -= dt;
      if (s.bailTime <= 0) {
        // Get up where you fell if that is flat ground, else back at the start.
        const h = sample(s.x, s.z).h;
        if (h < 0.01) Object.assign(s, { y: 0, vx: 0, vy: 0, vz: 0, mode: 'ground' });
        else s.reset();
        emit('turn');
      }
      return;
    }
    // Turn the handlebar.
    // The bar eases to where you turn it.
    s.steer += (input.steer - s.steer) * Math.min(1, dt * 9);
    s.turnRate = 0;
    if (s.mode === 'ground') {
      const [fx, fz] = fwd();
      const along = s.vx * fx + s.vz * fz; // negative when rolling backwards
      const v = Math.abs(along);
      // Turns follow the wheels: wider when fast, pivoting when nearly stopped.
      let rate = v * Math.tan(s.steer * 0.6) / 0.72;
      const limit = 7 / Math.max(v, 2.5);
      rate = Math.max(-limit, Math.min(limit, rate)) * (along < -0.3 ? -1 : 1);
      if (v < 0.8) rate += s.steer * 1.2 * (1 - v / 0.8);
      s.turnRate = rate;
      s.heading += rate * dt;
    }
    if (s.mode === 'ground') ground(dt, input);
    else if (s.mode === 'air') air(dt, input);
    else grind(dt);

    const edge = BOUND - 0.3;
    if (Math.abs(s.x) > edge) { s.x = Math.sign(s.x) * edge; s.vx *= -0.3; }
    if (Math.abs(s.z) > edge) { s.z = Math.sign(s.z) * edge; s.vz *= -0.3; }
  };
  s.speed = speed;
  return s;
}
