import React, { useState } from 'react';
import {
  Car,
  CheckCircle2,
  Compass,
  Crosshair,
  Flame,
  Navigation,
  Radio,
  Shield,
  ShieldAlert,
  Ship,
  Star,
  Sun,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import {
  GpsTarget,
  HudSnapshot,
  PhoneAppId,
  QuestSpec,
  RadioStation,
  TimePreset,
  VehicleKind,
  WeatherMode,
} from '../game/types';

interface VicePhoneProps {
  hud: HudSnapshot;
  gpsTargets: GpsTarget[];
  quests: QuestSpec[];
  onClose: () => void;
  onSetTimePreset: (preset: TimePreset) => void;
  onSetWeather: (weather: WeatherMode) => void;
  onSetWeatherAuto: (auto: boolean) => void;
  onTriggerLightning: () => void;
  onSetTimeScale: (scale: number) => void;
  onSpawnVehicle: (kind: VehicleKind) => void;
  onSetGps: (id: string | null) => void;
  onSetRadio: (station: RadioStation) => void;
  onStartQuest: (questId: string) => void;
  onSetWantedStars: (stars: number) => void;
  onTogglePvp: (enabled: boolean) => void;
}

export const VicePhone: React.FC<VicePhoneProps> = ({
  hud,
  gpsTargets,
  quests,
  onClose,
  onSetTimePreset,
  onSetWeather,
  onSetWeatherAuto,
  onTriggerLightning,
  onSetTimeScale,
  onSpawnVehicle,
  onSetGps,
  onSetRadio,
  onStartQuest,
  onSetWantedStars,
  onTogglePvp,
}) => {
  const [app, setApp] = useState<PhoneAppId>('quests');
  const mp = hud.multiplayer;

  const tabs: Array<{ id: PhoneAppId; label: string; icon: React.ReactNode }> = [
    { id: 'quests', label: 'Quests', icon: <Star className="w-3.5 h-3.5" /> },
    { id: 'garage', label: 'Garage', icon: <Car className="w-3.5 h-3.5" /> },
    { id: 'gps', label: 'GPS', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'weather', label: 'Sky', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'radio', label: 'Radio', icon: <Radio className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      data-testid="vice-phone"
      className="w-[276px] bg-slate-950 border-2 border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-slate-100 select-none"
    >
      {/* Phone Status Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 text-[11px] font-mono">
        <span className="font-bold text-pink-400">iVICE 6</span>
        <span className="text-slate-300 tabular-nums">{hud.timeFormatted}</span>
        <button
          onClick={onClose}
          aria-label="Close Phone"
          title="Close Phone (Tab)"
          className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* App Switcher */}
      <div className="grid grid-cols-5 border-b border-slate-800 bg-slate-900">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setApp(t.id)}
            className={`flex flex-col items-center justify-center py-2 gap-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
              app === t.id
                ? 'text-pink-400 bg-slate-800 border-b-2 border-pink-500'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Multiplayer Host PvP Toggle / Guest Status */}
      {mp?.active && (
        <div className="px-3 pt-2 pb-1 bg-slate-900/90 border-b border-slate-800">
          {mp.isHost ? (
            <button
              type="button"
              data-testid="phone-pvp-toggle"
              onClick={() => onTogglePvp(!mp.pvpEnabled)}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border text-[11px] font-semibold cursor-pointer transition-colors ${
                mp.pvpEnabled
                  ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/70 text-rose-200'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
              }`}
            >
              <span className="flex items-center gap-1.5">
                {mp.pvpEnabled ? (
                  <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>Spieler attackieren</span>
              </span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                  mp.pvpEnabled ? 'bg-rose-500 text-slate-950' : 'bg-emerald-500 text-slate-950'
                }`}
              >
                {mp.pvpEnabled ? 'AN' : 'AUS'}
              </span>
            </button>
          ) : (
            <div
              data-testid="phone-pvp-status"
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-[11px]"
            >
              <span className="flex items-center gap-1.5 text-slate-300">
                {mp.pvpEnabled ? (
                  <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>PvP (Host-Regel)</span>
              </span>
              <span
                className={`font-mono text-[10px] font-bold ${
                  mp.pvpEnabled ? 'text-rose-300' : 'text-emerald-300'
                }`}
              >
                {mp.pvpEnabled ? 'AN' : 'AUS'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Active App Body */}
      <div className="p-3 space-y-2.5 text-xs">
        {app === 'quests' && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                1★–5★ Heist Contracts
              </span>
              <span className="text-[10px] font-mono text-amber-400">
                {hud.questCompletedIds.length}/{quests.length} Done
              </span>
            </div>

            <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-0.5">
              {quests.map((q) => {
                const isActive = hud.activeQuest?.id === q.id;
                const isDone = hud.questCompletedIds.includes(q.id);
                return (
                  <div
                    key={q.id}
                    className={`p-2 rounded border ${
                      isActive
                        ? 'bg-pink-500/15 border-pink-400/80'
                        : isDone
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : 'bg-slate-900 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-slate-100 text-[11px] flex items-center gap-1">
                        {isDone && <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />}
                        {q.title}
                      </span>
                      <span className="font-mono text-[10px] text-emerald-400 font-bold tabular-nums">
                        +${q.rewardCash.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">{q.description}</p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono text-amber-300">
                        {isActive ? `Progress ${hud.questProgress}/${q.goalCount}` : q.targetObjective}
                      </span>
                      <button
                        onClick={() => onStartQuest(q.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          isActive
                            ? 'bg-pink-500 text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600'
                        }`}
                      >
                        {isActive ? 'Active' : 'Start'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Instant Heat Escalation Controls */}
            <div className="pt-1.5 border-t border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1.5 flex items-center gap-1">
                <Flame className="w-3 h-3 text-amber-400" />
                Dispatch Wanted Level
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: 'Clear', stars: 0 },
                  { label: '2★ Cop', stars: 2 },
                  { label: '3★ SWAT', stars: 3 },
                  { label: '5★ Heli', stars: 5 },
                ].map((btn) => (
                  <button
                    key={btn.stars}
                    onClick={() => onSetWantedStars(btn.stars)}
                    className={`py-1 px-1 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                      hud.wantedStars === btn.stars
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {app === 'weather' && (
          <>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Time of Day ({hud.phaseLabel})
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['sunrise', 'day', 'sunset', 'night'] as TimePreset[]).map((p) => (
                <button
                  key={p}
                  onClick={() => onSetTimePreset(p)}
                  className="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 capitalize font-medium cursor-pointer text-left"
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Weather (Clear / Rain / Snow)
              </span>
              <button
                onClick={() => onSetWeatherAuto(!hud.weatherAuto)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
                  hud.weatherAuto
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                Auto: {hud.weatherAuto ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['clear', 'rain', 'snow'] as WeatherMode[]).map((w) => (
                <button
                  key={w}
                  data-testid={`weather-${w}`}
                  onClick={() => onSetWeather(w)}
                  className={`px-2 py-1.5 rounded border capitalize font-medium cursor-pointer ${
                    hud.weather === w
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>

            <button
              onClick={onTriggerLightning}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 font-semibold cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Strike Lightning</span>
            </button>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Cycle Speed</span>
              <div className="flex gap-1">
                {[
                  { label: 'Lock', val: 0 },
                  { label: '1x', val: 0.22 },
                  { label: '10x', val: 2.2 },
                ].map((s) => (
                  <button
                    key={s.label}
                    onClick={() => onSetTimeScale(s.val)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer border ${
                      Math.abs(hud.timeScale - s.val) < 0.05
                        ? 'bg-pink-500/25 border-pink-400 text-pink-200'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {app === 'garage' && (
          <>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Instant Vehicle, Boat &amp; Heli Delivery
            </div>
            <div className="space-y-1.5 max-h-[250px] overflow-y-auto pr-0.5">
              {(
                [
                  { kind: 'helicopter', label: 'Maverick Helikopter', badge: 'Fly' },
                  { kind: 'racecar', label: 'Apex GT3 Race Car', badge: 'GT3' },
                  { kind: 'formula', label: 'Vortex F1 Racer', badge: 'F1' },
                  { kind: 'supercar', label: 'Cheetah V12 Supercar', badge: 'Fast' },
                  { kind: 'coupe', label: 'Dominator GT Coupe', badge: 'Muscle' },
                  { kind: 'suv', label: 'Patriot LX 4x4', badge: 'SUV' },
                  { kind: 'truck', label: 'LKW Cargo Truck', badge: 'Heavy' },
                  { kind: 'swat', label: 'SWAT Enforcer Van', badge: 'Armor' },
                  { kind: 'police', label: 'VCPD Interceptor', badge: 'Police' },
                  { kind: 'boat', label: 'Squalo Offshore Boat', badge: 'Speed' },
                  { kind: 'yacht', label: 'Marquis Cruiser Yacht', badge: 'Yacht' },
                  { kind: 'venetian_gondola', label: 'Venetian Gondola', badge: 'Italy' },
                ] as Array<{ kind: VehicleKind; label: string; badge: string }>
              ).map((item) => (
                <button
                  key={item.kind}
                  data-testid={`spawn-${item.kind}-btn`}
                  onClick={() => onSpawnVehicle(item.kind)}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2 font-medium text-slate-100">
                    {item.kind === 'helicopter' ? (
                      <Navigation className="w-3.5 h-3.5 text-cyan-400" />
                    ) : item.kind === 'boat' || item.kind === 'yacht' || item.kind === 'venetian_gondola' ? (
                      <Ship className="w-3.5 h-3.5 text-sky-400" />
                    ) : item.kind === 'truck' ? (
                      <Truck className="w-3.5 h-3.5 text-emerald-400" />
                    ) : item.kind === 'swat' ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-indigo-400" />
                    ) : (
                      <Car className="w-3.5 h-3.5 text-pink-400" />
                    )}
                    {item.label}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">{item.badge}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {app === 'gps' && (
          <>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Set GPS Waypoint
            </div>
            <div className="space-y-1.5">
              {gpsTargets.map((t) => {
                const active = hud.activeGps?.id === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => onSetGps(t.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded border cursor-pointer text-left ${
                      active
                        ? 'bg-pink-500/20 border-pink-400 text-pink-200'
                        : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                    }`}
                  >
                    <div>
                      <div className="font-medium">{t.name}</div>
                      <div className="text-[10px] text-slate-400">{t.district}</div>
                    </div>
                    <Compass className="w-3.5 h-3.5 shrink-0" />
                  </button>
                );
              })}
              <button
                onClick={() => onSetGps(null)}
                className="w-full py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 cursor-pointer"
              >
                Clear Waypoint
              </button>
            </div>
          </>
        )}

        {app === 'radio' && (
          <>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Vice Coast Radio
            </div>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'synthwave', name: 'Wave 104 Synthwave' },
                  { id: 'coastal', name: 'Coastline Breeze FM' },
                  { id: 'scanner', name: 'VCPD Police Dispatch' },
                  { id: 'off', name: 'Radio Off' },
                ] as Array<{ id: RadioStation; name: string }>
              ).map((st) => (
                <button
                  key={st.id}
                  onClick={() => onSetRadio(st.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded border cursor-pointer ${
                    hud.radioStation === st.id
                      ? 'bg-pink-500/20 border-pink-400 text-pink-200'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  }`}
                >
                  <span className="font-medium">{st.name}</span>
                  {hud.radioStation === st.id && (
                    <span className="text-[10px] font-mono text-pink-300">ON AIR</span>
                  )}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
