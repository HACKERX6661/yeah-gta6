import React, { useEffect, useRef } from 'react';
import { HudSnapshot, WorldBlueprint } from '../game/types';
import { RIVER_MAX_X, RIVER_MIN_X, SOUTH_BAY_Z, riverCenterZ } from '../game/worldGen';

interface MinimapProps {
  hud: HudSnapshot;
  world: WorldBlueprint | null;
}

export const Minimap: React.FC<MinimapProps> = ({ hud, world }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !world) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const scale = 0.72; // pixels per world meter

    ctx.clearRect(0, 0, size, size);

    // Base land background
    ctx.fillStyle = '#1f2b22';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    // Rotate map opposite player yaw so player arrow points UP like GTA radar
    ctx.rotate(hud.playerYaw + Math.PI);

    const toMap = (wx: number, wz: number): [number, number] => [
      (wx - hud.playerX) * scale,
      (wz - hud.playerZ) * scale,
    ];

    // Mountain backdrop west & north (expanded 1440m world with open highway passes)
    ctx.fillStyle = '#2d3748';
    const [mx0, mz0] = toMap(-720, -720);
    ctx.fillRect(mx0, mz0, 362 * scale, 1440 * scale);
    ctx.fillRect(mx0, mz0, 814 * scale, 430 * scale);

    // Golden beach strip
    ctx.fillStyle = '#a68b5b';
    const [bx, bz] = toMap(94, -720);
    ctx.fillRect(bx, bz, 44 * scale, (SOUTH_BAY_Z + 720) * scale);

    // Ocean & South Bay water
    ctx.fillStyle = '#0c4a6e';
    const [ox, oz] = toMap(134, -720);
    ctx.fillRect(ox, oz, 620 * scale, 1440 * scale);
    const [sbx, sbz] = toMap(-720, SOUTH_BAY_Z);
    ctx.fillRect(sbx, sbz, 1440 * scale, (740 - SOUTH_BAY_Z) * scale);

    // Vice Coast Scenic River (drawn before road bridges so crossings visibly span it)
    ctx.strokeStyle = '#0e7490';
    ctx.lineWidth = 19 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let rx = RIVER_MIN_X; rx <= RIVER_MAX_X; rx += 16) {
      const [mrx, mrz] = toMap(rx, riverCenterZ(rx));
      if (rx === RIVER_MIN_X) ctx.moveTo(mrx, mrz);
      else ctx.lineTo(mrx, mrz);
    }
    ctx.stroke();

    // Piers
    ctx.fillStyle = '#926b48';
    for (const p of world.piers) {
      const [px, pz] = toMap(p.x - p.length * 0.5, p.z - p.width * 0.5);
      ctx.fillRect(px, pz, p.length * scale, p.width * scale);
    }

    // House blocks (culled to visible radar area)
    ctx.fillStyle = '#334155';
    const maxHouseSpan = size * 0.78;
    for (const h of world.houses) {
      const [hx, hz] = toMap(h.x - h.width * 0.5, h.z - h.depth * 0.5);
      if (Math.abs(hx) > maxHouseSpan || Math.abs(hz) > maxHouseSpan) continue;
      ctx.fillRect(hx, hz, h.width * scale, h.depth * scale);
    }

    // Plaza & Riverfront Fountains
    ctx.fillStyle = '#22d3ee';
    for (const f of world.fountains) {
      const [fx, fz] = toMap(f.x, f.z);
      if (Math.abs(fx) > maxHouseSpan || Math.abs(fz) > maxHouseSpan) continue;
      ctx.beginPath();
      ctx.arc(fx, fz, Math.max(2.2, f.radius * scale), 0, Math.PI * 2);
      ctx.fill();
    }

    // Road grid + Endless Autobahn / Country Corridors
    ctx.strokeStyle = '#94a3b8';
    for (const r of world.roads) {
      const [rx0, rz0] = toMap(r.x0, r.z0);
      const [rx1, rz1] = toMap(r.x1, r.z1);
      ctx.lineWidth = r.width * scale;
      ctx.beginPath();
      ctx.moveTo(rx0, rz0);
      ctx.lineTo(rx1, rz1);
      ctx.stroke();
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 10 * scale;
    const [nx0, nz0] = toMap(16, -450);
    const [nx1, nz1] = toMap(16, -5000);
    ctx.beginPath();
    ctx.moveTo(nx0, nz0);
    ctx.lineTo(nx1, nz1);
    ctx.stroke();
    const [wx0, wz0] = toMap(-540, 16);
    const [wx1, wz1] = toMap(-5000, 16);
    ctx.beginPath();
    ctx.moveTo(wx0, wz0);
    ctx.lineTo(wx1, wz1);
    ctx.stroke();

    // Enterable Interior Buildings (Gun Shop, Bank, Fresh Fruit Market, Summit Punsch Hut)
    for (const b of world.buildings) {
      const [bx0, bz0] = toMap(b.x - b.width * 0.5, b.z - b.depth * 0.5);
      ctx.fillStyle =
        b.kind === 'gunshop'
          ? '#f59e0b'
          : b.kind === 'bank'
            ? '#38bdf8'
            : b.kind === 'punsch_shop'
              ? '#ea580c'
              : '#22c55e';
      ctx.fillRect(bx0, bz0, b.width * scale, b.depth * scale);
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx0, bz0, b.width * scale, b.depth * scale);
    }

    // POI Emojis (🏦 Bank, 🔫 Gun Shop, 🍎 Market, ⛷️ Ski Gondola, 🏙️ Streamed Towns)
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const poi of hud.minimapPois) {
      const [px, pz] = toMap(poi.x, poi.z);
      if (Math.hypot(px, pz) > size * 0.65) continue;
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(-(hud.playerYaw + Math.PI));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(poi.emoji, 0, 0.5);
      ctx.restore();
    }

    // GPS Route Line & Target Marker
    if (hud.activeGps) {
      const [gx, gz] = toMap(hud.activeGps.x, hud.activeGps.z);
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(gx, gz);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(gx, gz, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Nearby vehicles, LKW trucks, boats, police, SWAT & 5-star helicopter
    for (const ent of hud.minimapEntities) {
      const [ex, ez] = toMap(ent.x, ent.z);
      if (Math.abs(ex) > size * 0.58 || Math.abs(ez) > size * 0.58) continue;

      if (ent.kind === 'heli') {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ex - 5, ez - 5);
        ctx.lineTo(ex + 5, ez + 5);
        ctx.moveTo(ex + 5, ez - 5);
        ctx.lineTo(ex - 5, ez + 5);
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(ex, ez, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'truck') {
        ctx.fillStyle = '#2dd4bf';
        ctx.fillRect(ex - 3, ez - 2, 6, 4);
      } else if (ent.kind === 'swat') {
        ctx.fillStyle = '#6366f1';
        ctx.fillRect(ex - 2.5, ez - 2.5, 5, 5);
      } else if (ent.kind === 'gang') {
        ctx.fillStyle = '#c026d3';
        ctx.beginPath();
        ctx.arc(ex, ez, 2.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'remote_player') {
        ctx.fillStyle = ent.color ?? '#22d3ee';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ex, ez, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle =
          ent.kind === 'boat' ? '#38bdf8' : ent.kind === 'police' ? '#ef4444' : '#e2e8f0';
        ctx.fillRect(ex - 2, ez - 2, 4, 4);
      }
    }

    ctx.restore();

    // Player center chevron arrow
    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud, world]);

  return (
    <div
      data-testid="minimap"
      className="pointer-events-none select-none w-[132px] sm:w-[186px] bg-slate-950/92 border border-slate-700/80 shadow-2xl p-1 sm:p-1.5 rounded-sm"
    >
      <div className="relative overflow-hidden border border-slate-800 bg-slate-900">
        <canvas ref={canvasRef} width={176} height={148} className="block w-full h-[108px] sm:h-[148px]" />
        <div className="absolute bottom-1 left-1.5 right-1.5 flex items-center justify-between text-[10px] font-mono text-slate-200 hud-shadow">
          <span className="truncate font-semibold">{hud.districtName}</span>
          {hud.gpsDistanceMeters !== null && (
            <span className="text-pink-400 font-bold tabular-nums">{hud.gpsDistanceMeters}m</span>
          )}
        </div>
      </div>

      {/* GTA Health, Armor & Stamina Bars */}
      <div className="mt-1.5 grid grid-cols-3 gap-1">
        <div className="h-1.5 bg-slate-800 overflow-hidden" title={`Health ${hud.health}%`}>
          <div className="h-full bg-emerald-500" style={{ width: `${hud.health}%` }} />
        </div>
        <div className="h-1.5 bg-slate-800 overflow-hidden" title={`Armor ${hud.armor}%`}>
          <div className="h-full bg-indigo-400" style={{ width: `${hud.armor}%` }} />
        </div>
        <div className="h-1.5 bg-slate-800 overflow-hidden" title={`Stamina ${hud.stamina}%`}>
          <div className="h-full bg-sky-400" style={{ width: `${hud.stamina}%` }} />
        </div>
      </div>
    </div>
  );
};
