import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GunShopModal } from './components/GunShopModal';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { WastedOverlay } from './components/WastedOverlay';
import { WeaponWheel } from './components/WeaponWheel';
import { ViceEngine } from './game/ViceEngine';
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
  missionPassedInfo: null,
  wastedReason: null,
  minimapEntities: [],
};

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ViceEngine | null>(null);

  const [gameState, setGameState] = useState<GameState>('title');
  const [quality, setQuality] = useState<QualityPreset>('ultra4k');
  const [timePreset, setTimePreset] = useState<TimePreset>('sunrise');
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [gunShopOpen, setGunShopOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [world, setWorld] = useState<WorldBlueprint | null>(null);

  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;

  useEffect(() => {
    document.body.dataset.state = gameState;
  }, [gameState]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const engine = new ViceEngine({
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
    engineRef.current = engine;
    setWorld(engine.getWorldBlueprint());

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.setGameState('playing');
      setGameState('playing');
    }

    return () => {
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
    engine.setTimePreset(timePreset);
    engine.setQuality(quality);
    engine.setGameState('playing');
    setGameState('playing');
  }, [quality, timePreset]);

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

  return (
    <div ref={containerRef} className="relative w-screen h-screen overflow-hidden bg-slate-950">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {gameState === 'title' && (
        <TitleScreen
          quality={quality}
          timePreset={timePreset}
          onChangeQuality={handleChangeQuality}
          onChangeTimePreset={handleChangeTimePreset}
          onStart={handleStart}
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
          onResume={handleResume}
          onReturnTitle={handleReturnTitle}
          onChangeQuality={handleChangeQuality}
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
