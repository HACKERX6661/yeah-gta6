import {
  CanalSpec,
  EnterableBuildingSpec,
  FountainSpec,
  HighwayRoadMode,
  HouseLotSpec,
  RiverBridgeSpec,
  RoadSegment,
  StreetLampSpec,
  TownChunkSpec,
  TreeSpec,
  VehicleSpawnSpec,
  WallCollider,
} from './types';
import { CITY_ELEV, SEA_LEVEL, STREAM_STEP_METERS, groundHeightAt, mulberry32 } from './worldGen';

export interface TownSavedState {
  robbedStations: Record<string, number>;
  visitedCount: number;
}

const TOWN_PROFILES = [
  {
    name: 'Graz',
    welcome: 'WELCOME TO GRAZ',
    country: 'Steiermark · Austria',
    accent: '#ef4444',
    wallPal: ['#f8fafc', '#fde68a', '#f1f5f9', '#fed7aa'],
    roofPal: ['#b91c1c', '#991b1b', '#c2410c', '#7c2d12'],
    treeKind: 'pine' as const,
  },
  {
    name: 'Grado, Italy',
    welcome: 'BENVENUTI A GRADO',
    country: 'Adriatic Riviera · Italy',
    accent: '#22c55e',
    wallPal: ['#fef08a', '#fbcfe8', '#bae6fd', '#fed7aa'],
    roofPal: ['#c2410c', '#d97706', '#b45309', '#9a3412'],
    treeKind: 'palm' as const,
  },
  {
    name: 'Cortina',
    welcome: 'WELCOME TO CORTINA',
    country: 'Dolomite Alps · Italy',
    accent: '#38bdf8',
    wallPal: ['#f1f5f9', '#e2e8f0', '#fef3c7', '#ffedd5'],
    roofPal: ['#475569', '#78350f', '#991b1b', '#334155'],
    treeKind: 'pine' as const,
  },
  {
    name: 'Innsbruck',
    welcome: 'WILLKOMMEN IN INNSBRUCK',
    country: 'Tyrol Alpine Valley',
    accent: '#f59e0b',
    wallPal: ['#fce7f3', '#fef9c3', '#e0f2fe', '#f1f5f9'],
    roofPal: ['#991b1b', '#3f6212', '#1e3a8a', '#7c2d12'],
    treeKind: 'pine' as const,
  },
  {
    name: 'Trieste',
    welcome: 'BENVENUTI A TRIESTE',
    country: 'Gulf Harbor · Italy',
    accent: '#0ea5e9',
    wallPal: ['#fffbeb', '#fde68a', '#e2e8f0', '#fbcfe8'],
    roofPal: ['#b45309', '#dc2626', '#9a3412', '#475569'],
    treeKind: 'palm' as const,
  },
  {
    name: 'Verona',
    welcome: 'BENVENUTI A VERONA',
    country: 'Veneto District · Italy',
    accent: '#ec4899',
    wallPal: ['#fed7aa', '#fef08a', '#fecdd3', '#f8fafc'],
    roofPal: ['#9a3412', '#b91c1c', '#c2410c', '#7c2d12'],
    treeKind: 'pine' as const,
  },
];

function buildTownWallColliders(
  cx: number,
  cz: number,
  w: number,
  d: number,
  doorFacing: 'east' | 'west' | 'south' | 'north',
  doorW: number,
): WallCollider[] {
  const t = 0.7;
  if (doorFacing === 'east') {
    const segD = Math.max(1, (d - doorW) * 0.5);
    return [
      { x: cx - w * 0.5 + t * 0.5, z: cz, width: t, depth: d },
      { x: cx, z: cz - d * 0.5 + t * 0.5, width: w, depth: t },
      { x: cx, z: cz + d * 0.5 - t * 0.5, width: w, depth: t },
      { x: cx + w * 0.5 - t * 0.5, z: cz - doorW * 0.5 - segD * 0.5, width: t, depth: segD },
      { x: cx + w * 0.5 - t * 0.5, z: cz + doorW * 0.5 + segD * 0.5, width: t, depth: segD },
    ];
  }
  const segW = Math.max(1, (w - doorW) * 0.5);
  return [
    { x: cx, z: cz - d * 0.5 + t * 0.5, width: w, depth: t },
    { x: cx - w * 0.5 + t * 0.5, z: cz, width: t, depth: d },
    { x: cx + w * 0.5 - t * 0.5, z: cz, width: t, depth: d },
    { x: cx - doorW * 0.5 - segW * 0.5, z: cz + d * 0.5 - t * 0.5, width: segW, depth: t },
    { x: cx + doorW * 0.5 + segW * 0.5, z: cz + d * 0.5 - t * 0.5, width: segW, depth: t },
  ];
}

export function getTownChunkKey(corridor: 'north' | 'west', index: number): string {
  return `${corridor}_${index}`;
}

export function getRoadModeForChunk(corridor: 'north' | 'west', index: number): HighwayRoadMode {
  // Alternating Autobahn and Outer Country Road deterministically as requested
  if (corridor === 'west') {
    return index % 2 === 1 ? 'autobahn' : 'country';
  }
  return index % 2 === 0 ? 'autobahn' : 'country';
}

export function generateTownChunk(corridor: 'north' | 'west', index: number): TownChunkSpec {
  const chunkKey = getTownChunkKey(corridor, index);
  const seed = (corridor === 'north' ? 5000 : 9000) + index * 137;
  const rng = mulberry32(seed);
  const profileIdx = ((corridor === 'north' ? 0 : 1) + (index - 1) * 2) % TOWN_PROFILES.length;
  const profile = TOWN_PROFILES[profileIdx];
  const townName = index <= 3 ? profile.name : `${profile.name} ${index}`;
  const roadMode = getRoadModeForChunk(corridor, index);
  const highwayWidth = roadMode === 'autobahn' ? 18 : 12;

  const centerX = corridor === 'north' ? 16 : -index * STREAM_STEP_METERS;
  const centerZ = corridor === 'north' ? -index * STREAM_STEP_METERS : 16;

  const hasEwCanal = (profile.name === 'Grado, Italy' || profile.name === 'Verona') && corridor === 'west';
  const hasNsCanal = profile.name === 'Trieste' && corridor === 'north';

  let canal: CanalSpec | undefined;
  const bridges: RiverBridgeSpec[] = [];

  if (hasEwCanal) {
    const canalZ = centerZ + 48;
    for (const bx of [centerX - 48, centerX, centerX + 48]) {
      bridges.push({
        id: `${chunkKey}-bridge-${bx}`,
        x: bx,
        z: canalZ,
        width: bx === centerX ? 11 : 10,
        length: 21,
        archHeight: 1.15,
        axis: 'z',
      });
    }
    canal = {
      id: `${chunkKey}-canal`,
      x0: centerX - 96,
      z0: canalZ,
      x1: centerX + 96,
      z1: canalZ,
      width: 14,
      axis: 'x',
      bridges,
    };
  } else if (hasNsCanal) {
    const canalX = centerX + 48;
    for (const bz of [centerZ - 48, centerZ, centerZ + 48]) {
      bridges.push({
        id: `${chunkKey}-bridge-${bz}`,
        x: canalX,
        z: bz,
        width: bz === centerZ ? 11 : 10,
        length: 21,
        archHeight: 1.15,
        axis: 'x',
      });
    }
    canal = {
      id: `${chunkKey}-canal`,
      x0: canalX,
      z0: centerZ - 96,
      x1: canalX,
      z1: centerZ + 96,
      width: 14,
      axis: 'z',
      bridges,
    };
  }

  // Connecting highway segment from previous hub (or city edge) right into this town
  const roads: RoadSegment[] = [];
  if (corridor === 'north') {
    const startZ = index === 1 ? -456 : -(index - 1) * STREAM_STEP_METERS;
    roads.push({
      x0: 16,
      z0: startZ,
      x1: 16,
      z1: centerZ - 110,
      width: highwayWidth,
      isMainAvenue: true,
      hasDarkSection: roadMode === 'country',
      highwayMode: roadMode,
    });
    // Cross streets inside town (all 3 cross the N-S canal cleanly via arched bridges when Trieste)
    for (const tz of [centerZ - 48, centerZ, centerZ + 48]) {
      roads.push({
        x0: centerX - 88,
        z0: tz,
        x1: centerX + 88,
        z1: tz,
        width: 11,
        isMainAvenue: tz === centerZ,
        hasDarkSection: false,
      });
    }
    for (const tx of [centerX - 48, centerX + 48]) {
      if (hasNsCanal && tx === centerX + 48) continue;
      roads.push({
        x0: tx,
        z0: centerZ - 88,
        x1: tx,
        z1: centerZ + 88,
        width: 10,
        isMainAvenue: false,
        hasDarkSection: false,
      });
    }
  } else {
    const startX = index === 1 ? -556 : -(index - 1) * STREAM_STEP_METERS;
    roads.push({
      x0: startX,
      z0: 16,
      x1: centerX - 110,
      z1: 16,
      width: highwayWidth,
      isMainAvenue: true,
      hasDarkSection: roadMode === 'country',
      highwayMode: roadMode,
    });
    for (const tx of [centerX - 48, centerX, centerX + 48]) {
      roads.push({
        x0: tx,
        z0: centerZ - 88,
        x1: tx,
        z1: centerZ + 88,
        width: 11,
        isMainAvenue: tx === centerX,
        hasDarkSection: false,
      });
    }
    for (const tz of [centerZ - 48, centerZ + 48]) {
      if (hasEwCanal && tz === centerZ + 48) continue;
      roads.push({
        x0: centerX - 88,
        z0: tz,
        x1: centerX + 88,
        z1: tz,
        width: 10,
        isMainAvenue: false,
        hasDarkSection: false,
      });
    }
  }

  // Town Welcome Sign Arch right before entering the town limits
  const signX = corridor === 'north' ? centerX : centerX + 94;
  const signZ = corridor === 'north' ? centerZ + 94 : centerZ;
  const welcomeSign = {
    title: profile.welcome,
    subtitle: `${profile.country} · ${roadMode.toUpperCase()}`,
    accentColor: profile.accent,
    x: signX,
    y: groundHeightAt(signX, signZ),
    z: signZ,
    yaw: corridor === 'north' ? 0 : Math.PI / 2,
  };

  // Town Crosswalks
  const crosswalks = [
    { x: centerX, z: centerZ - 8, axis: 'x' as const, width: 11 },
    { x: centerX, z: centerZ + 8, axis: 'x' as const, width: 11 },
    { x: centerX - 8, z: centerZ, axis: 'z' as const, width: 11 },
    { x: centerX + 8, z: centerZ, axis: 'z' as const, width: 11 },
  ];

  // Enterable Bank, Armory & Market inside every generated town!
  const buildings: EnterableBuildingSpec[] = [
    {
      id: `${chunkKey}-bank`,
      kind: 'bank',
      name: `${townName} Sparkasse Bank`,
      x: centerX - 24,
      z: centerZ - 24,
      groundY: CITY_ELEV,
      width: 16,
      depth: 14,
      height: 7.4,
      doorFacing: 'east',
      doorWidth: 5.0,
      wallColor: profile.wallPal[0],
      accentColor: '#38bdf8',
      wallColliders: buildTownWallColliders(centerX - 24, centerZ - 24, 16, 14, 'east', 5.0),
      stations: [
        {
          id: `${chunkKey}-atm`,
          kind: 'bank_atm',
          label: `Press [E] to Hack ${townName} ATM ($1,400)`,
          x: centerX - 15.5,
          y: CITY_ELEV,
          z: centerZ - 19.5,
          buildingId: `${chunkKey}-bank`,
          cooldownSec: 0,
        },
        {
          id: `${chunkKey}-vault`,
          kind: 'bank_vault',
          label: `Press [E] to Crack ${townName} Bank Vault ($6,500)`,
          x: centerX - 28,
          y: CITY_ELEV,
          z: centerZ - 24,
          buildingId: `${chunkKey}-bank`,
          cooldownSec: 0,
        },
      ],
    },
    {
      id: `${chunkKey}-market`,
      kind: 'market',
      name: `${townName} Piazza Market`,
      x: centerX + 24,
      z: centerZ - 24,
      groundY: CITY_ELEV,
      width: 15,
      depth: 13,
      height: 5.6,
      doorFacing: 'south',
      doorWidth: 4.8,
      wallColor: profile.wallPal[1],
      accentColor: '#22c55e',
      wallColliders: buildTownWallColliders(centerX + 24, centerZ - 24, 15, 13, 'south', 4.8),
      stations: [
        {
          id: `${chunkKey}-register`,
          kind: 'market_register',
          label: `Press [E] to Rob ${townName} Market ($2,400)`,
          x: centerX + 24,
          y: CITY_ELEV,
          z: centerZ - 26.5,
          buildingId: `${chunkKey}-market`,
          cooldownSec: 0,
        },
        {
          id: `${chunkKey}-fruit`,
          kind: 'market_fruit',
          label: 'Press [E] to Grab Fresh Market Fruit (+25 HP)',
          x: centerX + 20,
          y: CITY_ELEV,
          z: centerZ - 22,
          buildingId: `${chunkKey}-market`,
          cooldownSec: 0,
        },
      ],
    },
    {
      id: `${chunkKey}-gunshop`,
      kind: 'gunshop',
      name: `${townName} Tactical Outfitter`,
      x: centerX - 24,
      z: centerZ + 24,
      groundY: CITY_ELEV,
      width: 14,
      depth: 12,
      height: 5.8,
      doorFacing: 'east',
      doorWidth: 4.6,
      wallColor: '#27272a',
      accentColor: '#f59e0b',
      wallColliders: buildTownWallColliders(centerX - 24, centerZ + 24, 14, 12, 'east', 4.6),
      stations: [
        {
          id: `${chunkKey}-gun`,
          kind: 'gun_counter',
          label: 'Press [E] to Open Outfitter Armory',
          x: centerX - 27,
          y: CITY_ELEV,
          z: centerZ + 24,
          buildingId: `${chunkKey}-gunshop`,
          cooldownSec: 0,
        },
      ],
    },
  ];

  // Piazza Fountain overlooking town center / canal
  const fountains: FountainSpec[] = [
    {
      id: `${chunkKey}-fountain-piazza`,
      x: centerX + 24,
      y: CITY_ELEV,
      z: centerZ + 24,
      radius: 3.3,
      style: 'plaza',
    },
  ];

  // Regional houses & villas (clear of Piazza Fountain & Canal!)
  const houses: HouseLotSpec[] = [];
  const houseSlots: Array<[number, number, number]> = [
    [centerX - 24, centerZ + 74, Math.PI],
    [centerX + 24, centerZ + 74, Math.PI],
    [centerX + 74, centerZ - 24, 0],
    [centerX + 74, centerZ + 24, Math.PI],
    [centerX - 68, centerZ - 24, 0],
    [centerX - 68, centerZ + 24, Math.PI],
    [centerX - 24, centerZ - 70, 0],
    [centerX + 24, centerZ - 70, 0],
    [centerX + 74, centerZ + 74, Math.PI],
  ];
  houseSlots.forEach(([hx, hz, yaw], i) => {
    const w = 11 + rng() * 4.5;
    const d = 10 + rng() * 3.5;
    const h = 5.5 + rng() * 5;
    const hasPool = rng() < 0.6;
    houses.push({
      id: `${chunkKey}-house-${i}`,
      x: hx,
      z: hz,
      groundY: CITY_ELEV,
      yaw,
      width: w,
      depth: d,
      height: h,
      style: i % 2 === 0 ? 'bungalow' : 'artdeco',
      wallColor: profile.wallPal[i % profile.wallPal.length],
      trimColor: '#ffffff',
      roofColor: profile.roofPal[i % profile.roofPal.length],
      hasGarden: true,
      hasPool,
      poolLocalX: hasPool ? 0 : undefined,
      poolLocalZ: hasPool ? -(d * 0.5 + 3.4) : undefined,
      hasSprinkler: false,
      sprinklerX: hx,
      sprinklerZ: hz,
      sprinklerY: CITY_ELEV,
    });
  });

  // Venetian Gondolas inside Italian Canal Towns
  const gondolas: VehicleSpawnSpec[] = [];
  if (canal) {
    if (canal.axis === 'x') {
      gondolas.push(
        {
          id: `${chunkKey}-gondola-moored`,
          kind: 'venetian_gondola',
          x: centerX + 24,
          y: SEA_LEVEL,
          z: canal.z0 - 3.6,
          yaw: Math.PI / 2,
          bodyColor: '#0f172a',
          isTraffic: false,
        },
        {
          id: `${chunkKey}-gondola-cruise-1`,
          kind: 'venetian_gondola',
          x: centerX - 24,
          y: SEA_LEVEL,
          z: canal.z0 + 1.8,
          yaw: Math.PI / 2,
          bodyColor: '#18181b',
          isTraffic: true,
          laneAxis: 'x',
          laneDir: 1,
        },
        {
          id: `${chunkKey}-gondola-cruise-2`,
          kind: 'venetian_gondola',
          x: centerX + 68,
          y: SEA_LEVEL,
          z: canal.z0 - 1.8,
          yaw: -Math.PI / 2,
          bodyColor: '#111827',
          isTraffic: true,
          laneAxis: 'x',
          laneDir: -1,
        },
      );
    } else {
      gondolas.push(
        {
          id: `${chunkKey}-gondola-moored`,
          kind: 'venetian_gondola',
          x: canal.x0 - 3.6,
          y: SEA_LEVEL,
          z: centerZ + 24,
          yaw: 0,
          bodyColor: '#0f172a',
          isTraffic: false,
        },
        {
          id: `${chunkKey}-gondola-cruise-1`,
          kind: 'venetian_gondola',
          x: canal.x0 + 1.8,
          y: SEA_LEVEL,
          z: centerZ - 24,
          yaw: 0,
          bodyColor: '#18181b',
          isTraffic: true,
          laneAxis: 'z',
          laneDir: 1,
        },
        {
          id: `${chunkKey}-gondola-cruise-2`,
          kind: 'venetian_gondola',
          x: canal.x0 - 1.8,
          y: SEA_LEVEL,
          z: centerZ + 68,
          yaw: Math.PI,
          bodyColor: '#111827',
          isTraffic: true,
          laneAxis: 'z',
          laneDir: -1,
        },
      );
    }
  }

  // Roadside Pine Forest bordering both sides of the connecting Autobahn / Country road!
  const trees: TreeSpec[] = [];
  const mainRoad = roads[0];
  const rdx = mainRoad.x1 - mainRoad.x0;
  const rdz = mainRoad.z1 - mainRoad.z0;
  const rLen = Math.hypot(rdx, rdz);
  const steps = Math.max(8, Math.floor(rLen / 34));
  const dirX = rdx / Math.max(1, rLen);
  const dirZ = rdz / Math.max(1, rLen);
  const perpX = -dirZ;
  const perpZ = dirX;

  for (let s = 0; s <= steps; s++) {
    const dAlong = (s / steps) * rLen;
    for (const side of [-1, 1]) {
      const lateral = highwayWidth * 0.5 + 10 + rng() * 18;
      const tx = mainRoad.x0 + dirX * dAlong + perpX * lateral * side;
      const tz = mainRoad.z0 + dirZ * dAlong + perpZ * lateral * side;
      trees.push({
        id: `${chunkKey}-tree-${s}-${side}`,
        x: tx,
        y: groundHeightAt(tx, tz),
        z: tz,
        kind: profile.treeKind === 'palm' && s > steps - 4 ? 'palm' : 'pine',
        scale: 0.95 + rng() * 0.6,
        yaw: rng() * Math.PI * 2,
        tintHex: profile.treeKind === 'palm' && s > steps - 4 ? '#22c55e' : '#14532d',
      });
    }
  }

  // Street lamps along town center & highway entrance
  const lamps: StreetLampSpec[] = [];
  for (let l = -70; l <= 70; l += 35) {
    const lx = corridor === 'north' ? centerX + 9 : centerX + l;
    const lz = corridor === 'north' ? centerZ + l : centerZ + 9;
    lamps.push({
      id: `${chunkKey}-lamp-${l}`,
      x: lx,
      y: CITY_ELEV,
      z: lz,
      yaw: corridor === 'north' ? Math.PI / 2 : 0,
      isDimStreet: roadMode === 'country',
      bulbColor: '#fde68a',
    });
  }

  return {
    chunkKey,
    corridor,
    index,
    townName,
    countryLabel: profile.country,
    roadMode,
    centerX,
    centerZ,
    welcomeSign,
    roads,
    buildings,
    houses,
    trees,
    lamps,
    crosswalks,
    fountains,
    canal,
    gondolas,
  };
}

/**
 * Computes which chunk indices along North and West corridors should currently be
 * actively rendered in Three.js based on player proximity, automatically unloading
 * left-behind towns (including Vice Coast itself when > 860m away!).
 */
export function computeStreamingVisibility(playerX: number, playerZ: number): {
  showHomeCity: boolean;
  activeChunks: Array<{ corridor: 'north' | 'west'; index: number; chunkKey: string }>;
} {
  const distFromHome = Math.hypot(playerX, playerZ);
  const showHomeCity = distFromHome < 860;
  const activeChunks: Array<{ corridor: 'north' | 'west'; index: number; chunkKey: string }> = [];

  // North corridor (x ~ 16, z negative)
  if (playerZ < 200 && Math.abs(playerX - 16) < 420) {
    const approxIdx = Math.max(1, Math.round(-playerZ / STREAM_STEP_METERS));
    for (let idx = Math.max(1, approxIdx - 1); idx <= approxIdx + 1; idx++) {
      const cz = -idx * STREAM_STEP_METERS;
      if (Math.hypot(playerX - 16, playerZ - cz) < 880) {
        activeChunks.push({ corridor: 'north', index: idx, chunkKey: getTownChunkKey('north', idx) });
      }
    }
  }

  // West corridor (z ~ 16, x negative)
  if (playerX < 200 && Math.abs(playerZ - 16) < 420) {
    const approxIdx = Math.max(1, Math.round(-playerX / STREAM_STEP_METERS));
    for (let idx = Math.max(1, approxIdx - 1); idx <= approxIdx + 1; idx++) {
      const cx = -idx * STREAM_STEP_METERS;
      if (Math.hypot(playerX - cx, playerZ - 16) < 880) {
        activeChunks.push({ corridor: 'west', index: idx, chunkKey: getTownChunkKey('west', idx) });
      }
    }
  }

  return { showHomeCity, activeChunks };
}
