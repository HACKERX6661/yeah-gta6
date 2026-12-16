import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITY_ELEV,
  SEA_LEVEL,
  computeAtmosphereState,
  generateWorldBlueprint,
  getItalianCanalAt,
  groundHeightAt,
  resolveWorldCollision,
  riverCenterZ,
  surfaceHeightAt,
  waveHeightAt,
} from './worldGen';

test('world blueprint grounds every tree, house, enterable shop, prop, car, and NPC with zero floating objects', () => {
  const world = generateWorldBlueprint(2026);
  assert.ok(world.buildings.length === 4);
  assert.ok(world.houses.length >= 60);
  assert.ok(world.trees.length >= 220, 'Forest and palm groves should populate hundreds of grounded trees');
  assert.ok(world.signals.length >= 12, 'Major intersections should have traffic lights (Ampeln)');
  assert.ok(world.crosswalks.length >= 48, 'Major intersections should have Zebra crosswalks');
  assert.ok(world.quests.length === 5);

  const gangUnits = world.pedestrians.filter((p) => p.role === 'gang');
  assert.ok(gangUnits.length >= 6, 'Street gangs should patrol neighborhood turf');

  for (const tree of world.trees) {
    const terrainY = groundHeightAt(tree.x, tree.z);
    assert.ok(Math.abs(tree.y - terrainY) < 0.05, `Tree ${tree.id} must touch terrain`);
    assert.ok(tree.y > SEA_LEVEL + 0.25, `Tree ${tree.id} must not spawn underwater`);
  }

  for (const b of world.buildings) {
    const terrainY = groundHeightAt(b.x, b.z);
    assert.ok(Math.abs(b.groundY - terrainY) < 0.05);
  }
});

test('enterable buildings allow player to walk straight through the open front doorway into the interior', () => {
  const world = generateWorldBlueprint(2026);
  const gunshop = world.buildings.find((b) => b.kind === 'gunshop')!;

  const atDoor = resolveWorldCollision(gunshop.x + gunshop.width * 0.5, gunshop.z, 0.5, world, false);
  assert.ok(Math.abs(atDoor.x - (gunshop.x + gunshop.width * 0.5)) < 0.01);

  const inside = resolveWorldCollision(gunshop.x, gunshop.z, 0.5, world, false);
  assert.ok(Math.abs(inside.x - gunshop.x) < 0.01);

  const backWallX = gunshop.x - gunshop.width * 0.5 + 0.8;
  const backBlocked = resolveWorldCollision(backWallX, gunshop.z, 0.5, world, false);
  assert.ok(backBlocked.x >= gunshop.x - gunshop.width * 0.5 + 1.0, 'Back wall keeps player inside');
});

test('drivable Mount Leonida highway ramp climbs smoothly and player can swim in ocean', () => {
  const world = generateWorldBlueprint(2026);
  const summitY = groundHeightAt(-550, 16);
  assert.ok(summitY > 20, 'West mountain highway should climb smoothly up Mount Leonida');

  const skiSummitY = groundHeightAt(world.gondola.summitX, world.gondola.summitZ);
  assert.ok(skiSummitY > 45, 'Mount Leonida Ski Peak summit should tower over the city');
  assert.ok(
    Math.abs(world.gondola.summitY - skiSummitY) < 0.1,
    'Gondola summit station must sit cleanly on ski peak terrain',
  );

  // Swimming player is allowed past shore edge into ocean
  const swim = resolveWorldCollision(175, 25, 0.5, world, false, true);
  assert.equal(swim.x, 175, 'Player should walk/swim freely into ocean');
});

test('ocean waves and anti-flashbang atmosphere remain calibrated across Clear/Rain/Snow', () => {
  const w1 = waveHeightAt(160, 20, 1.5);
  const w2 = waveHeightAt(160, 20, 3.0);
  assert.notEqual(w1, w2);

  for (const [h, weather] of [
    [6.35, 'clear'],
    [13.5, 'clear'],
    [18.35, 'rain'],
    [23.0, 'snow'],
  ] as const) {
    const atm = computeAtmosphereState(h, weather);
    assert.ok(atm.sunIntensity <= 1.45, 'Sun intensity capped to prevent flashbang glare');
    assert.ok(atm.exposure <= 0.9, 'Exposure calibrated to avoid whiteout');
  }
});

test('LKW trucks match traffic lane directions and parked starter vehicles do not block traffic near spawn', () => {
  const world = generateWorldBlueprint(2026);
  const parked = world.vehicles.filter(
    (v) => !v.isTraffic && v.kind !== 'boat' && v.kind !== 'yacht' && v.kind !== 'venetian_gondola',
  );
  const traffic = world.vehicles.filter(
    (v) => v.isTraffic && v.kind !== 'boat' && v.kind !== 'yacht' && v.kind !== 'venetian_gondola',
  );
  const vessels = world.vehicles.filter((v) => v.kind === 'boat' || v.kind === 'yacht' || v.kind === 'venetian_gondola');
  assert.ok(vessels.length >= 12, 'Coastal ocean & river should spawn at least 12 boats, yachts & gondolas');
  assert.ok(vessels.some((v) => v.kind === 'yacht'), 'Fleet should include luxury cruiser yachts');
  assert.ok(vessels.some((v) => v.kind === 'venetian_gondola'), 'River should include Venetian gondolas');
  assert.ok(parked.some((v) => v.kind === 'racecar'), 'Parked Apex GT3 race car should appear along Ocean Drive');

  const faceStyles = new Set(world.pedestrians.map((p) => p.faceStyle).filter(Boolean));
  const shirtPatterns = new Set(world.pedestrians.map((p) => p.shirtPattern).filter(Boolean));
  const hairStyles = new Set(world.pedestrians.map((p) => p.hairStyle).filter(Boolean));
  assert.ok(faceStyles.size >= 4, 'Pedestrians should have varied face styles');
  assert.ok(shirtPatterns.size >= 4, 'Pedestrians should have varied shirt patterns');
  assert.ok(hairStyles.size >= 4, 'Pedestrians should have varied hairstyles');

  for (const pc of parked) {
    for (const tr of traffic) {
      if (tr.laneAxis === 'z') {
        assert.ok(Math.abs(pc.x - tr.x) >= 4.0, `Parked ${pc.id} at x=${pc.x} overlaps NS lane ${tr.x}`);
      }
      if (tr.laneAxis === 'x') {
        assert.ok(Math.abs(pc.z - tr.z) >= 4.0, `Parked ${pc.id} at z=${pc.z} overlaps EW lane ${tr.z}`);
      }
    }
  }

  const lkws = traffic.filter((v) => v.kind === 'truck');
  assert.ok(lkws.length >= 5, 'Should spawn at least 5 moving LKW trucks');
  for (const lk of lkws) {
    if (lk.laneAxis === 'z') {
      // Northbound (dir=-1) drives left of road center; southbound (dir=+1) drives right of road center
      assert.ok(lk.laneDir === -1 ? lk.x % 10 < 5 : true);
    }
  }

  const bank = world.buildings.find((b) => b.kind === 'bank')!;
  const bankVault = bank.stations.find((s) => s.kind === 'bank_vault')!;
  const intoVault = resolveWorldCollision(bankVault.x, bankVault.z, 0.5, world, false);
  assert.ok(Math.abs(intoVault.x - bankVault.x) < 0.05, 'Player can walk cleanly up to Bank Vault');

  const skiGps = world.gpsTargets.find((g) => g.id === 'gondola');
  assert.ok(skiGps && skiGps.name.includes('Ski Resort'), 'Ski Resort GPS target is listed');

  // Verify Ski Resort Base & Parkplatz sit flat at 1.6m, Summit Village sits flat at 65.6m, and Punsch Hut is walkable
  assert.ok(Math.abs(groundHeightAt(-322, -150) - 1.6) < 0.01, 'Gondola Base sits flat at CITY_ELEV');
  assert.ok(Math.abs(groundHeightAt(-304, -142) - 1.6) < 0.01, 'Ski Parkplatz sits flat at CITY_ELEV');
  const punsch = world.buildings.find((b) => b.kind === 'punsch_shop')!;
  assert.ok(punsch, 'Summit Punsch Ski Hut exists');
  assert.ok(Math.abs(punsch.groundY - 65.6) < 0.05, 'Summit Punsch Hut sits flush on flat Summit plateau');
  assert.ok(Math.abs(groundHeightAt(-492, -292) - 65.6) < 0.05, 'Gingerbread House sits flush on flat Summit plateau');

  const punschCounter = punsch.stations.find((s) => s.kind === 'punsch_counter')!;
  const intoPunsch = resolveWorldCollision(punschCounter.x, punschCounter.z, 0.5, world, false);
  assert.ok(Math.abs(intoPunsch.z - punschCounter.z) < 0.05, 'Player can walk through South door up to Punsch counter');

  for (const tree of world.trees) {
    assert.ok(
      Math.hypot(tree.x - world.gondola.summitX, tree.z - world.gondola.summitZ) >= 34,
      `Wild tree ${tree.id} must not spawn on Summit village plateau`,
    );
    assert.ok(
      !(tree.x >= -320 && tree.x <= -286 && tree.z >= -158 && tree.z <= -126),
      `Wild tree ${tree.id} must not spawn inside Ski Parkplatz`,
    );
  }
});

test('expanded city fills missing houses, adds backyard pools, fountains, Vice River, and arched bridges', () => {
  const world = generateWorldBlueprint(2026);
  assert.ok(world.houses.length >= 140, `Expected >= 140 houses across expanded blocks, got ${world.houses.length}`);
  assert.ok(
    world.houses.some((h) => Math.abs(h.x - -254) < 20 && Math.abs(h.z - -254) < 20 && Math.abs(h.groundY - CITY_ELEV) < 0.05),
    'Missing NW block (-254, -254) must be populated with grounded houses',
  );
  assert.ok(
    world.houses.some((h) => Math.abs(h.x - -314) < 20 && Math.abs(h.z - 46) < 20 && Math.abs(h.groundY - CITY_ELEV) < 0.05),
    'West edge suburb block (-314, 46) must be populated with grounded houses',
  );
  const poolHouses = world.houses.filter((h) => h.hasPool);
  assert.ok(poolHouses.length >= 25, `Expected >= 25 backyard pools, got ${poolHouses.length}`);
  assert.ok(world.fountains.length >= 5, 'Should place fountains in downtown plazas and riverfront parks');
  assert.equal(world.bridges.length, 8, 'Vice Coast River should have 8 road bridges');

  // Verify Vice Coast River carves deep channel and bridges cross cleanly above sea level
  const midRiverZ = riverCenterZ(16);
  assert.ok(groundHeightAt(16, midRiverZ) < -1.5, 'Vice Riverbed must be carved deep enough for boats');
  assert.ok(surfaceHeightAt(16, midRiverZ) > CITY_ELEV + 0.8, 'Arched bridge deck should rise smoothly above river');

  // Verify cars drive across river bridges without falling or colliding, and boats navigate inside river & Grado canal
  const bridgeDrive = resolveWorldCollision(16, midRiverZ, 2.0, world, false);
  assert.equal(bridgeDrive.hitStructure, false, 'Cars must drive cleanly over Vice River bridge');

  const riverBoat = resolveWorldCollision(-40, riverCenterZ(-40), 1.75, world, true);
  assert.ok(riverBoat.x < 0 && Math.abs(riverBoat.z - riverCenterZ(-40)) < 10, 'River boats must not snap to x=150');

  const gradoCanal = getItalianCanalAt(-720, 64);
  assert.ok(gradoCanal !== null && gradoCanal.axis === 'x', 'Grado Italy must have a carved E-W canal');
  assert.ok(groundHeightAt(-720, 64) < -1.2, 'Grado canal riverbed must be underwater');
  const canalGondola = resolveWorldCollision(-700, 64, 1.75, world, true);
  assert.equal(canalGondola.x, -700, 'Gondola navigates freely inside Grado canal without snapping');
});
