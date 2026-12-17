import type { MultiplayerHudInfo } from '../multiplayer/protocol.ts';

export type GameState = 'title' | 'playing' | 'paused' | 'wasted';

export type QualityPreset = 'ultra4k' | 'high' | 'performance';

export type TimePreset = 'sunrise' | 'day' | 'sunset' | 'night';

export type WeatherMode = 'clear' | 'rain' | 'snow';

export type RadioStation = 'synthwave' | 'coastal' | 'scanner' | 'off';

export type VehicleKind =
  | 'supercar'
  | 'racecar'
  | 'formula'
  | 'coupe'
  | 'suv'
  | 'police'
  | 'truck'
  | 'swat'
  | 'boat'
  | 'yacht'
  | 'venetian_gondola'
  | 'helicopter';

export type FaceStyle = 'smile' | 'shades' | 'glasses' | 'smirk' | 'serious' | 'cheerful';
export type FacialHairStyle = 'none' | 'mustache' | 'goatee' | 'stubble';
export type ShirtPattern = 'solid' | 'stripes' | 'hoodie' | 'hawaiian' | 'jacket' | 'jersey';
export type HairStyle = 'short' | 'afro' | 'bob' | 'mohawk' | 'parted';

export type HouseStyle = 'artdeco' | 'modern' | 'bungalow' | 'tower';

export type TreeKind = 'palm' | 'pine';

export type PhoneAppId = 'quests' | 'weather' | 'garage' | 'gps' | 'radio';

export type WeaponId = 'unarmed' | 'knife' | 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rpg';

export type ShopKind = 'gunshop' | 'bank' | 'market' | 'punsch_shop';

export type HighwayRoadMode = 'autobahn' | 'country';

export type InteractKind =
  | 'gun_counter'
  | 'bank_vault'
  | 'bank_atm'
  | 'market_register'
  | 'market_fruit'
  | 'punsch_counter'
  | 'gondola_board'
  | 'gondola_exit'
  | 'ski_rack';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  price: number;
  damage: number;
  fireRateMs: number;
  spread: number;
  pellets: number;
  range: number;
  magSize: number;
  isMelee?: boolean;
  isExplosive?: boolean;
}

export interface GpsTarget {
  id: string;
  name: string;
  x: number;
  z: number;
  district: string;
  kind?: ShopKind | 'landmark' | 'gondola';
}

export interface RoadSegment {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  width: number;
  isMainAvenue: boolean;
  hasDarkSection: boolean;
  isMountainRoad?: boolean;
  highwayMode?: HighwayRoadMode;
}

export interface CrosswalkSpec {
  x: number;
  z: number;
  axis: 'x' | 'z';
  width: number;
}

export interface TrafficSignalSpec {
  id: string;
  x: number;
  z: number;
  ewAxis: boolean;
}

export interface WallCollider {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface InteractiveStation {
  id: string;
  kind: InteractKind;
  label: string;
  x: number;
  y: number;
  z: number;
  buildingId: string;
  cooldownSec: number;
}

export interface EnterableBuildingSpec {
  id: string;
  kind: ShopKind;
  name: string;
  x: number;
  z: number;
  groundY: number;
  width: number;
  depth: number;
  height: number;
  doorFacing: 'east' | 'west' | 'south' | 'north';
  doorWidth: number;
  wallColor: string;
  accentColor: string;
  wallColliders: WallCollider[];
  stations: InteractiveStation[];
}

export interface HouseLotSpec {
  id: string;
  x: number;
  z: number;
  groundY: number;
  yaw: number;
  width: number;
  depth: number;
  height: number;
  style: HouseStyle;
  wallColor: string;
  trimColor: string;
  roofColor: string;
  hasGarden: boolean;
  hasPool?: boolean;
  poolLocalX?: number;
  poolLocalZ?: number;
  hasSprinkler: boolean;
  sprinklerX: number;
  sprinklerZ: number;
  sprinklerY: number;
}

export interface TreeSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: TreeKind;
  scale: number;
  yaw: number;
  tintHex: string;
}

export interface StreetLampSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  isDimStreet: boolean;
  bulbColor: string;
}

export interface VehicleSpawnSpec {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  bodyColor: string;
  isTraffic: boolean;
  laneAxis?: 'x' | 'z';
  laneDir?: 1 | -1;
  routeKind?: 'loop' | 'lkw_highway';
  trafficSlotNorm?: number;
}

export type NpcRole = 'civilian' | 'worker' | 'clerk' | 'police' | 'swat' | 'gang';

export interface PedestrianSpawnSpec {
  id: string;
  role: NpcRole;
  x: number;
  y: number;
  z: number;
  yaw: number;
  shirtColor: string;
  pantsColor: string;
  skinTone: string;
  hairColor: string;
  hasHat: boolean;
  speed: number;
  patrolAxis: 'x' | 'z';
  gangCrew?: 'vipers' | 'kings';
  faceStyle?: FaceStyle;
  facialHair?: FacialHairStyle;
  shirtPattern?: ShirtPattern;
  hairStyle?: HairStyle;
  eyeColor?: string;
  voicePitch?: number;
  voiceRate?: number;
}

export interface PhysicsPropSpec {
  id: string;
  kind: 'crate' | 'cone' | 'barrel';
  x: number;
  y: number;
  z: number;
  radius: number;
  mass: number;
  color: string;
}

export interface CloudSpec {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  speed: number;
}

export interface PierSpec {
  x: number;
  z: number;
  width: number;
  length: number;
  y: number;
}

export interface FountainSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  style: 'plaza' | 'villa' | 'riverfront';
}

export interface RiverBridgeSpec {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  archHeight: number;
  axis: 'x' | 'z';
}

export interface CanalSpec {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  width: number;
  axis: 'x' | 'z';
  bridges: RiverBridgeSpec[];
}

export interface GondolaSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  summitX: number;
  summitY: number;
  summitZ: number;
  cableLiftHeight: number;
}

export interface WelcomeSignSpec {
  title: string;
  subtitle: string;
  accentColor: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface TownChunkSpec {
  chunkKey: string;
  corridor: 'north' | 'west';
  index: number;
  townName: string;
  countryLabel: string;
  roadMode: HighwayRoadMode;
  centerX: number;
  centerZ: number;
  welcomeSign: WelcomeSignSpec;
  roads: RoadSegment[];
  buildings: EnterableBuildingSpec[];
  houses: HouseLotSpec[];
  fountains: FountainSpec[];
  canal?: CanalSpec;
  gondolas?: VehicleSpawnSpec[];
  trees: TreeSpec[];
  lamps: StreetLampSpec[];
  crosswalks: CrosswalkSpec[];
}

export interface QuestSpec {
  id: string;
  starsRequired: 1 | 2 | 3 | 4 | 5;
  title: string;
  description: string;
  rewardCash: number;
  targetObjective: string;
  goalType: 'rob_atms' | 'rob_market_lkw' | 'survive_swat' | 'rob_bank_vault' | 'takedown_heli';
  goalCount: number;
  gpsId: string;
}

export interface WorldBlueprint {
  halfSize: number;
  seaLevel: number;
  coastX: number;
  roads: RoadSegment[];
  crosswalks: CrosswalkSpec[];
  signals: TrafficSignalSpec[];
  buildings: EnterableBuildingSpec[];
  houses: HouseLotSpec[];
  fountains: FountainSpec[];
  bridges: RiverBridgeSpec[];
  trees: TreeSpec[];
  lamps: StreetLampSpec[];
  vehicles: VehicleSpawnSpec[];
  pedestrians: PedestrianSpawnSpec[];
  props: PhysicsPropSpec[];
  clouds: CloudSpec[];
  piers: PierSpec[];
  gondola: GondolaSpec;
  gpsTargets: GpsTarget[];
  quests: QuestSpec[];
  playerSpawn: { x: number; y: number; z: number; yaw: number };
}

export interface AtmosphereState {
  hour: number;
  phaseLabel: 'Sunrise' | 'Daylight' | 'Sunset' | 'Night';
  sunElevation: number;
  sunAzimuth: number;
  sunIntensity: number;
  sunColor: string;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  skyTopColor: string;
  skyHorizonColor: string;
  fogColor: string;
  fogDensity: number;
  nightFactor: number;
  lampIntensity: number;
  exposure: number;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'car' | 'boat' | 'police' | 'truck' | 'swat' | 'heli' | 'gang' | 'remote_player';
  color?: string;
}

export interface MinimapPoi {
  x: number;
  z: number;
  emoji: string;
  label: string;
}

export interface HudSnapshot {
  money: number;
  health: number;
  armor: number;
  stamina: number;
  wantedStars: number;
  wantedHeat: number;
  activeWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  ammo: Record<WeaponId, number>;
  weaponWheelOpen: boolean;
  hour: number;
  timeFormatted: string;
  phaseLabel: AtmosphereState['phaseLabel'];
  weather: WeatherMode;
  weatherAuto: boolean;
  roadWetness: number;
  snowLevel: number;
  voiceEnabled: boolean;
  wearingSkis: boolean;
  ridingGondola: boolean;
  timeScale: number;
  inVehicle: boolean;
  isSwimming: boolean;
  vehicleName: string | null;
  vehicleKind: VehicleKind | null;
  speedMph: number;
  nearPrompt: string | null;
  nearStationKind: InteractKind | null;
  nearStationLabel: string | null;
  insideBuildingName: string | null;
  districtName: string;
  currentTownName: string;
  activeStreamedTowns: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  activeGps: GpsTarget | null;
  gpsDistanceMeters: number | null;
  radioStation: RadioStation;
  lightningFlash: number;
  heliActive: boolean;
  heliHp: number;
  swatCount: number;
  activeQuest: QuestSpec | null;
  questProgress: number;
  questCompletedIds: string[];
  statusBanner: string | null;
  npcSubtitle: { speaker: string; text: string } | null;
  welcomeSignBanner: { title: string; subtitle: string } | null;
  missionPassedInfo: { title: string; reward: number } | null;
  wastedReason: string | null;
  seekChase: {
    active: boolean;
    phase: 'alarm' | 'running' | 'escaped';
    timeRemaining: number;
    distToEscape: number;
    chaserDistance: number;
  } | null;
  minimapEntities: MinimapEntity[];
  minimapPois: MinimapPoi[];
  multiplayer?: MultiplayerHudInfo | null;
}
