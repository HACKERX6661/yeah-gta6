import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  HardDriveDownload,
  LogIn,
  Play,
  PlusCircle,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { QualityPreset, TimePreset } from '../game/types';

interface TitleScreenProps {
  quality: QualityPreset;
  timePreset: TimePreset;
  downloadingGame: boolean;
  initialRoomCode?: string;
  mpBusy: boolean;
  mpError: string | null;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeTimePreset: (t: TimePreset) => void;
  onStart: () => void;
  onCreateMultiplayer: (playerName: string) => void;
  onJoinMultiplayer: (code: string, playerName: string) => void;
  onClearMpError: () => void;
  onDownloadFullGame: () => void;
  onDownloadSave: () => void;
  onLoadSave: (file: File) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  quality,
  timePreset,
  downloadingGame,
  initialRoomCode = '',
  mpBusy,
  mpError,
  onChangeQuality,
  onChangeTimePreset,
  onStart,
  onCreateMultiplayer,
  onJoinMultiplayer,
  onClearMpError,
  onDownloadFullGame,
  onDownloadSave,
  onLoadSave,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'single' | 'multi'>(initialRoomCode ? 'multi' : 'single');
  const [playerName, setPlayerName] = useState('Player');
  const [joinCode, setJoinCode] = useState(initialRoomCode);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (mode === 'single' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, onStart]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onJoinMultiplayer(joinCode, playerName);
  };

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-start p-6 sm:p-12 pointer-events-none overflow-y-auto">
      {/* Left gradient scrim preserving live coastal flyover visibility on the right */}
      <div className="fixed inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/55 to-transparent pointer-events-none" />

      <div className="relative z-10 max-w-md w-full space-y-5 pointer-events-auto text-slate-100 my-auto">
        {/* Custom SVG Emblem & Title Lockup */}
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <rect width="36" height="36" rx="4" fill="#0f172a" stroke="#ec4899" strokeWidth="1.5" />
              <path
                d="M8 25L14 11L19 25L24 14L28 25"
                stroke="#38bdf8"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="26" cy="10" r="3" fill="#f97316" />
            </svg>
            <span className="text-xs font-mono uppercase tracking-[0.26em] text-pink-400">
              Leonida Coastal & Alpine Open World
            </span>
          </div>

          <h1 className="font-display text-5xl sm:text-6xl font-black tracking-tight leading-none text-white">
            VICE <span className="text-pink-400">COAST</span>
          </h1>
          <p className="text-sm text-slate-300 max-w-sm leading-relaxed">
            Explore Vice Coast, Mount Leonida Ski Peak with cable gondola & carving skis, endless Autobahn corridors into Graz & Grado Italy, wet rain puddles, snowstorms, 7 weapons, boats, and 1★–5★ pursuits.
          </p>
        </div>

        {/* Starting Time & Render Quality */}
        <div className="space-y-3 bg-slate-950/90 border border-slate-800 p-4 rounded">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
              Game Mode
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="mode-single-btn"
                onClick={() => {
                  setMode('single');
                  onClearMpError();
                }}
                className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded border cursor-pointer transition-colors ${
                  mode === 'single'
                    ? 'bg-pink-500/25 border-pink-400 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Singleplayer</span>
              </button>
              <button
                type="button"
                data-testid="mode-multi-btn"
                onClick={() => setMode('multi')}
                className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded border cursor-pointer transition-colors ${
                  mode === 'multi'
                    ? 'bg-cyan-500/25 border-cyan-400 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Multiplayer (Code)</span>
              </button>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
              Starting Atmosphere
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['sunrise', 'day', 'sunset', 'night'] as TimePreset[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onChangeTimePreset(t)}
                  className={`py-1.5 text-xs font-medium rounded border capitalize cursor-pointer transition-colors ${
                    timePreset === t
                      ? 'bg-pink-500/25 border-pink-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
              Render Quality
            </div>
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
                  type="button"
                  onClick={() => onChangeQuality(q.id)}
                  className={`py-1.5 text-xs font-medium rounded border cursor-pointer transition-colors ${
                    quality === q.id
                      ? 'bg-sky-500/25 border-sky-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Singleplayer CTA or Multiplayer Room Create / Join by Code */}
        <div className="space-y-2">
          {mode === 'single' ? (
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded bg-pink-500 hover:bg-pink-400 text-slate-950 font-display font-extrabold text-base tracking-wide uppercase shadow-lg cursor-pointer transition-transform active:scale-[0.99]"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Enter Vice Coast</span>
            </button>
          ) : (
            <div className="space-y-2.5 bg-slate-950/92 border border-cyan-500/50 p-3.5 rounded">
              <div>
                <label
                  htmlFor="mp-player-name"
                  className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1"
                >
                  Spielername
                </label>
                <input
                  id="mp-player-name"
                  data-testid="mp-name-input"
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Player"
                  className="w-full px-3 py-1.5 rounded bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm font-mono text-white"
                />
              </div>

              <button
                type="button"
                data-testid="mp-create-btn"
                disabled={mpBusy}
                onClick={() => onCreateMultiplayer(playerName)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-display font-extrabold text-sm tracking-wide uppercase cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{mpBusy ? 'Verbinde...' : 'Raum erstellen (Code)'}</span>
              </button>

              <form onSubmit={handleJoinSubmit} className="flex gap-2">
                <input
                  id="mp-room-code"
                  data-testid="mp-code-input"
                  type="text"
                  maxLength={8}
                  aria-label="Room Code"
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    if (mpError) onClearMpError();
                  }}
                  placeholder="Code z.B. K4M9P"
                  className="flex-1 min-w-0 px-3 py-2 rounded bg-slate-900 border border-slate-700 focus:border-pink-400 focus:outline-none text-sm font-mono uppercase tracking-widest text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  data-testid="mp-join-btn"
                  disabled={mpBusy}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-pink-500 hover:bg-pink-400 disabled:opacity-60 text-slate-950 font-display font-extrabold text-xs uppercase tracking-wide cursor-pointer shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Beitreten</span>
                </button>
              </form>

              {mpError && (
                <div
                  data-testid="mp-error"
                  role="alert"
                  className="text-xs font-mono text-rose-300 bg-rose-950/80 border border-rose-500/60 px-2.5 py-1.5 rounded"
                >
                  {mpError}
                </div>
              )}
            </div>
          )}

          <button
            data-testid="download-game-btn"
            disabled={downloadingGame}
            onClick={onDownloadFullGame}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-60 border border-sky-400/70 text-xs font-mono font-semibold text-sky-200 uppercase tracking-wide cursor-pointer transition-colors"
          >
            <HardDriveDownload className="w-4 h-4 text-sky-300" />
            <span>{downloadingGame ? 'Building 1:1 Offline Game...' : 'Download Full Game (1:1 Offline HTML)'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              data-testid="download-btn"
              onClick={onDownloadSave}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-sky-300 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Save</span>
            </button>
            <button
              data-testid="load-btn"
              onClick={() => fileRef.current?.click()}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-emerald-300 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Load Save</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLoadSave(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="text-[11px] font-mono text-slate-400">
          WASD Move/Drive/Swim · Click/V Shoot · K Skis · G Wheel · E Shop/Gondola · F Car/Boat · Tab Phone
        </div>
      </div>
    </div>
  );
};
