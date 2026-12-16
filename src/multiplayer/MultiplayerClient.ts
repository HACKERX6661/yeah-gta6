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

class RoomLogicError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomLogicError';
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private transport: 'ws' | 'http' | null = null;
  private pollTimer: number | null = null;
  private pollInFlight = false;
  private stateSendInFlight = false;
  private lastHttpStateSentAt = 0;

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

  public getLocalPlayerId(): string | null {
    return this.localPlayerId;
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

  private getServerOriginOverride(): string | null {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('server')?.trim();
      if (raw && /^https?:\/\//i.test(raw)) {
        return raw.replace(/\/+$/, '');
      }
    } catch {
      // ignore
    }
    return null;
  }

  private buildHttpBase(): string {
    if (window.location.protocol === 'file:') {
      const override = this.getServerOriginOverride();
      if (override) return override;
      throw new Error('Multiplayer benötigt die Web-Version (im Offline-HTML nur Singleplayer verfügbar).');
    }
    return this.getServerOriginOverride() ?? window.location.origin;
  }

  private buildWsUrl(): string {
    const httpBase = this.buildHttpBase();
    const u = new URL(httpBase);
    const proto = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${u.host}/ws`;
  }

  private applyJoinedSnapshot(snap: JoinedRoomSnapshot): void {
    this.roomCode = snap.code;
    this.localPlayerId = snap.playerId;
    this.isHost = snap.isHost;
    this.connected = true;
    this.peers.clear();
    for (const p of snap.players) {
      this.peers.set(p.id, p);
    }
    this.chat = [...snap.chat];
    this.callbacks.onRoomUpdated?.(this.getHudInfo());
  }

  private openSocketAndSend(initialMsg: ClientMessage): Promise<JoinedRoomSnapshot> {
    this.closeTransportOnly();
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
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        reject(new Error('WS_TRANSPORT_FAILED'));
        return;
      }
      this.ws = ws;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error('WS_TRANSPORT_FAILED'));
        }
      }, 3600);

      ws.onopen = () => {
        this.transport = 'ws';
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
            reject(new RoomLogicError(msg.message));
          }
          return;
        }

        if (msg.type === 'room:joined') {
          const snap: JoinedRoomSnapshot = {
            code: msg.code,
            playerId: msg.playerId,
            isHost: msg.isHost,
            players: msg.players,
            world: msg.world,
            chat: msg.chat,
          };
          this.applyJoinedSnapshot(snap);
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(snap);
          }
          return;
        }

        this.handleLiveMessage(msg);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error('WS_TRANSPORT_FAILED'));
        }
      };

      ws.onclose = () => {
        clearTimeout(timeout);
        const activeCode = this.roomCode;
        const wasConnectedInRoom = Boolean(activeCode) && !this.disposed;
        this.connected = false;
        this.ws = null;
        if (!settled) {
          settled = true;
          reject(new Error('WS_TRANSPORT_FAILED'));
        } else if (wasConnectedInRoom && activeCode) {
          // Attempt seamless HTTP rejoin before dropping the player!
          this.attemptHttpRecovery(activeCode);
        }
      };
    });
  }

  private async attemptHttpRecovery(code: string): Promise<void> {
    if (this.disposed) return;
    try {
      const snap = await this.joinRoomHttp(code, this.localPlayerName);
      for (const peer of snap.players) {
        if (peer.id !== snap.playerId) {
          this.callbacks.onPlayerState?.(peer);
        }
      }
      this.callbacks.onRoomUpdated?.(this.getHudInfo());
    } catch {
      if (!this.disposed) {
        this.roomCode = null;
        this.peers.clear();
        this.callbacks.onDisconnected?.('Verbindung zum Raum getrennt.');
      }
    }
  }

  private async postJson<T>(endpoint: string, payload: unknown): Promise<T> {
    const base = this.buildHttpBase();
    const res = await fetch(`${base}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let parsed: T & { ok?: boolean; error?: string };
    try {
      parsed = JSON.parse(text) as T & { ok?: boolean; error?: string };
    } catch {
      if (window.location.hostname.endsWith('github.io')) {
        throw new RoomLogicError(
          'Multiplayer benötigt den Web-Server (auf GitHub Pages ist nur Singleplayer verfügbar).',
        );
      }
      throw new Error(`Multiplayer-Server hat unerwartet geantwortet (HTTP ${res.status}).`);
    }
    if (!res.ok) {
      throw new Error(parsed.error || `Serverfehler (HTTP ${res.status}).`);
    }
    return parsed;
  }

  private async createRoomHttp(
    playerName: string,
    timePreset: TimePreset,
    weather: WeatherMode,
  ): Promise<JoinedRoomSnapshot> {
    const res = await this.postJson<{
      ok: boolean;
      error?: string;
      code: string;
      playerId: string;
      isHost: boolean;
      players: RemotePlayerState[];
      world: RoomWorldState;
      chat: MultiplayerChatMessage[];
    }>('/api/mp/create', { playerName, timePreset, weather });

    if (!res.ok) {
      throw new RoomLogicError(res.error || 'Raum konnte nicht erstellt werden.');
    }

    const snap: JoinedRoomSnapshot = {
      code: res.code,
      playerId: res.playerId,
      isHost: res.isHost,
      players: res.players,
      world: res.world,
      chat: res.chat,
    };
    this.transport = 'http';
    this.applyJoinedSnapshot(snap);
    this.startHttpPolling();
    return snap;
  }

  private async joinRoomHttp(code: string, playerName: string): Promise<JoinedRoomSnapshot> {
    const res = await this.postJson<{
      ok: boolean;
      error?: string;
      code: string;
      playerId: string;
      isHost: boolean;
      players: RemotePlayerState[];
      world: RoomWorldState;
      chat: MultiplayerChatMessage[];
    }>('/api/mp/join', { code, playerName });

    if (!res.ok) {
      throw new RoomLogicError(res.error || 'Beitritt fehlgeschlagen.');
    }

    const snap: JoinedRoomSnapshot = {
      code: res.code,
      playerId: res.playerId,
      isHost: res.isHost,
      players: res.players,
      world: res.world,
      chat: res.chat,
    };
    this.transport = 'http';
    this.applyJoinedSnapshot(snap);
    this.startHttpPolling();
    return snap;
  }

  private startHttpPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
    }
    let consecutiveFailures = 0;

    this.pollTimer = window.setInterval(async () => {
      if (this.disposed || this.transport !== 'http' || !this.roomCode || !this.localPlayerId) return;
      if (this.pollInFlight) return;
      this.pollInFlight = true;
      try {
        const base = this.buildHttpBase();
        const url = `${base}/api/mp/poll?code=${encodeURIComponent(this.roomCode)}&playerId=${encodeURIComponent(this.localPlayerId)}`;
        const res = await fetch(url, { cache: 'no-store' });
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          isHost?: boolean;
          players?: RemotePlayerState[];
          events?: ServerMessage[];
        };
        if (!data.ok) {
          throw new RoomLogicError(data.error || 'Verbindung zum Raum getrennt.');
        }
        consecutiveFailures = 0;

        const prevPeerIds = new Set(this.peers.keys());
        const nextIds = new Set<string>();
        let countChanged = false;

        if (typeof data.isHost === 'boolean' && data.isHost !== this.isHost) {
          this.isHost = data.isHost;
          countChanged = true;
        }

        if (Array.isArray(data.players)) {
          for (const p of data.players) {
            nextIds.add(p.id);
            const existed = this.peers.has(p.id);
            this.peers.set(p.id, p);
            if (!existed && p.id !== this.localPlayerId) {
              this.callbacks.onPlayerJoined?.(p);
              countChanged = true;
            } else if (p.id !== this.localPlayerId) {
              this.callbacks.onPlayerState?.(p);
            }
          }
          for (const oldId of prevPeerIds) {
            if (!nextIds.has(oldId)) {
              this.peers.delete(oldId);
              this.callbacks.onPlayerLeft?.(oldId);
              countChanged = true;
            }
          }
        }

        if (Array.isArray(data.events)) {
          for (const ev of data.events) {
            if (ev.type === 'player:shot' || ev.type === 'player:hit' || ev.type === 'world:sync' || ev.type === 'room:chat') {
              this.handleLiveMessage(ev);
            }
          }
        }

        if (countChanged) {
          this.callbacks.onRoomUpdated?.(this.getHudInfo());
        }
      } catch (err) {
        if (err instanceof RoomLogicError) {
          this.closeTransportOnly();
          this.roomCode = null;
          this.peers.clear();
          this.callbacks.onDisconnected?.(err.message);
        } else {
          consecutiveFailures += 1;
          if (consecutiveFailures >= 8) {
            this.closeTransportOnly();
            this.roomCode = null;
            this.peers.clear();
            this.callbacks.onDisconnected?.('Verbindung zum Raum unterbrochen.');
          }
        }
      } finally {
        this.pollInFlight = false;
      }
    }, 90);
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
    this.disposed = false;
    try {
      return await this.openSocketAndSend({
        type: 'room:create',
        playerName: this.localPlayerName,
        timePreset,
        weather,
      });
    } catch (err) {
      if (err instanceof RoomLogicError) throw err;
      // WebSocket blocked or failed -> seamless HTTP REST + Polling fallback
      return this.createRoomHttp(this.localPlayerName, timePreset, weather);
    }
  }

  public async joinRoom(code: string, playerName: string): Promise<JoinedRoomSnapshot> {
    this.localPlayerName = playerName.trim() || 'Player';
    this.disposed = false;
    try {
      return await this.openSocketAndSend({
        type: 'room:join',
        code,
        playerName: this.localPlayerName,
      });
    } catch (err) {
      if (err instanceof RoomLogicError) throw err;
      // WebSocket blocked or failed -> seamless HTTP REST + Polling fallback
      return this.joinRoomHttp(code, this.localPlayerName);
    }
  }

  private sendAction(msg: ClientMessage): void {
    if (!this.roomCode) return;
    if (this.transport === 'ws' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    if (this.transport === 'http' && this.localPlayerId) {
      if (msg.type === 'player:state') {
        const now = performance.now();
        if (this.stateSendInFlight || now - this.lastHttpStateSentAt < 85) return;
        this.stateSendInFlight = true;
        this.lastHttpStateSentAt = now;
      }
      const base = this.buildHttpBase();
      fetch(`${base}/api/mp/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: this.localPlayerId, payload: msg }),
      })
        .catch(() => undefined)
        .finally(() => {
          if (msg.type === 'player:state') {
            this.stateSendInFlight = false;
          }
        });
    }
  }

  public sendState(state: PlayerSyncPayload): void {
    this.sendAction({ type: 'player:state', state });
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
    this.sendAction({ type: 'player:shoot', ...payload });
  }

  public sendWorldSync(patch: { timePreset?: TimePreset; weather?: WeatherMode; hour?: number }): void {
    if (!this.isHost) return;
    this.sendAction({ type: 'world:sync', ...patch });
  }

  public sendChat(text: string): void {
    const cleaned = text.trim();
    if (!cleaned) return;
    this.sendAction({ type: 'room:chat', text: cleaned });
  }

  public leaveRoom(): void {
    this.disposed = true;
    if (this.transport === 'ws' && this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
      try {
        this.ws.send(JSON.stringify({ type: 'room:leave' } satisfies ClientMessage));
      } catch {
        // ignore close send failure
      }
    } else if (this.transport === 'http' && this.localPlayerId && this.roomCode) {
      try {
        const base = this.buildHttpBase();
        fetch(`${base}/api/mp/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerId: this.localPlayerId, payload: { type: 'room:leave' } }),
          keepalive: true,
        }).catch(() => undefined);
      } catch {
        // ignore
      }
    }
    this.closeTransportOnly();
    this.roomCode = null;
    this.localPlayerId = null;
    this.isHost = false;
    this.peers.clear();
    this.chat = [];
    this.callbacks.onRoomUpdated?.(this.getHudInfo());
  }

  private closeTransportOnly(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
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
    this.transport = null;
    this.connected = false;
  }

  public dispose(): void {
    this.leaveRoom();
  }
}
