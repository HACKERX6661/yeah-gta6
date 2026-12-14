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
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/88 p-4"
    >
      <div className="max-w-md w-full bg-slate-900 border-2 border-rose-500/80 rounded-lg p-6 text-center space-y-4 shadow-2xl text-slate-100">
        <div className="flex justify-center">
          <div className="p-3 rounded-full bg-rose-500/20 border border-rose-500/50 text-rose-400">
            <Skull className="w-8 h-8" />
          </div>
        </div>

        <h2 className="font-display text-4xl font-black tracking-widest uppercase text-rose-500">
          WASTED
        </h2>

        <p className="text-sm text-slate-300 font-mono">
          {reason ?? 'Critical trauma sustained in Vice Coast.'}
        </p>

        <div className="text-xs font-mono text-slate-400 bg-slate-950 border border-slate-800 rounded px-3 py-2">
          Vice Hospital Treatment Fee: <span className="text-rose-400 font-bold">-$500</span> · Remaining:{' '}
          <span className="text-emerald-400 font-bold">
            ${Math.max(0, money - 500).toLocaleString()}
          </span>
        </div>

        <div className="space-y-2 pt-1">
          <button
            data-testid="respawn-btn"
            onClick={onRespawn}
            className="w-full flex items-center justify-center gap-2 py-3 rounded bg-rose-500 hover:bg-rose-400 text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Respawn at Vice Hospital</span>
          </button>
          <button
            onClick={onMainMenu}
            className="w-full py-2 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-300 cursor-pointer"
          >
            Return to Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};
