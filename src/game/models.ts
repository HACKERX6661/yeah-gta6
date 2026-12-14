import * as THREE from 'three';
import {
  CrosswalkSpec,
  EnterableBuildingSpec,
  GondolaSpec,
  HouseLotSpec,
  NpcRole,
  PhysicsPropSpec,
  RoadSegment,
  StreetLampSpec,
  TrafficSignalSpec,
  TreeSpec,
  VehicleKind,
  WeaponId,
  WelcomeSignSpec,
} from './types';
import { createRoadSignTexture, WorldTexturePack } from './textures';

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
  const gunMetal = new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.78, roughness: 0.25 });
  const gripMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.8 });

  if (weapon === 'knife') {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.06, 0.34),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 }),
    );
    blade.position.set(0, 0, 0.2);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.14), gripMat);
    handle.position.set(0, 0, 0.02);
    g.add(blade, handle);
  } else if (weapon === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.28), gunMetal);
    slide.position.set(0, 0, 0.14);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.08), gripMat);
    grip.position.set(0, -0.08, 0.04);
    grip.rotation.x = 0.22;
    g.add(slide, grip);
  } else if (weapon === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.42), gunMetal);
    body.position.set(0, 0, 0.18);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.06), gunMetal);
    mag.position.set(0, -0.14, 0.2);
    g.add(body, mag);
  } else if (weapon === 'shotgun') {
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.72), gunMetal);
    barrel.position.set(0, 0, 0.3);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.24), gripMat);
    pump.position.set(0, -0.02, 0.34);
    g.add(barrel, pump);
  } else if (weapon === 'rpg') {
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 1.15, 10),
      new THREE.MeshStandardMaterial({ color: '#3f6212', roughness: 0.65, metalness: 0.25 }),
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.06, 0.24);
    const warhead = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.55 }),
    );
    warhead.rotation.x = Math.PI / 2;
    warhead.position.set(0, 0.06, 0.9);
    g.add(tube, warhead);
  } else {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.78), gunMetal);
    receiver.position.set(0, 0, 0.34);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.08), gunMetal);
    mag.position.set(0, -0.14, 0.3);
    mag.rotation.x = -0.18;
    const scope = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.18), gunMetal);
    scope.position.set(0, 0.09, 0.26);
    g.add(receiver, mag, scope);
  }
  return g;
}

export function buildHumanGroup(opts: {
  role?: NpcRole;
  gangCrew?: 'vipers' | 'kings';
  shirtColor: string;
  pantsColor: string;
  skinTone: string;
  hairColor: string;
  hasHat: boolean;
}): HumanRig {
  const role = opts.role ?? 'civilian';
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.92;
  group.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinTone, roughness: 0.65 });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: role === 'swat' ? '#111827' : role === 'police' ? '#1e3a8a' : opts.shirtColor,
    roughness: 0.72,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: role === 'swat' ? '#0f172a' : opts.pantsColor,
    roughness: 0.8,
  });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: opts.hairColor, roughness: 0.75 });

  // Offset all limbs relative to bodyPivot (at hip/waist height 0.92m)
  const yOff = -0.92;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.24), shirtMat);
  torso.position.y = 1.15 + yOff;
  torso.castShadow = true;
  bodyPivot.add(torso);

  if (role === 'worker') {
    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(0.49, 0.44, 0.27),
      new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#ea580c', emissiveIntensity: 0.18, roughness: 0.55 }),
    );
    vest.position.y = 1.17 + yOff;
    bodyPivot.add(vest);
  } else if (role === 'swat') {
    const armor = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.46, 0.29),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.25 }),
    );
    armor.position.y = 1.18 + yOff;
    bodyPivot.add(armor);
  } else if (role === 'gang') {
    const bandanaCol = opts.gangCrew === 'vipers' ? '#c026d3' : '#facc15';
    const chain = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.02, 6, 12),
      new THREE.MeshStandardMaterial({ color: bandanaCol, metalness: 0.65, roughness: 0.25 }),
    );
    chain.rotation.x = Math.PI * 0.42;
    chain.position.set(0, 1.38 + yOff, 0.08);
    bodyPivot.add(chain);
  }

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.22), pantsMat);
  pelvis.position.y = 0.84 + yOff;
  bodyPivot.add(pelvis);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 8), skinMat);
  neck.position.y = 1.46 + yOff;
  bodyPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), skinMat);
  head.position.y = 1.62 + yOff;
  head.castShadow = true;
  bodyPivot.add(head);

  if (role === 'worker') {
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 });
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.162, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), helmetMat);
    helmet.position.y = 1.64 + yOff;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.025, 12), helmetMat);
    brim.position.y = 1.64 + yOff;
    bodyPivot.add(helmet, brim);
  } else if (role === 'swat') {
    const tacHelmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45 }),
    );
    tacHelmet.position.y = 1.64 + yOff;
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.08, 0.08),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.5 }),
    );
    visor.position.set(0, 1.63 + yOff, 0.13);
    bodyPivot.add(tacHelmet, visor);
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.152, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hair.position.y = 1.63 + yOff;
    bodyPivot.add(hair);

    if (role === 'gang') {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.156, 0.156, 0.07, 12),
        new THREE.MeshStandardMaterial({ color: opts.gangCrew === 'vipers' ? '#a855f7' : '#eab308', roughness: 0.6 }),
      );
      band.position.y = 1.66 + yOff;
      bodyPivot.add(band);
    } else if (opts.hasHat || role === 'police') {
      const capMat = new THREE.MeshStandardMaterial({ color: role === 'police' ? '#1e3a8a' : opts.shirtColor, roughness: 0.6 });
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.16), capMat);
      brim.position.set(0, 1.69 + yOff, 0.12);
      bodyPivot.add(brim);
    }
  }

  const makeArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.3, 1.38 + yOff, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.24, 0.13), shirtMat);
    sleeve.position.y = -0.11;
    pivot.add(sleeve);
    const forearm = new THREE.Mesh(
      new THREE.BoxGeometry(0.105, 0.32, 0.105),
      role === 'swat' ? pantsMat : skinMat,
    );
    forearm.position.y = -0.37;
    forearm.castShadow = true;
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

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.12, 0.8 + yOff, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.17), pantsMat);
    leg.position.y = -0.34;
    leg.castShadow = true;
    pivot.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.26), shoeMat);
    shoe.position.set(0, -0.74, 0.04);
    shoe.castShadow = true;
    pivot.add(shoe);
    const skiMat = new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.35, metalness: 0.25 });
    const skiTipMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
    const ski = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 1.72), skiMat);
    ski.position.set(0, -0.81, 0.14);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.22), skiTipMat);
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
  const poleMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.3 });
  const makePole = (arm: THREE.Group) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.012, 1.15, 6), poleMat);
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

  if (kind === 'boat') {
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.35, -3.1);
    hullShape.lineTo(1.35, -3.1);
    hullShape.lineTo(1.48, 0.8);
    hullShape.lineTo(0, 3.6);
    hullShape.lineTo(-1.48, 0.8);
    hullShape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.82,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.14,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);

    const hullMat = new THREE.MeshPhysicalMaterial({
      color: bodyColor,
      metalness: 0.28,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.42;
    hull.castShadow = true;
    chassisPivot.add(hull);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.12, 4.1),
      new THREE.MeshStandardMaterial({ color: '#92623a', roughness: 0.68 }),
    );
    deck.position.set(0, 0.56, -0.35);
    chassisPivot.add(deck);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#0f172a',
      metalness: 0.2,
      roughness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.84,
    });
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.12), glassMat);
    windshield.position.set(0, 0.92, 0.95);
    windshield.rotation.x = -0.45;
    chassisPivot.add(windshield);

    const consoleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.58, 0.75),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 }),
    );
    consoleMesh.position.set(0, 0.84, 0.35);
    chassisPivot.add(consoleMesh);

    const motorMat = new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.6, roughness: 0.35 });
    for (const mx of [-0.52, 0.52]) {
      const motor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.78, 0.46), motorMat);
      motor.position.set(mx, 0.55, -3.28);
      chassisPivot.add(motor);
    }

    return { group, chassisPivot, wheels, headlightMat, taillightMat, lightbarMat: null };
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
    const wing = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.95, 0.06, 0.34), trimMat);
    wing.position.set(0, chassisBaseY + chassisH + 0.22, -bodyL * 0.46);
    chassisPivot.add(wing);
    for (const sx of [-0.55, 0.55]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.14), trimMat);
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
    color: spec.kind === 'bank' ? '#f1f5f9' : spec.kind === 'market' ? '#fefce8' : '#3f3f46',
    roughness: spec.kind === 'bank' ? 0.25 : 0.65,
    metalness: spec.kind === 'bank' ? 0.15 : 0.05,
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.45, d + 0.6), floorMat);
  floor.position.y = -0.15;
  floor.receiveShadow = true;
  group.add(floor);

  // Roof slab
  const roofMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.45, d + 0.8), roofMat);
  roof.position.y = h;
  roof.castShadow = true;
  group.add(roof);

  // Build exact perimeter walls matching wallColliders so doorway is cleanly open!
  const wallMat = new THREE.MeshStandardMaterial({
    color: spec.wallColor,
    bumpMap: textures.stuccoBump,
    bumpScale: 0.03,
    roughness: 0.68,
  });
  for (const wc of spec.wallColliders) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(wc.width, h, wc.depth), wallMat);
    wall.position.set(wc.x - spec.x, h * 0.5, wc.z - spec.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }

  // Overhead doorway sign marquee + accent trim
  const signMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    emissive: spec.accentColor,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const signMesh = new THREE.Mesh(
    spec.doorFacing === 'east' ? new THREE.BoxGeometry(0.45, 0.95, 7.6) : new THREE.BoxGeometry(7.6, 0.95, 0.45),
    signMat,
  );
  if (spec.doorFacing === 'east') {
    signMesh.position.set(w * 0.5 + 0.15, h - 0.85, 0);
  } else {
    signMesh.position.set(0, h - 0.85, d * 0.5 + 0.15);
  }
  group.add(signMesh);

  // Interior warm ceiling light fixture
  const ceilBulb = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.45, 0.14, d * 0.45),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fef9c3', emissiveIntensity: 1.1 }),
  );
  ceilBulb.position.y = h - 0.28;
  group.add(ceilBulb);

  let vaultDoor: THREE.Group | undefined;

  if (spec.kind === 'gunshop') {
    // Glass display counter + mounted wall gun racks + green ammo crates
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.15, 7.2),
      new THREE.MeshStandardMaterial({ color: '#52525b', roughness: 0.4 }),
    );
    counter.position.set(-3.2, 0.58, 0);
    group.add(counter);

    const glassTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.35, 6.8),
      new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.45, clearcoat: 1.0 }),
    );
    glassTop.position.set(-3.2, 1.28, 0);
    group.add(glassTop);

    // Wall weapon rack with mounted rifles/shotguns/SMGs along West & North walls
    const rackMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.7 });
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.2, 9.6), rackMat);
    rack.position.set(-w * 0.5 + 0.85, 2.2, 0);
    group.add(rack);

    const gunIds: WeaponId[] = ['pistol', 'smg', 'shotgun', 'rifle'];
    for (let i = 0; i < 6; i++) {
      const gun = buildWeaponMesh(gunIds[i % gunIds.length]);
      gun.scale.setScalar(1.65);
      gun.rotation.y = Math.PI / 2;
      gun.position.set(-w * 0.5 + 1.15, 1.8 + (i % 2) * 1.1, -3.4 + i * 1.35);
      group.add(gun);
    }

    // Green tactical ammo crates
    const ammoMat = new THREE.MeshStandardMaterial({ color: '#3f6212', roughness: 0.78 });
    for (let a = 0; a < 3; a++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 1.3), ammoMat);
      box.position.set(2.5, 0.38, -4.6 + a * 1.6);
      group.add(box);
    }
  } else if (spec.kind === 'bank') {
    // Fluted lobby pillars + Teller Desk + ATMs + Openable Circular Vault Door + Gold Bars!
    const marbleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.32 });
    for (const [px, pz] of [
      [3.2, -4.4],
      [3.2, 4.4],
      [-1.5, -4.4],
      [-1.5, 4.4],
    ]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, h - 0.2, 12), marbleMat);
      col.position.set(px, (h - 0.2) * 0.5, pz);
      group.add(col);
    }

    // Teller counter on north side
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.15, 1.3),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4 }),
    );
    desk.position.set(-1.5, 0.58, 5.2);
    group.add(desk);

    // Build ATMs ("Automats") matching spec.stations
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

    // Back Vault Room + Openable Round Steel Vault Door + Gold Bullion Stacks!
    const vaultFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 4.6, 5.2),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.35 }),
    );
    vaultFrame.position.set(-4.6, 2.3, 0);
    group.add(vaultFrame);

    vaultDoor = new THREE.Group();
    vaultDoor.position.set(-3.95, 2.0, -1.6);
    const doorDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.65, 1.65, 0.42, 18),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.85, roughness: 0.22 }),
    );
    doorDisc.rotation.z = Math.PI / 2;
    doorDisc.position.set(0, 0, 1.6);
    const wheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.08, 8, 16),
      new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.9, roughness: 0.2 }),
    );
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0.24, 0, 1.6);
    vaultDoor.add(doorDisc, wheel);
    group.add(vaultDoor);

    // Gold bullion & green cash stacks tucked inside back vault!
    const goldMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.92, roughness: 0.18 });
    const cashMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.75 });
    for (let g = 0; g < 6; g++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.28), goldMat);
      bar.position.set(-6.8 + (g % 2) * 0.7, 0.2 + Math.floor(g / 2) * 0.3, -1.0 + (g % 3) * 0.45);
      group.add(bar);
      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.32), cashMat);
      stack.position.set(-6.8 + (g % 2) * 0.6, 0.15, 0.8 + (g % 3) * 0.45);
      group.add(stack);
    }
  } else {
    // Fresh Coast Fruit Market: Checkout counter, Beverage Cooler + SUPER DETAILED 3D FRUITS!
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.05, 5.2),
      new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.5 }),
    );
    counter.position.set(3.8, 0.52, -1.6);
    group.add(counter);

    const cooler = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 3.2, 1.0),
      new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.15, clearcoat: 1.0 }),
    );
    cooler.position.set(-1.5, 1.6, -5.6);
    group.add(cooler);

    // Wooden Produce Crates + Detailed 3D Fruits (Apples, Oranges, Bananas, Watermelons, Pineapples, Grapes!)
    const crateWood = new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.65 });
    const stemMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.9 });

    const tableCoords: Array<[number, number]> = [
      [-2.8, -1.8],
      [-2.8, 1.6],
      [0.4, -1.8],
      [0.4, 1.6],
    ];
    tableCoords.forEach(([tx, tz], tIdx) => {
      const table = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 2.2), crateWood);
      table.position.set(tx, 0.48, tz);
      group.add(table);

      if (tIdx === 0) {
        // Glossy Red Apples with stems & leaves!
        const appleMat = new THREE.MeshPhysicalMaterial({ color: '#dc2626', roughness: 0.22, clearcoat: 0.85 });
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            const ax = tx - 0.6 + r * 0.6;
            const az = tz - 0.6 + c * 0.6;
            const apple = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), appleMat);
            apple.position.set(ax, 1.14, az);
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 5), stemMat);
            stem.position.set(ax, 1.38, az);
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.08), leafMat);
            leaf.position.set(ax + 0.06, 1.38, az);
            group.add(apple, stem, leaf);
          }
        }
      } else if (tIdx === 1) {
        // Bright Oranges + Leafy Pineapples!
        const orangeMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.55 });
        const pineMat = new THREE.MeshStandardMaterial({ color: '#ca8a04', roughness: 0.82 });
        for (let i = 0; i < 6; i++) {
          const ox = tx - 0.65 + (i % 3) * 0.6;
          const oz = tz - 0.55 + Math.floor(i / 3) * 0.55;
          const org = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), orangeMat);
          org.position.set(ox, 1.12, oz);
          group.add(org);
        }
        for (const px of [tx - 0.45, tx + 0.45]) {
          const pine = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.48, 8), pineMat);
          pine.position.set(px, 1.2, tz + 0.55);
          const crown = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.36, 6), leafMat);
          crown.position.set(px, 1.56, tz + 0.55);
          group.add(pine, crown);
        }
      } else if (tIdx === 2) {
        // Curved Yellow Banana Bunches + Purple Grape Clusters!
        const bananaMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.42 });
        const grapeMat = new THREE.MeshPhysicalMaterial({ color: '#7e22ce', roughness: 0.25, clearcoat: 0.7 });
        for (let b = 0; b < 4; b++) {
          const banana = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 6, 12, Math.PI * 0.75), bananaMat);
          banana.position.set(tx - 0.5 + (b % 2) * 0.9, 1.12, tz - 0.4 + Math.floor(b / 2) * 0.7);
          banana.rotation.x = Math.PI / 2;
          group.add(banana);
        }
        for (let g = 0; g < 8; g++) {
          const gr = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), grapeMat);
          gr.position.set(tx + (g % 3) * 0.14 - 0.1, 1.08 + Math.floor(g / 4) * 0.1, tz + 0.35 + (g % 2) * 0.14);
          group.add(gr);
        }
      } else {
        // Big Glossy Green Watermelons!
        const melonMat = new THREE.MeshPhysicalMaterial({ color: '#15803d', roughness: 0.32, clearcoat: 0.65 });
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

  return { group, vaultDoor };
}

export function buildPhysicsPropGroup(spec: PhysicsPropSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);

  if (spec.kind === 'cone') {
    const orangeMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.52), orangeMat);
    base.position.y = 0.03;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 10), orangeMat);
    cone.position.y = 0.38;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.15, 10), whiteMat);
    band.position.y = 0.44;
    cone.castShadow = true;
    group.add(base, cone, band);
  } else {
    const crateMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.84 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), crateMat);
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

  const plinthMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.9, d + 1.2), plinthMat);
  plinth.position.y = -0.25;
  plinth.receiveShadow = true;
  bldgGroup.add(plinth);

  const wallMat = new THREE.MeshStandardMaterial({
    color: lot.wallColor,
    bumpMap: textures.stuccoBump,
    bumpScale: 0.04,
    roughness: 0.62,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: lot.trimColor, roughness: 0.45 });
  const roofMat = new THREE.MeshStandardMaterial({ color: lot.roofColor, roughness: 0.58 });

  if (style === 'tower') {
    const towerMat = new THREE.MeshStandardMaterial({
      color: lot.wallColor,
      map: textures.towerGlassMap,
      emissive: '#bae6fd',
      emissiveMap: textures.towerGlassMap,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.55,
    });
    const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
    main.position.y = h * 0.5 + 0.15;
    main.castShadow = true;
    bldgGroup.add(main);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 3.2, d * 0.72), trimMat);
    crown.position.y = h + 1.65;
    bldgGroup.add(crown);

    const beaconRing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.35, d * 0.76), neonAccentMat);
    beaconRing.position.y = h + 0.25;
    bldgGroup.add(beaconRing);
  } else if (style === 'artdeco') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h * 0.5 + 0.15;
    body.castShadow = true;
    bldgGroup.add(body);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 1.4, d * 0.76), trimMat);
    parapet.position.y = h + 0.85;
    bldgGroup.add(parapet);

    const neonBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.28, d + 0.35), neonAccentMat);
    neonBand.position.y = h + 0.15;
    bldgGroup.add(neonBand);

    for (let floor = 0; floor < Math.max(2, Math.floor(h / 3.4)); floor++) {
      for (const wx of [-w * 0.28, 0, w * 0.28]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.6, 0.14), nightWindowMat);
        win.position.set(wx, 2.0 + floor * 3.1, d * 0.5 + 0.05);
        bldgGroup.add(win);
      }
    }
  } else if (style === 'modern') {
    const lowerH = h * 0.48;
    const upperH = h * 0.52;
    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.85, lowerH, d * 0.85),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.7 }),
    );
    lower.position.set(-w * 0.06, lowerH * 0.5 + 0.15, 0);
    lower.castShadow = true;
    bldgGroup.add(lower);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, upperH, d * 0.96), wallMat);
    upper.position.set(w * 0.06, lowerH + upperH * 0.5 + 0.15, 0);
    upper.castShadow = true;
    bldgGroup.add(upper);

    const glassWall = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, upperH * 0.65, 0.18), nightWindowMat);
    glassWall.position.set(w * 0.06, lowerH + upperH * 0.52 + 0.15, d * 0.48 + 0.05);
    bldgGroup.add(glassWall);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, lowerH + 0.4, 8), trimMat);
    col.position.set(w * 0.48, lowerH * 0.5, d * 0.36);
    bldgGroup.add(col);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h * 0.5 + 0.15;
    body.castShadow = true;
    bldgGroup.add(body);

    const roofRadius = Math.max(w, d) * 0.78;
    const hipRoof = new THREE.Mesh(new THREE.ConeGeometry(roofRadius, 2.4, 4), roofMat);
    hipRoof.rotation.y = Math.PI / 4;
    hipRoof.position.y = h + 1.32;
    hipRoof.castShadow = true;
    bldgGroup.add(hipRoof);

    for (const px of [-w * 0.36, w * 0.36]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, h * 0.75, 0.24), trimMat);
      post.position.set(px, h * 0.38, d * 0.5 + 1.2);
      bldgGroup.add(post);
    }
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.2, 1.6), roofMat);
    porchRoof.position.set(0, h * 0.78, d * 0.5 + 0.75);
    bldgGroup.add(porchRoof);

    for (const wx of [-w * 0.26, w * 0.26]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.35, 0.14), nightWindowMat);
      win.position.set(wx, 2.1, d * 0.5 + 0.05);
      bldgGroup.add(win);
    }
    // Rooftop HVAC & architectural trims for rich street detail
    const ac = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.55, 1.2),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.4, roughness: 0.6 }),
    );
    ac.position.set(w * 0.2, h + 0.42, -d * 0.15);
    bldgGroup.add(ac);

    const balcony = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.45, 0.16, 1.3),
      trimMat,
    );
    balcony.position.set(0, h * 0.55, d * 0.5 + 0.65);
    bldgGroup.add(balcony);
  }

  if (lot.hasGarden) {
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(w + 5.6, 0.16, d + 5.6),
      new THREE.MeshStandardMaterial({ color: '#22a34a', roughness: 0.92 }),
    );
    lawn.position.y = 0.02;
    lawn.receiveShadow = true;
    bldgGroup.add(lawn);

    const hedgeMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.88 });
    const flowerColors = ['#f43f5e', '#facc15', '#ec4899', '#a855f7'];
    const hedgePositions: Array<[number, number]> = [
      [-w * 0.5 - 1.6, d * 0.5 + 1.6],
      [w * 0.5 + 1.6, d * 0.5 + 1.6],
      [-w * 0.5 - 1.6, -d * 0.5 - 1.6],
      [w * 0.5 + 1.6, -d * 0.5 - 1.6],
    ];
    hedgePositions.forEach(([hx, hz], idx) => {
      const hedge = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 1.1), hedgeMat);
      hedge.position.set(hx, 0.42, hz);
      bldgGroup.add(hedge);

      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 7, 6),
        new THREE.MeshStandardMaterial({ color: flowerColors[idx % flowerColors.length], roughness: 0.7 }),
      );
      flower.position.set(hx * 0.85, 0.36, hz);
      bldgGroup.add(flower);
    });

    // Curbside mailbox & warm garden bench
    const mailboxPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.1, 0.14),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 }),
    );
    mailboxPost.position.set(w * 0.5 + 2.1, 0.55, d * 0.5 + 2.1);
    const mailboxTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.24, 0.48),
      new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.45 }),
    );
    mailboxTop.position.set(w * 0.5 + 2.1, 1.15, d * 0.5 + 2.1);
    bldgGroup.add(mailboxPost, mailboxTop);
  }

  if (lot.hasSprinkler) {
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 0.48, 8),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.75, roughness: 0.25 }),
    );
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
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.55, 0),
      new THREE.Vector3(0.18, 2.2, 0.08),
      new THREE.Vector3(0.55, 5.2, 0.18),
      new THREE.Vector3(0.85, 7.6, 0.25),
    ]);
    const trunk = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.26, 7, false),
      new THREE.MeshStandardMaterial({ color: '#8b6a4e', roughness: 0.92 }),
    );
    trunk.castShadow = true;
    group.add(trunk);

    const frondMat = new THREE.MeshStandardMaterial({ color: spec.tintHex, roughness: 0.72, side: THREE.DoubleSide });
    const crownTop = new THREE.Vector3(0.85, 7.6, 0.25);

    const cocoMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.8 });
    for (let c = 0; c < 3; c++) {
      const coco = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), cocoMat);
      const a = (c / 3) * Math.PI * 2;
      coco.position.set(crownTop.x + Math.cos(a) * 0.28, crownTop.y - 0.18, crownTop.z + Math.sin(a) * 0.28);
      group.add(coco);
    }

    for (let f = 0; f < 7; f++) {
      const frondPivot = new THREE.Group();
      frondPivot.position.copy(crownTop);
      frondPivot.rotation.y = (f / 7) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.06, 2.9), frondMat);
      blade.position.set(0, 0.12, 1.35);
      blade.rotation.x = 0.34;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 1.4), frondMat);
      tip.position.set(0, -0.58, 3.15);
      tip.rotation.x = 0.72;
      frondPivot.add(blade, tip);
      group.add(frondPivot);
    }
  } else {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.36, 3.4, 7),
      new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.92 }),
    );
    trunk.position.y = 0.85;
    trunk.castShadow = true;
    group.add(trunk);

    const pineMat = new THREE.MeshStandardMaterial({ color: spec.tintHex, roughness: 0.84 });
    for (const [r, h, y] of [
      [2.5, 3.5, 3.2],
      [1.9, 3.1, 5.1],
      [1.25, 2.7, 6.8],
    ]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), pineMat);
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

  const poleMat = new THREE.MeshStandardMaterial({ color: '#27272a', metalness: 0.65, roughness: 0.38 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.9, 8), poleMat);
  base.position.y = 0.15;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8), poleMat);
  pole.position.y = 3.1;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.45), poleMat);
  arm.position.set(0, 6.1, -0.65);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.55), poleMat);
  head.position.set(0, 6.02, -1.25);
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.1, 0.46),
    spec.isDimStreet ? dimBulbMat : brightBulbMat,
  );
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

export interface GondolaRig {
  group: THREE.Group;
  cabinGroup: THREE.Group;
  setCabinT: (t: number) => void;
}

export function buildGondolaSystem(
  spec: GondolaSpec,
  floorAt: (x: number, z: number) => number,
): GondolaRig {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.32 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.85 });
  const snowRoofMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.75 });
  const skiRedMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.38 });

  const buildStation = (x: number, y: number, z: number, label: string, accent: string) => {
    const st = new THREE.Group();
    st.position.set(x, y, z);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 10), timberMat);
    deck.position.y = 0.2;
    deck.receiveShadow = true;
    st.add(deck);

    const hall = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.4, 7.6), timberMat);
    hall.position.y = 2.4;
    hall.castShadow = true;
    st.add(hall);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 2.8, 4), snowRoofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 5.9;
    st.add(roof);

    // Ski rack stand right beside the station!
    const rack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 0.35), skiRedMat);
    rack.position.set(5.2, 0.9, 3.2);
    st.add(rack);

    const signTex = createRoadSignTexture({
      title: label,
      subtitle: 'GONDOLA & SKIS [E] / [K]',
      bgHex: '#0f172a',
      borderHex: accent,
      accentHex: accent,
    });
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.7, 0.22),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.14 }),
    );
    banner.position.set(0, 4.2, 4.0);
    st.add(banner);
    group.add(st);
  };

  buildStation(spec.baseX, spec.baseY, spec.baseZ, 'ALPINE BASE LIFT', '#38bdf8');
  buildStation(spec.summitX, spec.summitY, spec.summitZ, 'SKI SUMMIT 2400M', '#f43f5e');

  // Support Pylons & Twin Haul Cables
  const p0 = new THREE.Vector3(spec.baseX, spec.baseY + spec.cableLiftHeight, spec.baseZ);
  const p1 = new THREE.Vector3(spec.summitX, spec.summitY + spec.cableLiftHeight, spec.summitZ);
  const cableDir = new THREE.Vector3().subVectors(p1, p0);
  const cableLen = cableDir.length();
  const cableMid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);

  for (const offsetSide of [-0.45, 0.45]) {
    const perp = new THREE.Vector3(-cableDir.z, 0, cableDir.x).normalize().multiplyScalar(offsetSide);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, cableLen, 6), steelMat);
    cable.position.copy(cableMid).add(perp);
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), cableDir.clone().normalize());
    group.add(cable);
  }

  for (const t of [0.26, 0.54, 0.78]) {
    const pt = new THREE.Vector3().lerpVectors(p0, p1, t);
    const groundY = floorAt(pt.x, pt.z);
    const towerH = Math.max(4, pt.y - groundY + 0.5);
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.65, towerH, 8), steelMat);
    pylon.position.set(pt.x, groundY + towerH * 0.5, pt.z);
    pylon.castShadow = true;
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 0.4), steelMat);
    crossBar.position.set(pt.x, pt.y, pt.z);
    group.add(pylon, crossBar);
  }

  // Animated Red & Glass Gondola Cabin
  const cabinGroup = new THREE.Group();
  const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), steelMat);
  hanger.position.y = -1.1;
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.1, 3.0), skiRedMat);
  cabBody.position.y = -3.1;
  cabBody.castShadow = true;
  const cabGlass = new THREE.Mesh(
    new THREE.BoxGeometry(2.48, 1.05, 2.4),
    new THREE.MeshStandardMaterial({ color: '#bae6fd', metalness: 0.6, roughness: 0.15, opacity: 0.85, transparent: true }),
  );
  cabGlass.position.y = -2.85;
  cabinGroup.add(hanger, cabBody, cabGlass);
  group.add(cabinGroup);

  const setCabinT = (t: number) => {
    const clamped = Math.max(0, Math.min(1, t));
    cabinGroup.position.lerpVectors(p0, p1, clamped);
    cabinGroup.rotation.y = Math.atan2(cableDir.x, cableDir.z);
  };
  setCabinT(0.12);

  return { group, cabinGroup, setCabinT };
}

