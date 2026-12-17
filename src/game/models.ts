import * as THREE from 'three';
import {
  CanalSpec,
  CrosswalkSpec,
  EnterableBuildingSpec,
  FaceStyle,
  FacialHairStyle,
  FountainSpec,
  GondolaSpec,
  HairStyle,
  HouseLotSpec,
  NpcRole,
  PhysicsPropSpec,
  RiverBridgeSpec,
  RoadSegment,
  ShirtPattern,
  StreetLampSpec,
  TrafficSignalSpec,
  TreeSpec,
  VehicleKind,
  WeaponId,
  WelcomeSignSpec,
} from './types';
import {
  createRoadSignTexture,
  getCachedFaceTexture,
  getCachedRaceLiveryTexture,
  getCachedShirtTexture,
  WorldTexturePack,
} from './textures';
import { computeGondolaPose, gondolaCablePointAt } from './physics';
import { CITY_ELEV, isOnRoad, SEA_LEVEL } from './worldGen';

const GEO_CACHE = new Map<string, THREE.BufferGeometry>();
const MAT_CACHE = new Map<string, THREE.Material>();

function sharedGeo<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
  let g = GEO_CACHE.get(key) as T | undefined;
  if (!g) {
    g = factory();
    g.userData.shared = true;
    GEO_CACHE.set(key, g);
  }
  return g;
}

function sharedMat<T extends THREE.Material>(key: string, factory: () => T): T {
  let m = MAT_CACHE.get(key) as T | undefined;
  if (!m) {
    m = factory();
    m.userData.shared = true;
    MAT_CACHE.set(key, m);
  }
  return m;
}

const sBox = (w: number, h: number, d: number) =>
  sharedGeo(`box:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}`, () => new THREE.BoxGeometry(w, h, d));
const sCyl = (rt: number, rb: number, h: number, s = 8) =>
  sharedGeo(`cyl:${rt.toFixed(3)}:${rb.toFixed(3)}:${h.toFixed(3)}:${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const sCone = (r: number, h: number, s = 8) =>
  sharedGeo(`cone:${r.toFixed(3)}:${h.toFixed(3)}:${s}`, () => new THREE.ConeGeometry(r, h, s));
const sSphere = (r: number, ws = 8, hs = 6) =>
  sharedGeo(`sph:${r.toFixed(3)}:${ws}:${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
const sStdMat = (color: string, roughness = 0.7, metalness = 0, extra = '') =>
  sharedMat(`std:${color}:${roughness.toFixed(2)}:${metalness.toFixed(2)}:${extra}`, () =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness }),
  );

export interface HumanRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponAnchor: THREE.Group;
  setWeapon?: (w: WeaponId) => void;
  setSkis?: (enabled: boolean) => void;
}

export function buildWeaponMesh(weapon: WeaponId): THREE.Group {
  const g = new THREE.Group();
  if (weapon === 'unarmed') return g;
  const gunMetal = sStdMat('#18181b', 0.25, 0.78);
  const gripMat = sStdMat('#451a03', 0.8);

  if (weapon === 'knife') {
    const blade = new THREE.Mesh(sBox(0.025, 0.06, 0.34), sStdMat('#e2e8f0', 0.2, 0.85));
    blade.position.set(0, 0, 0.2);
    const handle = new THREE.Mesh(sBox(0.04, 0.05, 0.14), gripMat);
    handle.position.set(0, 0, 0.02);
    g.add(blade, handle);
  } else if (weapon === 'pistol') {
    const slide = new THREE.Mesh(sBox(0.06, 0.07, 0.28), gunMetal);
    slide.position.set(0, 0, 0.14);
    const grip = new THREE.Mesh(sBox(0.055, 0.14, 0.08), gripMat);
    grip.position.set(0, -0.08, 0.04);
    grip.rotation.x = 0.22;
    g.add(slide, grip);
  } else if (weapon === 'smg') {
    const body = new THREE.Mesh(sBox(0.08, 0.11, 0.42), gunMetal);
    body.position.set(0, 0, 0.18);
    const mag = new THREE.Mesh(sBox(0.05, 0.22, 0.06), gunMetal);
    mag.position.set(0, -0.14, 0.2);
    g.add(body, mag);
  } else if (weapon === 'shotgun') {
    const barrel = new THREE.Mesh(sBox(0.08, 0.09, 0.72), gunMetal);
    barrel.position.set(0, 0, 0.3);
    const pump = new THREE.Mesh(sBox(0.09, 0.09, 0.24), gripMat);
    pump.position.set(0, -0.02, 0.34);
    g.add(barrel, pump);
  } else if (weapon === 'rpg') {
    const tube = new THREE.Mesh(sCyl(0.07, 0.07, 1.15, 10), sStdMat('#3f6212', 0.65, 0.25));
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.06, 0.24);
    const warhead = new THREE.Mesh(sCone(0.09, 0.28, 10), sStdMat('#14532d', 0.55));
    warhead.rotation.x = Math.PI / 2;
    warhead.position.set(0, 0.06, 0.9);
    g.add(tube, warhead);
  } else {
    const receiver = new THREE.Mesh(sBox(0.08, 0.12, 0.78), gunMetal);
    receiver.position.set(0, 0, 0.34);
    const mag = new THREE.Mesh(sBox(0.05, 0.2, 0.08), gunMetal);
    mag.position.set(0, -0.14, 0.3);
    mag.rotation.x = -0.18;
    const scope = new THREE.Mesh(sBox(0.05, 0.06, 0.18), gunMetal);
    scope.position.set(0, 0.09, 0.26);
    g.add(receiver, mag, scope);
  }
  return g;
}

export function buildHumanGroup(opts: {
  role?: NpcRole;
  gangCrew?: 'vipers' | 'kings';
  isSeekChaser?: boolean;
  shirtColor: string;
  pantsColor: string;
  skinTone: string;
  hairColor: string;
  hasHat: boolean;
  faceStyle?: FaceStyle;
  facialHair?: FacialHairStyle;
  shirtPattern?: ShirtPattern;
  hairStyle?: HairStyle;
  eyeColor?: string;
}): HumanRig {
  const role = opts.role ?? 'civilian';
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.92;
  group.add(bodyPivot);

  const skinMat = sStdMat(opts.skinTone, 0.65);
  const shirtColor = role === 'swat' ? '#111827' : role === 'police' ? '#1e3a8a' : opts.shirtColor;
  const shirtPattern: ShirtPattern =
    role === 'swat' || role === 'police' ? 'solid' : opts.shirtPattern ?? 'solid';
  const shirtMat = sharedMat(`shirt:${shirtColor}:${shirtPattern}`, () => {
    const tex = getCachedShirtTexture(shirtColor, shirtPattern);
    return new THREE.MeshStandardMaterial({
      color: tex ? '#ffffff' : shirtColor,
      map: tex ?? undefined,
      roughness: 0.72,
    });
  });

  const faceStyle: FaceStyle =
    opts.faceStyle ?? (role === 'gang' ? 'shades' : role === 'police' ? 'serious' : 'smile');
  const facialHair: FacialHairStyle = opts.facialHair ?? 'none';
  const eyeColor = opts.eyeColor ?? '#3b82f6';
  const faceMat = sharedMat(
    `face:${opts.skinTone}:${faceStyle}:${facialHair}:${eyeColor}:${opts.hairColor}`,
    () => {
      const tex = getCachedFaceTexture({
        skinTone: opts.skinTone,
        faceStyle,
        facialHair,
        eyeColor,
        hairColor: opts.hairColor,
      });
      return new THREE.MeshStandardMaterial({
        color: tex ? '#ffffff' : opts.skinTone,
        map: tex ?? undefined,
        roughness: 0.62,
      });
    },
  );

  const pantsMat = sStdMat(role === 'swat' ? '#0f172a' : opts.pantsColor, 0.8);
  const shoeMat = sStdMat('#18181b', 0.6);
  const hairMat = sStdMat(opts.hairColor, 0.75);

  // Offset all limbs relative to bodyPivot (at hip/waist height 0.92m)
  const yOff = -0.92;

  const torso = new THREE.Mesh(sBox(0.46, 0.56, 0.24), shirtMat);
  torso.position.y = 1.15 + yOff;
  torso.castShadow = true;
  bodyPivot.add(torso);

  if (role === 'worker') {
    const vest = new THREE.Mesh(
      sBox(0.49, 0.44, 0.27),
      sharedMat('human:workerVest', () =>
        new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#ea580c', emissiveIntensity: 0.18, roughness: 0.55 }),
      ),
    );
    vest.position.y = 1.17 + yOff;
    bodyPivot.add(vest);
  } else if (role === 'swat') {
    const armor = new THREE.Mesh(sBox(0.5, 0.46, 0.29), sStdMat('#1e293b', 0.5, 0.25));
    armor.position.y = 1.18 + yOff;
    bodyPivot.add(armor);
  } else if (role === 'gang') {
    const bandanaCol = opts.gangCrew === 'vipers' ? '#c026d3' : '#facc15';
    const chain = new THREE.Mesh(
      sharedGeo('human:gangChain', () => new THREE.TorusGeometry(0.11, 0.02, 6, 12)),
      sStdMat(bandanaCol, 0.25, 0.65),
    );
    chain.rotation.x = Math.PI * 0.42;
    chain.position.set(0, 1.38 + yOff, 0.08);
    bodyPivot.add(chain);
  }

  const pelvis = new THREE.Mesh(sBox(0.42, 0.14, 0.22), pantsMat);
  pelvis.position.y = 0.84 + yOff;
  bodyPivot.add(pelvis);

  const neck = new THREE.Mesh(sCyl(0.065, 0.075, 0.1, 8), skinMat);
  neck.position.y = 1.46 + yOff;
  bodyPivot.add(neck);

  // phiStart = -PI/2 centers U=0.5 directly on +Z (face front!)
  const headGeo = sharedGeo(
    'human:headFrontSphere',
    () => new THREE.SphereGeometry(0.145, 14, 12, -Math.PI / 2, Math.PI * 2),
  );
  const head = new THREE.Mesh(headGeo, faceMat);
  head.position.y = 1.62 + yOff;
  head.castShadow = true;
  bodyPivot.add(head);

  if (role === 'worker') {
    const helmetMat = sStdMat('#facc15', 0.35);
    const helmet = new THREE.Mesh(
      sharedGeo('human:helmetCap', () => new THREE.SphereGeometry(0.162, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      helmetMat,
    );
    helmet.position.y = 1.65 + yOff;
    const brim = new THREE.Mesh(sCyl(0.19, 0.19, 0.025, 10), helmetMat);
    brim.position.y = 1.66 + yOff;
    bodyPivot.add(helmet, brim);
  } else if (role === 'swat') {
    const tacHelmet = new THREE.Mesh(
      sharedGeo('human:tacHelmet', () => new THREE.SphereGeometry(0.168, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      sStdMat('#0f172a', 0.45),
    );
    tacHelmet.position.y = 1.65 + yOff;
    const visorColor = opts.isSeekChaser ? '#ef4444' : '#38bdf8';
    const visorEmissive = opts.isSeekChaser ? '#ff1f5a' : '#0284c7';
    const visor = new THREE.Mesh(
      sBox(0.22, 0.08, 0.08),
      sharedMat(`human:visor:${opts.isSeekChaser ? 'seek' : 'swat'}`, () =>
        new THREE.MeshStandardMaterial({
          color: visorColor,
          emissive: visorEmissive,
          emissiveIntensity: opts.isSeekChaser ? 1.8 : 0.5,
        }),
      ),
    );
    visor.position.set(0, 1.63 + yOff, 0.13);
    bodyPivot.add(tacHelmet, visor);
  } else {
    const hairStyle = opts.hairStyle ?? 'short';
    if (hairStyle === 'afro') {
      const afro = new THREE.Mesh(
        sharedGeo('human:hairAfro', () => new THREE.SphereGeometry(0.185, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65)),
        hairMat,
      );
      afro.position.set(0, 1.66 + yOff, -0.02);
      bodyPivot.add(afro);
    } else if (hairStyle === 'mohawk') {
      const crest = new THREE.Mesh(sBox(0.06, 0.11, 0.24), hairMat);
      crest.position.set(0, 1.77 + yOff, -0.01);
      bodyPivot.add(crest);
    } else if (hairStyle === 'bob') {
      const cap = new THREE.Mesh(
        sharedGeo('human:hairCap', () => new THREE.SphereGeometry(0.154, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)),
        hairMat,
      );
      cap.position.y = 1.64 + yOff;
      const backHair = new THREE.Mesh(sBox(0.26, 0.22, 0.14), hairMat);
      backHair.position.set(0, 1.56 + yOff, -0.09);
      bodyPivot.add(cap, backHair);
    } else {
      const hair = new THREE.Mesh(
        sharedGeo('human:hairCap', () => new THREE.SphereGeometry(0.152, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.48)),
        hairMat,
      );
      hair.position.set(0, 1.65 + yOff, -0.01);
      bodyPivot.add(hair);
      if (hairStyle === 'parted') {
        const swoop = new THREE.Mesh(sBox(0.14, 0.05, 0.12), hairMat);
        swoop.position.set(0.04, 1.74 + yOff, 0.08);
        bodyPivot.add(swoop);
      }
    }

    if (role === 'gang') {
      const band = new THREE.Mesh(
        sCyl(0.156, 0.156, 0.07, 10),
        sStdMat(opts.gangCrew === 'vipers' ? '#a855f7' : '#eab308', 0.6),
      );
      band.position.y = 1.68 + yOff;
      bodyPivot.add(band);
    } else if (opts.hasHat || role === 'police') {
      const capMat = sStdMat(role === 'police' ? '#1e3a8a' : opts.shirtColor, 0.6);
      const crown = new THREE.Mesh(
        sharedGeo('human:capCrown', () => new THREE.SphereGeometry(0.158, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.48)),
        capMat,
      );
      crown.position.y = 1.66 + yOff;
      const brim = new THREE.Mesh(sBox(0.24, 0.025, 0.16), capMat);
      brim.position.set(0, 1.7 + yOff, 0.12);
      bodyPivot.add(crown, brim);
    }
  }

  const makeArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.3, 1.38 + yOff, 0);
    const sleeve = new THREE.Mesh(sBox(0.13, 0.24, 0.13), shirtMat);
    sleeve.position.y = -0.11;
    pivot.add(sleeve);
    const forearm = new THREE.Mesh(sBox(0.105, 0.32, 0.105), role === 'swat' ? pantsMat : skinMat);
    forearm.position.y = -0.37;
    pivot.add(forearm);
    bodyPivot.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const weaponAnchor = new THREE.Group();
  weaponAnchor.position.set(0, -0.5, 0.06);
  weaponAnchor.rotation.x = Math.PI * 0.5;
  rightArm.add(weaponAnchor);

  const setWeapon = (w: WeaponId) => {
    while (weaponAnchor.children.length > 0) {
      weaponAnchor.remove(weaponAnchor.children[0]);
    }
    if (w !== 'unarmed') {
      weaponAnchor.add(buildWeaponMesh(w));
      rightArm.rotation.x = -1.25;
    } else {
      rightArm.rotation.x = 0;
    }
  };

  if (role === 'swat') setWeapon('rifle');
  else if (role === 'police') setWeapon('pistol');
  else if (role === 'gang') setWeapon(opts.gangCrew === 'vipers' ? 'smg' : 'pistol');

  const skiMat = sStdMat('#e11d48', 0.35, 0.25);
  const skiTipMat = sStdMat('#f8fafc', 0.4);
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.12, 0.8 + yOff, 0);
    const leg = new THREE.Mesh(sBox(0.16, 0.68, 0.17), pantsMat);
    leg.position.y = -0.34;
    leg.castShadow = true;
    pivot.add(leg);
    const shoe = new THREE.Mesh(sBox(0.17, 0.12, 0.26), shoeMat);
    shoe.position.set(0, -0.74, 0.04);
    pivot.add(shoe);
    const ski = new THREE.Mesh(sBox(0.13, 0.04, 1.72), skiMat);
    ski.position.set(0, -0.81, 0.14);
    const tip = new THREE.Mesh(sBox(0.13, 0.04, 0.22), skiTipMat);
    tip.position.set(0, -0.76, 1.06);
    tip.rotation.x = -0.35;
    const skiGroup = new THREE.Group();
    skiGroup.add(ski, tip);
    skiGroup.visible = false;
    skiGroup.name = 'ski-attach';
    pivot.add(skiGroup);

    bodyPivot.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Optional ski poles attached to arms
  const poleMat = sStdMat('#94a3b8', 0.3, 0.7);
  const makePole = (arm: THREE.Group) => {
    const p = new THREE.Mesh(sCyl(0.015, 0.012, 1.15, 6), poleMat);
    p.position.set(0, -0.72, 0.28);
    p.rotation.x = -0.45;
    p.visible = false;
    p.name = 'ski-pole';
    arm.add(p);
    return p;
  };
  const leftPole = makePole(leftArm);
  const rightPole = makePole(rightArm);

  const setSkis = (enabled: boolean) => {
    for (const leg of [leftLeg, rightLeg]) {
      const s = leg.getObjectByName('ski-attach');
      if (s) s.visible = enabled;
    }
    leftPole.visible = enabled;
    rightPole.visible = enabled;
  };

  return { group, bodyPivot, leftArm, rightArm, leftLeg, rightLeg, weaponAnchor, setWeapon, setSkis };
}

export interface VehicleRig {
  group: THREE.Group;
  chassisPivot: THREE.Group;
  wheels: THREE.Object3D[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  lightbarMat: THREE.MeshStandardMaterial | null;
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
}

export function buildVehicleGroup(kind: VehicleKind, bodyColor: string): VehicleRig {
  const group = new THREE.Group();
  const chassisPivot = new THREE.Group();
  group.add(chassisPivot);
  const wheels: THREE.Object3D[] = [];

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fefce8',
    emissive: '#fef08a',
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });

  if (kind === 'venetian_gondola') {
    // Authentic Handcrafted Venetian Gondola (crescent black hull, 6-pronged silver ferro, velvet armchair, brass lantern, forcola & oar)
    const hullBlackMat = new THREE.MeshPhysicalMaterial({
      color: bodyColor || '#0f172a',
      metalness: 0.25,
      roughness: 0.18,
      clearcoat: 1.0,
    });
    const walnutMat = sStdMat('#5c3416', 0.55);
    const velvetRedMat = sStdMat('#9f1239', 0.82);
    const goldTrimMat = sStdMat('#eab308', 0.22, 0.88);
    const ferroSilverMat = sStdMat('#e2e8f0', 0.16, 0.92);

    const gShape = new THREE.Shape();
    gShape.moveTo(0, -3.7);
    gShape.quadraticCurveTo(0.72, -1.6, 0.64, 0.1);
    gShape.quadraticCurveTo(0.56, 2.1, 0, 3.85);
    gShape.quadraticCurveTo(-0.56, 2.1, -0.64, 0.1);
    gShape.quadraticCurveTo(-0.72, -1.6, 0, -3.7);
    gShape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(gShape, {
      depth: 0.58,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.08,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullBlackMat);
    hull.position.y = 0.44;
    hull.castShadow = true;
    chassisPivot.add(hull);

    // Upturned Bow & Stern Finial Sweeps
    const bowSweep = new THREE.Mesh(sBox(0.18, 0.65, 0.62), hullBlackMat);
    bowSweep.position.set(0, 0.58, 3.65);
    bowSweep.rotation.x = -0.52;
    const sternSweep = new THREE.Mesh(sBox(0.18, 0.62, 0.56), hullBlackMat);
    sternSweep.position.set(0, 0.56, -3.55);
    sternSweep.rotation.x = 0.48;
    chassisPivot.add(bowSweep, sternSweep);

    // Iconic 6-Pronged Silver Venetian Ferro Prow Ornament
    const ferroStem = new THREE.Mesh(sBox(0.06, 0.88, 0.18), ferroSilverMat);
    ferroStem.position.set(0, 1.02, 3.92);
    const ferroTop = new THREE.Mesh(sBox(0.07, 0.24, 0.38), ferroSilverMat);
    ferroTop.position.set(0, 1.38, 3.98);
    chassisPivot.add(ferroStem, ferroTop);
    for (let p = 0; p < 5; p++) {
      const prong = new THREE.Mesh(sBox(0.06, 0.055, 0.22), ferroSilverMat);
      prong.position.set(0, 0.72 + p * 0.11, 4.02);
      chassisPivot.add(prong);
    }

    // Walnut Gunwale Decking + Gold Filigree Side Trim
    const deckWood = new THREE.Mesh(sBox(0.92, 0.08, 4.2), walnutMat);
    deckWood.position.set(0, 0.36, -0.05);
    chassisPivot.add(deckWood);
    for (const sx of [-0.58, 0.58]) {
      const stripe = new THREE.Mesh(sBox(0.05, 0.09, 4.4), goldTrimMat);
      stripe.position.set(sx, 0.46, 0);
      chassisPivot.add(stripe);
    }

    // Crimson Velvet Passenger Armchair & Side Cushions
    const seatBase = new THREE.Mesh(sBox(0.84, 0.22, 0.72), velvetRedMat);
    seatBase.position.set(0, 0.52, -0.35);
    const seatBack = new THREE.Mesh(sBox(0.84, 0.55, 0.16), velvetRedMat);
    seatBack.position.set(0, 0.78, -0.66);
    seatBack.rotation.x = -0.14;
    chassisPivot.add(seatBase, seatBack);
    for (const ax of [-0.42, 0.42]) {
      const arm = new THREE.Mesh(sBox(0.1, 0.26, 0.72), goldTrimMat);
      arm.position.set(ax, 0.68, -0.36);
      chassisPivot.add(arm);
    }
    const bowBench = new THREE.Mesh(sBox(0.76, 0.14, 0.95), velvetRedMat);
    bowBench.position.set(0, 0.46, 0.85);
    chassisPivot.add(bowBench);

    // Ornate Brass Bow Lantern
    const lanternPost = new THREE.Mesh(sCyl(0.035, 0.045, 0.42, 6), goldTrimMat);
    lanternPost.position.set(0, 0.65, 2.35);
    const lanternBulb = new THREE.Mesh(sBox(0.18, 0.22, 0.18), headlightMat);
    lanternBulb.position.set(0, 0.92, 2.35);
    chassisPivot.add(lanternPost, lanternBulb);

    // Starboard Stern Forcola Oarlock & Long Wooden Gondolier Oar (Remo)
    const forcola = new THREE.Mesh(sBox(0.12, 0.45, 0.18), walnutMat);
    forcola.position.set(0.46, 0.66, -1.95);
    const oar = new THREE.Mesh(sCyl(0.03, 0.04, 3.6, 6), walnutMat);
    oar.position.set(0.72, 0.42, -1.65);
    oar.rotation.x = 0.88;
    oar.rotation.z = -0.32;
    const paddle = new THREE.Mesh(sBox(0.18, 0.04, 0.72), walnutMat);
    paddle.position.set(1.12, -0.45, -2.75);
    paddle.rotation.x = 0.88;
    chassisPivot.add(forcola, oar, paddle);

    return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat: null };
  }

  if (kind === 'boat' || kind === 'yacht') {
    const isYacht = kind === 'yacht';
    const hullShape = new THREE.Shape();
    if (isYacht) {
      hullShape.moveTo(-1.75, -4.4);
      hullShape.lineTo(1.75, -4.4);
      hullShape.lineTo(1.92, 1.4);
      hullShape.lineTo(0, 5.1);
      hullShape.lineTo(-1.92, 1.4);
      hullShape.closePath();
    } else {
      hullShape.moveTo(-1.35, -3.1);
      hullShape.lineTo(1.35, -3.1);
      hullShape.lineTo(1.48, 0.8);
      hullShape.lineTo(0, 3.6);
      hullShape.lineTo(-1.48, 0.8);
      hullShape.closePath();
    }

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: isYacht ? 1.15 : 0.82,
      bevelEnabled: true,
      bevelThickness: 0.18,
      bevelSize: 0.16,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);

    const hullMat = new THREE.MeshStandardMaterial({
      color: bodyColor,
      metalness: 0.3,
      roughness: 0.24,
    });
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = isYacht ? 0.62 : 0.42;
    hull.castShadow = true;
    chassisPivot.add(hull);

    const deck = new THREE.Mesh(
      sBox(isYacht ? 2.95 : 2.15, 0.12, isYacht ? 6.8 : 4.1),
      sStdMat('#92623a', 0.68),
    );
    deck.position.set(0, isYacht ? 0.78 : 0.56, isYacht ? -0.45 : -0.35);
    chassisPivot.add(deck);

    const glassMat = sStdMat('#0f172a', 0.08, 0.25);

    if (isYacht) {
      const cabinSuper = new THREE.Mesh(sBox(2.65, 1.05, 3.3), sStdMat('#f8fafc', 0.28));
      cabinSuper.position.set(0, 1.32, 0.15);
      chassisPivot.add(cabinSuper);

      const bridgeGlass = new THREE.Mesh(sBox(2.72, 0.52, 2.75), glassMat);
      bridgeGlass.position.set(0, 1.44, 0.35);
      chassisPivot.add(bridgeGlass);

      const flyRoof = new THREE.Mesh(sBox(2.4, 0.12, 2.5), sStdMat('#e2e8f0', 0.3));
      flyRoof.position.set(0, 1.9, -0.05);
      chassisPivot.add(flyRoof);

      // Radar arch + sun loungers + chrome rails
      const arch = new THREE.Mesh(sBox(2.55, 0.68, 0.26), sStdMat('#f8fafc', 0.25));
      arch.position.set(0, 2.25, -0.95);
      chassisPivot.add(arch);

      const radar = new THREE.Mesh(sCyl(0.28, 0.28, 0.16, 10), sStdMat('#e2e8f0', 0.3));
      radar.position.set(0, 2.66, -0.95);
      chassisPivot.add(radar);

      const lounger = new THREE.Mesh(sBox(1.8, 0.22, 1.45), sStdMat('#f1f5f9', 0.5));
      lounger.position.set(0, 0.96, 2.7);
      chassisPivot.add(lounger);

      const swimPlatform = new THREE.Mesh(sBox(2.9, 0.18, 0.75), sStdMat('#92623a', 0.7));
      swimPlatform.position.set(0, 0.36, -4.65);
      chassisPivot.add(swimPlatform);

      for (const nx of [-0.95, 0.95]) {
        const rail = new THREE.Mesh(sBox(0.06, 0.22, 2.4), sStdMat('#e2e8f0', 0.2, 0.8));
        rail.position.set(nx, 1.0, 2.8);
        chassisPivot.add(rail);
      }
    } else {
      const windshield = new THREE.Mesh(sBox(2.1, 0.52, 0.12), glassMat);
      windshield.position.set(0, 0.92, 0.95);
      windshield.rotation.x = -0.45;
      chassisPivot.add(windshield);

      const consoleMesh = new THREE.Mesh(sBox(1.1, 0.58, 0.75), sStdMat('#f8fafc', 0.35));
      consoleMesh.position.set(0, 0.84, 0.35);
      chassisPivot.add(consoleMesh);

      const stripe = new THREE.Mesh(sBox(2.2, 0.12, 3.8), sStdMat('#0f172a', 0.35));
      stripe.position.set(0, 0.54, -0.6);
      chassisPivot.add(stripe);

      const motorMat = sStdMat('#18181b', 0.35, 0.6);
      for (const mx of [-0.52, 0.52]) {
        const motor = new THREE.Mesh(sBox(0.38, 0.78, 0.46), motorMat);
        motor.position.set(mx, 0.55, -3.28);
        chassisPivot.add(motor);
      }
    }

    return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat: null };
  }

  if (kind === 'helicopter') {
    const hullMat = new THREE.MeshPhysicalMaterial({
      color: bodyColor || '#0ea5e9',
      metalness: 0.45,
      roughness: 0.22,
      clearcoat: 0.9,
      envMapIntensity: 1.3,
    });
    const stripeMat = sStdMat('#f8fafc', 0.35, 0.15);
    const canopyMat = new THREE.MeshPhysicalMaterial({
      color: '#1e293b',
      metalness: 0.22,
      roughness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
    });
    const metalMat = sStdMat('#334155', 0.32, 0.78);
    const lightbarMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });

    // Fuselage pod & white side stripes
    const pod = new THREE.Mesh(sBox(2.05, 1.58, 4.15), hullMat);
    pod.position.set(0, 1.36, 0.1);
    pod.castShadow = true;
    chassisPivot.add(pod);

    const noseSlope = new THREE.Mesh(sBox(1.82, 0.78, 1.15), hullMat);
    noseSlope.position.set(0, 0.95, 2.38);
    noseSlope.rotation.x = 0.22;
    chassisPivot.add(noseSlope);

    const stripe = new THREE.Mesh(sBox(2.1, 0.28, 3.6), stripeMat);
    stripe.position.set(0, 1.15, -0.05);
    chassisPivot.add(stripe);

    // Panoramic cockpit glass canopy
    const canopy = new THREE.Mesh(sSphere(1.06, 12, 10), canopyMat);
    canopy.scale.set(0.92, 0.74, 1.24);
    canopy.position.set(0, 1.48, 1.65);
    chassisPivot.add(canopy);

    // Top turbine housing + twin exhaust nozzles
    const turbine = new THREE.Mesh(sBox(1.22, 0.48, 2.1), metalMat);
    turbine.position.set(0, 2.32, -0.3);
    chassisPivot.add(turbine);
    for (const ex of [-0.36, 0.36]) {
      const exhaust = new THREE.Mesh(sCyl(0.14, 0.16, 0.55, 8), metalMat);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(ex, 2.3, -1.52);
      chassisPivot.add(exhaust);
    }

    // Tail boom, vertical fin & horizontal stabilizer
    const tailBoom = new THREE.Mesh(sBox(0.42, 0.46, 4.45), hullMat);
    tailBoom.position.set(0, 1.64, -3.95);
    chassisPivot.add(tailBoom);

    const hStab = new THREE.Mesh(sBox(2.2, 0.1, 0.52), stripeMat);
    hStab.position.set(0, 1.68, -5.45);
    chassisPivot.add(hStab);

    const fin = new THREE.Mesh(sBox(0.16, 1.32, 0.85), hullMat);
    fin.position.set(0, 2.12, -5.95);
    fin.rotation.x = -0.22;
    chassisPivot.add(fin);

    // Landing skids + 4 angled struts (bottom rests flush on y=0)
    for (const sx of [-1.02, 1.02]) {
      const skid = new THREE.Mesh(sCyl(0.065, 0.065, 3.9, 8), metalMat);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx, 0.08, 0.25);
      chassisPivot.add(skid);
      for (const sz of [-0.9, 1.15]) {
        const strut = new THREE.Mesh(sCyl(0.045, 0.045, 0.72, 6), metalMat);
        strut.position.set(sx * 0.84, 0.42, sz);
        strut.rotation.z = sx > 0 ? 0.24 : -0.24;
        chassisPivot.add(strut);
      }
    }

    // Nose searchlight & tail strobe
    const noseLight = new THREE.Mesh(sBox(0.38, 0.2, 0.14), headlightMat);
    noseLight.position.set(0, 0.72, 2.86);
    const tailStrobe = new THREE.Mesh(sSphere(0.14, 8, 6), lightbarMat);
    tailStrobe.position.set(0, 2.75, -6.12);
    chassisPivot.add(noseLight, tailStrobe);

    // Spinning 4-blade Main Rotor
    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 2.68, 0.05);
    const mast = new THREE.Mesh(sCyl(0.12, 0.16, 0.42, 8), metalMat);
    mainRotor.add(mast);
    for (let b = 0; b < 2; b++) {
      const blade = new THREE.Mesh(sBox(9.2, 0.045, 0.3), metalMat);
      blade.rotation.y = (b * Math.PI) / 2;
      blade.position.y = 0.18;
      mainRotor.add(blade);
    }
    chassisPivot.add(mainRotor);

    // Spinning Tail Rotor
    const tailRotor = new THREE.Group();
    tailRotor.position.set(0.26, 2.18, -6.02);
    const tb1 = new THREE.Mesh(sBox(0.05, 1.48, 0.16), stripeMat);
    const tb2 = new THREE.Mesh(sBox(0.05, 0.16, 1.48), stripeMat);
    tailRotor.add(tb1, tb2);
    chassisPivot.add(tailRotor);

    return {
      group,
      chassisPivot,
      wheels,
      headlightMat,
      taillightMat,
      lightbarMat,
      mainRotor,
      tailRotor,
    };
  }

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: kind === 'swat' ? '#0f172a' : bodyColor,
    metalness: kind === 'swat' ? 0.35 : 0.52,
    roughness: kind === 'swat' ? 0.38 : 0.18,
    clearcoat: kind === 'swat' ? 0.4 : 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.45, metalness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    metalness: 0.25,
    roughness: 0.06,
    clearcoat: 1.0,
    envMapIntensity: 1.5,
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88 });

  if (kind === 'truck') {
    // Detailed Heavy LKW Cargo Delivery Truck (6 wheels, cabover front, chrome stacks, cargo trailer)
    const wheelR = 0.48;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.95, 2.2), paintMat);
    cab.position.set(0, 1.48, 2.55);
    cab.castShadow = true;
    chassisPivot.add(cab);

    const wind = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.75, 0.12), glassMat);
    wind.position.set(0, 1.95, 3.63);
    chassisPivot.add(wind);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.75, 0.12), rimMat);
    grille.position.set(0, 1.05, 3.66);
    chassisPivot.add(grille);

    // Cargo Box with clean white panels & accent stripe
    const cargoMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42 });
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.45, 2.45, 5.2), cargoMat);
    cargo.position.set(0, 1.85, -1.25);
    cargo.castShadow = true;
    chassisPivot.add(cargo);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.36, 5.0), paintMat);
    stripe.position.set(0, 1.85, -1.25);
    chassisPivot.add(stripe);

    // Chrome exhaust stacks
    for (const sx of [-1.08, 1.08]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.3, 8), rimMat);
      stack.position.set(sx, 2.1, 1.45);
      chassisPivot.add(stack);
    }

    for (const sx of [-0.88, 0.88]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headlightMat);
      hl.position.set(sx, 0.92, 3.66);
      chassisPivot.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), taillightMat);
      tl.position.set(sx, 0.88, -3.86);
      chassisPivot.add(tl);
    }

    const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.32, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(wheelR * 0.56, wheelR * 0.56, 0.34, 12);
    rimGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.12, 2.45],
      [1.12, 2.45],
      [-1.12, -0.75],
      [1.12, -0.75],
      [-1.12, -2.55],
      [1.12, -2.55],
    ]) {
      const wp = new THREE.Group();
      wp.position.set(wx, wheelR, wz);
      wp.add(new THREE.Mesh(wheelGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
      group.add(wp);
      wheels.push(wp);
    }
    return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat: null };
  }

  if (kind === 'swat') {
    // 3-Star Tactical SWAT Armored Enforcer Truck
    const wheelR = 0.46;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.55, 5.2), paintMat);
    body.position.set(0, 1.25, 0);
    body.castShadow = true;
    chassisPivot.add(body);

    const visorWind = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.36, 0.12), glassMat);
    visorWind.position.set(0, 1.62, 2.58);
    chassisPivot.add(visorWind);

    // Armored front bullbar ram
    const ram = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.45, 0.35), trimMat);
    ram.position.set(0, 0.72, 2.75);
    chassisPivot.add(ram);

    const swatStripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.29, 0.24, 3.6),
      new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.4 }),
    );
    swatStripe.position.set(0, 1.15, -0.3);
    chassisPivot.add(swatStripe);

    const lightbarMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#3b82f6',
      emissiveIntensity: 1.8,
    });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 0.34), lightbarMat);
    bar.position.set(0, 2.1, 1.2);
    chassisPivot.add(bar);

    for (const sx of [-0.76, 0.76]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headlightMat);
      hl.position.set(sx, 1.05, 2.62);
      chassisPivot.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), taillightMat);
      tl.position.set(sx, 1.05, -2.62);
      chassisPivot.add(tl);
    }

    const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.34, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.08, 1.65],
      [1.08, 1.65],
      [-1.08, -1.65],
      [1.08, -1.65],
    ]) {
      const wp = new THREE.Group();
      wp.position.set(wx, wheelR, wz);
      wp.add(new THREE.Mesh(wheelGeo, tireMat));
      group.add(wp);
      wheels.push(wp);
    }
    return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat };
  }

  if (kind === 'formula') {
    // Detailed Open-Wheel Vortex F1 Race Car (front wing, needle nose, halo, sidepods, rear wing, exposed slicks)
    const wheelR = 0.36;
    const liveryTex = getCachedRaceLiveryTexture(bodyColor, '#facc15', '01');
    const raceMat = new THREE.MeshStandardMaterial({
      color: liveryTex ? '#ffffff' : bodyColor,
      map: liveryTex ?? undefined,
      metalness: 0.45,
      roughness: 0.22,
    });
    const carbonMat = sStdMat('#111827', 0.4, 0.35);
    const brakeMat = sStdMat('#ef4444', 0.3, 0.4);
    const goldRimMat = sStdMat('#fbbf24', 0.2, 0.85);

    const floorPlank = new THREE.Mesh(sBox(1.88, 0.08, 4.7), carbonMat);
    floorPlank.position.set(0, 0.18, -0.05);
    chassisPivot.add(floorPlank);

    const monocoque = new THREE.Mesh(sBox(0.76, 0.44, 3.5), raceMat);
    monocoque.position.set(0, 0.42, 0.15);
    monocoque.castShadow = true;
    chassisPivot.add(monocoque);

    const nose = new THREE.Mesh(sBox(0.46, 0.26, 1.35), raceMat);
    nose.position.set(0, 0.34, 2.25);
    nose.rotation.x = 0.09;
    chassisPivot.add(nose);

    const frontWing = new THREE.Mesh(sBox(2.15, 0.07, 0.58), carbonMat);
    frontWing.position.set(0, 0.2, 2.65);
    chassisPivot.add(frontWing);
    for (const ex of [-1.06, 1.06]) {
      const endplate = new THREE.Mesh(sBox(0.06, 0.26, 0.64), raceMat);
      endplate.position.set(ex, 0.29, 2.65);
      chassisPivot.add(endplate);
    }

    for (const sx of [-0.66, 0.66]) {
      const sidepod = new THREE.Mesh(sBox(0.56, 0.38, 2.1), raceMat);
      sidepod.position.set(sx, 0.38, -0.35);
      chassisPivot.add(sidepod);
      const barge = new THREE.Mesh(sBox(0.08, 0.28, 0.65), carbonMat);
      barge.position.set(sx * 1.15, 0.35, 0.9);
      chassisPivot.add(barge);
    }

    const airbox = new THREE.Mesh(sBox(0.42, 0.42, 1.25), raceMat);
    airbox.position.set(0, 0.78, -0.75);
    chassisPivot.add(airbox);

    // Driver helmet & safety Halo
    const helmet = new THREE.Mesh(sSphere(0.18, 10, 8), sStdMat('#f43f5e', 0.2));
    helmet.position.set(0, 0.66, 0.15);
    const halo = new THREE.Mesh(sBox(0.56, 0.06, 0.64), carbonMat);
    halo.position.set(0, 0.82, 0.25);
    chassisPivot.add(helmet, halo);

    // Tall rear aero wing + rain light
    const rearWing = new THREE.Mesh(sBox(1.85, 0.08, 0.48), carbonMat);
    rearWing.position.set(0, 1.02, -2.35);
    const rearBeam = new THREE.Mesh(sBox(1.45, 0.06, 0.24), raceMat);
    rearBeam.position.set(0, 0.72, -2.35);
    for (const ex of [-0.91, 0.91]) {
      const ep = new THREE.Mesh(sBox(0.06, 0.56, 0.56), raceMat);
      ep.position.set(ex, 0.84, -2.35);
      chassisPivot.add(ep);
    }
    const rainLight = new THREE.Mesh(sBox(0.14, 0.14, 0.08), taillightMat);
    rainLight.position.set(0, 0.42, -2.42);
    chassisPivot.add(rearWing, rearBeam, rainLight);

    // Suspension wishbones + exposed wide racing slick tires
    for (const wz of [1.65, -1.65]) {
      const axle = new THREE.Mesh(sBox(1.92, 0.06, 0.12), carbonMat);
      axle.position.set(0, wheelR, wz);
      chassisPivot.add(axle);
    }

    const fTireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.34, 16);
    fTireGeo.rotateZ(Math.PI / 2);
    const fRimGeo = new THREE.CylinderGeometry(wheelR * 0.6, wheelR * 0.6, 0.36, 10);
    fRimGeo.rotateZ(Math.PI / 2);
    const caliperGeo = sBox(0.12, 0.16, 0.16);
    for (const [wx, wz] of [
      [-1.02, 1.65],
      [1.02, 1.65],
      [-1.06, -1.65],
      [1.06, -1.65],
    ]) {
      const wp = new THREE.Group();
      wp.position.set(wx, wheelR, wz);
      const spoke1 = new THREE.Mesh(sBox(0.37, 0.06, 0.38), goldRimMat);
      const spoke2 = new THREE.Mesh(sBox(0.37, 0.38, 0.06), goldRimMat);
      const caliper = new THREE.Mesh(caliperGeo, brakeMat);
      caliper.position.x = wx < 0 ? 0.14 : -0.14;
      wp.add(new THREE.Mesh(fTireGeo, tireMat), new THREE.Mesh(fRimGeo, trimMat), spoke1, spoke2, caliper);
      group.add(wp);
      wheels.push(wp);
    }
    return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat: null };
  }

  if (kind === 'racecar') {
    // Detailed Widebody Apex GT3 Race Car (racing livery, carbon splitter, roll cage, swan-neck wing, diffuser, twin exhausts)
    const bodyW = 2.12;
    const bodyL = 4.72;
    const chassisH = 0.48;
    const chassisBaseY = 0.28;
    const wheelRadius = 0.36;

    const liveryTex = getCachedRaceLiveryTexture(bodyColor, '#f8fafc', '24');
    const racePaintMat = new THREE.MeshStandardMaterial({
      color: liveryTex ? '#ffffff' : bodyColor,
      map: liveryTex ?? undefined,
      metalness: 0.42,
      roughness: 0.2,
    });
    const carbonMat = sStdMat('#0f172a', 0.42, 0.32);
    const brakeMat = sStdMat('#ef4444', 0.3, 0.45);
    const goldRimMat = sStdMat('#eab308', 0.22, 0.85);

    const chassis = new THREE.Mesh(sBox(bodyW, chassisH, bodyL), racePaintMat);
    chassis.position.y = chassisBaseY + chassisH * 0.5;
    chassis.castShadow = true;
    chassisPivot.add(chassis);

    // Wide aero front splitter + side skirts + rear diffuser
    const splitter = new THREE.Mesh(sBox(bodyW + 0.18, 0.07, 0.56), carbonMat);
    splitter.position.set(0, 0.22, bodyL * 0.5 + 0.1);
    chassisPivot.add(splitter);

    for (const sx of [-bodyW * 0.52, bodyW * 0.52]) {
      const skirt = new THREE.Mesh(sBox(0.12, 0.12, 2.7), carbonMat);
      skirt.position.set(sx, 0.24, 0);
      chassisPivot.add(skirt);
    }

    const diffuser = new THREE.Mesh(sBox(bodyW * 0.9, 0.18, 0.36), carbonMat);
    diffuser.position.set(0, 0.26, -bodyL * 0.5 - 0.04);
    chassisPivot.add(diffuser);

    // Hood cooling scoop & sloped cockpit + roll cage + roof air scoop
    const hoodVent = new THREE.Mesh(sBox(0.75, 0.06, 0.65), carbonMat);
    hoodVent.position.set(0, chassisBaseY + chassisH + 0.02, 1.32);
    chassisPivot.add(hoodVent);

    const cabin = new THREE.Mesh(sBox(1.66, 0.4, 1.95), glassMat);
    cabin.position.set(0, chassisBaseY + chassisH + 0.18, -0.15);
    cabin.castShadow = true;
    chassisPivot.add(cabin);

    const roof = new THREE.Mesh(sBox(1.58, 0.08, 1.65), racePaintMat);
    roof.position.set(0, cabin.position.y + 0.22, -0.18);
    const roofScoop = new THREE.Mesh(sBox(0.42, 0.12, 0.56), carbonMat);
    roofScoop.position.set(0, roof.position.y + 0.09, -0.25);
    chassisPivot.add(roof, roofScoop);

    // Swan-neck carbon GT rear wing + endplates
    const wing = new THREE.Mesh(sBox(bodyW + 0.24, 0.07, 0.42), carbonMat);
    wing.position.set(0, chassisBaseY + chassisH + 0.44, -bodyL * 0.47);
    chassisPivot.add(wing);
    for (const ex of [-(bodyW * 0.5 + 0.12), bodyW * 0.5 + 0.12]) {
      const ep = new THREE.Mesh(sBox(0.05, 0.26, 0.48), racePaintMat);
      ep.position.set(ex, wing.position.y - 0.04, wing.position.z);
      chassisPivot.add(ep);
    }
    for (const sx of [-0.52, 0.52]) {
      const strut = new THREE.Mesh(sBox(0.07, 0.44, 0.14), carbonMat);
      strut.position.set(sx, chassisBaseY + chassisH + 0.22, -bodyL * 0.45);
      chassisPivot.add(strut);
    }

    // Twin titanium exhaust pipes + full-width LED tail light bar + LED headlights
    for (const ex of [-0.46, 0.46]) {
      const pipe = new THREE.Mesh(sCyl(0.07, 0.07, 0.24, 8), rimMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.28, -bodyL * 0.5 - 0.14);
      chassisPivot.add(pipe);
    }
    for (const sx of [-0.74, 0.74]) {
      const hl = new THREE.Mesh(sBox(0.42, 0.12, 0.08), headlightMat);
      hl.position.set(sx, chassisBaseY + chassisH * 0.52, bodyL * 0.5 + 0.02);
      chassisPivot.add(hl);
    }
    const ledTailStrip = new THREE.Mesh(sBox(bodyW * 0.88, 0.1, 0.08), taillightMat);
    ledTailStrip.position.set(0, chassisBaseY + chassisH * 0.62, -bodyL * 0.5 - 0.02);
    chassisPivot.add(ledTailStrip);

    const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.32, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.64, wheelRadius * 0.64, 0.33, 12);
    rimGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-bodyW * 0.48, bodyL * 0.31],
      [bodyW * 0.48, bodyL * 0.31],
      [-bodyW * 0.48, -bodyL * 0.31],
      [bodyW * 0.48, -bodyL * 0.31],
    ]) {
      const wPivot = new THREE.Group();
      wPivot.position.set(wx, wheelRadius, wz);
      const spoke1 = new THREE.Mesh(sBox(0.35, 0.06, 0.42), goldRimMat);
      const spoke2 = new THREE.Mesh(sBox(0.35, 0.42, 0.06), goldRimMat);
      const caliper = new THREE.Mesh(sBox(0.1, 0.15, 0.15), brakeMat);
      caliper.position.x = wx < 0 ? 0.12 : -0.12;
      wPivot.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, trimMat), spoke1, spoke2, caliper);
      group.add(wPivot);
      wheels.push(wPivot);
    }
    return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat: null };
  }

  // Standard Cars: supercar, coupe, suv, police
  const isSuv = kind === 'suv';
  const isSuper = kind === 'supercar';
  const isPolice = kind === 'police';

  const bodyW = isSuv ? 2.12 : 1.98;
  const bodyL = isSuv ? 4.65 : isSuper ? 4.55 : 4.45;
  const chassisH = isSuv ? 0.72 : isSuper ? 0.48 : 0.58;
  const chassisBaseY = isSuv ? 0.46 : 0.34;
  const wheelRadius = isSuv ? 0.42 : 0.35;

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(bodyW, chassisH, bodyL), paintMat);
  chassis.position.y = chassisBaseY + chassisH * 0.5;
  chassis.castShadow = true;
  chassisPivot.add(chassis);

  if (isPolice) {
    const doorMat = new THREE.MeshPhysicalMaterial({ color: '#f8fafc', metalness: 0.25, roughness: 0.2, clearcoat: 1.0 });
    const whiteDoors = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.03, chassisH * 0.88, 1.95), doorMat);
    whiteDoors.position.set(0, chassis.position.y, 0.05);
    chassisPivot.add(whiteDoors);
  }

  const cabinW = bodyW * 0.84;
  const cabinH = isSuv ? 0.62 : isSuper ? 0.42 : 0.50;
  const cabinL = isSuv ? 2.65 : isSuper ? 1.85 : 2.15;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinL), glassMat);
  cabin.position.set(0, chassisBaseY + chassisH + cabinH * 0.48, isSuper ? -0.15 : -0.1);
  cabin.castShadow = true;
  chassisPivot.add(cabin);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.96, 0.08, cabinL * 0.86),
    isPolice ? new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25 }) : paintMat,
  );
  roof.position.set(0, cabin.position.y + cabinH * 0.5 + 0.02, cabin.position.z);
  chassisPivot.add(roof);

  if (isSuper) {
    const splitter = new THREE.Mesh(sBox(bodyW + 0.08, 0.06, 0.34), trimMat);
    splitter.position.set(0, chassisBaseY - 0.04, bodyL * 0.5 + 0.04);
    const wing = new THREE.Mesh(sBox(bodyW * 0.98, 0.06, 0.34), trimMat);
    wing.position.set(0, chassisBaseY + chassisH + 0.24, -bodyL * 0.46);
    chassisPivot.add(splitter, wing);
    for (const sx of [-0.55, 0.55]) {
      const strut = new THREE.Mesh(sBox(0.08, 0.22, 0.14), trimMat);
      strut.position.set(sx, chassisBaseY + chassisH + 0.11, -bodyL * 0.46);
      chassisPivot.add(strut);
    }
  }

  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), headlightMat);
    hl.position.set(sx, chassisBaseY + chassisH * 0.55, bodyL * 0.5 + 0.02);
    chassisPivot.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), taillightMat);
    tl.position.set(sx, chassisBaseY + chassisH * 0.58, -bodyL * 0.5 - 0.02);
    chassisPivot.add(tl);
  }

  let lightbarMat: THREE.MeshStandardMaterial | null = null;
  if (isPolice) {
    lightbarMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#ef4444',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 0.28), lightbarMat);
    bar.position.set(0, roof.position.y + 0.1, cabin.position.z + 0.1);
    chassisPivot.add(bar);
  }

  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.28, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.58, wheelRadius * 0.58, 0.3, 12);
  rimGeo.rotateZ(Math.PI / 2);

  for (const [wx, wz] of [
    [-bodyW * 0.48, bodyL * 0.31],
    [bodyW * 0.48, bodyL * 0.31],
    [-bodyW * 0.48, -bodyL * 0.31],
    [bodyW * 0.48, -bodyL * 0.31],
  ]) {
    const wPivot = new THREE.Group();
    wPivot.position.set(wx, wheelRadius, wz);
    wPivot.add(new THREE.Mesh(wheelGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
    group.add(wPivot);
    wheels.push(wPivot);
  }

  return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat };
}

export interface HelicopterRig {
  group: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
  searchlightCone: THREE.Mesh;
  lightbarMat: THREE.MeshStandardMaterial;
}

export function buildHelicopterGroup(): HelicopterRig {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    metalness: 0.55,
    roughness: 0.22,
    clearcoat: 0.9,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#38bdf8',
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.8, roughness: 0.25 });

  // Main fuselage pod + white VCPD side stripe
  const pod = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.85, 4.6), hullMat);
  pod.position.set(0, 1.45, 0);
  pod.castShadow = true;
  group.add(pod);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.35, 3.6), stripeMat);
  stripe.position.set(0, 1.2, -0.2);
  group.add(stripe);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.18, 12, 10), glassMat);
  canopy.scale.set(0.92, 0.76, 1.25);
  canopy.position.set(0, 1.5, 1.65);
  group.add(canopy);

  // Tail boom + stabilizer
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.52, 4.8), hullMat);
  tail.position.set(0, 1.75, -4.4);
  group.add(tail);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.9), hullMat);
  fin.position.set(0, 2.2, -6.55);
  group.add(fin);

  // Skids
  for (const sx of [-1.05, 1.05]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.2, 8), metalMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.12, 0.2);
    group.add(skid);
    for (const sz of [-1.0, 1.2]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 6), metalMat);
      strut.position.set(sx * 0.85, 0.52, sz);
      group.add(strut);
    }
  }

  // Spinning 4-blade Main Rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.65, 0);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.45, 8), metalMat);
  mainRotor.add(mast);
  for (let b = 0; b < 2; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.05, 0.34), metalMat);
    blade.rotation.y = (b * Math.PI) / 2;
    blade.position.y = 0.2;
    mainRotor.add(blade);
  }
  group.add(mainRotor);

  // Spinning Tail Rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.32, 2.25, -6.65);
  const tb1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.65, 0.18), stripeMat);
  const tb2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 1.65), stripeMat);
  tailRotor.add(tb1, tb2);
  group.add(tailRotor);

  const lightbarMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ef4444',
    emissiveIntensity: 2.0,
  });
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), lightbarMat);
  strobe.position.set(0, 1.85, -6.7);
  group.add(strobe);

  // Searchlight Beam Cone
  const coneGeo = new THREE.ConeGeometry(5.5, 24, 16, 1, true);
  coneGeo.translate(0, -12, 0);
  const searchlightCone = new THREE.Mesh(
    coneGeo,
    new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  searchlightCone.position.set(0, 0.7, 1.8);
  group.add(searchlightCone);

  return { group, mainRotor, tailRotor, searchlightCone, lightbarMat };
}

export interface BuildingRig {
  group: THREE.Group;
  vaultDoor?: THREE.Group;
  alarmMat?: THREE.MeshStandardMaterial;
}

export function buildEnterableBuildingGroup(
  spec: EnterableBuildingSpec,
  textures: WorldTexturePack,
): BuildingRig {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.groundY, spec.z);

  const { width: w, depth: d, height: h } = spec;

  // Interior Floor & Foundation
  const floorMat = new THREE.MeshStandardMaterial({
    color:
      spec.kind === 'bank'
        ? '#f1f5f9'
        : spec.kind === 'market'
          ? '#fefce8'
          : spec.kind === 'punsch_shop'
            ? '#6b3f1d'
            : '#27272a',
    roughness: spec.kind === 'bank' ? 0.22 : 0.65,
    metalness: spec.kind === 'bank' ? 0.18 : 0.05,
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 1.8, d + 0.8), floorMat);
  floor.position.y = -0.82;
  floor.receiveShadow = true;
  group.add(floor);

  // Roof slab + parapet cornice
  const roofMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.68 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.52, d + 1.1), roofMat);
  roof.position.y = h;
  roof.castShadow = true;
  group.add(roof);

  // Build exact perimeter walls matching wallColliders so doorway stays cleanly walkable!
  const wallMat = new THREE.MeshStandardMaterial({
    color: spec.wallColor,
    bumpMap: textures.stuccoBump,
    bumpScale: 0.035,
    roughness: 0.62,
  });
  for (const wc of spec.wallColliders) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(wc.width, h, wc.depth), wallMat);
    wall.position.set(wc.x - spec.x, h * 0.5, wc.z - spec.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }

  // Architectural sign board above entrance with crisp readable typography
  const signTex = createRoadSignTexture({
    title: spec.name.toUpperCase(),
    subtitle:
      spec.kind === 'bank'
        ? 'VAULT · ATMs · WALK IN [E]'
        : spec.kind === 'gunshop'
          ? 'WEAPONS & ARMOR · WALK IN [E]'
          : spec.kind === 'punsch_shop'
            ? 'HOT ALPINE PUNSCH · WALK IN [E]'
            : 'FRESH PRODUCE & CASH · [E]',
    bgHex: spec.kind === 'punsch_shop' ? '#451a03' : '#0f172a',
    borderHex: spec.accentColor,
    accentHex: spec.accentColor,
  });
  const signMesh = new THREE.Mesh(
    spec.doorFacing === 'east' ? new THREE.BoxGeometry(0.45, 1.35, 8.6) : new THREE.BoxGeometry(8.6, 1.35, 0.45),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: '#ffffff',
      emissiveMap: signTex,
      emissiveIntensity: 0.25,
      roughness: 0.28,
    }),
  );
  if (spec.doorFacing === 'east') {
    signMesh.position.set(w * 0.5 + 0.22, h - 0.95, 0);
  } else {
    signMesh.position.set(0, h - 0.95, d * 0.5 + 0.22);
  }
  group.add(signMesh);

  // Tinted Glass Side Windows with Metallic Mullions
  const extGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#38bdf8',
    roughness: 0.12,
    metalness: 0.35,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.72,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.65, roughness: 0.35 });
  for (const sideZ of [-d * 0.5 - 0.06, d * 0.5 + 0.06]) {
    if (spec.doorFacing === 'south' && sideZ > 0) continue;
    for (const wx of [-w * 0.24, w * 0.24]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 0.12), extGlassMat);
      win.position.set(wx, 2.6, sideZ);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.18, 0.26), frameMat);
      sill.position.set(wx, 1.45, sideZ);
      group.add(win, sill);
    }
  }

  // Interior warm ceiling light fixture
  const ceilBulb = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.45, 0.14, d * 0.45),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fef9c3', emissiveIntensity: 1.05 }),
  );
  ceilBulb.position.y = h - 0.32;
  group.add(ceilBulb);

  let vaultDoor: THREE.Group | undefined;
  let alarmMat: THREE.MeshStandardMaterial | undefined;

  if (spec.kind === 'gunshop') {
    // Exterior Tactical Entrance Pillars + Sandbag Planters + Target Sign
    const steelMat = new THREE.MeshStandardMaterial({ color: '#52525b', metalness: 0.72, roughness: 0.3 });
    const sandMat = new THREE.MeshStandardMaterial({ color: '#a8a29e', roughness: 0.92 });
    for (const bz of [-3.4, 3.4]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, h, 0.8), steelMat);
      pillar.position.set(w * 0.5 + 0.45, h * 0.5, bz);
      const sandbag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 1.8), sandMat);
      sandbag.position.set(w * 0.5 + 0.9, 0.28, bz);
      group.add(pillar, sandbag);
    }

    // Glass display counter + cash register + mounted wall gun racks + green ammo crates + shooting range targets
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.15, 7.6),
      new THREE.MeshStandardMaterial({ color: '#3f3f46', roughness: 0.42 }),
    );
    counter.position.set(-3.0, 0.58, 0);
    group.add(counter);

    const glassTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.38, 7.2),
      new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.48, clearcoat: 1.0 }),
    );
    glassTop.position.set(-3.0, 1.3, 0);
    group.add(glassTop);

    const gunMat = new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.85, roughness: 0.25 });
    for (let k = -2; k <= 2; k++) {
      const displayGun = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.75), gunMat);
      displayGun.position.set(-3.0, 1.24, k * 1.25);
      group.add(displayGun);
    }

    // Wall weapon pegboard + mounted rifles/shotguns/SMGs + RPG
    const rackMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.72 });
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 10.6), rackMat);
    rack.position.set(-w * 0.5 + 0.85, 2.3, 0);
    group.add(rack);

    const gunIds: WeaponId[] = ['pistol', 'smg', 'shotgun', 'rifle', 'rpg'];
    for (let i = 0; i < 8; i++) {
      const gun = buildWeaponMesh(gunIds[i % gunIds.length]);
      gun.scale.setScalar(1.65);
      gun.rotation.y = Math.PI / 2;
      gun.position.set(-w * 0.5 + 1.18, 1.65 + (i % 2) * 1.15, -4.1 + i * 1.15);
      group.add(gun);
    }

    // Silhouette range targets + stacked green ammo crates
    const ammoMat = new THREE.MeshStandardMaterial({ color: '#3f6212', roughness: 0.78 });
    for (let a = 0; a < 4; a++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.78, 1.35), ammoMat);
      box.position.set(2.4, 0.39 + (a === 3 ? 0.78 : 0), -4.6 + Math.min(a, 2) * 1.65);
      group.add(box);
    }
    const targetMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.5 });
    for (const tz of [-2.2, 2.2]) {
      const targetRing = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 14), targetMat);
      targetRing.rotation.z = Math.PI / 2;
      targetRing.position.set(-w * 0.5 + 0.95, 2.5, tz);
      group.add(targetRing);
    }
  } else if (spec.kind === 'bank') {
    // 100x DETAILED LEONIDA NATIONAL BANK:
    // 1. Classical Exterior Marble Portico + 4 Fluted Entrance Columns + Triangular Pediment + Sidewalk Bollards
    const marbleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25, metalness: 0.08 });
    const darkMarbleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.15 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.88, roughness: 0.22 });
    const velvetMat = new THREE.MeshStandardMaterial({ color: '#be123c', roughness: 0.78 });

    // Portico porch + columns outside front door
    const porticoX = spec.doorFacing === 'east' ? w * 0.5 + 1.9 : 0;
    const porticoZ = spec.doorFacing === 'east' ? 0 : d * 0.5 + 1.9;
    for (const off of [-4.2, -2.9, 2.9, 4.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, h - 0.3, 12), marbleMat);
      col.position.set(
        spec.doorFacing === 'east' ? porticoX : off,
        (h - 0.3) * 0.5,
        spec.doorFacing === 'east' ? off : porticoZ,
      );
      col.castShadow = true;
      group.add(col);
    }
    const pediment = new THREE.Mesh(
      spec.doorFacing === 'east' ? new THREE.BoxGeometry(2.8, 0.75, 10.6) : new THREE.BoxGeometry(10.6, 0.75, 2.8),
      marbleMat,
    );
    pediment.position.set(porticoX, h - 0.1, porticoZ);
    group.add(pediment);

    // Chrome security bollards outside entrance
    for (const bz of [-3.6, 3.6]) {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.95, 10), brassMat);
      bollard.position.set(
        spec.doorFacing === 'east' ? w * 0.5 + 2.9 : bz,
        0.48,
        spec.doorFacing === 'east' ? bz : d * 0.5 + 2.9,
      );
      group.add(bollard);
    }

    // 2. Checkered Black & White Polished Marble Lobby Tiles
    for (let tx = -2; tx <= 2; tx++) {
      for (let tz = -2; tz <= 2; tz++) {
        if ((tx + tz) % 2 !== 0) continue;
        const tile = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 2.6), darkMarbleMat);
        tile.position.set(tx * 2.6, 0.09, tz * 2.6);
        tile.receiveShadow = true;
        group.add(tile);
      }
    }

    // 3. Fluted Interior Marble Columns
    for (const [px, pz] of [
      [3.4, -4.4],
      [3.4, 4.4],
      [-1.2, -4.4],
      [-1.2, 4.4],
    ]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, h - 0.2, 12), marbleMat);
      col.position.set(px, (h - 0.2) * 0.5, pz);
      group.add(col);
    }

    // 4. Golden Crystal Chandelier + Blinking Red CCTV Cameras + Emergency Alarm Strobe Material
    const chandRing = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.09, 8, 18), brassMat);
    chandRing.rotation.x = Math.PI / 2;
    chandRing.position.set(1.2, h - 1.35, 0);
    const chandStem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 8), brassMat);
    chandStem.position.set(1.2, h - 0.7, 0);
    group.add(chandRing, chandStem);
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 1.5 });
    for (let c = 0; c < 6; c++) {
      const a = (c / 6) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), bulbMat);
      bulb.position.set(1.2 + Math.cos(a) * 1.65, h - 1.28, Math.sin(a) * 1.65);
      group.add(bulb);
    }

    alarmMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    for (const [cx, cz] of [
      [w * 0.44, -d * 0.44],
      [w * 0.44, d * 0.44],
      [-w * 0.44, -d * 0.44],
    ]) {
      const camHousing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.52), frameMat);
      camHousing.position.set(cx, h - 0.7, cz);
      const alarmBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), alarmMat);
      alarmBeacon.position.set(cx, h - 0.85, cz);
      group.add(camHousing, alarmBeacon);
    }

    // 5. Teller Counter + Bulletproof Glass Partitions + 3D Monitors & Keyboards
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 1.15, 1.35),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35 }),
    );
    desk.position.set(-0.8, 0.58, 5.2);
    const glassBarrier = new THREE.Mesh(
      new THREE.BoxGeometry(7.4, 1.35, 0.08),
      new THREE.MeshPhysicalMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.38, clearcoat: 1.0 }),
    );
    glassBarrier.position.set(-0.8, 1.82, 4.6);
    group.add(desk, glassBarrier);

    const monitorMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0284c7', emissiveIntensity: 0.8 });
    for (const mx of [-3.2, -0.8, 1.6]) {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.48, 0.08), monitorMat);
      mon.position.set(mx, 1.45, 5.4);
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.25, 0.14), frameMat);
      stand.position.set(mx, 1.22, 5.4);
      group.add(mon, stand);
    }

    // 6. Velvet Queue Stanchion Ropes & Brass Posts
    const postXs = [-0.5, 1.8, 4.1];
    for (let i = 0; i < postXs.length; i++) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.05, 8), brassMat);
      post.position.set(postXs[i], 0.52, 2.7);
      const topper = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), brassMat);
      topper.position.set(postXs[i], 1.08, 2.7);
      group.add(post, topper);
      if (i < postXs.length - 1) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6), velvetMat);
        rope.rotation.z = Math.PI / 2;
        rope.position.set((postXs[i] + postXs[i + 1]) * 0.5, 0.92, 2.7);
        group.add(rope);
      }
    }

    // 7. Build ATMs ("Automats") matching spec.stations
    const atmBodyMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5, roughness: 0.35 });
    const atmScreenMat = new THREE.MeshStandardMaterial({
      color: '#4ade80',
      emissive: '#22c55e',
      emissiveIntensity: 1.2,
    });
    for (const st of spec.stations) {
      if (st.kind !== 'bank_atm') continue;
      const atm = new THREE.Group();
      atm.position.set(st.x - spec.x, 0, st.z - spec.z);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.05, 0.9), atmBodyMat);
      body.position.y = 1.02;
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.08), atmScreenMat);
      screen.position.set(0, 1.42, 0.46);
      atm.add(body, screen);
      group.add(atm);
    }

    // 8. Heavy Armored Back Vault Frame + Spinning Steel Door + Red Laser Grid + Gold Bullion & Cash Pallets!
    const vaultFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 4.8, 5.4),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.32 }),
    );
    vaultFrame.position.set(-4.6, 2.4, 0);
    group.add(vaultFrame);

    for (const ly of [0.85, 1.75, 2.65]) {
      const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.4, 6), alarmMat);
      laser.rotation.x = Math.PI / 2;
      laser.position.set(-4.05, ly, 0);
      group.add(laser);
    }

    vaultDoor = new THREE.Group();
    vaultDoor.position.set(-3.95, 2.0, -1.6);
    const doorDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 0.44, 20),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.88, roughness: 0.2 }),
    );
    doorDisc.rotation.z = Math.PI / 2;
    doorDisc.position.set(0, 0, 1.6);
    const wheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.08, 8, 16),
      brassMat,
    );
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0.25, 0, 1.6);
    vaultDoor.add(doorDisc, wheel);
    group.add(vaultDoor);

    // Rich stacks of gold bullion bars & green cash bundles inside vault!
    const goldMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.94, roughness: 0.16 });
    const cashMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.75 });
    for (let g = 0; g < 12; g++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.28), goldMat);
      bar.position.set(-6.9 + (g % 2) * 0.68, 0.2 + Math.floor(g / 4) * 0.3, -1.3 + (g % 4) * 0.42);
      group.add(bar);
      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.32), cashMat);
      stack.position.set(-6.9 + (g % 2) * 0.6, 0.15 + Math.floor(g / 4) * 0.24, 0.7 + (g % 3) * 0.42);
      group.add(stack);
    }
  } else if (spec.kind === 'punsch_shop') {
    // Cozy Alpine Summit Punsch & Ski Station Shop:
    const pineWoodMat = new THREE.MeshStandardMaterial({ color: '#854d0e', roughness: 0.78 });
    const copperMat = new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.85, roughness: 0.22 });
    const snowMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.74 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.75, roughness: 0.28 });
    const punchGlowMat = new THREE.MeshStandardMaterial({
      color: '#fb7185',
      emissive: '#e11d48',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const steamMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.68,
      roughness: 0.9,
    });
    const fairyMat = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#fbbf24',
      emissiveIntensity: 1.45,
    });

    // Snowy Pitched Chalet Roof + Stone Chimney over the flat base roof
    const pitchedRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 3.1, 4), snowMat);
    pitchedRoof.rotation.y = Math.PI / 4;
    pitchedRoof.position.y = h + 1.65;
    pitchedRoof.castShadow = true;
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.4, 1.1), stoneMat);
    chimney.position.set(-w * 0.28, h + 1.4, -d * 0.22);
    group.add(pitchedRoof, chimney);

    // Timber Porch Awning & Festive Warm Fairy Lights above South Entrance
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.24, 2.0), snowMat);
    porchRoof.position.set(0, h - 1.55, d * 0.5 + 0.9);
    porchRoof.rotation.x = 0.16;
    group.add(porchRoof);
    for (let f = -4; f <= 4; f++) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), fairyMat);
      bulb.position.set(f * 0.62, h - 1.72, d * 0.5 + 1.78);
      group.add(bulb);
    }
    for (const px of [-2.6, 2.6]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, h - 1.6, 8), pineWoodMat);
      post.position.set(px, (h - 1.6) * 0.5, d * 0.5 + 1.65);
      group.add(post);
    }

    // Interior Timber Punsch Bar Counter (center-back)
    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.12, 1.15), pineWoodMat);
    counter.position.set(0, 0.56, -2.1);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.12, 1.35), copperMat);
    barTop.position.set(0, 1.16, -2.1);
    group.add(counter, barTop);

    // Glowing Steaming Copper Punsch Cauldron + Ladle + 4 Hot Punsch Mugs on Bar!
    const cauldron = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 0.72, 14), copperMat);
    cauldron.position.set(0, 1.56, -2.1);
    const punschLiquid = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.08, 14), punchGlowMat);
    punschLiquid.position.set(0, 1.9, -2.1);
    const ladle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6), brassMat);
    ladle.position.set(0.18, 2.1, -2.1);
    ladle.rotation.z = -0.45;
    group.add(cauldron, punschLiquid, ladle);

    for (let s = 0; s < 4; s++) {
      const steam = new THREE.Mesh(new THREE.SphereGeometry(0.16 + s * 0.04, 7, 6), steamMat);
      steam.position.set((s % 2 === 0 ? -0.1 : 0.12), 2.18 + s * 0.26, -2.1 + (s % 2) * 0.08);
      group.add(steam);
    }

    for (const mx of [-1.9, -1.25, 1.25, 1.9]) {
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.24, 8), punchGlowMat);
      mug.position.set(mx, 1.34, -1.82);
      const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 8), snowMat);
      foam.position.set(mx, 1.47, -1.82);
      group.add(mug, foam);
    }

    // 4 Wooden Barstools in front of the Punsch Bar
    for (const sx of [-2.0, -0.7, 0.7, 2.0]) {
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.09, 10), pineWoodMat);
      seat.position.set(sx, 0.72, -1.05);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.72, 8), stoneMat);
      leg.position.set(sx, 0.36, -1.05);
      group.add(seat, leg);
    }

    // Warm Hanging Chalet Lantern & Wall Ski Decor inside hut
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.44, 8), fairyMat);
    lantern.position.set(0, h - 0.85, -1.2);
    group.add(lantern);
    for (const skx of [-w * 0.44, w * 0.44]) {
      const wallSki = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 0.22), punchGlowMat);
      wallSki.position.set(skx, 2.2, -0.8);
      wallSki.rotation.x = 0.22;
      group.add(wallSki);
    }
  } else {
    // Fresh Coast Fruit Market: Striped Awning, Ice Cooler, Checkout Belt + 3D FRUITS!
    const awningRed = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.65 });
    const awningGold = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.65 });
    for (let s = -3; s <= 3; s++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 2.2), s % 2 === 0 ? awningRed : awningGold);
      stripe.rotation.x = 0.25;
      stripe.position.set(s * 1.1, h - 1.75, d * 0.5 + 1.05);
      group.add(stripe);
    }

    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.05, 5.4),
      new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.5 }),
    );
    counter.position.set(3.8, 0.52, -1.6);
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.08, 3.6),
      new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.7 }),
    );
    belt.position.set(3.8, 1.09, -1.6);
    const registerPos = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.45, 0.55),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35 }),
    );
    registerPos.position.set(3.8, 1.28, -3.4);
    group.add(counter, belt, registerPos);

    const cooler = new THREE.Mesh(
      sBox(8.8, 3.3, 1.0),
      sStdMat('#38bdf8', 0.12, 0.35),
    );
    cooler.position.set(-1.5, 1.65, -5.6);
    group.add(cooler);

    const crateWood = sStdMat('#a16207', 0.85);
    const leafMat = sStdMat('#16a34a', 0.65);
    const stemMat = sStdMat('#451a03', 0.9);

    const tableCoords: Array<[number, number]> = [
      [-2.8, -1.8],
      [-2.8, 1.6],
      [0.4, -1.8],
      [0.4, 1.6],
    ];
    tableCoords.forEach(([tx, tz], tIdx) => {
      const table = new THREE.Mesh(sBox(2.2, 0.95, 2.2), crateWood);
      table.position.set(tx, 0.48, tz);
      group.add(table);

      if (tIdx === 0) {
        const appleMat = sStdMat('#dc2626', 0.2, 0.15);
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            const ax = tx - 0.6 + r * 0.6;
            const az = tz - 0.6 + c * 0.6;
            const apple = new THREE.Mesh(sSphere(0.22, 10, 8), appleMat);
            apple.position.set(ax, 1.14, az);
            const stem = new THREE.Mesh(sCyl(0.02, 0.02, 0.12, 5), stemMat);
            stem.position.set(ax, 1.38, az);
            const leaf = new THREE.Mesh(sBox(0.14, 0.03, 0.08), leafMat);
            leaf.position.set(ax + 0.06, 1.38, az);
            group.add(apple, stem, leaf);
          }
        }
      } else if (tIdx === 1) {
        const orangeMat = sStdMat('#f97316', 0.55);
        const pineMat = sStdMat('#ca8a04', 0.82);
        for (let i = 0; i < 6; i++) {
          const ox = tx - 0.65 + (i % 3) * 0.6;
          const oz = tz - 0.55 + Math.floor(i / 3) * 0.55;
          const org = new THREE.Mesh(sSphere(0.2, 10, 8), orangeMat);
          org.position.set(ox, 1.12, oz);
          group.add(org);
        }
        for (const px of [tx - 0.45, tx + 0.45]) {
          const pine = new THREE.Mesh(sCyl(0.22, 0.24, 0.48, 8), pineMat);
          pine.position.set(px, 1.2, tz + 0.55);
          const crown = new THREE.Mesh(sCone(0.26, 0.36, 6), leafMat);
          crown.position.set(px, 1.56, tz + 0.55);
          group.add(pine, crown);
        }
      } else if (tIdx === 2) {
        const bananaMat = sStdMat('#facc15', 0.42);
        const grapeMat = sStdMat('#7e22ce', 0.24, 0.1);
        for (let b = 0; b < 4; b++) {
          const banana = new THREE.Mesh(
            sharedGeo('fruit:banana', () => new THREE.TorusGeometry(0.28, 0.07, 6, 10, Math.PI * 0.75)),
            bananaMat,
          );
          banana.position.set(tx - 0.5 + (b % 2) * 0.9, 1.12, tz - 0.4 + Math.floor(b / 2) * 0.7);
          banana.rotation.x = Math.PI / 2;
          group.add(banana);
        }
        for (let g = 0; g < 8; g++) {
          const gr = new THREE.Mesh(sSphere(0.09, 6, 5), grapeMat);
          gr.position.set(tx + (g % 3) * 0.14 - 0.1, 1.08 + Math.floor(g / 4) * 0.1, tz + 0.35 + (g % 2) * 0.14);
          group.add(gr);
        }
      } else {
        const melonMat = sStdMat('#15803d', 0.28, 0.1);
        for (const [mx, mz] of [
          [-0.48, -0.42],
          [0.48, -0.42],
          [0, 0.45],
        ]) {
          const melon = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), melonMat);
          melon.scale.set(1.25, 0.9, 0.95);
          melon.position.set(tx + mx, 1.24, tz + mz);
          group.add(melon);
        }
      }
    });
  }

  return { group, vaultDoor, alarmMat };
}

export function buildPhysicsPropGroup(spec: PhysicsPropSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);

  if (spec.kind === 'cone') {
    const orangeMat = sStdMat('#f97316', 0.45);
    const whiteMat = sStdMat('#f8fafc', 0.35);
    const base = new THREE.Mesh(sBox(0.52, 0.06, 0.52), orangeMat);
    base.position.y = 0.03;
    const cone = new THREE.Mesh(sCone(0.22, 0.68, 8), orangeMat);
    cone.position.y = 0.38;
    const band = new THREE.Mesh(sCyl(0.11, 0.15, 0.15, 8), whiteMat);
    band.position.y = 0.44;
    cone.castShadow = true;
    group.add(base, cone, band);
  } else {
    const crateMat = sStdMat(spec.color, 0.84);
    const crate = new THREE.Mesh(sBox(0.95, 0.95, 0.95), crateMat);
    crate.position.y = 0.475;
    crate.castShadow = true;
    group.add(crate);
  }

  return group;
}

export function buildHouseGroup(
  lot: HouseLotSpec,
  textures: WorldTexturePack,
  nightWindowMat: THREE.MeshStandardMaterial,
  neonAccentMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(lot.x, lot.groundY, lot.z);

  const bldgGroup = new THREE.Group();
  bldgGroup.rotation.y = lot.yaw;
  group.add(bldgGroup);

  const { width: w, depth: d, height: h, style } = lot;

  const plinthMat = sStdMat('#cbd5e1', 0.85);
  const plinth = new THREE.Mesh(sBox(w + 1.2, 0.9, d + 1.2), plinthMat);
  plinth.position.y = -0.25;
  plinth.receiveShadow = true;
  bldgGroup.add(plinth);

  const wallMat = sharedMat(`houseWall:${lot.wallColor}`, () =>
    new THREE.MeshStandardMaterial({
      color: lot.wallColor,
      bumpMap: textures.stuccoBump,
      bumpScale: 0.04,
      roughness: 0.62,
    }),
  );
  const trimMat = sStdMat(lot.trimColor, 0.45);
  const roofMat = sStdMat(lot.roofColor, 0.58);

  if (style === 'tower') {
    const towerMat = sharedMat(`towerGlass:${lot.wallColor}`, () =>
      new THREE.MeshStandardMaterial({
        color: lot.wallColor,
        map: textures.towerGlassMap,
        emissive: '#bae6fd',
        emissiveMap: textures.towerGlassMap,
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.55,
      }),
    );
    const main = new THREE.Mesh(sBox(w, h, d), towerMat);
    main.position.y = h * 0.5 + 0.15;
    main.castShadow = true;
    bldgGroup.add(main);

    const crown = new THREE.Mesh(sBox(w * 0.72, 3.2, d * 0.72), trimMat);
    crown.position.y = h + 1.65;
    bldgGroup.add(crown);

    const heliPad = new THREE.Mesh(
      sharedGeo('house:heliPad', () => new THREE.RingGeometry(2.2, 2.7, 14)),
      sharedMat('house:heliPadMat', () => new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide })),
    );
    heliPad.rotation.x = -Math.PI / 2;
    heliPad.position.y = h + 3.28;
    const spire = new THREE.Mesh(sCyl(0.08, 0.18, 4.5, 6), trimMat);
    spire.position.set(w * 0.25, h + 5.2, -d * 0.2);
    bldgGroup.add(heliPad, spire);

    const beaconRing = new THREE.Mesh(sBox(w * 0.76, 0.35, d * 0.76), neonAccentMat);
    beaconRing.position.y = h + 0.25;
    bldgGroup.add(beaconRing);
  } else if (style === 'artdeco') {
    const body = new THREE.Mesh(sBox(w, h, d), wallMat);
    body.position.y = h * 0.5 + 0.15;
    body.castShadow = true;
    bldgGroup.add(body);

    const parapet = new THREE.Mesh(sBox(w * 0.76, 1.4, d * 0.76), trimMat);
    parapet.position.y = h + 0.85;
    bldgGroup.add(parapet);

    const neonBand = new THREE.Mesh(sBox(w + 0.35, 0.28, d + 0.35), neonAccentMat);
    neonBand.position.y = h + 0.15;
    bldgGroup.add(neonBand);

    const winGeo = sBox(1.5, 1.6, 0.14);
    const sideWinGeo = sBox(0.14, 1.6, 1.8);
    for (let floor = 0; floor < Math.max(2, Math.floor(h / 3.4)); floor++) {
      for (const wx of [-w * 0.28, 0, w * 0.28]) {
        const winF = new THREE.Mesh(winGeo, nightWindowMat);
        winF.position.set(wx, 2.0 + floor * 3.1, d * 0.5 + 0.05);
        const winB = new THREE.Mesh(winGeo, nightWindowMat);
        winB.position.set(wx, 2.0 + floor * 3.1, -d * 0.5 - 0.05);
        bldgGroup.add(winF, winB);
      }
      const sideWin = new THREE.Mesh(sideWinGeo, nightWindowMat);
      sideWin.position.set(w * 0.5 + 0.05, 2.0 + floor * 3.1, 0);
      const sideWinL = new THREE.Mesh(sideWinGeo, nightWindowMat);
      sideWinL.position.set(-w * 0.5 - 0.05, 2.0 + floor * 3.1, 0);
      bldgGroup.add(sideWin, sideWinL);
    }
  } else if (style === 'modern') {
    const lowerH = h * 0.48;
    const upperH = h * 0.52;
    const lower = new THREE.Mesh(sBox(w * 0.85, lowerH, d * 0.85), sStdMat('#475569', 0.7));
    lower.position.set(-w * 0.06, lowerH * 0.5 + 0.15, 0);
    lower.castShadow = true;
    bldgGroup.add(lower);

    const upper = new THREE.Mesh(sBox(w * 1.05, upperH, d * 0.96), wallMat);
    upper.position.set(w * 0.06, lowerH + upperH * 0.5 + 0.15, 0);
    upper.castShadow = true;
    bldgGroup.add(upper);

    const glassGeo = sBox(w * 0.88, upperH * 0.65, 0.18);
    const glassWall = new THREE.Mesh(glassGeo, nightWindowMat);
    glassWall.position.set(w * 0.06, lowerH + upperH * 0.52 + 0.15, d * 0.48 + 0.05);
    const glassBack = new THREE.Mesh(glassGeo, nightWindowMat);
    glassBack.position.set(w * 0.06, lowerH + upperH * 0.52 + 0.15, -d * 0.48 - 0.05);
    bldgGroup.add(glassWall, glassBack);

    const col = new THREE.Mesh(sCyl(0.22, 0.22, lowerH + 0.4, 6), trimMat);
    col.position.set(w * 0.48, lowerH * 0.5, d * 0.36);
    bldgGroup.add(col);
  } else {
    const body = new THREE.Mesh(sBox(w, h, d), wallMat);
    body.position.y = h * 0.5 + 0.15;
    body.castShadow = true;
    bldgGroup.add(body);

    const roofRadius = Math.max(w, d) * 0.78;
    const hipRoof = new THREE.Mesh(sCone(roofRadius, 2.4, 4), roofMat);
    hipRoof.rotation.y = Math.PI / 4;
    hipRoof.position.y = h + 1.32;
    bldgGroup.add(hipRoof);

    for (const px of [-w * 0.36, w * 0.36]) {
      const post = new THREE.Mesh(sBox(0.24, h * 0.75, 0.24), trimMat);
      post.position.set(px, h * 0.38, d * 0.5 + 1.2);
      bldgGroup.add(post);
    }
    const porchRoof = new THREE.Mesh(sBox(w * 0.88, 0.2, 1.6), roofMat);
    porchRoof.position.set(0, h * 0.78, d * 0.5 + 0.75);
    bldgGroup.add(porchRoof);

    const winGeo = sBox(1.4, 1.35, 0.14);
    for (const wx of [-w * 0.26, w * 0.26]) {
      const win = new THREE.Mesh(winGeo, nightWindowMat);
      win.position.set(wx, 2.1, d * 0.5 + 0.05);
      const winB = new THREE.Mesh(winGeo, nightWindowMat);
      winB.position.set(wx, 2.1, -d * 0.5 - 0.05);
      bldgGroup.add(win, winB);
    }
    const ac = new THREE.Mesh(sBox(1.5, 0.55, 1.2), sStdMat('#64748b', 0.6, 0.4));
    ac.position.set(w * 0.2, h + 0.42, -d * 0.15);
    bldgGroup.add(ac);

    const balcony = new THREE.Mesh(sBox(w * 0.45, 0.16, 1.3), trimMat);
    balcony.position.set(0, h * 0.55, d * 0.5 + 0.65);
    bldgGroup.add(balcony);
  }

  if (lot.hasGarden) {
    const lawn = new THREE.Mesh(sBox(w + 5.6, 0.16, d + 5.6), sStdMat('#22a34a', 0.92));
    lawn.position.y = 0.02;
    lawn.receiveShadow = true;
    bldgGroup.add(lawn);

    const hedgeMat = sStdMat('#15803d', 0.88);
    const flowerColors = ['#f43f5e', '#facc15', '#ec4899', '#a855f7'];
    const hedgePositions: Array<[number, number]> = [
      [-w * 0.5 - 1.6, d * 0.5 + 1.6],
      [w * 0.5 + 1.6, d * 0.5 + 1.6],
      [-w * 0.5 - 1.6, -d * 0.5 - 1.6],
      [w * 0.5 + 1.6, -d * 0.5 - 1.6],
    ];
    hedgePositions.forEach(([hx, hz], idx) => {
      const hedge = new THREE.Mesh(sBox(2.2, 0.95, 1.1), hedgeMat);
      hedge.position.set(hx, 0.42, hz);
      bldgGroup.add(hedge);

      const flower = new THREE.Mesh(sSphere(0.32, 6, 5), sStdMat(flowerColors[idx % flowerColors.length], 0.7));
      flower.position.set(hx * 0.85, 0.36, hz);
      bldgGroup.add(flower);
    });

    const mailboxPost = new THREE.Mesh(sBox(0.14, 1.1, 0.14), sStdMat('#334155', 0.6));
    mailboxPost.position.set(w * 0.5 + 2.1, 0.55, d * 0.5 + 2.1);
    const mailboxTop = new THREE.Mesh(sBox(0.34, 0.24, 0.48), sStdMat('#0284c7', 0.45));
    mailboxTop.position.set(w * 0.5 + 2.1, 1.15, d * 0.5 + 2.1);
    bldgGroup.add(mailboxPost, mailboxTop);

    if (lot.hasPool) {
      const px = lot.poolLocalX ?? 0;
      const pz = lot.poolLocalZ ?? -(d * 0.5 + 3.6);
      const backLawn = new THREE.Mesh(sBox(w + 5.2, 0.16, 4.4), sStdMat('#22a34a', 0.92));
      backLawn.position.set(px, 0.015, pz - 0.5);
      backLawn.receiveShadow = true;
      bldgGroup.add(backLawn);

      const poolDeck = new THREE.Mesh(sBox(5.6, 0.16, 3.9), sStdMat('#e7e5e4', 0.78));
      poolDeck.position.set(px, 0.11, pz);
      poolDeck.receiveShadow = true;
      bldgGroup.add(poolDeck);

      const poolTrim = new THREE.Mesh(sBox(4.95, 0.08, 3.35), sStdMat('#cbd5e1', 0.5));
      poolTrim.position.set(px, 0.21, pz);
      bldgGroup.add(poolTrim);

      const poolWaterMat = sharedMat('house:poolWater', () =>
        new THREE.MeshStandardMaterial({
          color: '#06b6d4',
          emissive: '#0891b2',
          emissiveIntensity: 0.22,
          roughness: 0.08,
          metalness: 0.2,
        }),
      );
      const poolWater = new THREE.Mesh(sBox(4.6, 0.09, 3.0), poolWaterMat);
      poolWater.position.set(px, 0.215, pz);
      bldgGroup.add(poolWater);

      // Chrome Ladder + Sun Lounger + Striped Umbrella
      const chromeMat = sStdMat('#e2e8f0', 0.18, 0.9);
      for (const lx of [px - 1.9, px - 1.5]) {
        const rail = new THREE.Mesh(sCyl(0.03, 0.03, 0.52, 6), chromeMat);
        rail.position.set(lx, 0.42, pz + 1.48);
        bldgGroup.add(rail);
      }
      const lounger = new THREE.Mesh(sBox(0.75, 0.16, 1.75), sStdMat('#f8fafc', 0.6));
      lounger.position.set(px + 2.35, 0.26, pz);
      const pole = new THREE.Mesh(sCyl(0.035, 0.035, 1.9, 6), chromeMat);
      pole.position.set(px - 2.35, 1.05, pz);
      const umbrella = new THREE.Mesh(sCone(1.15, 0.46, 8), sStdMat('#f43f5e', 0.65));
      umbrella.position.set(px - 2.35, 2.02, pz);
      bldgGroup.add(lounger, pole, umbrella);
    }
  }

  if (lot.hasSprinkler) {
    const nozzle = new THREE.Mesh(sCyl(0.08, 0.12, 0.48, 6), sStdMat('#94a3b8', 0.25, 0.75));
    nozzle.position.set(lot.sprinklerX - lot.x, 0.14, lot.sprinklerZ - lot.z);
    group.add(nozzle);
  }

  return group;
}

export function buildTreeGroup(spec: TreeSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.yaw;
  group.scale.setScalar(spec.scale);

  if (spec.kind === 'palm') {
    const trunkGeo = sharedGeo('tree:palmTrunk', () => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.55, 0),
        new THREE.Vector3(0.18, 2.2, 0.08),
        new THREE.Vector3(0.55, 5.2, 0.18),
        new THREE.Vector3(0.85, 7.6, 0.25),
      ]);
      return new THREE.TubeGeometry(curve, 8, 0.26, 6, false);
    });
    const trunk = new THREE.Mesh(trunkGeo, sStdMat('#8b6a4e', 0.92));
    trunk.castShadow = true;
    group.add(trunk);

    const frondMat = sharedMat(`tree:frond:${spec.tintHex}`, () =>
      new THREE.MeshStandardMaterial({ color: spec.tintHex, roughness: 0.72, side: THREE.DoubleSide }),
    );
    const crownTop = new THREE.Vector3(0.85, 7.6, 0.25);

    const cocoMat = sStdMat('#5c3a21', 0.8);
    const cocoGeo = sSphere(0.18, 6, 5);
    for (let c = 0; c < 3; c++) {
      const coco = new THREE.Mesh(cocoGeo, cocoMat);
      const a = (c / 3) * Math.PI * 2;
      coco.position.set(crownTop.x + Math.cos(a) * 0.28, crownTop.y - 0.18, crownTop.z + Math.sin(a) * 0.28);
      group.add(coco);
    }

    const bladeGeo = sBox(0.65, 0.06, 2.9);
    const tipGeo = sBox(0.42, 0.05, 1.4);
    for (let f = 0; f < 7; f++) {
      const frondPivot = new THREE.Group();
      frondPivot.position.copy(crownTop);
      frondPivot.rotation.y = (f / 7) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, frondMat);
      blade.position.set(0, 0.12, 1.35);
      blade.rotation.x = 0.34;
      const tip = new THREE.Mesh(tipGeo, frondMat);
      tip.position.set(0, -0.58, 3.15);
      tip.rotation.x = 0.72;
      frondPivot.add(blade, tip);
      group.add(frondPivot);
    }
  } else {
    const trunk = new THREE.Mesh(sCyl(0.22, 0.36, 3.4, 6), sStdMat('#5c3c24', 0.92));
    trunk.position.y = 0.85;
    trunk.castShadow = true;
    group.add(trunk);

    const pineMat = sStdMat(spec.tintHex, 0.84);
    for (const [r, h, y] of [
      [2.5, 3.5, 3.2],
      [1.9, 3.1, 5.1],
      [1.25, 2.7, 6.8],
    ]) {
      const cone = new THREE.Mesh(sCone(r, h, 7), pineMat);
      cone.position.y = y;
      cone.castShadow = true;
      group.add(cone);
    }
  }

  return group;
}

export function buildStreetLampGroup(
  spec: StreetLampSpec,
  brightBulbMat: THREE.MeshStandardMaterial,
  dimBulbMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.yaw;

  const poleMat = sStdMat('#27272a', 0.38, 0.65);
  const base = new THREE.Mesh(sCyl(0.18, 0.24, 0.9, 6), poleMat);
  base.position.y = 0.15;
  const pole = new THREE.Mesh(sCyl(0.08, 0.12, 6.2, 6), poleMat);
  pole.position.y = 3.1;
  const arm = new THREE.Mesh(sBox(0.12, 0.12, 1.45), poleMat);
  arm.position.set(0, 6.1, -0.65);
  const head = new THREE.Mesh(sBox(0.38, 0.14, 0.55), poleMat);
  head.position.set(0, 6.02, -1.25);
  const bulb = new THREE.Mesh(sBox(0.32, 0.1, 0.46), spec.isDimStreet ? dimBulbMat : brightBulbMat);
  bulb.position.set(0, 5.93, -1.25);
  group.add(base, pole, arm, head, bulb);

  return group;
}

export interface TrafficSignalRig {
  group: THREE.Group;
  nsRed: THREE.MeshStandardMaterial;
  nsYellow: THREE.MeshStandardMaterial;
  nsGreen: THREE.MeshStandardMaterial;
  ewRed: THREE.MeshStandardMaterial;
  ewYellow: THREE.MeshStandardMaterial;
  ewGreen: THREE.MeshStandardMaterial;
}

export function buildTrafficSignalGroup(spec: TrafficSignalSpec, y: number): TrafficSignalRig {
  const group = new THREE.Group();
  group.position.set(spec.x, y, spec.z);

  const metalMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7, roughness: 0.35 });
  const boxMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 });

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 6.2, 8), metalMat);
  mast.position.y = 3.1;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 0.16), metalMat);
  arm.position.set(-2.6, 6.0, 0);
  group.add(mast, arm);

  const mkLampMat = (col: string) =>
    new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.1, roughness: 0.25 });

  const nsRed = mkLampMat('#ef4444');
  const nsYellow = mkLampMat('#facc15');
  const nsGreen = mkLampMat('#22c55e');
  const ewRed = mkLampMat('#ef4444');
  const ewYellow = mkLampMat('#facc15');
  const ewGreen = mkLampMat('#22c55e');

  // N-S Signal Housing (facing Z traffic)
  const nsBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.45), boxMat);
  nsBox.position.set(-4.2, 5.3, 0);
  group.add(nsBox);
  for (const [mat, dy] of [
    [nsRed, 0.42],
    [nsYellow, 0],
    [nsGreen, -0.42],
  ] as Array<[THREE.MeshStandardMaterial, number]>) {
    const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat);
    l1.position.set(-4.2, 5.3 + dy, 0.23);
    const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat);
    l2.position.set(-4.2, 5.3 + dy, -0.23);
    group.add(l1, l2);
  }

  // E-W Signal Housing (facing X traffic)
  const ewBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.45, 0.55), boxMat);
  ewBox.position.set(0, 4.4, 0.35);
  group.add(ewBox);
  for (const [mat, dy] of [
    [ewRed, 0.42],
    [ewYellow, 0],
    [ewGreen, -0.42],
  ] as Array<[THREE.MeshStandardMaterial, number]>) {
    const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat);
    l1.position.set(0.23, 4.4 + dy, 0.35);
    const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat);
    l2.position.set(-0.23, 4.4 + dy, 0.35);
    group.add(l1, l2);
  }

  return { group, nsRed, nsYellow, nsGreen, ewRed, ewYellow, ewGreen };
}

export function buildCrosswalkGroup(crosswalks: ReadonlyArray<CrosswalkSpec>, floorY: number): THREE.Group {
  const group = new THREE.Group();
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.92, metalness: 0.0 });
  const stripeGeo = new THREE.BoxGeometry(0.65, 0.015, 2.8);

  for (const cw of crosswalks) {
    const count = 6;
    const step = cw.width / count;
    for (let i = 0; i < count; i++) {
      const off = -cw.width * 0.5 + step * (i + 0.5);
      const m = new THREE.Mesh(stripeGeo, stripeMat);
      if (cw.axis === 'x') {
        m.position.set(cw.x + off, floorY + 0.04, cw.z);
      } else {
        m.position.set(cw.x, floorY + 0.04, cw.z + off);
        m.rotation.y = Math.PI / 2;
      }
      group.add(m);
    }
  }
  return group;
}

export function buildWelcomeSignArch(spec: WelcomeSignSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.yaw;

  const postMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.65, roughness: 0.35 });
  for (const px of [-8.8, 8.8]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 8.8, 10), postMat);
    pillar.position.set(px, 4.4, 0);
    pillar.castShadow = true;
    group.add(pillar);
  }
  const truss = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.45, 0.5), postMat);
  truss.position.set(0, 8.6, 0);
  group.add(truss);

  const tex = createRoadSignTexture({
    title: spec.title,
    subtitle: spec.subtitle,
    bgHex: '#0f172a',
    borderHex: spec.accentColor,
    accentHex: spec.accentColor,
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: '#ffffff',
    emissiveMap: tex,
    emissiveIntensity: 0.14,
    roughness: 0.45,
  });
  const board = new THREE.Mesh(new THREE.BoxGeometry(12.8, 4.2, 0.35), signMat);
  board.position.set(0, 7.6, 0);
  group.add(board);

  return group;
}

export function buildAutobahnGantry(opts: {
  x: number;
  y: number;
  z: number;
  yaw: number;
  title: string;
  subtitle: string;
  isAutobahn: boolean;
}): THREE.Group {
  const group = new THREE.Group();
  group.position.set(opts.x, opts.y, opts.z);
  group.rotation.y = opts.yaw;

  const span = opts.isAutobahn ? 18.0 : 12.6;
  const steelMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.7, roughness: 0.35 });
  for (const sx of [-span * 0.5, span * 0.5]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 7.4, 8), steelMat);
    post.position.set(sx, 3.7, 0);
    group.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.35, 0.35), steelMat);
  beam.position.set(0, 7.2, 0);
  group.add(beam);

  const tex = createRoadSignTexture({
    title: opts.title,
    subtitle: opts.subtitle,
    bgHex: opts.isAutobahn ? '#1d4ed8' : '#fef08a',
    borderHex: opts.isAutobahn ? '#f8fafc' : '#1e293b',
    accentHex: opts.isAutobahn ? '#38bdf8' : '#16a34a',
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: tex,
    color: '#ffffff',
    roughness: 0.5,
  });
  if (!opts.isAutobahn) {
    // Dark text contrast handled nicely on country sign via frame
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.0, 0.25), signMat);
  panel.position.set(0, 6.4, 0);
  group.add(panel);
  return group;
}

export function buildHighwayGuardrails(road: RoadSegment, floorAt: (x: number, z: number) => number): THREE.Group {
  const group = new THREE.Group();
  const dx = road.x1 - road.x0;
  const dz = road.z1 - road.z0;
  const len = Math.hypot(dx, dz);
  const steps = Math.max(4, Math.floor(len / 28));
  const railMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.72, roughness: 0.32 });
  const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 });

  const angle = Math.atan2(dx, dz);
  const nx = Math.cos(angle);
  const nz = -Math.sin(angle);
  const halfW = road.width * 0.5 + 0.8;

  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const tm = (t0 + t1) * 0.5;
    const mx = road.x0 + dx * tm;
    const mz = road.z0 + dz * tm;
    const segLen = len / steps;

    for (const side of [-1, 1]) {
      const px = mx + nx * halfW * side;
      const pz = mz + nz * halfW * side;
      const py = floorAt(px, pz);

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), postMat);
      post.position.set(px, py + 0.45, pz);
      group.add(post);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, segLen), railMat);
      rail.position.set(px, py + 0.65, pz);
      rail.rotation.y = angle;
      group.add(rail);
    }
  }
  return group;
}

export function buildStreetHydrantsAndBenches(roads: ReadonlyArray<RoadSegment>, floorY: number): THREE.Group {
  const group = new THREE.Group();
  const benchMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.82 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.4 });
  const hydrantMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });

  let idx = 0;
  for (const r of roads) {
    if (!r.isMainAvenue || r.isMountainRoad || r.highwayMode) continue;
    const dx = r.x1 - r.x0;
    const dz = r.z1 - r.z0;
    const len = Math.hypot(dx, dz);
    if (len < 40) continue;
    const dirX = dx / len;
    const dirZ = dz / len;
    const perpX = -dirZ;
    const perpZ = dirX;

    for (let d = 22; d < len - 22; d += 46) {
      const px = r.x0 + dirX * d + perpX * (r.width * 0.5 + 2.2);
      const pz = r.z0 + dirZ * d + perpZ * (r.width * 0.5 + 2.2);
      // Never place sidewalk benches or hydrants inside perpendicular crossing streets or intersections!
      if (isOnRoad(px, pz, roads, 2.5)) continue;
      if (idx % 2 === 0) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.62), benchMat);
        seat.position.set(px, floorY + 0.48, pz);
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 0.12), benchMat);
        back.position.set(px, floorY + 0.72, pz - 0.24);
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.56), ironMat);
        legL.position.set(px - 0.68, floorY + 0.24, pz);
        const legR = legL.clone();
        legR.position.x = px + 0.68;
        group.add(seat, back, legL, legR);
      } else {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.72, 8), hydrantMat);
        body.position.set(px, floorY + 0.36, pz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), hydrantMat);
        cap.position.set(px, floorY + 0.74, pz);
        group.add(body, cap);
      }
      idx++;
    }
  }
  return group;
}

export interface GondolaCabinRig {
  group: THREE.Group;
  doorL: THREE.Mesh;
  doorR: THREE.Mesh;
  seatAnchor: THREE.Object3D;
}

export interface GondolaRig {
  group: THREE.Group;
  cabins: GondolaCabinRig[];
  bullwheels: THREE.Object3D[];
  updateLoop: (loopPhase: number) => void;
}

export function buildGondolaSystem(
  spec: GondolaSpec,
  floorAt: (x: number, z: number) => number,
): GondolaRig {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.78, roughness: 0.28 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.82, roughness: 0.26 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.84 });
  const oakMat = new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.72 });
  const snowRoofMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.72 });
  const skiRedMat = new THREE.MeshPhysicalMaterial({
    color: '#dc2626',
    metalness: 0.35,
    roughness: 0.25,
    clearcoat: 0.85,
  });
  const cabinGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    metalness: 0.08,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const stripeGoldMat = new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.28 });
  const warmLampMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 1.4 });
  const bullwheels: THREE.Object3D[] = [];

  const cableHalfWidth = 2.1;
  const archHeight = 28.0;
  const basePt = { x: spec.baseX, y: spec.baseY, z: spec.baseZ };
  const summitPt = { x: spec.summitX, y: spec.summitY, z: spec.summitZ };

  const buildStation = (x: number, y: number, z: number, label: string, accent: string) => {
    const st = new THREE.Group();
    st.position.set(x, y, z);

    // Deep timber/stone foundation + Elevated +2.0m walkable Boarding Deck
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(10.6, 5.2, 9.8), steelMat);
    foundation.position.y = -0.8;
    foundation.receiveShadow = true;
    st.add(foundation);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.35, 10.0), oakMat);
    deck.position.y = 1.85;
    deck.receiveShadow = true;
    st.add(deck);

    // Yellow safety hazard boarding stripes along cabin edge
    for (const sz of [-4.4, 4.4]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.04, 0.35), stripeGoldMat);
      strip.position.set(0, 2.04, sz);
      st.add(strip);
    }

    // Walkable Sloped East Timber Access Ramp (from ground x=+11.4m up to deck x=+5.2m)
    const rampLen = 6.6;
    const rampAngle = Math.atan2(2.0, 6.2);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.3, 6.2), oakMat);
    ramp.position.set(8.2, 0.92, 0);
    ramp.rotation.z = rampAngle;
    ramp.receiveShadow = true;
    st.add(ramp);

    // Ramp handrails
    for (const rz of [-2.9, 2.9]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.1, 0.1), darkSteelMat);
      rail.position.set(8.2, 1.88, rz);
      rail.rotation.z = rampAngle;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), darkSteelMat);
      post.position.set(11.1, 0.55, rz);
      st.add(rail, post);
    }

    // 4 Open Corner Timber Pillars supporting high snowy Alpine Canopy (so players walk freely inside!)
    for (const [px, pz] of [
      [-4.6, -4.3],
      [4.6, -4.3],
      [-4.6, 4.3],
      [4.6, 4.3],
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.2, 0.55), timberMat);
      col.position.set(px, 5.0, pz);
      col.castShadow = true;
      st.add(col);
    }

    // Pitched snowy canopy roof + warm overhead terminal lights
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.45, 11.2), timberMat);
    canopy.position.y = 8.1;
    canopy.castShadow = true;
    const roofCap = new THREE.Mesh(new THREE.ConeGeometry(8.4, 2.9, 4), snowRoofMat);
    roofCap.rotation.y = Math.PI / 4;
    roofCap.position.y = 9.7;
    st.add(canopy, roofCap);

    const ceilLamp = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 1.2), warmLampMat);
    ceilLamp.position.set(0, 7.82, 0);
    st.add(ceilLamp);

    // Giant Rotating Drive Bullwheel at exact cableHalfWidth radius (2.1m)!
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, spec.cableLiftHeight, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(cableHalfWidth, 0.16, 10, 28), skiRedMat);
    rim.rotation.x = Math.PI / 2;
    wheelGroup.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.7, 12), darkSteelMat);
    wheelGroup.add(hub);
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(cableHalfWidth * 2, 0.14, 0.18), steelMat);
      spoke.rotation.y = (s * Math.PI) / 4;
      wheelGroup.add(spoke);
    }
    st.add(wheelGroup);
    bullwheels.push(wheelGroup);

    // Ski rack stand grounded beside the station ramp entrance!
    const rack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 0.38), timberMat);
    rack.position.set(12.2, 0.7, 3.8);
    st.add(rack);
    for (const sx of [-0.7, 0, 0.7]) {
      const propSki = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.06), skiRedMat);
      propSki.position.set(12.2 + sx, 1.0, 3.8);
      propSki.rotation.x = -0.14;
      st.add(propSki);
    }

    const signTex = createRoadSignTexture({
      title: label,
      subtitle: 'ENTER CABIN [E] / [F] · SKIS [K]',
      bgHex: '#0f172a',
      borderHex: accent,
      accentHex: accent,
    });
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(7.6, 1.75, 0.24),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.22 }),
    );
    banner.position.set(0, 6.85, 4.75);
    st.add(banner);
    group.add(st);
  };

  buildStation(spec.baseX, spec.baseY, spec.baseZ, 'ALPINE BASE LIFT', '#38bdf8');
  buildStation(spec.summitX, spec.summitY, spec.summitZ, 'SKI SUMMIT 2400M', '#f43f5e');

  // Arched Twin Haul Cables following exact gondolaCablePointAt spline (zero mountain clipping!)
  const dx = spec.summitX - spec.baseX;
  const dz = spec.summitZ - spec.baseZ;
  const hLen = Math.max(0.001, Math.hypot(dx, dz));
  const rx = -dz / hLen;
  const rz = dx / hLen;
  const segs = 16;

  for (const side of [-1, 1]) {
    for (let i = 0; i < segs; i++) {
      const a = gondolaCablePointAt(i / segs, basePt, summitPt, spec.cableLiftHeight, archHeight);
      const b = gondolaCablePointAt((i + 1) / segs, basePt, summitPt, spec.cableLiftHeight, archHeight);
      const va = new THREE.Vector3(a.x + rx * cableHalfWidth * side, a.y, a.z + rz * cableHalfWidth * side);
      const vb = new THREE.Vector3(b.x + rx * cableHalfWidth * side, b.y, b.z + rz * cableHalfWidth * side);
      const span = new THREE.Vector3().subVectors(vb, va);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, span.length() + 0.08, 6), darkSteelMat);
      cable.position.copy(va).add(vb).multiplyScalar(0.5);
      cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
      group.add(cable);
    }
  }

  // 3 Detailed Steel Support Pylons with Cross-Arms & Roller Sheave Wheels
  const pylonYaw = Math.atan2(dx, dz);
  for (const t of [0.25, 0.52, 0.78]) {
    const pt = gondolaCablePointAt(t, basePt, summitPt, spec.cableLiftHeight, archHeight);
    const groundY = floorAt(pt.x, pt.z);
    const towerH = Math.max(5, pt.y - groundY + 0.35);

    const pGroup = new THREE.Group();
    pGroup.position.set(pt.x, groundY, pt.z);
    pGroup.rotation.y = pylonYaw;

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.78, towerH + 2.2, 10), steelMat);
    mast.position.y = towerH * 0.5 - 1.1;
    mast.castShadow = true;
    const footing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.4), darkSteelMat);
    footing.position.y = -0.4;
    pGroup.add(mast, footing);

    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(cableHalfWidth * 2 + 1.4, 0.38, 0.48), darkSteelMat);
    crossBar.position.y = towerH - 0.35;
    pGroup.add(crossBar);

    for (const side of [-1, 1]) {
      const sheaveBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.85), steelMat);
      sheaveBar.position.set(side * cableHalfWidth, towerH - 0.12, 0);
      pGroup.add(sheaveBar);
      for (const sz of [-0.65, 0, 0.65]) {
        const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 10), skiRedMat);
        roller.rotation.z = Math.PI / 2;
        roller.position.set(side * cableHalfWidth, towerH - 0.12, sz);
        pGroup.add(roller);
      }
    }
    group.add(pGroup);
  }

  // 4 Detailed Enterable Panoramic Glass Gondola Cabins
  const cabins: GondolaCabinRig[] = [];
  const totalCabins = 4;

  for (let i = 0; i < totalCabins; i++) {
    const cab = new THREE.Group();

    // Top cable clamp + articulated C-hanger arm
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.68), darkSteelMat);
    clamp.position.y = 0;
    const armTop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.65, 8), steelMat);
    armTop.position.y = -0.85;
    const armSpread = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.22), darkSteelMat);
    armSpread.position.y = -1.66;
    cab.add(clamp, armTop, armSpread);

    // Aerodynamic Roof Pod + Exterior Ski Carrier Rack (with 2 bright skis!) + Warm Interior Dome Light
    const roofPod = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.22, 2.98), skiRedMat);
    roofPod.position.y = -1.82;
    const roofVent = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 1.7), darkSteelMat);
    roofVent.position.y = -1.66;
    const domeLight = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.85), warmLampMat);
    domeLight.position.y = -1.94;
    cab.add(roofPod, roofVent, domeLight);

    // Exterior side ski-holder quiver on cabin exterior
    const quiver = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.55), darkSteelMat);
    quiver.position.set(1.26, -3.05, 0);
    const heldSki = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.65, 0.14), stripeGoldMat);
    heldSki.position.set(1.32, -2.75, 0.08);
    cab.add(quiver, heldSki);

    // Timber Floor Deck + Lower Crimson & Silver Waist Shell (leaves upper half crystal-clear!)
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.16, 2.86), oakMat);
    floorDeck.position.y = -3.72;
    const waistLower = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.78, 2.96), skiRedMat);
    waistLower.position.y = -3.32;
    waistLower.castShadow = true;
    const silverBelt = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 3.0), snowRoofMat);
    silverBelt.position.y = -2.92;
    cab.add(floorDeck, waistLower, silverBelt);

    // 4 Corner Structural Mullion Pillars
    for (const [mx, mz] of [
      [-1.08, -1.38],
      [1.08, -1.38],
      [-1.08, 1.38],
      [1.08, 1.38],
    ]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.28, 0.14), darkSteelMat);
      mullion.position.set(mx, -2.35, mz);
      cab.add(mullion);
    }

    // Facing Interior Passenger Benches + Central Brass Handrail Pole
    for (const bz of [-0.92, 0.92]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 0.52), timberMat);
      bench.position.set(0, -3.22, bz);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.48), darkSteelMat);
      cushion.position.set(0, -3.12, bz);
      cab.add(bench, cushion);
    }
    const centerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.75, 8), stripeGoldMat);
    centerPole.position.set(0, -2.85, 0);
    cab.add(centerPole);

    // Seat anchor inside cabin where player sits visibly!
    const seatAnchor = new THREE.Object3D();
    seatAnchor.position.set(0, -3.65, 0.12);
    cab.add(seatAnchor);

    // Front/Rear Panoramic Glass + Sliding Boarding Glass Doors on both sides
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.12, 1.15), cabinGlassMat);
    frontGlass.position.set(0, -2.38, 1.44);
    const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.12, 1.15), cabinGlassMat);
    backGlass.position.set(0, -2.38, -1.44);
    backGlass.rotation.y = Math.PI;
    cab.add(frontGlass, backGlass);

    const doorL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.24, 1.18), cabinGlassMat);
    doorL.position.set(-1.14, -2.4, -0.58);
    const doorR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.24, 1.18), cabinGlassMat);
    doorR.position.set(1.14, -2.4, 0.58);
    cab.add(doorL, doorR);

    group.add(cab);
    cabins.push({ group: cab, doorL, doorR, seatAnchor });
  }

  const updateLoop = (loopPhase: number) => {
    for (let i = 0; i < cabins.length; i++) {
      const pose = computeGondolaPose({
        loopPhase,
        cabinIndex: i,
        totalCabins: cabins.length,
        base: basePt,
        summit: summitPt,
        liftHeight: spec.cableLiftHeight,
        cableHalfWidth,
        archHeight,
      });
      const cab = cabins[i];
      cab.group.position.set(pose.x, pose.y, pose.z);
      cab.group.rotation.y = pose.yaw;
      cab.doorL.position.z = -0.58 - pose.doorOpen * 0.68;
      cab.doorR.position.z = 0.58 + pose.doorOpen * 0.68;
    }
    const wheelAngle = loopPhase * Math.PI * 22;
    for (const bw of bullwheels) {
      bw.rotation.y = wheelAngle;
    }
  };

  updateLoop(0.01);

  return { group, cabins, bullwheels, updateLoop };
}

export interface SkiResortExtras {
  group: THREE.Group;
  jumpRamps: Array<{ x: number; y: number; z: number }>;
}

/**
 * Full Monte Leonida Ski Resort Village, Aprés-Ski Chalet, Slalom Racing Gates,
 * Jump Ramps, Frosted Pines, and Ocean Drive Highway Sign!
 */
export function buildSkiResortDetails(
  spec: GondolaSpec,
  floorAt: (x: number, z: number) => number,
): SkiResortExtras {
  const group = new THREE.Group();
  const jumpRamps: Array<{ x: number; y: number; z: number }> = [];

  const logMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.84 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9 });
  const snowMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.72 });
  const warmWinMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#fbbf24', emissiveIntensity: 1.15 });
  const redGateMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.35 });
  const blueGateMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.35 });
  const neonRampMat = new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#eab308', emissiveIntensity: 0.8 });

  // 1. Grand Ski Resort Timber Chalet & Patio cleanly north of Ski Resort Blvd (z=-164), facing south toward the road & piste
  const chaletX = spec.baseX + 20;
  const chaletZ = -184;
  const chaletY = floorAt(chaletX, chaletZ);
  const chalet = new THREE.Group();
  chalet.position.set(chaletX, chaletY, chaletZ);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 13), logMat);
  deck.position.y = -0.25;
  deck.receiveShadow = true;
  chalet.add(deck);

  const lodge = new THREE.Mesh(new THREE.BoxGeometry(12.5, 5.2, 9.2), logMat);
  lodge.position.y = 2.8;
  lodge.castShadow = true;
  chalet.add(lodge);

  const chaletRoof = new THREE.Mesh(new THREE.ConeGeometry(8.8, 3.8, 4), snowMat);
  chaletRoof.rotation.y = Math.PI / 4;
  chaletRoof.position.y = 7.3;
  chaletRoof.castShadow = true;
  chalet.add(chaletRoof);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.8, 1.4), stoneMat);
  chimney.position.set(-4.2, 6.8, -2.5);
  chalet.add(chimney);

  for (const wx of [-3.4, 0, 3.4]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.7, 0.18), warmWinMat);
    win.position.set(wx, 2.7, 4.65);
    chalet.add(win);
  }

  // Aprés-Ski Outdoor Patio Tables & Umbrellas
  for (const tx of [-4.2, 4.2]) {
    const table = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 10), logMat);
    table.position.set(tx, 0.95, 5.4);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), stoneMat);
    pole.position.set(tx, 1.7, 5.4);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.65, 8), tx < 0 ? redGateMat : blueGateMat);
    umb.position.set(tx, 3.05, 5.4);
    chalet.add(table, pole, umb);
  }
  group.add(chalet);

  // 2. Ski Resort Parkplatz (Paved Parking Lot beside Ski Resort Blvd & Gondola Base)
  const parkX = spec.baseX + 18; // -304
  const parkZ = -142;
  const parkY = floorAt(parkX, parkZ);
  const parkGroup = new THREE.Group();
  parkGroup.position.set(parkX, parkY, parkZ);

  const asphaltMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88 });
  const paintWhiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });
  const lotPad = new THREE.Mesh(new THREE.BoxGeometry(20, 0.16, 16), asphaltMat);
  lotPad.position.y = 0.04;
  lotPad.receiveShadow = true;
  parkGroup.add(lotPad);

  // Entry driveway apron connecting Parkplatz seamlessly up to Ski Resort Blvd (z=-164)
  const apron = new THREE.Mesh(new THREE.BoxGeometry(9, 0.16, 9.5), asphaltMat);
  apron.position.set(0, 0.04, -12.0);
  apron.receiveShadow = true;
  parkGroup.add(apron);

  // 4 Painted Parking Bays + Concrete Wheel Stops
  for (let b = 0; b <= 3; b++) {
    const lx = -8.0 + b * 5.0;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 5.8), paintWhiteMat);
    line.position.set(lx, 0.13, 3.8);
    parkGroup.add(line);
    if (b < 3) {
      const stop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.28), stoneMat);
      stop.position.set(lx + 2.5, 0.18, 6.4);
      parkGroup.add(stop);
    }
  }

  // Parkplatz Perimeter Snow Curbs & Glowing PARKPLATZ Sign
  for (const [cx, cz, cw, cd] of [
    [-9.8, 0, 0.45, 16],
    [9.8, 0, 0.45, 16],
    [0, 7.8, 20.0, 0.45],
  ]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.28, cd), snowMat);
    curb.position.set(cx, 0.18, cz);
    parkGroup.add(curb);
  }
  const pSignPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.8, 8), stoneMat);
  pSignPost.position.set(-6.8, 1.9, -7.2);
  const pSignTex = createRoadSignTexture({
    title: 'P · PARKPLATZ',
    subtitle: 'SKI RESORT FREE PARKING',
    bgHex: '#1d4ed8',
    borderHex: '#f8fafc',
    accentHex: '#facc15',
  });
  const pSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(4.0, 1.45, 0.2),
    new THREE.MeshStandardMaterial({ map: pSignTex, emissive: '#ffffff', emissiveMap: pSignTex, emissiveIntensity: 0.22 }),
  );
  pSignBoard.position.set(-6.8, 3.6, -7.2);
  parkGroup.add(pSignPost, pSignBoard);
  group.add(parkGroup);

  // 3. Cool Small Gingerbread Model House (Lebkuchenhaus) on Flat Summit Plateau!
  const gbX = spec.summitX + 10; // -492
  const gbZ = spec.summitZ - 14; // -292
  const gbY = floorAt(gbX, gbZ);
  const gb = new THREE.Group();
  gb.position.set(gbX, gbY, gbZ);

  const biscuitMat = new THREE.MeshStandardMaterial({ color: '#8d4c24', roughness: 0.84 });
  const chocoMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.78 });
  const icingMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', roughness: 0.45 });
  const candyRedMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 });
  const candyPalette = ['#ec4899', '#22c55e', '#facc15', '#38bdf8', '#a855f7'].map(
    (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.32 }),
  );

  // Frosted sugar-snow base plinth & chocolate wafer entry steps
  const sugarBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 4.6), icingMat);
  sugarBase.position.y = -0.41;
  sugarBase.receiveShadow = true;
  const gbBody = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.2, 3.4), biscuitMat);
  gbBody.position.y = 1.28;
  gbBody.castShadow = true;
  gb.add(sugarBase, gbBody);

  // White piped-icing corner pillars & horizontal belt
  for (const [ix, iz] of [
    [-1.98, -1.68],
    [1.98, -1.68],
    [-1.98, 1.68],
    [1.98, 1.68],
  ]) {
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.24, 8), icingMat);
    trim.position.set(ix, 1.28, iz);
    gb.add(trim);
  }

  // Pitched sugar-glazed roof + scalloped white icing blobs along eaves!
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.22, 4.1), chocoMat);
  roofL.position.set(-1.05, 2.95, 0);
  roofL.rotation.z = 0.62;
  const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.22, 4.1), chocoMat);
  roofR.position.set(1.05, 2.95, 0);
  roofR.rotation.z = -0.62;
  const snowCapL = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.14, 3.95), icingMat);
  snowCapL.position.set(-1.05, 3.08, 0);
  snowCapL.rotation.z = 0.62;
  const snowCapR = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.14, 3.95), icingMat);
  snowCapR.position.set(1.05, 3.08, 0);
  snowCapR.rotation.z = -0.62;
  gb.add(roofL, roofR, snowCapL, snowCapR);

  // Ridge icing & pastel gumdrop studs along the roofline
  for (let g = -3; g <= 3; g++) {
    const gum = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 7), candyPalette[Math.abs(g) % candyPalette.length]);
    gum.position.set(0, 3.68, g * 0.54);
    gb.add(gum);
  }
  for (let e = -3; e <= 3; e++) {
    for (const sideX of [-2.18, 2.18]) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 6), icingMat);
      drop.position.set(sideX, 2.34, e * 0.56);
      gb.add(drop);
    }
  }

  // Candy-cane porch columns + Chocolate Door + Glowing Warm Cookie Windows + Chimney + Lollipop posts
  for (const cx of [-0.75, 0.75]) {
    const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.55, 8), icingMat);
    cane.position.set(cx, 0.96, 1.92);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.4, 8), candyRedMat);
    stripe.position.set(cx, 1.0, 1.92);
    gb.add(cane, stripe);
  }
  const chocoDoor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.45, 0.14), chocoMat);
  chocoDoor.position.set(0, 0.9, 1.72);
  const doorStep = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.65), chocoMat);
  doorStep.position.set(0, 0.22, 2.02);
  gb.add(chocoDoor, doorStep);

  for (const wx of [-1.25, 1.25]) {
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.12), icingMat);
    winFrame.position.set(wx, 1.38, 1.72);
    const winGlow = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.14), warmWinMat);
    winGlow.position.set(wx, 1.38, 1.74);
    gb.add(winFrame, winGlow);
  }
  const gbChimney = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.15, 0.56), candyRedMat);
  gbChimney.position.set(-1.1, 3.35, -0.8);
  const smokePuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 6), icingMat);
  smokePuff.position.set(-1.1, 4.15, -0.8);
  gb.add(gbChimney, smokePuff);

  for (const lx of [-1.55, 1.55]) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 6), icingMat);
    stick.position.set(lx, 0.65, 2.38);
    const lolli = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 12), lx < 0 ? candyPalette[0] : candyPalette[3]);
    lolli.rotation.x = Math.PI / 2;
    lolli.position.set(lx, 1.15, 2.38);
    gb.add(stick, lolli);
  }
  group.add(gb);

  // 4. Giant Glowing Welcome Arch over the Ski Resort Road Entrance
  const archX = spec.baseX + 26;
  const archZ = -164;
  const arch = buildWelcomeSignArch({
    title: 'MONTE LEONIDA SKI RESORT',
    subtitle: 'GONDOLA [E] · EQUIP SKIS [K] · SLALOM RUN',
    accentColor: '#38bdf8',
    x: archX,
    y: floorAt(archX, archZ),
    z: archZ,
    yaw: Math.PI / 2,
  });
  group.add(arch);

  // 5. Directional Ski Resort Sign right on Ocean Drive near Spawn so players always see where it is!
  const signY = floorAt(73.5, 4);
  const oceanSignTex = createRoadSignTexture({
    title: 'SKI RESORT 280M NW',
    subtitle: 'TAKE WEST BLV TO GONDOLA',
    bgHex: '#0f172a',
    borderHex: '#38bdf8',
    accentHex: '#facc15',
  });
  const dirSign = new THREE.Group();
  dirSign.position.set(70.5, signY, 6.2);
  dirSign.rotation.y = Math.PI * 0.32;
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.4, 8), stoneMat);
  p1.position.y = 2.2;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.45, 0.22),
    new THREE.MeshStandardMaterial({ map: oceanSignTex, emissive: '#ffffff', emissiveMap: oceanSignTex, emissiveIntensity: 0.25 }),
  );
  board.position.y = 3.8;
  dirSign.add(p1, board);
  group.add(dirSign);

  // 6. Slalom Racing Gates + 3 Snow Jump Ramps (starting cleanly below Summit Village plaza!)
  const dx = spec.baseX - spec.summitX;
  const dz = spec.baseZ - spec.summitZ;
  const len = Math.max(1, Math.hypot(dx, dz));
  const dirX = dx / len;
  const dirZ = dz / len;
  const perpX = -dirZ;
  const perpZ = dirX;
  const runYaw = Math.atan2(dirX, dirZ);

  for (let i = 0; i < 9; i++) {
    const t = 0.18 + i * 0.088;
    const zigzag = (i % 2 === 0 ? 1 : -1) * 7.5;
    const gx = spec.summitX + dx * t + perpX * zigzag;
    const gz = spec.summitZ + dz * t + perpZ * zigzag;
    const gy = floorAt(gx, gz);
    const mat = i % 2 === 0 ? redGateMat : blueGateMat;

    for (const side of [-2.4, 2.4]) {
      const px = gx + perpX * side;
      const pz = gz + perpZ * side;
      const py = floorAt(px, pz);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.1, 6), mat);
      pole.position.set(px, py + 0.95, pz);
      group.add(pole);
    }
    const flag = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.52, 0.1), mat);
    flag.position.set(gx, gy + 2.2, gz);
    flag.rotation.y = runYaw;
    group.add(flag);

    // Add 3 Snow Ski Jump Ramps along the slope!
    if (i === 2 || i === 5 || i === 7) {
      const rx = spec.summitX + dx * (t + 0.025);
      const rz = spec.summitZ + dz * (t + 0.025);
      const ry = floorAt(rx, rz);
      const rampGroup = new THREE.Group();
      rampGroup.position.set(rx, ry, rz);
      rampGroup.rotation.y = runYaw;
      const rampBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 6.4), snowMat);
      rampBody.rotation.x = 0.24;
      rampBody.position.y = 0.02;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(7.3, 0.18, 0.45), neonRampMat);
      lip.position.set(0, 1.22, 3.0);
      rampGroup.add(rampBody, lip);
      group.add(rampGroup);
      jumpRamps.push({ x: rx, y: ry, z: rz });
    }
  }

  // Snow-frosted pine trees framing both edges of the groomed ski piste
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.9 });
  const frostMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 });
  const pineGreenMat = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.88 });
  for (let s = 1; s <= 9; s++) {
    const t = s / 10;
    for (const side of [-1, 1]) {
      const tx = spec.summitX + dx * t + perpX * side * 22;
      const tz = spec.summitZ + dz * t + perpZ * side * 22;
      const ty = floorAt(tx, tz);
      const pTree = new THREE.Group();
      pTree.position.set(tx, ty, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 5.2, 6), trunkMat);
      trunk.position.y = 1.0;
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(2.4, 4.4, 7), pineGreenMat);
      cone1.position.y = 3.8;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.8, 7), frostMat);
      cap.position.y = 5.9;
      pTree.add(trunk, cone1, cap);
      group.add(pTree);
    }
  }

  return { group, jumpRamps };
}

/**
 * Roblox Doors-inspired Glowing Guiding Light Arrow hovering along the escape path.
 */
export function buildSeekGuideArrow(x: number, y: number, z: number, yaw: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y + 1.65, z);
  g.rotation.y = yaw;
  const mat = sharedMat('seek:arrowMat', () =>
    new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: '#06b6d4',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );
  const shaft = new THREE.Mesh(sBox(0.32, 0.22, 1.5), mat);
  const head = new THREE.Mesh(sCone(0.55, 1.0, 4), mat);
  head.rotation.x = Math.PI / 2;
  head.rotation.z = Math.PI / 4;
  head.position.z = 1.05;
  g.add(shaft, head);
  return g;
}

/**
 * Police Riot Roadblock Barricade to dodge or leap over during the Seek Chase!
 */
export function buildSeekBarricade(x: number, y: number, z: number, yaw: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  const stripeMat = sharedMat('seek:barricadeMat', () =>
    new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#ea580c', emissiveIntensity: 0.65 }),
  );
  const whiteMat = sStdMat('#f8fafc', 0.4);
  const bar = new THREE.Mesh(sBox(4.6, 0.48, 0.35), stripeMat);
  bar.position.y = 0.85;
  const legGeo = sBox(0.28, 1.05, 0.85);
  const legL = new THREE.Mesh(legGeo, whiteMat);
  legL.position.set(-1.9, 0.52, 0);
  const legR = new THREE.Mesh(legGeo, whiteMat);
  legR.position.set(1.9, 0.52, 0);
  g.add(bar, legL, legR);
  return g;
}

export function buildFountainGroup(spec: FountainSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);

  const marbleMat = sStdMat('#e2e8f0', 0.42, 0.08);
  const plazaStoneMat = sStdMat('#94a3b8', 0.84, 0.04);
  const brassMat = sStdMat('#eab308', 0.25, 0.85);
  const waterMat = sharedMat('fountain:water', () =>
    new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: '#0891b2',
      emissiveIntensity: 0.28,
      roughness: 0.1,
      metalness: 0.25,
    }),
  );
  const mistMat = sharedMat('fountain:mist', () =>
    new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const r = spec.radius;
  const apron = new THREE.Mesh(sCyl(r + 1.8, r + 2.0, 0.16, 12), plazaStoneMat);
  apron.position.y = 0.05;
  apron.receiveShadow = true;

  const basinOuter = new THREE.Mesh(sCyl(r, r * 1.05, 0.72, 12), marbleMat);
  basinOuter.position.y = 0.38;
  basinOuter.castShadow = true;

  const waterPool = new THREE.Mesh(sCyl(r * 0.88, r * 0.88, 0.12, 12), waterMat);
  waterPool.position.y = 0.68;

  const column = new THREE.Mesh(sCyl(0.42, 0.65, 1.55, 10), marbleMat);
  column.position.y = 1.15;
  column.castShadow = true;

  const upperBowl = new THREE.Mesh(sCyl(1.32, 0.48, 0.38, 12), marbleMat);
  upperBowl.position.y = 1.92;
  const upperWater = new THREE.Mesh(sCyl(1.16, 1.16, 0.08, 12), waterMat);
  upperWater.position.y = 2.08;

  const finial = new THREE.Mesh(sCyl(0.14, 0.24, 0.68, 8), brassMat);
  finial.position.y = 2.4;

  const sprayCone = new THREE.Mesh(sCone(0.62, 1.15, 10), mistMat);
  sprayCone.position.y = 3.1;
  sprayCone.rotation.x = Math.PI;

  group.add(apron, basinOuter, waterPool, column, upperBowl, upperWater, finial, sprayCone);
  return group;
}

export function buildRiverBridgesAndBanks(bridges: ReadonlyArray<RiverBridgeSpec>): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = sStdMat('#cbd5e1', 0.72, 0.06);
  const darkStoneMat = sStdMat('#64748b', 0.82, 0.08);
  const lampGlowMat = sharedMat('bridge:lamp', () =>
    new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 1.3 }),
  );

  for (const b of bridges) {
    const bg = new THREE.Group();
    const halfW = b.width * 0.5;
    const halfL = b.length * 0.5;
    const segs = 12;

    // Stone Bank Abutments at North & South banks (leaving central 18m river channel completely unobstructed!)
    for (const side of [-1, 1]) {
      const abut = new THREE.Mesh(sBox(b.width + 1.6, 3.6, 2.2), darkStoneMat);
      abut.position.set(b.x, CITY_ELEV - 1.65, b.z + side * (halfL - 1.4));
      abut.receiveShadow = true;
      bg.add(abut);
    }

    // Arched Stone Deck Under-Slab & Side Parapets following exact getBridgeElevationAt curve
    for (let i = 0; i < segs; i++) {
      const t0 = -1 + (2 * i) / segs;
      const t1 = -1 + (2 * (i + 1)) / segs;
      const tm = (t0 + t1) * 0.5;
      const z0 = b.z + t0 * halfL;
      const z1 = b.z + t1 * halfL;
      const y0 = CITY_ELEV + Math.max(0, Math.cos(t0 * Math.PI * 0.5)) * b.archHeight;
      const y1 = CITY_ELEV + Math.max(0, Math.cos(t1 * Math.PI * 0.5)) * b.archHeight;
      const ym = (y0 + y1) * 0.5;
      const segLen = Math.hypot(z1 - z0, y1 - y0) + 0.18;
      const slope = Math.atan2(y1 - y0, z1 - z0);

      const deckUnder = new THREE.Mesh(sBox(b.width + 0.8, 0.36, segLen), darkStoneMat);
      deckUnder.position.set(b.x, ym - 0.16, (z0 + z1) * 0.5);
      deckUnder.rotation.x = -slope;
      bg.add(deckUnder);

      for (const sx of [-halfW - 0.28, halfW + 0.28]) {
        const rail = new THREE.Mesh(sBox(0.45, 0.92, segLen), stoneMat);
        rail.position.set(b.x + sx, ym + 0.44, (z0 + z1) * 0.5);
        rail.rotation.x = -slope;
        rail.castShadow = true;
        bg.add(rail);
      }

      if (i % 3 === 0) {
        const ymArch = CITY_ELEV + Math.max(0, Math.cos(tm * Math.PI * 0.5)) * b.archHeight;
        for (const sx of [-halfW - 0.3, halfW + 0.3]) {
          const post = new THREE.Mesh(sBox(0.58, 1.18, 0.58), darkStoneMat);
          post.position.set(b.x + sx, ymArch + 0.55, b.z + tm * halfL);
          bg.add(post);
        }
      }
    }

    // 4 Corner Bridge Bollard Globes
    for (const sx of [-halfW - 0.3, halfW + 0.3]) {
      for (const sz of [-halfL + 0.6, halfL - 0.6]) {
        const post = new THREE.Mesh(sCyl(0.2, 0.25, 1.35, 8), darkStoneMat);
        post.position.set(b.x + sx, CITY_ELEV + 0.68, b.z + sz);
        const globe = new THREE.Mesh(sSphere(0.24, 8, 6), lampGlowMat);
        globe.position.set(b.x + sx, CITY_ELEV + 1.48, b.z + sz);
        bg.add(post, globe);
      }
    }

    group.add(bg);
  }

  return group;
}

export function buildTownCanalGroup(canal: CanalSpec, textures: WorldTexturePack): THREE.Group {
  const group = new THREE.Group();
  const isX = canal.axis === 'x';
  const len = isX ? Math.abs(canal.x1 - canal.x0) : Math.abs(canal.z1 - canal.z0);
  const midX = (canal.x0 + canal.x1) * 0.5;
  const midZ = (canal.z0 + canal.z1) * 0.5;
  const halfW = canal.width * 0.5;

  const quayMat = sharedMat('canal:quayMat', () =>
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      map: textures.sidewalkMap,
      roughness: 0.78,
    }),
  );
  const wallMat = sStdMat('#94a3b8', 0.85, 0.05);
  const bridgeStoneMat = sStdMat('#e2e8f0', 0.65, 0.06);
  const waterMat = sharedMat('canal:waterMat', () =>
    new THREE.MeshStandardMaterial({
      color: '#0d9488',
      emissive: '#0f766e',
      emissiveIntensity: 0.14,
      roughness: 0.1,
      metalness: 0.25,
      transparent: true,
      opacity: 0.9,
    }),
  );

  // Calm Turquoise Venetian Canal Water Surface
  const waterPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(isX ? len : canal.width + 1.4, isX ? canal.width + 1.4 : len),
    waterMat,
  );
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.set(midX, SEA_LEVEL + 0.04, midZ);
  group.add(waterPlane);

  // Masonry Stone Canal Walls + Paved Promenades on Both Banks + End Bulkheads
  const quayHeight = CITY_ELEV + 2.3;
  for (const side of [-1, 1]) {
    const off = side * (halfW + 1.8);
    const quay = new THREE.Mesh(
      isX ? new THREE.BoxGeometry(len, quayHeight, 3.6) : new THREE.BoxGeometry(3.6, quayHeight, len),
      quayMat,
    );
    quay.position.set(isX ? midX : midX + off, CITY_ELEV - quayHeight * 0.5 + 0.05, isX ? midZ + off : midZ);
    quay.receiveShadow = true;
    group.add(quay);

    const coping = new THREE.Mesh(
      isX ? new THREE.BoxGeometry(len, 0.22, 0.6) : new THREE.BoxGeometry(0.6, 0.22, len),
      wallMat,
    );
    coping.position.set(
      isX ? midX : midX + side * (halfW + 0.28),
      CITY_ELEV + 0.09,
      isX ? midZ + side * (halfW + 0.28) : midZ,
    );
    group.add(coping);
  }
  for (const end of [-1, 1]) {
    const cap = new THREE.Mesh(
      isX ? new THREE.BoxGeometry(2.6, quayHeight, canal.width + 1.8) : new THREE.BoxGeometry(canal.width + 1.8, quayHeight, 2.6),
      wallMat,
    );
    cap.position.set(
      isX ? midX + end * (len * 0.5 + 0.8) : midX,
      CITY_ELEV - quayHeight * 0.5 + 0.05,
      isX ? midZ : midZ + end * (len * 0.5 + 0.8),
    );
    group.add(cap);
  }

  // Iconic Striped Venetian Mooring Poles (Paline) with Brass Ball Finials
  const redStripeMat = sStdMat('#be123c', 0.45);
  const blueStripeMat = sStdMat('#0284c7', 0.45);
  const whiteMat = sStdMat('#f8fafc', 0.4);
  const goldMat = sStdMat('#eab308', 0.25, 0.85);
  for (let along = -len * 0.42; along <= len * 0.42; along += 26) {
    for (const side of [-1, 1]) {
      const px = isX ? midX + along : midX + side * (halfW - 0.8);
      const pz = isX ? midZ + side * (halfW - 0.8) : midZ + along;
      const pole = new THREE.Mesh(sCyl(0.14, 0.16, 3.2, 8), (Math.round(along) & 1) === 0 ? redStripeMat : blueStripeMat);
      pole.position.set(px, 0.9, pz);
      const band = new THREE.Mesh(sCyl(0.15, 0.15, 0.65, 8), whiteMat);
      band.position.set(px, 1.6, pz);
      const ball = new THREE.Mesh(sSphere(0.18, 8, 6), goldMat);
      ball.position.set(px, 2.58, pz);
      group.add(pole, band, ball);
    }
  }

  // 3 Arched Venetian Stone Bridges Spanning the Canal
  for (const b of canal.bridges) {
    const bg = new THREE.Group();
    const halfBridgeL = b.length * 0.5;
    const halfBridgeW = b.width * 0.5;
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const t0 = -1 + (2 * i) / segs;
      const t1 = -1 + (2 * (i + 1)) / segs;
      const a0 = CITY_ELEV + Math.max(0, Math.cos(t0 * Math.PI * 0.5)) * b.archHeight;
      const a1 = CITY_ELEV + Math.max(0, Math.cos(t1 * Math.PI * 0.5)) * b.archHeight;
      const ym = (a0 + a1) * 0.5;
      const p0 = t0 * halfBridgeL;
      const p1 = t1 * halfBridgeL;
      const pm = (p0 + p1) * 0.5;
      const segLen = Math.hypot(p1 - p0, a1 - a0) + 0.16;
      const slope = Math.atan2(a1 - a0, p1 - p0);

      const slab = new THREE.Mesh(
        b.axis === 'z' ? sBox(b.width + 0.6, 0.34, segLen) : sBox(segLen, 0.34, b.width + 0.6),
        wallMat,
      );
      slab.position.set(b.axis === 'z' ? b.x : b.x + pm, ym - 0.15, b.axis === 'z' ? b.z + pm : b.z);
      if (b.axis === 'z') slab.rotation.x = -slope;
      else slab.rotation.z = slope;
      bg.add(slab);

      for (const side of [-halfBridgeW - 0.25, halfBridgeW + 0.25]) {
        const rail = new THREE.Mesh(
          b.axis === 'z' ? sBox(0.42, 0.88, segLen) : sBox(segLen, 0.88, 0.42),
          bridgeStoneMat,
        );
        rail.position.set(
          b.axis === 'z' ? b.x + side : b.x + pm,
          ym + 0.42,
          b.axis === 'z' ? b.z + pm : b.z + side,
        );
        if (b.axis === 'z') rail.rotation.x = -slope;
        else rail.rotation.z = slope;
        bg.add(rail);
      }
    }
    group.add(bg);
  }

  return group;
}



