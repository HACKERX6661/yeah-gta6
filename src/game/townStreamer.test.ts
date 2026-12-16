import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStreamingVisibility,
  generateTownChunk,
  getRoadModeForChunk,
} from './townStreamer';

test('infinite town streaming unloads left-behind home city and restores when returning', () => {
  const atHome = computeStreamingVisibility(16, 0);
  assert.equal(atHome.showHomeCity, true);
  assert.equal(atHome.activeChunks.some((c) => c.chunkKey === 'north_1'), true);

  // Drive far north past Graz (z = -720) to second town (z = -1440)
  const farNorth = computeStreamingVisibility(16, -1400);
  assert.equal(farNorth.showHomeCity, false, 'Home city must unload beyond 860m so memory stays clean');
  assert.equal(farNorth.activeChunks.some((c) => c.chunkKey === 'north_2'), true);
  assert.equal(farNorth.activeChunks.some((c) => c.chunkKey === 'north_1'), true);

  // Keep driving to z = -2200: north_1 (Graz) is left behind (> 880m) and unloads!
  const veryFar = computeStreamingVisibility(16, -2200);
  assert.equal(veryFar.activeChunks.some((c) => c.chunkKey === 'north_1'), false);

  // Returning to z = -720 restores Graz cleanly
  const backAtGraz = computeStreamingVisibility(16, -720);
  assert.equal(backAtGraz.activeChunks.some((c) => c.chunkKey === 'north_1'), true);
});

test('generated towns alternate autobahn and outer country roads and include welcome arches & buildings', () => {
  const n1 = generateTownChunk('north', 1);
  const w1 = generateTownChunk('west', 1);

  assert.equal(n1.townName, 'Graz');
  assert.equal(n1.welcomeSign.title, 'WELCOME TO GRAZ');
  assert.equal(getRoadModeForChunk('north', 1), 'country');
  assert.equal(getRoadModeForChunk('north', 2), 'autobahn');

  assert.equal(w1.townName, 'Grado, Italy');
  assert.equal(w1.welcomeSign.title, 'BENVENUTI A GRADO');
  assert.equal(getRoadModeForChunk('west', 1), 'autobahn');

  assert.ok(n1.buildings.length === 3, 'Each streamed town includes enterable Bank, Market, and Armory');
  assert.ok(n1.trees.length >= 20, 'Connecting highway is lined with roadside forest');
  assert.ok(n1.fountains.length >= 1, 'Each streamed town includes a piazza fountain');
  assert.ok(n1.houses.some((h) => h.hasPool), 'Streamed villas include backyard pools');

  assert.ok(w1.canal && w1.canal.bridges.length === 3, 'Grado, Italy includes a stone canal with 3 arched bridges');
  assert.equal(w1.gondolas?.length, 3, 'Grado, Italy spawns 3 Venetian gondolas inside the canal');
  assert.equal(n1.canal, undefined, 'Graz (Austria) does not spawn an Italian canal');
});
