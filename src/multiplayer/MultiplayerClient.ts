import Peer, { type DataConnection } from 'peerjs';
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
import {
  RoomManager,
  generateRandomRoomCode,
  isStaticOnlyHost,
  makePeerIdForRoom,
  normalizeRoomCode,
} from './roomManager.ts';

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

class BackendUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackendUnavailableError';
  }
}

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private transport: 'ws' | 'http' | 'p2p-host' | 'p2p-peer' | null = null;
  private pollTimer: number | null = null;
  private pollInFlight = false;
  private stateSendInFlight = false;
  private lastHttpStateSentAt = 0;

  // Serverless WebRTC P2P state (for GitHub Pages / 1:1 Offline HTML / static hosts)
  private p2pPeer: Peer | null = null;
  private p2pHostConn: DataConnection | null = null;
  private p2pClientConns = new Map<string, DataConnection>();
  private p2pManager: RoomManager | null = null;
  private lastP2pStateSentAt = 0;

  private roomCode: string | null = null;
  private localPlayerId: string | null = null;
  private localPlayerName = 'Player';
  private isHost = false;
  private connected = false;
  private pvpEnabled = true;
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
      pvpEnabled: this.pvpEnabled,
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

  private isStaticHost(): boolean {
    if (typeof window === 'undefined') return false;
    return isStaticOnlyHost(
      window.location.protocol,
      window.location.hostname,
      Boolean(this.getServerOriginOverride()),
    );
  }

  private buildHttpBase(): string {
    const override = this.getServerOriginOverride();
    if (override) return override;
    if (window.location.protocol === 'file:') {
      throw new BackendUnavailableError('Offline file');
    }
    return window.location.origin;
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
    this.pvpEnabled = typeof snap.world?.pvpEnabled === 'boolean' ? snap.world.pvpEnabled : true;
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
        reject(err instanceof Error ? err : new BackendUnavailableError('WebSocket unavailable'));
        return;
      }

      let settled = false;
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        reject(new BackendUnavailableError('WS_TRANSPORT_FAILED'));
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
          reject(new BackendUnavailableError('WS_TRANSPORT_FAILED'));
        }
      }, 3200);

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
          reject(new BackendUnavailableError('WS_TRANSPORT_FAILED'));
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
          reject(new BackendUnavailableError('WS_TRANSPORT_FAILED'));
        } else if (wasConnectedInRoom && activeCode) {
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
      throw new BackendUnavailableError(`No JSON API at ${base}${endpoint}`);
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
          world?: RoomWorldState;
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
        if (data.world && typeof data.world.pvpEnabled === 'boolean' && data.world.pvpEnabled !== this.pvpEnabled) {
          this.pvpEnabled = data.world.pvpEnabled;
          this.callbacks.onWorldSync?.(data.world);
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

  // =========================================================================
  // SERVERLESS P2P (WebRTC via PeerJS) FOR GITHUB PAGES & OFFLINE 1:1 HTML
  // =========================================================================

  private broadcastP2P(msg: ServerMessage, excludePeerId?: string): void {
    for (const [peerId, conn] of this.p2pClientConns.entries()) {
      if (peerId === excludePeerId) continue;
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // ignore transient send error on closing channel
        }
      }
    }
  }

  private processHostActionP2P(senderId: string, msg: ClientMessage): void {
    const mgr = this.p2pManager;
    if (!mgr || !msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'player:state': {
        const updated = mgr.updatePlayerState(senderId, msg.state);
        if (updated) {
          const out: ServerMessage = { type: 'player:state', player: updated.player };
          this.broadcastP2P(out, senderId);
          if (senderId !== this.localPlayerId) {
            this.handleLiveMessage(out);
          }
        }
        break;
      }
      case 'player:shoot': {
        const res = mgr.processShoot(senderId, msg);
        if (res) {
          const shotMsg: ServerMessage = {
            type: 'player:shot',
            shooterId: res.shooterId,
            originX: res.originX,
            originY: res.originY,
            originZ: res.originZ,
            dirX: res.dirX,
            dirY: res.dirY,
            dirZ: res.dirZ,
            weapon: res.weapon,
            hitX: res.hitX,
            hitY: res.hitY,
            hitZ: res.hitZ,
          };
          this.broadcastP2P(shotMsg, senderId);
          if (senderId !== this.localPlayerId) {
            this.handleLiveMessage(shotMsg);
          }
          if (res.hitTarget) {
            const hitMsg: ServerMessage = {
              type: 'player:hit',
              targetId: res.hitTarget.targetId,
              shooterId: res.shooterId,
              shooterName: res.shooterName,
              damage: res.hitTarget.damage,
              weapon: res.weapon,
              fatal: res.hitTarget.fatal,
            };
            this.broadcastP2P(hitMsg);
            this.handleLiveMessage(hitMsg);
          }
        }
        break;
      }
      case 'world:sync': {
        const synced = mgr.syncWorld(senderId, msg);
        if (synced) {
          this.pvpEnabled = synced.world.pvpEnabled;
          const out: ServerMessage = {
            type: 'world:sync',
            world: synced.world,
            byPlayerId: senderId,
          };
          this.broadcastP2P(out, senderId);
          this.callbacks.onRoomUpdated?.(this.getHudInfo());
        }
        break;
      }
      case 'room:chat': {
        const chatRes = mgr.addChat(senderId, msg.text);
        if (chatRes) {
          const out: ServerMessage = { type: 'room:chat', message: chatRes.message };
          this.broadcastP2P(out);
          this.handleLiveMessage(out);
        }
        break;
      }
      case 'room:leave': {
        const conn = this.p2pClientConns.get(senderId);
        if (conn) {
          this.p2pClientConns.delete(senderId);
          try {
            conn.close();
          } catch {
            // ignore
          }
        }
        const left = mgr.leaveRoom(senderId);
        if (left && !left.roomDeleted) {
          const out: ServerMessage = {
            type: 'player:left',
            playerId: left.playerId,
            newHostId: left.newHostId,
          };
          this.broadcastP2P(out);
          this.handleLiveMessage(out);
        }
        break;
      }
    }
  }

  private createRoomP2PAttempt(
    candidateCode: string,
    playerName: string,
    timePreset: TimePreset,
    weather: WeatherMode,
  ): Promise<JoinedRoomSnapshot> {
    this.closeTransportOnly();
    this.disposed = false;

    return new Promise<JoinedRoomSnapshot>((resolve, reject) => {
      const peerId = makePeerIdForRoom(candidateCode);
      let settled = false;
      const peer = new Peer(peerId, { config: ICE_CONFIG, debug: 0 });
      this.p2pPeer = peer;

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.closeTransportOnly();
          reject(new Error('Verbindung zum P2P-Raumdienst hat zu lange gedauert. Bitte erneut versuchen.'));
        }
      }, 9000);

      peer.on('open', (openId) => {
        if (settled || this.disposed) return;
        clearTimeout(timer);
        settled = true;

        const mgr = new RoomManager();
        this.p2pManager = mgr;
        const created = mgr.createRoom(openId, playerName, timePreset, weather, candidateCode);
        this.transport = 'p2p-host';

        const snap: JoinedRoomSnapshot = {
          code: created.code,
          playerId: openId,
          isHost: true,
          players: Array.from(created.room.players.values()),
          world: created.room.world,
          chat: created.room.chat,
        };
        this.applyJoinedSnapshot(snap);
        resolve(snap);
      });

      peer.on('connection', (conn) => {
        const remoteId = conn.peer;
        let joinedPeer = false;

        conn.on('data', (raw) => {
          const msg = raw as ClientMessage;
          if (!msg || typeof msg.type !== 'string') return;

          if (msg.type === 'room:join') {
            if (!this.p2pManager) return;
            const joined = this.p2pManager.joinRoom(remoteId, msg.code, msg.playerName);
            if (!joined.ok) {
              conn.send({ type: 'room:error', message: joined.error } satisfies ServerMessage);
              window.setTimeout(() => {
                try {
                  conn.close();
                } catch {
                  // ignore
                }
              }, 250);
              return;
            }
            joinedPeer = true;
            this.p2pClientConns.set(remoteId, conn);
            const joinedPayload: ServerMessage = {
              type: 'room:joined',
              code: joined.room.code,
              playerId: remoteId,
              isHost: false,
              players: Array.from(joined.room.players.values()),
              world: joined.room.world,
              chat: joined.room.chat,
            };
            conn.send(joinedPayload);

            const joinBroadcast: ServerMessage = { type: 'player:joined', player: joined.player };
            this.broadcastP2P(joinBroadcast, remoteId);
            this.handleLiveMessage(joinBroadcast);
            return;
          }

          if (joinedPeer) {
            this.processHostActionP2P(remoteId, msg);
          }
        });

        conn.on('close', () => {
          this.p2pClientConns.delete(remoteId);
          if (!this.p2pManager || !joinedPeer) return;
          const left = this.p2pManager.leaveRoom(remoteId);
          if (left && !left.roomDeleted) {
            const out: ServerMessage = {
              type: 'player:left',
              playerId: left.playerId,
              newHostId: left.newHostId,
            };
            this.broadcastP2P(out);
            this.handleLiveMessage(out);
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.closeTransportOnly();
          const errType = (err as { type?: string }).type || '';
          if (errType === 'unavailable-id') {
            reject(new Error('P2P_ID_TAKEN'));
          } else {
            reject(new Error('P2P-Verbindung fehlgeschlagen. Bitte Internetverbindung prüfen und erneut versuchen.'));
          }
        }
      });
    });
  }

  private async createRoomP2P(
    playerName: string,
    timePreset: TimePreset,
    weather: WeatherMode,
  ): Promise<JoinedRoomSnapshot> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = generateRandomRoomCode();
      try {
        return await this.createRoomP2PAttempt(code, playerName, timePreset, weather);
      } catch (err) {
        if (err instanceof Error && err.message === 'P2P_ID_TAKEN' && attempt < 2) {
          continue;
        }
        throw err;
      }
    }
    throw new Error('Konnte keinen freien Raum-Code reservieren.');
  }

  private joinRoomP2P(rawCode: string, playerName: string): Promise<JoinedRoomSnapshot> {
    const cleanCode = normalizeRoomCode(rawCode);
    if (cleanCode.length < 4) {
      return Promise.reject(new RoomLogicError('Bitte gib einen gültigen Raum-Code ein.'));
    }

    this.closeTransportOnly();
    this.disposed = false;

    return new Promise<JoinedRoomSnapshot>((resolve, reject) => {
      let settled = false;
      const peer = new Peer({ config: ICE_CONFIG, debug: 0 });
      this.p2pPeer = peer;

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.closeTransportOnly();
          reject(
            new RoomLogicError(
              `Raum "${cleanCode}" antwortet nicht. Prüfe, ob der Host noch im Spiel ist.`,
            ),
          );
        }
      }, 10000);

      peer.on('open', () => {
        if (settled || this.disposed) return;
        const hostPeerId = makePeerIdForRoom(cleanCode);
        const conn = peer.connect(hostPeerId, { reliable: true, serialization: 'json' });
        this.p2pHostConn = conn;

        conn.on('open', () => {
          conn.send({
            type: 'room:join',
            code: cleanCode,
            playerName,
          } satisfies ClientMessage);
        });

        conn.on('data', (raw) => {
          const msg = raw as ServerMessage;
          if (!msg || typeof msg.type !== 'string') return;

          if (msg.type === 'room:error') {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              this.closeTransportOnly();
              reject(new RoomLogicError(msg.message));
            }
            return;
          }

          if (msg.type === 'room:joined') {
            this.transport = 'p2p-peer';
            const snap: JoinedRoomSnapshot = {
              code: msg.code,
              playerId: msg.playerId,
              isHost: false,
              players: msg.players,
              world: msg.world,
              chat: msg.chat,
            };
            this.applyJoinedSnapshot(snap);
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(snap);
            }
            return;
          }

          this.handleLiveMessage(msg);
        });

        conn.on('close', () => {
          clearTimeout(timer);
          const active = Boolean(this.roomCode) && !this.disposed;
          if (!settled) {
            settled = true;
            this.closeTransportOnly();
            reject(new RoomLogicError(`Verbindung zu Raum "${cleanCode}" wurde geschlossen.`));
          } else if (active) {
            this.closeTransportOnly();
            this.roomCode = null;
            this.peers.clear();
            this.callbacks.onDisconnected?.('Host hat den Raum verlassen.');
          }
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.closeTransportOnly();
            reject(new RoomLogicError(`Konnte keine P2P-Verbindung zu Raum "${cleanCode}" herstellen.`));
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.closeTransportOnly();
          const errType = (err as { type?: string }).type || '';
          if (errType === 'peer-unavailable') {
            reject(new RoomLogicError(`Raum-Code "${cleanCode}" wurde nicht gefunden (Host offline).`));
          } else {
            reject(new Error(`Beitritt fehlgeschlagen (${errType || 'P2P-Fehler'}).`));
          }
        }
      });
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
        if (typeof msg.world.pvpEnabled === 'boolean') {
          this.pvpEnabled = msg.world.pvpEnabled;
        }
        if (msg.byPlayerId !== this.localPlayerId) {
          this.callbacks.onWorldSync?.(msg.world);
        }
        this.callbacks.onRoomUpdated?.(this.getHudInfo());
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

    if (this.isStaticHost()) {
      return this.createRoomP2P(this.localPlayerName, timePreset, weather);
    }

    try {
      return await this.openSocketAndSend({
        type: 'room:create',
        playerName: this.localPlayerName,
        timePreset,
        weather,
      });
    } catch (err) {
      if (err instanceof RoomLogicError) throw err;
      try {
        return await this.createRoomHttp(this.localPlayerName, timePreset, weather);
      } catch (httpErr) {
        if (httpErr instanceof RoomLogicError) throw httpErr;
        if (httpErr instanceof BackendUnavailableError) {
          return this.createRoomP2P(this.localPlayerName, timePreset, weather);
        }
        throw httpErr;
      }
    }
  }

  public async joinRoom(code: string, playerName: string): Promise<JoinedRoomSnapshot> {
    this.localPlayerName = playerName.trim() || 'Player';
    this.disposed = false;

    if (this.isStaticHost()) {
      return this.joinRoomP2P(code, this.localPlayerName);
    }

    try {
      return await this.openSocketAndSend({
        type: 'room:join',
        code,
        playerName: this.localPlayerName,
      });
    } catch (err) {
      if (err instanceof RoomLogicError) throw err;
      try {
        return await this.joinRoomHttp(code, this.localPlayerName);
      } catch (httpErr) {
        if (httpErr instanceof RoomLogicError) throw httpErr;
        if (httpErr instanceof BackendUnavailableError) {
          return this.joinRoomP2P(code, this.localPlayerName);
        }
        throw httpErr;
      }
    }
  }

  private sendAction(msg: ClientMessage): void {
    if (!this.roomCode) return;

    if (this.transport === 'p2p-host' && this.localPlayerId) {
      if (msg.type === 'player:state') {
        const now = performance.now();
        if (now - this.lastP2pStateSentAt < 50) return;
        this.lastP2pStateSentAt = now;
      }
      this.processHostActionP2P(this.localPlayerId, msg);
      return;
    }

    if (this.transport === 'p2p-peer' && this.p2pHostConn && this.p2pHostConn.open) {
      if (msg.type === 'player:state') {
        const now = performance.now();
        if (now - this.lastP2pStateSentAt < 50) return;
        this.lastP2pStateSentAt = now;
      }
      try {
        this.p2pHostConn.send(msg);
      } catch {
        // ignore send failure on closing channel
      }
      return;
    }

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
    splashRadius?: number;
  }): void {
    this.sendAction({ type: 'player:shoot', ...payload });
  }

  public sendWorldSync(patch: {
    timePreset?: TimePreset;
    weather?: WeatherMode;
    hour?: number;
    pvpEnabled?: boolean;
  }): void {
    if (!this.isHost) return;
    if (typeof patch.pvpEnabled === 'boolean') {
      this.pvpEnabled = patch.pvpEnabled;
      this.callbacks.onRoomUpdated?.(this.getHudInfo());
    }
    this.sendAction({ type: 'world:sync', ...patch });
  }

  public sendChat(text: string): void {
    const cleaned = text.trim();
    if (!cleaned) return;
    this.sendAction({ type: 'room:chat', text: cleaned });
  }

  public leaveRoom(): void {
    this.disposed = true;
    if (this.transport === 'p2p-peer' && this.p2pHostConn && this.p2pHostConn.open && this.roomCode) {
      try {
        this.p2pHostConn.send({ type: 'room:leave' } satisfies ClientMessage);
      } catch {
        // ignore
      }
    } else if (this.transport === 'ws' && this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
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
    if (this.p2pHostConn) {
      try {
        this.p2pHostConn.close();
      } catch {
        // ignore
      }
      this.p2pHostConn = null;
    }
    for (const conn of this.p2pClientConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.p2pClientConns.clear();
    this.p2pManager = null;
    if (this.p2pPeer) {
      try {
        this.p2pPeer.destroy();
      } catch {
        // ignore
      }
      this.p2pPeer = null;
    }
    this.transport = null;
    this.connected = false;
  }

  public dispose(): void {
    this.leaveRoom();
  }
}
