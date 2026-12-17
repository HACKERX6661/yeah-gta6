import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCrashDamage,
  computePursuitDrive,
  computeWantedStars,
  getPoliceSpawnTargets,
  getTrafficSignalPhase,
  intersectRaySphere,
  resolveBodyImpulse,
  shouldTrafficStopForSignalOrCrosswalk,
  stepHelicopterPhysics,
  stepSkiPhysics,
  stepVehiclePhysics,
  computeGondolaPose,
  gondolaCablePointAt,
  getGondolaStationFloorY,
} from './physics';
import { GONDOLA_BASE, GONDOLA_SUMMIT, groundHeightAt } from './worldGen';

test('vehicle momentum physics accelerates, turns with drift slip, and tilts suspension', () => {
  let state = {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    pitchTilt: 0,
    rollTilt: 0,
    forwardSpeed: 0,
  };

  for (let i = 0; i < 30; i++) {
    state = stepVehiclePhysics(state, 0.03, {
      throttle: 1,
      steer: 0.6,
      boost: false,
      maxSpeed: 40,
      accel: 25,
      steerRate: 2.2,
      grip: 4.5,
      mass: 1500,
    });
  }

  assert.ok(state.forwardSpeed > 12, 'Car should build forward momentum');
  assert.ok(Math.abs(state.yaw) > 0.2, 'Car should steer around corner');
  assert.ok(Math.abs(state.rollTilt) > 0.01, 'Suspension should lean in corners');
});

test('rigid-body impulse collision transfers momentum weighted by mass and prevents tunneling', () => {
  const truck = { x: 0, z: 0, vx: 20, vz: 0, radius: 2.5, mass: 5000 };
  const cone = { x: 2.2, z: 0, vx: 0, vz: 0, radius: 0.4, mass: 10 };

  const res = resolveBodyImpulse(truck, cone, 0.7);
  assert.equal(res.collided, true);
  assert.ok(res.impactSpeed > 18);
  assert.ok(cone.vx > 25, 'Lightweight cone should launch forward on truck impact');
  assert.ok(truck.vx > 18, 'Heavy LKW truck loses very little speed hitting a cone');
  assert.ok(cone.x - truck.x >= truck.radius + cone.radius - 0.01, 'Bodies must separate cleanly');
});

test('heavy crash damage triggers fatal explosion at catastrophic impact speeds', () => {
  const bump = computeCrashDamage(5);
  assert.equal(bump.vehicleDamage, 0);
  assert.equal(bump.isFatalExplosion, false);

  const heavy = computeCrashDamage(33);
  assert.ok(heavy.vehicleDamage > 100);
  assert.ok(heavy.playerDamage > 20);
  assert.equal(heavy.isFatalExplosion, true);
});

test('traffic lights cycle cleanly and cars stop at red lights or zebra crosswalk pedestrians', () => {
  const p0 = getTrafficSignalPhase(2);
  assert.equal(p0.nsColor, 'green');
  assert.equal(p0.ewColor, 'red');

  const p1 = getTrafficSignalPhase(10);
  assert.equal(p1.nsColor, 'red');
  assert.equal(p1.ewColor, 'green');

  // Northbound car approaching stop line at z=16 during NS red
  const stopForRed = shouldTrafficStopForSignalOrCrosswalk({
    vx: 76,
    vz: 16 + 15, // 15m south of line=16, stopCoord = 16 + 9.5 = 25.5, 5.5m ahead!
    laneAxis: 'z',
    laneDir: -1,
    elapsedSec: 10,
    stopLines: [-44, 16, 76],
    crosswalkPeds: [],
  });
  assert.equal(stopForRed, true, 'Traffic must brake on red Ampel signal');

  // Even on green light, car must yield for pedestrian crossing on Zebra!
  const stopForZebra = shouldTrafficStopForSignalOrCrosswalk({
    vx: 76,
    vz: 10,
    laneAxis: 'z',
    laneDir: 1,
    elapsedSec: 2, // green light!
    stopLines: [-44, 16, 76],
    crosswalkPeds: [{ x: 77, z: 16 }],
  });
  assert.equal(stopForZebra, true, 'Traffic must yield at Zebra crosswalk when pedestrian is crossing');

  // Sidewalk pedestrians (e.g. spawn at x=84.5 while lane is x=78.9) must NOT freeze traffic!
  const clearOfSidewalk = shouldTrafficStopForSignalOrCrosswalk({
    vx: 78.9,
    vz: 10,
    laneAxis: 'z',
    laneDir: 1,
    elapsedSec: 2,
    stopLines: [-44, 16, 76],
    crosswalkPeds: [{ x: 84.5, z: 16 }],
  });
  assert.equal(clearOfSidewalk, false, 'Sidewalk pedestrians must not halt moving traffic lanes');
});

test('ballistic ray-sphere intersection detects hits against SWAT & helicopter', () => {
  const hitHeli = intersectRaySphere(0, 1.5, 0, 0, 0.5, 0.866, 0, 16, 25, 3.2, 120);
  assert.ok(hitHeli !== null && hitHeli > 20 && hitHeli < 35);

  const missHeli = intersectRaySphere(0, 1.5, 0, 1, 0, 0, 0, 16, 25, 3.2, 120);
  assert.equal(missHeli, null);
});

test('wanted star thresholds escalate cleanly to 3-star SWAT and 5-star Helicopter', () => {
  assert.equal(computeWantedStars(0), 0);
  assert.equal(computeWantedStars(45), 3);
  assert.equal(computeWantedStars(92), 5);

  const three = getPoliceSpawnTargets(3);
  assert.ok(three.swatVans >= 1 && three.swatOfficers >= 2);
  assert.equal(three.helicopter, false);

  const five = getPoliceSpawnTargets(5);
  assert.equal(five.helicopter, true);
  assert.ok(five.swatVans >= 2);
});

test('tactical police pursuit steers toward flanking box and holds standoff distance instead of constant ramming', () => {
  const far = computePursuitDrive({
    vehX: 0,
    vehZ: -40,
    vehYaw: 0,
    targetX: 0,
    targetZ: 0,
    flankIndex: 0,
    wantedStars: 2,
    kind: 'police',
    dt: 0.03,
  });
  assert.ok(far.speed > 15, 'Cruiser accelerates when closing gap from far away');

  const close = computePursuitDrive({
    vehX: 3,
    vehZ: 3,
    vehYaw: 0,
    targetX: 0,
    targetZ: 0,
    flankIndex: 0,
    wantedStars: 2,
    kind: 'police',
    dt: 0.03,
  });
  assert.equal(close.speed, 0, 'Cruiser must stop within standoff perimeter rather than ramming player repeatedly');
});

test('downhill ski carving accelerates naturally down mountain gradient', () => {
  let vx = 0;
  let vz = 0;
  let yaw = Math.PI * 0.35;
  let speed = 0;
  for (let i = 0; i < 40; i++) {
    const res = stepSkiPhysics({
      vx,
      vz,
      yaw,
      slopeGradX: -0.35, // terrain climbs west, slopes down east
      slopeGradZ: -0.2,  // terrain slopes down south
      forwardInput: 0,
      steerInput: 0,
      dt: 0.03,
    });
    vx = res.vx;
    vz = res.vz;
    yaw = res.yaw;
    speed = res.speed;
  }
  assert.ok(speed > 5, 'Skis must accelerate downhill under gravity');
  assert.ok(vx > 0 && vz > 0, 'Velocity must point downhill downslope');
});

test('circulating 4-cabin gondola moves continuously, clears terrain mid-slope, and opens doors in stations', () => {
  const base = { x: GONDOLA_BASE.x, y: groundHeightAt(GONDOLA_BASE.x, GONDOLA_BASE.z), z: GONDOLA_BASE.z };
  const summit = { x: GONDOLA_SUMMIT.x, y: groundHeightAt(GONDOLA_SUMMIT.x, GONDOLA_SUMMIT.z), z: GONDOLA_SUMMIT.z };

  // Verify cable & cabin bottom stay well above mountain slope across full span
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const pt = gondolaCablePointAt(t, base, summit, 6.0);
    const groundY = groundHeightAt(pt.x, pt.z);
    assert.ok(pt.y - 3.9 > groundY + 1.5, `Gondola cabin floor at t=${t} must stay clear above snow slope`);
  }

  // Verify continuous movement across loopPhase
  const pStart = computeGondolaPose({ loopPhase: 0.0, cabinIndex: 0, totalCabins: 4, base, summit, liftHeight: 6.0 });
  const pMid = computeGondolaPose({ loopPhase: 0.22, cabinIndex: 0, totalCabins: 4, base, summit, liftHeight: 6.0 });
  assert.ok(Math.hypot(pMid.x - pStart.x, pMid.z - pStart.z) > 60, 'Cabin must travel visibly up the mountain');
  assert.equal(pStart.inStation, 'base');
  assert.ok(pStart.doorOpen > 0.9, 'Cabin doors open smoothly inside station');
  assert.equal(pMid.inStation, null);
  assert.equal(pMid.doorOpen, 0, 'Cabin doors close while aloft');

  // Verify walkable elevated boarding deck + ramp at Base
  const deck = getGondolaStationFloorY(base.x, base.z, base, summit);
  assert.equal(deck.onDeck, true);
  assert.ok(Math.abs(deck.floorY - (base.y + 2.0)) < 0.05);
  const rampMid = getGondolaStationFloorY(base.x + 8.3, base.z, base, summit);
  assert.equal(rampMid.onDeck, true);
  assert.ok(rampMid.floorY > base.y + 0.5 && rampMid.floorY < base.y + 1.5);
});

test('dynamic road traffic density varies organically between Light, Normal, and Rush Hour', async () => {
  const { computeTrafficDensityFactor } = await import('./physics');
  const seenLabels = new Set<string>();
  let minFactor = 1;
  let maxFactor = 0;

  for (let h = 0; h < 24; h += 2) {
    for (let t = 0; t <= 120; t += 15) {
      const d = computeTrafficDensityFactor(h, t);
      assert.ok(d.factor >= 0.25 && d.factor <= 1.0, `Factor ${d.factor} must stay within [0.25, 1.0]`);
      seenLabels.add(d.label);
      if (d.factor < minFactor) minFactor = d.factor;
      if (d.factor > maxFactor) maxFactor = d.factor;
    }
  }

  assert.ok(seenLabels.has('Light'), 'Traffic cycle must include Light periods');
  assert.ok(seenLabels.has('Normal'), 'Traffic cycle must include Normal periods');
  assert.ok(seenLabels.has('Rush Hour'), 'Traffic cycle must include Rush Hour periods');
  assert.ok(maxFactor - minFactor >= 0.4, 'Traffic density must noticeably fluctuate over time');
});

test('helicopter flight physics climbs, turns in hover, accelerates forward, and lands safely on floor', () => {
  let heli = {
    x: 0,
    y: 2,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitchTilt: 0,
    rollTilt: 0,
    forwardSpeed: 0,
  };

  for (let i = 0; i < 30; i++) {
    heli = stepHelicopterPhysics(heli, 0.03, {
      throttle: 1,
      steer: 0.5,
      climbInput: 1,
      floorY: 2,
      maxAltitude: 150,
    });
  }
  assert.ok(heli.y > 7, 'Helicopter must climb cleanly when holding climb');
  assert.ok(heli.forwardSpeed > 6, 'Helicopter must accelerate forward while flying');
  assert.ok(Math.abs(heli.yaw) > 0.2, 'Helicopter must yaw smoothly');

  // Descend down onto floorY=2 without dipping below ground
  for (let i = 0; i < 80; i++) {
    heli = stepHelicopterPhysics(heli, 0.03, {
      throttle: 0,
      steer: 0,
      climbInput: -1,
      floorY: 2,
      maxAltitude: 150,
    });
  }
  assert.equal(heli.y, 2, 'Helicopter must clamp safely on landing floor');
  assert.equal(heli.vy, 0, 'Vertical velocity zeroes cleanly on touchdown');
});
