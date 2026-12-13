import React from 'react';
import { RotateCcw, Skull } from 'lucide-react';

interface WastedOverlayProps {
  reason: string | null;
  money: number;
  onRespawn: () => void;
  onMainMenu: () => void;
}

export const WastedOverlay: React.FC<WastedOverlayProps> = ({
  reason,
  money,
  onRespawn,
  onMainMenu,
}) => {
  return (
    <div
      data-testid="wasted-overlay"
      className="absolute inset-0 z-40 flex items-center justify-center bg-rose-950/80 p-4"
    >
      <div className="w-full max-w-md bg-slate-950 border-2 border-rose-500 rounded-lg p-6 text-center space-y-5 shadow-2xl">
        <div className="flex justify-center">
          <Skull className="w-12 h-12 text-rose-500" />
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-5xl font-black tracking-widest uppercase text-rose-500">
            WASTED
          </h2>
          <p className="text-xs font-mono text-slate-300">
            {reason || 'Eliminated in Vice Coast'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded p-3 text-xs font-mono text-slate-300 space-y-1 tabular-nums">
          <div>Medical Discharge Fee: <span className="text-rose-400 font-bold">-$500</span></div>
          <div>Remaining Cash: <span className="text-emerald-400 font-bold">${Math.max(0, money - 500).toLocaleString()}</span></div>
        </div>

        <div className="space-y-2">
          <button
            data-start="true"
            onClick={onRespawn}
            className="w-full py-3 rounded bg-rose-500 hover:bg-rose-400 text-slate-950 font-display font-extrabold text-sm uppercase tracking-wider cursor-pointer"
          >
            Respawn at Vice Hospital
          </button>
          <button
            onClick={onMainMenu}
            className="w-full flex items-center justify-center gap-2 py-2 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Return to Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
