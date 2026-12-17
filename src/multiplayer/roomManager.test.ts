import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RoomManager,
  generateRandomRoomCode,
  isStaticOnlyHost,
  makePeerIdForRoom,
  normalizeRoomCode,
} from './roomManager';

test('RoomManager creates unique room codes and lets peers join cleanly', () => {
  const manager = new RoomManager();
  const created = manager.createRoom('sock-1', 'Daniil', 'day', 'clear');
  assert.ok(created.code.length >= 4);
  assert.equal(created.room.hostId, 'sock-1');
  assert.equal(created.player.name, 'Daniil');
  assert.equal(manager.getRoomCount(), 1);

  // Case-insensitive and whitespace-tolerant room join
  const joined = manager.joinRoom('sock-2', `  ${created.code.toLowerCase()} `, 'Partner');
  assert.equal(joined.ok, true);
  if (joined.ok) {
    assert.equal(joined.room.players.size, 2);
    assert.notEqual(joined.player.color, created.player.color);
  }

  // Invalid code returns clean localized error
  const bad = manager.joinRoom('sock-3', 'ZZZZZ', 'Guest');
  assert.equal(bad.ok, false);
});

test('RoomManager updates positions, resolves hits, promotes host on leave, and deletes empty rooms', () => {
  const manager = new RoomManager();
  const { code } = manager.createRoom('host-1', 'Host', 'sunrise', 'clear');
  const join = manager.joinRoom('peer-2', code, 'Buddy');
  assert.equal(join.ok, true);

  manager.updatePlayerState('peer-2', {
    x: 100,
    y: 1.6,
    z: 16,
    yaw: 0,
    speed: 0,
    health: 100,
    weapon: 'pistol',
    inVehicle: false,
    vehicleKind: null,
    vehicleColor: null,
    wearingSkis: false,
    isSwimming: false,
    wantedStars: 0,
  });

  // Host fires straight toward peer-2 (+X)
  const shot = manager.processShoot('host-1', {
    originX: 90,
    originY: 2.6,
    originZ: 16,
    dirX: 1,
    dirY: 0,
    dirZ: 0,
    weapon: 'rifle',
    damage: 40,
    range: 80,
  });
  assert.ok(shot && shot.hitTarget);
  assert.equal(shot.hitTarget?.targetId, 'peer-2');
  assert.equal(shot.hitTarget?.damage, 40);

  // Only host can sync room weather/time
  const peerSync = manager.syncWorld('peer-2', { weather: 'rain' });
  assert.equal(peerSync, null);
  const hostSync = manager.syncWorld('host-1', { weather: 'rain', timePreset: 'night' });
  assert.ok(hostSync && hostSync.world.weather === 'rain' && hostSync.world.timePreset === 'night');

  // Chat sanitization
  const chat = manager.addChat('peer-2', '  Hallo   Vice Coast!  ');
  assert.ok(chat && chat.message.text === 'Hallo   Vice Coast!');

  // Host leaves -> peer-2 becomes host; peer-2 leaves -> room deleted
  const leaveHost = manager.leaveRoom('host-1');
  assert.equal(leaveHost?.newHostId, 'peer-2');
  assert.equal(leaveHost?.roomDeleted, false);

  const leavePeer = manager.leaveRoom('peer-2');
  assert.equal(leavePeer?.roomDeleted, true);
  assert.equal(manager.getRoomCount(), 0);
  assert.equal(normalizeRoomCode(' ab-12 '), 'AB12');
});

test('RoomManager safely ignores malformed or NaN payloads without throwing exceptions', () => {
  const manager = new RoomManager();
  const { code } = manager.createRoom('host-1', '   ', 'day', 'clear');
  assert.ok(code.length >= 4);
  const joinRes = manager.joinRoom('peer-2', code, 'Guest');
  assert.equal(joinRes.ok, true);
  const initialX = joinRes.ok ? joinRes.player.x : 0;
  const initialY = joinRes.ok ? joinRes.player.y : 1.6;

  // Null/invalid state updates should not crash
  const badState = manager.updatePlayerState('peer-2', null as unknown as Parameters<RoomManager['updatePlayerState']>[1]);
  assert.equal(badState, null);

  // NaN coordinates preserve previous valid coordinates instead of poisoning world state
  const nanState = manager.updatePlayerState('peer-2', {
    x: Number.NaN,
    y: Number.POSITIVE_INFINITY,
    z: 10,
    yaw: 0,
    speed: 0,
    health: 999,
    weapon: 'pistol',
    inVehicle: false,
    vehicleKind: null,
    vehicleColor: null,
    wearingSkis: false,
    isSwimming: false,
    wantedStars: 99,
  });
  assert.ok(nanState);
  assert.equal(nanState?.player.x, initialX);
  assert.equal(nanState?.player.y, initialY);
  assert.equal(nanState?.player.health, 100);
  assert.equal(nanState?.player.wantedStars, 5);

  // Null shoot payload returns null safely; NaN/zero-vector payload sanitizes without NaN
  assert.equal(
    manager.processShoot('host-1', null as unknown as Parameters<RoomManager['processShoot']>[1]),
    null,
  );
  const sanitizedShot = manager.processShoot('host-1', {
    originX: Number.NaN,
    originY: 0,
    originZ: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 0,
    weapon: 'rifle',
    damage: 25,
    range: 50,
  });
  assert.ok(sanitizedShot);
  assert.equal(Number.isFinite(sanitizedShot?.hitX), true);
  assert.equal(sanitizedShot?.hitTarget, undefined);

  // Unknown weather/time preset ignored safely
  const badSync = manager.syncWorld('host-1', {
    weather: 'tornado' as unknown as 'clear',
    timePreset: 'midnight' as unknown as 'day',
  });
  assert.ok(badSync);
  assert.equal(badSync?.world.weather, 'clear');
  assert.equal(badSync?.world.timePreset, 'day');
});

test('Serverless P2P helpers handle forced room codes, peer IDs, and static host detection', () => {
  const manager = new RoomManager();
  const created = manager.createRoom('p2p-host', 'Daniil', 'day', 'clear', 'k4m9p');
  assert.equal(created.code, 'K4M9P');

  const joinRes = manager.joinRoom('p2p-guest', 'K4M9P', 'Alex');
  assert.equal(joinRes.ok, true);

  const rnd = generateRandomRoomCode(() => 0.25);
  assert.equal(rnd.length, 5);
  assert.equal(makePeerIdForRoom(' k4m9p '), 'vicecoast-rm-v1-K4M9P');

  assert.equal(isStaticOnlyHost('https:', 'hackerx6661.github.io', false), true);
  assert.equal(isStaticOnlyHost('file:', '', false), true);
  assert.equal(isStaticOnlyHost('https:', 'hackerx6661.github.io', true), false);
  assert.equal(isStaticOnlyHost('http:', 'localhost', false), false);
});

test('Host can toggle PvP attack rules and helicopter vehicles sync cleanly', () => {
  const manager = new RoomManager();
  const created = manager.createRoom('host-pvp', 'Host', 'day', 'clear');
  assert.equal(created.room.world.pvpEnabled, true);

  const joined = manager.joinRoom('guest-pvp', created.code, 'Guest');
  assert.equal(joined.ok, true);

  // Guest enters a helicopter -> validated cleanly
  const heliState = manager.updatePlayerState('guest-pvp', {
    x: 92,
    y: 18,
    z: 16,
    yaw: 0,
    speed: 12,
    health: 100,
    weapon: 'unarmed',
    inVehicle: true,
    vehicleKind: 'helicopter',
    vehicleColor: '#0284c7',
    wearingSkis: false,
    isSwimming: false,
    wantedStars: 0,
  });
  assert.equal(heliState?.player.vehicleKind, 'helicopter');

  // Guest cannot disable PvP (only Host)
  assert.equal(manager.syncWorld('guest-pvp', { pvpEnabled: false }), null);

  // Host disables PvP -> attacks deal 0 damage
  const disabled = manager.syncWorld('host-pvp', { pvpEnabled: false });
  assert.equal(disabled?.world.pvpEnabled, false);

  const blockedPunch = manager.processShoot('host-pvp', {
    originX: 89.5,
    originY: 18.5,
    originZ: 16,
    dirX: 1,
    dirY: 0,
    dirZ: 0,
    weapon: 'unarmed',
    damage: 24,
    range: 4,
  });
  assert.ok(blockedPunch);
  assert.equal(blockedPunch?.hitTarget, undefined);

  // Host re-enables PvP -> melee & splash attacks hit target
  const enabled = manager.syncWorld('host-pvp', { pvpEnabled: true });
  assert.equal(enabled?.world.pvpEnabled, true);

  const hitHeli = manager.processShoot('host-pvp', {
    originX: 88,
    originY: 18.5,
    originZ: 16,
    dirX: 1,
    dirY: 0,
    dirZ: 0,
    weapon: 'rpg',
    damage: 80,
    range: 20,
  });
  assert.ok(hitHeli?.hitTarget);
  assert.equal(hitHeli?.hitTarget?.targetId, 'guest-pvp');
  assert.equal(hitHeli?.hitTarget?.damage, 80);
});

