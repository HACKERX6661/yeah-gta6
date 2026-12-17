import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GunShopModal } from './components/GunShopModal';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { WastedOverlay } from './components/WastedOverlay';
import { WeaponWheel } from './components/WeaponWheel';
import { ViceEngine } from './game/ViceEngine';
import { MultiplayerClient } from './multiplayer/MultiplayerClient';
import {
  GameState,
  HudSnapshot,
  QualityPreset,
  RadioStation,
  TimePreset,
  VehicleKind,
  WeaponId,
  WeatherMode,
  WorldBlueprint,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  money: 25000,
  health: 100,
  armor: 50,
  stamina: 100,
  wantedStars: 0,
  wantedHeat: 0,
  activeWeapon: 'unarmed',
  ownedWeapons: ['unarmed'],
  ammo: { unarmed: 0, knife: 0, pistol: 0, smg: 0, shotgun: 0, rifle: 0, rpg: 0 },
  weaponWheelOpen: false,
  hour: 6.2,
  timeFormatted: '06:12',
  phaseLabel: 'Sunrise',
  weather: 'clear',
  weatherAuto: true,
  roadWetness: 0,
  snowLevel: 0,
  voiceEnabled: true,
  wearingSkis: false,
  ridingGondola: false,
  timeScale: 0.22,
  inVehicle: false,
  isSwimming: false,
  vehicleName: null,
  vehicleKind: null,
  speedMph: 0,
  nearPrompt: null,
  nearStationKind: null,
  nearStationLabel: null,
  insideBuildingName: null,
  districtName: 'Ocean Drive',
  currentTownName: 'Vice Coast',
  activeStreamedTowns: 0,
  playerX: 84.5,
  playerZ: 16,
  playerYaw: Math.PI * 0.42,
  activeGps: null,
  gpsDistanceMeters: null,
  radioStation: 'synthwave',
  lightningFlash: 0,
  heliActive: false,
  heliHp: 450,
  swatCount: 0,
  activeQuest: null,
  questProgress: 0,
  questCompletedIds: [],
  statusBanner: null,
  npcSubtitle: null,
  welcomeSignBanner: null,
  missionPassedInfo: null,
  wastedReason: null,
  seekChase: null,
  minimapEntities: [],
  minimapPois: [],
};

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ViceEngine | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);

  const [initialRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') ?? '').trim().toUpperCase();
  });

  const [gameState, setGameState] = useState<GameState>('title');
  const [quality, setQuality] = useState<QualityPreset>('high');
  const [timePreset, setTimePreset] = useState<TimePreset>('sunrise');
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [gunShopOpen, setGunShopOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [downloadingGame, setDownloadingGame] = useState(false);
  const [mpBusy, setMpBusy] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [world, setWorld] = useState<WorldBlueprint | null>(null);
  const [initError, setInitError] = useState<string | null>(null);

  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;

  useEffect(() => {
    document.body.dataset.state = gameState;
  }, [gameState]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let engine: ViceEngine;
    try {
      engine = new ViceEngine({
        canvas,
        container,
        quality,
        timePreset,
        onHudUpdate: (snap) => setHud(snap),
        onTogglePhone: () => setPhoneOpen((prev) => !prev),
        onOpenGunShop: () => setGunShopOpen(true),
        onWastedChange: (wasted) => {
          if (wasted) {
            setGunShopOpen(false);
            setPhoneOpen(false);
            setGameState('wasted');
          } else {
            setGameState('playing');
          }
        },
        onTogglePause: () => {
          setGunShopOpen(false);
          if (gameStateRef.current === 'playing') {
            engine.setGameState('paused');
            setGameState('paused');
          } else if (gameStateRef.current === 'paused') {
            engine.setGameState('playing');
            setGameState('playing');
          }
        },
      });
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer in this browser.');
      return;
    }
    engineRef.current = engine;
    setWorld(engine.getWorldBlueprint());

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.setGameState('playing');
      setGameState('playing');
    }

    return () => {
      mpClientRef.current?.dispose();
      mpClientRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    mpClientRef.current?.dispose();
    mpClientRef.current = null;
    engine.setMultiplayerClient(null);
    engine.setTimePreset(timePreset);
    engine.setQuality(quality);
    engine.setGameState('playing');
    setGameState('playing');
  }, [quality, timePreset]);

  const handleCreateMultiplayer = useCallback(
    async (playerName: string) => {
      const engine = engineRef.current;
      if (!engine || mpBusy) return;
      setMpBusy(true);
      setMpError(null);
      try {
        mpClientRef.current?.dispose();
        const client = new MultiplayerClient();
        const snap = await client.createRoom(playerName, timePreset, 'clear');
        mpClientRef.current = client;
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        engine.setTimePreset(timePreset);
        engine.setQuality(quality);
        engine.setMultiplayerClient(client, snap.world);
        engine.setGameState('playing');
        setGameState('playing');
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Raum konnte nicht erstellt werden.');
      } finally {
        setMpBusy(false);
      }
    },
    [mpBusy, quality, timePreset],
  );

  const handleJoinMultiplayer = useCallback(
    async (code: string, playerName: string) => {
      const engine = engineRef.current;
      if (!engine || mpBusy) return;
      setMpBusy(true);
      setMpError(null);
      try {
        mpClientRef.current?.dispose();
        const client = new MultiplayerClient();
        const snap = await client.joinRoom(code, playerName);
        mpClientRef.current = client;
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        engine.setQuality(quality);
        engine.setMultiplayerClient(client, snap.world);
        engine.setGameState('playing');
        setGameState('playing');
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Beitritt fehlgeschlagen.');
      } finally {
        setMpBusy(false);
      }
    },
    [mpBusy, quality],
  );

  const handleChangeQuality = useCallback((q: QualityPreset) => {
    setQuality(q);
    engineRef.current?.setQuality(q);
  }, []);

  const handleChangeTimePreset = useCallback((t: TimePreset) => {
    setTimePreset(t);
    engineRef.current?.setTimePreset(t);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setGameState('playing');
    setGameState('playing');
  }, []);

  const handleReturnTitle = useCallback(() => {
    setPhoneOpen(false);
    setGunShopOpen(false);
    mpClientRef.current?.dispose();
    mpClientRef.current = null;
    engineRef.current?.setMultiplayerClient(null);
    engineRef.current?.setGameState('title');
    setGameState('title');
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleDownloadSave = useCallback(() => {
    const snap = engineRef.current?.exportSaveSnapshot();
    if (!snap) return;
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vice-coast-save-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleLoadSave = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (engineRef.current?.loadSaveSnapshot(parsed)) {
          engineRef.current.setGameState('playing');
          setGameState('playing');
        }
      } catch {
        // Ignore malformed JSON file
      }
    };
    reader.readAsText(file);
  }, []);

  const handleDownloadFullGame = useCallback(async () => {
    if (downloadingGame) return;
    setDownloadingGame(true);
    try {
      const resp = await fetch('./vice-coast-1zu1.html', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const html = await resp.text();
      if (!html.includes('<div id="root">') || html.length < 50_000) {
        throw new Error('Standalone bundle not ready');
      }
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vice-coast-1zu1.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      const a = document.createElement('a');
      a.href = './vice-coast-1zu1.html';
      a.download = 'vice-coast-1zu1.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloadingGame(false);
    }
  }, [downloadingGame]);

  const handleDownloadPhoto = useCallback(() => {
    const url = engineRef.current?.capturePhotoDataUrl() ?? canvasRef.current?.toDataURL('image/png');
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `vice-coast-photo-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);

  return (
    <div ref={containerRef} className="relative w-screen h-screen overflow-hidden bg-slate-950">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {initError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-6 text-slate-100">
          <div className="max-w-md border border-rose-500/60 bg-slate-900 p-6 rounded space-y-2">
            <h2 className="font-display text-lg font-bold text-rose-400">3D Graphics Unavailable</h2>
            <p className="text-sm text-slate-300">{initError}</p>
          </div>
        </div>
      )}

      {!initError && gameState === 'title' && (
        <TitleScreen
          quality={quality}
          timePreset={timePreset}
          downloadingGame={downloadingGame}
          initialRoomCode={initialRoomCode}
          mpBusy={mpBusy}
          mpError={mpError}
          onChangeQuality={handleChangeQuality}
          onChangeTimePreset={handleChangeTimePreset}
          onStart={handleStart}
          onCreateMultiplayer={handleCreateMultiplayer}
          onJoinMultiplayer={handleJoinMultiplayer}
          onClearMpError={() => setMpError(null)}
          onDownloadFullGame={handleDownloadFullGame}
          onDownloadSave={handleDownloadSave}
          onLoadSave={handleLoadSave}
        />
      )}

      {gameState === 'playing' && (
        <GameHud
          hud={hud}
          world={world}
          phoneOpen={phoneOpen}
          muted={muted}
          onTogglePhone={() => setPhoneOpen((p) => !p)}
          onToggleMute={handleToggleMute}
          onToggleVoice={() => engineRef.current?.toggleVoiceOver()}
          onToggleSkis={() => engineRef.current?.toggleSkis()}
          onTeleportSkiResort={() => engineRef.current?.teleportToSkiResort()}
          onTogglePause={() => {
            setGunShopOpen(false);
            engineRef.current?.setGameState('paused');
            setGameState('paused');
          }}
          onSetTimePreset={(p: TimePreset) => engineRef.current?.setTimePreset(p)}
          onSetWeather={(w: WeatherMode) => engineRef.current?.setWeather(w)}
          onSetWeatherAuto={(auto: boolean) => engineRef.current?.setWeatherAuto(auto)}
          onTriggerLightning={() => engineRef.current?.triggerLightning()}
          onSetTimeScale={(s: number) => engineRef.current?.setTimeScale(s)}
          onSpawnVehicle={(k: VehicleKind) => engineRef.current?.spawnVehicle(k)}
          onSetGps={(id: string | null) => engineRef.current?.setGpsTarget(id)}
          onSetRadio={(r: RadioStation) => engineRef.current?.setRadioStation(r)}
          onStartQuest={(qid: string) => engineRef.current?.startQuest(qid)}
          onSetWantedStars={(stars: number) => engineRef.current?.setWantedStars(stars)}
          onSelectWeapon={(w: WeaponId) => engineRef.current?.selectWeapon(w)}
          onToggleWeaponWheel={() => engineRef.current?.toggleWeaponWheel()}
          onFireWeapon={() => engineRef.current?.fireActiveWeapon()}
          onInteractNearest={() => engineRef.current?.interactNearest()}
          onSendChat={(text: string) => engineRef.current?.sendChatMessage(text)}
          onTogglePvp={(enabled: boolean) => engineRef.current?.setMultiplayerPvp(enabled)}
          gpsTargets={world?.gpsTargets ?? []}
          quests={world?.quests ?? []}
        />
      )}

      {gameState === 'playing' && hud.weaponWheelOpen && (
        <WeaponWheel
          activeWeapon={hud.activeWeapon}
          ownedWeapons={hud.ownedWeapons}
          ammo={hud.ammo}
          onSelect={(w) => engineRef.current?.selectWeapon(w)}
          onClose={() => engineRef.current?.toggleWeaponWheel()}
        />
      )}

      {gameState === 'playing' && gunShopOpen && (
        <GunShopModal
          money={hud.money}
          armor={hud.armor}
          ownedWeapons={hud.ownedWeapons}
          activeWeapon={hud.activeWeapon}
          ammo={hud.ammo}
          onBuy={(item) => engineRef.current?.buyWeaponOrArmor(item) ?? false}
          onEquip={(w) => engineRef.current?.selectWeapon(w)}
          onClose={() => setGunShopOpen(false)}
        />
      )}

      {gameState === 'paused' && (
        <PauseModal
          quality={quality}
          downloadingGame={downloadingGame}
          roomCode={hud.multiplayer?.roomCode}
          onResume={handleResume}
          onReturnTitle={handleReturnTitle}
          onChangeQuality={handleChangeQuality}
          onDownloadFullGame={handleDownloadFullGame}
          onDownloadSave={handleDownloadSave}
          onDownloadPhoto={handleDownloadPhoto}
        />
      )}

      {gameState === 'wasted' && (
        <WastedOverlay
          reason={hud.wastedReason}
          money={hud.money}
          onRespawn={() => engineRef.current?.respawnAfterWasted()}
          onMainMenu={handleReturnTitle}
        />
      )}
    </div>
  );
}
