import React from 'react';
import { Crosshair, X } from 'lucide-react';
import { WeaponId } from '../game/types';
import { WEAPON_CATALOG } from '../game/worldGen';

interface WeaponWheelProps {
  activeWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  ammo: Record<WeaponId, number>;
  onSelect: (weapon: WeaponId) => void;
  onClose: () => void;
}

const WHEEL_SLOTS: Array<{ id: WeaponId; keyNum: string }> = [
  { id: 'unarmed', keyNum: '1' },
  { id: 'knife', keyNum: '2' },
  { id: 'pistol', keyNum: '3' },
  { id: 'smg', keyNum: '4' },
  { id: 'shotgun', keyNum: '5' },
  { id: 'rifle', keyNum: '6' },
  { id: 'rpg', keyNum: '7' },
];

export const WeaponWheel: React.FC<WeaponWheelProps> = ({
  activeWeapon,
  ownedWeapons,
  ammo,
  onSelect,
  onClose,
}) => {
  return (
    <div
      data-testid="weapon-wheel"
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4"
    >
      <div className="w-full max-w-md bg-slate-900 border-2 border-pink-500/70 rounded-xl p-5 space-y-4 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-pink-400" />
            <h2 className="font-display text-base font-bold uppercase tracking-wider">
              Weapon Wheel [G]
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Weapon Wheel"
            className="p-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {WHEEL_SLOTS.map(({ id, keyNum }) => {
            const owned = ownedWeapons.includes(id);
            const active = activeWeapon === id;
            const title = id === 'unarmed' ? 'Fists (Unarmed)' : WEAPON_CATALOG[id].shortName;
            const detail =
              id === 'unarmed'
                ? 'Melee'
                : id === 'knife'
                  ? `DMG ${WEAPON_CATALOG[id].damage}`
                  : `${ammo[id]} rds`;

            return (
              <button
                key={id}
                disabled={!owned}
                onClick={() => onSelect(id)}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  active
                    ? 'bg-amber-400 border-amber-300 text-slate-950 font-bold cursor-pointer'
                    : owned
                      ? 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-100 cursor-pointer'
                      : 'bg-slate-950/40 border-slate-800 text-slate-600 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono opacity-80">
                  <span>[{keyNum}]</span>
                  <span>{owned ? detail : 'Locked'}</span>
                </div>
                <div className="font-display text-sm font-bold mt-1">{title}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
