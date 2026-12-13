import React from 'react';
import { Crosshair, Flame, Hand, Sword, X } from 'lucide-react';
import { WEAPON_CATALOG } from '../game/worldGen';
import { WeaponId } from '../game/types';

interface WeaponWheelProps {
  activeWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  ammo: Record<WeaponId, number>;
  onSelect: (weapon: WeaponId) => void;
  onClose: () => void;
}

const SLOTS: Array<{ id: WeaponId; keyNum: string; label: string; angleDeg: number }> = [
  { id: 'unarmed', keyNum: '1', label: 'Fists', angleDeg: -90 },
  { id: 'knife', keyNum: '2', label: 'Combat Knife', angleDeg: -38 },
  { id: 'pistol', keyNum: '3', label: '9mm Pistol', angleDeg: 14 },
  { id: 'smg', keyNum: '4', label: 'Micro-SMG', angleDeg: 66 },
  { id: 'shotgun', keyNum: '5', label: 'Pump Shotgun', angleDeg: 118 },
  { id: 'rifle', keyNum: '6', label: 'Carbine Rifle', angleDeg: 170 },
  { id: 'rpg', keyNum: '7', label: 'RPG-7', angleDeg: 222 },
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
      className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4"
    >
      <div className="relative w-[336px] h-[336px] sm:w-[376px] sm:h-[376px] rounded-full border-2 border-slate-700 bg-slate-950/92 shadow-2xl flex items-center justify-center">
        {/* Center Info Hub */}
        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-900 border border-slate-700 flex flex-col items-center justify-center text-center p-2 z-10">
          <div className="text-[10px] font-mono uppercase tracking-wider text-pink-400">Arsenal [G]</div>
          <div className="font-display font-bold text-xs text-white mt-0.5 truncate max-w-[92px]">
            {activeWeapon === 'unarmed' ? 'Fists' : WEAPON_CATALOG[activeWeapon].shortName}
          </div>
          <button
            onClick={onClose}
            aria-label="Close Weapon Wheel"
            className="mt-1.5 p-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Radial Slots */}
        {SLOTS.map((slot) => {
          const owned = ownedWeapons.includes(slot.id);
          const selected = activeWeapon === slot.id;
          const rad = (slot.angleDeg * Math.PI) / 180;
          const radiusPx = 108;
          const x = Math.cos(rad) * radiusPx;
          const y = Math.sin(rad) * radiusPx;

          return (
            <button
              key={slot.id}
              disabled={!owned}
              onClick={() => onSelect(slot.id)}
              style={{
                transform: `translate(${x}px, ${y}px)`,
              }}
              className={`absolute w-20 h-16 -ml-10 -mt-8 rounded-lg border flex flex-col items-center justify-center p-1 text-center transition-colors ${
                selected
                  ? 'bg-amber-400 border-amber-200 text-slate-950 font-bold cursor-pointer shadow-lg'
                  : owned
                    ? 'bg-slate-900 hover:bg-slate-800 border-slate-600 text-slate-100 cursor-pointer'
                    : 'bg-slate-950/90 border-slate-800 text-slate-600 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-1 text-[10px] font-mono">
                <span>[{slot.keyNum}]</span>
                {slot.id === 'unarmed' ? (
                  <Hand className="w-3 h-3" />
                ) : slot.id === 'knife' ? (
                  <Sword className="w-3 h-3" />
                ) : slot.id === 'rpg' ? (
                  <Flame className="w-3 h-3" />
                ) : (
                  <Crosshair className="w-3 h-3" />
                )}
              </div>
              <div className="text-[10px] font-bold leading-tight mt-0.5 truncate w-full">
                {slot.label}
              </div>
              <div className="text-[9px] font-mono tabular-nums">
                {!owned
                  ? 'Locked'
                  : slot.id === 'unarmed' || slot.id === 'knife'
                    ? 'Melee'
                    : `${ammo[slot.id]} rnd`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
