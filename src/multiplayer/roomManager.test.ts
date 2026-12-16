import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager, normalizeRoomCode } from './roomManager';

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
