export interface VehiclePhysicsState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitchTilt: number;
  rollTilt: number;
  forwardSpeed: number;
}

export interface VehicleControlInput {
  throttle: number; // -1..1
  steer: number; // -1..1
  boost: boolean;
  maxSpeed: number;
  accel: number;
  steerRate: number;
  grip: number;
  mass: number;
}

export interface PhysicsBody {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  mass: number;
}

export type SignalColor = 'green' | 'yellow' | 'red';

export function stepVehiclePhysics(
  state: VehiclePhysicsState,
  dt: number,
  input: VehicleControlInput,
): VehiclePhysicsState {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const boostMul = input.boost ? 1.38 : 1.0;
  const maxSpd = input.maxSpeed * boostMul;

  const fwdX = Math.sin(state.yaw);
  const fwdZ = Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  let vFwd = state.vx * fwdX + state.vz * fwdZ;
  let vLat = state.vx * rightX + state.vz * rightZ;

  if (Math.abs(input.throttle) > 0.01) {
    const accelForce = input.throttle * input.accel * boostMul;
    vFwd += accelForce * safeDt;
  } else {
    vFwd *= Math.max(0, 1 - safeDt * 1.9);
  }

  vFwd = Math.max(-maxSpd * 0.45, Math.min(maxSpd, vFwd));

  const speedFactor = Math.min(1, Math.abs(vFwd) / 7.5);
  const reverseFlip = vFwd >= -0.3 ? 1 : -1;
  const nextYaw = state.yaw - input.steer * input.steerRate * speedFactor * reverseFlip * safeDt;

  const newFwdX = Math.sin(nextYaw);
  const newFwdZ = Math.cos(nextYaw);
  const newRightX = Math.cos(nextYaw);
  const newRightZ = -Math.sin(nextYaw);

  vLat *= Math.max(0, 1 - safeDt * input.grip);

  const nextVx = newFwdX * vFwd + newRightX * vLat;
  const nextVz = newFwdZ * vFwd + newRightZ * vLat;

  const nextX = state.x + nextVx * safeDt;
  const nextZ = state.z + nextVz * safeDt;

  const targetPitch = -input.throttle * 0.055;
  const targetRoll = input.steer * speedFactor * 0.085;
  const tiltLerp = Math.min(1, safeDt * 9.5);
  const pitchTilt = state.pitchTilt + (targetPitch - state.pitchTilt) * tiltLerp;
  const rollTilt = state.rollTilt + (targetRoll - state.rollTilt) * tiltLerp;

  return {
    x: nextX,
    z: nextZ,
    vx: nextVx,
    vz: nextVz,
    yaw: nextYaw,
    pitchTilt,
    rollTilt,
    forwardSpeed: vFwd,
  };
}

export interface HelicopterPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitchTilt: number;
  rollTilt: number;
  forwardSpeed: number;
}

export interface HelicopterControlInput {
  throttle: number; // -1..1
  steer: number; // -1..1
  climbInput: number; // -1..1 (Space = +1, Shift/C = -1)
  floorY: number;
  maxAltitude: number;
  maxSpeed?: number;
}

export function stepHelicopterPhysics(
  state: HelicopterPhysicsState,
  dt: number,
  input: HelicopterControlInput,
): HelicopterPhysicsState {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const maxSpd = input.maxSpeed ?? 44;
  const steerRate = 1.95;
  const nextYaw = state.yaw - input.steer * steerRate * safeDt;

  const fwdX = Math.sin(nextYaw);
  const fwdZ = Math.cos(nextYaw);
  const airborne = state.y > input.floorY + 0.15 || input.climbInput > 0;

  let vx = state.vx;
  let vz = state.vz;
  if (Math.abs(input.throttle) > 0.01) {
    const accel = airborne ? 26 : 12;
    vx += fwdX * input.throttle * accel * safeDt;
    vz += fwdZ * input.throttle * accel * safeDt;
  }

  const drag = airborne ? 1.05 : 4.2;
  const damp = Math.max(0, 1 - safeDt * drag);
  vx *= damp;
  vz *= damp;

  const horizSpd = Math.hypot(vx, vz);
  if (horizSpd > maxSpd) {
    const scale = maxSpd / horizSpd;
    vx *= scale;
    vz *= scale;
  }

  let vy = state.vy;
  if (input.climbInput > 0.01) {
    vy += 24 * safeDt;
  } else if (input.climbInput < -0.01) {
    vy -= 22 * safeDt;
  } else {
    vy *= Math.max(0, 1 - safeDt * 6.5);
    if (Math.abs(vy) < 0.05) vy = 0;
  }
  vy = Math.max(-16, Math.min(18, vy));

  const nextX = state.x + vx * safeDt;
  const nextZ = state.z + vz * safeDt;
  let nextY = state.y + vy * safeDt;

  if (nextY <= input.floorY) {
    nextY = input.floorY;
    if (vy < 0) vy = 0;
  } else if (nextY > input.maxAltitude) {
    nextY = input.maxAltitude;
    if (vy > 0) vy = 0;
  }

  const grounded = nextY <= input.floorY + 0.08 && input.climbInput <= 0;
  const targetPitch = grounded ? 0 : input.throttle * 0.16;
  const targetRoll = grounded ? 0 : -input.steer * 0.18;
  const tiltLerp = Math.min(1, safeDt * 7.5);
  const pitchTilt = state.pitchTilt + (targetPitch - state.pitchTilt) * tiltLerp;
  const rollTilt = state.rollTilt + (targetRoll - state.rollTilt) * tiltLerp;
  const forwardSpeed = vx * fwdX + vz * fwdZ;

  return {
    x: nextX,
    y: nextY,
    z: nextZ,
    vx,
    vy,
    vz,
    yaw: nextYaw,
    pitchTilt,
    rollTilt,
    forwardSpeed,
  };
}

export function resolveBodyImpulse(
  a: PhysicsBody,
  b: PhysicsBody,
  restitution = 0.45,
): { collided: boolean; impactSpeed: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const minDist = a.radius + b.radius;

  if (dist >= minDist) {
    return { collided: false, impactSpeed: 0 };
  }

  const nx = dist > 0.0001 ? dx / dist : 1;
  const nz = dist > 0.0001 ? dz / dist : 0;
  const overlap = minDist - dist;

  const invMassA = a.mass > 0 ? 1 / a.mass : 0;
  const invMassB = b.mass > 0 ? 1 / b.mass : 0;
  const invMassSum = invMassA + invMassB;
  if (invMassSum <= 0) return { collided: false, impactSpeed: 0 };

  const corr = overlap / invMassSum;
  a.x -= nx * corr * invMassA;
  a.z -= nz * corr * invMassA;
  b.x += nx * corr * invMassB;
  b.z += nz * corr * invMassB;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const velAlongNormal = rvx * nx + rvz * nz;

  if (velAlongNormal > 0) {
    return { collided: true, impactSpeed: 0 };
  }

  const j = (-(1 + restitution) * velAlongNormal) / invMassSum;
  a.vx -= j * invMassA * nx;
  a.vz -= j * invMassA * nz;
  b.vx += j * invMassB * nx;
  b.vz += j * invMassB * nz;

  return { collided: true, impactSpeed: -velAlongNormal };
}

export function computeCrashDamage(impactSpeed: number): {
  vehicleDamage: number;
  playerDamage: number;
  isFatalExplosion: boolean;
} {
  if (impactSpeed < 10) {
    return { vehicleDamage: 0, playerDamage: 0, isFatalExplosion: false };
  }
  const vehicleDamage = Math.round((impactSpeed - 9) * 5.4);
  const playerDamage = impactSpeed > 16 ? Math.round((impactSpeed - 15) * 1.9) : 0;
  const isFatalExplosion = impactSpeed >= 30;
  return { vehicleDamage, playerDamage, isFatalExplosion };
}

export function getTrafficSignalPhase(elapsedSec: number): {
  nsColor: SignalColor;
  ewColor: SignalColor;
} {
  // 16s full cycle: 0..6 NS green / EW red, 6..8 NS yellow / EW red, 8..14 EW green / NS red, 14..16 EW yellow / NS red
  const t = ((elapsedSec % 16) + 16) % 16;
  if (t < 6) return { nsColor: 'green', ewColor: 'red' };
  if (t < 8) return { nsColor: 'yellow', ewColor: 'red' };
  if (t < 14) return { nsColor: 'red', ewColor: 'green' };
  return { nsColor: 'red', ewColor: 'yellow' };
}

export function shouldTrafficStopForSignalOrCrosswalk(opts: {
  vx: number;
  vz: number;
  laneAxis: 'x' | 'z';
  laneDir: 1 | -1;
  elapsedSec: number;
  stopLines: ReadonlyArray<number>;
  crosswalkPeds: ReadonlyArray<{ x: number; z: number }>;
}): boolean {
  const phase = getTrafficSignalPhase(opts.elapsedSec);
  const myColor = opts.laneAxis === 'z' ? phase.nsColor : phase.ewColor;
  const pos = opts.laneAxis === 'z' ? opts.vz : opts.vx;

  // Check red/yellow traffic light stop line 6m to 16m ahead
  if (myColor !== 'green') {
    for (const line of opts.stopLines) {
      const stopCoord = line - opts.laneDir * 9.5;
      const distAhead = (stopCoord - pos) * opts.laneDir;
      if (distAhead > 0.5 && distAhead < 11.0) {
        return true;
      }
    }
  }

  // Always yield at Zebra crosswalks if any pedestrian is actually crossing inside the lane path!
  for (const ped of opts.crosswalkPeds) {
    const alongDist = ((opts.laneAxis === 'z' ? ped.z : ped.x) - pos) * opts.laneDir;
    const perpDist = Math.abs((opts.laneAxis === 'z' ? ped.x : ped.z) - (opts.laneAxis === 'z' ? opts.vx : opts.vz));
    if (alongDist > 2.5 && alongDist < 12.5 && perpDist < 2.8) {
      return true;
    }
  }

  return false;
}

export function intersectRaySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  maxDist = 180,
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const fz = oz - cz;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) * 0.5;
  const t2 = (-b + sqrtD) * 0.5;
  const t = t1 >= 0.2 ? t1 : t2 >= 0.2 ? t2 : -1;
  if (t < 0 || t > maxDist) return null;
  return t;
}

export function computeWantedStars(heat: number): number {
  if (heat >= 85) return 5;
  if (heat >= 62) return 4;
  if (heat >= 38) return 3;
  if (heat >= 18) return 2;
  if (heat >= 5) return 1;
  return 0;
}

export function getPoliceSpawnTargets(stars: number): {
  policeCars: number;
  swatVans: number;
  swatOfficers: number;
  helicopter: boolean;
} {
  switch (stars) {
    case 1:
      return { policeCars: 1, swatVans: 0, swatOfficers: 0, helicopter: false };
    case 2:
      return { policeCars: 2, swatVans: 0, swatOfficers: 0, helicopter: false };
    case 3:
      return { policeCars: 2, swatVans: 1, swatOfficers: 3, helicopter: false };
    case 4:
      return { policeCars: 2, swatVans: 2, swatOfficers: 5, helicopter: false };
    case 5:
      return { policeCars: 3, swatVans: 2, swatOfficers: 6, helicopter: true };
    default:
      return { policeCars: 0, swatVans: 0, swatOfficers: 0, helicopter: false };
  }
}

/**
 * Tactical pursuit steering: police cruisers intercept toward a flanking box around
 * the player and hold standoff distance (~9m) instead of relentlessly nose-ramming
 * every second. High wanted levels (4-5★) allow closer SWAT boxing.
 */
export function computePursuitDrive(opts: {
  vehX: number;
  vehZ: number;
  vehYaw: number;
  targetX: number;
  targetZ: number;
  flankIndex: number;
  wantedStars: number;
  kind: 'police' | 'swat';
  dt: number;
}): { nextYaw: number; speed: number } {
  const flankAngles = [Math.PI * 0.42, -Math.PI * 0.42, Math.PI * 0.85, -Math.PI * 0.85];
  const flankAngle = flankAngles[opts.flankIndex % flankAngles.length];
  const standoffRadius = opts.wantedStars >= 4 ? 7.5 : 10.5;
  const aimX = opts.targetX + Math.sin(flankAngle) * standoffRadius;
  const aimZ = opts.targetZ + Math.cos(flankAngle) * standoffRadius;

  const dxPlayer = opts.targetX - opts.vehX;
  const dzPlayer = opts.targetZ - opts.vehZ;
  const distToPlayer = Math.hypot(dxPlayer, dzPlayer);

  const dxAim = aimX - opts.vehX;
  const dzAim = aimZ - opts.vehZ;
  const distToAim = Math.hypot(dxAim, dzAim);

  const desiredYaw = Math.atan2(dxAim, dzAim);
  let diff = desiredYaw - opts.vehYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const maxTurn = 2.1 * Math.min(0.05, opts.dt);
  const nextYaw = opts.vehYaw + Math.max(-maxTurn, Math.min(maxTurn, diff));

  const maxSpeed = opts.kind === 'swat' ? 18 : 20.5;
  let speed = 0;
  if (distToPlayer < 8.0) {
    speed = 0; // Hold perimeter & let officers engage instead of endlessly bumping
  } else if (distToAim > 14) {
    speed = maxSpeed;
  } else if (distToAim > 4) {
    speed = maxSpeed * 0.45;
  }
  return { nextYaw, speed };
}

/**
 * Downhill carving ski physics: accelerates naturally down terrain slope and
 * supports carving turns across snowfields.
 */
export function stepSkiPhysics(opts: {
  vx: number;
  vz: number;
  yaw: number;
  slopeGradX: number;
  slopeGradZ: number;
  forwardInput: number;
  steerInput: number;
  dt: number;
}): { vx: number; vz: number; yaw: number; speed: number } {
  const safeDt = Math.min(0.05, Math.max(0.001, opts.dt));
  const nextYaw = opts.yaw - opts.steerInput * 2.1 * safeDt;
  const fwdX = Math.sin(nextYaw);
  const fwdZ = Math.cos(nextYaw);

  // Gravity acceleration downhill (-gradient)
  const gravAccel = 22.0;
  let vx = opts.vx - opts.slopeGradX * gravAccel * safeDt + fwdX * opts.forwardInput * 10.5 * safeDt;
  let vz = opts.vz - opts.slopeGradZ * gravAccel * safeDt + fwdZ * opts.forwardInput * 10.5 * safeDt;

  // Carving edge alignment + gentle snow drag
  const rawSpd = Math.hypot(vx, vz);
  const clampedSpd = Math.min(34, rawSpd * Math.max(0, 1 - safeDt * 0.42));
  const align = Math.min(1, safeDt * 3.8);
  const sign = vx * fwdX + vz * fwdZ >= -0.2 ? 1 : -0.6;
  vx = vx * (1 - align) + fwdX * clampedSpd * sign * align;
  vz = vz * (1 - align) + fwdZ * clampedSpd * sign * align;

  return { vx, vz, yaw: nextYaw, speed: Math.hypot(vx, vz) };
}

export interface GondolaPoint3 {
  x: number;
  y: number;
  z: number;
}

export interface GondolaCabinPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  t: number;
  goingUp: boolean;
  inStation: 'base' | 'summit' | null;
  doorOpen: number;
}

/**
 * Arched catenary/pylon cable height so cabins stay cleanly above the convex
 * Mount Leonida mountain slope all the way between Base and Summit.
 */
export function gondolaCablePointAt(
  t: number,
  base: GondolaPoint3,
  summit: GondolaPoint3,
  liftHeight: number,
  archHeight = 28.0,
): GondolaPoint3 {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    x: base.x + (summit.x - base.x) * clamped,
    y:
      base.y +
      liftHeight +
      (summit.y - base.y) * clamped +
      Math.sin(clamped * Math.PI) * archHeight,
    z: base.z + (summit.z - base.z) * clamped,
  };
}

/**
 * Continuous circulating twin-cable gondola loop kinematics for N cabins.
 * 0.00..0.44 = Upbound (+right cable), 0.44..0.50 = Summit bullwheel turn,
 * 0.50..0.94 = Downbound (-left cable), 0.94..1.00 = Base bullwheel turn.
 */
export function computeGondolaPose(opts: {
  loopPhase: number;
  cabinIndex: number;
  totalCabins: number;
  base: GondolaPoint3;
  summit: GondolaPoint3;
  liftHeight: number;
  cableHalfWidth?: number;
  archHeight?: number;
}): GondolaCabinPose {
  const cableHalfWidth = opts.cableHalfWidth ?? 2.1;
  const archHeight = opts.archHeight ?? 28.0;
  const total = Math.max(1, opts.totalCabins);
  const u = (((opts.loopPhase + opts.cabinIndex / total) % 1) + 1) % 1;

  const dx = opts.summit.x - opts.base.x;
  const dz = opts.summit.z - opts.base.z;
  const horizLen = Math.max(0.001, Math.hypot(dx, dz));
  const fx = dx / horizLen;
  const fz = dz / horizLen;
  const rx = -fz;
  const rz = fx;
  const upYaw = Math.atan2(fx, fz);
  const downYaw = Math.atan2(-fx, -fz);

  let cx = opts.base.x;
  let cy = opts.base.y + opts.liftHeight;
  let cz = opts.base.z;
  let yaw = upYaw;
  let t = 0;
  let goingUp = true;

  if (u < 0.44) {
    t = u / 0.44;
    const pt = gondolaCablePointAt(t, opts.base, opts.summit, opts.liftHeight, archHeight);
    cx = pt.x + rx * cableHalfWidth;
    cy = pt.y;
    cz = pt.z + rz * cableHalfWidth;
    yaw = upYaw;
    goingUp = true;
  } else if (u < 0.5) {
    t = 1;
    const a = ((u - 0.44) / 0.06) * Math.PI;
    const lat = Math.cos(a) * cableHalfWidth;
    const fwd = Math.sin(a) * cableHalfWidth;
    const pt = gondolaCablePointAt(1, opts.base, opts.summit, opts.liftHeight, archHeight);
    cx = pt.x + rx * lat + fx * fwd;
    cy = pt.y;
    cz = pt.z + rz * lat + fz * fwd;
    yaw = upYaw - a;
    goingUp = a < Math.PI * 0.5;
  } else if (u < 0.94) {
    t = 1 - (u - 0.5) / 0.44;
    const pt = gondolaCablePointAt(t, opts.base, opts.summit, opts.liftHeight, archHeight);
    cx = pt.x - rx * cableHalfWidth;
    cy = pt.y;
    cz = pt.z - rz * cableHalfWidth;
    yaw = downYaw;
    goingUp = false;
  } else {
    t = 0;
    const a = ((u - 0.94) / 0.06) * Math.PI;
    const lat = -Math.cos(a) * cableHalfWidth;
    const fwd = -Math.sin(a) * cableHalfWidth;
    const pt = gondolaCablePointAt(0, opts.base, opts.summit, opts.liftHeight, archHeight);
    cx = pt.x + rx * lat + fx * fwd;
    cy = pt.y;
    cz = pt.z + rz * lat + fz * fwd;
    yaw = downYaw - a;
    goingUp = a >= Math.PI * 0.5;
  }

  const inStation: 'base' | 'summit' | null = t < 0.075 ? 'base' : t > 0.925 ? 'summit' : null;
  const doorOpen = inStation === 'base'
    ? Math.max(0, Math.min(1, 1 - t / 0.075))
    : inStation === 'summit'
      ? Math.max(0, Math.min(1, (t - 0.925) / 0.075))
      : 0;

  return { x: cx, y: cy, z: cz, yaw, t, goingUp, inStation, doorOpen };
}

/**
 * Walkable elevated timber boarding decks + east access ramps at Base and Summit gondola stations.
 */
export function getGondolaStationFloorY(
  x: number,
  z: number,
  base: GondolaPoint3,
  summit: GondolaPoint3,
): { onDeck: boolean; floorY: number; station: 'base' | 'summit' | null } {
  for (const [label, st] of [
    ['base', base],
    ['summit', summit],
  ] as const) {
    const dx = x - st.x;
    const dz = z - st.z;
    if (Math.abs(dx) <= 5.2 && Math.abs(dz) <= 4.8) {
      return { onDeck: true, floorY: st.y + 2.0, station: label };
    }
    if (dx > 5.2 && dx <= 11.4 && Math.abs(dz) <= 3.1) {
      const rampT = 1 - (dx - 5.2) / 6.2;
      return { onDeck: true, floorY: st.y + Math.max(0, rampT) * 2.0, station: label };
    }
  }
  return { onDeck: false, floorY: 0, station: null };
}

/**
 * Dynamic traffic volume multiplier combining time-of-day peaks (morning/evening rush,
 * calm late night) and a rolling multi-minute wave so road traffic shifts naturally between
 * Light, Normal, and Rush Hour densities.
 */
export function computeTrafficDensityFactor(
  hourRaw: number,
  elapsedSec: number,
): { factor: number; label: 'Light' | 'Normal' | 'Rush Hour' } {
  const hour = ((hourRaw % 24) + 24) % 24;
  const morningPeak = Math.exp(-(((hour - 8.5) / 2.6) ** 2)) * 0.25;
  const eveningPeak = Math.exp(-(((hour - 17.5) / 2.8) ** 2)) * 0.28;
  const nightDip = hour >= 22 || hour < 5.5 ? -0.22 : 0;
  const rollingWave = Math.sin(elapsedSec * 0.055) * 0.24 + Math.cos(elapsedSec * 0.023) * 0.12;
  const factor = Math.max(0.28, Math.min(1.0, 0.62 + morningPeak + eveningPeak + nightDip + rollingWave));
  const label: 'Light' | 'Normal' | 'Rush Hour' =
    factor >= 0.8 ? 'Rush Hour' : factor <= 0.48 ? 'Light' : 'Normal';
  return { factor, label };
}

