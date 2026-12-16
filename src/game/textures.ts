import * as THREE from 'three';
import { FaceStyle, FacialHairStyle, ShirtPattern } from './types';

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createRoadSignTexture(opts: {
  title: string;
  subtitle: string;
  bgHex: string;
  borderHex: string;
  accentHex: string;
}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = opts.bgHex;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = opts.borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = opts.accentHex;
  ctx.fillRect(22, 22, 468, 10);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(opts.title, 256, 86, 456);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(opts.subtitle, 256, 140, 456);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface WorldTexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  stuccoBump: THREE.CanvasTexture;
  towerGlassMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createWorldTextures(anisotropy: number): WorldTexturePack {
  // 1. Matte Asphalt Road Texture (never glares white in sunlight)
  const [roadC, roadCtx] = makeCanvas(512);
  roadCtx.fillStyle = '#1d2027';
  roadCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 24 + Math.floor(Math.random() * 20);
    roadCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    roadCtx.fillRect(x, y, 2, 2);
  }
  roadCtx.fillStyle = 'rgba(203, 213, 225, 0.72)';
  roadCtx.fillRect(18, 0, 10, 512);
  roadCtx.fillRect(484, 0, 10, 512);
  roadCtx.fillStyle = '#eab308';
  for (let y = 0; y < 512; y += 64) {
    roadCtx.fillRect(247, y + 6, 7, 36);
    roadCtx.fillRect(258, y + 6, 7, 36);
  }
  const asphaltMap = finalizeTex(roadC, anisotropy, 1, 1, true);

  // High-roughness matte asphalt roughness map
  const [roadRC, roadRCtx] = makeCanvas(256);
  roadRCtx.fillStyle = '#dadada';
  roadRCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const v = 195 + Math.floor(Math.random() * 48);
    roadRCtx.fillStyle = `rgb(${v},${v},${v})`;
    roadRCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const asphaltRoughness = finalizeTex(roadRC, anisotropy, 2, 2, false);

  // 2. Sidewalk Concrete Pavers (natural matte warm stone, never flashbang white)
  const [walkC, walkCtx] = makeCanvas(512);
  walkCtx.fillStyle = '#9c968b';
  walkCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const v = 138 + Math.floor(Math.random() * 24);
    walkCtx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
    walkCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  walkCtx.strokeStyle = 'rgba(64, 60, 52, 0.42)';
  walkCtx.lineWidth = 3;
  for (let g = 0; g <= 512; g += 64) {
    walkCtx.beginPath();
    walkCtx.moveTo(g, 0);
    walkCtx.lineTo(g, 512);
    walkCtx.stroke();
    walkCtx.beginPath();
    walkCtx.moveTo(0, g);
    walkCtx.lineTo(512, g);
    walkCtx.stroke();
  }
  const sidewalkMap = finalizeTex(walkC, anisotropy, 2, 2, true);

  // 3. Pier Timber Planks
  const [woodC, woodCtx] = makeCanvas(512);
  woodCtx.fillStyle = '#7c5838';
  woodCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    const shade = 104 + Math.floor(Math.random() * 28);
    woodCtx.fillStyle = `rgb(${shade},${Math.floor(shade * 0.72)},${Math.floor(shade * 0.49)})`;
    woodCtx.fillRect(0, y + 2, 512, 28);
    woodCtx.fillStyle = '#3d2817';
    woodCtx.fillRect(0, y, 512, 2);
  }
  const woodMap = finalizeTex(woodC, anisotropy, 2, 6, true);

  // 4. Stucco Bump Map
  const [stuccoC, stuccoCtx] = makeCanvas(256);
  stuccoCtx.fillStyle = '#808080';
  stuccoCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = 96 + Math.floor(Math.random() * 64);
    stuccoCtx.fillStyle = `rgb(${v},${v},${v})`;
    stuccoCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const stuccoBump = finalizeTex(stuccoC, anisotropy, 3, 3, false);

  // 5. Downtown Tower Curtain-Wall Window Texture
  const [towerC, towerCtx] = makeCanvas(512);
  towerCtx.fillStyle = '#1e293b';
  towerCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 8; col++) {
      const lit = (row * 7 + col * 13) % 5 !== 0;
      towerCtx.fillStyle = lit ? '#7dd3fc' : '#0f172a';
      towerCtx.fillRect(col * 64 + 8, row * 32 + 6, 48, 20);
    }
  }
  const towerGlassMap = finalizeTex(towerC, anisotropy, 2, 3, true);

  return {
    asphaltMap,
    asphaltRoughness,
    sidewalkMap,
    woodMap,
    stuccoBump,
    towerGlassMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltRoughness.dispose();
      sidewalkMap.dispose();
      woodMap.dispose();
      stuccoBump.dispose();
      towerGlassMap.dispose();
    },
  };
}

export function createOceanMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.6, 0.35, -0.4).normalize() },
      uSunColor: { value: new THREE.Color('#f5b873') },
      uSkyTop: { value: new THREE.Color('#1e40af') },
      uSkyHorizon: { value: new THREE.Color('#7dd3fc') },
      uFogColor: { value: new THREE.Color('#7fb4d9') },
      uFogDensity: { value: 0.0014 },
      uNightFactor: { value: 0.0 },
      uLightning: { value: 0.0 },
      uRainIntensity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      float waveWeight(vec2 p) {
        float rZ = 106.0 + sin(p.x * 0.025) * 5.2;
        float inRiver = (1.0 - smoothstep(13.0, 22.0, abs(p.y - rZ)))
                      * (1.0 - smoothstep(134.0, 154.0, p.x))
                      * smoothstep(-368.0, -352.0, p.x);
        return 1.0 - inRiver;
      }

      float waveZ(vec2 p, float t) {
        float swell = sin(p.x * 0.055 + p.y * 0.02 + t * 1.35) * 0.44
                    + cos(p.y * 0.075 - p.x * 0.025 - t * 1.1) * 0.32
                    + sin((p.x + p.y) * 0.14 + t * 2.05) * 0.18
                    + cos((p.x * 0.24 - p.y * 0.19) + t * 2.75) * 0.09
                    + sin(p.x * 0.42 + p.y * 0.38 - t * 3.4) * 0.04;
        float calm = sin(p.x * 0.25 + p.y * 0.2 + t * 2.1) * 0.04;
        return mix(calm, swell, waveWeight(p));
      }

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float h = waveZ(wp.xz, uTime);
        float eps = 0.55;
        float hx = waveZ(wp.xz + vec2(eps, 0.0), uTime);
        float hz = waveZ(wp.xz + vec2(0.0, eps), uTime);
        wp.y += h;

        vec3 tangentX = normalize(vec3(eps, hx - h, 0.0));
        vec3 tangentZ = normalize(vec3(0.0, hz - h, eps));
        vNormal = normalize(cross(tangentZ, tangentX));
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uNightFactor;
      uniform float uLightning;
      uniform float uRainIntensity;

      varying vec3 vWorldPos;
      varying vec3 vNormal;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float rainRingPattern(vec2 p, float t) {
        vec2 cell = floor(p * 0.85);
        vec2 uv = fract(p * 0.85) - 0.5;
        float h = hash21(cell);
        float phase = fract(t * 1.25 + h);
        vec2 center = (vec2(hash21(cell + 7.1), hash21(cell + 19.3)) - 0.5) * 0.45;
        float d = length(uv - center);
        float ring = sin((d - phase * 0.46) * 48.0) * exp(-abs(d - phase * 0.46) * 26.0);
        return ring * (1.0 - phase) * smoothstep(0.48, 0.05, d);
      }

      void main() {
        vec3 viewVec = cameraPosition - vWorldPos;
        float dist = length(viewVec);
        vec3 V = viewVec / max(dist, 0.001);

        // Multi-scale capillary ripples + concentric raindrop impact wave rings during rain/storm
        float ripX = sin(vWorldPos.x * 1.65 + uTime * 2.8) * 0.055 + cos(vWorldPos.z * 2.4 - uTime * 2.1) * 0.035;
        float ripZ = cos(vWorldPos.z * 1.75 - uTime * 2.6) * 0.055 + sin(vWorldPos.x * 2.6 + uTime * 2.2) * 0.035;

        if (uRainIntensity > 0.01 && dist < 170.0) {
          float rainAmp = uRainIntensity * (1.0 - smoothstep(60.0, 170.0, dist)) * 0.22;
          float r1 = rainRingPattern(vWorldPos.xz, uTime);
          float r2 = rainRingPattern(vWorldPos.xz + vec2(3.7, 8.2), uTime + 0.43);
          ripX += (r1 - r2) * rainAmp;
          ripZ += (r1 + r2) * rainAmp;
        }

        vec3 N = normalize(vNormal + vec3(ripX, 0.0, ripZ));

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        fresnel = clamp(fresnel * 0.78 + 0.1, 0.0, 1.0);

        float shoreBlendX = smoothstep(132.0, 178.0, vWorldPos.x);
        float shoreBlendZ = smoothstep(285.0, 345.0, vWorldPos.z);
        float deepMix = clamp(max(shoreBlendX, shoreBlendZ), 0.0, 1.0);

        vec3 shallowColor = mix(vec3(0.06, 0.56, 0.62), vec3(0.02, 0.14, 0.22), uNightFactor);
        vec3 deepColor = mix(vec3(0.015, 0.16, 0.36), vec3(0.01, 0.04, 0.11), uNightFactor);
        vec3 waterBase = mix(shallowColor, deepColor, deepMix);

        // Subsurface turquoise crest scatter
        float crestScatter = smoothstep(0.15, 0.85, vWorldPos.y) * (1.0 - uNightFactor * 0.7);
        waterBase += vec3(0.02, 0.24, 0.26) * crestScatter;

        vec3 R = reflect(-V, N);
        float reflElev = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 skyRefl = mix(uSkyHorizon, uSkyTop, pow(reflElev, 0.85)) * 0.78;

        // Controlled sun/moon glint (never overexposes!)
        vec3 H = normalize(uSunDir + V);
        float specPow = mix(140.0, 72.0, uNightFactor);
        float spec = pow(max(dot(N, H), 0.0), specPow) * mix(0.42, 0.26, uNightFactor);
        vec3 specCol = uSunColor * spec;

        // Whitecaps & shoreline surf foam (skip breaker foam inside the inland river)
        float oceanCoastMask = max(smoothstep(132.0, 152.0, vWorldPos.x), smoothstep(280.0, 305.0, vWorldPos.z));
        float crestFoam = smoothstep(0.55, 0.92, vWorldPos.y) * (1.0 - uNightFactor * 0.65);
        float surfBand = oceanCoastMask * (1.0 - deepMix) * smoothstep(0.15, 0.55, sin(vWorldPos.x * 0.38 - uTime * 2.1) * 0.5 + 0.5) * 0.34;
        vec3 foam = vec3(0.86, 0.92, 0.96) * clamp(crestFoam * 0.52 + surfBand, 0.0, 0.68);

        vec3 col = mix(waterBase, skyRefl, fresnel) + specCol + foam;
        col += vec3(0.35, 0.45, 0.7) * uLightning * 0.35;

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor + vec3(0.25, 0.32, 0.48) * uLightning * 0.35, clamp(fogFactor, 0.0, 1.0));

        float alpha = mix(0.86, 0.98, deepMix);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.6, 0.35, -0.4).normalize() },
      uSunColor: { value: new THREE.Color('#f5b873') },
      uSkyTop: { value: new THREE.Color('#1e40af') },
      uSkyHorizon: { value: new THREE.Color('#7dd3fc') },
      uNightFactor: { value: 0.0 },
      uLightning: { value: 0.0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform float uNightFactor;
      uniform float uLightning;
      uniform float uTime;

      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(elev, 0.58));

        // Soft non-blinding sun / moon disc & subtle halo
        float sunAlign = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunAlign, 16.0) * 0.18;
        float disc = smoothstep(0.997, 0.999, sunAlign);
        sky += uSunColor * (halo + disc * 0.72);

        if (uNightFactor > 0.15 && dir.y > 0.06) {
          vec3 grid = floor(dir * 260.0);
          float h = hash31(grid);
          if (h > 0.9955) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + h * 120.0);
            sky += vec3(0.85, 0.92, 1.0) * uNightFactor * twinkle * smoothstep(0.06, 0.35, dir.y);
          }
        }

        sky += vec3(0.45, 0.55, 0.78) * uLightning * 0.45;
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

const FACE_TEX_CACHE = new Map<string, THREE.CanvasTexture>();
const SHIRT_TEX_CACHE = new Map<string, THREE.CanvasTexture>();
const LIVERY_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

export function getCachedFaceTexture(opts: {
  skinTone: string;
  faceStyle: FaceStyle;
  facialHair: FacialHairStyle;
  eyeColor: string;
  hairColor: string;
}): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${opts.skinTone}|${opts.faceStyle}|${opts.facialHair}|${opts.eyeColor}|${opts.hairColor}`;
  const cached = FACE_TEX_CACHE.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(128);
  ctx.fillStyle = opts.skinTone;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle neck/jaw warmth & rosy cheeks
  ctx.fillStyle = 'rgba(225, 110, 95, 0.18)';
  ctx.beginPath();
  ctx.arc(51, 69, 4.2, 0, Math.PI * 2);
  ctx.arc(77, 69, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = opts.hairColor;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  const browTilt = opts.faceStyle === 'serious' ? 2 : opts.faceStyle === 'smirk' ? -1 : 0;
  ctx.beginPath();
  ctx.moveTo(52, 55 - browTilt);
  ctx.lineTo(60, 54 + browTilt * 0.6);
  ctx.moveTo(68, 54 + browTilt * 0.6);
  ctx.lineTo(76, 55 - browTilt);
  ctx.stroke();

  // Eyes (sclera + colored iris + pupil + highlight)
  for (const ex of [56.5, 71.5]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, 61.5, 3.3, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = opts.eyeColor;
    ctx.beginPath();
    ctx.arc(ex, 61.8, 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex, 61.8, 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ex + 0.6, 60.2, 1.0, 1.0);
  }

  // Optional sunglasses or glasses
  if (opts.faceStyle === 'shades') {
    const grad = ctx.createLinearGradient(51, 57, 77, 66);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#0284c7');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.4;
    ctx.fillRect(51.5, 57.5, 10.5, 7.2);
    ctx.strokeRect(51.5, 57.5, 10.5, 7.2);
    ctx.fillRect(66.0, 57.5, 10.5, 7.2);
    ctx.strokeRect(66.0, 57.5, 10.5, 7.2);
    ctx.fillRect(62, 59.5, 4, 1.8);
    // Glint stripe on shades
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(53, 58.5, 4, 1.4);
    ctx.fillRect(67.5, 58.5, 4, 1.4);
  } else if (opts.faceStyle === 'glasses') {
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(51.8, 57.5, 9.6, 7.6);
    ctx.strokeRect(66.6, 57.5, 9.6, 7.6);
    ctx.beginPath();
    ctx.moveTo(61.4, 60.5);
    ctx.lineTo(66.6, 60.5);
    ctx.stroke();
  }

  // Nose shadow
  ctx.fillStyle = 'rgba(85, 42, 22, 0.28)';
  ctx.beginPath();
  ctx.arc(64, 68, 1.6, 0, Math.PI);
  ctx.fill();

  // Facial hair
  if (opts.facialHair === 'stubble') {
    ctx.fillStyle = 'rgba(30, 24, 20, 0.25)';
    for (let sx = 54; sx <= 74; sx += 2.6) {
      for (let sy = 73; sy <= 83; sy += 2.6) {
        if ((sx + sy) % 2 < 1.3) ctx.fillRect(sx, sy, 1.1, 1.1);
      }
    }
  } else if (opts.facialHair === 'mustache') {
    ctx.fillStyle = opts.hairColor;
    ctx.beginPath();
    ctx.ellipse(61.5, 71.5, 3.6, 1.6, -0.15, 0, Math.PI * 2);
    ctx.ellipse(66.5, 71.5, 3.6, 1.6, 0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (opts.facialHair === 'goatee') {
    ctx.fillStyle = opts.hairColor;
    ctx.beginPath();
    ctx.ellipse(64, 79.5, 4.5, 4.0, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth / Expression
  ctx.strokeStyle = '#5c2822';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  if (opts.faceStyle === 'smile' || opts.faceStyle === 'cheerful' || opts.faceStyle === 'shades') {
    ctx.arc(64, 72.2, 4.6, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    if (opts.faceStyle === 'cheerful') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(60.5, 73.5, 7, 2.2);
    }
  } else if (opts.faceStyle === 'smirk') {
    ctx.moveTo(60, 74.8);
    ctx.quadraticCurveTo(65, 75.5, 69, 72.6);
    ctx.stroke();
  } else if (opts.faceStyle === 'serious') {
    ctx.moveTo(59.5, 74.5);
    ctx.lineTo(68.5, 74.5);
    ctx.stroke();
  } else {
    ctx.arc(64, 73, 3.8, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  FACE_TEX_CACHE.set(key, tex);
  return tex;
}

export function getCachedShirtTexture(shirtColor: string, pattern: ShirtPattern): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${shirtColor}|${pattern}`;
  const cached = SHIRT_TEX_CACHE.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(128);
  ctx.fillStyle = shirtColor;
  ctx.fillRect(0, 0, 128, 128);

  if (pattern === 'stripes') {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillRect(0, 44, 128, 12);
    ctx.fillRect(0, 68, 128, 8);
    ctx.fillStyle = 'rgba(15,23,42,0.45)';
    ctx.fillRect(0, 58, 128, 6);
  } else if (pattern === 'hawaiian') {
    const spots = [
      [22, 26],
      [64, 34],
      [104, 24],
      [38, 74],
      [88, 70],
      [20, 108],
      [72, 106],
      [112, 102],
    ];
    for (const [fx, fy] of spots) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(fx, fy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(fx, fy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(fx - 12, fy + 4, 10, 4);
    }
  } else if (pattern === 'hoodie') {
    // Center zip + pocket + drawstrings
    ctx.fillStyle = 'rgba(15,23,42,0.48)';
    ctx.fillRect(62, 14, 4, 114);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(54, 12, 3, 24);
    ctx.fillRect(71, 12, 3, 24);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(32, 78, 64, 34);
  } else if (pattern === 'jacket') {
    // Open jacket lapels over clean white tee
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(46, 0, 36, 128);
    ctx.fillStyle = 'rgba(15,23,42,0.5)';
    ctx.fillRect(36, 0, 10, 128);
    ctx.fillRect(82, 0, 10, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(14, 72, 18, 16);
    ctx.fillRect(96, 72, 18, 16);
  } else if (pattern === 'jersey') {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(0, 106, 128, 10);
    ctx.fillRect(0, 12, 128, 6);
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('26', 64, 62);
  } else {
    // Subtle collar + seam shading
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(46, 0, 36, 12);
    ctx.fillRect(0, 118, 128, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  SHIRT_TEX_CACHE.set(key, tex);
  return tex;
}

export function getCachedRaceLiveryTexture(
  bodyColor: string,
  stripeColor: string,
  carNumber: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${bodyColor}|${stripeColor}|${carNumber}`;
  const cached = LIVERY_TEX_CACHE.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(256);
  ctx.fillStyle = bodyColor;
  ctx.fillRect(0, 0, 256, 256);

  // Twin motorsport center stripes
  ctx.fillStyle = stripeColor;
  ctx.fillRect(102, 0, 20, 256);
  ctx.fillRect(134, 0, 20, 256);

  // Side accent pinstripes
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(94, 0, 4, 256);
  ctx.fillRect(158, 0, 4, 256);

  // White racing roundel & number
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(carNumber, 128, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  LIVERY_TEX_CACHE.set(key, tex);
  return tex;
}
