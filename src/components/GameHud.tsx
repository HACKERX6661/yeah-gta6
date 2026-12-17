import React, { useState } from 'react';
import { Check, Copy, Crosshair, Grid, Link2, MessageSquare, Mic, MicOff, Pause, Send, Snowflake, Smartphone, Star, Target, Users, Volume2, VolumeX, Waves } from 'lucide-react';
import {
  GpsTarget,
  HudSnapshot,
  QuestSpec,
  RadioStation,
  TimePreset,
  VehicleKind,
  WeaponId,
  WeatherMode,
  WorldBlueprint,
} from '../game/types';
import { Minimap } from './Minimap';
import { VicePhone } from './VicePhone';

interface GameHudProps {
  hud: HudSnapshot;
  world: WorldBlueprint | null;
  phoneOpen: boolean;
  muted: boolean;
  onTogglePhone: () => void;
  onToggleMute: () => void;
  onToggleVoice: () => void;
  onToggleSkis: () => void;
  onTeleportSkiResort: () => void;
  onTogglePause: () => void;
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
  onSelectWeapon: (weapon: WeaponId) => void;
  onToggleWeaponWheel: () => void;
  onFireWeapon: () => void;
  onInteractNearest: () => void;
  onSendChat: (text: string) => void;
  onTogglePvp: (enabled: boolean) => void;
  gpsTargets: GpsTarget[];
  quests: QuestSpec[];
}

const WEAPON_SLOTS: Array<{ id: WeaponId; keyNum: string; short: string }> = [
  { id: 'unarmed', keyNum: '1', short: 'Fist' },
  { id: 'knife', keyNum: '2', short: 'Knife' },
  { id: 'pistol', keyNum: '3', short: '9mm' },
  { id: 'smg', keyNum: '4', short: 'SMG' },
  { id: 'shotgun', keyNum: '5', short: 'Shot' },
  { id: 'rifle', keyNum: '6', short: 'Rifle' },
  { id: 'rpg', keyNum: '7', short: 'RPG' },
];

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  world,
  phoneOpen,
  muted,
  onTogglePhone,
  onToggleMute,
  onToggleVoice,
  onToggleSkis,
  onTeleportSkiResort,
  onTogglePause,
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
  onSelectWeapon,
  onToggleWeaponWheel,
  onFireWeapon,
  onInteractNearest,
  onSendChat,
  onTogglePvp,
  gpsTargets,
  quests,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const mp = hud.multiplayer;

  const handleCopyRoomCode = () => {
    if (!mp?.roomCode) return;
    navigator.clipboard?.writeText(mp.roomCode).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyInviteLink = () => {
    if (!mp?.roomCode) return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', mp.roomCode);
    navigator.clipboard?.writeText(url.toString()).catch(() => undefined);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  return (
    <div className="absolute inset-0 z-10 pointer-events-none select-none p-3 sm:p-5 flex flex-col justify-between">
      {/* Subtle aiming reticle when armed on foot */}
      {!hud.inVehicle && hud.activeWeapon !== 'unarmed' && hud.activeWeapon !== 'knife' && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div className="w-2 h-2 rounded-full border border-amber-300/90 bg-slate-950/50" />
        </div>
      )}

      {/* Streamed Town Welcome Road Sign Banner */}
      {hud.welcomeSignBanner && !hud.missionPassedInfo && (
        <div
          data-testid="welcome-sign-banner"
          className="fixed left-1/2 top-16 sm:top-20 -translate-x-1/2 z-20 pointer-events-none text-center px-6 py-2.5 bg-slate-950/92 border-2 border-sky-400 rounded-md shadow-2xl"
        >
          <div className="font-display text-lg sm:text-2xl font-black tracking-widest uppercase text-white">
            {hud.welcomeSignBanner.title}
          </div>
          <div className="text-[11px] font-mono text-sky-300 mt-0.5 uppercase tracking-wider">
            {hud.welcomeSignBanner.subtitle}
          </div>
        </div>
      )}

      {/* GTA MISSION PASSED Celebration Banner */}
      {hud.missionPassedInfo && (
        <div
          data-testid="mission-passed"
          className="fixed left-1/2 top-16 sm:top-20 -translate-x-1/2 z-20 pointer-events-none text-center px-6 py-3 bg-slate-950/92 border-2 border-amber-400 rounded-md shadow-2xl"
        >
          <div className="font-display text-2xl sm:text-3xl font-black tracking-widest uppercase text-amber-400">
            MISSION PASSED!
          </div>
          <div className="text-xs sm:text-sm font-mono text-white mt-0.5">
            {hud.missionPassedInfo.title} ·{' '}
            <span className="text-emerald-400 font-bold tabular-nums">
              +${hud.missionPassedInfo.reward.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      {/* Roblox Doors-Inspired BANK SEEK CHASE Survival Banner */}
      {hud.seekChase?.active && !hud.missionPassedInfo && (
        <div
          data-testid="seek-chase-banner"
          className="fixed left-1/2 top-16 sm:top-20 -translate-x-1/2 z-20 pointer-events-none text-center px-5 py-2.5 bg-slate-950/95 border-2 border-rose-500 rounded-md shadow-2xl"
        >
          <div className="font-display text-base sm:text-xl font-black tracking-widest uppercase text-rose-400">
            {hud.seekChase.phase === 'alarm'
              ? 'VAULT ALARM TRIPPED — RUN!'
              : 'SEEK CHASE: FOLLOW CYAN ARROWS TO PIER!'}
          </div>
          <div className="text-[11px] sm:text-xs font-mono text-slate-100 mt-0.5 flex items-center justify-center gap-3 tabular-nums">
            <span className="text-cyan-300 font-bold">Pier Boat: {hud.seekChase.distToEscape}m</span>
            <span>·</span>
            <span className="text-rose-300 font-bold">SWAT Chaser: {hud.seekChase.chaserDistance}m</span>
            <span>·</span>
            <span className="text-amber-300 font-bold">{hud.seekChase.timeRemaining.toFixed(1)}s</span>
          </div>
        </div>
      )}

      {/* Top Row: Active Quest Top-Left (stacks below stats on <640px), Top-Right GTA Stats + Utility Icons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-start justify-between gap-2 sm:gap-3">
        {/* Top-Left: Multiplayer Room Badge, Active Mission Banner & Status Toast */}
        <div className="order-2 sm:order-1 space-y-1.5 max-w-[270px]">
          {mp?.active && mp.roomCode && (
            <div className="pointer-events-auto bg-slate-950/92 border border-cyan-400/70 px-2.5 py-1.5 text-[11px] font-mono shadow-lg space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="text-slate-400">CODE:</span>
                  <span data-testid="hud-room-code" className="font-bold text-cyan-300 tracking-widest">
                    {mp.roomCode}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="copy-room-code-btn"
                    onClick={handleCopyRoomCode}
                    title="Raum-Code kopieren"
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                    <span>{copiedCode ? 'Kopiert' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="copy-invite-link-btn"
                    onClick={handleCopyInviteLink}
                    title="Einladungs-Link kopieren"
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-sky-200 inline-flex items-center cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    data-testid="mp-chat-toggle"
                    onClick={() => setChatOpen((prev) => !prev)}
                    title="Multiplayer Chat"
                    className={`p-1 rounded border cursor-pointer ${
                      chatOpen
                        ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                        : 'bg-slate-900 border-slate-700 text-cyan-300 hover:bg-slate-800'
                    }`}
                  >
                    <MessageSquare className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="flex items-center flex-wrap gap-1.5 text-[10px] text-slate-200">
                <span data-testid="hud-online-count" className="text-emerald-400 font-bold tabular-nums">
                  {mp.peers.length} Online
                </span>
                <span
                  data-testid="hud-pvp-badge"
                  className={`px-1.5 py-0.2 rounded border font-bold ${
                    mp.pvpEnabled
                      ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      : 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                  }`}
                >
                  {mp.pvpEnabled ? '⚔️ PvP AN' : '🛡️ PvP AUS'}
                </span>
                {mp.peers.map((peer) => (
                  <span
                    key={peer.id}
                    className="inline-flex items-center gap-1 bg-slate-900 border border-slate-800 px-1.5 py-0.2 rounded"
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: peer.color }} />
                    <span className="truncate max-w-[70px]">{peer.name}</span>
                  </span>
                ))}
              </div>

              {chatOpen && (
                <div className="pt-1 border-t border-slate-800 space-y-1">
                  <div className="max-h-24 overflow-y-auto space-y-0.5 text-[10px]" data-testid="mp-chat-feed">
                    {mp.chat.length === 0 ? (
                      <div className="text-slate-500">Noch keine Nachrichten...</div>
                    ) : (
                      mp.chat.slice(-6).map((c) => (
                        <div key={c.id} className="leading-tight break-words">
                          <span className="font-bold" style={{ color: c.color }}>
                            {c.playerName}:{' '}
                          </span>
                          <span className="text-slate-200">{c.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleChatSubmit} className="flex gap-1">
                    <input
                      data-testid="mp-chat-input"
                      type="text"
                      maxLength={140}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Nachricht..."
                      className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-[10px] text-white"
                    />
                    <button
                      type="submit"
                      data-testid="mp-chat-send"
                      aria-label="Senden"
                      className="px-1.5 py-0.5 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                    >
                      <Send className="w-2.5 h-2.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {hud.activeQuest && (
            <div className="bg-slate-950/90 border-l-2 border-pink-500 px-2.5 py-1.5 text-[11px] font-mono shadow-lg">
              <div className="flex items-center gap-1.5 text-pink-300 font-bold">
                <Target className="w-3 h-3 shrink-0" />
                <span className="truncate">{hud.activeQuest.title}</span>
              </div>
              <div className="text-slate-200 flex items-center justify-between gap-2 mt-0.5 tabular-nums">
                <span className="truncate">{hud.activeQuest.targetObjective}</span>
                <span className="text-amber-300 font-bold">
                  {hud.questProgress}/{hud.activeQuest.goalCount}
                </span>
              </div>
            </div>
          )}

          {hud.isSwimming && (
            <div
              data-testid="swimming-badge"
              className="inline-flex items-center gap-1.5 bg-sky-950/95 border border-sky-400/70 px-2.5 py-1 text-[11px] font-mono font-bold text-sky-300 shadow-lg"
            >
              <Waves className="w-3.5 h-3.5" />
              <span>SWIMMING · F near boat to board</span>
            </div>
          )}

          {hud.wearingSkis && (
            <div
              data-testid="ski-badge"
              className="inline-flex items-center gap-1.5 bg-sky-950/95 border border-sky-400 px-2.5 py-1 text-[11px] font-mono font-bold text-sky-200 shadow-lg"
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>SKIS ON · Carve downhill · K remove</span>
            </div>
          )}

          {hud.statusBanner && (
            <div
              data-testid="status-banner"
              className="bg-slate-950/95 border border-emerald-400/70 px-2.5 py-1 text-[11px] font-mono font-bold text-emerald-300 shadow-lg"
            >
              {hud.statusBanner}
            </div>
          )}
        </div>

        {/* Top-Right Stats + Buttons */}
        <div className="order-1 sm:order-2 flex items-start justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
          <div className="text-left sm:text-right space-y-0.5 sm:space-y-1 hud-shadow min-w-0">
            <div className="flex items-center justify-start sm:justify-end gap-1.5 sm:gap-2 flex-wrap">
              {hud.wantedStars > 0 && (
                <div data-testid="wanted-stars" className="flex items-center gap-0.5 text-amber-400">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                        i < hud.wantedStars ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                      }`}
                    />
                  ))}
                </div>
              )}
              <span
                data-testid="hud-health"
                className={`font-mono font-bold text-xs sm:text-sm tabular-nums ${
                  hud.health <= 30 ? 'text-rose-400' : 'text-rose-300'
                }`}
              >
                ♥ {hud.health}
              </span>
              {hud.armor > 0 && (
                <span className="font-mono font-bold text-xs sm:text-sm text-sky-300 tabular-nums">
                  🛡 {hud.armor}
                </span>
              )}
              <span
                data-testid="hud-money"
                className="font-mono font-bold text-base sm:text-xl text-emerald-400 tabular-nums"
              >
                ${hud.money.toLocaleString()}
              </span>
            </div>

            <div className="font-mono text-[10px] sm:text-xs text-slate-100 tabular-nums">
              {hud.timeFormatted} · {hud.phaseLabel} · <span className="capitalize">{hud.weather}</span>
              {hud.roadWetness > 0.25 ? ' · Wet Roads' : hud.snowLevel > 0.25 ? ' · Snowy' : ''}
            </div>

            {hud.heliActive && (
              <div className="flex items-center justify-start sm:justify-end gap-2 text-[10px] sm:text-[11px] font-mono text-rose-300 font-bold">
                <span>5★ CHOPPER</span>
                <div className="w-16 sm:w-20 h-1.5 bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.heliHp / 450) * 100))}%` }}
                  />
                </div>
              </div>
            )}

            {hud.inVehicle && hud.vehicleName && (
              <div
                data-testid="hud-vehicle"
                className="font-mono text-[11px] sm:text-xs text-pink-300 font-semibold tabular-nums"
              >
                {hud.vehicleName} · {hud.speedMph} MPH
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
            <button
              data-testid="ski-resort-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onTeleportSkiResort();
              }}
              aria-label="Go to Ski Resort"
              title="Shuttle to Monte Leonida Ski Resort"
              className="px-2.5 py-2 rounded border bg-sky-950/90 border-sky-400/70 text-sky-200 hover:bg-sky-800 text-xs font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ski Resort</span>
            </button>
            <button
              data-testid="phone-toggle"
              onClick={onTogglePhone}
              aria-label="Smartphone (Tab)"
              title="Smartphone (Tab)"
              className={`p-2 rounded border cursor-pointer ${
                phoneOpen
                  ? 'bg-pink-500 border-pink-400 text-slate-950'
                  : 'bg-slate-950/90 border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <button
              data-testid="voice-toggle"
              onClick={onToggleVoice}
              aria-label={hud.voiceEnabled ? 'Disable Voice-Over' : 'Enable Voice-Over'}
              title={hud.voiceEnabled ? 'Voice-Over ON' : 'Voice-Over OFF'}
              className={`p-2 rounded border cursor-pointer ${
                hud.voiceEnabled
                  ? 'bg-slate-950/90 border-sky-500/60 text-sky-300 hover:bg-slate-800'
                  : 'bg-slate-950/90 border-slate-700 text-slate-500 hover:bg-slate-800'
              }`}
            >
              {hud.voiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <button
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className="p-2 rounded bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              onClick={onTogglePause}
              aria-label="Pause Menu (Esc)"
              title="Pause Menu (Esc)"
              className="p-2 rounded bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: Minimap Bottom-Left, Interactive Prompt Center, Weapons & Phone Bottom-Right */}
      <div className="flex items-end justify-between gap-2 sm:gap-4">
        <div className={phoneOpen ? 'hidden sm:block shrink-0' : 'block shrink-0'}>
          <Minimap hud={hud} world={world} />
        </div>

        <div className="flex-1 flex flex-col items-center justify-end gap-1.5 pb-1 min-w-0">
          {hud.npcSubtitle && (
            <div
              data-testid="npc-subtitle"
              className="px-3 py-1 bg-slate-950/90 border border-sky-400/60 text-[11px] font-mono text-slate-100 rounded shadow-lg max-w-md text-center"
            >
              <span className="text-sky-300 font-bold">{hud.npcSubtitle.speaker}:</span> &ldquo;{hud.npcSubtitle.text}&rdquo;
            </div>
          )}
          {hud.nearPrompt &&
            (hud.nearStationKind ? (
              <button
                data-testid="interact-prompt"
                onClick={onInteractNearest}
                className="pointer-events-auto px-3 py-1.5 bg-slate-950/95 hover:bg-slate-900 border border-amber-400 text-[11px] sm:text-xs font-mono font-semibold text-amber-200 rounded shadow-lg cursor-pointer"
              >
                {hud.nearPrompt}
              </button>
            ) : (
              <div
                data-testid="interact-prompt"
                className="px-3 py-1.5 bg-slate-950/92 border border-pink-500/70 text-[11px] sm:text-xs font-mono text-slate-100 rounded shadow-lg"
              >
                {hud.nearPrompt}
              </div>
            ))}
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2 shrink-0 min-w-0">
          {phoneOpen ? (
            <VicePhone
              hud={hud}
              gpsTargets={gpsTargets}
              quests={quests}
              onClose={onTogglePhone}
              onSetTimePreset={onSetTimePreset}
              onSetWeather={onSetWeather}
              onSetWeatherAuto={onSetWeatherAuto}
              onTriggerLightning={onTriggerLightning}
              onSetTimeScale={onSetTimeScale}
              onSpawnVehicle={onSpawnVehicle}
              onSetGps={onSetGps}
              onSetRadio={onSetRadio}
              onStartQuest={onStartQuest}
              onSetWantedStars={onSetWantedStars}
              onTogglePvp={onTogglePvp}
            />
          ) : (
            <div className="flex flex-col items-end gap-1.5">
              {/* Weapon Wheel [G], Skis [K], Attack/Shoot, and 1-7 Weapon Strip when on foot */}
              {!hud.inVehicle && (
                <div className="flex flex-wrap justify-end items-center gap-1 bg-slate-950/90 border border-slate-800 p-1 rounded max-w-[198px] sm:max-w-none">
                  <button
                    data-testid="weapon-wheel-btn"
                    onClick={onToggleWeaponWheel}
                    title="Weapon Wheel (G)"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-pink-500/20 hover:bg-pink-500/35 border border-pink-400/60 text-pink-200 font-bold cursor-pointer"
                  >
                    <Grid className="w-3 h-3" />
                    <span>G</span>
                  </button>
                  <button
                    data-testid="ski-toggle-btn"
                    onClick={onToggleSkis}
                    title="Put On / Remove Alpine Skis (K)"
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border font-bold cursor-pointer ${
                      hud.wearingSkis
                        ? 'bg-sky-400 text-slate-950 border-sky-300'
                        : 'bg-sky-500/15 hover:bg-sky-500/30 border-sky-400/50 text-sky-200'
                    }`}
                  >
                    <Snowflake className="w-3 h-3" />
                    <span>K:Skis</span>
                  </button>
                  <button
                    data-testid="attack-btn"
                    onClick={onFireWeapon}
                    title="Attack / Shoot (Left Click or V)"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/70 text-rose-200 font-bold cursor-pointer"
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>{hud.activeWeapon === 'unarmed' ? 'Punch' : hud.activeWeapon === 'knife' ? 'Slash' : 'Shoot'}</span>
                  </button>
                  {WEAPON_SLOTS.map((slot) => {
                    const owned = hud.ownedWeapons.includes(slot.id);
                    const active = hud.activeWeapon === slot.id;
                    return (
                      <button
                        key={slot.id}
                        disabled={!owned}
                        onClick={() => onSelectWeapon(slot.id)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                          owned ? 'inline-block' : 'hidden sm:inline-block'
                        } ${
                          active
                            ? 'bg-amber-400 text-slate-950 font-bold cursor-pointer'
                            : owned
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer'
                              : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        {slot.keyNum}:{slot.short}
                        {owned && slot.id !== 'unarmed' && slot.id !== 'knife' ? `(${hud.ammo[slot.id]})` : ''}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="text-right font-mono text-[11px] text-slate-200 bg-slate-950/88 border border-slate-800 px-2.5 py-1 rounded hidden sm:block">
                <span className="text-pink-300 font-semibold">
                  {hud.radioStation === 'off' ? 'Radio Off' : `FM: ${hud.radioStation.toUpperCase()}`}
                </span>
                <span className="text-slate-400">
                  {hud.vehicleKind === 'helicopter'
                    ? ' · Space Steigen · Shift/C Sinken · WASD Fliegen · F Aussteigen'
                    : ' · Tab Phone · F Car/Boat · E Shop/Gondola · K Skis · G Wheel · V Shoot'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
