import React, { useEffect } from 'react';
import { Play } from 'lucide-react';
import { QualityPreset, TimePreset } from '../game/types';

interface TitleScreenProps {
  quality: QualityPreset;
  timePreset: TimePreset;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeTimePreset: (t: TimePreset) => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  quality,
  timePreset,
  onChangeQuality,
  onChangeTimePreset,
  onStart,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStart]);

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-start p-6 sm:p-12 pointer-events-none">
      {/* Left gradient scrim preserving live coastal flyover visibility on the right */}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/55 to-transparent pointer-events-none" />

      <div className="relative z-10 max-w-md w-full space-y-6 pointer-events-auto text-slate-100">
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
              Leonida Coastal Open World
            </span>
          </div>

          <h1 className="font-display text-5xl sm:text-6xl font-black tracking-tight leading-none text-white">
            VICE <span className="text-pink-400">COAST</span>
          </h1>
          <p className="text-sm text-slate-300 max-w-sm leading-relaxed">
            Explore an expanded coastal city, Pinecrest Forest, and drivable Mount Leonida trails. Start with fists, unlock 7 weapons via the [G] wheel, hijack cars or boats, swim offshore, battle street gangs, and survive 1★–5★ SWAT & Helicopter pursuits.
          </p>
        </div>

        {/* Starting Time & Render Quality */}
        <div className="space-y-3 bg-slate-950/90 border border-slate-800 p-4 rounded">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
              Starting Atmosphere
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['sunrise', 'day', 'sunset', 'night'] as TimePreset[]).map((t) => (
                <button
                  key={t}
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

        {/* Primary CTA */}
        <div>
          <button
            data-start="true"
            onClick={onStart}
            className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded bg-pink-500 hover:bg-pink-400 text-slate-950 font-display font-extrabold text-base tracking-wide uppercase shadow-lg cursor-pointer transition-transform active:scale-[0.99]"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Enter Vice Coast</span>
          </button>
        </div>

        <div className="text-[11px] font-mono text-slate-400">
          WASD Move/Drive/Swim · Click/V Attack/Shoot · G Weapon Wheel · E Shop/Rob · F Car/Boat · Tab Phone
        </div>
      </div>
    </div>
  );
};
