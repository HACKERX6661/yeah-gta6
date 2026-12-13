import React from 'react';
import { Crosshair, Shield, X } from 'lucide-react';
import { WEAPON_CATALOG } from '../game/worldGen';
import { WeaponId } from '../game/types';

interface GunShopModalProps {
  money: number;
  armor: number;
  ownedWeapons: WeaponId[];
  activeWeapon: WeaponId;
  ammo: Record<WeaponId, number>;
  onBuy: (item: Exclude<WeaponId, 'unarmed'> | 'armor') => boolean;
  onEquip: (weapon: WeaponId) => void;
  onClose: () => void;
}

const WEAPON_ORDER: Array<Exclude<WeaponId, 'unarmed'>> = [
  'knife',
  'pistol',
  'smg',
  'shotgun',
  'rifle',
  'rpg',
];

export const GunShopModal: React.FC<GunShopModalProps> = ({
  money,
  armor,
  ownedWeapons,
  activeWeapon,
  ammo,
  onBuy,
  onEquip,
  onClose,
}) => {
  return (
    <div
      data-testid="gunshop-modal"
      className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4"
    >
      <div className="w-full max-w-lg bg-slate-950 border-2 border-amber-500/60 rounded-lg shadow-2xl overflow-hidden text-slate-100">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Crosshair className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-lg font-extrabold tracking-wide uppercase text-white">
                Vice Armory Gun Shop
              </h2>
              <p className="text-[11px] font-mono text-slate-400">
                Melee, Firearms, Rockets & Tactical Armor
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono font-bold text-base text-emerald-400 tabular-nums">
              ${money.toLocaleString()}
            </span>
            <button
              onClick={onClose}
              aria-label="Close Armory"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-2.5 max-h-[72vh] overflow-y-auto">
          {WEAPON_ORDER.map((id) => {
            const spec = WEAPON_CATALOG[id];
            const owned = ownedWeapons.includes(id);
            const equipped = activeWeapon === id;
            const buyDisabled = !money || money < spec.price || (owned && Boolean(spec.isMelee));
            const rpm = Math.round(60000 / spec.fireRateMs);

            return (
              <div
                key={id}
                className={`flex items-center justify-between gap-3 p-3 rounded border ${
                  equipped
                    ? 'bg-amber-500/12 border-amber-400/70'
                    : 'bg-slate-900 border-slate-800'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-sm text-white">{spec.name}</span>
                    {equipped && (
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-bold">
                        Equipped
                      </span>
                    )}
                    {spec.isExplosive && (
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 text-rose-300 font-bold">
                        Blast
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 text-[11px] font-mono text-slate-400 tabular-nums">
                    <span>DMG {spec.damage * spec.pellets}</span>
                    <span>{spec.isMelee ? 'Melee' : `${rpm} RPM`}</span>
                    <span>RNG {spec.range}m</span>
                    {owned && !spec.isMelee && (
                      <span className="text-sky-300">Ammo: {ammo[id]}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {owned && !equipped && (
                    <button
                      onClick={() => onEquip(id)}
                      className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      Equip
                    </button>
                  )}
                  <button
                    onClick={() => onBuy(id)}
                    disabled={buyDisabled}
                    className={`px-3 py-1.5 rounded text-xs font-mono font-bold tabular-nums ${
                      !buyDisabled
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {owned && spec.isMelee
                      ? 'Owned'
                      : owned
                        ? `+$${spec.price.toLocaleString()} Ammo`
                        : `$${spec.price.toLocaleString()}`}
                  </button>
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-between gap-3 p-3 rounded border bg-slate-900 border-sky-500/40">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-sky-400" />
                <span className="font-display font-bold text-sm text-white">Heavy Tactical Body Armor</span>
              </div>
              <div className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums">
                Current Armor: <span className="text-sky-300">{armor}/100</span> · Blocks SWAT & Chopper gunfire
              </div>
            </div>
            <button
              onClick={() => onBuy('armor')}
              disabled={money < 600 || armor >= 100}
              className={`px-3 py-1.5 rounded text-xs font-mono font-bold cursor-pointer tabular-nums ${
                money >= 600 && armor < 100
                  ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              {armor >= 100 ? 'Full (100)' : '$600'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
