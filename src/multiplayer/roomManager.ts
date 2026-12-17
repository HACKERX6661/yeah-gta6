import type { TimePreset, VehicleKind, WeaponId, WeatherMode } from '../game/types.ts';
import type {
  MultiplayerChatMessage,
  PlayerSyncPayload,
  RemotePlayerState,
  RoomWorldState,
} from './protocol.ts';

const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const PLAYER_COLORS = [
  '#f43f5e',
  '#38bdf8',
  '#4ade80',
  '#facc15',
  '#a855f7',
  '#fb923c',
  '#2dd4bf',
  '#e879f9',
];

const MAX_PLAYERS_PER_ROOM = 12;
const MAX_CHAT_HISTORY = 25;

const VALID_WEAPONS = new Set<WeaponId>([
  'unarmed',
  'knife',
  'pistol',
  'smg',
  'shotgun',
  'rifle',
  'rpg',
]);

const VALID_VEHICLES = new Set<VehicleKind>([
  'supercar',
  'racecar',
  'formula',
  'coupe',
  'suv',
  'police',
  'truck',
  'swat',
  'boat',
  'yacht',
  'venetian_gondola',
  'helicopter',
]);

export interface ManagedRoom {
  code: string;
  hostId: string;
  createdAt: number;
  lastActiveAt: number;
  world: RoomWorldState;
  players: Map<string, RemotePlayerState>;
  chat: MultiplayerChatMessage[];
  colorCursor: number;
}

function clampFinite(val: number, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeName(raw: unknown): string {
  const cleaned = (typeof raw === 'string' ? raw : '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned || 'Player';
}

export function normalizeRoomCode(raw: unknown): string {
  return (typeof raw === 'string' ? raw : '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function generateRandomRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_CHARS[Math.floor(rng() * CODE_CHARS.length) % CODE_CHARS.length];
  }
  return code;
}

export function makePeerIdForRoom(rawCode: string): string {
  const code = normalizeRoomCode(rawCode);
  return `vicecoast-rm-v1-${code}`;
}

export function isStaticOnlyHost(protocol: string, hostname: string, hasServerOverride = false): boolean {
  if (hasServerOverride) return false;
  if (protocol === 'file:') return true;
  const host = (hostname || '').toLowerCase();
  return (
    host.endsWith('.github.io') ||
    host === 'github.io' ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.netlify.app')
  );
}

function presetToInitialHour(preset: TimePreset): number {
  switch (preset) {
    case 'sunrise':
      return 6.55;
    case 'day':
      return 13.5;
    case 'sunset':
      return 18.35;
    case 'night':
      return 23.0;
  }
}

function raySphereDist(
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
  maxDist: number,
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
  const hitT = t1 >= 0 ? t1 : t2 >= 0 ? t2 : -1;
  if (hitT < 0 || hitT > maxDist) return null;
  return hitT;
}

export class RoomManager {
  private rooms = new Map<string, ManagedRoom>();
  private socketToRoom = new Map<string, string>();
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoomForSocket(socketId: string): ManagedRoom | null {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    return this.rooms.get(code) ?? null;
  }

  public getRoomMemberIds(code: string, excludeSocketId?: string): string[] {
    const room = this.rooms.get(code);
    if (!room) return [];
    const ids: string[] = [];
    for (const pid of room.players.keys()) {
      if (pid !== excludeSocketId) ids.push(pid);
    }
    return ids;
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) {
        code += CODE_CHARS[Math.floor(this.rng() * CODE_CHARS.length) % CODE_CHARS.length];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `VC${Date.now().toString(36).toUpperCase().slice(-4)}`;
  }

  public createRoom(
    socketId: string,
    playerName: string,
    timePreset: TimePreset = 'sunrise',
    weather: WeatherMode = 'clear',
    forcedCode?: string,
  ): {
    code: string;
    player: RemotePlayerState;
    room: ManagedRoom;
  } {
    this.leaveRoom(socketId);
    const normalizedForced = forcedCode ? normalizeRoomCode(forcedCode) : '';
    const code =
      normalizedForced.length >= 4 && !this.rooms.has(normalizedForced)
        ? normalizedForced
        : this.generateUniqueCode();
    const now = Date.now();
    const color = PLAYER_COLORS[0];
    const player: RemotePlayerState = {
      id: socketId,
      name: sanitizeName(playerName),
      color,
      x: 84.5,
      y: 1.6,
      z: 16,
      yaw: Math.PI * 0.42,
      speed: 0,
      health: 100,
      weapon: 'unarmed',
      inVehicle: false,
      vehicleKind: null,
      vehicleColor: null,
      wearingSkis: false,
      isSwimming: false,
      wantedStars: 0,
      kills: 0,
      deaths: 0,
      updatedAt: now,
    };
    const room: ManagedRoom = {
      code,
      hostId: socketId,
      createdAt: now,
      lastActiveAt: now,
      world: {
        timePreset,
        hour: presetToInitialHour(timePreset),
        weather,
        pvpEnabled: true,
      },
      players: new Map([[socketId, player]]),
      chat: [],
      colorCursor: 1,
    };
    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, code);
    return { code, player, room };
  }

  public joinRoom(
    socketId: string,
    rawCode: string,
    playerName: string,
  ):
    | { ok: true; room: ManagedRoom; player: RemotePlayerState }
    | { ok: false; error: string } {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      return { ok: false, error: 'Bitte gib einen gültigen Raum-Code ein.' };
    }
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `Raum-Code "${code}" wurde nicht gefunden.` };
    }
    if (!room.players.has(socketId) && room.players.size >= MAX_PLAYERS_PER_ROOM) {
      return { ok: false, error: `Raum "${code}" ist voll (max. ${MAX_PLAYERS_PER_ROOM} Spieler).` };
    }

    this.leaveRoom(socketId);

    const now = Date.now();
    const slotIdx = room.players.size;
    const angle = (slotIdx % 8) * (Math.PI / 4);
    const color = PLAYER_COLORS[room.colorCursor % PLAYER_COLORS.length];
    room.colorCursor += 1;

    const player: RemotePlayerState = {
      id: socketId,
      name: sanitizeName(playerName),
      color,
      x: 84.5 + Math.cos(angle) * 2.8,
      y: 1.6,
      z: 16 + Math.sin(angle) * 2.8,
      yaw: Math.PI * 0.42,
      speed: 0,
      health: 100,
      weapon: 'unarmed',
      inVehicle: false,
      vehicleKind: null,
      vehicleColor: null,
      wearingSkis: false,
      isSwimming: false,
      wantedStars: 0,
      kills: 0,
      deaths: 0,
      updatedAt: now,
    };

    room.players.set(socketId, player);
    room.lastActiveAt = now;
    this.socketToRoom.set(socketId, code);
    return { ok: true, room, player };
  }

  public leaveRoom(socketId: string): {
    code: string;
    playerId: string;
    newHostId?: string;
    roomDeleted: boolean;
  } | null {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(code);
    if (!room) return null;

    room.players.delete(socketId);
    if (room.players.size === 0) {
      this.rooms.delete(code);
      return { code, playerId: socketId, roomDeleted: true };
    }

    let newHostId: string | undefined;
    if (room.hostId === socketId) {
      const nextHost = room.players.keys().next().value as string | undefined;
      if (nextHost) {
        room.hostId = nextHost;
        newHostId = nextHost;
      }
    }
    room.lastActiveAt = Date.now();
    return { code, playerId: socketId, newHostId, roomDeleted: false };
  }

  public updatePlayerState(
    socketId: string,
    patch: PlayerSyncPayload,
  ): { code: string; player: RemotePlayerState } | null {
    if (!patch || typeof patch !== 'object') return null;
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const player = room.players.get(socketId);
    if (!player) return null;

    player.x = clampFinite(patch.x, -50000, 50000, player.x);
    player.y = clampFinite(patch.y, -40, 600, player.y);
    player.z = clampFinite(patch.z, -50000, 50000, player.z);
    player.yaw = clampFinite(patch.yaw, -Math.PI * 100, Math.PI * 100, player.yaw);
    player.speed = clampFinite(patch.speed, -120, 220, 0);
    player.health = clampFinite(patch.health, 0, 100, player.health);
    player.weapon = VALID_WEAPONS.has(patch.weapon) ? patch.weapon : 'unarmed';
    player.inVehicle = Boolean(patch.inVehicle);
    player.vehicleKind =
      player.inVehicle && patch.vehicleKind && VALID_VEHICLES.has(patch.vehicleKind)
        ? patch.vehicleKind
        : null;
    player.vehicleColor =
      player.inVehicle && typeof patch.vehicleColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.vehicleColor)
        ? patch.vehicleColor
        : null;
    player.wearingSkis = Boolean(patch.wearingSkis);
    player.isSwimming = Boolean(patch.isSwimming);
    player.wantedStars = Math.round(clampFinite(patch.wantedStars, 0, 5, 0));
    player.updatedAt = Date.now();
    room.lastActiveAt = player.updatedAt;
    return { code: room.code, player };
  }

  public processShoot(
    socketId: string,
    shot: {
      originX: number;
      originY: number;
      originZ: number;
      dirX: number;
      dirY: number;
      dirZ: number;
      weapon: WeaponId;
      damage: number;
      range: number;
      splashRadius?: number;
    },
  ): {
    code: string;
    shooterId: string;
    shooterName: string;
    originX: number;
    originY: number;
    originZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    weapon: WeaponId;
    hitX: number;
    hitY: number;
    hitZ: number;
    hitTarget?: { targetId: string; damage: number; fatal: boolean };
  } | null {
    if (!shot || typeof shot !== 'object') return null;
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const shooter = room.players.get(socketId);
    if (!shooter) return null;

    const ox = clampFinite(shot.originX, -50000, 50000, shooter.x);
    const oy = clampFinite(shot.originY, -40, 600, shooter.y + 1.45);
    const oz = clampFinite(shot.originZ, -50000, 50000, shooter.z);
    const rawDx = clampFinite(shot.dirX, -10, 10, 0);
    const rawDy = clampFinite(shot.dirY, -10, 10, 0);
    const rawDz = clampFinite(shot.dirZ, -10, 10, 1);
    const len = Math.hypot(rawDx, rawDy, rawDz) || 1;
    const dx = rawDx / len;
    const dy = rawDy / len;
    const dz = rawDz / len;
    const maxDist = clampFinite(shot.range, 1, 220, 110);
    const dmg = Math.round(clampFinite(shot.damage, 1, 250, 24));
    const weapon = VALID_WEAPONS.has(shot.weapon) ? shot.weapon : 'pistol';
    const splashRadius =
      typeof shot.splashRadius === 'number' && Number.isFinite(shot.splashRadius)
        ? clampFinite(shot.splashRadius, 0, 25, 0)
        : 0;

    let bestDist = maxDist;
    let targetPlayer: RemotePlayerState | null = null;
    let appliedDamage = dmg;

    if (room.world.pvpEnabled) {
      if (splashRadius > 0) {
        let bestSplashDist = splashRadius;
        for (const candidate of room.players.values()) {
          if (candidate.id === socketId || candidate.health <= 0) continue;
          const hitRad = candidate.inVehicle ? (candidate.vehicleKind === 'helicopter' ? 3.2 : 2.1) : 0.9;
          const dist = Math.max(
            0,
            Math.hypot(candidate.x - ox, candidate.y + 1.0 - oy, candidate.z - oz) - hitRad,
          );
          if (dist <= bestSplashDist) {
            bestSplashDist = dist;
            targetPlayer = candidate;
            appliedDamage = Math.max(20, Math.round(dmg * (1 - (dist / (splashRadius * 1.2)))));
          }
        }
      } else {
        const isMelee = weapon === 'unarmed' || weapon === 'knife';
        for (const candidate of room.players.values()) {
          if (candidate.id === socketId || candidate.health <= 0) continue;
          const radius = candidate.inVehicle
            ? candidate.vehicleKind === 'helicopter'
              ? 3.2
              : 2.15
            : isMelee
              ? 1.55
              : 1.05;
          const dist = raySphereDist(
            ox,
            oy,
            oz,
            dx,
            dy,
            dz,
            candidate.x,
            candidate.y + 1.0,
            candidate.z,
            radius,
            bestDist,
          );
          if (dist !== null && dist < bestDist) {
            bestDist = dist;
            targetPlayer = candidate;
          }
        }
      }
    }

    let hitTarget: { targetId: string; damage: number; fatal: boolean } | undefined;
    if (targetPlayer && room.world.pvpEnabled) {
      targetPlayer.health = Math.max(0, targetPlayer.health - appliedDamage);
      const fatal = targetPlayer.health <= 0;
      if (fatal) {
        shooter.kills += 1;
        targetPlayer.deaths += 1;
      }
      hitTarget = { targetId: targetPlayer.id, damage: appliedDamage, fatal };
    }

    return {
      code: room.code,
      shooterId: socketId,
      shooterName: shooter.name,
      originX: ox,
      originY: oy,
      originZ: oz,
      dirX: dx,
      dirY: dy,
      dirZ: dz,
      weapon,
      hitX: ox + dx * bestDist,
      hitY: oy + dy * bestDist,
      hitZ: oz + dz * bestDist,
      hitTarget,
    };
  }

  public syncWorld(
    socketId: string,
    patch: { timePreset?: TimePreset; weather?: WeatherMode; hour?: number; pvpEnabled?: boolean },
  ): { code: string; world: RoomWorldState } | null {
    if (!patch || typeof patch !== 'object') return null;
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    if (room.hostId !== socketId) return null;

    if (
      patch.timePreset === 'sunrise' ||
      patch.timePreset === 'day' ||
      patch.timePreset === 'sunset' ||
      patch.timePreset === 'night'
    ) {
      room.world.timePreset = patch.timePreset;
      room.world.hour = presetToInitialHour(patch.timePreset);
    }
    if (typeof patch.hour === 'number' && Number.isFinite(patch.hour)) {
      room.world.hour = ((patch.hour % 24) + 24) % 24;
    }
    if (patch.weather === 'clear' || patch.weather === 'rain' || patch.weather === 'snow') {
      room.world.weather = patch.weather;
    }
    if (typeof patch.pvpEnabled === 'boolean') {
      room.world.pvpEnabled = patch.pvpEnabled;
    }
    room.lastActiveAt = Date.now();
    return { code: room.code, world: { ...room.world } };
  }

  public addChat(
    socketId: string,
    rawText: string,
  ): { code: string; message: MultiplayerChatMessage } | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const sender = room.players.get(socketId);
    if (!sender) return null;

    const text = String(rawText || '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 140);
    if (!text) return null;

    const msg: MultiplayerChatMessage = {
      id: `chat-${Date.now()}-${Math.floor(this.rng() * 10000)}`,
      playerId: socketId,
      playerName: sender.name,
      color: sender.color,
      text,
      ts: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > MAX_CHAT_HISTORY) {
      room.chat.shift();
    }
    room.lastActiveAt = msg.ts;
    return { code: room.code, message: msg };
  }
}
