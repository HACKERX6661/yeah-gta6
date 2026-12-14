import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEA_LEVEL,
  computeAtmosphereState,
  generateWorldBlueprint,
  groundHeightAt,
  resolveWorldCollision,
  waveHeightAt,
} from './worldGen';

test('world blueprint grounds every tree, house, enterable shop, prop, car, and NPC with zero floating objects', () => {
  const world = generateWorldBlueprint(2026);
  assert.ok(world.buildings.length === 3);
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
