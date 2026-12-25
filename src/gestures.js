// Turns head and hand positions into riding actions.
// Positions are in the rider's own space: x right, y up, -z forward, metres from where you stand.

export function createGestures() {
  let stand = 1.6, prevHead = null, prevL = null, prevR = null;
  let crouched = 0, pushWait = 0, hopWait = 0, trickWait = 0, raised = 0, headV = 0;
  const vel = { l: [0, 0, 0], r: [0, 0, 0] };

  return {
    calibrate(headY) { stand = headY; prevHead = prevL = prevR = null; },
    get stand() { return stand; },

    // ride: the ride state. Returns { steer, pump, brake, crouch, restart }.
    update(dt, ride, head, l, r, brake) {
      const out = { steer: 0, pump: 0, brake, crouch: 0, restart: false };
      if (dt <= 0) return out;
      pushWait -= dt; hopWait -= dt; trickWait -= dt; crouched -= dt;

      const k = 1 - Math.exp(-25 * dt);
      if (prevHead !== null) headV += ((head.y - prevHead) / dt - headV) * k;
      prevHead = head.y;
      // Slowly learn a taller standing height.
      if (head.y > stand) stand += (head.y - stand) * Math.min(1, dt * 2);
      out.crouch = Math.max(0, stand - head.y);
      if (out.crouch > 0.12) crouched = 0.45;
      if (headV > 0.15) out.pump = headV;
      if (headV > (ride.slope ? 1.4 : 0.85) && crouched > 0 && hopWait <= 0) {
        ride.hop(Math.min(1, (headV - 0.85) / 0.8));
        hopWait = 0.6; crouched = 0;
      }

      if (!l || !r) { prevL = prevR = null; return out; }
      for (const [key, p, prev] of [['l', l, prevL], ['r', r, prevR]]) {
        if (!prev) { vel[key] = [0, 0, 0]; continue; }
        const now = [(p.x - prev.x) / dt, (p.y - prev.y) / dt, (p.z - prev.z) / dt];
        vel[key] = vel[key].map((v, i) => v + (now[i] - v) * k);
      }
      prevL = { x: l.x, y: l.y, z: l.z }; prevR = { x: r.x, y: r.y, z: r.z };

      // Handlebar angle: the line from left hand to right hand.
      const angle = Math.atan2(-(r.z - l.z), r.x - l.x);
      const dead = 0.08;
      const bothForward = l.z < 0.05 && r.z < 0.05;
      if (bothForward && Math.abs(angle) > dead) out.steer = Math.sign(angle) * Math.min(1, (Math.abs(angle) - dead) / 0.7);

      // Both hands above the head = start over.
      raised = l.y > head.y + 0.15 && r.y > head.y + 0.15 ? raised + dt : 0;
      if (raised > 1.2) { out.restart = true; raised = -2; }

      const [lx, ly, lz] = vel.l, [rx, ry, rz] = vel.r;
      if (ride.mode === 'ground') {
        // Push: exactly one hand sweeps backwards, low.
        const lPush = lz > 1.3 && Math.abs(rz) < 0.7 && l.y < head.y - 0.45;
        const rPush = rz > 1.3 && Math.abs(lz) < 0.7 && r.y < head.y - 0.45;
        if ((lPush || rPush) && pushWait <= 0) { ride.push(); pushWait = 0.55; }
      } else if (ride.mode === 'air' && trickWait <= 0 && ride.airTime > 0.06) {
        let t = null;
        const spread = Math.hypot(r.x - l.x, r.z - l.z);
        if (lx * rx > 0 && Math.abs(lx) > 1.1 && Math.abs(rx) > 1.1) t = 'whip';
        else if (lz > 1 && rz > 1) t = 'back';
        else if (lz < -1 && rz < -1) t = 'front';
        else if ((ly > 1.4 && Math.abs(ry) < 0.6) || (ry > 1.4 && Math.abs(ly) < 0.6)) t = 'bar';
        else if (spread > 0.95) t = 'nohand';
        if (t && ride.doTrick(t)) trickWait = 0.25;
      }
      return out;
    },
  };
}
