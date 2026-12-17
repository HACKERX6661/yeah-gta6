import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ViceAudioEngine } from './audio';
import {
  BuildingRig,
  GondolaRig,
  HelicopterRig,
  HumanRig,
  TrafficSignalRig,
  VehicleRig,
  buildAutobahnGantry,
  buildCrosswalkGroup,
  buildEnterableBuildingGroup,
  buildFountainGroup,
  buildGondolaSystem,
  buildHelicopterGroup,
  buildHighwayGuardrails,
  buildHouseGroup,
  buildHumanGroup,
  buildPhysicsPropGroup,
  buildRiverBridgesAndBanks,
  buildSeekBarricade,
  buildSeekGuideArrow,
  buildSkiResortDetails,
  buildStreetHydrantsAndBenches,
  buildStreetLampGroup,
  buildTownCanalGroup,
  buildTrafficSignalGroup,
  buildTreeGroup,
  buildVehicleGroup,
  buildWelcomeSignArch,
} from './models';
import {
  computeCrashDamage,
  computeGondolaPose,
  computePursuitDrive,
  computeTrafficDensityFactor,
  computeWantedStars,
  getGondolaStationFloorY,
  getPoliceSpawnTargets,
  getTrafficSignalPhase,
  intersectRaySphere,
  resolveBodyImpulse,
  shouldTrafficStopForSignalOrCrosswalk,
  stepHelicopterPhysics,
  stepSkiPhysics,
  stepVehiclePhysics,
} from './physics';
import { WorldTexturePack, createOceanMaterial, createSkyMaterial, createWorldTextures } from './textures';
import { batchStaticGroup } from './meshBatcher';
import { TownSavedState, computeStreamingVisibility, generateTownChunk } from './townStreamer';
import {
  CanalSpec,
  CloudSpec,
  GameState,
  GpsTarget,
  HudSnapshot,
  InteractiveStation,
  MinimapEntity,
  MinimapPoi,
  NpcRole,
  QualityPreset,
  QuestSpec,
  RadioStation,
  TimePreset,
  TownChunkSpec,
  VehicleKind,
  WeaponId,
  WeatherMode,
  WorldBlueprint,
} from './types';
import { MultiplayerClient } from '../multiplayer/MultiplayerClient';
import type { RemotePlayerState } from '../multiplayer/protocol';
import {
  CITY_ELEV,
  GONDOLA_BASE,
  GONDOLA_SUMMIT,
  RIVER_MAX_X,
  RIVER_MIN_X,
  SEA_LEVEL,
  SOUTH_BAY_Z,
  STREAM_STEP_METERS,
  WEAPON_CATALOG,
  WORLD_HALF_SIZE,
  computeAtmosphereState,
  formatTimeOfDay,
  generateWorldBlueprint,
  getBridgeElevationAt,
  getDistrictName,
  getItalianCanalAt,
  groundHeightAt,
  presetToHour,
  resolveWorldCollision,
  riverCenterZ,
  surfaceHeightAt,
  waveHeightAt,
} from './worldGen';

interface ActiveVehicle {
  id: string;
  kind: VehicleKind;
  bodyColor: string;
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  speed: number;
  pitchTilt: number;
  rollTilt: number;
  radius: number;
  mass: number;
  hp: number;
  exploded: boolean;
  isTraffic: boolean;
  isPursuit: boolean;
  laneAxis?: 'x' | 'z';
  laneDir?: 1 | -1;
  routeKind?: 'loop' | 'lkw_highway';
  trafficSlotNorm?: number;
  trafficHidden?: boolean;
  deliveryPause: number;
  crashCooldown: number;
  chunkKey?: string;
  canalBounds?: { axis: 'x' | 'z'; center: number; minAlong: number; maxAlong: number };
}

interface ActivePedestrian {
  id: string;
  role: NpcRole;
  gangCrew?: 'vipers' | 'kings';
  rig: HumanRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  walkPhase: number;
  originX: number;
  originZ: number;
  patrolAxis: 'x' | 'z';
  hp: number;
  knockdownTimer: number;
  staggerTimer: number;
  hostile: boolean;
  fireCooldown: number;
  droppedLoot: boolean;
  isSeekChaser?: boolean;
  voicePitch?: number;
  voiceRate?: number;
  voiceCooldown?: number;
}

interface ActiveProp {
  id: string;
  kind: 'crate' | 'cone' | 'barrel';
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  mass: number;
  spin: number;
}

interface BulletTracer {
  line: THREE.Line;
  age: number;
  maxAge: number;
}

interface ActiveRocket {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

interface ActiveExplosion {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface RemotePlayerActor {
  state: RemotePlayerState;
  renderX: number;
  renderY: number;
  renderZ: number;
  renderYaw: number;
  walkPhase: number;
  humanRig: HumanRig;
  nameSprite: THREE.Sprite;
  contactShadow: THREE.Mesh;
  vehicleRig?: { kind: VehicleKind; color: string; rig: VehicleRig };
  lastWeapon: WeaponId;
  lastSkis: boolean;
}

interface WorldPickup {
  mesh: THREE.Group;
  kind: 'cash' | Exclude<WeaponId, 'unarmed'>;
  x: number;
  y: number;
  z: number;
  value: number;
}

interface WakeWave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
}

interface SprinklerDrop {
  homeX: number;
  homeY: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  isFountain?: boolean;
}

export class ViceEngine {
  private canvas: HTMLCanvasElement;
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private useComposer = false;
  private envTexture: THREE.Texture | null = null;
  private currentShadowMapSize = 0;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private quality: QualityPreset = 'high';
  private resizeObserver: ResizeObserver;

  private world: WorldBlueprint;
  private textures: WorldTexturePack;
  private oceanMat: THREE.ShaderMaterial;
  private skyMat: THREE.ShaderMaterial;
  private skyMesh!: THREE.Mesh;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private cloudMat: THREE.MeshStandardMaterial;
  private nightWindowMat: THREE.MeshStandardMaterial;
  private neonAccentMat: THREE.MeshStandardMaterial;
  private brightBulbMat: THREE.MeshStandardMaterial;
  private dimBulbMat: THREE.MeshStandardMaterial;
  private pooledStreetLights: THREE.PointLight[] = [];
  private signalRigs: TrafficSignalRig[] = [];

  private buildingRigs: Map<string, BuildingRig> = new Map();
  private homeCityGroup = new THREE.Group();
  private staticCityGroup = new THREE.Group();
  private homeCityMounted = true;
  private colWorldDirty = true;
  private persistentColWorld: {
    halfSize: number;
    buildings: WorldBlueprint['buildings'];
    houses: WorldBlueprint['houses'];
    trees: WorldBlueprint['trees'];
    piers: WorldBlueprint['piers'];
    fountains?: WorldBlueprint['fountains'];
    bridges?: WorldBlueprint['bridges'];
    canals?: CanalSpec[];
  } | null = null;
  private crosswalkPedsBuf: Array<{ x: number; z: number }> = [];
  private lastMpSentKey = '';
  private lastMpSentAt = 0;
  private loadedTownChunks: Map<
    string,
    { spec: TownChunkSpec; group: THREE.Group; roadMats: THREE.MeshStandardMaterial[]; buildingRigs: Map<string, BuildingRig> }
  > = new Map();
  private townSavedStates: Map<string, TownSavedState> = new Map();
  private seenWelcomeKeys: Set<string> = new Set();
  private currentTownName = 'Vice Coast';
  private welcomeSignBanner: { title: string; subtitle: string } | null = null;
  private welcomeBannerTimer = 0;

  private bankVaultOpen = false;
  private stationCooldowns: Map<string, number> = new Map();

  // Terrain & Weather Wetness / Puddles / Snowfall
  private terrainGeo!: THREE.BufferGeometry;
  private terrainBaseColors!: Float32Array;
  private roadMaterials: THREE.MeshStandardMaterial[] = [];
  private puddleMat!: THREE.MeshStandardMaterial;
  private puddlePool: Array<{ mesh: THREE.Mesh }> = [];
  private snowPoints!: THREE.Points;
  private snowPositions!: Float32Array;
  private roadWetness = 0;
  private lastRoadWetness = -1;
  private snowLevel = 0;
  private lastSnowTint = -1;
  private lastSignalPhaseKey = '';
  private lampSortAccum = 99;
  private lastLampIntensity = -1;
  private tmpSunDir = new THREE.Vector3();
  private tmpCloudSlate = new THREE.Color('#cbd5e1');
  private tmpHemiHorizon = new THREE.Color();
  private cachedColWorld: {
    halfSize: number;
    buildings: WorldBlueprint['buildings'];
    houses: WorldBlueprint['houses'];
    trees: WorldBlueprint['trees'];
    piers: WorldBlueprint['piers'];
    fountains?: WorldBlueprint['fountains'];
    bridges?: WorldBlueprint['bridges'];
    canals?: CanalSpec[];
  } | null = null;

  // Mount Leonida Gondola & Alpine Skis
  private gondolaRig!: GondolaRig;
  private gondolaLoopPhase = 0.015;
  private ridingGondola = false;
  private riddenCabinIndex: number | null = null;
  private gondolaRideTarget: 'base' | 'summit' = 'summit';
  private gondolaStations: InteractiveStation[] = [];
  private skiJumpRamps: Array<{ x: number; y: number; z: number }> = [];
  private wearingSkis = false;
  private skiVx = 0;
  private skiVz = 0;
  private skiCarveSfxAccum = 0;

  // Bank Robbery Roblox-Doors-Inspired Seek Chase
  private seekChaseActive = false;
  private seekChasePhase: 'alarm' | 'running' | 'escaped' = 'alarm';
  private seekChaseTimer = 0;
  private seekEscapeTarget = { x: 144, z: 42 };
  private seekGroup: THREE.Group | null = null;
  private seekArrows: THREE.Group[] = [];
  private seekArrowBaseY: number[] = [];
  private seekBarricades: Array<{ x: number; z: number; yaw: number }> = [];
  private seekBeaconMesh: THREE.Mesh | null = null;
  private seekChasers: ActivePedestrian[] = [];
  private seekTackleCooldown = 0;

  private playerRig: HumanRig;
  private playerX: number;
  private playerY: number;
  private playerZ: number;
  private playerVy = 0;
  private playerYaw: number;
  private playerWalkPhase = 0;
  private onGround = true;
  private isSwimming = false;
  private meleeAnimTimer = 0;
  private staggerTimer = 0;
  private bailTimer = 0;
  private bailVx = 0;
  private bailVz = 0;
  private cameraTrauma = 0;

  private camYaw: number;
  private camPitch = 0.24;
  private camDist = 7.4;

  private vehicles: ActiveVehicle[] = [];
  private activeVehicle: ActiveVehicle | null = null;
  private pedestrians: ActivePedestrian[] = [];
  private props: ActiveProp[] = [];
  private tracers: BulletTracer[] = [];
  private rockets: ActiveRocket[] = [];
  private explosions: ActiveExplosion[] = [];
  private pickups: WorldPickup[] = [];
  private cloudGroups: Array<{ group: THREE.Group; spec: CloudSpec }> = [];

  // 5-Star Helicopter
  private heliRig: HelicopterRig;
  private heliActive = false;
  private heliHp = 450;
  private heliX = 160;
  private heliY = 26;
  private heliZ = 16;
  private heliYaw = 0;
  private heliFireCooldown = 1.2;

  // Boat & Swimmer Wake Pool
  private wakePool: WakeWave[] = [];
  private wakeCursor = 0;
  private wakeEmitAccum = 0;

  // Garden Sprinklers
  private sprinklerDrops: SprinklerDrop[] = [];
  private sprinklerPositions: Float32Array;
  private sprinklerGeo: THREE.BufferGeometry;

  // Storm Rain & Auto Weather
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private lightningTimer = 6.5;
  private lightningFlash = 0;
  private weatherAuto = true;
  private weatherAutoTimer = 38;

  // Player Combat, Economy, Wanted Heat & Quests (Starts with FISTS ONLY!)
  private gameState: GameState = 'title';
  private hour = presetToHour('sunrise');
  private timeScale = 0.22;
  private weather: WeatherMode = 'clear';
  private radioStation: RadioStation = 'synthwave';
  private activeGps: GpsTarget | null = null;
  private money = 25000;
  private health = 100;
  private armor = 25;
  private stamina = 100;
  private wantedHeat = 0;
  private wantedStars = 0;
  private activeWeapon: WeaponId = 'unarmed';
  private ownedWeapons: WeaponId[] = ['unarmed'];
  private weaponWheelOpen = false;
  private ammo: Record<WeaponId, number> = {
    unarmed: 0,
    knife: 999,
    pistol: 0,
    smg: 0,
    shotgun: 0,
    rifle: 0,
    rpg: 0,
  };
  private lastFireMs = 0;
  private activeQuest: QuestSpec | null = null;
  private questProgress = 0;
  private questCompletedIds: string[] = [];
  private statusBanner: string | null = null;
  private bannerTimer = 0;
  private npcSubtitle: { speaker: string; text: string } | null = null;
  private npcSubtitleTimer = 0;
  private ambientVoiceCooldown = 3.2;
  private pursuitVoiceCooldown = 1.5;
  private lastInsideBuildingId: string | null = null;
  private missionPassedInfo: { title: string; reward: number } | null = null;
  private missionPassedTimer = 0;
  private wastedReason: string | null = null;

  private keys = new Set<string>();
  private mouseHeld = false;
  private draggingMouse = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private elapsed = 0;
  private lastFrameMs = performance.now();
  private rafId = 0;
  private timerId: number | null = null;
  private disposed = false;
  private hudAccum = 0;
  private policeCheckAccum = 0;
  private streamCheckAccum = 0;
  private mpClient: MultiplayerClient | null = null;
  private mpPvpEnabled = true;
  private mpSyncAccum = 0;
  private remotePlayers = new Map<string, RemotePlayerActor>();

  private audio = new ViceAudioEngine();
  private onHudUpdate: (snap: HudSnapshot) => void;
  private onTogglePhone: () => void;
  private onTogglePause: () => void;
  private onOpenGunShop: () => void;
  private onWastedChange: (wasted: boolean) => void;

  constructor(opts: {
    canvas: HTMLCanvasElement;
    container: HTMLElement;
    quality: QualityPreset;
    timePreset: TimePreset;
    onHudUpdate: (snap: HudSnapshot) => void;
    onTogglePhone: () => void;
    onTogglePause: () => void;
    onOpenGunShop: () => void;
    onWastedChange: (wasted: boolean) => void;
  }) {
    this.canvas = opts.canvas;
    this.container = opts.container;
    this.quality = opts.quality;
    this.hour = presetToHour(opts.timePreset);
    this.onHudUpdate = opts.onHudUpdate;
    this.onTogglePhone = opts.onTogglePhone;
    this.onTogglePause = opts.onTogglePause;
    this.onOpenGunShop = opts.onOpenGunShop;
    this.onWastedChange = opts.onWastedChange;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isSoftwareGl && opts.quality !== 'performance',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && opts.quality !== 'performance';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#7fb4d9', 0.0014);

    if (!this.isSoftwareGl) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    this.scene.environment = opts.quality === 'performance' ? null : this.envTexture;
    this.scene.environmentIntensity = 0.42;

    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.25, 1600);

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createWorldTextures(maxAniso);
    this.oceanMat = createOceanMaterial();
    this.skyMat = createSkyMaterial();

    this.world = generateWorldBlueprint(2026);
    this.activeQuest = this.world.quests[0] ?? null;
    this.activeGps = this.world.gpsTargets[1] ?? null;

    this.playerX = this.world.playerSpawn.x;
    this.playerY = this.world.playerSpawn.y;
    this.playerZ = this.world.playerSpawn.z;
    this.playerYaw = this.world.playerSpawn.yaw;
    this.camYaw = this.playerYaw + Math.PI;

    this.hemiLight = new THREE.HemisphereLight('#7dd3fc', '#3a342a', 0.55);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#f5b873', 1.1);
    this.sunLight.castShadow = !this.isSoftwareGl && opts.quality !== 'performance';
    const initShadowSize = opts.quality === 'ultra4k' ? 2048 : 1024;
    this.currentShadowMapSize = initShadowSize;
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 85;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight('#fde68a', 0, 38, 1.6);
      this.scene.add(pl);
      this.pooledStreetLights.push(pl);
    }

    this.cloudMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.96, transparent: true, opacity: 0.85 });
    this.nightWindowMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      emissive: '#fef08a',
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.25,
    });
    this.neonAccentMat = new THREE.MeshStandardMaterial({
      color: '#ec4899',
      emissive: '#ec4899',
      emissiveIntensity: 0.75,
      roughness: 0.22,
    });
    this.brightBulbMat = new THREE.MeshStandardMaterial({
      color: '#fefce8',
      emissive: '#fde047',
      emissiveIntensity: 0.5,
      roughness: 0.2,
    });
    this.dimBulbMat = new THREE.MeshStandardMaterial({
      color: '#fef3c7',
      emissive: '#d97706',
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });

    this.scene.add(this.homeCityGroup);
    this.homeCityGroup.add(this.staticCityGroup);
    this.buildTerrainAndSky();
    this.buildRoadsAndPiers();
    this.buildCityObjects();

    // Player starts UNARMED (Fists only!) with cool coastal jacket & shades
    this.playerRig = buildHumanGroup({
      role: 'civilian',
      shirtColor: '#f43f5e',
      pantsColor: '#0f172a',
      skinTone: '#e0ac84',
      hairColor: '#18181b',
      hasHat: false,
      faceStyle: 'shades',
      facialHair: 'stubble',
      shirtPattern: 'jacket',
      hairStyle: 'parted',
      eyeColor: '#0284c7',
    });
    this.playerRig.setWeapon?.('unarmed');
    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.group.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.group);

    this.heliRig = buildHelicopterGroup();
    this.heliRig.group.visible = false;
    this.scene.add(this.heliRig.group);

    const wakeGeo = new THREE.BoxGeometry(0.45, 0.12, 1.55);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(wakeGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.wakePool.push({ mesh, mat, active: false, age: 0, maxAge: 1.9, x: 0, z: 0, vx: 0, vz: 0, yaw: 0 });
    }

    const sprinklerHouses = this.world.houses.filter((house) => house.hasSprinkler);
    for (const house of sprinklerHouses) {
      for (let d2 = 0; d2 < 14; d2++) {
        this.sprinklerDrops.push({
          homeX: house.sprinklerX,
          homeY: house.sprinklerY + 0.35,
          homeZ: house.sprinklerZ,
          x: house.sprinklerX,
          y: house.sprinklerY + 0.35,
          z: house.sprinklerZ,
          vx: 0,
          vy: 0,
          vz: 0,
          phase: (d2 / 14) * 1.15,
        });
      }
    }
    for (const f of this.world.fountains) {
      for (let d2 = 0; d2 < 12; d2++) {
        this.sprinklerDrops.push({
          homeX: f.x,
          homeY: f.y + 2.55,
          homeZ: f.z,
          x: f.x,
          y: f.y + 2.55,
          z: f.z,
          vx: 0,
          vy: 0,
          vz: 0,
          phase: (d2 / 12) * 1.15,
          isFountain: true,
        });
      }
    }
    this.sprinklerPositions = new Float32Array(Math.max(1, this.sprinklerDrops.length) * 3);
    this.sprinklerGeo = new THREE.BufferGeometry();
    this.sprinklerGeo.setAttribute('position', new THREE.BufferAttribute(this.sprinklerPositions, 3));
    const sprinklerPts = new THREE.Points(
      this.sprinklerGeo,
      new THREE.PointsMaterial({ color: '#e0f2fe', size: 0.34, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    sprinklerPts.frustumCulled = false;
    this.homeCityGroup.add(sprinklerPts);

    const rainCount = 460;
    this.rainPositions = new Float32Array(rainCount * 6);
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.48 }),
    );
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    const snowCount = 520;
    this.snowPositions = new Float32Array(snowCount * 3);
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({ color: '#f8fafc', size: 0.42, transparent: true, opacity: 0.88, depthWrite: false }),
    );
    this.snowPoints.visible = false;
    this.snowPoints.frustumCulled = false;
    this.scene.add(this.snowPoints);

    this.applyQualitySettings();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.bindEvents();

    this.syncAtmosphere();
    this.emitHud();
    this.scheduleNextTick();
  }

  private buildTerrainAndSky(): void {
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(760, 28, 16), this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -100;
    this.scene.add(this.skyMesh);

    const size = WORLD_HALF_SIZE * 2;
    const segs = this.isSoftwareGl ? 160 : 220;
    this.terrainGeo = new THREE.PlaneGeometry(size, size, segs, segs);
    this.terrainGeo.rotateX(-Math.PI / 2);

    const pos = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    this.terrainBaseColors = new Float32Array(pos.count * 3);
    const tmpCol = new THREE.Color();

    const pisteDx = GONDOLA_BASE.x - GONDOLA_SUMMIT.x;
    const pisteDz = GONDOLA_BASE.z - GONDOLA_SUMMIT.z;
    const pisteLenSq = Math.max(1, pisteDx * pisteDx + pisteDz * pisteDz);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = groundHeightAt(vx, vz);
      pos.setY(i, vy);

      const distSkiPeak = Math.hypot(vx - GONDOLA_SUMMIT.x, vz - GONDOLA_SUMMIT.z);
      const projT = Math.max(0, Math.min(1, ((vx - GONDOLA_SUMMIT.x) * pisteDx + (vz - GONDOLA_SUMMIT.z) * pisteDz) / pisteLenSq));
      const pistePx = GONDOLA_SUMMIT.x + pisteDx * projT;
      const pistePz = GONDOLA_SUMMIT.z + pisteDz * projT;
      const distToPiste = Math.hypot(vx - pistePx, vz - pistePz);

      if (vy < 0.25) tmpCol.set('#7a6b4f');
      else if (vy < CITY_ELEV - 0.15 && (vx > 92 || vz > SOUTH_BAY_Z - 4)) tmpCol.set('#c4ab7c');
      else if (distToPiste < 28 && vy > CITY_ELEV + 0.45) {
        // Groomed Alpine Snow Piste running cleanly from Summit to Ski Resort Base!
        tmpCol.set('#f1f5f9');
      } else if (distSkiPeak < 195 && vy > CITY_ELEV + 11) {
        // Permanent snow-capped Mount Leonida Ski Slope!
        const snowMix = Math.min(1, Math.max(0, (vy - (CITY_ELEV + 11)) / 22));
        tmpCol.set('#475569').lerp(new THREE.Color('#eef6ff'), snowMix);
      } else if (vy > CITY_ELEV + 24) tmpCol.set('#647080');
      else if (vy > CITY_ELEV + 1.5) tmpCol.set('#27542e');
      else tmpCol.set('#366b30');

      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
      this.terrainBaseColors[i * 3] = tmpCol.r;
      this.terrainBaseColors[i * 3 + 1] = tmpCol.g;
      this.terrainBaseColors[i * 3 + 2] = tmpCol.b;
    }
    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.terrainGeo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(
      this.terrainGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.01 }),
    );
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);

    // Massive realistic ocean plane
    const oceanGeo = new THREE.PlaneGeometry(1600, 1600, 96, 96);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    oceanMesh.position.set(420, SEA_LEVEL, 80);
    this.scene.add(oceanMesh);

    const cloudPuffGeo = new THREE.SphereGeometry(0.5, 10, 8);
    cloudPuffGeo.userData.shared = true;
    for (const c of this.world.clouds) {
      const cg = new THREE.Group();
      cg.position.set(c.x, c.y, c.z);
      for (const [ox, oy, oz, s] of [
        [0, 0, 0, 1.0],
        [-0.36, -0.08, 0.14, 0.72],
        [0.38, -0.05, -0.1, 0.78],
        [0.1, 0.18, 0.06, 0.65],
      ]) {
        const puff = new THREE.Mesh(cloudPuffGeo, this.cloudMat);
        puff.scale.set(c.scaleX * s, c.scaleY * s, c.scaleZ * s);
        puff.position.set(ox * c.scaleX, oy * c.scaleY, oz * c.scaleZ);
        cg.add(puff);
      }
      this.scene.add(cg);
      this.cloudGroups.push({ group: cg, spec: c });
    }
  }

  private buildRoadsAndPiers(): void {
    for (const r of this.world.roads) {
      const dx = r.x1 - r.x0;
      const dz = r.z1 - r.z0;
      const len = Math.hypot(dx, dz) + r.width;
      const cx = (r.x0 + r.x1) * 0.5;
      const cz = (r.z0 + r.z1) * 0.5;

      const roadMap = this.textures.asphaltMap.clone();
      roadMap.repeat.set(1, Math.max(1, Math.round(len / 24)));
      roadMap.needsUpdate = true;

      const roadMat = new THREE.MeshStandardMaterial({
        map: roadMap,
        roughnessMap: this.textures.asphaltRoughness,
        roughness: 0.94,
        metalness: 0.02,
      });

      const crossesWater = r.isMountainRoad || (Math.abs(dx) < 1 && Math.min(r.z0, r.z1) <= 106 && Math.max(r.z0, r.z1) >= 106);
      const segCount = r.isMountainRoad ? 128 : crossesWater ? 72 : 12;
      const roadGeo = new THREE.PlaneGeometry(r.width, len, 2, segCount);
      roadGeo.rotateX(-Math.PI / 2);
      if (Math.abs(dx) > Math.abs(dz)) roadGeo.rotateY(Math.PI / 2);

      // Conform mountain highway & arched bridge road decks cleanly to surface height!
      if (crossesWater) {
        const pos = roadGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const wx = cx + pos.getX(i);
          const wz = cz + pos.getZ(i);
          pos.setY(i, surfaceHeightAt(wx, wz) + (r.isMountainRoad ? 0.04 : 0.032));
        }
        roadGeo.computeVertexNormals();
      }

      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.position.set(cx, crossesWater ? 0 : CITY_ELEV + 0.028, cz);
      roadMesh.receiveShadow = true;
      this.staticCityGroup.add(roadMesh);
      this.roadMaterials.push(roadMat);
    }

    // Dynamic Rain Puddles along Vice Coast avenues (single shared material + geometry!)
    this.puddleMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      roughness: 0.04,
      metalness: 0.55,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const puddleGeo = new THREE.CircleGeometry(1, 14);
    const puddleSpots: Array<[number, number, number]> = [
      [76, 12, 3.6], [76, -8, 2.9], [76, 36, 3.4], [76, 62, 2.8], [76, -34, 3.1],
      [16, 16, 4.0], [16, -24, 3.0], [16, 52, 3.2], [16, -90, 3.5], [16, -180, 3.4],
      [-44, 16, 3.4], [-44, 58, 2.9], [-44, -30, 3.1], [-104, 16, 3.2], [-104, 72, 2.8],
      [44, 16, 3.2], [64, 16, 2.6], [-18, 16, 3.3], [-74, 16, 3.0], [-140, 16, 3.1],
    ];
    for (const [px, pz, rad] of puddleSpots) {
      const mesh = new THREE.Mesh(puddleGeo, this.puddleMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.scale.set(rad, rad, 1);
      mesh.position.set(px, CITY_ELEV + 0.046, pz);
      mesh.visible = false;
      this.homeCityGroup.add(mesh);
      this.puddlePool.push({ mesh });
    }

    // Zebra Crosswalks!
    this.staticCityGroup.add(buildCrosswalkGroup(this.world.crosswalks, CITY_ELEV));
    // Street Props: Benches & Red Fire Hydrants!
    this.staticCityGroup.add(buildStreetHydrantsAndBenches(this.world.roads, CITY_ELEV));

    // Highway Exit Gantries leading out of Vice Coast toward Graz (North) and Grado (West)
    this.staticCityGroup.add(
      buildAutobahnGantry({
        x: 16,
        y: surfaceHeightAt(16, -316),
        z: -316,
        yaw: 0,
        title: 'GRAZ · ALPINE AUTOBAHN',
        subtitle: 'NORTHBOUND EXPRESS · NO LIMIT',
        isAutobahn: true,
      }),
    );
    this.staticCityGroup.add(
      buildAutobahnGantry({
        x: -315,
        y: surfaceHeightAt(-315, 16),
        z: 16,
        yaw: Math.PI / 2,
        title: 'GRADO ITALY · SKI PEAK',
        subtitle: 'WEST MOUNTAIN HIGHWAY',
        isAutobahn: true,
      }),
    );

    // Coastal Promenade Sidewalk (split cleanly North & South of the Vice River mouth)
    const walkMat = new THREE.MeshStandardMaterial({ map: this.textures.sidewalkMap, roughness: 0.96, metalness: 0.0 });
    for (const [lenZ, centerZ] of [
      [372, -94],
      [154, 199],
    ] as const) {
      const walkGeo = new THREE.PlaneGeometry(8.5, lenZ, 4, 24);
      walkGeo.rotateX(-Math.PI / 2);
      const prom = new THREE.Mesh(walkGeo, walkMat);
      prom.position.set(86.5, CITY_ELEV + 0.045, centerZ);
      prom.receiveShadow = true;
      this.staticCityGroup.add(prom);
    }

    const woodMat = new THREE.MeshStandardMaterial({ map: this.textures.woodMap, roughness: 0.85 });
    const pilingMat = new THREE.MeshStandardMaterial({ color: '#422c1b', roughness: 0.92 });
    for (const pier of this.world.piers) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(pier.length, 0.35, pier.width), woodMat);
      deck.position.set(pier.x, pier.y, pier.z);
      deck.receiveShadow = true;
      this.staticCityGroup.add(deck);

      for (let px = -pier.length * 0.45; px <= pier.length * 0.45; px += 12) {
        for (const pz of [-pier.width * 0.42, pier.width * 0.42]) {
          const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 8.2, 8), pilingMat);
          piling.position.set(pier.x + px, pier.y - 3.9, pier.z + pz);
          this.staticCityGroup.add(piling);
        }
      }
    }
  }

  private buildCityObjects(): void {
    for (const b of this.world.buildings) {
      const rig = buildEnterableBuildingGroup(b, this.textures);
      rig.group.userData.noBatch = true;
      this.homeCityGroup.add(rig.group);
      this.buildingRigs.set(b.id, rig);
    }

    this.staticCityGroup.add(buildRiverBridgesAndBanks(this.world.bridges));
    for (const f of this.world.fountains) {
      this.staticCityGroup.add(buildFountainGroup(f));
    }
    for (const lot of this.world.houses) {
      this.staticCityGroup.add(buildHouseGroup(lot, this.textures, this.nightWindowMat, this.neonAccentMat));
    }
    for (const tree of this.world.trees) {
      this.staticCityGroup.add(buildTreeGroup(tree));
    }
    for (const lamp of this.world.lamps) {
      this.staticCityGroup.add(buildStreetLampGroup(lamp, this.brightBulbMat, this.dimBulbMat));
    }
    for (const sig of this.world.signals) {
      const rig = buildTrafficSignalGroup(sig, surfaceHeightAt(sig.x, sig.z));
      this.homeCityGroup.add(rig.group);
      this.signalRigs.push(rig);
    }

    // Mount Leonida Ski Mountain Cable Gondola + Full Ski Resort Village & Slalom Run
    const gon = this.world.gondola;
    this.gondolaRig = buildGondolaSystem(gon, groundHeightAt);
    this.homeCityGroup.add(this.gondolaRig.group);
    const skiExtras = buildSkiResortDetails(gon, groundHeightAt);
    this.staticCityGroup.add(skiExtras.group);
    batchStaticGroup(this.staticCityGroup, 180);
    this.skiJumpRamps = skiExtras.jumpRamps;
    this.gondolaStations = [
      {
        id: 'st-gondola-base',
        kind: 'gondola_board',
        label: 'Press [E] or [F] to Enter Gondola Cabin (UP)',
        x: gon.baseX + 3.2,
        y: gon.baseY + 2.0,
        z: gon.baseZ,
        buildingId: 'gondola-base',
        cooldownSec: 0,
      },
      {
        id: 'st-ski-rack-base',
        kind: 'ski_rack',
        label: 'Press [E] / [K] to Put On / Remove Alpine Skis',
        x: gon.baseX + 12.2,
        y: gon.baseY,
        z: gon.baseZ + 3.8,
        buildingId: 'gondola-base',
        cooldownSec: 0,
      },
      {
        id: 'st-gondola-summit',
        kind: 'gondola_board',
        label: 'Press [E] or [F] to Enter Gondola Cabin (DOWN)',
        x: gon.summitX + 3.2,
        y: gon.summitY + 2.0,
        z: gon.summitZ,
        buildingId: 'gondola-summit',
        cooldownSec: 0,
      },
      {
        id: 'st-ski-rack-summit',
        kind: 'ski_rack',
        label: 'Press [E] / [K] to Equip Skis & Carve Down!',
        x: gon.summitX + 12.2,
        y: gon.summitY,
        z: gon.summitZ + 3.8,
        buildingId: 'gondola-summit',
        cooldownSec: 0,
      },
    ];

    for (const v of this.world.vehicles) {
      this.spawnActiveVehicle({
        id: v.id,
        kind: v.kind,
        x: v.x,
        y: v.y,
        z: v.z,
        yaw: v.yaw,
        bodyColor: v.bodyColor,
        isTraffic: v.isTraffic,
        isPursuit: false,
        laneAxis: v.laneAxis,
        laneDir: v.laneDir,
        routeKind: v.routeKind,
        trafficSlotNorm: v.trafficSlotNorm,
      });
    }

    for (const p of this.world.pedestrians) {
      const rig = buildHumanGroup({
        role: p.role,
        gangCrew: p.gangCrew,
        shirtColor: p.shirtColor,
        pantsColor: p.pantsColor,
        skinTone: p.skinTone,
        hairColor: p.hairColor,
        hasHat: p.hasHat,
        faceStyle: p.faceStyle,
        facialHair: p.facialHair,
        shirtPattern: p.shirtPattern,
        hairStyle: p.hairStyle,
        eyeColor: p.eyeColor,
      });
      rig.group.position.set(p.x, p.y, p.z);
      rig.group.rotation.y = p.yaw;
      this.scene.add(rig.group);
      this.pedestrians.push({
        id: p.id,
        role: p.role,
        gangCrew: p.gangCrew,
        rig,
        x: p.x,
        y: p.y,
        z: p.z,
        vx: 0,
        vz: 0,
        yaw: p.yaw,
        speed: p.speed,
        walkPhase: Math.random() * Math.PI * 2,
        originX: p.x,
        originZ: p.z,
        patrolAxis: p.patrolAxis,
        hp: p.role === 'swat' ? 120 : p.role === 'gang' ? 80 : 60,
        knockdownTimer: 0,
        staggerTimer: 0,
        hostile: false,
        fireCooldown: 1.4,
        droppedLoot: false,
        voicePitch: p.voicePitch ?? 1.0,
        voiceRate: p.voiceRate ?? 1.02,
        voiceCooldown: 0,
      });
    }

    for (const pr of this.world.props) {
      const mesh = buildPhysicsPropGroup(pr);
      this.scene.add(mesh);
      this.props.push({
        id: pr.id,
        kind: pr.kind,
        mesh,
        x: pr.x,
        y: pr.y,
        z: pr.z,
        vx: 0,
        vz: 0,
        radius: pr.radius,
        mass: pr.mass,
        spin: 0,
      });
    }
  }

  private isWaterVessel(kind: VehicleKind): kind is 'boat' | 'yacht' | 'venetian_gondola' {
    return kind === 'boat' || kind === 'yacht' || kind === 'venetian_gondola';
  }

  private isHelicopter(kind: VehicleKind): kind is 'helicopter' {
    return kind === 'helicopter';
  }

  private speakNpcVoiceline(
    speaker: string,
    text: string,
    opts?: { pitch?: number; rate?: number; priority?: 'low' | 'normal' | 'high' },
  ): void {
    this.npcSubtitle = { speaker, text };
    this.npcSubtitleTimer = 3.5;
    this.audio.speak(text, opts);
  }

  private spawnActiveVehicle(opts: {
    id: string;
    kind: VehicleKind;
    x: number;
    y: number;
    z: number;
    yaw: number;
    bodyColor: string;
    isTraffic: boolean;
    isPursuit: boolean;
    laneAxis?: 'x' | 'z';
    laneDir?: 1 | -1;
    routeKind?: 'loop' | 'lkw_highway';
    trafficSlotNorm?: number;
    chunkKey?: string;
    canalBounds?: { axis: 'x' | 'z'; center: number; minAlong: number; maxAlong: number };
  }): ActiveVehicle {
    const rig = buildVehicleGroup(opts.kind, opts.bodyColor);
    rig.group.position.set(opts.x, opts.y, opts.z);
    rig.group.rotation.y = opts.yaw;
    this.scene.add(rig.group);
    const veh: ActiveVehicle = {
      id: opts.id,
      kind: opts.kind,
      bodyColor: opts.bodyColor,
      rig,
      x: opts.x,
      y: opts.y,
      z: opts.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: opts.yaw,
      speed: 0,
      pitchTilt: 0,
      rollTilt: 0,
      radius:
        opts.kind === 'yacht'
          ? 3.1
          : opts.kind === 'helicopter'
            ? 2.8
            : opts.kind === 'truck'
              ? 2.6
              : opts.kind === 'swat'
                ? 2.3
                : opts.kind === 'boat'
                  ? 2.2
                  : opts.kind === 'venetian_gondola'
                    ? 1.75
                    : 2.0,
      mass:
        opts.kind === 'yacht'
          ? 6400
          : opts.kind === 'truck'
            ? 4800
            : opts.kind === 'swat'
              ? 3800
              : opts.kind === 'helicopter'
                ? 2600
                : opts.kind === 'suv'
                  ? 2200
                  : opts.kind === 'venetian_gondola'
                    ? 650
                    : opts.kind === 'formula'
                      ? 860
                      : opts.kind === 'racecar'
                        ? 1280
                        : 1450,
      hp:
        opts.kind === 'swat'
          ? 260
          : opts.kind === 'helicopter'
            ? 280
            : opts.kind === 'truck'
              ? 240
              : opts.kind === 'yacht'
                ? 280
                : opts.kind === 'venetian_gondola'
                  ? 130
                  : 150,
      exploded: false,
      isTraffic: opts.isTraffic,
      isPursuit: opts.isPursuit,
      laneAxis: opts.laneAxis,
      laneDir: opts.laneDir,
      routeKind: opts.routeKind,
      trafficSlotNorm: opts.trafficSlotNorm,
      trafficHidden: false,
      deliveryPause: 0,
      crashCooldown: 0,
      chunkKey: opts.chunkKey,
      canalBounds: opts.canalBounds,
    };
    this.vehicles.push(veh);
    return veh;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.mouseHeld = false;
    this.draggingMouse = false;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.mouseHeld = false;
      this.draggingMouse = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      if (e.code === 'Escape' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      return;
    }
    this.keys.add(e.code);
    if (e.code === 'Tab') {
      e.preventDefault();
      if (this.gameState === 'playing') {
        if (this.weaponWheelOpen) {
          this.weaponWheelOpen = false;
          this.emitHud();
        }
        this.audio.playClick();
        this.onTogglePhone();
      }
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.weaponWheelOpen) {
        this.weaponWheelOpen = false;
        this.emitHud();
        return;
      }
      if (this.gameState === 'playing' || this.gameState === 'paused') {
        this.onTogglePause();
      }
      return;
    }
    if (this.gameState !== 'playing') return;

    if (e.code === 'KeyF') {
      this.toggleVehicleBoarding();
    } else if (e.code === 'KeyE') {
      const station = this.findNearestStation();
      if (station) this.interactWithStation(station);
    } else if (e.code === 'KeyK') {
      this.toggleSkis();
    } else if (e.code === 'KeyG') {
      this.toggleWeaponWheel();
    } else if (e.code === 'KeyV') {
      this.fireActiveWeapon();
    } else if (e.code === 'KeyH' && this.activeVehicle) {
      this.audio.playHorn();
    } else if (e.code === 'KeyR') {
      const order: RadioStation[] = ['synthwave', 'coastal', 'scanner', 'off'];
      const next = order[(order.indexOf(this.radioStation) + 1) % order.length];
      this.setRadioStation(next);
    } else if (e.code === 'Digit1') this.selectWeapon('unarmed');
    else if (e.code === 'Digit2') this.selectWeapon('knife');
    else if (e.code === 'Digit3') this.selectWeapon('pistol');
    else if (e.code === 'Digit4') this.selectWeapon('smg');
    else if (e.code === 'Digit5') this.selectWeapon('shotgun');
    else if (e.code === 'Digit6') this.selectWeapon('rifle');
    else if (e.code === 'Digit7') this.selectWeapon('rpg');
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.audio.init();
    if (this.gameState !== 'playing') return;
    if (e.button === 0) {
      // Left click fires weapon immediately (or punches unarmed) & also enables drag orbit if moved!
      this.mouseHeld = true;
      this.draggingMouse = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      if (!this.weaponWheelOpen) {
        this.fireActiveWeapon();
      }
    } else if (e.button === 2) {
      this.draggingMouse = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.draggingMouse || this.gameState !== 'playing') return;
    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.camYaw -= dx * 0.0055;
    this.camPitch = Math.max(-0.15, Math.min(0.85, this.camPitch + dy * 0.0045));
  };

  private onMouseUp = (): void => {
    this.mouseHeld = false;
    this.draggingMouse = false;
  };

  private onWheel = (e: WheelEvent): void => {
    this.camDist = Math.max(4.5, Math.min(18, this.camDist + e.deltaY * 0.006));
  };

  private handleResize(): void {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    const rawDpr = window.devicePixelRatio || 1;
    const cap = this.isSoftwareGl ? 1.0 : this.quality === 'ultra4k' ? 1.75 : this.quality === 'high' ? 1.15 : 1.0;
    this.renderer.setPixelRatio(Math.min(rawDpr, cap));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) this.composer.setSize(w, h);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) this.afterDraw(() => this.tick());
    else this.rafId = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.004, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;
    this.elapsed += dt;

    if (this.gameState === 'title') {
      this.updateTitleFlyover(dt);
    } else if (this.gameState === 'playing') {
      this.updateSimulation(dt);
    }

    this.oceanMat.uniforms.uTime.value = this.elapsed;
    this.skyMat.uniforms.uTime.value = this.elapsed;
    this.syncAtmosphere(dt);
    this.updateTrafficSignalsVisuals();
    this.updateClouds(dt);
    this.updateBoatWakes(dt);
    this.updateSprinklers(dt);
    this.updateRainAndLightning(dt);
    this.updateTracers(dt);
    this.updateRocketsAndExplosions(dt);

    if (this.useComposer && this.composer) {
      try {
        this.composer.render();
      } catch {
        this.useComposer = false;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudAccum += dt;
    if (this.hudAccum >= 0.125) {
      this.hudAccum = 0;
      this.emitHud();
    }

    this.scheduleNextTick();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.timerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) this.timerId = window.setTimeout(poll, 5);
      else {
        if (sync) gl.deleteSync(sync);
        this.timerId = window.setTimeout(cb, 80);
      }
    };
    this.timerId = window.setTimeout(poll, 5);
  }

  private updateTitleFlyover(dt: number): void {
    const angle = this.elapsed * 0.14;
    const cx = 104 + Math.cos(angle) * 28;
    const cz = 18 + Math.sin(angle) * 44;
    this.camera.position.set(cx, 15.5, cz);
    this.camera.lookAt(58, 5.2, 8);
    this.gondolaLoopPhase = (this.gondolaLoopPhase + dt * 0.032) % 1;
    this.gondolaRig.updateLoop(this.gondolaLoopPhase);
    this.updateTrafficAndBoats(dt);
  }

  private buildActiveCollisionWorld() {
    if (this.loadedTownChunks.size === 0 && this.homeCityMounted) {
      return this.world;
    }
    const extraBuildings = [];
    const extraHouses = [];
    const extraTrees = [];
    const extraFountains = [];
    const extraBridges = [];
    const extraCanals: CanalSpec[] = [];
    for (const chunk of this.loadedTownChunks.values()) {
      extraBuildings.push(...chunk.spec.buildings);
      extraHouses.push(...chunk.spec.houses);
      extraTrees.push(...chunk.spec.trees);
      if (chunk.spec.fountains) extraFountains.push(...chunk.spec.fountains);
      if (chunk.spec.canal) {
        extraCanals.push(chunk.spec.canal);
        extraBridges.push(...chunk.spec.canal.bridges);
      }
    }
    return {
      halfSize: this.world.halfSize,
      buildings: this.homeCityMounted ? [...this.world.buildings, ...extraBuildings] : extraBuildings,
      houses: this.homeCityMounted ? [...this.world.houses, ...extraHouses] : extraHouses,
      trees: this.homeCityMounted ? [...this.world.trees, ...extraTrees] : extraTrees,
      piers: this.homeCityMounted ? this.world.piers : [],
      fountains: this.homeCityMounted ? [...this.world.fountains, ...extraFountains] : extraFountains,
      bridges: this.homeCityMounted ? [...this.world.bridges, ...extraBridges] : extraBridges,
      canals: extraCanals,
    };
  }

  private getActiveCollisionWorld() {
    if (this.persistentColWorld && !this.colWorldDirty) {
      return this.persistentColWorld;
    }
    this.colWorldDirty = false;
    this.persistentColWorld = this.buildActiveCollisionWorld();
    return this.persistentColWorld;
  }

  private updateStreamingTowns(dt: number): void {
    this.streamCheckAccum += dt;
    if (this.streamCheckAccum < 0.25) return;
    this.streamCheckAccum = 0;

    const px = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const pz = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
    const vis = computeStreamingVisibility(px, pz);

    // Auto-unload / re-mount Vice Coast when leaving > 860m away so FPS stays high!
    if (vis.showHomeCity && !this.homeCityMounted) {
      this.scene.add(this.homeCityGroup);
      this.homeCityMounted = true;
      this.colWorldDirty = true;
      this.setBanner('Welcome Back to Vice Coast!');
      this.audio.speak('Welcome back to Vice Coast', { priority: 'normal' });
    } else if (!vis.showHomeCity && this.homeCityMounted) {
      this.scene.remove(this.homeCityGroup);
      this.homeCityMounted = false;
      this.colWorldDirty = true;
    }

    const wantedKeys = new Set(vis.activeChunks.map((c) => c.chunkKey));

    // Auto-delete towns left behind while saving exact robbed station states!
    for (const [key, entry] of this.loadedTownChunks.entries()) {
      if (!wantedKeys.has(key)) {
        const robbedStations: Record<string, number> = {};
        for (const b of entry.spec.buildings) {
          for (const st of b.stations) {
            const cd = this.stationCooldowns.get(st.id) ?? 0;
            if (cd > 0) robbedStations[st.id] = cd;
          }
        }
        const prevSaved = this.townSavedStates.get(key);
        this.townSavedStates.set(key, {
          robbedStations,
          visitedCount: (prevSaved?.visitedCount ?? 0) + 1,
        });

        this.scene.remove(entry.group);
        entry.group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry && !mesh.geometry.userData?.shared) mesh.geometry.dispose();
          if (mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (!m.userData?.shared) m.dispose();
            }
          }
        });
        for (let vi = this.vehicles.length - 1; vi >= 0; vi--) {
          const v = this.vehicles[vi];
          if (v.chunkKey === key && v !== this.activeVehicle) {
            this.scene.remove(v.rig.group);
            this.vehicles.splice(vi, 1);
          }
        }
        this.loadedTownChunks.delete(key);
        this.seenWelcomeKeys.delete(key);
        this.colWorldDirty = true;
      }
    }

    // Stream in approaching towns along endless Autobahn / Outer Country roads
    for (const ac of vis.activeChunks) {
      if (this.loadedTownChunks.has(ac.chunkKey)) continue;
      const spec = generateTownChunk(ac.corridor, ac.index);
      const group = new THREE.Group();
      const roadMats: THREE.MeshStandardMaterial[] = [];
      const chunkBuildings = new Map<string, BuildingRig>();

      // Height-conforming ground pad extending beyond main terrain plane without burying canals/rivers
      const padW = ac.corridor === 'north' ? 460 : STREAM_STEP_METERS + 120;
      const padD = ac.corridor === 'north' ? STREAM_STEP_METERS + 120 : 460;
      const padCx = ac.corridor === 'north' ? spec.centerX : spec.centerX + 260;
      const padCz = ac.corridor === 'north' ? spec.centerZ + 260 : spec.centerZ;
      const padGeo = new THREE.PlaneGeometry(padW, padD, 72, 44);
      padGeo.rotateX(-Math.PI / 2);
      const padPos = padGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < padPos.count; i++) {
        const wx = padCx + padPos.getX(i);
        const wz = padCz + padPos.getZ(i);
        padPos.setY(i, groundHeightAt(wx, wz) - 0.16);
      }
      padGeo.computeVertexNormals();
      const padMesh = new THREE.Mesh(
        padGeo,
        new THREE.MeshStandardMaterial({
          color: this.snowLevel > 0.3 ? '#d8e6f2' : '#2f5e2c',
          roughness: 0.95,
        }),
      );
      padMesh.position.set(padCx, 0, padCz);
      padMesh.receiveShadow = true;
      group.add(padMesh);

      for (const r of spec.roads) {
        const dx = r.x1 - r.x0;
        const dz = r.z1 - r.z0;
        const len = Math.hypot(dx, dz) + r.width;
        const cx = (r.x0 + r.x1) * 0.5;
        const cz = (r.z0 + r.z1) * 0.5;
        const roadMap = this.textures.asphaltMap.clone();
        roadMap.repeat.set(1, Math.max(1, Math.round(len / 24)));
        roadMap.needsUpdate = true;

        const rMat = new THREE.MeshStandardMaterial({
          map: roadMap,
          roughnessMap: this.textures.asphaltRoughness,
          roughness: 0.94 - this.roadWetness * 0.72,
          metalness: 0.02 + this.roadWetness * 0.25,
        });
        const segCount = spec.canal ? 36 : 12;
        const roadGeo = new THREE.PlaneGeometry(r.width, len, 2, segCount);
        roadGeo.rotateX(-Math.PI / 2);
        if (Math.abs(dx) > Math.abs(dz)) roadGeo.rotateY(Math.PI / 2);
        if (spec.canal) {
          const rPos = roadGeo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < rPos.count; i++) {
            const wx = cx + rPos.getX(i);
            const wz = cz + rPos.getZ(i);
            rPos.setY(i, surfaceHeightAt(wx, wz, spec.canal.bridges) + 0.032);
          }
          roadGeo.computeVertexNormals();
        }
        const roadMesh = new THREE.Mesh(roadGeo, rMat);
        roadMesh.position.set(cx, spec.canal ? 0 : CITY_ELEV + 0.028, cz);
        roadMesh.receiveShadow = true;
        group.add(roadMesh);
        roadMats.push(rMat);
      }

      if (spec.roadMode === 'autobahn' && spec.roads[0]) {
        group.add(buildHighwayGuardrails(spec.roads[0], groundHeightAt));
      }
      if (spec.roads[0]) {
        const mr = spec.roads[0];
        group.add(
          buildAutobahnGantry({
            x: (mr.x0 + mr.x1) * 0.5,
            y: CITY_ELEV,
            z: (mr.z0 + mr.z1) * 0.5,
            yaw: spec.corridor === 'north' ? 0 : Math.PI / 2,
            title: spec.roadMode === 'autobahn' ? `AUTOBAHN · ${spec.townName.toUpperCase()}` : `COUNTRY ROAD · ${spec.townName.toUpperCase()}`,
            subtitle: spec.roadMode === 'autobahn' ? '3-LANE EXPRESSWAY' : 'SCENIC PINE CORRIDOR',
            isAutobahn: spec.roadMode === 'autobahn',
          }),
        );
      }

      group.add(buildWelcomeSignArch(spec.welcomeSign));
      group.add(buildCrosswalkGroup(spec.crosswalks, CITY_ELEV));

      if (spec.canal) {
        group.add(buildTownCanalGroup(spec.canal, this.textures));
      }
      for (const f of spec.fountains ?? []) {
        group.add(buildFountainGroup(f));
      }

      for (const b of spec.buildings) {
        const rig = buildEnterableBuildingGroup(b, this.textures);
        rig.group.userData.noBatch = true;
        group.add(rig.group);
        chunkBuildings.set(b.id, rig);
      }
      const chunkStatic = new THREE.Group();
      for (const lot of spec.houses) {
        chunkStatic.add(buildHouseGroup(lot, this.textures, this.nightWindowMat, this.neonAccentMat));
      }
      for (const tree of spec.trees) {
        chunkStatic.add(buildTreeGroup(tree));
      }
      for (const lamp of spec.lamps) {
        chunkStatic.add(buildStreetLampGroup(lamp, this.brightBulbMat, this.dimBulbMat));
      }
      batchStaticGroup(chunkStatic, 180);
      group.add(chunkStatic);
      for (const g of spec.gondolas ?? []) {
        if (!this.vehicles.some((ev) => ev.id === g.id)) {
          const cBounds = spec.canal
            ? spec.canal.axis === 'x'
              ? { axis: 'x' as const, center: spec.canal.z0, minAlong: spec.canal.x0, maxAlong: spec.canal.x1 }
              : { axis: 'z' as const, center: spec.canal.x0, minAlong: spec.canal.z0, maxAlong: spec.canal.z1 }
            : undefined;
          this.spawnActiveVehicle({
            id: g.id,
            kind: g.kind,
            x: g.x,
            y: g.y,
            z: g.z,
            yaw: g.yaw,
            bodyColor: g.bodyColor,
            isTraffic: g.isTraffic,
            isPursuit: false,
            laneAxis: g.laneAxis,
            laneDir: g.laneDir,
            chunkKey: ac.chunkKey,
            canalBounds: cBounds,
          });
        }
      }

      const saved = this.townSavedStates.get(spec.chunkKey);
      if (saved) {
        for (const [stId, cd] of Object.entries(saved.robbedStations)) {
          this.stationCooldowns.set(stId, cd);
        }
      }

      batchStaticGroup(group, 180);
      this.scene.add(group);
      this.loadedTownChunks.set(ac.chunkKey, { spec, group, roadMats, buildingRigs: chunkBuildings });
      this.colWorldDirty = true;
    }

    // Track current town & trigger Welcome Sign Banner + Voice-Over when entering a streamed town!
    let matchedTown = 'Vice Coast';
    for (const { spec } of this.loadedTownChunks.values()) {
      const distSign = Math.hypot(px - spec.welcomeSign.x, pz - spec.welcomeSign.z);
      const distCenter = Math.hypot(px - spec.centerX, pz - spec.centerZ);
      if (distCenter < 155 || distSign < 65) {
        matchedTown = spec.townName;
        if (!this.seenWelcomeKeys.has(spec.chunkKey)) {
          this.seenWelcomeKeys.add(spec.chunkKey);
          this.welcomeSignBanner = { title: spec.welcomeSign.title, subtitle: spec.welcomeSign.subtitle };
          this.welcomeBannerTimer = 4.8;
          this.audio.speak(`${spec.welcomeSign.title}`, { priority: 'high' });
        }
      }
    }
    this.currentTownName = matchedTown;
  }

  private updateSimulation(dt: number): void {
    this.hour = (this.hour + (dt * this.timeScale) / 60) % 24;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.statusBanner = null;
    }
    if (this.npcSubtitleTimer > 0) {
      this.npcSubtitleTimer -= dt;
      if (this.npcSubtitleTimer <= 0) this.npcSubtitle = null;
    }
    if (this.ambientVoiceCooldown > 0) this.ambientVoiceCooldown -= dt;
    if (this.pursuitVoiceCooldown > 0) this.pursuitVoiceCooldown -= dt;
    if (this.welcomeBannerTimer > 0) {
      this.welcomeBannerTimer -= dt;
      if (this.welcomeBannerTimer <= 0) this.welcomeSignBanner = null;
    }
    if (this.missionPassedTimer > 0) {
      this.missionPassedTimer -= dt;
      if (this.missionPassedTimer <= 0) this.missionPassedInfo = null;
    }
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.4);

    // Building clerk greetings when walking inside a shop or bank (including streamed towns!)
    const pxNow = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const pzNow = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
    const allGreetBuildings = [...this.world.buildings];
    for (const chunk of this.loadedTownChunks.values()) {
      allGreetBuildings.push(...chunk.spec.buildings);
    }
    const insideNow = allGreetBuildings.find(
      (b) => Math.abs(pxNow - b.x) < b.width * 0.45 && Math.abs(pzNow - b.z) < b.depth * 0.45,
    );
    const nextBldgId = insideNow?.id ?? null;
    if (nextBldgId && nextBldgId !== this.lastInsideBuildingId) {
      const greeting =
        insideNow!.kind === 'gunshop'
          ? ['Gunsmith', 'Welcome to Ammu-Coast! Lock and load.', 0.88]
          : insideNow!.kind === 'market'
            ? ['Grocer', 'Fresh Vice Coast fruit just arrived!', 1.12]
            : insideNow!.kind === 'punsch_shop'
              ? ['Alpine Host', 'Hot Alpine Punsch ready right at the bar!', 1.06]
              : ['Bank Teller', 'Welcome to Leonida Bank. Keep hands visible.', 0.96];
      this.speakNpcVoiceline(String(greeting[0]), String(greeting[1]), {
        pitch: Number(greeting[2]),
        rate: 1.02,
        priority: 'normal',
      });
    }
    this.lastInsideBuildingId = nextBldgId;

    // Dynamic Weather Progression (Clear -> Rain -> Snow -> Clear)
    if (this.weatherAuto) {
      this.weatherAutoTimer -= dt;
      if (this.weatherAutoTimer <= 0) {
        this.weatherAutoTimer = 38;
        const cycle: WeatherMode[] = ['clear', 'rain', 'snow', 'clear'];
        const next = cycle[(cycle.indexOf(this.weather) + 1) % cycle.length];
        this.weather = next;
        const label = next === 'clear' ? 'Clear Normal' : next === 'rain' ? 'Rainstorm' : 'Snowfall';
        this.setBanner(`Weather shifted to ${label}`);
        this.audio.speak(`Weather shifted to ${label}`, { priority: 'normal' });
      }
    }

    // Hold-to-fire automatic SMG / Rifle support
    if ((this.mouseHeld || this.keys.has('KeyV')) && !this.weaponWheelOpen && (this.activeWeapon === 'smg' || this.activeWeapon === 'rifle')) {
      this.fireActiveWeapon();
    }

    for (const [k, cd] of this.stationCooldowns.entries()) {
      if (cd > 0) this.stationCooldowns.set(k, Math.max(0, cd - dt));
    }

    if (this.keys.has('KeyQ')) this.camYaw += dt * 1.9;
    const inHeli = this.activeVehicle?.kind === 'helicopter';
    if ((!inHeli && this.keys.has('KeyC')) || (!this.findNearestStation() && this.keys.has('KeyE'))) {
      this.camYaw -= dt * 1.9;
    }

    const fwdInput =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const sideInput =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    // Continuously circulate all 4 panoramic Gondola cabins between Alpine Base & Ski Summit!
    this.gondolaLoopPhase = (this.gondolaLoopPhase + dt * 0.032) % 1;
    this.gondolaRig.updateLoop(this.gondolaLoopPhase);

    if (this.ridingGondola && this.riddenCabinIndex !== null) {
      const gon = this.world.gondola;
      const basePt = { x: gon.baseX, y: gon.baseY, z: gon.baseZ };
      const summitPt = { x: gon.summitX, y: gon.summitY, z: gon.summitZ };
      const pose = computeGondolaPose({
        loopPhase: this.gondolaLoopPhase,
        cabinIndex: this.riddenCabinIndex,
        totalCabins: this.gondolaRig.cabins.length,
        base: basePt,
        summit: summitPt,
        liftHeight: gon.cableLiftHeight,
      });

      const arrivedTarget =
        (this.gondolaRideTarget === 'summit' && pose.t >= 0.965) ||
        (this.gondolaRideTarget === 'base' && pose.t <= 0.035);

      if (arrivedTarget) {
        this.exitGondola(this.gondolaRideTarget);
      } else {
        this.playerX = pose.x;
        this.playerY = pose.y - 3.62;
        this.playerZ = pose.z;
        this.playerYaw = pose.yaw;
        this.playerRig.group.visible = true;
        this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
        this.playerRig.group.rotation.set(0, this.playerYaw, 0);
        this.playerRig.bodyPivot.rotation.set(0, 0, 0);
        this.playerRig.leftLeg.rotation.x = -1.1;
        this.playerRig.rightLeg.rotation.x = -1.1;
        this.playerRig.leftArm.rotation.x = -0.35;
        this.playerRig.rightArm.rotation.x = -0.35;
      }
    }

    this.updateStreamingTowns(dt);
    this.updateRemotePlayers(dt);
    this.syncLocalMultiplayerState(dt);
    this.cachedColWorld = this.getActiveCollisionWorld();
    if (this.activeVehicle) {
      this.updateDrivenVehicle(dt, fwdInput, sideInput, boost);
    } else if (!this.ridingGondola) {
      this.updateOnFootPlayer(dt, fwdInput, sideInput, boost);
    }

    this.updateTrafficAndBoats(dt);
    this.updatePhysicsCollisions(dt);
    this.updatePedestrians(dt);
    this.updatePickups();
    this.updateWantedResponse(dt);
    this.updateSeekChase(dt);
    this.updateCameraFollow();

    const bankRig = this.buildingRigs.get('bldg-bank');
    if (bankRig?.vaultDoor) {
      const targetRot = this.bankVaultOpen ? -1.65 : 0;
      bankRig.vaultDoor.rotation.y += (targetRot - bankRig.vaultDoor.rotation.y) * Math.min(1, dt * 4);
    }
    if (bankRig?.alarmMat) {
      bankRig.alarmMat.emissiveIntensity = this.seekChaseActive
        ? 1.45 + Math.sin(this.elapsed * 20) * 1.25
        : 0.35;
    }

    const distOcean = Math.max(0, 136 - (this.activeVehicle ? this.activeVehicle.x : this.playerX));
    const speedMph = this.activeVehicle ? Math.abs(this.activeVehicle.speed) * 2.237 : 0;
    this.audio.update(dt, Boolean(this.activeVehicle), speedMph, this.weather, distOcean);
  }

  private updateOnFootPlayer(dt: number, fwd: number, side: number, sprint: boolean): void {
    const colWorld = this.getActiveCollisionWorld();
    const onPier = this.homeCityMounted && this.world.piers.some(
      (p) => Math.abs(this.playerX - p.x) < p.length * 0.5 && Math.abs(this.playerZ - p.z) < p.width * 0.5,
    );
    const onBridge = getBridgeElevationAt(this.playerX, this.playerZ, colWorld.bridges) !== null;
    const terrainY =
      onPier
        ? 2.02
        : onBridge
          ? surfaceHeightAt(this.playerX, this.playerZ, colWorld.bridges)
          : groundHeightAt(this.playerX, this.playerZ);
    const waterY = waveHeightAt(this.playerX, this.playerZ, this.elapsed);
    const wasSwimming = this.isSwimming;
    this.isSwimming = !onPier && !onBridge && !this.wearingSkis && terrainY < SEA_LEVEL - 0.35 && this.playerY <= waterY + 0.35;

    if (this.isSwimming && !wasSwimming) {
      this.audio.playSplash();
      this.emitSplashRipple(this.playerX, this.playerZ);
    }

    // Downhill Carving Ski Mode when Skis are equipped!
    if (this.wearingSkis && !this.isSwimming) {
      const gx =
        (surfaceHeightAt(this.playerX + 1.0, this.playerZ, colWorld.bridges) -
          surfaceHeightAt(this.playerX - 1.0, this.playerZ, colWorld.bridges)) *
        0.5;
      const gz =
        (surfaceHeightAt(this.playerX, this.playerZ + 1.0, colWorld.bridges) -
          surfaceHeightAt(this.playerX, this.playerZ - 1.0, colWorld.bridges)) *
        0.5;
      const nextSki = stepSkiPhysics({
        vx: this.skiVx,
        vz: this.skiVz,
        yaw: this.playerYaw,
        slopeGradX: gx,
        slopeGradZ: gz,
        forwardInput: fwd + (sprint && fwd > 0 ? 0.6 : 0),
        steerInput: side,
        dt,
      });
      this.skiVx = nextSki.vx;
      this.skiVz = nextSki.vz;
      this.playerYaw = nextSki.yaw;
      const nx = this.playerX + nextSki.vx * dt;
      const nz = this.playerZ + nextSki.vz * dt;
      const resolved = resolveWorldCollision(nx, nz, 0.58, colWorld, false, false);
      this.playerX = resolved.x;
      this.playerZ = resolved.z;
      if (this.keys.has('Space') && this.onGround) {
        this.playerVy = 8.2;
        this.onGround = false;
      }
      if (this.onGround && nextSki.speed > 6.5) {
        for (const ramp of this.skiJumpRamps) {
          if (Math.hypot(this.playerX - ramp.x, this.playerZ - ramp.z) < 4.5) {
            this.playerVy = 11.8;
            this.onGround = false;
            this.setBanner('AIRBORNE SKI JUMP!');
            break;
          }
        }
      }
      const gon = this.world.gondola;
      const deckCheck = getGondolaStationFloorY(
        this.playerX,
        this.playerZ,
        { x: gon.baseX, y: gon.baseY, z: gon.baseZ },
        { x: gon.summitX, y: gon.summitY, z: gon.summitZ },
      );
      const floorY = onPier
        ? 2.02
        : deckCheck.onDeck
          ? deckCheck.floorY
          : surfaceHeightAt(this.playerX, this.playerZ, colWorld.bridges);
      const wasOnGround = this.onGround;
      this.playerVy -= 20 * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= floorY || (wasOnGround && !this.keys.has('Space') && this.playerVy <= 0 && this.playerY - floorY < 0.55)) {
        this.playerY = floorY;
        this.playerVy = 0;
        this.onGround = true;
      }
      this.skiCarveSfxAccum += dt;
      if (Math.abs(side) > 0.2 && nextSki.speed > 7 && this.skiCarveSfxAccum > 0.38) {
        this.skiCarveSfxAccum = 0;
        this.audio.playSkiCarve();
      }
      this.playerRig.group.visible = true;
      this.playerRig.group.position.set(this.playerX, this.playerY + 0.05, this.playerZ);
      this.playerRig.group.rotation.y = this.playerYaw;
      this.playerRig.bodyPivot.rotation.set(0.18, 0, -side * 0.24);
      this.playerRig.leftArm.rotation.x = -0.75;
      this.playerRig.rightArm.rotation.x = -0.75;
      this.playerRig.leftLeg.rotation.x = -0.15;
      this.playerRig.rightLeg.rotation.x = -0.15;
      return;
    }

    // Handle Jump-Out-Of-Moving-Car Tuck & Roll Bail Animation
    if (this.bailTimer > 0) {
      this.bailTimer -= dt;
      const nx = this.playerX + this.bailVx * dt;
      const nz = this.playerZ + this.bailVz * dt;
      const res = resolveWorldCollision(nx, nz, 0.52, colWorld, false, true);
      this.playerX = res.x;
      this.playerZ = res.z;
      this.bailVx *= Math.max(0, 1 - dt * 3.5);
      this.bailVz *= Math.max(0, 1 - dt * 3.5);
    } else if (this.staggerTimer > 0) {
      this.staggerTimer -= dt;
    }

    const moveLen = Math.hypot(fwd, side);
    const isMoving = moveLen > 0.05 && this.bailTimer <= 0;
    if (sprint && isMoving) this.stamina = Math.max(10, this.stamina - dt * 16);
    else this.stamina = Math.min(100, this.stamina + dt * 14);

    const speed = isMoving
      ? this.isSwimming
        ? sprint
          ? 6.5
          : 4.3
        : sprint && this.stamina > 12
          ? 12.2
          : 6.4
      : 0;

    if (isMoving) {
      const targetDir = Math.atan2(
        -Math.sin(this.camYaw) * fwd + Math.cos(this.camYaw) * side,
        -Math.cos(this.camYaw) * fwd - Math.sin(this.camYaw) * side,
      );
      this.playerYaw = targetDir;
      const nx = this.playerX + Math.sin(targetDir) * speed * dt;
      const nz = this.playerZ + Math.cos(targetDir) * speed * dt;
      const resolved = resolveWorldCollision(nx, nz, 0.52, colWorld, false, true);
      this.playerX = resolved.x;
      this.playerZ = resolved.z;
      this.playerWalkPhase += dt * (this.isSwimming ? 11 : sprint ? 12 : 8.5);

      if (this.isSwimming && Math.floor(this.playerWalkPhase) !== Math.floor(this.playerWalkPhase - dt * 11)) {
        this.emitSplashRipple(this.playerX, this.playerZ);
      }
    } else {
      this.playerWalkPhase += dt * (this.isSwimming ? 3.2 : 0);
      if (!this.isSwimming) this.playerWalkPhase = 0;
    }

    if (this.keys.has('Space') && this.onGround && !this.isSwimming) {
      this.playerVy = 7.4;
      this.onGround = false;
    }

    if (this.isSwimming) {
      // Float smoothly with physical waves!
      const targetSwimY = waveHeightAt(this.playerX, this.playerZ, this.elapsed) - 0.88;
      this.playerY += (targetSwimY - this.playerY) * Math.min(1, dt * 8);
      this.playerVy = 0;
      this.onGround = true;
    } else {
      const gon = this.world.gondola;
      const deckCheck = getGondolaStationFloorY(
        this.playerX,
        this.playerZ,
        { x: gon.baseX, y: gon.baseY, z: gon.baseZ },
        { x: gon.summitX, y: gon.summitY, z: gon.summitZ },
      );
      const floorY = onPier
        ? 2.02
        : deckCheck.onDeck
          ? deckCheck.floorY
          : surfaceHeightAt(this.playerX, this.playerZ, colWorld.bridges);
      const wasOnGround = this.onGround;
      this.playerVy -= 21 * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= floorY || (wasOnGround && !this.keys.has('Space') && this.playerVy <= 0 && this.playerY - floorY < 0.48)) {
        this.playerY = floorY;
        this.playerVy = 0;
        this.onGround = true;
      }
    }

    this.playerRig.group.visible = true;
    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.group.rotation.y = this.playerYaw;

    // Animated Body States: Bail Roll / Stumble / Freestyle Swimming / Melee / Walk
    if (this.bailTimer > 0) {
      this.playerRig.bodyPivot.rotation.set(this.bailTimer * 14, 0, this.bailTimer * 10);
      this.playerRig.leftArm.rotation.x = -1.2;
      this.playerRig.rightArm.rotation.x = -1.2;
      this.playerRig.leftLeg.rotation.x = 0.8;
      this.playerRig.rightLeg.rotation.x = 0.8;
    } else if (this.staggerTimer > 0) {
      this.playerRig.bodyPivot.rotation.set(-0.28, 0, Math.sin(this.staggerTimer * 24) * 0.22);
      this.playerRig.leftArm.rotation.x = -0.9;
      this.playerRig.rightArm.rotation.x = -0.9;
    } else if (this.isSwimming) {
      const pitch = isMoving ? 1.24 : 0.35;
      this.playerRig.bodyPivot.rotation.set(pitch, 0, Math.sin(this.playerWalkPhase) * 0.14);
      const stroke = Math.sin(this.playerWalkPhase);
      this.playerRig.leftArm.rotation.x = -Math.PI * 0.5 + stroke * 1.35;
      this.playerRig.rightArm.rotation.x = -Math.PI * 0.5 - stroke * 1.35;
      this.playerRig.leftLeg.rotation.x = stroke * 0.55;
      this.playerRig.rightLeg.rotation.x = -stroke * 0.55;
    } else {
      this.playerRig.bodyPivot.rotation.set(0, 0, 0);
      const swing = isMoving ? Math.sin(this.playerWalkPhase) * 0.62 : 0;
      this.playerRig.leftLeg.rotation.x = swing;
      this.playerRig.rightLeg.rotation.x = -swing;
      this.playerRig.leftArm.rotation.x = -swing * 0.75;

      if (this.meleeAnimTimer > 0) {
        this.meleeAnimTimer -= dt;
        this.playerRig.rightArm.rotation.x = -1.85 * Math.sin((this.meleeAnimTimer / 0.26) * Math.PI);
      } else if (this.activeWeapon === 'unarmed') {
        this.playerRig.rightArm.rotation.x = swing * 0.75;
      } else {
        this.playerRig.rightArm.rotation.x = -1.25;
      }
    }
  }

  private updateDrivenVehicle(dt: number, fwd: number, steer: number, boost: boolean): void {
    const v = this.activeVehicle!;
    const colWorld = this.getActiveCollisionWorld();

    if (this.isHelicopter(v.kind)) {
      const climbInput =
        (this.keys.has('Space') ? 1 : 0) -
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyC') || this.keys.has('ControlLeft')
          ? 1
          : 0);
      const floorY = Math.max(SEA_LEVEL + 0.15, surfaceHeightAt(v.x, v.z, colWorld.bridges));
      const maxAltitude = Math.max(floorY + 145, 200);

      const next = stepHelicopterPhysics(
        {
          x: v.x,
          y: v.y,
          z: v.z,
          vx: v.vx,
          vy: v.vy,
          vz: v.vz,
          yaw: v.yaw,
          pitchTilt: v.pitchTilt,
          rollTilt: v.rollTilt,
          forwardSpeed: v.speed,
        },
        dt,
        {
          throttle: fwd,
          steer,
          climbInput,
          floorY,
          maxAltitude,
          maxSpeed: 46,
        },
      );

      let finalX = next.x;
      let finalZ = next.z;
      if (next.y < floorY + 14) {
        const resolved = resolveWorldCollision(next.x, next.z, v.radius, colWorld, false, true);
        finalX = resolved.x;
        finalZ = resolved.z;
        if (resolved.hitStructure || resolved.hitTree) {
          v.vx = next.vx * 0.25;
          v.vz = next.vz * 0.25;
        } else {
          v.vx = next.vx;
          v.vz = next.vz;
        }
      } else {
        const resolvedBounds = resolveWorldCollision(next.x, next.z, v.radius, {
          halfSize: colWorld.halfSize,
          houses: [],
          buildings: [],
          trees: [],
          piers: colWorld.piers,
          bridges: colWorld.bridges,
        }, false, true);
        finalX = resolvedBounds.x;
        finalZ = resolvedBounds.z;
        v.vx = next.vx;
        v.vz = next.vz;
      }

      v.x = finalX;
      v.y = next.y;
      v.z = finalZ;
      v.vy = next.vy;
      v.yaw = next.yaw;
      v.pitchTilt = next.pitchTilt;
      v.rollTilt = next.rollTilt;
      v.speed = Math.hypot(v.vx, v.vz);

      v.rig.group.position.set(v.x, v.y, v.z);
      v.rig.group.rotation.set(0, v.yaw, 0);
      v.rig.chassisPivot.rotation.set(v.pitchTilt, 0, v.rollTilt);

      const isAirborne = v.y > floorY + 0.25 || climbInput > 0;
      const rotorRate = isAirborne || Math.abs(fwd) > 0.05 ? 24 : 11;
      if (v.rig.mainRotor) v.rig.mainRotor.rotation.y += dt * rotorRate;
      if (v.rig.tailRotor) v.rig.tailRotor.rotation.x += dt * (rotorRate * 1.25);

      this.playerX = v.x;
      this.playerY = v.y;
      this.playerZ = v.z;
      this.playerYaw = v.yaw;
      this.isSwimming = false;
      this.playerRig.group.visible = false;

      if (!this.draggingMouse) {
        const targetCamYaw = v.yaw + Math.PI;
        let diff = targetCamYaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, dt * 3.0);
      }
      return;
    }

    const isBoat = this.isWaterVessel(v.kind);
    const maxSpeed =
      v.kind === 'formula'
        ? 58
        : v.kind === 'racecar'
          ? 52
          : v.kind === 'supercar'
            ? 46
            : v.kind === 'police'
              ? 40
              : v.kind === 'yacht'
                ? 28
                : v.kind === 'boat'
                  ? 36
                  : v.kind === 'venetian_gondola'
                    ? 15
                    : v.kind === 'truck'
                      ? 28
                      : v.kind === 'swat'
                        ? 33
                        : 34;
    const accel =
      v.kind === 'formula'
        ? 38
        : v.kind === 'racecar'
          ? 34
          : v.kind === 'supercar'
            ? 30
            : v.kind === 'venetian_gondola'
              ? 16
              : v.kind === 'truck'
                ? 15
                : 22;
    const grip = isBoat
      ? 2.2
      : v.kind === 'formula'
        ? 5.4
        : v.kind === 'racecar'
          ? 4.9
          : v.kind === 'supercar'
            ? 4.4
            : 5.2;

    const next = stepVehiclePhysics(
      {
        x: v.x,
        z: v.z,
        vx: v.vx,
        vz: v.vz,
        yaw: v.yaw,
        pitchTilt: v.pitchTilt,
        rollTilt: v.rollTilt,
        forwardSpeed: v.speed,
      },
      dt,
      {
        throttle: fwd,
        steer,
        boost,
        maxSpeed,
        accel,
        steerRate: v.kind === 'venetian_gondola' ? 2.0 : isBoat ? 1.75 : v.kind === 'truck' ? 1.55 : 2.35,
        grip,
        mass: v.mass,
      },
    );

    const resolved = resolveWorldCollision(next.x, next.z, v.radius, colWorld, isBoat, false);
    const impactSpeed = Math.hypot(v.vx, v.vz);

    if ((resolved.hitStructure || resolved.hitTree) && impactSpeed > 8.5) {
      // Physical Wall / Building / Tree Crash Rebound & Explosion Check!
      const crash = computeCrashDamage(impactSpeed);
      v.hp -= crash.vehicleDamage;
      v.vx = -next.vx * 0.36;
      v.vz = -next.vz * 0.36;
      v.speed = -next.forwardSpeed * 0.36;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + Math.min(0.85, impactSpeed / 32));
      this.audio.playCrash(Math.min(1, impactSpeed / 28));
      this.damagePlayer(crash.playerDamage, 'Catastrophic Vehicle Crash');
      if (crash.isFatalExplosion || v.hp <= 0) {
        this.explodeVehicle(v, 'Vehicle Exploded in Heavy Crash');
      } else {
        this.setBanner(`Crash Impact! Chassis ${Math.max(0, v.hp)} HP`);
      }
    } else {
      v.vx = next.vx;
      v.vz = next.vz;
      v.speed = next.forwardSpeed;
    }

    v.x = resolved.x;
    v.z = resolved.z;
    v.yaw = next.yaw;
    v.pitchTilt = next.pitchTilt;
    v.rollTilt = next.rollTilt;

    if (isBoat) {
      v.y = waveHeightAt(v.x, v.z, this.elapsed);
      v.rig.group.position.set(v.x, v.y, v.z);
      const bobMult = v.kind === 'venetian_gondola' ? 0.35 : 1.0;
      v.rig.group.rotation.set(
        Math.sin(this.elapsed * 2.2 + v.x * 0.08) * 0.045 * bobMult - (v.speed / maxSpeed) * (v.kind === 'venetian_gondola' ? 0.02 : 0.06),
        v.yaw,
        Math.cos(this.elapsed * 1.9 + v.z * 0.08) * 0.04 * bobMult,
      );
    } else {
      v.y = surfaceHeightAt(v.x, v.z, colWorld.bridges);
      v.rig.group.position.set(v.x, v.y, v.z);
      v.rig.group.rotation.set(0, v.yaw, 0);
      v.rig.chassisPivot.rotation.set(v.pitchTilt, 0, v.rollTilt);
      for (const w of v.rig.wheels) w.rotation.x += v.speed * dt * 2.4;
    }

    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerYaw = v.yaw;
    this.isSwimming = false;
    this.playerRig.group.visible = false;

    if (!this.draggingMouse) {
      const targetCamYaw = v.yaw + Math.PI;
      let diff = targetCamYaw - this.camYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.camYaw += diff * Math.min(1, dt * 3.2);
    }
  }

  private updateTrafficAndBoats(dt: number): void {
    const stopLines = [-44, 16, 76, 136];
    this.crosswalkPedsBuf.length = 0;
    for (const p of this.pedestrians) {
      if (p.hp > 0 && p.knockdownTimer <= 0) {
        this.crosswalkPedsBuf.push({ x: p.x, z: p.z });
      }
    }
    if (!this.activeVehicle && !this.isSwimming) {
      this.crosswalkPedsBuf.push({ x: this.playerX, z: this.playerZ });
    }
    const crosswalkPeds = this.crosswalkPedsBuf;
    const colWorld = this.getActiveCollisionWorld();
    const px = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const pz = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
    const density = computeTrafficDensityFactor(this.hour, this.elapsed);
    let pursuitIdx = 0;

    for (const v of this.vehicles) {
      if (v === this.activeVehicle || v.exploded) continue;
      if (v.crashCooldown > 0) v.crashCooldown = Math.max(0, v.crashCooldown - dt);

      if (v.isTraffic && !this.isWaterVessel(v.kind) && typeof v.trafficSlotNorm === 'number') {
        const wantHidden = v.trafficSlotNorm > density.factor;
        const farFromPlayer = Math.abs(v.x - px) > 95 || Math.abs(v.z - pz) > 95;
        if (wantHidden !== Boolean(v.trafficHidden) && farFromPlayer) {
          v.trafficHidden = wantHidden;
          v.rig.group.visible = !wantHidden;
        }
        if (v.trafficHidden) continue;
      }

      if (this.isWaterVessel(v.kind)) {
        if (v.isTraffic) {
          if (v.kind === 'venetian_gondola') {
            v.speed = 4.6;
            const dir = v.laneDir ?? 1;
            if (v.canalBounds) {
              if (v.canalBounds.axis === 'x') {
                v.x += dir * v.speed * dt;
                v.z = v.canalBounds.center + (dir > 0 ? 1.8 : -1.8);
                if (v.x > v.canalBounds.maxAlong - 12) {
                  v.laneDir = -1;
                  v.yaw = -Math.PI / 2;
                } else if (v.x < v.canalBounds.minAlong + 12) {
                  v.laneDir = 1;
                  v.yaw = Math.PI / 2;
                }
              } else {
                v.z += dir * v.speed * dt;
                v.x = v.canalBounds.center + (dir > 0 ? 1.8 : -1.8);
                if (v.z > v.canalBounds.maxAlong - 12) {
                  v.laneDir = -1;
                  v.yaw = Math.PI;
                } else if (v.z < v.canalBounds.minAlong + 12) {
                  v.laneDir = 1;
                  v.yaw = 0;
                }
              }
            } else if (v.laneAxis === 'x') {
              v.x += dir * v.speed * dt;
              v.z = riverCenterZ(v.x) + (dir > 0 ? 1.8 : -1.8);
              if (v.x > RIVER_MAX_X - 18) {
                v.laneDir = -1;
                v.yaw = -Math.PI / 2;
              } else if (v.x < RIVER_MIN_X + 18) {
                v.laneDir = 1;
                v.yaw = Math.PI / 2;
              }
            }
          } else {
            v.speed = v.kind === 'yacht' ? 7.2 : 9.5;
            const dir = v.laneDir ?? 1;
            v.z += dir * v.speed * dt;
            if (v.z > SOUTH_BAY_Z - 16) {
              v.laneDir = -1;
              v.yaw = Math.PI;
            } else if (v.z < -200) {
              v.laneDir = 1;
              v.yaw = 0;
            }
          }
        } else v.speed = 0;
        v.y = waveHeightAt(v.x, v.z, this.elapsed);
        v.rig.group.position.set(v.x, v.y, v.z);
        v.rig.group.rotation.y = v.yaw;
      } else if (v.isPursuit && this.wantedStars > 0) {
        // Tactical flanking police pursuit (no relentless nose-ramming every second!)
        const drive = computePursuitDrive({
          vehX: v.x,
          vehZ: v.z,
          vehYaw: v.yaw,
          targetX: this.playerX,
          targetZ: this.playerZ,
          flankIndex: pursuitIdx++,
          wantedStars: this.wantedStars,
          kind: v.kind === 'swat' ? 'swat' : 'police',
          dt,
        });
        v.yaw = drive.nextYaw;
        v.speed = drive.speed;
        v.vx = Math.sin(v.yaw) * v.speed;
        v.vz = Math.cos(v.yaw) * v.speed;
        const res = resolveWorldCollision(v.x + v.vx * dt, v.z + v.vz * dt, v.radius, colWorld, false);
        v.x = res.x;
        v.z = res.z;
        v.y = surfaceHeightAt(v.x, v.z, colWorld.bridges);
        v.rig.group.position.set(v.x, v.y, v.z);
        v.rig.group.rotation.set(0, v.yaw, 0);
        for (const w of v.rig.wheels) w.rotation.x += v.speed * dt * 2.2;
      } else if (v.isTraffic) {
        const dir = v.laneDir ?? 1;
        const axis = v.laneAxis ?? 'z';
        const yieldStop = shouldTrafficStopForSignalOrCrosswalk({
          vx: v.x,
          vz: v.z,
          laneAxis: axis,
          laneDir: dir,
          elapsedSec: this.elapsed,
          stopLines,
          crosswalkPeds,
        });

        // Brake only for vehicles ahead in the same lane/direction (never cross-traffic or curb-parked cars)
        let carAhead = false;
        for (const other of this.vehicles) {
          if (other === v || this.isWaterVessel(other.kind) || other.exploded || other.trafficHidden) continue;
          if (other.isTraffic && (other.laneAxis !== axis || other.laneDir !== dir)) continue;
          const along = (axis === 'z' ? other.z - v.z : other.x - v.x) * dir;
          const perp = Math.abs(axis === 'z' ? other.x - v.x : other.z - v.z);
          if (along > 3.5 && along < 12.0 && perp < 2.2) {
            carAhead = true;
            break;
          }
        }

        if (v.deliveryPause > 0) {
          v.deliveryPause -= dt;
          v.speed = 0;
          v.vx = 0;
          v.vz = 0;
        } else if (yieldStop || carAhead) {
          v.speed = 0;
          v.vx = 0;
          v.vz = 0;
        } else {
          v.speed = v.kind === 'truck' ? 12.5 : 11.5;
          if (axis === 'z') {
            v.vz = dir * v.speed;
            v.vx = 0;
            v.z += v.vz * dt;
            const limit = v.routeKind === 'lkw_highway' ? 450 : 265;
            if (v.z > 265) v.z = -limit;
            if (v.z < -limit) v.z = 265;
          } else {
            v.vx = dir * v.speed;
            v.vz = 0;
            const prevX = v.x;
            v.x += v.vx * dt;
            if (v.kind === 'truck' && ((prevX > 58 && v.x <= 58) || (prevX < 34 && v.x >= 34))) {
              v.deliveryPause = 2.0;
            }
            const minX = v.routeKind === 'lkw_highway' ? -540 : -280;
            if (v.x > 74) v.x = minX;
            if (v.x < minX) v.x = 74;
          }
        }
        v.y = surfaceHeightAt(v.x, v.z, colWorld.bridges);
        v.rig.group.position.set(v.x, v.y, v.z);
        if (Math.abs(v.x - px) < 95 && Math.abs(v.z - pz) < 95) {
          for (const w of v.rig.wheels) w.rotation.x += v.speed * dt * 2.2;
        }
      }

      if (v.rig.lightbarMat) {
        const flashBlue = Math.floor(this.elapsed * 6) % 2 === 0;
        v.rig.lightbarMat.emissive.set(flashBlue ? '#3b82f6' : '#ef4444');
      }
    }
  }

  private updatePhysicsCollisions(dt: number): void {
    const px = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const pz = this.activeVehicle ? this.activeVehicle.z : this.playerZ;

    const colWorld = this.getActiveCollisionWorld();

    // 1. Vehicle-vs-Vehicle Crashes + Explosion Check (ZERO NOCLIP, with damage cooldown!)
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      if (this.isWaterVessel(a.kind) || a.exploded || a.trafficHidden) continue;
      if (this.isHelicopter(a.kind) && a.y > surfaceHeightAt(a.x, a.z, colWorld.bridges) + 2.6) continue;
      if (a.crashCooldown > 0) a.crashCooldown = Math.max(0, a.crashCooldown - dt);
      if (Math.abs(a.x - px) > 125 || Math.abs(a.z - pz) > 125) continue;

      const aSpeedSq = a.vx * a.vx + a.vz * a.vz;
      const bodyA = { x: a.x, z: a.z, vx: a.vx, vz: a.vz, radius: a.radius, mass: a.mass };

      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        if (this.isWaterVessel(b.kind) || b.exploded || b.trafficHidden) continue;
        if (Math.abs(a.y - b.y) > 3.2) continue;
        if (aSpeedSq < 0.01 && b.vx * b.vx + b.vz * b.vz < 0.01 && a !== this.activeVehicle && b !== this.activeVehicle) {
          continue;
        }
        const bodyB = { x: b.x, z: b.z, vx: b.vx, vz: b.vz, radius: b.radius, mass: b.mass };
        const res = resolveBodyImpulse(bodyA, bodyB, 0.52);
        if (res.collided) {
          a.x = bodyA.x; a.z = bodyA.z; a.vx = bodyA.vx; a.vz = bodyA.vz;
          b.x = bodyB.x; b.z = bodyB.z; b.vx = bodyB.vx; b.vz = bodyB.vz;

          if (res.impactSpeed > 7.5 && a.crashCooldown <= 0 && b.crashCooldown <= 0) {
            a.crashCooldown = 1.35;
            b.crashCooldown = 1.35;
            const dmg = computeCrashDamage(res.impactSpeed);
            a.hp -= dmg.vehicleDamage;
            b.hp -= dmg.vehicleDamage;
            if (a === this.activeVehicle || b === this.activeVehicle) {
              this.audio.playCrash(Math.min(1, res.impactSpeed / 26));
              this.cameraTrauma = Math.min(1, this.cameraTrauma + Math.min(0.8, res.impactSpeed / 30));
              this.damagePlayer(dmg.playerDamage, 'High-Speed Vehicle Collision');
              if (b.kind === 'police' || b.kind === 'swat') this.addWantedHeat(8);
            }
            if (dmg.isFatalExplosion || a.hp <= 0) this.explodeVehicle(a, 'Fatal Head-On Collision');
            if (dmg.isFatalExplosion || b.hp <= 0) this.explodeVehicle(b, 'Fatal Head-On Collision');
          }
        }
      }

      // 2. Vehicle-vs-Pedestrian / Gang / Cop Knockdown (ZERO NOCLIP!)
      if (aSpeedSq > 4.84) {
        const vehSpd = Math.sqrt(aSpeedSq);
        for (const ped of this.pedestrians) {
          if (ped.hp <= 0) continue;
          const dx = ped.x - a.x;
          const dz = ped.z - a.z;
          const maxR = a.radius + 0.65;
          if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue;
          const dist = Math.hypot(dx, dz);
          if (dist < maxR) {
            const nx = dist > 0.01 ? dx / dist : 1;
            const nz = dist > 0.01 ? dz / dist : 0;
            ped.x = a.x + nx * (a.radius + 0.72);
            ped.z = a.z + nz * (a.radius + 0.72);
            ped.vx = a.vx * 1.15 + nx * 6;
            ped.vz = a.vz * 1.15 + nz * 6;
            ped.knockdownTimer = 1.4;
            ped.hp -= vehSpd * 4.5;
            if (a === this.activeVehicle) {
              this.audio.playCrash(0.35);
              this.addWantedHeat(ped.role === 'police' || ped.role === 'swat' ? 16 : 8);
              if (ped.role === 'gang') ped.hostile = true;
            }
          }
        }
      }

      // 3. Vehicle-vs-Cones/Crates (only moving vehicles)
      if (aSpeedSq > 0.04 || a === this.activeVehicle) {
        for (const prop of this.props) {
          if (Math.abs(prop.x - a.x) > 5 || Math.abs(prop.z - a.z) > 5) continue;
          const bodyP = { x: prop.x, z: prop.z, vx: prop.vx, vz: prop.vz, radius: prop.radius, mass: prop.mass };
          const res = resolveBodyImpulse(bodyA, bodyP, 0.72);
          if (res.collided) {
            prop.x = bodyP.x; prop.z = bodyP.z; prop.vx = bodyP.vx; prop.vz = bodyP.vz;
            prop.spin += (Math.random() - 0.5) * 14;
          }
        }
      }
    }

    // 4. Player-on-Foot Bumping NPCs (Stagger Animation + Zero Noclip!) & Props
    if (!this.activeVehicle && !this.isSwimming) {
      for (const ped of this.pedestrians) {
        if (ped.hp <= 0) continue;
        const dx = this.playerX - ped.x;
        const dz = this.playerZ - ped.z;
        if (Math.abs(dx) > 1.0 || Math.abs(dz) > 1.0) continue;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.88 && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = 0.88 - dist;
          this.playerX += nx * overlap * 0.5;
          this.playerZ += nz * overlap * 0.5;
          ped.x -= nx * overlap * 0.5;
          ped.z -= nz * overlap * 0.5;
          if (this.staggerTimer <= 0) {
            this.staggerTimer = 0.28;
            ped.staggerTimer = 0.45;
            if ((ped.voiceCooldown ?? 0) <= 0) {
              ped.voiceCooldown = 7.0;
              if (ped.role === 'gang') {
                ped.hostile = true;
                this.speakNpcVoiceline(
                  ped.gangCrew === 'vipers' ? 'Neon Viper' : 'Palm King',
                  ped.gangCrew === 'vipers' ? 'Hey! Watch who you bump into, homie!' : 'Palm Kings run this block, watch it!',
                  { pitch: ped.voicePitch, rate: ped.voiceRate, priority: 'normal' },
                );
              } else {
                const lines = ['Hey, watch where you are going!', 'Whoa, easy there pal!', 'Excuse you!'];
                this.speakNpcVoiceline(
                  ped.role === 'worker' ? 'Road Worker' : 'Local',
                  lines[Math.floor(Math.random() * lines.length)],
                  { pitch: ped.voicePitch, rate: ped.voiceRate, priority: 'normal' },
                );
              }
            } else if (ped.role === 'gang') {
              ped.hostile = true;
            }
          }
        }
      }
    }

    const pBody = { x: this.playerX, z: this.playerZ, vx: 0, vz: 0, radius: 0.55, mass: 75 };
    for (const prop of this.props) {
      if (!this.activeVehicle && Math.abs(prop.x - this.playerX) < 2.2 && Math.abs(prop.z - this.playerZ) < 2.2) {
        const bodyP = { x: prop.x, z: prop.z, vx: prop.vx, vz: prop.vz, radius: prop.radius, mass: prop.mass };
        if (resolveBodyImpulse(pBody, bodyP, 0.4).collided) {
          prop.x = bodyP.x; prop.z = bodyP.z; prop.vx = bodyP.vx + Math.sin(this.playerYaw) * 2.5;
          prop.vz = bodyP.vz + Math.cos(this.playerYaw) * 2.5;
        }
      }
      if (Math.abs(prop.vx) > 0.01 || Math.abs(prop.vz) > 0.01 || Math.abs(prop.spin) > 0.01) {
        prop.x += prop.vx * dt;
        prop.z += prop.vz * dt;
        prop.vx *= Math.max(0, 1 - dt * 3.8);
        prop.vz *= Math.max(0, 1 - dt * 3.8);
        prop.spin *= Math.max(0, 1 - dt * 4.5);
        prop.y = surfaceHeightAt(prop.x, prop.z, this.getActiveCollisionWorld().bridges);
        prop.mesh.position.set(prop.x, prop.y, prop.z);
        prop.mesh.rotation.y += prop.spin * dt;
      }
    }
  }

  private explodeVehicle(v: ActiveVehicle, reason: string): void {
    if (v.exploded) return;
    v.exploded = true;
    v.hp = 0;
    v.speed = 0;
    v.vx = 0;
    v.vz = 0;
    v.rig.chassisPivot.position.y = -0.18;
    v.rig.chassisPivot.rotation.set(0.08, 0, 0.14);
    this.spawnExplosion(v.x, v.y + 1.2, v.z, 9.5);
    if (v === this.activeVehicle) {
      this.activeVehicle = null;
      this.playerRig.group.visible = true;
      this.damagePlayer(999, reason);
    }
  }

  private spawnExplosion(x: number, y: number, z: number, blastRadius: number): void {
    this.audio.playExplosion();
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.9);
    const mat = new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.92 });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.0, 14, 10), mat);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.explosions.push({ mesh, mat, age: 0, maxAge: 0.55 });

    // Splash damage to nearby chopper, pedestrians, vehicles & player
    if (this.heliActive && Math.hypot(this.heliX - x, this.heliY - y, this.heliZ - z) < blastRadius + 4) {
      this.heliHp = Math.max(0, this.heliHp - 240);
      if (this.heliHp <= 0) this.destroyHelicopter();
    }
    for (const ped of this.pedestrians) {
      if (ped.hp <= 0) continue;
      const d = Math.hypot(ped.x - x, ped.z - z);
      if (d < blastRadius) {
        ped.hp -= 160;
        ped.knockdownTimer = 1.6;
        ped.vx = ((ped.x - x) / Math.max(0.5, d)) * 12;
        ped.vz = ((ped.z - z) / Math.max(0.5, d)) * 12;
        if (ped.hp <= 0 && ped.role === 'swat' && this.activeQuest?.goalType === 'survive_swat') {
          this.advanceQuest(1);
        }
      }
    }
    const playerDist = Math.hypot(this.playerX - x, this.playerZ - z);
    if (playerDist < blastRadius * 0.7) {
      this.damagePlayer(Math.round((1 - playerDist / blastRadius) * 65), 'Caught in Explosion');
    }
  }

  private updatePedestrians(dt: number): void {
    const colWorld = this.getActiveCollisionWorld();
    for (const p of this.pedestrians) {
      if ((p.voiceCooldown ?? 0) > 0) p.voiceCooldown = Math.max(0, (p.voiceCooldown ?? 0) - dt);
      if (p.hp <= 0) {
        p.rig.bodyPivot.rotation.set(-Math.PI * 0.48, 0, 0);
        if (!p.droppedLoot) {
          p.droppedLoot = true;
          this.spawnLootPickup(p);
        }
        continue;
      }

      if (p.knockdownTimer > 0) {
        p.knockdownTimer -= dt;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.vx *= Math.max(0, 1 - dt * 4);
        p.vz *= Math.max(0, 1 - dt * 4);
        p.rig.group.position.set(p.x, surfaceHeightAt(p.x, p.z, colWorld.bridges), p.z);
        p.rig.bodyPivot.rotation.set(-Math.PI * 0.35, 0, p.knockdownTimer * 4);
        continue;
      }

      if (p.staggerTimer > 0) {
        p.staggerTimer -= dt;
        p.rig.bodyPivot.rotation.set(-0.22, 0, Math.sin(p.staggerTimer * 22) * 0.2);
        continue;
      }
      p.rig.bodyPivot.rotation.set(0, 0, 0);

      if (p.isSeekChaser) continue;

      const isCombatant = p.role === 'swat' || p.role === 'police' || (p.role === 'gang' && p.hostile);
      if (isCombatant) {
        const dx = this.playerX - p.x;
        const dz = this.playerZ - p.z;
        const dist = Math.hypot(dx, dz);
        p.yaw = Math.atan2(dx, dz);
        if (dist > 12 && dist < 85) {
          const sp = p.role === 'swat' ? 4.5 : 4.0;
          const res = resolveWorldCollision(
            p.x + Math.sin(p.yaw) * sp * dt,
            p.z + Math.cos(p.yaw) * sp * dt,
            0.48,
            colWorld,
            false,
          );
          p.x = res.x;
          p.z = res.z;
          p.walkPhase += dt * 10;
        }
        p.fireCooldown -= dt;
        const shouldFire = p.role === 'gang' ? dist < 40 : dist < 44 && this.wantedStars >= 2;
        if (shouldFire && p.fireCooldown <= 0) {
          p.fireCooldown = p.role === 'swat' ? 1.05 : p.role === 'gang' ? 1.2 : 1.75;
          const tracerCol = p.role === 'gang' ? (p.gangCrew === 'vipers' ? '#c026d3' : '#facc15') : '#ef4444';
          this.spawnTracer(p.x, p.y + 1.35, p.z, this.playerX, this.playerY + 1.15, this.playerZ, tracerCol);
          this.damagePlayer(p.role === 'swat' ? 7 : p.role === 'gang' ? 5 : 3, `Shot by ${p.role.toUpperCase()}`);
          if (p.role === 'gang' && (p.voiceCooldown ?? 0) <= 0 && dist < 24) {
            p.voiceCooldown = 11.0;
            this.speakNpcVoiceline(
              p.gangCrew === 'vipers' ? 'Neon Viper' : 'Palm King',
              p.gangCrew === 'vipers' ? 'Vipers got you surrounded!' : 'Light him up, boys!',
              { pitch: p.voicePitch, rate: p.voiceRate, priority: 'normal' },
            );
          }
        }
      } else if (p.speed > 0) {
        const dir = p.patrolAxis === 'z' ? (Math.cos(p.yaw) >= 0 ? 1 : -1) : Math.sin(p.yaw) >= 0 ? 1 : -1;
        if (p.patrolAxis === 'z') {
          p.z += dir * p.speed * dt;
          if (p.z > Math.min(200, p.originZ + 28) || p.z < Math.max(-200, p.originZ - 28)) p.yaw += Math.PI;
        } else {
          p.x += dir * p.speed * dt;
          if (Math.abs(p.x - p.originX) > 18) p.yaw += Math.PI;
        }
        if (Math.abs(p.x - this.playerX) > 140 || Math.abs(p.z - this.playerZ) > 140) {
          continue;
        }
        p.walkPhase += dt * p.speed * 4.5;

        // Ambient pedestrian greetings & reactions when player walks close
        if (
          this.ambientVoiceCooldown <= 0 &&
          (p.voiceCooldown ?? 0) <= 0 &&
          !this.activeVehicle &&
          Math.abs(p.x - this.playerX) < 6.5 &&
          Math.abs(p.z - this.playerZ) < 6.5
        ) {
          this.ambientVoiceCooldown = 9.5 + Math.random() * 4;
          p.voiceCooldown = 20;
          const armed = this.activeWeapon !== 'unarmed' && this.activeWeapon !== 'knife';
          const pool = armed
            ? ['Whoa, keep that weapon down!', 'Hey, take it easy with that gun!']
            : this.wearingSkis
              ? ['Wait, why are you wearing skis down here?!', 'Ready to hit Mount Leonida slopes?']
              : this.weather === 'rain'
                ? ['Man, this coastal rain is pouring!', 'Careful, streets are flooded out there!']
                : this.weather === 'snow'
                  ? ['Snow right on Vice Beach? Unbelievable!', 'Better grab a warm Punsch up top!']
                  : p.role === 'worker'
                    ? ['Crew is patching Ocean Drive all week.', 'Watch for LKW trucks unloading ahead!']
                    : [
                        'Yo, what a vibe in Vice Coast today!',
                        'Did you see those GT3 race cars down Ocean Drive?',
                        'Sunset by Starfish Pier never misses.',
                        'Watch the crosswalk lights, cars move fast!',
                      ];
          const line = pool[Math.floor(Math.random() * pool.length)];
          this.speakNpcVoiceline(p.role === 'worker' ? 'Road Worker' : 'Vice Local', line, {
            pitch: p.voicePitch,
            rate: p.voiceRate,
            priority: 'low',
          });
        }
      } else if (Math.abs(p.x - this.playerX) > 140 || Math.abs(p.z - this.playerZ) > 140) {
        continue;
      }

      p.y = surfaceHeightAt(p.x, p.z, colWorld.bridges);
      p.rig.group.position.set(p.x, p.y, p.z);
      p.rig.group.rotation.set(0, p.yaw, 0);
      const swing = p.speed > 0 || p.role === 'swat' ? Math.sin(p.walkPhase) * 0.55 : 0;
      p.rig.leftLeg.rotation.x = swing;
      p.rig.rightLeg.rotation.x = -swing;
      p.rig.leftArm.rotation.x = -swing * 0.65;
      if (p.role !== 'swat' && p.role !== 'police' && p.role !== 'gang') p.rig.rightArm.rotation.x = swing * 0.65;
    }
  }

  private spawnLootPickup(ped: ActivePedestrian): void {
    const isWeaponDrop = ped.role === 'gang' || ped.role === 'swat' || ped.role === 'police';
    const dropKind: WorldPickup['kind'] = isWeaponDrop
      ? ped.role === 'swat'
        ? 'rifle'
        : ped.gangCrew === 'vipers'
          ? 'smg'
          : 'pistol'
      : 'cash';

    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: dropKind === 'cash' ? '#22c55e' : '#f59e0b',
      emissive: dropKind === 'cash' ? '#16a34a' : '#d97706',
      emissiveIntensity: 0.7,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.45), mat);
    box.position.y = 0.35;
    g.add(box);
    const py = surfaceHeightAt(ped.x, ped.z, this.getActiveCollisionWorld().bridges);
    g.position.set(ped.x, py, ped.z);
    this.scene.add(g);
    this.pickups.push({ mesh: g, kind: dropKind, x: ped.x, y: py, z: ped.z, value: dropKind === 'cash' ? 350 : 30 });
  }

  private updatePickups(): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.mesh.rotation.y += 0.05;
      if (Math.hypot(pk.x - this.playerX, pk.z - this.playerZ) < 2.2) {
        if (pk.kind === 'cash') {
          this.money += pk.value;
          this.setBanner(`Picked up +$${pk.value}`);
        } else {
          if (!this.ownedWeapons.includes(pk.kind)) this.ownedWeapons.push(pk.kind);
          this.ammo[pk.kind] += pk.value;
          this.setBanner(`Looted ${WEAPON_CATALOG[pk.kind].name} (+${pk.value} ammo)`);
        }
        this.audio.playCash();
        this.scene.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateWantedResponse(dt: number): void {
    this.policeCheckAccum += dt;
    if (this.policeCheckAccum >= 1.25) {
      this.policeCheckAccum = 0;
      const targets = getPoliceSpawnTargets(this.wantedStars);

      const activeCopCars = this.vehicles.filter((v) => v.isPursuit && !v.exploded && v.kind === 'police').length;
      if (activeCopCars < targets.policeCars) {
        const sx = Math.min(76, this.playerX + (Math.random() < 0.5 ? -44 : 44));
        const sz = Math.min(180, this.playerZ + 48);
        this.spawnActiveVehicle({
          id: `pursuit-cop-${Date.now()}-${Math.random()}`,
          kind: 'police',
          x: sx,
          y: surfaceHeightAt(sx, sz, this.getActiveCollisionWorld().bridges),
          z: sz,
          yaw: 0,
          bodyColor: '#18181b',
          isTraffic: false,
          isPursuit: true,
        });
      }

      const activeSwatVans = this.vehicles.filter((v) => v.isPursuit && !v.exploded && v.kind === 'swat').length;
      if (activeSwatVans < targets.swatVans) {
        const sx = Math.min(76, this.playerX - 46);
        const sz = Math.min(180, this.playerZ - 42);
        this.spawnActiveVehicle({
          id: `pursuit-swat-${Date.now()}-${Math.random()}`,
          kind: 'swat',
          x: sx,
          y: surfaceHeightAt(sx, sz, this.getActiveCollisionWorld().bridges),
          z: sz,
          yaw: 0,
          bodyColor: '#0f172a',
          isTraffic: false,
          isPursuit: true,
        });
      }

      const activeSwatFoot = this.pedestrians.filter((p) => p.role === 'swat' && p.hp > 0).length;
      if (activeSwatFoot < targets.swatOfficers) {
        const sx = Math.min(84, this.playerX + (Math.random() - 0.5) * 30);
        const sz = Math.min(180, this.playerZ + 24);
        const rig = buildHumanGroup({
          role: 'swat',
          shirtColor: '#111827',
          pantsColor: '#0f172a',
          skinTone: '#e0ac84',
          hairColor: '#18181b',
          hasHat: true,
        });
        const sy = surfaceHeightAt(sx, sz, this.getActiveCollisionWorld().bridges);
        rig.group.position.set(sx, sy, sz);
        this.scene.add(rig.group);
        this.pedestrians.push({
          id: `swat-unit-${Date.now()}-${Math.random()}`,
          role: 'swat',
          rig,
          x: sx,
          y: sy,
          z: sz,
          vx: 0,
          vz: 0,
          yaw: 0,
          speed: 4.5,
          walkPhase: 0,
          originX: sx,
          originZ: sz,
          patrolAxis: 'z',
          hp: 110,
          knockdownTimer: 0,
          staggerTimer: 0,
          hostile: true,
          fireCooldown: 1.0,
          droppedLoot: false,
        });
      }

      if (targets.helicopter && !this.heliActive && this.heliHp > 0) {
        this.heliActive = true;
        this.heliHp = 450;
        this.heliX = this.playerX + 45;
        this.heliZ = this.playerZ - 35;
        this.heliY = 25;
        this.heliRig.group.visible = true;
        this.setBanner('5★ MAXIMUM HEAT — VCPD HELICOPTER INBOUND!');
        this.audio.speak('5 stars maximum heat. Police attack helicopter inbound.', { priority: 'high' });
      } else if (!targets.helicopter && this.heliActive) {
        this.heliActive = false;
        this.heliRig.group.visible = false;
      }
    }

    if (this.heliActive && this.heliRig.group.visible) {
      const orbitA = this.elapsed * 0.52;
      const targetX = this.playerX + Math.cos(orbitA) * 24;
      const targetZ = this.playerZ + Math.sin(orbitA) * 24;
      const targetY = Math.max(groundHeightAt(targetX, targetZ) + 21, 22);
      this.heliX += (targetX - this.heliX) * Math.min(1, dt * 1.4);
      this.heliZ += (targetZ - this.heliZ) * Math.min(1, dt * 1.4);
      this.heliY += (targetY - this.heliY) * Math.min(1, dt * 1.4);
      this.heliYaw = Math.atan2(this.playerX - this.heliX, this.playerZ - this.heliZ);

      this.heliRig.group.position.set(this.heliX, this.heliY, this.heliZ);
      this.heliRig.group.rotation.set(0.12, this.heliYaw, 0);
      this.heliRig.mainRotor.rotation.y += dt * 26;
      this.heliRig.tailRotor.rotation.x += dt * 32;
      this.heliRig.lightbarMat.emissive.set(Math.floor(this.elapsed * 8) % 2 === 0 ? '#ef4444' : '#3b82f6');

      this.heliFireCooldown -= dt;
      if (this.heliFireCooldown <= 0) {
        this.heliFireCooldown = 0.85;
        this.spawnTracer(this.heliX, this.heliY + 0.5, this.heliZ, this.playerX, this.playerY + 1.2, this.playerZ, '#facc15');
        this.damagePlayer(6, 'VCPD Attack Helicopter Gunfire');
      }
    }

    if (this.wantedStars > 0 && this.pursuitVoiceCooldown <= 0) {
      this.pursuitVoiceCooldown = 12.5;
      const speaker = this.heliActive ? 'VCPD Air-One' : this.wantedStars >= 3 ? 'SWAT Team' : 'VCPD Officer';
      const line = this.heliActive
        ? 'Air-One has visual on suspect! Stay on target!'
        : this.wantedStars >= 3
          ? 'SWAT tactical squad moving to box suspect in!'
          : 'This is VCPD! Pull over and surrender!';
      this.speakNpcVoiceline(speaker, line, { pitch: 0.9, rate: 1.08, priority: 'normal' });
    }
  }

  private damagePlayer(amount: number, reason: string): void {
    if (amount <= 0 || this.gameState !== 'playing') return;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, amount);
      this.armor -= absorbed;
      amount -= absorbed;
    }
    this.health = Math.max(0, this.health - amount);
    this.lastMpSentAt = 0;
    if (this.health <= 0) {
      this.triggerWasted(reason);
    }
  }

  private triggerWasted(reason: string): void {
    this.gameState = 'wasted';
    this.wastedReason = reason;
    this.weaponWheelOpen = false;
    this.lastMpSentAt = 0;
    this.syncLocalMultiplayerState(0.1);
    this.audio.speak(`Wasted. ${reason}`, { priority: 'high' });
    this.audio.setPaused(true);
    this.onWastedChange(true);
    this.emitHud();
  }

  public respawnAfterWasted(): void {
    this.cleanupSeekChase();
    this.health = 100;
    this.armor = 25;
    this.stamina = 100;
    this.money = Math.max(0, this.money - 500);
    this.wantedHeat = 0;
    this.wantedStars = 0;
    this.heliActive = false;
    this.heliRig.group.visible = false;
    this.activeVehicle = null;
    this.playerX = this.world.playerSpawn.x;
    this.playerY = this.world.playerSpawn.y;
    this.playerZ = this.world.playerSpawn.z;
    this.wastedReason = null;
    this.gameState = 'playing';
    this.lastMpSentAt = 0;
    this.syncLocalMultiplayerState(0.1);
    this.audio.setPaused(false);
    this.onWastedChange(false);
    this.setBanner('Discharged from Vice Hospital (-$500)');
    this.emitHud();
  }

  private updateCameraFollow(): void {
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const isHeli = this.activeVehicle?.kind === 'helicopter';
    const focusY =
      (this.activeVehicle ? this.activeVehicle.y : this.playerY) +
      (isHeli ? 2.4 : this.activeVehicle ? 1.8 : this.ridingGondola ? 1.2 : 1.55);
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.playerZ;

    const dist = isHeli
      ? Math.max(12.5, this.camDist + 4.8)
      : this.activeVehicle
        ? Math.max(8.8, this.camDist + 2.2)
        : this.ridingGondola
          ? Math.max(7.2, this.camDist)
          : this.camDist;
    const horiz = Math.cos(this.camPitch) * dist;
    const shake = this.cameraTrauma * this.cameraTrauma * 0.55;
    const camX = focusX + Math.sin(this.camYaw) * horiz + (Math.random() - 0.5) * shake;
    const camZ = focusZ + Math.cos(this.camYaw) * horiz + (Math.random() - 0.5) * shake;
    const bridges = this.getActiveCollisionWorld().bridges;
    let maxSightGround = surfaceHeightAt(camX, camZ, bridges);
    for (const frac of [0.35, 0.65, 0.85]) {
      const sx = focusX + (camX - focusX) * frac;
      const sz = focusZ + (camZ - focusZ) * frac;
      maxSightGround = Math.max(maxSightGround, surfaceHeightAt(sx, sz, bridges));
    }
    const camY = Math.max(maxSightGround + 2.2, focusY + Math.sin(this.camPitch) * dist) + (Math.random() - 0.5) * shake;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(focusX, focusY + 0.35, focusZ);
  }

  private updateTrafficSignalsVisuals(): void {
    const phase = getTrafficSignalPhase(this.elapsed);
    const key = `${phase.nsColor}-${phase.ewColor}`;
    if (key === this.lastSignalPhaseKey) return;
    this.lastSignalPhaseKey = key;
    for (const s of this.signalRigs) {
      s.nsRed.emissiveIntensity = phase.nsColor === 'red' ? 2.2 : 0.08;
      s.nsYellow.emissiveIntensity = phase.nsColor === 'yellow' ? 2.2 : 0.08;
      s.nsGreen.emissiveIntensity = phase.nsColor === 'green' ? 2.2 : 0.08;
      s.ewRed.emissiveIntensity = phase.ewColor === 'red' ? 2.2 : 0.08;
      s.ewYellow.emissiveIntensity = phase.ewColor === 'yellow' ? 2.2 : 0.08;
      s.ewGreen.emissiveIntensity = phase.ewColor === 'green' ? 2.2 : 0.08;
    }
  }

  private updateClouds(dt: number): void {
    for (const c of this.cloudGroups) {
      c.group.position.x += c.spec.speed * dt;
      if (c.group.position.x > 820) c.group.position.x = -820;
    }
  }

  private emitSplashRipple(wx: number, wz: number): void {
    for (const side of [-1, 1]) {
      const w = this.wakePool[this.wakeCursor];
      this.wakeCursor = (this.wakeCursor + 1) % this.wakePool.length;
      w.active = true;
      w.age = 0;
      w.maxAge = 1.1;
      w.x = wx + side * 0.45;
      w.z = wz + (Math.random() - 0.5) * 0.4;
      w.vx = side * 0.9;
      w.vz = (Math.random() - 0.5) * 0.9;
      w.yaw = Math.random() * Math.PI;
      w.mesh.visible = true;
      w.mesh.rotation.set(0, w.yaw, 0);
      w.mesh.scale.set(0.4, 0.6, 0.35);
    }
  }

  private updateBoatWakes(dt: number): void {
    this.wakeEmitAccum += dt;
    if (this.wakeEmitAccum >= 0.065) {
      this.wakeEmitAccum = 0;
      for (const v of this.vehicles) {
        if (!this.isWaterVessel(v.kind) || Math.abs(v.speed) < 1.5) continue;
        const sternX = v.x - Math.sin(v.yaw) * 3.4;
        const sternZ = v.z - Math.cos(v.yaw) * 3.4;
        const rightX = Math.cos(v.yaw);
        const rightZ = -Math.sin(v.yaw);
        for (const side of [-1, 1]) {
          const w = this.wakePool[this.wakeCursor];
          this.wakeCursor = (this.wakeCursor + 1) % this.wakePool.length;
          w.active = true;
          w.age = 0;
          w.maxAge = 1.9;
          w.x = sternX + rightX * side * 0.9;
          w.z = sternZ + rightZ * side * 0.9;
          w.vx = rightX * side * 2.1 - Math.sin(v.yaw) * 1.1;
          w.vz = rightZ * side * 2.1 - Math.cos(v.yaw) * 1.1;
          w.yaw = v.yaw - side * 0.42;
          w.mesh.visible = true;
          w.mesh.rotation.set(0, w.yaw, 0);
          w.mesh.scale.set(0.8, 1, 0.9);
        }
      }
    }

    for (const w of this.wakePool) {
      if (!w.active) continue;
      w.age += dt;
      if (w.age >= w.maxAge) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      w.x += w.vx * dt;
      w.z += w.vz * dt;
      const t = w.age / w.maxAge;
      w.mesh.position.set(w.x, waveHeightAt(w.x, w.z, this.elapsed) + 0.06, w.z);
      w.mesh.scale.set(0.85 + t * 1.9, 1 - t * 0.5, 0.9 + t * 2.1);
      w.mat.opacity = (1 - t) * 0.65;
    }
  }

  private updateSprinklers(dt: number): void {
    if (this.sprinklerDrops.length === 0) return;
    const pos = this.sprinklerPositions;
    for (let i = 0; i < this.sprinklerDrops.length; i++) {
      const d = this.sprinklerDrops[i];
      d.phase += dt;
      if (d.phase >= 1.15 || d.y < d.homeY - 1.6) {
        d.phase = 0;
        if (d.isFountain) {
          const angle = this.elapsed * 3.1 + i * 1.15;
          const speed = 0.72 + (i % 4) * 0.28;
          d.x = d.homeX;
          d.y = d.homeY;
          d.z = d.homeZ;
          d.vx = Math.cos(angle) * speed;
          d.vy = 3.9 + (i % 3) * 0.48;
          d.vz = Math.sin(angle) * speed;
        } else {
          const sprayAngle = this.elapsed * 2.8 + (i % 3) * ((Math.PI * 2) / 3);
          const speed = 3.2 + (i % 4) * 0.55;
          d.x = d.homeX;
          d.y = d.homeY;
          d.z = d.homeZ;
          d.vx = Math.cos(sprayAngle) * speed;
          d.vy = 4.6;
          d.vz = Math.sin(sprayAngle) * speed;
        }
      }
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      pos[i * 3] = d.x;
      pos[i * 3 + 1] = d.y;
      pos[i * 3 + 2] = d.z;
    }
    this.sprinklerGeo.attributes.position.needsUpdate = true;
  }

  private updateRainAndLightning(dt: number): void {
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.4);
    const rainPower = this.weather === 'rain' ? 1.0 : 0.0;
    this.oceanMat.uniforms.uRainIntensity.value = rainPower;

    // Road wetness builds fast during rain and dries slowly (~40s) so wet glossy asphalt & puddles remain after rain!
    if (this.weather === 'rain') {
      this.roadWetness = Math.min(1, this.roadWetness + dt * 0.28);
      this.snowLevel = Math.max(0, this.snowLevel - dt * 0.06);
    } else if (this.weather === 'snow') {
      this.snowLevel = Math.min(1, this.snowLevel + dt * 0.14);
      this.roadWetness = Math.max(0.12, this.roadWetness - dt * 0.02);
    } else {
      this.roadWetness = Math.max(0, this.roadWetness - dt * 0.022);
      this.snowLevel = Math.max(0, this.snowLevel - dt * 0.03);
    }

    // Apply glossy wet-road material properties & puddles only when wetness changes
    if (Math.abs(this.roadWetness - this.lastRoadWetness) > 0.008) {
      this.lastRoadWetness = this.roadWetness;
      const wetRoughness = 0.94 - this.roadWetness * 0.72;
      const wetMetal = 0.02 + this.roadWetness * 0.28;
      for (const mat of this.roadMaterials) {
        mat.roughness = wetRoughness;
        mat.metalness = wetMetal;
      }
      for (const chunk of this.loadedTownChunks.values()) {
        for (const mat of chunk.roadMats) {
          mat.roughness = wetRoughness;
          mat.metalness = wetMetal;
        }
      }

      const puddleVisible = this.roadWetness > 0.05;
      this.puddleMat.opacity = puddleVisible ? Math.min(0.68, this.roadWetness * 0.72) : 0;
      for (const pud of this.puddlePool) {
        pud.mesh.visible = puddleVisible;
      }
    }

    // Snowfall ground frosting across city & pine foothills
    if (Math.abs(this.snowLevel - this.lastSnowTint) > 0.06) {
      this.lastSnowTint = this.snowLevel;
      const colAttr = this.terrainGeo.attributes.color as THREE.BufferAttribute;
      const posAttr = this.terrainGeo.attributes.position as THREE.BufferAttribute;
      const arr = colAttr.array as Float32Array;
      for (let i = 0; i < posAttr.count; i++) {
        const y = posAttr.getY(i);
        const idx = i * 3;
        if (y < 0.25) continue;
        const snowR = 0.93;
        const snowG = 0.96;
        const snowB = 0.99;
        const t = this.snowLevel * 0.85;
        arr[idx] = this.terrainBaseColors[idx] * (1 - t) + snowR * t;
        arr[idx + 1] = this.terrainBaseColors[idx + 1] * (1 - t) + snowG * t;
        arr[idx + 2] = this.terrainBaseColors[idx + 2] * (1 - t) + snowB * t;
      }
      colAttr.needsUpdate = true;
    }

    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;

    if (this.weather === 'rain') {
      this.rainLines.visible = true;
      const arr = this.rainPositions;
      const count = arr.length / 6;
      for (let i = 0; i < count; i++) {
        const seedA = ((i * 73.13) % 44) - 22;
        const seedB = ((i * 31.71) % 44) - 22;
        const fall = (this.elapsed * 26 + i * 3.7) % 28;
        const rx = cx + seedA;
        const ry = cy + 16 - fall;
        const rz = cz + seedB;
        arr[i * 6] = rx;
        arr[i * 6 + 1] = ry;
        arr[i * 6 + 2] = rz;
        arr[i * 6 + 3] = rx - 0.18;
        arr[i * 6 + 4] = ry - 1.15;
        arr[i * 6 + 5] = rz - 0.1;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.triggerLightning();
        this.lightningTimer = 4.5 + Math.random() * 6.5;
      }
    } else {
      this.rainLines.visible = false;
    }

    // Falling snow particles during Snow weather OR near the high alpine Ski Summit!
    const nearAlpinePeak = Math.hypot(cx - GONDOLA_SUMMIT.x, cz - GONDOLA_SUMMIT.z) < 220;
    if (this.weather === 'snow' || nearAlpinePeak) {
      this.snowPoints.visible = true;
      const arr = this.snowPositions;
      const count = arr.length / 3;
      for (let i = 0; i < count; i++) {
        const sx = cx + ((i * 67.31) % 52) - 26 + Math.sin(this.elapsed * 1.4 + i) * 1.4;
        const fall = (this.elapsed * 5.2 + i * 2.9) % 26;
        const sy = cy + 14 - fall;
        const sz = cz + ((i * 41.89) % 52) - 26 + Math.cos(this.elapsed * 1.1 + i) * 1.4;
        arr[i * 3] = sx;
        arr[i * 3 + 1] = sy;
        arr[i * 3 + 2] = sz;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    } else {
      this.snowPoints.visible = false;
    }
  }

  private spawnTracer(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colorHex: string): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x0, y0, z0),
      new THREE.Vector3(x1, y1, z1),
    ]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 }));
    this.scene.add(line);
    this.tracers.push({ line, age: 0, maxAge: 0.15 });
  }

  private updateTracers(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age >= tr.maxAge) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
  }

  private updateRocketsAndExplosions(dt: number): void {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.mesh.position.set(r.x, r.y, r.z);

      let detonate = r.age > 3.2 || r.y <= surfaceHeightAt(r.x, r.z, this.getActiveCollisionWorld().bridges) + 0.3;
      if (!detonate && this.heliActive && Math.hypot(this.heliX - r.x, this.heliY - r.y, this.heliZ - r.z) < 4.5) {
        detonate = true;
      }
      if (!detonate) {
        for (const v of this.vehicles) {
          if (Math.hypot(v.x - r.x, v.z - r.z) < v.radius + 0.8 && Math.abs(v.y + 1.0 - r.y) < 2.2) {
            detonate = true;
            break;
          }
        }
      }
      if (!detonate && this.mpClient) {
        for (const rp of this.remotePlayers.values()) {
          const rad = rp.state.inVehicle ? 2.6 : 1.3;
          if (Math.hypot(rp.renderX - r.x, rp.renderY + 1.0 - r.y, rp.renderZ - r.z) < rad) {
            detonate = true;
            break;
          }
        }
      }
      if (detonate) {
        this.scene.remove(r.mesh);
        this.rockets.splice(i, 1);
        this.spawnExplosion(r.x, r.y, r.z, 11);
        if (this.mpClient) {
          if (!this.mpPvpEnabled) {
            for (const rp of this.remotePlayers.values()) {
              if (Math.hypot(rp.renderX - r.x, rp.renderY + 1.0 - r.y, rp.renderZ - r.z) < 9.5) {
                this.setBanner('🛡️ PvP ist vom Host deaktiviert');
                break;
              }
            }
          }
          this.mpClient.sendShoot({
            originX: r.x,
            originY: r.y,
            originZ: r.z,
            dirX: 0,
            dirY: 1,
            dirZ: 0,
            weapon: 'rpg',
            damage: 90,
            range: 2,
            splashRadius: 9.5,
          });
        }
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      if (ex.age >= ex.maxAge) {
        this.scene.remove(ex.mesh);
        ex.mesh.geometry.dispose();
        ex.mat.dispose();
        this.explosions.splice(i, 1);
      } else {
        const t = ex.age / ex.maxAge;
        ex.mesh.scale.setScalar(1 + t * 8.5);
        ex.mat.opacity = (1 - t) * 0.9;
      }
    }
  }

  public fireActiveWeapon(): void {
    if (this.activeVehicle || this.isSwimming || this.gameState !== 'playing') return;
    const now = performance.now();

    // Unarmed Fists or Knife Melee
    if (this.activeWeapon === 'unarmed' || this.activeWeapon === 'knife') {
      const cooldown = this.activeWeapon === 'knife' ? 280 : 340;
      if (now - this.lastFireMs < cooldown) return;
      this.lastFireMs = now;
      this.meleeAnimTimer = 0.25;
      this.audio.playPunch();

      const reach = this.activeWeapon === 'knife' ? 3.2 : 2.5;
      const dmg = this.activeWeapon === 'knife' ? 45 : 24;
      const fx = Math.sin(this.playerYaw);
      const fz = Math.cos(this.playerYaw);

      for (const ped of this.pedestrians) {
        if (ped.hp <= 0) continue;
        const d = Math.hypot(ped.x - (this.playerX + fx * 1.1), ped.z - (this.playerZ + fz * 1.1));
        if (d < reach) {
          ped.hp -= dmg;
          ped.knockdownTimer = 0.55;
          ped.vx = fx * 6;
          ped.vz = fz * 6;
          if (ped.role === 'gang') ped.hostile = true;
          this.addWantedHeat(ped.role === 'police' || ped.role === 'swat' ? 14 : 6);
        }
      }

      if (this.mpClient) {
        let nearPeer = false;
        let aimX = fx;
        let aimZ = fz;
        let bestPeerDist = reach + 1.6;
        for (const rp of this.remotePlayers.values()) {
          const dx = rp.renderX - this.playerX;
          const dz = rp.renderZ - this.playerZ;
          const d = Math.hypot(dx, dz);
          if (d < bestPeerDist && Math.abs(rp.renderY - this.playerY) < 3.0) {
            bestPeerDist = d;
            nearPeer = true;
            if (d > 0.05) {
              aimX = dx / d;
              aimZ = dz / d;
            }
          }
        }
        if (nearPeer && !this.mpPvpEnabled) {
          this.setBanner('🛡️ PvP ist vom Host deaktiviert');
        }
        this.mpClient.sendShoot({
          originX: this.playerX,
          originY: this.playerY + 1.0,
          originZ: this.playerZ,
          dirX: aimX,
          dirY: 0,
          dirZ: aimZ,
          weapon: this.activeWeapon,
          damage: dmg,
          range: reach + 1.4,
        });
      }
      this.emitHud();
      return;
    }

    const spec = WEAPON_CATALOG[this.activeWeapon];
    if (now - this.lastFireMs < spec.fireRateMs) return;
    if (this.ammo[this.activeWeapon] <= 0) {
      this.setBanner('Out of ammo! Visit Vice Armory Gun Shop.');
      return;
    }
    this.lastFireMs = now;
    this.ammo[this.activeWeapon]--;
    this.audio.playGunshot(spec.id as 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rpg');

    const ox = this.playerX;
    const oy = this.playerY + 1.45;
    const oz = this.playerZ;
    const aimDir = new THREE.Vector3();
    this.camera.getWorldDirection(aimDir);

    if (spec.id === 'rpg') {
      const rMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshBasicMaterial({ color: '#fb923c' }),
      );
      rMesh.position.set(ox, oy, oz);
      this.scene.add(rMesh);
      this.rockets.push({
        mesh: rMesh,
        x: ox,
        y: oy,
        z: oz,
        vx: aimDir.x * 58,
        vy: aimDir.y * 58,
        vz: aimDir.z * 58,
        age: 0,
      });
      this.emitHud();
      return;
    }

    for (let p = 0; p < spec.pellets; p++) {
      const dx = aimDir.x + (Math.random() - 0.5) * spec.spread;
      const dy = aimDir.y + (Math.random() - 0.5) * spec.spread * 0.5;
      const dz = aimDir.z + (Math.random() - 0.5) * spec.spread;
      const len = Math.hypot(dx, dy, dz);
      const ndx = dx / len;
      const ndy = dy / len;
      const ndz = dz / len;

      let bestDist = spec.range;
      let hitTarget: { type: 'heli' | 'ped' | 'veh' | 'prop' | 'remote'; ref?: ActivePedestrian | ActiveVehicle | ActiveProp } | null = null;

      if (this.heliActive && this.heliHp > 0) {
        const dHeli = intersectRaySphere(ox, oy, oz, ndx, ndy, ndz, this.heliX, this.heliY + 1.4, this.heliZ, 4.2, bestDist);
        if (dHeli !== null && dHeli < bestDist) {
          bestDist = dHeli;
          hitTarget = { type: 'heli' };
        }
      }

      if (this.mpClient) {
        for (const rp of this.remotePlayers.values()) {
          if (rp.state.health <= 0) continue;
          const rad = rp.state.inVehicle ? (rp.state.vehicleKind === 'helicopter' ? 3.2 : 2.15) : 1.05;
          const dRemote = intersectRaySphere(ox, oy, oz, ndx, ndy, ndz, rp.renderX, rp.renderY + 1.0, rp.renderZ, rad, bestDist);
          if (dRemote !== null && dRemote < bestDist) {
            bestDist = dRemote;
            hitTarget = { type: 'remote' };
          }
        }
      }

      for (const ped of this.pedestrians) {
        if (ped.hp <= 0) continue;
        const dPed = intersectRaySphere(ox, oy, oz, ndx, ndy, ndz, ped.x, ped.y + 1.0, ped.z, 0.8, bestDist);
        if (dPed !== null && dPed < bestDist) {
          bestDist = dPed;
          hitTarget = { type: 'ped', ref: ped };
        }
      }

      for (const veh of this.vehicles) {
        const dVeh = intersectRaySphere(ox, oy, oz, ndx, ndy, ndz, veh.x, veh.y + 1.0, veh.z, veh.radius, bestDist);
        if (dVeh !== null && dVeh < bestDist) {
          bestDist = dVeh;
          hitTarget = { type: 'veh', ref: veh };
        }
      }

      for (const prop of this.props) {
        const dProp = intersectRaySphere(ox, oy, oz, ndx, ndy, ndz, prop.x, prop.y + 0.5, prop.z, prop.radius + 0.25, bestDist);
        if (dProp !== null && dProp < bestDist) {
          bestDist = dProp;
          hitTarget = { type: 'prop', ref: prop };
        }
      }

      this.spawnTracer(ox, oy, oz, ox + ndx * bestDist, oy + ndy * bestDist, oz + ndz * bestDist, '#fde047');

      if (hitTarget?.type === 'remote' && this.mpClient && !this.mpPvpEnabled) {
        this.setBanner('🛡️ PvP ist vom Host deaktiviert');
      }

      if (this.mpClient && p === 0) {
        this.mpClient.sendShoot({
          originX: ox,
          originY: oy,
          originZ: oz,
          dirX: ndx,
          dirY: ndy,
          dirZ: ndz,
          weapon: this.activeWeapon,
          damage: spec.id === 'shotgun' ? 68 : spec.damage,
          range: spec.range,
        });
      }

      if (hitTarget?.type === 'heli') {
        this.heliHp = Math.max(0, this.heliHp - spec.damage);
        if (this.heliHp <= 0) this.destroyHelicopter();
      } else if (hitTarget?.type === 'ped' && hitTarget.ref) {
        const ped = hitTarget.ref as ActivePedestrian;
        ped.hp -= spec.damage;
        ped.knockdownTimer = 0.28;
        ped.vx = ndx * 5;
        ped.vz = ndz * 5;
        if (ped.role === 'gang') ped.hostile = true;
        this.addWantedHeat(ped.role === 'swat' || ped.role === 'police' ? 12 : 8);
        if (ped.hp <= 0 && ped.role === 'swat' && this.activeQuest?.goalType === 'survive_swat') {
          this.advanceQuest(1);
        }
      } else if (hitTarget?.type === 'veh' && hitTarget.ref) {
        const veh = hitTarget.ref as ActiveVehicle;
        veh.hp -= spec.damage;
        if (veh.hp <= 0) {
          if (veh.kind === 'swat' && this.activeQuest?.goalType === 'survive_swat') this.advanceQuest(1);
          this.explodeVehicle(veh, 'Vehicle Destroyed');
        }
      } else if (hitTarget?.type === 'prop' && hitTarget.ref) {
        const pr = hitTarget.ref as ActiveProp;
        pr.vx += ndx * 9;
        pr.vz += ndz * 9;
        pr.spin += 10;
      }
    }
    this.emitHud();
  }

  private destroyHelicopter(): void {
    this.heliActive = false;
    this.heliRig.group.visible = false;
    this.money += 15000;
    this.spawnExplosion(this.heliX, this.heliY, this.heliZ, 6);
    this.setBanner('VCPD CHOPPER DESTROYED! +$15,000');
    if (this.activeQuest?.goalType === 'takedown_heli') this.advanceQuest(1);
  }

  private syncAtmosphere(dt = 0): void {
    const atm = computeAtmosphereState(this.hour, this.weather);
    const sunDist = 180;
    const elev = Math.max(0.14, atm.sunElevation);
    const sx = Math.cos(atm.sunAzimuth) * Math.cos(elev) * sunDist;
    const sy = Math.sin(elev) * sunDist;
    const sz = Math.sin(atm.sunAzimuth) * Math.cos(elev) * sunDist;

    const focusX = this.camera.position.x;
    const focusZ = this.camera.position.z;
    if (this.skyMesh) {
      this.skyMesh.position.copy(this.camera.position);
    }
    this.sunLight.position.set(focusX + sx, sy, focusZ + sz);
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.color.set(atm.sunColor);
    this.sunLight.intensity = atm.sunIntensity + this.lightningFlash * 1.45;

    this.hemiLight.color.set(atm.hemiSkyColor);
    if (!this.scene.environment) {
      this.tmpHemiHorizon.set(atm.skyHorizonColor);
      this.hemiLight.color.lerp(this.tmpHemiHorizon, 0.34);
    }
    this.hemiLight.groundColor.set(atm.hemiGroundColor);
    const noIblFill = this.scene.environment ? 0 : 0.36 * (1 - atm.nightFactor * 0.65);
    this.hemiLight.intensity = atm.hemiIntensity + noIblFill + this.lightningFlash * 0.55;

    if (this.scene.environment) {
      this.scene.environmentIntensity = Math.max(0.18, 0.48 - atm.nightFactor * 0.32 + this.lightningFlash * 0.25);
    }
    this.renderer.toneMappingExposure = atm.exposure + this.lightningFlash * 0.14;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(atm.fogColor);
      this.scene.fog.density = atm.fogDensity;
    }

    this.tmpSunDir.set(sx, sy, sz).normalize();
    this.oceanMat.uniforms.uSunDir.value.copy(this.tmpSunDir);
    this.oceanMat.uniforms.uSunColor.value.set(atm.sunColor);
    this.oceanMat.uniforms.uSkyTop.value.set(atm.skyTopColor);
    this.oceanMat.uniforms.uSkyHorizon.value.set(atm.skyHorizonColor);
    this.oceanMat.uniforms.uFogColor.value.set(atm.fogColor);
    this.oceanMat.uniforms.uFogDensity.value = atm.fogDensity;
    this.oceanMat.uniforms.uNightFactor.value = atm.nightFactor;
    this.oceanMat.uniforms.uLightning.value = this.lightningFlash;

    this.skyMat.uniforms.uSunDir.value.copy(this.tmpSunDir);
    this.skyMat.uniforms.uSunColor.value.set(atm.sunColor);
    this.skyMat.uniforms.uSkyTop.value.set(atm.skyTopColor);
    this.skyMat.uniforms.uSkyHorizon.value.set(atm.skyHorizonColor);
    this.skyMat.uniforms.uNightFactor.value = atm.nightFactor;
    this.skyMat.uniforms.uLightning.value = this.lightningFlash;

    this.cloudMat.color.set(atm.skyHorizonColor).lerp(this.tmpCloudSlate, this.weather === 'rain' ? 0.15 : 0.52);

    this.nightWindowMat.emissiveIntensity = 0.16 + atm.lampIntensity * 1.1;
    this.neonAccentMat.emissiveIntensity = 0.5 + atm.lampIntensity * 1.3;
    this.brightBulbMat.emissiveIntensity = 0.2 + atm.lampIntensity * 2.0;
    this.dimBulbMat.emissiveIntensity = 0.12 + atm.lampIntensity * 0.8;

    if (Math.abs(atm.lampIntensity - this.lastLampIntensity) > 0.015) {
      this.lastLampIntensity = atm.lampIntensity;
      const headVal = 0.35 + atm.lampIntensity * 1.6;
      for (const v of this.vehicles) v.rig.headlightMat.emissiveIntensity = headVal;
    }

    if (this.quality === 'performance' || this.isSoftwareGl || atm.lampIntensity <= 0.1) {
      for (const light of this.pooledStreetLights) light.intensity = 0;
      return;
    }

    this.lampSortAccum += dt;
    if (this.lampSortAccum >= 0.35) {
      this.lampSortAccum = 0;
      const px = this.activeVehicle ? this.activeVehicle.x : this.playerX;
      const pz = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
      const allLamps = [...this.world.lamps];
      for (const chunk of this.loadedTownChunks.values()) {
        allLamps.push(...chunk.spec.lamps);
      }
      const sorted = allLamps
        .map((lamp) => ({ lamp, d2: (lamp.x - px) ** 2 + (lamp.z - pz) ** 2 }))
        .sort((a, b) => a.d2 - b.d2);
      const maxLights = this.quality === 'ultra4k' ? 4 : 3;
      for (let i = 0; i < this.pooledStreetLights.length; i++) {
        const light = this.pooledStreetLights[i];
        const entry = i < maxLights ? sorted[i] : undefined;
        if (entry) {
          light.position.set(entry.lamp.x, entry.lamp.y + 5.7, entry.lamp.z);
          light.color.set(entry.lamp.bulbColor);
          light.intensity = atm.lampIntensity * (entry.lamp.isDimStreet ? 7.5 : 18.0);
        } else light.intensity = 0;
      }
    }
  }

  private findNearestVehicle(): ActiveVehicle | null {
    let best: ActiveVehicle | null = null;
    let bestDist = 7.4;
    for (const v of this.vehicles) {
      if (v.exploded) continue;
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  private findNearestStation(): InteractiveStation | null {
    if (this.activeVehicle) return null;
    if (this.ridingGondola) {
      return {
        id: 'st-gondola-exit',
        kind: 'gondola_exit',
        label: 'Riding Gondola Cabin · Press [E] or [F] to Exit',
        x: this.playerX,
        y: this.playerY,
        z: this.playerZ,
        buildingId: 'gondola-cabin',
        cooldownSec: 0,
      };
    }

    let best: InteractiveStation | null = null;
    let bestDist = 4.6;
    const allBuildings = [...this.world.buildings];
    for (const chunk of this.loadedTownChunks.values()) {
      allBuildings.push(...chunk.spec.buildings);
    }
    for (const b of allBuildings) {
      for (const st of b.stations) {
        const cd = this.stationCooldowns.get(st.id) ?? 0;
        if (cd > 0) continue;
        const d = Math.hypot(st.x - this.playerX, st.z - this.playerZ);
        if (d < bestDist) {
          bestDist = d;
          best = st;
        }
      }
    }

    // Check directly near any moving Gondola cabin first!
    for (let i = 0; i < this.gondolaRig.cabins.length; i++) {
      const cabPos = this.gondolaRig.cabins[i].group.position;
      const d = Math.hypot(cabPos.x - this.playerX, cabPos.z - this.playerZ);
      const dy = Math.abs((cabPos.y - 3.6) - this.playerY);
      if (d < 6.8 && dy < 4.5 && d < bestDist + 2.5) {
        bestDist = d;
        best = {
          id: `st-gondola-cabin-${i}`,
          kind: 'gondola_board',
          label: 'Press [E] or [F] to Enter Gondola Cabin',
          x: cabPos.x,
          y: cabPos.y - 3.6,
          z: cabPos.z,
          buildingId: 'gondola-cabin',
          cooldownSec: 0,
        };
      }
    }

    for (const st of this.gondolaStations) {
      const d = Math.hypot(st.x - this.playerX, st.z - this.playerZ);
      if (d < 8.5 && d < bestDist + 4.0) {
        bestDist = d;
        best = st;
      }
    }
    return best;
  }

  public interactNearest(): void {
    const station = this.findNearestStation();
    if (station) this.interactWithStation(station);
  }

  private boardGondolaCabin(preferStation?: 'base' | 'summit'): void {
    if (this.activeVehicle || this.ridingGondola) return;
    if (this.wearingSkis) {
      this.wearingSkis = false;
      this.playerRig.setSkis?.(false);
    }
    const gon = this.world.gondola;
    const basePt = { x: gon.baseX, y: gon.baseY, z: gon.baseZ };
    const summitPt = { x: gon.summitX, y: gon.summitY, z: gon.summitZ };
    const total = this.gondolaRig.cabins.length;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < total; i++) {
      const p = computeGondolaPose({
        loopPhase: this.gondolaLoopPhase,
        cabinIndex: i,
        totalCabins: total,
        base: basePt,
        summit: summitPt,
        liftHeight: gon.cableLiftHeight,
      });
      const d = Math.hypot(p.x - this.playerX, p.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    // If boarding from a station platform while nearest cabin is slightly away, phase-align cleanly to dock
    if (bestDist > 11 && preferStation) {
      const targetU = preferStation === 'base' ? 0.015 : 0.515;
      this.gondolaLoopPhase = ((targetU - bestIdx / total) % 1 + 1) % 1;
      this.gondolaRig.updateLoop(this.gondolaLoopPhase);
    }

    const chosenPose = computeGondolaPose({
      loopPhase: this.gondolaLoopPhase,
      cabinIndex: bestIdx,
      totalCabins: total,
      base: basePt,
      summit: summitPt,
      liftHeight: gon.cableLiftHeight,
    });

    this.riddenCabinIndex = bestIdx;
    this.ridingGondola = true;
    this.isSwimming = false;
    this.gondolaRideTarget = preferStation
      ? preferStation === 'base'
        ? 'summit'
        : 'base'
      : chosenPose.goingUp
        ? 'summit'
        : 'base';
    this.setBanner(
      this.gondolaRideTarget === 'summit'
        ? 'Entered Gondola Cabin UP to Ski Summit · [E]/[F] Exit'
        : 'Entered Gondola Cabin DOWN to Alpine Base · [E]/[F] Exit',
    );
    this.audio.playClick();
    this.audio.speak(
      this.gondolaRideTarget === 'summit'
        ? 'Entered gondola cabin going up to the ski summit'
        : 'Entered gondola cabin going down to base',
      { priority: 'high' },
    );
    this.emitHud();
  }

  private exitGondola(arrivedStation?: 'base' | 'summit'): void {
    if (!this.ridingGondola) return;
    const gon = this.world.gondola;
    const basePt = { x: gon.baseX, y: gon.baseY, z: gon.baseZ };
    const summitPt = { x: gon.summitX, y: gon.summitY, z: gon.summitZ };
    const pose =
      this.riddenCabinIndex !== null
        ? computeGondolaPose({
            loopPhase: this.gondolaLoopPhase,
            cabinIndex: this.riddenCabinIndex,
            totalCabins: this.gondolaRig.cabins.length,
            base: basePt,
            summit: summitPt,
            liftHeight: gon.cableLiftHeight,
          })
        : null;

    this.ridingGondola = false;
    this.riddenCabinIndex = null;

    const atStation = arrivedStation ?? pose?.inStation ?? null;
    if (atStation === 'summit') {
      this.playerX = gon.summitX + 3.6;
      this.playerZ = gon.summitZ;
      this.playerY = gon.summitY + 2.05;
      this.setBanner('Arrived at Mount Leonida Ski Summit! Press [K] for Skis');
      this.audio.speak('Arrived at Ski Summit. Press K to put on skis.', { priority: 'high' });
    } else if (atStation === 'base') {
      this.playerX = gon.baseX + 3.6;
      this.playerZ = gon.baseZ;
      this.playerY = gon.baseY + 2.05;
      this.setBanner('Stepped off at Alpine Base Station');
      this.audio.speak('Stepped off at Alpine Base Station', { priority: 'normal' });
    } else {
      this.playerY = groundHeightAt(this.playerX, this.playerZ);
      this.setBanner('Jumped from Gondola onto Mount Leonida Slope!');
    }
    this.playerVy = 0;
    this.onGround = true;
    this.playerRig.bodyPivot.rotation.set(0, 0, 0);
    this.playerRig.leftLeg.rotation.x = 0;
    this.playerRig.rightLeg.rotation.x = 0;
    this.audio.playClick();
    this.emitHud();
  }

  public interactWithStation(st: InteractiveStation): void {
    this.audio.init();
    if (st.kind === 'gondola_exit') {
      this.exitGondola();
      return;
    }
    if (st.kind === 'gondola_board') {
      const prefer = st.id.includes('base') ? 'base' : st.id.includes('summit') ? 'summit' : undefined;
      this.boardGondolaCabin(prefer);
      return;
    }
    if (st.kind === 'ski_rack') {
      this.toggleSkis();
      return;
    }
    if (st.kind === 'gun_counter') {
      this.audio.playClick();
      this.audio.speak('Welcome to the armory. Pick your gear.', { priority: 'normal' });
      this.onOpenGunShop();
      return;
    }
    if (st.kind === 'bank_atm') {
      this.stationCooldowns.set(st.id, st.cooldownSec || 35);
      this.money += 3500;
      this.addWantedHeat(14);
      this.audio.playCash();
      this.setBanner('ATM Hacked! +$3,500 · Wanted Level Increased');
      this.audio.speak('ATM hacked. Three thousand five hundred dollars acquired.', { priority: 'high' });
      if (this.activeQuest?.goalType === 'rob_atms') this.advanceQuest(1);
    } else if (st.kind === 'bank_vault') {
      this.stationCooldowns.set(st.id, st.cooldownSec || 60);
      this.bankVaultOpen = true;
      this.money += 45000;
      this.addWantedHeat(70);
      this.audio.playAlarm();
      this.audio.playCash();
      this.startSeekChase();
      this.setBanner('VAULT CRACKED! +$45,000 · SEEK CHASE ACTIVE — RUN TO PIER!');
      this.audio.speak('Vault cracked! Run! Follow the glowing cyan arrows to Starfish Pier boat before SWAT catches you!', {
        priority: 'high',
      });
      if (this.activeQuest?.goalType === 'rob_bank_vault') this.advanceQuest(1);
    } else if (st.kind === 'market_fruit') {
      if (this.money >= 25) {
        this.stationCooldowns.set(st.id, st.cooldownSec || 4);
        this.money -= 25;
        this.health = Math.min(100, this.health + 40);
        this.audio.playCash();
        this.setBanner('Fresh Coastal Fruit Eaten! +40 HP');
        this.audio.speak('Fresh fruit eaten. Health restored.', { priority: 'normal' });
      }
    } else if (st.kind === 'punsch_counter') {
      if (this.money >= 15) {
        this.stationCooldowns.set(st.id, st.cooldownSec || 3);
        this.money -= 15;
        this.health = Math.min(100, this.health + 50);
        this.stamina = 100;
        this.audio.playCash();
        this.setBanner('Hot Alpine Punsch! +50 HP · +100% Stamina');
        this.audio.speak('Warm alpine punsch enjoyed. Health and stamina restored.', { priority: 'normal' });
      } else {
        this.setBanner('Need $15 for Hot Alpine Punsch');
      }
    } else if (st.kind === 'market_register') {
      this.stationCooldowns.set(st.id, st.cooldownSec || 40);
      this.money += 2200;
      this.addWantedHeat(22);
      this.audio.playAlarm();
      this.setBanner('Market Register Robbed! +$2,200 · 2★ Heat!');
      this.audio.speak('Market register robbed. Two thousand two hundred dollars.', { priority: 'high' });
      if (this.activeQuest?.goalType === 'rob_market_lkw' && this.questProgress === 0) {
        this.advanceQuest(1);
      }
    }
    this.emitHud();
  }

  public buyWeaponOrArmor(item: Exclude<WeaponId, 'unarmed'> | 'armor'): boolean {
    this.audio.init();
    if (item === 'armor') {
      if (this.money < 600) return false;
      this.money -= 600;
      this.armor = 100;
      this.audio.playCash();
      this.setBanner('Heavy Tactical Body Armor Equipped (+100 Armor)');
      this.audio.speak('Heavy tactical armor equipped.', { priority: 'normal' });
      this.emitHud();
      return true;
    }
    const spec = WEAPON_CATALOG[item];
    if (this.money < spec.price) return false;
    this.money -= spec.price;
    if (!this.ownedWeapons.includes(item)) this.ownedWeapons.push(item);
    this.ammo[item] += spec.magSize;
    this.selectWeapon(item);
    this.audio.playCash();
    this.setBanner(`Purchased ${spec.name}!`);
    this.audio.speak(`Purchased ${spec.name}`, { priority: 'normal' });
    this.emitHud();
    return true;
  }

  public toggleWeaponWheel(): void {
    this.weaponWheelOpen = !this.weaponWheelOpen;
    this.emitHud();
  }

  public selectWeapon(w: WeaponId): void {
    if (!this.ownedWeapons.includes(w)) return;
    this.activeWeapon = w;
    this.weaponWheelOpen = false;
    this.playerRig.setWeapon?.(w);
    const label = w === 'unarmed' ? 'Unarmed fists' : WEAPON_CATALOG[w].name;
    this.audio.speak(`Equipped ${label}`, { priority: 'low' });
    this.emitHud();
  }

  public toggleSkis(): void {
    if (this.activeVehicle || this.isSwimming) return;
    this.wearingSkis = !this.wearingSkis;
    this.skiVx = 0;
    this.skiVz = 0;
    this.playerRig.setSkis?.(this.wearingSkis);
    this.setBanner(this.wearingSkis ? 'Alpine Carving Skis Equipped! Shred downhill' : 'Skis Removed');
    this.audio.speak(this.wearingSkis ? 'Alpine skis equipped' : 'Skis removed', { priority: 'normal' });
    this.emitHud();
  }

  public teleportToSkiResort(): void {
    this.audio.init();
    this.activeVehicle = null;
    this.ridingGondola = false;
    this.isSwimming = false;
    this.playerX = -282;
    this.playerZ = -164;
    this.playerY = groundHeightAt(this.playerX, this.playerZ);
    this.playerVy = 0;
    this.onGround = true;
    this.playerYaw = Math.atan2(GONDOLA_BASE.x - this.playerX, GONDOLA_BASE.z - this.playerZ);
    this.camYaw = this.playerYaw + Math.PI;
    this.camPitch = 0.18;
    this.playerRig.group.visible = true;
    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.group.rotation.y = this.playerYaw;
    this.activeGps = this.world.gpsTargets.find((t) => t.id === 'gondola') ?? this.activeGps;
    this.setBanner('Monte Leonida Ski Resort! Press [K] for Skis or [E] for Gondola');
    this.audio.speak('Welcome to Monte Leonida Ski Resort. Press K to equip skis or E to ride the gondola.', { priority: 'high' });
    this.emitHud();
  }

  private startSeekChase(): void {
    this.cleanupSeekChase();
    this.seekChaseActive = true;
    this.seekChasePhase = 'alarm';
    this.seekChaseTimer = 42.0;
    this.seekTackleCooldown = 0.6;
    this.cameraTrauma = 0.72;

    const group = new THREE.Group();
    this.seekGroup = group;
    this.scene.add(group);

    const waypoints: Array<[number, number]> = [
      [66, 35],
      [76, 37],
      [90, 42],
      [106, 42],
      [124, 42],
      [138, 42],
    ];
    for (let i = 0; i < waypoints.length; i++) {
      const [wx, wz] = waypoints[i];
      const [nx, nz] = i < waypoints.length - 1 ? waypoints[i + 1] : [this.seekEscapeTarget.x, this.seekEscapeTarget.z];
      const yaw = Math.atan2(nx - wx, nz - wz);
      const wy = wx > 94 ? 2.02 : groundHeightAt(wx, wz);
      const arrow = buildSeekGuideArrow(wx, wy, wz, yaw);
      group.add(arrow);
      this.seekArrows.push(arrow);
      this.seekArrowBaseY.push(wy);
    }

    const barricadeSpots: Array<[number, number, number]> = [
      [76, 37, Math.PI / 2],
      [94, 42, Math.PI / 2],
      [114, 42, Math.PI / 2],
      [130, 42, Math.PI / 2],
    ];
    for (const [bx, bz, byaw] of barricadeSpots) {
      const by = bx > 94 ? 2.02 : groundHeightAt(bx, bz);
      group.add(buildSeekBarricade(bx, by, bz, byaw));
      this.seekBarricades.push({ x: bx, z: bz, yaw: byaw });
    }

    const beaconMat = new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    });
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 6.5, 18, 1, true), beaconMat);
    beacon.position.set(this.seekEscapeTarget.x, 5.1, this.seekEscapeTarget.z);
    group.add(beacon);
    this.seekBeaconMesh = beacon;

    const chaserSpawns: Array<[number, number]> = [
      [48, 32],
      [48, 38],
      [52, 29],
    ];
    for (let idx = 0; idx < chaserSpawns.length; idx++) {
      const [cx, cz] = chaserSpawns[idx];
      const cy = groundHeightAt(cx, cz);
      const rig = buildHumanGroup({
        role: 'swat',
        isSeekChaser: true,
        shirtColor: '#111827',
        pantsColor: '#0f172a',
        skinTone: '#e0ac84',
        hairColor: '#18181b',
        hasHat: true,
      });
      rig.group.position.set(cx, cy, cz);
      this.scene.add(rig.group);
      const chaser: ActivePedestrian = {
        id: `seek-swat-${Date.now()}-${idx}`,
        role: 'swat',
        rig,
        x: cx,
        y: cy,
        z: cz,
        vx: 0,
        vz: 0,
        yaw: Math.PI / 2,
        speed: 10.4,
        walkPhase: idx * 1.4,
        originX: cx,
        originZ: cz,
        patrolAxis: 'x',
        hp: 150,
        knockdownTimer: 0,
        staggerTimer: 0,
        hostile: true,
        fireCooldown: 0.9,
        droppedLoot: false,
        isSeekChaser: true,
      };
      this.pedestrians.push(chaser);
      this.seekChasers.push(chaser);
    }

    this.activeGps = this.world.gpsTargets.find((t) => t.id === 'pier') ?? this.activeGps;
  }

  private updateSeekChase(dt: number): void {
    if (!this.seekChaseActive) return;

    this.seekChaseTimer -= dt;
    this.seekChasePhase = this.seekChaseTimer > 40.4 ? 'alarm' : 'running';
    this.seekTackleCooldown = Math.max(0, this.seekTackleCooldown - dt);

    for (let i = 0; i < this.seekArrows.length; i++) {
      this.seekArrows[i].position.y = this.seekArrowBaseY[i] + 1.65 + Math.sin(this.elapsed * 6.5 + i * 0.7) * 0.28;
    }
    if (this.seekBeaconMesh) {
      this.seekBeaconMesh.rotation.y += dt * 2.2;
      const pulse = 0.92 + Math.sin(this.elapsed * 5.0) * 0.1;
      this.seekBeaconMesh.scale.set(pulse, 1, pulse);
    }

    const px = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const pz = this.activeVehicle ? this.activeVehicle.z : this.playerZ;

    // Barricade hurdle collision when running on foot without jumping!
    if (!this.activeVehicle && !this.isSwimming && this.staggerTimer <= 0) {
      const floorY = px > 94 ? 2.02 : groundHeightAt(px, pz);
      if (this.playerY < floorY + 0.65) {
        for (const bar of this.seekBarricades) {
          if (Math.abs(px - bar.x) < 0.75 && Math.abs(pz - bar.z) < 2.2) {
            this.staggerTimer = 0.28;
            this.playerX -= Math.sign(px - bar.x || 1) * 0.55;
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
            this.setBanner('Jump [Space] over Police Barricades!');
            break;
          }
        }
      }
    }

    // Crimson-visored Seek SWAT chasers sprint relentlessly behind the player!
    const colWorld = this.getActiveCollisionWorld();
    for (const ch of this.seekChasers) {
      if (ch.hp <= 0 || ch.knockdownTimer > 0 || ch.staggerTimer > 0) continue;
      const dx = px - ch.x;
      const dz = pz - ch.z;
      const dist = Math.hypot(dx, dz);
      ch.yaw = Math.atan2(dx, dz);
      if (dist > 1.5) {
        const step = 10.3 * dt;
        const res = resolveWorldCollision(
          ch.x + Math.sin(ch.yaw) * step,
          ch.z + Math.cos(ch.yaw) * step,
          0.45,
          colWorld,
          false,
          false,
        );
        ch.x = res.x;
        ch.z = res.z;
        ch.y = ch.x > 94 ? 2.02 : groundHeightAt(ch.x, ch.z);
        ch.walkPhase += dt * 15;
        ch.rig.group.position.set(ch.x, ch.y, ch.z);
        ch.rig.group.rotation.set(0, ch.yaw, 0);
        const swing = Math.sin(ch.walkPhase) * 0.78;
        ch.rig.leftLeg.rotation.x = swing;
        ch.rig.rightLeg.rotation.x = -swing;
        ch.rig.leftArm.rotation.x = -swing * 0.85;
      }

      if (dist < 2.35 && this.seekTackleCooldown <= 0) {
        this.seekTackleCooldown = 1.6;
        this.staggerTimer = 0.35;
        this.cameraTrauma = 0.7;
        this.audio.playCrash(0.55);
        this.damagePlayer(22, 'Tackled by VCPD Seek Squad');
      }
    }

    const distToEscape = Math.hypot(px - this.seekEscapeTarget.x, pz - this.seekEscapeTarget.z);
    if (distToEscape < 6.8) {
      this.seekChasePhase = 'escaped';
      this.cleanupSeekChase();
      this.money += 15000;
      this.wantedHeat = Math.max(0, this.wantedHeat - 35);
      this.wantedStars = computeWantedStars(this.wantedHeat);
      this.missionPassedInfo = { title: 'BANK SEEK ESCAPE', reward: 15000 };
      this.missionPassedTimer = 5.0;
      this.setBanner('ESCAPED SEEK PURSUIT! +$15,000 Getaway Bonus!');
      this.audio.playCash();
      this.audio.speak('Extraction complete! Fifteen thousand dollar getaway bonus.', { priority: 'high' });
      this.emitHud();
    } else if (this.seekChaseTimer <= 0) {
      this.cleanupSeekChase();
      this.setBanner('SEEK CONTAINMENT LOCKDOWN! SWAT Surrounding Pier!');
      this.audio.speak('Lockdown active. Evade SWAT perimeter.', { priority: 'high' });
      this.emitHud();
    }
  }

  private cleanupSeekChase(): void {
    this.seekChaseActive = false;
    if (this.seekGroup) {
      this.scene.remove(this.seekGroup);
      this.seekGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !mesh.geometry.userData?.shared) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!m.userData?.shared) m.dispose();
          }
        }
      });
      this.seekGroup = null;
    }
    this.seekArrows = [];
    this.seekArrowBaseY = [];
    this.seekBarricades = [];
    this.seekBeaconMesh = null;
    this.seekChasers = [];
  }

  public toggleVoiceOver(): void {
    const next = !this.audio.isVoiceEnabled();
    this.audio.setVoiceEnabled(next);
    this.setBanner(next ? 'Voice-Over Dispatch ON' : 'Voice-Over Muted');
    if (next) this.audio.speak('Voice over dispatch enabled', { priority: 'high' });
    this.emitHud();
  }

  public addWantedHeat(delta: number): void {
    const prevStars = this.wantedStars;
    this.wantedHeat = Math.max(0, Math.min(100, this.wantedHeat + delta));
    this.wantedStars = computeWantedStars(this.wantedHeat);
    if (this.wantedStars > prevStars) {
      this.audio.speak(`Attention all units, wanted level ${this.wantedStars}`, { priority: 'normal' });
    }
  }

  public setWantedStars(stars: number): void {
    const heatMap = [0, 10, 26, 48, 72, 95];
    this.wantedHeat = heatMap[Math.max(0, Math.min(5, stars))];
    this.wantedStars = computeWantedStars(this.wantedHeat);
    if (stars === 0) {
      this.heliActive = false;
      this.heliRig.group.visible = false;
      this.setBanner('Wanted Heat Cleared!');
      this.audio.speak('Wanted heat cleared. Suspect lost.', { priority: 'high' });
    } else {
      this.setBanner(`Wanted Level Escalated to ${stars}★!`);
      this.audio.speak(`Dispatch alert: wanted level ${stars}`, { priority: 'high' });
    }
    this.emitHud();
  }

  public startQuest(questId: string): void {
    const q = this.world.quests.find((x) => x.id === questId);
    if (!q) return;
    this.activeQuest = q;
    this.questProgress = 0;
    this.setGpsTarget(q.gpsId);
    if (q.starsRequired >= 3) this.setWantedStars(q.starsRequired);
    this.setBanner(`Mission Started: ${q.title}`);
    this.audio.speak(`Mission started: ${q.title}`, { priority: 'high' });
    this.emitHud();
  }

  private advanceQuest(amount: number): void {
    if (!this.activeQuest) return;
    this.questProgress += amount;
    if (this.questProgress >= this.activeQuest.goalCount) {
      const reward = this.activeQuest.rewardCash;
      const doneTitle = this.activeQuest.title;
      this.money += reward;
      if (!this.questCompletedIds.includes(this.activeQuest.id)) {
        this.questCompletedIds.push(this.activeQuest.id);
      }
      this.audio.playCash();
      this.missionPassedInfo = { title: doneTitle, reward };
      this.missionPassedTimer = 5.0;
      this.setBanner(`MISSION PASSED: ${doneTitle} (+$${reward.toLocaleString()})`);
      this.audio.speak(`Mission passed! ${doneTitle}`, { priority: 'high' });
      const next = this.world.quests.find((q) => !this.questCompletedIds.includes(q.id));
      this.activeQuest = next ?? null;
      this.questProgress = 0;
    }
  }

  private setBanner(msg: string): void {
    this.statusBanner = msg;
    this.bannerTimer = 4.5;
  }

  public toggleVehicleBoarding(): void {
    if (this.ridingGondola) {
      this.exitGondola();
      return;
    }
    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const speed = Math.abs(v.speed);
      this.activeVehicle = null;
      this.playerX = v.x - Math.cos(v.yaw) * 2.4;
      this.playerZ = v.z + Math.sin(v.yaw) * 2.4;
      if (this.isWaterVessel(v.kind)) {
        this.playerY = waveHeightAt(this.playerX, this.playerZ, this.elapsed) - 0.8;
        this.audio.playSplash();
      } else if (this.isHelicopter(v.kind)) {
        const groundY = Math.max(SEA_LEVEL - 0.7, surfaceHeightAt(this.playerX, this.playerZ, this.getActiveCollisionWorld().bridges));
        this.playerY = v.y - groundY > 4.5 ? v.y : groundY;
        this.playerVy = 0;
        v.vy = 0;
      } else {
        this.playerY = surfaceHeightAt(this.playerX, this.playerZ, this.getActiveCollisionWorld().bridges);
      }
      // Bail-Out Dive & Tuck-Roll when jumping from a fast vehicle!
      if (speed > 5.0 && !this.isWaterVessel(v.kind) && !this.isHelicopter(v.kind)) {
        this.bailTimer = 0.68;
        this.bailVx = v.vx * 0.55 - Math.cos(v.yaw) * 4.5;
        this.bailVz = v.vz * 0.55 + Math.sin(v.yaw) * 4.5;
        this.damagePlayer(4, 'Dived from Moving Vehicle');
        this.setBanner('Tuck & Roll Bail!');
        this.audio.speak('Bailed from moving vehicle', { priority: 'normal' });
      }
      this.playerRig.group.visible = true;
      this.audio.playClick();
      this.emitHud();
      return;
    }

    const nearStation = this.findNearestStation();
    if (nearStation?.kind === 'gondola_board') {
      const prefer = nearStation.id.includes('base') ? 'base' : nearStation.id.includes('summit') ? 'summit' : undefined;
      this.boardGondolaCabin(prefer);
      return;
    }

    const nearest = this.findNearestVehicle();
    if (nearest) {
      if (this.wearingSkis) {
        this.wearingSkis = false;
        this.playerRig.setSkis?.(false);
      }
      const wasMovingBoat = this.isWaterVessel(nearest.kind) && nearest.isTraffic;
      const wasTrafficCar = !this.isWaterVessel(nearest.kind) && nearest.isTraffic;
      nearest.isTraffic = false;
      nearest.isPursuit = false;
      this.activeVehicle = nearest;
      this.isSwimming = false;
      if (nearest.kind === 'police' || nearest.kind === 'swat' || wasMovingBoat) {
        this.addWantedHeat(12);
        if (wasMovingBoat) {
          this.setBanner(nearest.kind === 'yacht' ? 'Cruiser Yacht Hijacked!' : 'Offshore Boat Hijacked!');
          this.speakNpcVoiceline('Captain', 'Hey! My vessel is being stolen!', { pitch: 0.92, rate: 1.04, priority: 'normal' });
        }
      } else if (wasTrafficCar) {
        this.speakNpcVoiceline('Driver', 'Hey! Someone just took my ride!', { pitch: 1.04, rate: 1.06, priority: 'normal' });
      }
      if (nearest.kind === 'truck' && this.activeQuest?.goalType === 'rob_market_lkw') {
        this.advanceQuest(1);
      }
      const enterNames: Record<VehicleKind, string> = {
        supercar: 'supercar',
        coupe: 'sport coupe',
        suv: 'SUV',
        police: 'police cruiser',
        boat: 'offshore boat',
        yacht: 'Marquis cruiser yacht',
        venetian_gondola: 'Venetian gondola',
        truck: 'cargo truck',
        swat: 'SWAT truck',
        racecar: 'Apex GT3 race car',
        formula: 'Vortex F1 racer',
        helicopter: 'Maverick helicopter',
      };
      if (!wasMovingBoat && !wasTrafficCar) {
        this.audio.speak(`Entered ${enterNames[nearest.kind]}`, { priority: 'low' });
      }
      this.audio.playClick();
      this.emitHud();
    }
  }

  public spawnVehicle(kind: VehicleKind): void {
    this.audio.init();
    this.audio.playClick();
    if (this.wearingSkis) {
      this.wearingSkis = false;
      this.playerRig.setSkis?.(false);
    }
    if (this.isWaterVessel(kind)) {
      let bx = Math.max(158, this.playerX + 12);
      let bz = this.playerZ;
      let byaw = Math.PI / 2;
      let locationLabel = 'bay';

      if (kind === 'venetian_gondola') {
        const nearCanal = getItalianCanalAt(this.playerX, this.playerZ, 180);
        if (nearCanal) {
          if (nearCanal.axis === 'x') {
            let cx = Math.max(nearCanal.minAlong + 16, Math.min(nearCanal.maxAlong - 16, this.playerX));
            const canalMid = (nearCanal.minAlong + nearCanal.maxAlong) * 0.5;
            for (const bOff of [-48, 0, 48]) {
              const bridgeX = canalMid + bOff;
              if (Math.abs(cx - bridgeX) < 16) {
                cx = bridgeX + 24 <= nearCanal.maxAlong - 14 ? bridgeX + 24 : bridgeX - 24;
              }
            }
            bx = cx;
            bz = nearCanal.centerZ;
          } else {
            let cz = Math.max(nearCanal.minAlong + 16, Math.min(nearCanal.maxAlong - 16, this.playerZ));
            const canalMid = (nearCanal.minAlong + nearCanal.maxAlong) * 0.5;
            for (const bOff of [-48, 0, 48]) {
              const bridgeZ = canalMid + bOff;
              if (Math.abs(cz - bridgeZ) < 16) {
                cz = bridgeZ + 24 <= nearCanal.maxAlong - 14 ? bridgeZ + 24 : bridgeZ - 24;
              }
            }
            bx = nearCanal.centerX;
            bz = cz;
          }
          byaw = nearCanal.axis === 'x' ? Math.PI / 2 : 0;
          locationLabel = 'Italian canal';
        } else if (this.playerX <= 144 && Math.abs(this.playerZ - 106) < 110) {
          bx = Math.max(RIVER_MIN_X + 22, Math.min(RIVER_MAX_X - 22, this.playerX));
          const hitBridge = this.world.bridges.find((b) => Math.abs(bx - b.x) < 18);
          if (hitBridge) {
            const eastSpan = hitBridge.x + 28;
            const westSpan = hitBridge.x - 28;
            bx = eastSpan <= RIVER_MAX_X - 20 ? eastSpan : westSpan;
          }
          bz = riverCenterZ(bx);
          byaw = Math.PI / 2;
          locationLabel = 'Vice Coast River';
        }
      }

      const by = waveHeightAt(bx, bz, this.elapsed);
      const boat = this.spawnActiveVehicle({
        id: `spawn-${kind}-${Date.now()}`,
        kind,
        x: bx,
        y: by,
        z: bz,
        yaw: byaw,
        bodyColor: kind === 'venetian_gondola' ? '#0f172a' : kind === 'yacht' ? '#ffffff' : '#f8fafc',
        isTraffic: false,
        isPursuit: false,
      });
      this.activeVehicle = boat;
      const msg =
        kind === 'venetian_gondola'
          ? `Venetian Gondola launched on ${locationLabel}!`
          : kind === 'yacht'
            ? 'Marquis Cruiser Yacht delivered to bay!'
            : 'Squalo Offshore Boat delivered to bay!';
      this.setBanner(msg);
      this.audio.speak(
        kind === 'venetian_gondola'
          ? `Venetian gondola launched on ${locationLabel}`
          : kind === 'yacht'
            ? 'Cruiser yacht delivered to bay'
            : 'Boat delivered to bay',
        { priority: 'normal' },
      );
      this.emitHud();
      return;
    }

    if (this.isHelicopter(kind)) {
      const colWorld = this.getActiveCollisionWorld();
      const rawX = this.playerX + Math.sin(this.playerYaw) * 6.5;
      const rawZ = this.playerZ + Math.cos(this.playerYaw) * 6.5;
      const resolved = resolveWorldCollision(rawX, rawZ, 3.4, colWorld, false, true);
      const sy = Math.max(SEA_LEVEL + 0.25, surfaceHeightAt(resolved.x, resolved.z, colWorld.bridges));
      const heli = this.spawnActiveVehicle({
        id: `spawn-heli-${Date.now()}`,
        kind: 'helicopter',
        x: resolved.x,
        y: sy,
        z: resolved.z,
        yaw: this.playerYaw,
        bodyColor: '#0284c7',
        isTraffic: false,
        isPursuit: false,
      });
      this.activeVehicle = heli;
      this.isSwimming = false;
      this.setBanner('🚁 Maverick Helikopter geliefert! Space = Steigen · Shift/C = Sinken');
      this.audio.speak('Maverick helicopter delivered', { priority: 'normal' });
      this.emitHud();
      return;
    }

    const colorMap: Record<Exclude<VehicleKind, 'boat' | 'yacht' | 'venetian_gondola' | 'helicopter'>, string> = {
      supercar: '#ec4899',
      coupe: '#f59e0b',
      suv: '#06b6d4',
      police: '#18181b',
      truck: '#0f766e',
      swat: '#0f172a',
      racecar: '#e11d48',
      formula: '#dc2626',
    };
    const sx = Math.min(82, this.playerX + Math.sin(this.playerYaw) * 4.5);
    const sz = Math.min(256, this.playerZ + Math.cos(this.playerYaw) * 4.5);
    const sy = surfaceHeightAt(sx, sz, this.getActiveCollisionWorld().bridges);
    const car = this.spawnActiveVehicle({
      id: `spawn-${kind}-${Date.now()}`,
      kind,
      x: sx,
      y: sy,
      z: sz,
      yaw: this.playerYaw,
      bodyColor: colorMap[kind],
      isTraffic: false,
      isPursuit: false,
    });
    this.activeVehicle = car;
    const labelMap: Record<Exclude<VehicleKind, 'boat' | 'yacht' | 'venetian_gondola' | 'helicopter'>, string> = {
      supercar: 'Vice GT Supercar',
      coupe: 'Veloce Sport Coupe',
      suv: 'Patriot 4x4 SUV',
      police: 'VCPD Police Cruiser',
      truck: 'Cargo LKW Truck',
      swat: 'VCPD SWAT Armored',
      racecar: 'Apex GT3 Race Car',
      formula: 'Vortex F1 Racer',
    };
    this.setBanner(`${labelMap[kind]} Delivered!`);
    this.audio.speak(`Delivered ${labelMap[kind]}`, { priority: 'normal' });
    this.emitHud();
  }

  public triggerLightning(): void {
    this.lightningFlash = 1.0;
    this.audio.playThunder();
    this.emitHud();
  }

  public setGameState(state: GameState): void {
    const wasTitle = this.gameState === 'title';
    this.gameState = state;
    if (state === 'playing') {
      this.audio.init();
      this.audio.setPaused(false);
      if (wasTitle) {
        this.audio.speak('Welcome to Vice Coast. Ready to roll.', { priority: 'normal' });
      }
    } else if (state === 'title') {
      this.cleanupSeekChase();
      this.audio.setPaused(true);
    } else if (state === 'paused' || state === 'wasted') {
      this.audio.setPaused(true);
    }
    this.emitHud();
  }

  public setTimePreset(preset: TimePreset): void {
    this.hour = presetToHour(preset);
    this.syncAtmosphere();
    this.mpClient?.sendWorldSync({ timePreset: preset, hour: this.hour });
    this.audio.speak(`Time set to ${preset}`, { priority: 'low' });
    this.emitHud();
  }

  public setWeather(weather: WeatherMode): void {
    this.weather = weather;
    if (weather === 'rain') {
      this.triggerLightning();
      this.audio.speak('Rainstorm moving in across Vice Coast', { priority: 'normal' });
    } else if (weather === 'snow') {
      this.audio.speak('Snowfall weather activated across coast and mountains', { priority: 'normal' });
    } else {
      this.audio.speak('Clear normal skies restored', { priority: 'normal' });
    }
    this.mpClient?.sendWorldSync({ weather });
    this.syncAtmosphere();
    this.emitHud();
  }

  public setWeatherAuto(auto: boolean): void {
    this.weatherAuto = auto;
    this.emitHud();
  }

  public setTimeScale(scale: number): void {
    this.timeScale = scale;
    this.emitHud();
  }

  public setRadioStation(station: RadioStation): void {
    this.radioStation = station;
    this.audio.setRadioStation(station);
    this.audio.speak(station === 'off' ? 'Radio off' : `Tuned to ${station} station`, { priority: 'low' });
    this.emitHud();
  }

  public setGpsTarget(id: string | null): void {
    this.activeGps = id ? this.world.gpsTargets.find((t) => t.id === id) ?? null : null;
    if (this.activeGps) {
      this.audio.speak(`GPS routed to ${this.activeGps.name}`, { priority: 'low' });
    }
    this.emitHud();
  }

  private applyQualitySettings(): void {
    const isFast = this.quality === 'performance';
    const isUltra = this.quality === 'ultra4k';

    if (!this.isSoftwareGl && isUltra && !this.composer) {
      const w = Math.max(320, this.container.clientWidth);
      const h = Math.max(240, this.container.clientHeight);
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.06, 0.35, 1.08);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }
    this.useComposer = !this.isSoftwareGl && isUltra && Boolean(this.composer);

    const shadowsOn = !this.isSoftwareGl && !isFast;
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    if (shadowsOn) {
      const targetSize = isUltra ? 1536 : 1024;
      if (this.currentShadowMapSize !== targetSize) {
        this.currentShadowMapSize = targetSize;
        this.sunLight.shadow.mapSize.set(targetSize, targetSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }

    this.scene.environment = isFast || this.isSoftwareGl ? null : this.envTexture;
    this.camera.far = isFast ? 960 : isUltra ? 1600 : 1280;
    this.lampSortAccum = 99;
    this.handleResize();
  }

  public setQuality(quality: QualityPreset): void {
    this.quality = quality;
    this.applyQualitySettings();
    this.syncAtmosphere(0.4);
  }

  public capturePhotoDataUrl(): string | null {
    if (this.disposed) return null;
    if (this.useComposer && this.composer) {
      try {
        this.composer.render();
      } catch {
        this.useComposer = false;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    return this.canvas.toDataURL('image/png');
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public exportSaveSnapshot(): Record<string, unknown> {
    return {
      version: 2,
      savedAt: new Date().toISOString(),
      player: {
        x: this.playerX,
        y: this.playerY,
        z: this.playerZ,
        yaw: this.playerYaw,
        money: this.money,
        health: this.health,
        armor: this.armor,
        activeWeapon: this.activeWeapon,
        ownedWeapons: this.ownedWeapons,
        ammo: this.ammo,
        wearingSkis: this.wearingSkis,
      },
      world: {
        hour: this.hour,
        weather: this.weather,
        roadWetness: this.roadWetness,
        snowLevel: this.snowLevel,
        currentTownName: this.currentTownName,
        questCompletedIds: this.questCompletedIds,
        activeQuestId: this.activeQuest?.id ?? null,
        questProgress: this.questProgress,
      },
      townStates: Object.fromEntries(this.townSavedStates.entries()),
    };
  }

  public loadSaveSnapshot(raw: unknown): boolean {
    if (!raw || typeof raw !== 'object') return false;
    const data = raw as {
      player?: {
        x?: number;
        y?: number;
        z?: number;
        yaw?: number;
        money?: number;
        health?: number;
        armor?: number;
        activeWeapon?: WeaponId;
        ownedWeapons?: WeaponId[];
        ammo?: Record<WeaponId, number>;
        wearingSkis?: boolean;
      };
      world?: {
        hour?: number;
        weather?: WeatherMode;
        roadWetness?: number;
        snowLevel?: number;
        questCompletedIds?: string[];
        activeQuestId?: string | null;
        questProgress?: number;
      };
      townStates?: Record<string, TownSavedState>;
    };
    if (!data.player) return false;
    this.activeVehicle = null;
    this.ridingGondola = false;
    this.riddenCabinIndex = null;
    this.playerX = Number(data.player.x ?? this.world.playerSpawn.x);
    this.playerY = Number(data.player.y ?? this.world.playerSpawn.y);
    this.playerZ = Number(data.player.z ?? this.world.playerSpawn.z);
    this.playerYaw = Number(data.player.yaw ?? 0);
    this.money = Number(data.player.money ?? 25000);
    this.health = Number(data.player.health ?? 100);
    this.armor = Number(data.player.armor ?? 25);
    if (Array.isArray(data.player.ownedWeapons)) this.ownedWeapons = [...data.player.ownedWeapons];
    if (data.player.ammo) this.ammo = { ...this.ammo, ...data.player.ammo };
    if (data.player.activeWeapon) this.selectWeapon(data.player.activeWeapon);
    this.wearingSkis = Boolean(data.player.wearingSkis);
    this.playerRig.setSkis?.(this.wearingSkis);

    if (data.world) {
      if (typeof data.world.hour === 'number') this.hour = data.world.hour;
      if (data.world.weather === 'clear' || data.world.weather === 'rain' || data.world.weather === 'snow') {
        this.weather = data.world.weather;
      }
      if (typeof data.world.roadWetness === 'number') this.roadWetness = data.world.roadWetness;
      if (typeof data.world.snowLevel === 'number') this.snowLevel = data.world.snowLevel;
      if (Array.isArray(data.world.questCompletedIds)) this.questCompletedIds = [...data.world.questCompletedIds];
      if (data.world.activeQuestId) {
        this.activeQuest = this.world.quests.find((q) => q.id === data.world!.activeQuestId) ?? null;
      }
      if (typeof data.world.questProgress === 'number') this.questProgress = data.world.questProgress;
    }
    if (data.townStates) {
      this.townSavedStates.clear();
      for (const [k, v] of Object.entries(data.townStates)) {
        this.townSavedStates.set(k, v);
      }
    }
    this.streamCheckAccum = 1;
    this.updateStreamingTowns(0.3);
    this.syncAtmosphere();
    this.setBanner('Save Loaded Successfully!');
    this.audio.speak('Save state loaded', { priority: 'high' });
    this.emitHud();
    return true;
  }

  public getWorldBlueprint(): WorldBlueprint {
    return this.world;
  }

  private emitHud(): void {
    const atm = computeAtmosphereState(this.hour, this.weather);
    const px = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const pz = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
    const pyaw = this.activeVehicle ? this.activeVehicle.yaw : this.playerYaw;
    const nearestVeh = this.activeVehicle ? null : this.findNearestVehicle();
    const nearestSt = this.findNearestStation();
    const gpsDist = this.activeGps ? Math.round(Math.hypot(this.activeGps.x - px, this.activeGps.z - pz)) : null;

    const allBuildings = [...this.world.buildings];
    for (const chunk of this.loadedTownChunks.values()) {
      allBuildings.push(...chunk.spec.buildings);
    }
    const insideBldg = allBuildings.find(
      (b) => Math.abs(px - b.x) < b.width * 0.5 && Math.abs(pz - b.z) < b.depth * 0.5,
    );

    const vehicleLabel = (k: VehicleKind): string =>
      k === 'formula'
        ? 'Vortex F1 Racer'
        : k === 'helicopter'
          ? 'Maverick Helikopter'
          : k === 'racecar'
            ? 'Apex GT3 Race Car'
            : k === 'supercar'
              ? 'Cheetah V12'
              : k === 'police'
                ? 'VCPD Interceptor'
                : k === 'swat'
                  ? 'SWAT Enforcer'
                  : k === 'truck'
                    ? 'LKW Heavy Cargo'
                    : k === 'coupe'
                      ? 'Dominator GT'
                      : k === 'suv'
                        ? 'Patriot LX'
                        : k === 'yacht'
                          ? 'Marquis Yacht'
                          : k === 'venetian_gondola'
                            ? 'Venetian Gondola'
                            : 'Squalo Offshore';

    const entities: MinimapEntity[] = this.vehicles
      .filter((v) => !v.trafficHidden)
      .slice(0, 36)
      .map((v) => ({
        x: v.x,
        z: v.z,
        kind: (this.isWaterVessel(v.kind)
          ? 'boat'
          : v.kind === 'helicopter'
            ? 'heli'
            : v.kind === 'police'
              ? 'police'
              : v.kind === 'truck'
                ? 'truck'
                : v.kind === 'swat'
                  ? 'swat'
                  : 'car'),
      }));
    for (const p of this.pedestrians) {
      if (p.role === 'gang' && p.hp > 0) entities.push({ x: p.x, z: p.z, kind: 'gang' });
    }
    for (const rp of this.remotePlayers.values()) {
      entities.push({ x: rp.renderX, z: rp.renderZ, kind: 'remote_player', color: rp.state.color });
    }
    if (this.heliActive) {
      entities.push({ x: this.heliX, z: this.heliZ, kind: 'heli' });
    }

    // Minimap Emoji POIs (Bank 🏦, Gun Shop 🔫, Market 🍎, Punsch ☕, Gondola ⛷️, Streamed Towns 🏙️)
    const minimapPois: MinimapPoi[] = [];
    for (const b of allBuildings) {
      const emoji = b.kind === 'bank' ? '🏦' : b.kind === 'gunshop' ? '🔫' : b.kind === 'punsch_shop' ? '☕' : '🍎';
      minimapPois.push({ x: b.x, z: b.z, emoji, label: b.name });
    }
    minimapPois.push({ x: GONDOLA_BASE.x, z: GONDOLA_BASE.z, emoji: '⛷️', label: 'Ski Gondola Base' });
    minimapPois.push({ x: GONDOLA_SUMMIT.x, z: GONDOLA_SUMMIT.z, emoji: '🏔️', label: 'Ski Summit' });
    for (const { spec } of this.loadedTownChunks.values()) {
      minimapPois.push({ x: spec.centerX, z: spec.centerZ, emoji: '🏙️', label: spec.townName });
    }

    this.onHudUpdate({
      money: this.money,
      health: Math.round(this.health),
      armor: Math.round(this.armor),
      stamina: Math.round(this.stamina),
      wantedStars: this.wantedStars,
      wantedHeat: this.wantedHeat,
      activeWeapon: this.activeWeapon,
      ownedWeapons: [...this.ownedWeapons],
      ammo: { ...this.ammo },
      weaponWheelOpen: this.weaponWheelOpen,
      hour: this.hour,
      timeFormatted: formatTimeOfDay(this.hour),
      phaseLabel: atm.phaseLabel,
      weather: this.weather,
      weatherAuto: this.weatherAuto,
      roadWetness: Number(this.roadWetness.toFixed(2)),
      snowLevel: Number(this.snowLevel.toFixed(2)),
      voiceEnabled: this.audio.isVoiceEnabled(),
      wearingSkis: this.wearingSkis,
      ridingGondola: this.ridingGondola,
      timeScale: this.timeScale,
      inVehicle: Boolean(this.activeVehicle),
      isSwimming: this.isSwimming,
      vehicleName: this.activeVehicle ? vehicleLabel(this.activeVehicle.kind) : null,
      vehicleKind: this.activeVehicle ? this.activeVehicle.kind : null,
      speedMph: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 2.237) : 0,
      nearPrompt: nearestSt
        ? nearestSt.label
        : nearestVeh
          ? `Press [F] to ${this.isWaterVessel(nearestVeh.kind) ? 'steal' : 'enter'} ${vehicleLabel(nearestVeh.kind)}`
          : null,
      nearStationKind: nearestSt ? nearestSt.kind : null,
      nearStationLabel: nearestSt ? nearestSt.label : null,
      insideBuildingName: insideBldg ? insideBldg.name : null,
      districtName: insideBldg ? insideBldg.name : this.currentTownName !== 'Vice Coast' ? this.currentTownName : getDistrictName(px, pz),
      currentTownName: this.currentTownName,
      activeStreamedTowns: this.loadedTownChunks.size,
      playerX: px,
      playerZ: pz,
      playerYaw: pyaw,
      activeGps: this.activeGps,
      gpsDistanceMeters: gpsDist,
      radioStation: this.radioStation,
      lightningFlash: this.lightningFlash,
      heliActive: this.heliActive,
      heliHp: this.heliHp,
      swatCount: this.pedestrians.filter((p) => p.role === 'swat' && p.hp > 0).length,
      activeQuest: this.activeQuest,
      questProgress: this.questProgress,
      questCompletedIds: [...this.questCompletedIds],
      statusBanner: this.statusBanner,
      npcSubtitle: this.npcSubtitle,
      welcomeSignBanner: this.welcomeSignBanner,
      missionPassedInfo: this.missionPassedInfo,
      wastedReason: this.wastedReason,
      seekChase: this.seekChaseActive
        ? {
            active: true,
            phase: this.seekChasePhase,
            timeRemaining: Math.max(0, Number(this.seekChaseTimer.toFixed(1))),
            distToEscape: Math.round(Math.hypot(px - this.seekEscapeTarget.x, pz - this.seekEscapeTarget.z)),
            chaserDistance: Math.round(
              this.seekChasers.reduce((best, ch) => {
                if (ch.hp <= 0) return best;
                return Math.min(best, Math.hypot(px - ch.x, pz - ch.z));
              }, 99),
            ),
          }
        : null,
      minimapEntities: entities,
      minimapPois,
      multiplayer: this.mpClient ? this.mpClient.getHudInfo() : null,
    });
  }

  public setMultiplayerClient(
    client: MultiplayerClient | null,
    initialWorld?: { hour: number; weather: WeatherMode; pvpEnabled?: boolean },
  ): void {
    this.clearRemotePlayers();
    this.mpClient = client;
    this.mpPvpEnabled = initialWorld?.pvpEnabled ?? true;
    this.mpSyncAccum = 0;

    if (!client) {
      this.emitHud();
      return;
    }

    if (initialWorld) {
      this.hour = initialWorld.hour;
      this.weather = initialWorld.weather;
      this.syncAtmosphere();
    }

    for (const peer of client.getRemotePlayers()) {
      this.upsertRemotePlayer(peer);
    }

    client.setCallbacks({
      onRoomUpdated: () => {
        this.emitHud();
      },
      onPlayerJoined: (player) => {
        if (player.id !== client.getLocalPlayerId()) {
          this.upsertRemotePlayer(player);
          this.setBanner(`${player.name} ist beigetreten!`);
          this.audio.speak(`${player.name} joined the session`, { priority: 'normal' });
        }
        this.emitHud();
      },
      onPlayerLeft: (playerId) => {
        const existing = this.remotePlayers.get(playerId);
        if (existing) {
          this.setBanner(`${existing.state.name} hat den Raum verlassen.`);
        }
        this.removeRemotePlayer(playerId);
        this.emitHud();
      },
      onPlayerState: (player) => {
        if (player.id !== client.getLocalPlayerId()) {
          this.upsertRemotePlayer(player);
        }
      },
      onPlayerShot: (shot) => {
        if (shot.weapon !== 'unarmed' && shot.weapon !== 'knife') {
          this.spawnTracer(shot.originX, shot.originY, shot.originZ, shot.hitX, shot.hitY, shot.hitZ, '#38bdf8');
        }
        const dist = Math.hypot(shot.originX - this.playerX, shot.originZ - this.playerZ);
        if (dist < 90) {
          if (shot.weapon === 'unarmed' || shot.weapon === 'knife') {
            this.audio.playPunch();
          } else if (shot.weapon === 'pistol' || shot.weapon === 'smg' || shot.weapon === 'shotgun' || shot.weapon === 'rifle' || shot.weapon === 'rpg') {
            this.audio.playGunshot(shot.weapon);
          }
        }
      },
      onPlayerHit: (hit) => {
        const localId = client.getLocalPlayerId();
        if (hit.targetId === localId && this.gameState === 'playing') {
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
          this.staggerTimer = 0.25;
          this.setBanner(`💥 Von ${hit.shooterName} getroffen! (-${hit.damage} HP)`);
          this.damagePlayer(hit.damage, `Eliminiert von ${hit.shooterName}`);
          this.emitHud();
        } else if (hit.shooterId === localId) {
          this.setBanner(hit.fatal ? `Eliminiert! (${hit.damage} DMG)` : `Treffer (-${hit.damage} HP)`);
          this.emitHud();
        }
      },
      onWorldSync: (worldSync) => {
        const prevPvp = this.mpPvpEnabled;
        if (typeof worldSync.pvpEnabled === 'boolean') {
          this.mpPvpEnabled = worldSync.pvpEnabled;
          if (worldSync.pvpEnabled !== prevPvp) {
            this.setBanner(
              worldSync.pvpEnabled
                ? '⚔️ Host hat Spieler-Attacken (PvP) aktiviert!'
                : '🛡️ Host hat Spieler-Attacken (PvP) deaktiviert',
            );
          }
        }
        this.hour = worldSync.hour;
        this.weather = worldSync.weather;
        this.syncAtmosphere();
        this.emitHud();
      },
      onChatMessage: (msg) => {
        if (msg.playerId !== client.getLocalPlayerId()) {
          this.npcSubtitle = { speaker: msg.playerName, text: msg.text };
          this.npcSubtitleTimer = 4.5;
        }
        this.emitHud();
      },
      onDisconnected: (reason) => {
        this.clearRemotePlayers();
        this.setBanner(reason);
        this.emitHud();
      },
    });

    this.emitHud();
  }

  public setMultiplayerPvp(enabled: boolean): void {
    if (!this.mpClient) return;
    const info = this.mpClient.getHudInfo();
    if (!info.isHost) return;
    this.mpPvpEnabled = enabled;
    this.mpClient.sendWorldSync({ pvpEnabled: enabled });
    this.setBanner(
      enabled
        ? '⚔️ PvP aktiviert: Spieler können sich attackieren!'
        : '🛡️ PvP deaktiviert: Kein Schaden unter Spielern',
    );
    this.emitHud();
  }

  public sendChatMessage(text: string): void {
    this.mpClient?.sendChat(text);
  }

  private createNameTagSprite(name: string, accentHex: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      ctx.fillRect(10, 10, 236, 44);
      ctx.strokeRect(10, 10, 236, 44);
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name.slice(0, 16), 128, 33);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.9, 0.48, 1);
    return sprite;
  }

  private upsertRemotePlayer(state: RemotePlayerState): void {
    const existing = this.remotePlayers.get(state.id);
    if (existing) {
      existing.state = state;
      return;
    }

    const humanRig = buildHumanGroup({
      role: 'civilian',
      shirtColor: state.color,
      pantsColor: '#0f172a',
      skinTone: '#e0ac84',
      hairColor: '#18181b',
      hasHat: false,
      faceStyle: 'shades',
      facialHair: 'none',
      shirtPattern: 'jacket',
      hairStyle: 'short',
      eyeColor: '#38bdf8',
    });
    humanRig.setWeapon?.(state.weapon);
    humanRig.setSkis?.(state.wearingSkis);
    humanRig.group.position.set(state.x, state.y, state.z);
    humanRig.group.rotation.y = state.yaw;
    this.scene.add(humanRig.group);

    const nameSprite = this.createNameTagSprite(state.name, state.color);
    nameSprite.position.set(state.x, state.y + 2.25, state.z);
    this.scene.add(nameSprite);

    const shadowGeo = new THREE.CircleGeometry(0.45, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.set(state.x, state.y + 0.02, state.z);
    this.scene.add(contactShadow);

    this.remotePlayers.set(state.id, {
      state,
      renderX: state.x,
      renderY: state.y,
      renderZ: state.z,
      renderYaw: state.yaw,
      walkPhase: 0,
      humanRig,
      nameSprite,
      contactShadow,
      lastWeapon: state.weapon,
      lastSkis: state.wearingSkis,
    });
  }

  private removeRemotePlayer(playerId: string): void {
    const actor = this.remotePlayers.get(playerId);
    if (!actor) return;
    this.scene.remove(actor.humanRig.group);
    this.scene.remove(actor.nameSprite);
    const spMat = actor.nameSprite.material as THREE.SpriteMaterial;
    spMat.map?.dispose();
    spMat.dispose();
    this.scene.remove(actor.contactShadow);
    actor.contactShadow.geometry.dispose();
    (actor.contactShadow.material as THREE.Material).dispose();
    if (actor.vehicleRig) {
      this.scene.remove(actor.vehicleRig.rig.group);
    }
    this.remotePlayers.delete(playerId);
  }

  private clearRemotePlayers(): void {
    for (const id of Array.from(this.remotePlayers.keys())) {
      this.removeRemotePlayer(id);
    }
  }

  private updateRemotePlayers(dt: number): void {
    const alpha = 1 - Math.exp(-12 * dt);
    for (const actor of this.remotePlayers.values()) {
      const s = actor.state;
      const prevX = actor.renderX;
      const prevZ = actor.renderZ;
      actor.renderX += (s.x - actor.renderX) * alpha;
      actor.renderY += (s.y - actor.renderY) * alpha;
      actor.renderZ += (s.z - actor.renderZ) * alpha;

      let yawDiff = s.yaw - actor.renderYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      actor.renderYaw += yawDiff * alpha;

      if (s.weapon !== actor.lastWeapon) {
        actor.lastWeapon = s.weapon;
        actor.humanRig.setWeapon?.(s.weapon);
      }
      if (s.wearingSkis !== actor.lastSkis) {
        actor.lastSkis = s.wearingSkis;
        actor.humanRig.setSkis?.(s.wearingSkis);
      }

      if (s.inVehicle && s.vehicleKind) {
        const vColor = s.vehicleColor ?? s.color;
        if (!actor.vehicleRig || actor.vehicleRig.kind !== s.vehicleKind || actor.vehicleRig.color !== vColor) {
          if (actor.vehicleRig) {
            this.scene.remove(actor.vehicleRig.rig.group);
          }
          const rig = buildVehicleGroup(s.vehicleKind, vColor);
          this.scene.add(rig.group);
          actor.vehicleRig = { kind: s.vehicleKind, color: vColor, rig };
        }
        actor.vehicleRig.rig.group.visible = true;
        actor.vehicleRig.rig.group.position.set(actor.renderX, actor.renderY, actor.renderZ);
        actor.vehicleRig.rig.group.rotation.set(0, actor.renderYaw, 0);
        for (const w of actor.vehicleRig.rig.wheels) {
          w.rotation.x += s.speed * dt * 1.4;
        }
        if (actor.vehicleRig.rig.mainRotor) {
          actor.vehicleRig.rig.mainRotor.rotation.y += dt * 20;
        }
        if (actor.vehicleRig.rig.tailRotor) {
          actor.vehicleRig.rig.tailRotor.rotation.x += dt * 26;
        }
        actor.humanRig.group.visible = false;
        actor.contactShadow.visible = false;
        actor.nameSprite.position.set(actor.renderX, actor.renderY + (s.vehicleKind === 'helicopter' ? 3.5 : 2.75), actor.renderZ);
      } else {
        if (actor.vehicleRig) {
          actor.vehicleRig.rig.group.visible = false;
        }
        actor.humanRig.group.visible = true;
        actor.humanRig.group.position.set(actor.renderX, actor.renderY, actor.renderZ);
        actor.humanRig.group.rotation.set(0, actor.renderYaw, 0);

        const moveDist = Math.hypot(actor.renderX - prevX, actor.renderZ - prevZ);
        if (moveDist > 0.005) {
          actor.walkPhase += moveDist * 3.8;
          const swing = Math.sin(actor.walkPhase) * 0.55;
          actor.humanRig.leftLeg.rotation.x = swing;
          actor.humanRig.rightLeg.rotation.x = -swing;
          actor.humanRig.leftArm.rotation.x = -swing * 0.8;
          actor.humanRig.rightArm.rotation.x = s.weapon !== 'unarmed' ? -0.9 : swing * 0.8;
        } else {
          actor.humanRig.leftLeg.rotation.x *= 0.85;
          actor.humanRig.rightLeg.rotation.x *= 0.85;
          actor.humanRig.leftArm.rotation.x *= 0.85;
          actor.humanRig.rightArm.rotation.x = s.weapon !== 'unarmed' ? -0.9 : actor.humanRig.rightArm.rotation.x * 0.85;
        }

        actor.contactShadow.visible = !s.isSwimming;
        actor.contactShadow.position.set(actor.renderX, actor.renderY + 0.02, actor.renderZ);
        actor.nameSprite.position.set(actor.renderX, actor.renderY + 2.25, actor.renderZ);
      }
    }
  }

  private syncLocalMultiplayerState(dt: number): void {
    if (!this.mpClient) return;
    this.mpSyncAccum += dt;
    if (this.mpSyncAccum < 0.05) return;
    this.mpSyncAccum = 0;

    const veh = this.activeVehicle;
    const x = veh ? veh.x : this.playerX;
    const y = veh ? veh.y : this.playerY;
    const z = veh ? veh.z : this.playerZ;
    const yaw = veh ? veh.yaw : this.playerYaw;
    const speed = veh ? veh.speed : 0;
    const key = `${x.toFixed(2)}:${y.toFixed(2)}:${z.toFixed(2)}:${yaw.toFixed(2)}:${speed.toFixed(1)}:${Math.round(this.health)}:${this.activeWeapon}:${veh ? veh.kind : ''}:${this.wearingSkis ? 1 : 0}:${this.isSwimming ? 1 : 0}`;
    const now = performance.now();
    if (key === this.lastMpSentKey && now - this.lastMpSentAt < 250) return;
    this.lastMpSentKey = key;
    this.lastMpSentAt = now;

    this.mpClient.sendState({
      x,
      y,
      z,
      yaw,
      speed,
      health: this.health,
      weapon: this.activeWeapon,
      inVehicle: Boolean(veh),
      vehicleKind: veh ? veh.kind : null,
      vehicleColor: veh ? veh.bodyColor : null,
      wearingSkis: this.wearingSkis,
      isSwimming: this.isSwimming,
      wantedStars: this.wantedStars,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.clearRemotePlayers();
    this.mpClient?.dispose();
    this.mpClient = null;
    cancelAnimationFrame(this.rafId);
    if (this.timerId !== null) clearTimeout(this.timerId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.audio.dispose();
    this.textures.dispose();
    this.envTexture?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
