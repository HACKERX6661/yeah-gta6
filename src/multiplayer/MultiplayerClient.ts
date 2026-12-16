import type { TimePreset, WeaponId, WeatherMode } from '../game/types.ts';
import type {
  ClientMessage,
  MultiplayerChatMessage,
  MultiplayerHudInfo,
  PlayerSyncPayload,
  RemotePlayerState,
  RoomWorldState,
  ServerMessage,
} from './protocol.ts';

export interface JoinedRoomSnapshot {
  code: string;
  playerId: string;
  isHost: boolean;
  players: RemotePlayerState[];
  world: RoomWorldState;
  chat: MultiplayerChatMessage[];
}

export interface MultiplayerCallbacks {
  onRoomUpdated?: (info: MultiplayerHudInfo) => void;
  onPlayerJoined?: (player: RemotePlayerState) => void;
  onPlayerLeft?: (playerId: string) => void;
  onPlayerState?: (player: RemotePlayerState) => void;
  onPlayerShot?: (shot: Extract<ServerMessage, { type: 'player:shot' }>) => void;
  onPlayerHit?: (hit: Extract<ServerMessage, { type: 'player:hit' }>) => void;
  onWorldSync?: (world: RoomWorldState) => void;
  onChatMessage?: (message: MultiplayerChatMessage) => void;
  onDisconnected?: (reason: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private roomCode: string | null = null;
  private localPlayerId: string | null = null;
  private localPlayerName = 'Player';
  private isHost = false;
  private connected = false;
  private peers = new Map<string, RemotePlayerState>();
  private chat: MultiplayerChatMessage[] = [];
  private callbacks: MultiplayerCallbacks = {};
  private disposed = false;

  public setCallbacks(cbs: MultiplayerCallbacks): void {
    this.callbacks = cbs;
  }

  public getHudInfo(): MultiplayerHudInfo {
    const peerList = Array.from(this.peers.values()).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      x: p.x,
      z: p.z,
      inVehicle: p.inVehicle,
      kills: p.kills,
    }));
    return {
      active: Boolean(this.roomCode),
      roomCode: this.roomCode,
      isHost: this.isHost,
      localPlayerId: this.localPlayerId,
      localPlayerName: this.localPlayerName,
      connected: this.connected,
      peers: peerList,
      chat: [...this.chat],
    };
  }

  public getRemotePlayers(): RemotePlayerState[] {
    if (!this.localPlayerId) return [];
    return Array.from(this.peers.values()).filter((p) => p.id !== this.localPlayerId);
  }

  private buildWsUrl(): string {
    if (window.location.protocol === 'file:') {
      throw new Error('Multiplayer benötigt die Web-Version (im Offline-HTML nur Singleplayer verfügbar).');
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private openSocketAndSend(
    initialMsg: ClientMessage,
  ): Promise<JoinedRoomSnapshot> {
    this.closeSocketOnly();
    this.disposed = false;

    return new Promise<JoinedRoomSnapshot>((resolve, reject) => {
      let wsUrl: string;
      try {
        wsUrl = this.buildWsUrl();
      } catch (err) {
        reject(err instanceof Error ? err : new Error('WebSocket unavailable'));
        return;
      }

      let settled = false;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error('Zeitüberschreitung beim Verbinden mit dem Multiplayer-Server.'));
        }
      }, 8000);

      ws.onopen = () => {
        this.connected = true;
        ws.send(JSON.stringify(initialMsg));
      };

      ws.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'room:error') {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            ws.close();
            reject(new Error(msg.message));
          }
          return;
        }

        if (msg.type === 'room:joined') {
          this.roomCode = msg.code;
          this.localPlayerId = msg.playerId;
          this.isHost = msg.isHost;
          this.peers.clear();
          for (const p of msg.players) {
            this.peers.set(p.id, p);
          }
          this.chat = [...msg.chat];
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve({
              code: msg.code,
              playerId: msg.playerId,
              isHost: msg.isHost,
              players: msg.players,
              world: msg.world,
              chat: msg.chat,
            });
          }
          this.callbacks.onRoomUpdated?.(this.getHudInfo());
          return;
        }

        this.handleLiveMessage(msg);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error('Multiplayer-Verbindung zum Server fehlgeschlagen.'));
        }
      };

      ws.onclose = () => {
        clearTimeout(timeout);
        const wasConnectedInRoom = Boolean(this.roomCode) && !this.disposed;
        this.connected = false;
        if (!settled) {
          settled = true;
          reject(new Error('Verbindung zum Multiplayer-Server geschlossen.'));
        } else if (wasConnectedInRoom) {
          this.roomCode = null;
          this.peers.clear();
          this.callbacks.onDisconnected?.('Verbindung zum Raum getrennt.');
        }
      };
    });
  }

  private handleLiveMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'player:joined': {
        this.peers.set(msg.player.id, msg.player);
        this.callbacks.onPlayerJoined?.(msg.player);
        this.callbacks.onRoomUpdated?.(this.getHudInfo());
        break;
      }
      case 'player:left': {
        this.peers.delete(msg.playerId);
        if (msg.newHostId && msg.newHostId === this.localPlayerId) {
          this.isHost = true;
        }
        this.callbacks.onPlayerLeft?.(msg.playerId);
        this.callbacks.onRoomUpdated?.(this.getHudInfo());
        break;
      }
      case 'player:state': {
        this.peers.set(msg.player.id, msg.player);
        this.callbacks.onPlayerState?.(msg.player);
        break;
      }
      case 'player:shot': {
        this.callbacks.onPlayerShot?.(msg);
        break;
      }
      case 'player:hit': {
        this.callbacks.onPlayerHit?.(msg);
        break;
      }
      case 'world:sync': {
        if (msg.byPlayerId !== this.localPlayerId) {
          this.callbacks.onWorldSync?.(msg.world);
        }
        break;
      }
      case 'room:chat': {
        if (!this.chat.some((c) => c.id === msg.message.id)) {
          this.chat.push(msg.message);
          if (this.chat.length > 25) this.chat.shift();
        }
        this.callbacks.onChatMessage?.(msg.message);
        this.callbacks.onRoomUpdated?.(this.getHudInfo());
        break;
      }
    }
  }

  public async createRoom(
    playerName: string,
    timePreset: TimePreset,
    weather: WeatherMode = 'clear',
  ): Promise<JoinedRoomSnapshot> {
    this.localPlayerName = playerName.trim() || 'Player';
    return this.openSocketAndSend({
      type: 'room:create',
      playerName: this.localPlayerName,
      timePreset,
      weather,
    });
  }

  public async joinRoom(code: string, playerName: string): Promise<JoinedRoomSnapshot> {
    this.localPlayerName = playerName.trim() || 'Player';
    return this.openSocketAndSend({
      type: 'room:join',
      code,
      playerName: this.localPlayerName,
    });
  }

  public sendState(state: PlayerSyncPayload): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'player:state', state } satisfies ClientMessage));
  }

  public sendShoot(payload: {
    originX: number;
    originY: number;
    originZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    weapon: WeaponId;
    damage: number;
    range: number;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'player:shoot', ...payload } satisfies ClientMessage));
  }

  public sendWorldSync(patch: { timePreset?: TimePreset; weather?: WeatherMode; hour?: number }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode || !this.isHost) return;
    this.ws.send(JSON.stringify({ type: 'world:sync', ...patch } satisfies ClientMessage));
  }

  public sendChat(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    const cleaned = text.trim();
    if (!cleaned) return;
    this.ws.send(JSON.stringify({ type: 'room:chat', text: cleaned } satisfies ClientMessage));
  }

  public leaveRoom(): void {
    this.disposed = true;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
      try {
        this.ws.send(JSON.stringify({ type: 'room:leave' } satisfies ClientMessage));
      } catch {
        // ignore close send failure
      }
    }
    this.closeSocketOnly();
    this.roomCode = null;
    this.localPlayerId = null;
    this.isHost = false;
    this.peers.clear();
    this.chat = [];
    this.callbacks.onRoomUpdated?.(this.getHudInfo());
  }

  private closeSocketOnly(): void {
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connected = false;
  }

  public dispose(): void {
    this.leaveRoom();
  }
}
