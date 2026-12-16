import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import type { ClientMessage, ServerMessage } from './src/multiplayer/protocol.ts';
import { RoomManager } from './src/multiplayer/roomManager.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  const manager = new RoomManager();
  const sockets = new Map<string, WebSocket>();
  let nextSocketNum = 1;

  const sendTo = (socketId: string, msg: ServerMessage) => {
    const ws = sockets.get(socketId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  };

  const broadcastRoom = (code: string, msg: ServerMessage, excludeSocketId?: string) => {
    const memberIds = manager.getRoomMemberIds(code, excludeSocketId);
    const serialized = JSON.stringify(msg);
    for (const id of memberIds) {
      const ws = sockets.get(id);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: manager.getRoomCount() });
  });

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const socketId = `p-${nextSocketNum++}-${Math.random().toString(36).slice(2, 6)}`;
    sockets.set(socketId, ws);
    let alive = true;

    ws.on('pong', () => {
      alive = true;
    });

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        sendTo(socketId, { type: 'room:error', message: 'Invalid WebSocket payload' });
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'room:create': {
          const created = manager.createRoom(socketId, msg.playerName, msg.timePreset, msg.weather);
          sendTo(socketId, {
            type: 'room:joined',
            code: created.code,
            playerId: socketId,
            isHost: true,
            players: Array.from(created.room.players.values()),
            world: created.room.world,
            chat: created.room.chat,
          });
          break;
        }
        case 'room:join': {
          const joined = manager.joinRoom(socketId, msg.code, msg.playerName);
          if (!joined.ok) {
            sendTo(socketId, { type: 'room:error', message: joined.error });
            return;
          }
          sendTo(socketId, {
            type: 'room:joined',
            code: joined.room.code,
            playerId: socketId,
            isHost: joined.room.hostId === socketId,
            players: Array.from(joined.room.players.values()),
            world: joined.room.world,
            chat: joined.room.chat,
          });
          broadcastRoom(joined.room.code, { type: 'player:joined', player: joined.player }, socketId);
          break;
        }
        case 'room:leave': {
          const left = manager.leaveRoom(socketId);
          if (left && !left.roomDeleted) {
            broadcastRoom(left.code, {
              type: 'player:left',
              playerId: left.playerId,
              newHostId: left.newHostId,
            });
          }
          break;
        }
        case 'player:state': {
          const updated = manager.updatePlayerState(socketId, msg.state);
          if (updated) {
            broadcastRoom(updated.code, { type: 'player:state', player: updated.player }, socketId);
          }
          break;
        }
        case 'player:shoot': {
          const res = manager.processShoot(socketId, msg);
          if (res) {
            broadcastRoom(
              res.code,
              {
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
              },
              socketId,
            );
            if (res.hitTarget) {
              broadcastRoom(res.code, {
                type: 'player:hit',
                targetId: res.hitTarget.targetId,
                shooterId: res.shooterId,
                shooterName: res.shooterName,
                damage: res.hitTarget.damage,
                weapon: res.weapon,
                fatal: res.hitTarget.fatal,
              });
            }
          }
          break;
        }
        case 'world:sync': {
          const synced = manager.syncWorld(socketId, msg);
          if (synced) {
            broadcastRoom(synced.code, {
              type: 'world:sync',
              world: synced.world,
              byPlayerId: socketId,
            });
          }
          break;
        }
        case 'room:chat': {
          const chatRes = manager.addChat(socketId, msg.text);
          if (chatRes) {
            broadcastRoom(chatRes.code, { type: 'room:chat', message: chatRes.message });
          }
          break;
        }
      }
    });

    const heartbeat = setInterval(() => {
      if (!alive) {
        ws.terminate();
        return;
      }
      alive = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }, 20000);

    ws.on('close', () => {
      clearInterval(heartbeat);
      sockets.delete(socketId);
      const left = manager.leaveRoom(socketId);
      if (left && !left.roomDeleted) {
        broadcastRoom(left.code, {
          type: 'player:left',
          playerId: left.playerId,
          newHostId: left.newHostId,
        });
      }
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.get('/vice-coast-1zu1.html', (_req, res) => {
      const standalonePath = path.join(distDir, 'vice-coast-1zu1.html');
      if (!fs.existsSync(standalonePath)) {
        res.status(404).send('Standalone bundle missing');
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="vice-coast-1zu1.html"');
      res.sendFile(standalonePath);
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vice Coast server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
