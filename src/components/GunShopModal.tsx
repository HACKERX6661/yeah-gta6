import React from 'react';
import { Check, Shield, ShoppingBag, X } from 'lucide-react';
import { WeaponId } from '../game/types';
import { WEAPON_CATALOG } from '../game/worldGen';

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

const SHOP_ORDER: Array<Exclude<WeaponId, 'unarmed'>> = [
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
      data-testid="gun-shop-modal"
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-4"
    >
      <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-lg shadow-2xl overflow-hidden text-slate-100">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-lg font-extrabold tracking-wide uppercase">
                Vice Armory &amp; Outfitter
              </h2>
              <p className="text-[11px] font-mono text-slate-400">
                Cash: <span className="text-emerald-400 font-bold">${money.toLocaleString()}</span> · Armor:{' '}
                <span className="text-sky-400 font-bold">{armor}%</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Armory"
            className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5 max-h-[70vh] overflow-y-auto">
          {/* Body Armor Row */}
          <div className="flex items-center justify-between gap-3 p-3 rounded bg-slate-950 border border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className="w-5 h-5 text-sky-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-bold text-sm text-white">Heavy Tactical Body Armor</div>
                <div className="text-[11px] font-mono text-slate-400">Restores Armor to 100%</div>
              </div>
            </div>
            <button
              onClick={() => onBuy('armor')}
              disabled={money < 600 || armor >= 100}
              className={`px-3 py-1.5 rounded text-xs font-mono font-bold shrink-0 ${
                armor >= 100
                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-default'
                  : money >= 600
                    ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              {armor >= 100 ? 'Full (100%)' : 'Buy $600'}
            </button>
          </div>

          {/* Weapons Catalog */}
          {SHOP_ORDER.map((id) => {
            const spec = WEAPON_CATALOG[id];
            const owned = ownedWeapons.includes(id);
            const equipped = activeWeapon === id;
            const canAfford = money >= spec.price;
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-3 p-3 rounded bg-slate-950 border border-slate-800"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-white truncate">{spec.name}</span>
                    {owned && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                        {spec.isMelee ? 'Owned' : `Ammo: ${ammo[id]}`}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    DMG {spec.damage}
                    {spec.pellets > 1 ? `×${spec.pellets}` : ''} · Range {spec.range}m
                    {!spec.isMelee ? ` · +${spec.magSize} Ammo` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {owned && (
                    <button
                      onClick={() => onEquip(id)}
                      className={`px-2.5 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1 cursor-pointer ${
                        equipped
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600'
                      }`}
                    >
                      {equipped && <Check className="w-3 h-3" />}
                      <span>{equipped ? 'Equipped' : 'Equip'}</span>
                    </button>
                  )}
                  {(!owned || !spec.isMelee) && (
                    <button
                      onClick={() => onBuy(id)}
                      disabled={!canAfford}
                      className={`px-3 py-1.5 rounded text-xs font-mono font-bold ${
                        canAfford
                          ? 'bg-pink-500 hover:bg-pink-400 text-slate-950 cursor-pointer'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {owned ? `Ammo $${spec.price.toLocaleString()}` : `Buy $${spec.price.toLocaleString()}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
