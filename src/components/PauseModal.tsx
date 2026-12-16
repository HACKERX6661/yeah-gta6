import React, { useState } from 'react';
import { Camera, Check, Copy, Download, HardDriveDownload, Play, RotateCcw, Users } from 'lucide-react';
import { QualityPreset } from '../game/types';

interface PauseModalProps {
  quality: QualityPreset;
  downloadingGame: boolean;
  roomCode?: string | null;
  onResume: () => void;
  onReturnTitle: () => void;
  onChangeQuality: (q: QualityPreset) => void;
  onDownloadFullGame: () => void;
  onDownloadSave: () => void;
  onDownloadPhoto: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  quality,
  downloadingGame,
  roomCode,
  onResume,
  onReturnTitle,
  onChangeQuality,
  onDownloadFullGame,
  onDownloadSave,
  onDownloadPhoto,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-4">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded p-6 space-y-5 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="font-display text-xl font-bold tracking-wide uppercase">Paused</h2>
          <span className="text-xs font-mono text-pink-400">VICE COAST</span>
        </div>

        {roomCode && (
          <div className="flex items-center justify-between gap-2 bg-slate-950 border border-cyan-500/50 rounded px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-mono">
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-slate-400">Code:</span>
              <span className="font-bold text-cyan-300 tracking-widest">{roomCode}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-cyan-200 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Kopiert' : 'Copy'}</span>
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[11px] font-mono uppercase text-slate-400">Render Quality</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'ultra4k', label: '4K Ultra' },
                { id: 'high', label: 'High' },
                { id: 'performance', label: 'Fast' },
              ] as Array<{ id: QualityPreset; label: string }>
            ).map((q) => (
              <button
                key={q.id}
                onClick={() => onChangeQuality(q.id)}
                className={`py-1.5 text-xs font-medium rounded border cursor-pointer ${
                  quality === q.id
                    ? 'bg-sky-500/25 border-sky-400 text-white'
                    : 'bg-slate-950 border-slate-700 text-slate-300'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <button
            onClick={onResume}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded bg-pink-500 hover:bg-pink-400 text-slate-950 font-bold text-sm uppercase cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Game</span>
          </button>

          <button
            data-testid="pause-download-game"
            disabled={downloadingGame}
            onClick={onDownloadFullGame}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-60 border border-sky-400/70 text-xs font-mono font-semibold text-sky-200 cursor-pointer"
          >
            <HardDriveDownload className="w-3.5 h-3.5 text-sky-300" />
            <span>{downloadingGame ? 'Preparing 1:1 Game...' : 'Download Full Game (1:1 HTML)'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              data-testid="pause-download-save"
              onClick={onDownloadSave}
              className="flex items-center justify-center gap-1.5 py-2 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-sky-300 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Save</span>
            </button>
            <button
              data-testid="pause-download-photo"
              onClick={onDownloadPhoto}
              className="flex items-center justify-center gap-1.5 py-2 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-emerald-300 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>4K Photo</span>
            </button>
          </div>

          <button
            onClick={onReturnTitle}
            className="w-full flex items-center justify-center gap-2 py-2 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
