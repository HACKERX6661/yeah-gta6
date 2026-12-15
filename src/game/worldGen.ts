import {
  AtmosphereState,
  CloudSpec,
  CrosswalkSpec,
  EnterableBuildingSpec,
  FaceStyle,
  FacialHairStyle,
  GondolaSpec,
  GpsTarget,
  HairStyle,
  HouseLotSpec,
  HouseStyle,
  PedestrianSpawnSpec,
  PhysicsPropSpec,
  PierSpec,
  QuestSpec,
  RoadSegment,
  ShirtPattern,
  StreetLampSpec,
  TimePreset,
  TrafficSignalSpec,
  TreeSpec,
  VehicleKind,
  VehicleSpawnSpec,
  WallCollider,
  WeaponId,
  WeaponSpec,
  WeatherMode,
  WorldBlueprint,
} from './types';

export const WORLD_HALF_SIZE = 720;
export const SEA_LEVEL = 0;
export const CITY_ELEV = 1.6;
export const COAST_START_X = 94;
export const WATER_EDGE_X = 136;

export const STREAM_STEP_METERS = 720;

export const GONDOLA_BASE = { x: -322, z: -150 };
export const GONDOLA_SUMMIT = { x: -502, z: -278 };

export const WEAPON_CATALOG: Record<Exclude<WeaponId, 'unarmed'>, WeaponSpec> = {
  knife: {
    id: 'knife',
    name: 'Tactical Combat Knife',
    shortName: 'Knife',
    price: 180,
    damage: 45,
    fireRateMs: 280,
    spread: 0,
    pellets: 1,
    range: 3.2,
    magSize: 999,
    isMelee: true,
  },
  pistol: {
    id: 'pistol',
    name: '9mm Tactical Pistol',
    shortName: '9mm',
    price: 450,
    damage: 30,
    fireRateMs: 240,
    spread: 0.014,
    pellets: 1,
    range: 110,
    magSize: 48,
  },
  smg: {
    id: 'smg',
    name: 'Micro-SMG Rapid',
    shortName: 'SMG',
    price: 1800,
    damage: 20,
    fireRateMs: 90,
    spread: 0.036,
    pellets: 1,
    range: 95,
    magSize: 180,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Combat Pump Shotgun',
    shortName: 'Shot',
    price: 2600,
    damage: 24,
    fireRateMs: 580,
    spread: 0.09,
    pellets: 6,
    range: 58,
    magSize: 36,
  },
  rifle: {
    id: 'rifle',
    name: 'Carbine Assault Rifle',
    shortName: 'Rifle',
    price: 4200,
    damage: 36,
    fireRateMs: 120,
    spread: 0.018,
    pellets: 1,
    range: 165,
    magSize: 160,
  },
  rpg: {
    id: 'rpg',
    name: 'RPG-7 Rocket Launcher',
    shortName: 'RPG',
    price: 8500,
    damage: 220,
    fireRateMs: 1100,
    spread: 0.006,
    pellets: 1,
    range: 200,
    magSize: 10,
    isExplosive: true,
  },
};

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Single source-of-truth terrain heightfield:
 * - Flat urban Vice Coast grid (-300..94 in X, -245..224 in Z)
 * - Snow-capped Mount Leonida Ski Peak at (-502, -278) rising smoothly up to ~74m with ski run east toward Base (-322, -156)
 * - Smooth drivable West Highway & North Spine Highway leading endlessly into streamed towns
 */
export function groundHeightAt(x: number, z: number): number {
  let h = CITY_ELEV;

  // East Ocean & South Bay (around Vice Coast only)
  if (x > COAST_START_X && z > -420) {
    const tCoast = smoothstep(COAST_START_X, WATER_EDGE_X + 28, x);
    h = CITY_ELEV * (1 - tCoast) + -8.5 * tCoast;
  }

  if (z > 224) {
    const tSouth = smoothstep(224, 276, z);
    h = Math.min(h, CITY_ELEV * (1 - tSouth) + -8.5 * tSouth);
  }

  // Smooth alpine ski mountain cone around (-502, -278) with flat 26m Summit plateau & zero slope bleed onto Base/Parkplatz
  const skiDx = x - GONDOLA_SUMMIT.x;
  const skiDz = z - GONDOLA_SUMMIT.z;
  const skiDist = Math.hypot(skiDx * 0.96, skiDz * 1.12);
  if (skiDist < 215) {
    const skiFactor = 1 - smoothstep(26, 215, skiDist);
    h = Math.max(h, CITY_ELEV + skiFactor * 64.0);
  }

  // Beyond core city into outer foothills / endless corridors:
  // Flatten along endless highway spines (x=16 North or z=16 West) and keep Ski Base Village (-336..94) dead flat
  const onWestCorridorRoad = x < -336 && Math.abs(z - 16) < 22;
  const onNorthCorridorRoad = z < -245 && Math.abs(x - 16) < 22;

  const westBeyond = x < -336 && x > -720 ? smoothstep(-336, -640, x) : 0;
  const coastFade = x > 55 ? 1 - smoothstep(55, 118, x) : 1;
  const northBeyond = z < -245 && z > -720 ? smoothstep(-245, -620, z) * coastFade : 0;

  // Streamed town hubs every 720m stay flat so buildings/streets/signs sit cleanly!
  let townFlatten = 1;
  if (z < -480 && Math.abs(x - 16) < 160) {
    const modZ = Math.abs((((-z) % STREAM_STEP_METERS) + STREAM_STEP_METERS) % STREAM_STEP_METERS);
    const distTownZ = Math.min(modZ, STREAM_STEP_METERS - modZ);
    if (distTownZ < 145) townFlatten = smoothstep(105, 145, distTownZ);
  }
  if (x < -560 && Math.abs(z - 16) < 160) {
    const modX = Math.abs((((-x) % STREAM_STEP_METERS) + STREAM_STEP_METERS) % STREAM_STEP_METERS);
    const distTownX = Math.min(modX, STREAM_STEP_METERS - modX);
    if (distTownX < 145) townFlatten = Math.min(townFlatten, smoothstep(105, 145, distTownX));
  }

  const westHwyRamp = x < -336 && x >= -620 && Math.abs(z - 16) < 22
    ? (x < -560 ? (1 - smoothstep(-560, -620, x)) : smoothstep(-336, -540, x)) * 22.0
    : 0;

  const westPassBlend = smoothstep(9, 26, Math.abs(z - 16));
  const northPassBlend = smoothstep(9, 26, Math.abs(x - 16));
  const mFactor = Math.max(westBeyond * westPassBlend, northBeyond * northPassBlend) * townFlatten;

  if ((mFactor > 0 && !onNorthCorridorRoad) || westHwyRamp > 0) {
    const ridge1 = Math.sin(x * 0.016 + 0.5) * Math.cos(z * 0.015 - 0.3);
    const ridge2 = Math.sin((x + z) * 0.032) * 0.4;
    const rawMountain = Math.max(0.28, 0.58 + 0.3 * ridge1 + 0.14 * ridge2);
    const peakHeight = rawMountain * 46.0 * mFactor;
    h = Math.max(h, CITY_ELEV + Math.max(peakHeight, westHwyRamp));
  }

  // Ensure roadside foothills along infinite North & West corridors stay scenic without burying the road
  if (onWestCorridorRoad && x < -620) h = CITY_ELEV;
  if (onNorthCorridorRoad) h = CITY_ELEV;

  return h;
}

/**
 * 5-component directional ocean swell matching GPU ocean shader in textures.ts.
 */
export function waveHeightAt(x: number, z: number, time: number): number {
  const w1 = Math.sin(x * 0.055 + z * 0.02 + time * 1.35) * 0.44;
  const w2 = Math.cos(z * 0.075 - x * 0.025 - time * 1.1) * 0.32;
  const w3 = Math.sin((x + z) * 0.14 + time * 2.05) * 0.18;
  const w4 = Math.cos((x * 0.24 - z * 0.19) + time * 2.75) * 0.09;
  const w5 = Math.sin(x * 0.42 + z * 0.38 - time * 3.4) * 0.04;
  return SEA_LEVEL + w1 + w2 + w3 + w4 + w5;
}

export function isOnRoad(x: number, z: number, roads: ReadonlyArray<RoadSegment>, margin = 0): boolean {
  for (const r of roads) {
    const minX = Math.min(r.x0, r.x1) - r.width / 2 - margin;
    const maxX = Math.max(r.x0, r.x1) + r.width / 2 + margin;
    const minZ = Math.min(r.z0, r.z1) - r.width / 2 - margin;
    const maxZ = Math.max(r.z0, r.z1) + r.width / 2 + margin;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      return true;
    }
  }
  return false;
}

export function getDistrictName(x: number, z: number): string {
  if (x > 134 || z > 246) return 'Leonida Bay';
  if (x > 92) return 'Vice Beach';
  if (x < -340) return 'Mount Leonida Summit';
  if (z < -240 || x < -260) return 'Pinecrest Forest';
  if (x >= -104 && x <= 20 && z >= -44 && z <= 76) return 'Neon Downtown';
  if (x < -104 && z > 76) return 'Little Havana Turf';
  if (x > 20) return 'Ocean Drive';
  return 'Palm Estates';
}

export function presetToHour(preset: TimePreset): number {
  switch (preset) {
    case 'sunrise':
      return 6.55;
    case 'day':
      return 13.5;
    case 'sunset':
      return 18.35;
    case 'night':
      return 23.0;
  }
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clampT = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * clampT);
  const g = Math.round(ag + (bg - ag) * clampT);
  const bl = Math.round(ab + (bb - ab) * clampT);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

/**
 * Calibrated anti-flashbang atmosphere: natural coastal daylight & warm golden sunrise/sunset
 * without blowing out roads/sidewalks with excessive sun/exposure intensity.
 */
export function computeAtmosphereState(hourRaw: number, weather: WeatherMode): AtmosphereState {
  const hour = ((hourRaw % 24) + 24) % 24;
  const dayAngle = ((hour - 6) / 24) * Math.PI * 2;
  const sinElev = Math.sin(dayAngle);
  const sunElevation = sinElev * 1.15;
  const sunAzimuth = 0.65 + (hour / 24) * Math.PI * 0.9;

  let phaseLabel: AtmosphereState['phaseLabel'] = 'Daylight';
  if (hour >= 5.0 && hour < 8.0) phaseLabel = 'Sunrise';
  else if (hour >= 17.0 && hour < 20.0) phaseLabel = 'Sunset';
  else if (hour >= 20.0 || hour < 5.0) phaseLabel = 'Night';

  const nightFactor = Math.max(0, Math.min(1, (-sinElev + 0.12) / 0.42));
  const goldenFactor = Math.max(0, 1 - Math.abs(sinElev) / 0.34) * (1 - nightFactor * 0.55);

  let skyTopColor = lerpHex('#1e40af', '#050814', nightFactor);
  let skyHorizonColor = lerpHex('#7dd3fc', '#0f172a', nightFactor);
  let sunColor = lerpHex('#fde6c4', '#7b93c9', nightFactor);
  let fogColor = lerpHex('#7fb4d9', '#0b1021', nightFactor);

  if (goldenFactor > 0.05) {
    skyTopColor = lerpHex(skyTopColor, '#354582', goldenFactor * 0.45);
    skyHorizonColor = lerpHex(skyHorizonColor, '#e0844e', goldenFactor * 0.82);
    sunColor = lerpHex(sunColor, '#f7c17e', goldenFactor * 0.82);
    fogColor = lerpHex(fogColor, '#c7835f', goldenFactor * 0.62);
  }

  let fogDensity = 0.0014 + nightFactor * 0.0015;
  let sunIntensity = Math.min(1.42, Math.max(0.28, sinElev * 0.98 + 0.4)) * (1 - nightFactor * 0.82);
  let hemiIntensity = 0.22 + (1 - nightFactor) * 0.48;

  if (weather === 'rain') {
    skyTopColor = lerpHex(skyTopColor, '#0b1120', 0.78);
    skyHorizonColor = lerpHex(skyHorizonColor, '#1e293b', 0.76);
    fogColor = lerpHex(fogColor, '#172033', 0.78);
    sunIntensity *= 0.38;
    hemiIntensity *= 0.62;
    fogDensity += 0.0022;
  } else if (weather === 'snow') {
    skyTopColor = lerpHex(skyTopColor, '#64748b', 0.68);
    skyHorizonColor = lerpHex(skyHorizonColor, '#cbd5e1', 0.65);
    fogColor = lerpHex(fogColor, '#94a3b8', 0.65);
    sunIntensity *= 0.58;
    hemiIntensity = Math.min(0.68, hemiIntensity * 0.92);
    fogDensity += 0.0024;
  }

  const lampIntensity = Math.max(
    0,
    Math.min(1, nightFactor * 1.2 + (weather === 'rain' ? 0.65 : weather === 'snow' ? 0.25 : 0)),
  );
  const exposure = 0.8 + (1 - nightFactor) * 0.08 - (weather === 'rain' ? 0.05 : 0);

  return {
    hour,
    phaseLabel,
    sunElevation,
    sunAzimuth,
    sunIntensity,
    sunColor,
    hemiSkyColor: skyTopColor,
    hemiGroundColor: weather === 'snow' ? '#94a3b8' : nightFactor > 0.5 ? '#0f172a' : '#3a342a',
    hemiIntensity,
    skyTopColor,
    skyHorizonColor,
    fogColor,
    fogDensity,
    nightFactor,
    lampIntensity,
    exposure,
  };
}

export function formatTimeOfDay(hourRaw: number): string {
  const hour = ((hourRaw % 24) + 24) % 24;
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function buildInteriorWallColliders(
  cx: number,
  cz: number,
  w: number,
  d: number,
  doorFacing: 'east' | 'south',
  doorW: number,
): WallCollider[] {
  const t = 0.7;
  if (doorFacing === 'east') {
    const segD = Math.max(1.2, (d - doorW) * 0.5);
    return [
      { x: cx - w * 0.5 + t * 0.5, z: cz, width: t, depth: d },
      { x: cx, z: cz - d * 0.5 + t * 0.5, width: w, depth: t },
      { x: cx, z: cz + d * 0.5 - t * 0.5, width: w, depth: t },
      { x: cx + w * 0.5 - t * 0.5, z: cz - doorW * 0.5 - segD * 0.5, width: t, depth: segD },
      { x: cx + w * 0.5 - t * 0.5, z: cz + doorW * 0.5 + segD * 0.5, width: t, depth: segD },
    ];
  }
  const segW = Math.max(1.2, (w - doorW) * 0.5);
  return [
    { x: cx, z: cz - d * 0.5 + t * 0.5, width: w, depth: t },
    { x: cx - w * 0.5 + t * 0.5, z: cz, width: t, depth: d },
    { x: cx + w * 0.5 - t * 0.5, z: cz, width: t, depth: d },
    { x: cx - doorW * 0.5 - segW * 0.5, z: cz + d * 0.5 - t * 0.5, width: segW, depth: t },
    { x: cx + doorW * 0.5 + segW * 0.5, z: cz + d * 0.5 - t * 0.5, width: segW, depth: t },
  ];
}

export function generateWorldBlueprint(seed = 2026): WorldBlueprint {
  const rng = mulberry32(seed);

  // 1. Vast Expanded 7x7 Road Grid + Out-of-Town Pine Forest & Drivable Mountain Summit Highway
  const nsCols = [-284, -224, -164, -104, -44, 16, 76];
  const ewRows = [-224, -164, -104, -44, 16, 76, 136, 196];
  const roads: RoadSegment[] = [];

  for (const x of nsCols) {
    const isOceanBlvd = x === 76;
    const isSpine = x === 16;
    roads.push({
      x0: x,
      z0: isSpine ? -460 : -234,
      x1: x,
      z1: 210,
      width: isOceanBlvd ? 14 : 12,
      isMainAvenue: isOceanBlvd || isSpine || x === -44 || x === -104,
      hasDarkSection: x <= -164,
    });
  }

  for (const z of ewRows) {
    const isCross = z === 16;
    const isSkiRoad = z === -164;
    roads.push({
      x0: isCross ? -560 : isSkiRoad ? -316 : -296,
      z0: z,
      x1: 82,
      z1: z,
      width: isSkiRoad ? 14 : 12,
      isMainAvenue: isCross || isSkiRoad || z === -44 || z === 76,
      hasDarkSection: z >= 196,
      isMountainRoad: isCross,
    });
  }

  // Zebra Crosswalks & Traffic Signals ("Ampeln") at downtown & ocean intersections
  const crosswalks: CrosswalkSpec[] = [];
  const signals: TrafficSignalSpec[] = [];
  const signalXs = [-104, -44, 16, 76];
  const signalZs = [-44, 16, 76, 136];
  let sigIdx = 0;

  for (const sx of signalXs) {
    for (const sz of signalZs) {
      signals.push({
        id: `sig-${sigIdx++}`,
        x: sx + 7.2,
        z: sz + 7.2,
        ewAxis: true,
      });
      crosswalks.push(
        { x: sx, z: sz - 8.2, axis: 'x', width: 11 },
        { x: sx, z: sz + 8.2, axis: 'x', width: 11 },
        { x: sx - 8.2, z: sz, axis: 'z', width: 11 },
        { x: sx + 8.2, z: sz, axis: 'z', width: 11 },
      );
    }
  }

  // 2. Piers extending over the water
  const piers: PierSpec[] = [
    { x: 124, z: 42, width: 8, length: 62, y: 1.85 },
    { x: 124, z: -26, width: 7, length: 58, y: 1.85 },
    { x: 124, z: 148, width: 8, length: 62, y: 1.85 },
  ];

  // 3. Enterable Walk-In Buildings
  const buildings: EnterableBuildingSpec[] = [
    {
      id: 'bldg-gunshop',
      kind: 'gunshop',
      name: 'Vice Armory Gun Shop',
      x: 56,
      z: -3,
      groundY: groundHeightAt(56, -3),
      width: 16,
      depth: 14,
      height: 6.2,
      doorFacing: 'east',
      doorWidth: 5.2,
      wallColor: '#27272a',
      accentColor: '#ef4444',
      wallColliders: buildInteriorWallColliders(56, -3, 16, 14, 'east', 5.2),
      stations: [
        {
          id: 'st-gun-counter',
          kind: 'gun_counter',
          label: 'Press [E] to Open Armory & Buy Weapons',
          x: 52.5,
          y: groundHeightAt(56, -3),
          z: -3,
          buildingId: 'bldg-gunshop',
          cooldownSec: 0,
        },
      ],
    },
    {
      id: 'bldg-bank',
      kind: 'bank',
      name: 'Leonida National Bank',
      x: 56,
      z: 35,
      groundY: groundHeightAt(56, 35),
      width: 18,
      depth: 16,
      height: 8.4,
      doorFacing: 'east',
      doorWidth: 5.6,
      wallColor: '#e2e8f0',
      accentColor: '#10b981',
      wallColliders: buildInteriorWallColliders(56, 35, 18, 16, 'east', 5.6),
      stations: [
        {
          id: 'st-bank-vault',
          kind: 'bank_vault',
          label: 'Press [E] to Crack Main Bank Vault ($45,000)',
          x: 50,
          y: groundHeightAt(56, 35),
          z: 35,
          buildingId: 'bldg-bank',
          cooldownSec: 60,
        },
        {
          id: 'st-bank-atm-lobby',
          kind: 'bank_atm',
          label: 'Press [E] to Hack Lobby ATM ($3,500)',
          x: 58.5,
          y: groundHeightAt(56, 35),
          z: 30,
          buildingId: 'bldg-bank',
          cooldownSec: 35,
        },
        {
          id: 'st-bank-atm-street',
          kind: 'bank_atm',
          label: 'Press [E] to Hack Street Automat ($3,500)',
          x: 68.5,
          y: groundHeightAt(68.5, 25),
          z: 25,
          buildingId: 'bldg-bank',
          cooldownSec: 35,
        },
      ],
    },
    {
      id: 'bldg-market',
      kind: 'market',
      name: 'Fresh Coast Fruit Market',
      x: 34,
      z: -3,
      groundY: groundHeightAt(34, -3),
      width: 15,
      depth: 14,
      height: 5.8,
      doorFacing: 'south',
      doorWidth: 5.0,
      wallColor: '#fef3c7',
      accentColor: '#14b8a6',
      wallColliders: buildInteriorWallColliders(34, -3, 15, 14, 'south', 5.0),
      stations: [
        {
          id: 'st-market-fruit',
          kind: 'market_fruit',
          label: 'Press [E] to Eat Fresh Fruit (+40 HP · $25)',
          x: 33,
          y: groundHeightAt(34, -3),
          z: -4.5,
          buildingId: 'bldg-market',
          cooldownSec: 4,
        },
        {
          id: 'st-market-reg',
          kind: 'market_register',
          label: 'Press [E] to Rob Market Register ($2,200)',
          x: 37.5,
          y: groundHeightAt(34, -3),
          z: -1.5,
          buildingId: 'bldg-market',
          cooldownSec: 40,
        },
      ],
    },
    {
      id: 'bldg-punsch-hut',
      kind: 'punsch_shop',
      name: 'Summit Punsch Ski Hut',
      x: -489,
      z: -265,
      groundY: groundHeightAt(-489, -265),
      width: 9.5,
      depth: 8.5,
      height: 4.6,
      doorFacing: 'south',
      doorWidth: 4.2,
      wallColor: '#7c4a26',
      accentColor: '#f59e0b',
      wallColliders: buildInteriorWallColliders(-489, -265, 9.5, 8.5, 'south', 4.2),
      stations: [
        {
          id: 'st-punsch-counter',
          kind: 'punsch_counter',
          label: 'Press [E] to Drink Hot Alpine Punsch (+50 HP · $15)',
          x: -489,
          y: groundHeightAt(-489, -265),
          z: -266.2,
          buildingId: 'bldg-punsch-hut',
          cooldownSec: 3,
        },
      ],
    },
  ];

  // 4. Expanded City Houses & Skyscrapers across the 6x7 City Block Grid
  const houses: HouseLotSpec[] = [];
  const wallPalettes: Record<HouseStyle, string[]> = {
    artdeco: ['#f5e6c8', '#f3c6dc', '#bcece3', '#f5da93', '#cce5f5'],
    modern: ['#d6dce3', '#cbd5e1', '#e2e8f0', '#d6d3d1'],
    bungalow: ['#f2df96', '#f2c99d', '#b7ebd0', '#b5dff5', '#f2bfc8'],
    tower: ['#94a3b8', '#64748b', '#cbd5e1', '#a8a29e'],
  };
  const roofPalettes: Record<HouseStyle, string[]> = {
    artdeco: ['#ec4899', '#06b6d4', '#f59e0b', '#a855f7'],
    modern: ['#334155', '#1e293b', '#475569'],
    bungalow: ['#c2410c', '#9a3412', '#0f766e', '#b45309'],
    tower: ['#1e293b', '#0f172a', '#334155'],
  };

  const blockXs = [-254, -194, -134, -74, -14, 46];
  const blockZs = [-194, -134, -74, -14, 46, 106, 166];
  let lotCounter = 0;

  for (let bz = 0; bz < blockZs.length; bz++) {
    for (let bx = 0; bx < blockXs.length; bx++) {
      const cx = blockXs[bx];
      const cz = blockZs[bz];
      const isDowntown = (bx === 3 || bx === 4) && (bz === 3 || bz === 4);
      const isCoastal = bx === 5;
      const isOuter = bx <= 1 || bz <= 1 || bz === 6;

      // Dense blocks downtown/coastal, 2 lots per block in suburbs so it scales cleanly
      const subOffsets: Array<[number, number, number]> = isOuter
        ? [
            [-11, -11, 0],
            [11, 11, Math.PI],
          ]
        : [
            [-11, -11, 0],
            [11, -11, Math.PI / 2],
            [-11, 11, -Math.PI / 2],
            [11, 11, Math.PI],
          ];

      for (const [ox, oz, baseYaw] of subOffsets) {
        const hx = cx + ox;
        const hz = cz + oz;

        const overlapsShop = buildings.some(
          (b) => Math.abs(hx - b.x) < b.width * 0.68 + 6 && Math.abs(hz - b.z) < b.depth * 0.68 + 6,
        );
        if (overlapsShop) continue;

        let style: HouseStyle = 'bungalow';
        if (isDowntown) {
          style = rng() < 0.65 ? 'tower' : 'artdeco';
        } else if (isCoastal) {
          style = rng() < 0.55 ? 'artdeco' : 'modern';
        } else {
          const r = rng();
          style = r < 0.48 ? 'bungalow' : r < 0.82 ? 'modern' : 'artdeco';
        }

        const width = style === 'tower' ? 13 + rng() * 3.5 : 10 + rng() * 3.5;
        const depth = style === 'tower' ? 13 + rng() * 3.5 : 9 + rng() * 3.5;
        const height =
          style === 'tower'
            ? 24 + rng() * 26
            : style === 'artdeco'
              ? 8.5 + rng() * 7
              : style === 'modern'
                ? 6.5 + rng() * 4.5
                : 4.2 + rng() * 2.4;

        const wCols = wallPalettes[style];
        const rCols = roofPalettes[style];
        const groundY = groundHeightAt(hx, hz);
        const hasGarden = style !== 'tower' && !isOuter;
        const hasSprinkler = hasGarden && rng() < 0.55;
        const sOffX = Math.cos(baseYaw) * (width * 0.5 + 2.1);
        const sOffZ = -Math.sin(baseYaw) * (depth * 0.5 + 2.1);

        houses.push({
          id: `house-${lotCounter++}`,
          x: hx,
          z: hz,
          groundY,
          yaw: baseYaw,
          width,
          depth,
          height,
          style,
          wallColor: wCols[Math.floor(rng() * wCols.length)],
          trimColor: style === 'artdeco' ? rCols[Math.floor(rng() * rCols.length)] : '#cbd5e1',
          roofColor: rCols[Math.floor(rng() * rCols.length)],
          hasGarden,
          hasSprinkler,
          sprinklerX: hx + (ox < 0 ? -width * 0.42 : width * 0.42) * 0.6 + sOffX * 0.25,
          sprinklerZ: hz + (oz < 0 ? -depth * 0.42 : depth * 0.42) * 0.6 + sOffZ * 0.25,
          sprinklerY: groundY,
        });
      }
    }
  }

  const overlapsStructure = (px: number, pz: number, pad: number): boolean => {
    for (const h of houses) {
      if (Math.abs(px - h.x) < h.width * 0.55 + pad && Math.abs(pz - h.z) < h.depth * 0.55 + pad) return true;
    }
    for (const b of buildings) {
      if (Math.abs(px - b.x) < b.width * 0.65 + pad && Math.abs(pz - b.z) < b.depth * 0.65 + pad) return true;
    }
    return false;
  };

  // 5. Grounded Trees: Coastal Palms + Dense Pine Forest on Foothills & Mountains
  const trees: TreeSpec[] = [];
  let treeIdx = 0;

  for (let z = -210; z <= 200; z += 18) {
    if (ewRows.some((ez) => Math.abs(z - ez) < 9)) continue;
    const tx = 86;
    trees.push({
      id: `tree-${treeIdx++}`,
      x: tx,
      y: groundHeightAt(tx, z),
      z,
      kind: 'palm',
      scale: 0.92 + rng() * 0.26,
      yaw: rng() * Math.PI * 2,
      tintHex: rng() < 0.5 ? '#22c55e' : '#16a34a',
    });
  }

  for (let i = 0; i < 48; i++) {
    const tx = 96 + rng() * 14;
    const tz = -210 + rng() * 410;
    if (Math.abs(tz - 42) < 8 || Math.abs(tz - -26) < 8 || Math.abs(tz - 148) < 8) continue;
    const ty = groundHeightAt(tx, tz);
    if (ty <= SEA_LEVEL + 0.35) continue;
    trees.push({
      id: `tree-${treeIdx++}`,
      x: tx,
      y: ty,
      z: tz,
      kind: 'palm',
      scale: 0.85 + rng() * 0.35,
      yaw: rng() * Math.PI * 2,
      tintHex: rng() < 0.5 ? '#4ade80' : '#22c55e',
    });
  }

  // Dense Pinecrest Forest in Northern & Western foothills & mountain slopes (skipping highway passes, piste, Parkplatz & Summit!)
  const pisteDx = GONDOLA_BASE.x - GONDOLA_SUMMIT.x;
  const pisteDz = GONDOLA_BASE.z - GONDOLA_SUMMIT.z;
  const pisteLenSq = Math.max(1, pisteDx * pisteDx + pisteDz * pisteDz);
  for (let i = 0; i < 220; i++) {
    const inWestForest = rng() < 0.55;
    const tx = inWestForest ? -620 + rng() * 310 : -520 + rng() * 590;
    const tz = inWestForest ? -460 + rng() * 680 : -600 + rng() * 340;
    if (isOnRoad(tx, tz, roads, 7)) continue;
    if (Math.abs(tz - 16) < 16 && tx < -300) continue; // Keep Mount Leonida switchback road clear!
    if (Math.abs(tx - 16) < 16 && tz < -230) continue;
    if (Math.abs(tx - (GONDOLA_BASE.x + 20)) < 15 && Math.abs(tz - -184) < 13) continue; // Keep Ski Chalet clearing open
    if (tx >= -320 && tx <= -286 && tz >= -158 && tz <= -126) continue; // Keep Ski Resort Parkplatz open
    if (Math.hypot(tx - GONDOLA_BASE.x, tz - GONDOLA_BASE.z) < 17) continue; // Keep Gondola Base clearing open
    if (Math.hypot(tx - GONDOLA_SUMMIT.x, tz - GONDOLA_SUMMIT.z) < 35) continue; // Keep Summit Village clearing open
    const projT = Math.max(0, Math.min(1, ((tx - GONDOLA_SUMMIT.x) * pisteDx + (tz - GONDOLA_SUMMIT.z) * pisteDz) / pisteLenSq));
    const pistePx = GONDOLA_SUMMIT.x + pisteDx * projT;
    const pistePz = GONDOLA_SUMMIT.z + pisteDz * projT;
    if (Math.hypot(tx - pistePx, tz - pistePz) < 26) continue; // Keep groomed Ski Piste & Slalom gates 100% obstacle-free!
    if (overlapsStructure(tx, tz, 4)) continue;
    const ty = groundHeightAt(tx, tz);
    if (ty < CITY_ELEV - 0.1 || ty > 38) continue;
    trees.push({
      id: `tree-${treeIdx++}`,
      x: tx,
      y: ty,
      z: tz,
      kind: 'pine',
      scale: 1.0 + rng() * 0.65,
      yaw: rng() * Math.PI * 2,
      tintHex: rng() < 0.5 ? '#15803d' : '#166534',
    });
  }

  // 6. Street Lamps (City Grid + Pinecrest Forest Highway)
  const lamps: StreetLampSpec[] = [];
  let lampIdx = 0;
  for (const x of [-104, -44, 16, 76]) {
    for (let z = -208; z <= 198; z += 44) {
      const lx = x + (x === 76 ? 8.2 : 6.8);
      if (isOnRoad(lx, z, roads, -0.5) || overlapsStructure(lx, z, 0.8)) continue;
      lamps.push({
        id: `lamp-${lampIdx++}`,
        x: lx,
        y: groundHeightAt(lx, z),
        z,
        yaw: Math.PI,
        isDimStreet: x === -104,
        bulbColor: x === 76 ? '#fef08a' : '#fde68a',
      });
    }
  }

  // 7. Vehicles: Cars, LKW Delivery Trucks, Parked & Cruising Boats
  const vehicles: VehicleSpawnSpec[] = [];
  const carPalette = ['#ec4899', '#06b6d4', '#f59e0b', '#e2e8f0', '#8b5cf6', '#ef4444', '#10b981'];
  const lkwPalette = ['#e2e8f0', '#0284c7', '#b45309', '#0f766e'];
  let vehIdx = 0;

  // Player starter cars cleanly parked along curb bays (clear > 4.2m from active traffic lanes!)
  const parkedCars: Array<{ kind: VehicleKind; x: number; z: number; yaw: number; color: string }> = [
    { kind: 'supercar', x: 83.4, z: 6, yaw: Math.PI, color: '#ec4899' },
    { kind: 'racecar', x: 83.4, z: 32, yaw: Math.PI, color: '#e11d48' },
    { kind: 'coupe', x: 83.4, z: -20, yaw: Math.PI, color: '#f59e0b' },
    { kind: 'suv', x: 23.5, z: 32, yaw: 0, color: '#06b6d4' },
    { kind: 'police', x: -36.5, z: 24, yaw: 0, color: '#18181b' },
    { kind: 'truck', x: 44, z: -18, yaw: Math.PI / 2, color: '#0f766e' },
    { kind: 'suv', x: -309.5, z: -138.2, yaw: 0, color: '#22c55e' }, // Ski Resort Parkplatz Bay 1
    { kind: 'coupe', x: -304.5, z: -138.2, yaw: 0, color: '#38bdf8' }, // Ski Resort Parkplatz Bay 2
    { kind: 'suv', x: -299.5, z: -138.2, yaw: 0, color: '#e2e8f0' }, // Ski Resort Parkplatz Bay 3
  ];
  for (const pc of parkedCars) {
    vehicles.push({
      id: `veh-${vehIdx++}`,
      kind: pc.kind,
      x: pc.x,
      y: groundHeightAt(pc.x, pc.z),
      z: pc.z,
      yaw: pc.yaw,
      bodyColor: pc.color,
      isTraffic: false,
    });
  }

  // City Avenue Traffic (variable density slots so roads cycle between Light, Normal & Rush Hour)
  const loopCars: VehicleSpawnSpec[] = [];
  for (const ax of [-104, -44, 16, 76]) {
    for (const laneDir of [1, -1] as const) {
      const lx = ax + laneDir * 2.9;
      for (const offsetZ of [-165, -80, -10, 75, 145]) {
        const roll = rng();
        const kind: VehicleKind =
          roll < 0.12 ? 'police' : roll < 0.42 ? 'coupe' : roll < 0.7 ? 'suv' : roll < 0.92 ? 'supercar' : 'racecar';
        loopCars.push({
          id: `veh-${vehIdx++}`,
          kind,
          x: lx,
          y: groundHeightAt(lx, offsetZ),
          z: offsetZ,
          yaw: laneDir === 1 ? 0 : Math.PI,
          bodyColor: kind === 'police' ? '#18181b' : carPalette[Math.floor(rng() * carPalette.length)],
          isTraffic: true,
          laneAxis: 'z',
          laneDir,
          routeKind: 'loop',
        });
      }
    }
  }
  loopCars.forEach((car, idx) => {
    // Deterministic interleaved trafficSlotNorm (0..1) so low density trims evenly across all avenues!
    car.trafficSlotNorm = ((idx * 7) % loopCars.length) / loopCars.length;
    vehicles.push(car);
  });

  // LKW Heavy Delivery Trucks driving smoothly in matching lanes along shops & out onto the Mountain Highway / North Pinecrest Forest!
  const lkwSpecs: Array<{ x: number; z: number; axis: 'x' | 'z'; dir: 1 | -1; color: string }> = [
    { x: 52, z: 13.0, axis: 'x', dir: -1, color: lkwPalette[0] },
    { x: -160, z: 19.0, axis: 'x', dir: 1, color: lkwPalette[1] },
    { x: -380, z: 13.0, axis: 'x', dir: -1, color: lkwPalette[2] }, // LKW climbing Mount Leonida highway!
    { x: 13.1, z: -185, axis: 'z', dir: -1, color: lkwPalette[3] }, // LKW heading north in Northbound lane (x=13.1)
    { x: 18.9, z: 55, axis: 'z', dir: 1, color: lkwPalette[0] }, // LKW heading south in Southbound lane (x=18.9)
    { x: 73.1, z: -55, axis: 'z', dir: -1, color: lkwPalette[1] }, // LKW cruising northbound along Ocean Blvd!
  ];
  for (const lk of lkwSpecs) {
    vehicles.push({
      id: `veh-${vehIdx++}`,
      kind: 'truck',
      x: lk.x,
      y: groundHeightAt(lk.x, lk.z),
      z: lk.z,
      yaw: lk.axis === 'x' ? (lk.dir === 1 ? Math.PI / 2 : -Math.PI / 2) : lk.dir === 1 ? 0 : Math.PI,
      bodyColor: lk.color,
      isTraffic: true,
      laneAxis: lk.axis,
      laneDir: lk.dir,
      routeKind: 'lkw_highway',
    });
  }

  // Docked & Cruising Boats + Offshore Luxury Yachts (all stealable by swimming up and pressing [F]!)
  const boatConfigs: Array<{
    kind: 'boat' | 'yacht';
    x: number;
    z: number;
    yaw: number;
    color: string;
    isTraffic: boolean;
    dir?: 1 | -1;
  }> = [
    { kind: 'boat', x: 158, z: 42, yaw: Math.PI / 2, color: '#f8fafc', isTraffic: false },
    { kind: 'boat', x: 156, z: -26, yaw: Math.PI / 3, color: '#38bdf8', isTraffic: false },
    { kind: 'boat', x: 156, z: 148, yaw: Math.PI / 2, color: '#f43f5e', isTraffic: false },
    { kind: 'yacht', x: 168, z: 8, yaw: Math.PI / 2, color: '#f8fafc', isTraffic: false },
    { kind: 'boat', x: 155, z: 96, yaw: Math.PI / 2.4, color: '#22c55e', isTraffic: false },
    { kind: 'yacht', x: 168, z: -92, yaw: Math.PI / 2.2, color: '#e2e8f0', isTraffic: false },
    { kind: 'boat', x: 192, z: -70, yaw: 0, color: '#fbbf24', isTraffic: true, dir: 1 },
    { kind: 'boat', x: 220, z: 85, yaw: Math.PI, color: '#f43f5e', isTraffic: true, dir: -1 },
    { kind: 'boat', x: 174, z: 15, yaw: 0, color: '#a855f7', isTraffic: true, dir: 1 },
    { kind: 'yacht', x: 245, z: -30, yaw: 0, color: '#f8fafc', isTraffic: true, dir: 1 },
    { kind: 'boat', x: 205, z: 165, yaw: Math.PI, color: '#06b6d4', isTraffic: true, dir: -1 },
    { kind: 'yacht', x: 268, z: 120, yaw: Math.PI, color: '#0f172a', isTraffic: true, dir: -1 },
  ];
  for (const b of boatConfigs) {
    vehicles.push({
      id: `veh-${vehIdx++}`,
      kind: b.kind,
      x: b.x,
      y: SEA_LEVEL,
      z: b.z,
      yaw: b.yaw,
      bodyColor: b.color,
      isTraffic: b.isTraffic,
      laneAxis: 'z',
      laneDir: b.dir ?? 1,
    });
  }

  // 8. Pedestrians, Town Workers, Shop Clerks & Rival Street Gangs (Diverse faces, outfits & voices!)
  const pedestrians: PedestrianSpawnSpec[] = [];
  const shirts = ['#ec4899', '#38bdf8', '#facc15', '#4ade80', '#f97316', '#f8fafc', '#a855f7', '#ef4444', '#14b8a6', '#6366f1'];
  const pants = ['#1e293b', '#334155', '#0f172a', '#78350f', '#f1f5f9', '#3f3f46'];
  const skins = ['#fde2c8', '#f3d2b3', '#e0ac84', '#c68652', '#8d5524', '#6b3e26'];
  const hairs = ['#18181b', '#451a03', '#b45309', '#d4d4d8', '#eab308', '#7c2d12'];
  const eyePalette = ['#1d4ed8', '#15803d', '#451a03', '#334155', '#0284c7'];
  const faceStyles: FaceStyle[] = ['smile', 'shades', 'glasses', 'smirk', 'serious', 'cheerful'];
  const facialHairs: FacialHairStyle[] = ['none', 'none', 'none', 'stubble', 'mustache', 'goatee'];
  const shirtPatterns: ShirtPattern[] = ['hawaiian', 'stripes', 'hoodie', 'jacket', 'jersey', 'solid'];
  const hairStyles: HairStyle[] = ['short', 'parted', 'bob', 'afro', 'mohawk'];
  let pedIdx = 0;

  // Pedestrians walking on sidewalks & crossing zebra crosswalks
  for (let i = 0; i < 36; i++) {
    const isCrossing = i % 3 === 0;
    const isEW = i % 2 === 0;
    let px: number;
    let pz: number;
    let axis: 'x' | 'z';
    if (isCrossing) {
      const sx = signalXs[i % signalXs.length];
      const sz = signalZs[Math.floor(i / 4) % signalZs.length];
      axis = isEW ? 'x' : 'z';
      px = isEW ? sx - 7 + rng() * 14 : sx + 8.2;
      pz = isEW ? sz + 8.2 : sz - 7 + rng() * 14;
    } else {
      axis = isEW ? 'x' : 'z';
      px = isEW ? -110 + rng() * 185 : [76, 16, -44, -104][i % 4] + (rng() < 0.5 ? -7.4 : 7.4);
      pz = isEW ? [16, -44, 76][i % 3] + (rng() < 0.5 ? -7.2 : 7.2) : -110 + rng() * 210;
    }
    pedestrians.push({
      id: `ped-${pedIdx++}`,
      role: 'civilian',
      x: px,
      y: groundHeightAt(px, pz),
      z: pz,
      yaw: axis === 'z' ? (rng() < 0.5 ? 0 : Math.PI) : rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2,
      shirtColor: shirts[Math.floor(rng() * shirts.length)],
      pantsColor: pants[Math.floor(rng() * pants.length)],
      skinTone: skins[Math.floor(rng() * skins.length)],
      hairColor: hairs[Math.floor(rng() * hairs.length)],
      hasHat: rng() < 0.25,
      faceStyle: faceStyles[Math.floor(rng() * faceStyles.length)],
      facialHair: facialHairs[Math.floor(rng() * facialHairs.length)],
      shirtPattern: shirtPatterns[Math.floor(rng() * shirtPatterns.length)],
      hairStyle: hairStyles[Math.floor(rng() * hairStyles.length)],
      eyeColor: eyePalette[Math.floor(rng() * eyePalette.length)],
      voicePitch: 0.78 + rng() * 0.48,
      voiceRate: 0.94 + rng() * 0.2,
      speed: 1.45 + rng() * 0.75,
      patrolAxis: axis,
    });
  }

  // Town Workers (Orange vests + yellow hardhats + varied faces)
  const workerSpots: Array<[number, number, 'x' | 'z']> = [
    [66, -12, 'z'],
    [66, 23, 'z'],
    [43, 6, 'x'],
    [25, 22, 'x'],
    [-132, 9, 'x'],
    [10, -52, 'z'],
    [-50, 22, 'x'],
    [-290, 22, 'x'],
  ];
  for (const [wx, wz, wax] of workerSpots) {
    pedestrians.push({
      id: `worker-${pedIdx++}`,
      role: 'worker',
      x: wx,
      y: groundHeightAt(wx, wz),
      z: wz,
      yaw: wax === 'x' ? Math.PI / 2 : 0,
      shirtColor: '#f97316',
      pantsColor: '#1e293b',
      skinTone: skins[pedIdx % skins.length],
      hairColor: hairs[pedIdx % hairs.length],
      hasHat: true,
      faceStyle: pedIdx % 3 === 0 ? 'serious' : pedIdx % 2 === 0 ? 'smirk' : 'smile',
      facialHair: pedIdx % 2 === 0 ? 'mustache' : 'stubble',
      shirtPattern: 'stripes',
      hairStyle: 'short',
      eyeColor: eyePalette[pedIdx % eyePalette.length],
      voicePitch: 0.8 + (pedIdx % 4) * 0.08,
      voiceRate: 1.0,
      speed: 1.15,
      patrolAxis: wax,
    });
  }

  // Street Gangs: Neon Vipers (Purple) in Neon Downtown & Palm Kings (Gold) in Little Havana Turf
  const gangSpots: Array<{ x: number; z: number; crew: 'vipers' | 'kings'; axis: 'x' | 'z' }> = [
    { x: -34, z: 32, crew: 'vipers', axis: 'z' },
    { x: -36, z: 38, crew: 'vipers', axis: 'x' },
    { x: -30, z: 44, crew: 'vipers', axis: 'z' },
    { x: -24, z: 54, crew: 'vipers', axis: 'x' },
    { x: -124, z: 96, crew: 'kings', axis: 'z' },
    { x: -130, z: 102, crew: 'kings', axis: 'x' },
    { x: -118, z: 112, crew: 'kings', axis: 'z' },
    { x: -136, z: 118, crew: 'kings', axis: 'x' },
  ];
  for (const g of gangSpots) {
    pedestrians.push({
      id: `gang-${pedIdx++}`,
      role: 'gang',
      gangCrew: g.crew,
      x: g.x,
      y: groundHeightAt(g.x, g.z),
      z: g.z,
      yaw: rng() * Math.PI * 2,
      shirtColor: g.crew === 'vipers' ? '#9333ea' : '#eab308',
      pantsColor: '#0f172a',
      skinTone: skins[pedIdx % skins.length],
      hairColor: hairs[pedIdx % hairs.length],
      hasHat: true,
      faceStyle: pedIdx % 2 === 0 ? 'shades' : 'serious',
      facialHair: pedIdx % 3 === 0 ? 'goatee' : 'stubble',
      shirtPattern: 'jacket',
      hairStyle: 'short',
      eyeColor: eyePalette[pedIdx % eyePalette.length],
      voicePitch: 0.78 + (pedIdx % 3) * 0.09,
      voiceRate: 1.08,
      speed: 1.3,
      patrolAxis: g.axis,
    });
  }

  // Shop Clerks inside Gun Shop, Bank, Fruit Market & Summit Punsch Ski Hut
  const clerkSpecs: Array<[string, number, number, number, string]> = [
    ['clerk-gun', 50.5, -3, Math.PI / 2, '#991b1b'],
    ['clerk-bank', 53.5, 40, Math.PI, '#1e3a8a'],
    ['clerk-market', 38.8, -1.5, -Math.PI / 2, '#0f766e'],
    ['clerk-punsch', -489, -268.1, 0, '#b45309'],
  ];
  for (const [cid, cx, cz, cyaw, shirt] of clerkSpecs) {
    pedestrians.push({
      id: cid,
      role: 'clerk',
      x: cx,
      y: groundHeightAt(cx, cz),
      z: cz,
      yaw: cyaw,
      shirtColor: shirt,
      pantsColor: '#09090b',
      skinTone: '#e0ac84',
      hairColor: '#18181b',
      hasHat: false,
      speed: 0,
      patrolAxis: 'z',
    });
  }

  // 9. Dynamic Pushable Physics Props
  const props: PhysicsPropSpec[] = [];
  let propIdx = 0;
  const coneSpots: Array<[number, number]> = [
    [68, -8], [68, 2], [68, 28], [68, 42], [41, 8], [28, 8], [71, 20], [-130, 10], [-288, 20],
  ];
  for (const [px, pz] of coneSpots) {
    props.push({
      id: `prop-cone-${propIdx++}`,
      kind: 'cone',
      x: px,
      y: groundHeightAt(px, pz),
      z: pz,
      radius: 0.35,
      mass: 8,
      color: '#f97316',
    });
  }
  const crateSpots: Array<[number, number]> = [
    [65.5, -10.5], [42.5, 4.8], [43.8, 4.8], [65.5, 25.0], [-133, 9.5], [-294, 18],
  ];
  for (const [px, pz] of crateSpots) {
    props.push({
      id: `prop-crate-${propIdx++}`,
      kind: 'crate',
      x: px,
      y: groundHeightAt(px, pz),
      z: pz,
      radius: 0.6,
      mass: 28,
      color: '#b45309',
    });
  }

  // 10. Clouds
  const clouds: CloudSpec[] = [];
  for (let c = 0; c < 42; c++) {
    clouds.push({
      x: -760 + rng() * 1520,
      y: 88 + rng() * 44,
      z: -720 + rng() * 1440,
      scaleX: 34 + rng() * 52,
      scaleY: 8 + rng() * 9,
      scaleZ: 20 + rng() * 32,
      speed: 1.6 + rng() * 2.6,
    });
  }

  // 11. GPS Waypoints
  const gondola: GondolaSpec = {
    baseX: GONDOLA_BASE.x,
    baseY: groundHeightAt(GONDOLA_BASE.x, GONDOLA_BASE.z),
    baseZ: GONDOLA_BASE.z,
    summitX: GONDOLA_SUMMIT.x,
    summitY: groundHeightAt(GONDOLA_SUMMIT.x, GONDOLA_SUMMIT.z),
    summitZ: GONDOLA_SUMMIT.z,
    cableLiftHeight: 6.0,
  };

  const gpsTargets: GpsTarget[] = [
    { id: 'gunshop', name: 'Vice Armory Gun Shop', x: 66, z: -3, district: 'Ocean Drive', kind: 'gunshop' },
    { id: 'bank', name: 'Leonida National Bank', x: 66, z: 35, district: 'Ocean Drive', kind: 'bank' },
    { id: 'market', name: 'Fresh Coast Fruit Market', x: 34, z: 8, district: 'Ocean Drive', kind: 'market' },
    { id: 'gondola', name: 'Alpine Ski Resort & Gondola', x: GONDOLA_BASE.x, z: GONDOLA_BASE.z, district: 'Monte Leonida Ski Resort', kind: 'gondola' },
    { id: 'punsch', name: 'Summit Punsch Ski Hut', x: -489, z: -265, district: 'Mount Leonida Summit', kind: 'punsch_shop' },
    { id: 'graz', name: 'Graz Town (North Hwy)', x: 16, z: -STREAM_STEP_METERS, district: 'Graz Alpine Town', kind: 'landmark' },
    { id: 'grado', name: 'Grado, Italy (West Autobahn)', x: -STREAM_STEP_METERS, z: 16, district: 'Grado Riviera, Italy', kind: 'landmark' },
    { id: 'pier', name: 'Starfish Boat Pier', x: 146, z: 42, district: 'Vice Beach', kind: 'landmark' },
    { id: 'gangturf', name: 'Neon Vipers Turf', x: -34, z: 38, district: 'Neon Downtown', kind: 'landmark' },
  ];

  // 12. 1-Star through 5-Star GTA Quests
  const quests: QuestSpec[] = [
    {
      id: 'quest-1star',
      starsRequired: 1,
      title: '1★ Automat Smash',
      description: 'Hack 2 Bank ATMs (Automats) inside or outside Leonida Bank & pocket fast cash.',
      rewardCash: 8000,
      targetObjective: 'Hack Bank ATMs (2)',
      goalType: 'rob_atms',
      goalCount: 2,
      gpsId: 'bank',
    },
    {
      id: 'quest-2star',
      starsRequired: 2,
      title: '2★ Market & LKW Hijack',
      description: 'Rob the Fresh Coast Fruit Market register, then hijack any delivery LKW Truck!',
      rewardCash: 15000,
      targetObjective: 'Rob Market + Drive LKW Truck',
      goalType: 'rob_market_lkw',
      goalCount: 2,
      gpsId: 'market',
    },
    {
      id: 'quest-3star',
      starsRequired: 3,
      title: '3★ SWAT Convoy Takedown',
      description: 'Escalate heat to 3★ SWAT response and neutralize 2 SWAT officers or armored vans.',
      rewardCash: 28000,
      targetObjective: 'Neutralize SWAT Forces (2)',
      goalType: 'survive_swat',
      goalCount: 2,
      gpsId: 'gunshop',
    },
    {
      id: 'quest-4star',
      starsRequired: 4,
      title: '4★ Leonida Bank Heist',
      description: 'Walk inside Leonida National Bank, crack the main steel Vault, and escape past SWAT!',
      rewardCash: 45000,
      targetObjective: 'Crack Bank Vault',
      goalType: 'rob_bank_vault',
      goalCount: 1,
      gpsId: 'bank',
    },
    {
      id: 'quest-5star',
      starsRequired: 5,
      title: '5★ Chopper Down',
      description: 'Reach maximum 5★ Heat, gear up at the Gun Shop, and shoot down the VCPD Helicopter!',
      rewardCash: 100000,
      targetObjective: 'Destroy 5★ Police Helicopter',
      goalType: 'takedown_heli',
      goalCount: 1,
      gpsId: 'gunshop',
    },
  ];

  const spawnX = 84.5;
  const spawnZ = 16;
  const playerSpawn = {
    x: spawnX,
    y: groundHeightAt(spawnX, spawnZ),
    z: spawnZ,
    yaw: Math.PI * 0.42,
  };

  return {
    halfSize: WORLD_HALF_SIZE,
    seaLevel: SEA_LEVEL,
    coastX: WATER_EDGE_X,
    roads,
    crosswalks,
    signals,
    buildings,
    houses,
    trees,
    lamps,
    vehicles,
    pedestrians,
    props,
    clouds,
    piers,
    gondola,
    gpsTargets,
    quests,
    playerSpawn,
  };
}

export function resolveWorldCollision(
  nextX: number,
  nextZ: number,
  radius: number,
  world: Pick<WorldBlueprint, 'halfSize' | 'houses' | 'buildings' | 'trees' | 'piers'>,
  isBoat: boolean,
  allowSwim = false,
): { x: number; z: number; hitStructure: boolean; hitTree: boolean } {
  // Endless highway corridors extend seamlessly North (along x=16) and West (along z=16)!
  const inNorthCorridor = nextZ < -260 && Math.abs(nextX - 16) < 280;
  const inWestCorridor = nextX < -310 && Math.abs(nextZ - 16) < 280;

  let x = inWestCorridor
    ? Math.min(world.halfSize - 14, nextX)
    : Math.max(-world.halfSize + 14, Math.min(world.halfSize - 14, nextX));
  let z = inNorthCorridor
    ? Math.min(world.halfSize - 14, nextZ)
    : Math.max(-world.halfSize + 14, Math.min(world.halfSize - 14, nextZ));

  if (inNorthCorridor) {
    x = Math.max(-240, Math.min(260, x));
  }
  if (inWestCorridor) {
    z = Math.max(-240, Math.min(260, z));
  }

  let hitStructure = false;
  let hitTree = false;

  if (isBoat) {
    const h = groundHeightAt(x, z);
    if (h > -1.0) {
      if (x < 150 && z < 248) {
        if (150 - x < 248 - z) x = 150;
        else z = 248;
      }
      hitStructure = true;
    }
    return { x, z, hitStructure, hitTree };
  }

  const onPier = world.piers.some(
    (p) => Math.abs(x - p.x) < p.length * 0.5 && Math.abs(z - p.z) < p.width * 0.5,
  );
  // Cars keep out of deep ocean water; swimming players wade & swim freely!
  if (!onPier && !allowSwim) {
    const h = groundHeightAt(x, z);
    if (h < -0.55) {
      if (x > 132) x = 132;
      if (z > 246) z = 246;
      hitStructure = true;
    }
  }

  const pushOutAABB = (cx: number, cz: number, w: number, d: number) => {
    const hx0 = cx - w * 0.5;
    const hx1 = cx + w * 0.5;
    const hz0 = cz - d * 0.5;
    const hz1 = cz + d * 0.5;
    const closestX = Math.max(hx0, Math.min(x, hx1));
    const closestZ = Math.max(hz0, Math.min(z, hz1));
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      hitStructure = true;
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        x = x < cx ? hx0 - radius : hx1 + radius;
      }
    }
  };

  for (const house of world.houses) {
    pushOutAABB(house.x, house.z, house.width, house.depth);
  }

  for (const b of world.buildings) {
    for (const wall of b.wallColliders) {
      pushOutAABB(wall.x, wall.z, wall.width, wall.depth);
    }
  }

  // Solid bounds for Monte Leonida Ski Chalet & Summit Gingerbread Model House
  pushOutAABB(GONDOLA_BASE.x + 20, -184, 12.6, 9.4);
  pushOutAABB(GONDOLA_SUMMIT.x + 10, GONDOLA_SUMMIT.z - 14, 4.4, 3.8);

  for (const tree of world.trees) {
    const tr = 0.48 * tree.scale;
    const dx = x - tree.x;
    const dz = z - tree.z;
    const minDist = radius + tr;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 0.0001) {
      hitTree = true;
      const dist = Math.sqrt(distSq);
      const push = minDist - dist;
      x += (dx / dist) * push;
      z += (dz / dist) * push;
    }
  }

  return { x, z, hitStructure, hitTree };
}
