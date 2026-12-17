import type { TimePreset, VehicleKind, WeaponId, WeatherMode } from '../game/types.ts';

export interface RemotePlayerState {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  health: number;
  weapon: WeaponId;
  inVehicle: boolean;
  vehicleKind: VehicleKind | null;
  vehicleColor: string | null;
  wearingSkis: boolean;
  isSwimming: boolean;
  wantedStars: number;
  kills: number;
  deaths: number;
  updatedAt: number;
}

export type PlayerSyncPayload = Omit<
  RemotePlayerState,
  'id' | 'name' | 'color' | 'kills' | 'deaths' | 'updatedAt'
>;

export interface RoomWorldState {
  timePreset: TimePreset;
  hour: number;
  weather: WeatherMode;
  pvpEnabled: boolean;
}

export interface MultiplayerChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  text: string;
  ts: number;
}

export interface MultiplayerHudPeer {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  inVehicle: boolean;
  kills: number;
}

export interface MultiplayerHudInfo {
  active: boolean;
  roomCode: string | null;
  isHost: boolean;
  localPlayerId: string | null;
  localPlayerName: string;
  connected: boolean;
  pvpEnabled: boolean;
  peers: MultiplayerHudPeer[];
  chat: MultiplayerChatMessage[];
}

export type ClientMessage =
  | {
      type: 'room:create';
      playerName: string;
      timePreset: TimePreset;
      weather: WeatherMode;
    }
  | {
      type: 'room:join';
      code: string;
      playerName: string;
    }
  | {
      type: 'room:leave';
    }
  | {
      type: 'player:state';
      state: PlayerSyncPayload;
    }
  | {
      type: 'player:shoot';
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
    }
  | {
      type: 'world:sync';
      timePreset?: TimePreset;
      weather?: WeatherMode;
      hour?: number;
      pvpEnabled?: boolean;
    }
  | {
      type: 'room:chat';
      text: string;
    };

export type ServerMessage =
  | {
      type: 'room:joined';
      code: string;
      playerId: string;
      isHost: boolean;
      players: RemotePlayerState[];
      world: RoomWorldState;
      chat: MultiplayerChatMessage[];
    }
  | {
      type: 'room:error';
      message: string;
    }
  | {
      type: 'player:joined';
      player: RemotePlayerState;
    }
  | {
      type: 'player:left';
      playerId: string;
      newHostId?: string;
    }
  | {
      type: 'player:state';
      player: RemotePlayerState;
    }
  | {
      type: 'player:shot';
      shooterId: string;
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
    }
  | {
      type: 'player:hit';
      targetId: string;
      shooterId: string;
      shooterName: string;
      damage: number;
      weapon: WeaponId;
      fatal: boolean;
    }
  | {
      type: 'world:sync';
      world: RoomWorldState;
      byPlayerId: string;
    }
  | {
      type: 'room:chat';
      message: MultiplayerChatMessage;
    };
