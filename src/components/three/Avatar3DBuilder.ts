import * as THREE from 'three';
import { DEFAULT_AVATAR_A } from '../../constants/coupleData';
import {
  AvatarActionStateMachine,
  createEmptyPoseSample,
  solveTwoBoneArmIK,
  type AnimDebugTelemetry,
  type AvatarMoodExpression,
  type AvatarRuntimeContext,
  type RigDimensions,
  type RigPoseSample,
} from './AvatarAnimationSystem';
import {
  solveFullLowerBodyIK,
  type LegIKDimensions,
  type SeatAnchor,
  type SeatingSolution,
} from './RoomCollisionPhysics';
import type {
  AvatarAccessoryId,
  AvatarActionType,
  AvatarConfig,
  AvatarFaceShape,
  RoomMode,
} from '../../types/couplegram';

export function normalizeAvatarConfig(
  raw?: Partial<AvatarConfig> | null,
  fallback: AvatarConfig = DEFAULT_AVATAR_A,
): AvatarConfig {
  const legacyAcc = raw?.accessory && raw.accessory !== 'none' ? [raw.accessory] : [];
  const rawAccessories = Array.isArray(raw?.accessories)
    ? raw.accessories.filter((a): a is AvatarAccessoryId => typeof a === 'string' && a !== 'none')
    : legacyAcc;

  return {
    baseModel: raw?.baseModel || fallback.baseModel || 'neutral',
    bodyType: raw?.bodyType || fallback.bodyType || 'average',
    heightScale:
      typeof raw?.heightScale === 'number'
        ? THREE.MathUtils.clamp(raw.heightScale, 0.9, 1.1)
        : fallback.heightScale || 1.0,
    faceShape: raw?.faceShape || fallback.faceShape || 'oval',
    skinTone: raw?.skinTone || fallback.skinTone || '#ecc2aa',
    eyeStyle: raw?.eyeStyle || fallback.eyeStyle || 'almond',
    eyebrowStyle: raw?.eyebrowStyle || fallback.eyebrowStyle || 'natural',
    noseStyle: raw?.noseStyle || fallback.noseStyle || 'classic',
    mouthStyle: raw?.mouthStyle || fallback.mouthStyle || 'smile',
    faceDetail: raw?.faceDetail || fallback.faceDetail || 'none',
    hairStyle: raw?.hairStyle || fallback.hairStyle || 'wavy',
    hairColor: raw?.hairColor || fallback.hairColor || '#261915',
    outfit: raw?.outfit || fallback.outfit || 'hoodie',
    outfitColor: raw?.outfitColor || fallback.outfitColor || '#1d1f28',
    bottomColor: raw?.bottomColor || fallback.bottomColor,
    accessory: raw?.accessory || rawAccessories[0] || 'none',
    accessories: Array.from(new Set(rawAccessories)),
    accessoryColor: raw?.accessoryColor || fallback.accessoryColor || '#e9c46a',
    expression: raw?.expression || fallback.expression || 'smile',
    presetName: raw?.presetName,
    customizedAt: raw?.customizedAt,
  };
}

export function getActiveAccessories(config: AvatarConfig): Set<AvatarAccessoryId> {
  const set = new Set<AvatarAccessoryId>(config.accessories || []);
  if (config.accessory && config.accessory !== 'none') {
    set.add(config.accessory);
  }
  return set;
}

/**
 * Generates smooth animated-film human complexion map with soft subsurface warmth,
 * cheek glow, nose-tip warmth, gentle orbital depth, and optional details.
 */
function createHumanSkinTexture(config: AvatarConfig): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = config.skinTone;
  ctx.fillRect(0, 0, 256, 256);

  // Soft animated-film subsurface glow across forehead/cheeks & warm jaw perimeter
  const warmGrad = ctx.createRadialGradient(128, 114, 16, 128, 128, 124);
  warmGrad.addColorStop(0, 'rgba(255, 228, 214, 0.24)');
  warmGrad.addColorStop(0.55, 'rgba(255, 210, 194, 0.06)');
  warmGrad.addColorStop(1, 'rgba(42, 18, 15, 0.14)');
  ctx.fillStyle = warmGrad;
  ctx.fillRect(0, 0, 256, 256);

  const cx = 128;

  // Soft warm subsurface tint on nose bridge & tip
  const noseWarm = ctx.createRadialGradient(cx, 134, 2, cx, 134, 14);
  noseWarm.addColorStop(0, 'rgba(236, 118, 116, 0.2)');
  noseWarm.addColorStop(1, 'rgba(236, 118, 116, 0)');
  ctx.fillStyle = noseWarm;
  ctx.beginPath();
  ctx.arc(cx, 134, 14, 0, Math.PI * 2);
  ctx.fill();

  // Very subtle warm upper-eye shading (never dark shadow pits)
  [-1, 1].forEach((s) => {
    const ex = cx + s * 29;
    const g = ctx.createRadialGradient(ex, 114, 3, ex, 114, 18);
    g.addColorStop(0, 'rgba(92, 48, 40, 0.12)');
    g.addColorStop(1, 'rgba(92, 48, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ex, 114, 18, 0, Math.PI * 2);
    ctx.fill();
  });

  // Soft animated-film rosy cheek blush positioned high on cheek apples
  const cheekAlpha = config.faceDetail === 'blush' || config.baseModel === 'female' ? 0.36 : 0.18;
  [-1, 1].forEach((s) => {
    const bx = cx + s * 36;
    const bg = ctx.createRadialGradient(bx, 132, 2, bx, 132, 22);
    bg.addColorStop(0, `rgba(236, 104, 128, ${cheekAlpha})`);
    bg.addColorStop(1, 'rgba(236, 104, 128, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, 132, 22, 0, Math.PI * 2);
    ctx.fill();
  });

  if (config.faceDetail === 'freckles') {
    ctx.fillStyle = 'rgba(110, 62, 42, 0.42)';
    const pts = [
      [-40, 140],
      [-33, 145],
      [-27, 139],
      [-37, 148],
      [40, 140],
      [33, 145],
      [27, 139],
      [37, 148],
      [-5, 139],
      [5, 139],
    ];
    pts.forEach(([dx, y]) => {
      ctx.beginPath();
      ctx.arc(cx + dx, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  if (config.faceDetail === 'beauty_mark') {
    ctx.fillStyle = '#2d1c19';
    ctx.beginPath();
    ctx.arc(cx + 28, 152, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  if (config.faceDetail === 'stubble') {
    const sg = ctx.createRadialGradient(cx, 178, 8, cx, 178, 52);
    sg.addColorStop(0, 'rgba(26, 20, 22, 0.2)');
    sg.addColorStop(1, 'rgba(26, 20, 22, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(cx, 178, 48, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates expressive animated-film eyes on sphere front (U=0.5, V=0.5):
 * luminous warm sclera, large rich dark-brown iris with limbal ring, deep pupil, and dual specular catchlights.
 */
function createIrisTexture(config: AvatarConfig): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const hair = new THREE.Color(config.hairColor || '#261915');
  const hsl = { h: 0, s: 0, l: 0 };
  hair.getHSL(hsl);

  let irisInner = '#7a4524';
  let irisMid = '#4c2612';
  let irisOuter = '#1f0d06';
  if (hsl.l > 0.56) {
    irisInner = '#67a5cf';
    irisMid = '#3b7ba6';
    irisOuter = '#17384f';
  } else if (hsl.h > 0.02 && hsl.h < 0.14 && hsl.s > 0.38) {
    irisInner = '#76a464';
    irisMid = '#49753c';
    irisOuter = '#1f3418';
  } else if (config.baseModel === 'female') {
    irisInner = '#864e2c';
    irisMid = '#542a14';
    irisOuter = '#220f07';
  }

  // Bright warm sclera across entire UV (with subtle upper-lid shadow band)
  ctx.fillStyle = '#fcfaf7';
  ctx.fillRect(0, 0, 256, 256);

  const scleraShade = ctx.createLinearGradient(0, 56, 0, 128);
  scleraShade.addColorStop(0, 'rgba(62, 48, 72, 0.18)');
  scleraShade.addColorStop(1, 'rgba(62, 48, 72, 0)');
  ctx.fillStyle = scleraShade;
  ctx.fillRect(0, 0, 256, 128);

  const cx = 128;
  const cy = 128;

  // Large expressive iris leaving clean bright white sclera at inner/outer eye corners
  const irisR = 42;
  const ig = ctx.createRadialGradient(cx, cy + 5, 8, cx, cy, irisR);
  ig.addColorStop(0, irisInner);
  ig.addColorStop(0.56, irisMid);
  ig.addColorStop(0.88, irisOuter);
  ig.addColorStop(1, '#100806');
  ctx.fillStyle = ig;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Warm amber-brown lower crescent glow inside iris
  const glowGrad = ctx.createRadialGradient(cx, cy + 12, 3, cx, cy + 12, 28);
  glowGrad.addColorStop(0, 'rgba(225, 160, 105, 0.3)');
  glowGrad.addColorStop(1, 'rgba(225, 160, 105, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR - 3, 0, Math.PI * 2);
  ctx.fill();

  // Crisp deep pupil
  ctx.fillStyle = '#09080c';
  ctx.beginPath();
  ctx.arc(cx, cy, 19, 0, Math.PI * 2);
  ctx.fill();

  // Crisp animated-film dual catchlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.arc(cx - 11, cy - 11, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(cx + 10, cy + 10, 4.2, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft brushed cotton-fleece hoodie / casual top fabric map
 * with subtle vertical cloth drape & weave grain (no plastic/flat surface).
 */
function createHoodieTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(baseHex || '#1d1f28');
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const darkCol = base.clone().offsetHSL(0, 0.01, hsl.l > 0.25 ? -0.05 : -0.02);
  const lightCol = base.clone().offsetHSL(0, -0.01, hsl.l > 0.25 ? 0.04 : 0.035);

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle vertical cloth shading folds + soft heather fleece speckle
  for (let x = 0; x < 128; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, `#${darkCol.getHexString()}`);
    g.addColorStop(0.5, `#${lightCol.getHexString()}`);
    g.addColorStop(1, `#${darkCol.getHexString()}`);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, 128);
  }
  for (let i = 0; i < 240; i++) {
    const rx = (i * 53 + 11) % 128;
    const ry = (i * 89 + 7) % 128;
    ctx.fillStyle = i % 2 === 0 ? `#${lightCol.getHexString()}` : `#${darkCol.getHexString()}`;
    ctx.globalAlpha = 0.14;
    ctx.fillRect(rx, ry, 2, 1);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates diagonal cotton/denim twill texture so pants look tailored rather than flat plastic.
 */
function createDenimTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(baseHex || '#1c1e26');
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const darkCol = base.clone().offsetHSL(0, 0.02, hsl.l > 0.25 ? -0.05 : -0.02);
  const lightCol = base.clone().offsetHSL(0, -0.02, hsl.l > 0.25 ? 0.05 : 0.04);

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 128, 128);

  ctx.lineWidth = 1.4;
  for (let i = -128; i < 256; i += 5) {
    ctx.strokeStyle = i % 10 === 0 ? `#${lightCol.getHexString()}` : `#${darkCol.getHexString()}`;
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 6);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates tactile ribbed knit fabric map for cozy sweaters (doubles nicely as color + soft bumpMap).
 */
function createKnitTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(baseHex || '#efe7da');
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const darkCol = base.clone().offsetHSL(0, 0.02, hsl.l > 0.5 ? -0.08 : -0.04);
  const lightCol = base.clone().offsetHSL(0, -0.02, hsl.l > 0.5 ? 0.05 : 0.06);

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 128, 128);

  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = `#${darkCol.getHexString()}`;
    ctx.globalAlpha = 0.32;
    ctx.fillRect(x, 0, 3, 128);

    ctx.fillStyle = `#${lightCol.getHexString()}`;
    ctx.globalAlpha = 0.26;
    ctx.fillRect(x + 3, 0, 3, 128);

    for (let y = 0; y < 128; y += 8) {
      ctx.strokeStyle = `#${darkCol.getHexString()}`;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + 4, y + 4);
      ctx.lineTo(x + 7, y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp minimalist round wristwatch face (matte charcoal dial, metallic ticks & hands).
 */
function createWatchDialTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#121319';
  ctx.fillRect(0, 0, 128, 128);

  const cx = 64;
  const cy = 64;
  const grad = ctx.createRadialGradient(cx - 10, cy - 10, 4, cx, cy, 56);
  grad.addColorStop(0, '#232632');
  grad.addColorStop(1, '#0e0f14');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const isMajor = i % 3 === 0;
    const r0 = isMajor ? 41 : 45;
    const r1 = 52;
    ctx.strokeStyle = isMajor ? '#e9e4da' : '#96939e';
    ctx.lineWidth = isMajor ? 2.8 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  // Sleek watch hands (approx 10:10)
  ctx.strokeStyle = '#f5f2eb';
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 18, cy - 14);
  ctx.stroke();

  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 24, cy - 18);
  ctx.stroke();

  ctx.fillStyle = '#d4b275';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a tapered 3D eyebrow mesh along a curve (fuller inner head, sleek tapered outer tail).
 */
function createTaperedBrowGeometry(
  pts: Array<[number, number, number]>,
  baseRadius: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const tubularSegments = 14;
  const radialSegments = 8;
  const geo = new THREE.TubeGeometry(curve, tubularSegments, baseRadius, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringVerts = radialSegments + 1;

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const taper =
      t < 0.22
        ? THREE.MathUtils.lerp(0.84, 1.12, t / 0.22)
        : THREE.MathUtils.lerp(1.12, 0.36, Math.pow((t - 0.22) / 0.78, 1.25));
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      if (idx >= pos.count) break;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(
        idx,
        center.x + vx * taper,
        center.y + vy * taper * 0.78,
        center.z + vz * taper * 0.65,
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a crisp small white heart outline emblem for the hoodie chest.
 */
function createChestHeartEmblemMesh(mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.006);
  shape.bezierCurveTo(0, 0.0118, -0.0088, 0.0118, -0.0088, 0.005);
  shape.bezierCurveTo(-0.0088, -0.001, 0, -0.0058, 0, -0.0098);
  shape.bezierCurveTo(0, -0.0058, 0.0088, -0.001, 0.0088, 0.005);
  shape.bezierCurveTo(0.0088, 0.0118, 0, 0.0118, 0, 0.006);

  const hole = new THREE.Path();
  hole.moveTo(0, 0.0033);
  hole.bezierCurveTo(0, 0.0068, -0.0049, 0.0068, -0.0049, 0.003);
  hole.bezierCurveTo(-0.0049, -0.0004, 0, -0.0033, 0, -0.0057);
  hole.bezierCurveTo(0, -0.0033, 0.0049, -0.0004, 0.0049, 0.003);
  hole.bezierCurveTo(0.0049, 0.0068, 0, 0.0068, 0, 0.0033);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0022,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.0007,
    bevelThickness: 0.0007,
  });
  geo.center();
  return new THREE.Mesh(geo, mat);
}

/**
 * Animated-film sculpted human head geometry:
 * Softly oval/heart youthful face with warm rounded cheekbones, gentle jaw contour
 * (never pinched into a V-cone), subtle shallow orbital sockets so eyes stay luminous,
 * and smooth chin-to-neck underside.
 */
function buildSculptedHeadGeometry(
  faceShape: AvatarFaceShape,
  pres: 'male' | 'female' | 'neutral',
): THREE.BufferGeometry {
  const headR = 0.12;
  const geom = new THREE.SphereGeometry(headR, 52, 40);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const uv = geom.attributes.uv as THREE.BufferAttribute;

  const isMale = pres === 'male';
  const isFemale = pres === 'female';
  const jawBottomWidth =
    faceShape === 'square'
      ? 0.72
      : faceShape === 'round'
        ? 0.70
        : faceShape === 'heart'
          ? 0.60
          : isMale
            ? 0.67
            : isFemale
              ? 0.61
              : 0.64;
  const widthBias = faceShape === 'round' ? 1.05 : faceShape === 'heart' ? 1.0 : 0.98;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / headR;
    const ny = y / headR;
    const nz = z / headR;

    // 1. Appealing youthful adult animated-film head aspect ratio
    x *= 0.9 * widthBias;
    y *= 1.02;
    z *= 0.94;

    // 2. Smooth temple taper & natural cranial back curve
    if (ny > 0.08) {
      const topT = (ny - 0.08) / 0.92;
      x *= 1 - topT * 0.055;
      if (nz < 0) {
        z -= topT * 0.007 * (1 - topT);
      }
    }

    // 3. Softly contoured jawline & warm rounded chin (never sharp triangle wedge)
    if (ny < 0.02) {
      const lowT = Math.min(1, (0.02 - ny) / 1.02);
      const curveT = Math.pow(lowT, 1.55);
      const jawFactor = THREE.MathUtils.lerp(1.0, jawBottomWidth, curveT);
      x *= jawFactor;

      if (nz < 0.12) {
        z *= THREE.MathUtils.lerp(1.0, 0.6, curveT);
      } else {
        z = THREE.MathUtils.lerp(z, 0.091 * Math.max(0.4, nz), curveT * 0.45);
      }

      if (faceShape === 'square' || isMale) {
        const angleBand = Math.exp(-Math.pow((ny + 0.4) / 0.25, 2));
        x *= 1 + angleBand * (faceShape === 'square' ? 0.1 : 0.055);
      }
    }

    // 4. Warm youthful cheek fullness
    if (nz > 0.15) {
      const cheekBand = Math.exp(-Math.pow((ny + 0.08) / 0.25, 2));
      const sideCheek = Math.exp(-Math.pow((Math.abs(nx) - 0.42) / 0.26, 2));
      const cheekBoost = cheekBand * sideCheek * (faceShape === 'round' ? 0.008 : 0.0055);
      z += cheekBoost;
      x += Math.sign(x) * cheekBoost * 0.45;
    }

    // 5. Gentle shallow orbital eye contour (keeps eyes well-lit and cleanly visible)
    if (nz > 0.48) {
      const eyeYBand = Math.exp(-Math.pow((ny - 0.04) / 0.18, 2));
      const eyeXBand = Math.exp(-Math.pow((Math.abs(nx) - 0.34) / 0.19, 2));
      const socketDepth = eyeYBand * eyeXBand * (nz - 0.48) * 0.014;
      z -= socketDepth;
    }

    // 6. Subtle brow ridge
    if (nz > 0.56) {
      const browBand = Math.exp(-Math.pow((ny - 0.25) / 0.11, 2));
      const browWidth = Math.exp(-Math.pow(nx / 0.52, 2));
      z += browBand * browWidth * 0.0045;
    }

    // 7. Gentle soft lip/muzzle plane
    if (nz > 0.48 && ny < -0.22 && ny > -0.76) {
      const lipBand = Math.exp(-Math.pow((ny + 0.47) / 0.17, 2));
      const lipWidth = Math.exp(-Math.pow(nx / 0.28, 2));
      z += lipBand * lipWidth * 0.005;
    }

    // Center head geometry so y=0.128 above headPivot (chin meets neck smoothly)
    const finalY = y + 0.128;
    pos.setXYZ(i, x, finalY, z);

    const u = THREE.MathUtils.clamp(0.5 + x * 3.8, 0.02, 0.98);
    const v = THREE.MathUtils.clamp(0.52 + y * 3.6, 0.02, 0.98);
    uv.setXY(i, u, v);
  }

  geom.computeVertexNormals();
  return geom;
}

function makeTaperedProfileLathe(
  points: Array<[number, number]>,
  segments = 20,
): THREE.LatheGeometry {
  const vec2s = points.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
  return new THREE.LatheGeometry(vec2s, segments);
}

/**
 * Creates a smooth tapered 3D curved hair lock along control points (full body at root/mid, natural point at tip).
 */
function makeHairLockTube(
  pts: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  flattenScaleZ = 0.72,
  tipTaper = 0.34,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const tubularSegments = 16;
  const radialSegments = 8;
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringVerts = radialSegments + 1;

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const scale =
      t < 0.15
        ? THREE.MathUtils.lerp(0.76, 1.04, t / 0.15)
        : t > 0.65
          ? THREE.MathUtils.lerp(1.0, tipTaper, (t - 0.65) / 0.35)
          : 1.02;
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      if (idx >= pos.count) break;
      pos.setXYZ(
        idx,
        center.x + (pos.getX(idx) - center.x) * scale,
        center.y + (pos.getY(idx) - center.y) * scale,
        center.z + (pos.getZ(idx) - center.z) * scale,
      );
    }
  }
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(1, 1, flattenScaleZ);
  mesh.castShadow = true;
  return mesh;
}

export interface AvatarAnimState {
  pose: 'sit' | 'stand';
  mode: RoomMode;
  action: AvatarActionType;
  actionProgress: number;
  lookAtPartner: number;
  isSlotB: boolean;
  musicPlaying?: boolean;
  partnerPresent?: boolean;
  partnerWorldPos?: THREE.Vector3;
  partnerHeadWorldPos?: THREE.Vector3;
  partnerChestWorldPos?: THREE.Vector3;
  partnerScale?: number;
  coordinatedPartnerAction?: boolean;
  highFiveWorldTarget?: THREE.Vector3;
  managedByStateMachine?: boolean;
  seatAnchor?: SeatAnchor;
  seatXOverride?: number | null;
  targetYaw?: number;
}

export interface AvatarRigInstance {
  group: THREE.Group;
  update: (elapsed: number, dt: number, state: AvatarAnimState) => void;
  prevalidateSeatingPose: (seatAnchor: SeatAnchor, seatXOverride?: number | null, yaw?: number) => void;
  triggerAction: (action: AvatarActionType) => void;
  setDancingLoop: (active: boolean) => void;
  getActionProgress: () => number;
  getCurrentAction: () => AvatarActionType;
  getHandWorldPosition: (side: 'left' | 'right', out: THREE.Vector3) => THREE.Vector3;
  getHeadWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  getChestWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  getPelvisWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  getFootWorldPosition: (side: 'left' | 'right', out: THREE.Vector3) => THREE.Vector3;
  getKneeWorldPosition: (side: 'left' | 'right', out: THREE.Vector3) => THREE.Vector3;
  getDebugTelemetry: () => AnimDebugTelemetry;
  writeDebugSkeletonSegments: (outBuffer: Float32Array) => void;
  dispose: () => void;
}

const DEFAULT_STAGE_SEAT: SeatAnchor = {
  seatX: 0,
  seatTopY: 0.35,
  seatFrontZ: 0.27,
  backrestFrontZ: -0.275,
  defaultYaw: 0,
};

const _dbgV0 = new THREE.Vector3();
const _dbgV1 = new THREE.Vector3();
const _dbgPelvis = new THREE.Vector3();
const _dbgSpine = new THREE.Vector3();
const _dbgChest = new THREE.Vector3();
const _dbgNeck = new THREE.Vector3();
const _dbgHead = new THREE.Vector3();
const _dbgShL = new THREE.Vector3();
const _dbgElL = new THREE.Vector3();
const _dbgWrL = new THREE.Vector3();
const _dbgHaL = new THREE.Vector3();
const _dbgShR = new THREE.Vector3();
const _dbgElR = new THREE.Vector3();
const _dbgWrR = new THREE.Vector3();
const _dbgHaR = new THREE.Vector3();
const _dbgHipL = new THREE.Vector3();
const _dbgKneL = new THREE.Vector3();
const _dbgAnkL = new THREE.Vector3();
const _dbgToeL = new THREE.Vector3();
const _dbgHipR = new THREE.Vector3();
const _dbgKneR = new THREE.Vector3();
const _dbgAnkR = new THREE.Vector3();
const _dbgToeR = new THREE.Vector3();

function writeSeg(buf: Float32Array, segIdx: number, a: THREE.Vector3, b: THREE.Vector3) {
  const o = segIdx * 6;
  buf[o] = a.x;
  buf[o + 1] = a.y;
  buf[o + 2] = a.z;
  buf[o + 3] = b.x;
  buf[o + 4] = b.y;
  buf[o + 5] = b.z;
}

export function buildAvatarRig(rawConfig: AvatarConfig, isSlotB = false): AvatarRigInstance {
  const config = normalizeAvatarConfig(rawConfig);
  const accessories = getActiveAccessories(config);
  const disposableTextures: THREE.Texture[] = [];

  const root = new THREE.Group();
  const baseScale = config.heightScale || 1.0;
  root.scale.setScalar(baseScale);

  const pres = config.baseModel || 'neutral';
  const bType = config.bodyType || 'average';

  let shoulderMult = pres === 'male' ? 1.08 : pres === 'female' ? 0.90 : 0.99;
  let waistMult = pres === 'male' ? 0.98 : pres === 'female' ? 0.84 : 0.92;
  let hipMult = pres === 'male' ? 0.96 : pres === 'female' ? 1.08 : 1.0;
  let bustScale = pres === 'female' ? 1.0 : 0.0;

  if (bType === 'slim') {
    shoulderMult *= 0.93;
    waistMult *= 0.89;
    hipMult *= 0.91;
  } else if (bType === 'athletic') {
    shoulderMult *= 1.09;
    waistMult *= 0.95;
    hipMult *= 0.96;
  } else if (bType === 'broad') {
    shoulderMult *= 1.14;
    waistMult *= 1.1;
    hipMult *= 1.08;
  } else if (bType === 'curvy') {
    shoulderMult *= 0.96;
    waistMult *= 0.86;
    hipMult *= 1.14;
    bustScale = Math.max(bustScale, 1.05);
  } else if (bType === 'petite') {
    shoulderMult *= 0.91;
    waistMult *= 0.9;
    hipMult *= 0.92;
  }

  // --- Animated-Film Stylized PBR Materials ---
  const faceSkinTex = createHumanSkinTexture(config);
  const irisTex = createIrisTexture(config);
  disposableTextures.push(faceSkinTex, irisTex);

  const subsurfaceSheen = new THREE.Color(config.skinTone).lerp(new THREE.Color(0xff8c72), 0.48);

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: config.skinTone,
    roughness: 0.58,
    metalness: 0.0,
    sheen: 0.4,
    sheenColor: subsurfaceSheen,
    sheenRoughness: 0.78,
    clearcoat: 0.08,
    clearcoatRoughness: 0.62,
  });
  const headSkinMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: faceSkinTex,
    roughness: 0.56,
    metalness: 0.0,
    sheen: 0.44,
    sheenColor: subsurfaceSheen,
    sheenRoughness: 0.76,
    clearcoat: 0.09,
    clearcoatRoughness: 0.6,
  });
  const lipColor = new THREE.Color(config.skinTone).lerp(
    new THREE.Color(pres === 'female' ? 0xd0586d : 0xb55e64),
    pres === 'female' ? 0.54 : 0.4,
  );
  const lipMat = new THREE.MeshPhysicalMaterial({
    color: lipColor,
    roughness: 0.36,
    metalness: 0.01,
    sheen: 0.28,
    sheenColor: new THREE.Color(0xffb6c1),
    clearcoat: 0.16,
    clearcoatRoughness: 0.45,
  });
  const teethMat = new THREE.MeshStandardMaterial({
    color: 0xfaf7f2,
    roughness: 0.24,
  });
  const eyeBallMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: irisTex,
    emissive: 0x241b17,
    emissiveMap: irisTex,
    emissiveIntensity: 0.18,
    roughness: 0.08,
    metalness: 0.01,
    clearcoat: 0.96,
    clearcoatRoughness: 0.06,
  });

  const outfitColor = new THREE.Color(config.outfitColor);
  const outfitLuma = outfitColor.getHSL({ h: 0, s: 0, l: 0 }).l;
  const isSweater = config.outfit === 'sweater';
  const isFleeceHoodie = config.outfit === 'hoodie' || config.outfit === 'couple_hoodie';
  const knitTex = isSweater ? createKnitTexture(config.outfitColor) : null;
  const hoodieTex = !isSweater && config.outfit !== 'formal' ? createHoodieTexture(config.outfitColor) : null;
  if (knitTex) disposableTextures.push(knitTex);
  if (hoodieTex) disposableTextures.push(hoodieTex);

  const fabricMap = knitTex || hoodieTex;
  const outfitMat = new THREE.MeshPhysicalMaterial({
    color: fabricMap ? 0xffffff : outfitColor,
    map: fabricMap,
    bumpMap: knitTex || undefined,
    bumpScale: knitTex ? 0.0038 : 0,
    roughness: config.outfit === 'formal' ? 0.52 : isSweater ? 0.92 : 0.88,
    metalness: config.outfit === 'formal' ? 0.08 : 0.01,
    // Keep sheen gentle on dark hoodies so edges never flash bright silver lines
    sheen: isSweater ? 0.26 : isFleeceHoodie ? (outfitLuma < 0.25 ? 0.08 : 0.16) : 0.06,
    sheenRoughness: 0.88,
    sheenColor: outfitColor.clone().lerp(new THREE.Color(0xffffff), outfitLuma < 0.25 ? 0.12 : 0.22),
  });

  const secondaryClothColor = outfitColor
    .clone()
    .offsetHSL(0, -0.02, outfitLuma > 0.65 ? -0.08 : outfitLuma < 0.18 ? 0.04 : -0.1);
  const secondaryClothMat = new THREE.MeshStandardMaterial({
    color: secondaryClothColor,
    map: knitTex || undefined,
    roughness: 0.88,
  });
  const innerShirtMat = new THREE.MeshStandardMaterial({
    color: 0xf6f2eb,
    roughness: 0.8,
  });

  const resolvedBottomColor =
    config.bottomColor ||
    (config.outfit === 'formal'
      ? '#161820'
      : config.outfit === 'sweater'
        ? '#6f94be'
        : config.outfit === 'traditional'
          ? '#efe8dc'
          : pres === 'male'
            ? '#1c1e26'
            : '#283652');
  const denimTex = config.outfit === 'formal' ? null : createDenimTexture(resolvedBottomColor);
  if (denimTex) disposableTextures.push(denimTex);
  const pantsMat = new THREE.MeshStandardMaterial({
    color: denimTex ? 0xffffff : resolvedBottomColor,
    map: denimTex,
    roughness: config.outfit === 'formal' ? 0.58 : 0.9,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: config.outfit === 'formal' ? 0x17151a : 0xf4f1ea,
    roughness: 0.42,
    metalness: 0.04,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: config.outfit === 'formal' ? 0x0f0d12 : 0xe4dfd6,
    roughness: 0.68,
  });

  const hairBaseCol = new THREE.Color(config.hairColor);
  const hairHighlightCol = hairBaseCol.clone().offsetHSL(0.01, -0.04, 0.08);
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: hairBaseCol,
    roughness: 0.34,
    metalness: 0.04,
    anisotropy: 0.42,
    sheen: 0.54,
    sheenColor: hairBaseCol.clone().lerp(new THREE.Color(0xfff0e0), 0.4),
    sheenRoughness: 0.45,
    clearcoat: 0.08,
    clearcoatRoughness: 0.52,
  });
  const hairHighlightMat = new THREE.MeshPhysicalMaterial({
    color: hairHighlightCol,
    roughness: 0.32,
    metalness: 0.04,
    anisotropy: 0.48,
    sheen: 0.58,
    sheenColor: hairBaseCol.clone().lerp(new THREE.Color(0xfff3e4), 0.5),
    sheenRoughness: 0.42,
  });
  const metalMat = new THREE.MeshPhysicalMaterial({
    color: config.accessoryColor || '#e9c46a',
    roughness: 0.18,
    metalness: 0.9,
    anisotropy: 0.45,
  });
  const darkDetailMat = new THREE.MeshStandardMaterial({
    color: 0x18151d,
    roughness: 0.38,
    metalness: 0.16,
  });

  // --- Animated-Film Adult Human Proportions ---
  const hipHalfWidth = 0.092 * hipMult;
  const shoulderHalfWidth = 0.146 * shoulderMult;
  const thighLen = 0.39;
  const shinLen = 0.38;
  const thighRadius = 0.073 * Math.sqrt(hipMult);
  const ankleHeight = 0.062;
  const toeLength = 0.085;
  const upperArmLen = 0.265;
  const forearmLen = 0.232;
  const palmCenterLen = 0.032;

  // --- 1. HIPS / PELVIS ---
  const hipsPivot = new THREE.Group();
  hipsPivot.position.set(0, 0.418 / baseScale, 0);
  root.add(hipsPivot);

  const pelvisMesh = new THREE.Mesh(
    makeTaperedProfileLathe(
      [
        [0.098 * hipMult, -0.055],
        [0.14 * hipMult, -0.01],
        [0.138 * hipMult, 0.03],
        [0.122 * waistMult, 0.072],
      ],
      20,
    ),
    pantsMat,
  );
  pelvisMesh.scale.set(1.05, 1, 0.72);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  hipsPivot.add(pelvisMesh);

  // --- 2. ARTICULATED HUMAN LEGS: Hip -> Thigh -> Knee -> Shin -> Ankle -> Sneaker ---
  const heelSoleShape = new THREE.Shape();
  heelSoleShape.moveTo(-0.036, -0.034);
  heelSoleShape.quadraticCurveTo(0, -0.046, 0.036, -0.034);
  heelSoleShape.lineTo(0.04, 0.078);
  heelSoleShape.lineTo(-0.04, 0.078);
  heelSoleShape.closePath();

  const heelSoleGeo = new THREE.ExtrudeGeometry(heelSoleShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
  });
  heelSoleGeo.rotateX(Math.PI / 2);

  const toeSoleShape = new THREE.Shape();
  toeSoleShape.moveTo(-0.04, 0.0);
  toeSoleShape.lineTo(0.04, 0.0);
  toeSoleShape.quadraticCurveTo(0.039, 0.064, 0.005, 0.072);
  toeSoleShape.quadraticCurveTo(-0.039, 0.064, -0.04, 0.0);
  toeSoleShape.closePath();

  const toeSoleGeo = new THREE.ExtrudeGeometry(toeSoleShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.0035,
    bevelThickness: 0.0035,
  });
  toeSoleGeo.rotateX(Math.PI / 2);

  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.rotation.order = 'YXZ';
    hipPivot.position.set(side * hipHalfWidth, 0, 0);

    const thighGeo = makeTaperedProfileLathe(
      [
        [0.053 * Math.sqrt(hipMult), -thighLen + 0.006],
        [0.062 * Math.sqrt(hipMult), -thighLen * 0.65],
        [0.07 * Math.sqrt(hipMult), -thighLen * 0.25],
        [thighRadius, 0.025],
        [0.052, 0.048],
      ],
      18,
    );
    const thighMesh = new THREE.Mesh(thighGeo, pantsMat);
    thighMesh.scale.set(0.96, 1, 1.02);
    thighMesh.castShadow = true;
    thighMesh.receiveShadow = true;
    hipPivot.add(thighMesh);

    // Flush-matched knee bridge (never sticks out as a ball)
    const kneeJointMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.052 * Math.sqrt(hipMult), 14, 12),
      pantsMat,
    );
    kneeJointMesh.position.set(0, -thighLen, 0.0);
    kneeJointMesh.scale.set(0.95, 0.92, 0.96);
    hipPivot.add(kneeJointMesh);

    const kneePivot = new THREE.Group();
    kneePivot.rotation.order = 'YXZ';
    kneePivot.position.set(0, -thighLen, 0);
    hipPivot.add(kneePivot);

    const shinGeo = makeTaperedProfileLathe(
      [
        [0.043, -shinLen + 0.008],
        [0.048, -shinLen * 0.65],
        [0.055, -shinLen * 0.34],
        [0.055, -0.045],
        [0.052, 0.01],
      ],
      18,
    );
    const shinMesh = new THREE.Mesh(shinGeo, pantsMat);
    shinMesh.scale.set(0.96, 1, 1.0);
    shinMesh.castShadow = true;
    kneePivot.add(shinMesh);

    const pantCuff = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0075, 8, 16), pantsMat);
    pantCuff.rotation.x = Math.PI / 2;
    pantCuff.position.set(0, -shinLen + 0.018, 0);
    kneePivot.add(pantCuff);

    const anklePivot = new THREE.Group();
    anklePivot.rotation.order = 'YXZ';
    anklePivot.position.set(0, -shinLen, 0);
    kneePivot.add(anklePivot);

    const footAnchor = new THREE.Group();
    anklePivot.add(footAnchor);

    const heelSole = new THREE.Mesh(heelSoleGeo, soleMat);
    heelSole.position.set(0, -ankleHeight + 0.02, 0.0);
    heelSole.castShadow = true;
    heelSole.receiveShadow = true;
    footAnchor.add(heelSole);

    // Rounded cushioned sneaker quarter & collar
    const sneakerUpper = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 16, 12),
      shoeMat,
    );
    sneakerUpper.position.set(0, -ankleHeight + 0.036, 0.022);
    sneakerUpper.scale.set(0.95, 0.72, 1.48);
    sneakerUpper.castShadow = true;
    footAnchor.add(sneakerUpper);

    const ankleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.041, 0.038, 16), shoeMat);
    ankleCollar.position.set(0, -ankleHeight + 0.044, -0.004);
    footAnchor.add(ankleCollar);

    // Toe joint at ball of foot (z = 0.076)
    const toePivot = new THREE.Group();
    toePivot.rotation.order = 'YXZ';
    toePivot.position.set(0, -ankleHeight + 0.018, 0.076);
    footAnchor.add(toePivot);

    const toeSole = new THREE.Mesh(toeSoleGeo, soleMat);
    toeSole.position.set(0, 0.001, 0);
    toeSole.castShadow = true;
    toeSole.receiveShadow = true;
    toePivot.add(toeSole);

    const toeCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      shoeMat,
    );
    toeCap.position.set(0, 0.001, 0.012);
    toeCap.scale.set(1.0, 0.72, 1.48);
    toeCap.castShadow = true;
    toePivot.add(toeCap);

    // Subtle sneaker tongue, heel tab, midsole band & rounded lace bars (non-formal)
    if (config.outfit !== 'formal') {
      const heelTab = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.009, 0.022, 4, 8),
        secondaryClothMat,
      );
      heelTab.position.set(0, -ankleHeight + 0.056, -0.036);
      heelTab.rotation.x = -0.2;
      footAnchor.add(heelTab);

      const laceTongue = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.013, 0.026, 4, 8),
        innerShirtMat,
      );
      laceTongue.position.set(0, -ankleHeight + 0.056, 0.036);
      laceTongue.rotation.x = 0.55;
      laceTongue.scale.set(1.2, 1, 0.55);
      footAnchor.add(laceTongue);

      for (let l = 0; l < 3; l++) {
        const laceBar = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.0024, 0.027, 3, 6),
          innerShirtMat,
        );
        laceBar.rotation.z = Math.PI / 2;
        laceBar.position.set(0, -ankleHeight + 0.054 - l * 0.006, 0.04 + l * 0.012);
        footAnchor.add(laceBar);
      }
    }

    const toeTipMarker = new THREE.Object3D();
    toeTipMarker.position.set(0, -0.01, 0.07);
    toePivot.add(toeTipMarker);

    hipsPivot.add(hipPivot);
    return { hipPivot, kneePivot, anklePivot, toePivot, toeTipMarker };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- 3. SEAMLESS SPINE, CHEST & TAILORED CLOTHING (ZERO HORIZONTAL SLIT SEAMS) ---
  const spinePivot = new THREE.Group();
  spinePivot.rotation.order = 'YXZ';
  spinePivot.position.set(0, 0.04, 0);
  hipsPivot.add(spinePivot);

  // Smooth lower torso tucked cleanly inside chest hem (matched radii -> zero intersecting ring creases!)
  const waistMesh = new THREE.Mesh(
    makeTaperedProfileLathe(
      [
        [0.122 * waistMult, -0.024],
        [0.128 * waistMult, 0.02],
        [0.125 * waistMult, 0.11],
        [0.122 * waistMult, 0.18],
      ],
      22,
    ),
    outfitMat,
  );
  waistMesh.scale.set(1.05, 1, 0.72);
  waistMesh.castShadow = true;
  waistMesh.receiveShadow = true;
  spinePivot.add(waistMesh);

  // Soft garment hem cuff sitting cleanly at the waist
  const hemRib = new THREE.Mesh(
    new THREE.TorusGeometry(0.127 * waistMult, 0.013, 8, 24),
    config.outfit === 'sweater' || isFleeceHoodie ? secondaryClothMat : outfitMat,
  );
  hemRib.rotation.x = Math.PI / 2;
  hemRib.scale.set(1.05, 0.72, 1);
  hemRib.position.set(0, 0.005, 0);
  spinePivot.add(hemRib);

  const chestPivot = new THREE.Group();
  chestPivot.rotation.order = 'YXZ';
  chestPivot.position.set(0, 0.16, 0);
  spinePivot.add(chestPivot);

  // Smooth continuous chest & rounded shoulder yoke (shoulder slope envelops arm socket cleanly!)
  const chestProfile = makeTaperedProfileLathe(
    [
      [0.125 * waistMult, -0.028],
      [0.132 * waistMult, 0.015],
      [0.148 * shoulderMult, 0.095],
      [0.158 * shoulderMult, 0.175],
      [0.153 * shoulderMult, 0.214],
      [0.114 * shoulderMult, 0.242],
      [0.068, 0.252],
      [0.045, 0.245],
    ],
    24,
  );
  const chestMesh = new THREE.Mesh(chestProfile, outfitMat);
  chestMesh.scale.set(1.05, 1, 0.72);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  chestPivot.add(chestMesh);

  if (bustScale > 0) {
    [-1, 1].forEach((side) => {
      const contour = new THREE.Mesh(new THREE.SphereGeometry(0.05 * bustScale, 14, 12), outfitMat);
      contour.position.set(side * 0.054, 0.116, 0.072);
      contour.scale.set(1.0, 0.86, 0.68);
      chestPivot.add(contour);
    });
  }

  const outfit = config.outfit || 'hoodie';
  if (outfit === 'tshirt' || outfit === 'casual' || outfit === 'shirt' || outfit === 'traditional') {
    const neckOpeningSkin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.076, 0.045, 18),
      skinMat,
    );
    neckOpeningSkin.position.set(0, 0.238, 0.006);
    neckOpeningSkin.scale.set(1.05, 1, 0.76);
    chestPivot.add(neckOpeningSkin);

    const crewTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.072, 0.01, 8, 22),
      outfit === 'shirt' ? innerShirtMat : secondaryClothMat,
    );
    crewTrim.position.set(0, 0.23, 0.012);
    crewTrim.rotation.x = Math.PI * 0.55;
    chestPivot.add(crewTrim);
  }

  if (outfit === 'sweater') {
    if (pres === 'female') {
      // Off-shoulder cozy ribbed knit sweater + warm visible upper collarbone & shoulders + white inner tank strap
      const collarboneSkin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.066, 0.128 * shoulderMult, 0.064, 18),
        skinMat,
      );
      collarboneSkin.position.set(0, 0.232, 0.004);
      collarboneSkin.scale.set(1.05, 1, 0.68);
      chestPivot.add(collarboneSkin);

      [-1, 1].forEach((side) => {
        const bareShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.041, 14, 10), skinMat);
        bareShoulder.position.set(side * 0.112 * shoulderMult, 0.222, 0.002);
        bareShoulder.scale.set(1.16, 0.76, 0.86);
        chestPivot.add(bareShoulder);
      });

      const offShoulderFold = new THREE.Mesh(
        new THREE.TorusGeometry(0.141 * shoulderMult, 0.023, 10, 28),
        secondaryClothMat,
      );
      offShoulderFold.position.set(0, 0.202, 0.006);
      offShoulderFold.rotation.x = Math.PI * 0.51;
      offShoulderFold.scale.set(1.04, 0.66, 1.0);
      chestPivot.add(offShoulderFold);

      // Subtle white camisole strap over left shoulder matching the Girl reference image
      const strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.084 * shoulderMult, 0.194, 0.068),
        new THREE.Vector3(0.092 * shoulderMult, 0.244, 0.01),
        new THREE.Vector3(0.08 * shoulderMult, 0.214, -0.062),
      ]);
      const shoulderStrap = new THREE.Mesh(
        new THREE.TubeGeometry(strapCurve, 12, 0.0085, 8, false),
        innerShirtMat,
      );
      shoulderStrap.scale.set(1.35, 0.45, 1.0);
      chestPivot.add(shoulderStrap);
    } else {
      const knitCollar = new THREE.Mesh(
        new THREE.TorusGeometry(0.074, 0.016, 10, 24),
        secondaryClothMat,
      );
      knitCollar.position.set(0, 0.242, 0.008);
      knitCollar.rotation.x = Math.PI * 0.52;
      knitCollar.scale.set(1.02, 0.8, 1.0);
      chestPivot.add(knitCollar);
    }
  }

  // Spring-driven pivot for hoodie drawstrings & pendant necklace (reacts to gravity & chest motion!)
  const chestAccessoryPivot = new THREE.Group();
  chestAccessoryPivot.position.set(0, 0.224, 0.088);
  chestPivot.add(chestAccessoryPivot);

  if (outfit === 'hoodie' || outfit === 'couple_hoodie') {
    const innerTeeCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.065, 0.009, 8, 20),
      innerShirtMat,
    );
    innerTeeCollar.position.set(0, 0.242, 0.012);
    innerTeeCollar.rotation.x = Math.PI * 0.53;
    innerTeeCollar.scale.set(1.0, 0.8, 1.0);
    chestPivot.add(innerTeeCollar);

    const hoodCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.098, 0.033, 14, 26, Math.PI * 1.4),
      outfitMat,
    );
    hoodCollar.position.set(0, 0.238, -0.028);
    hoodCollar.rotation.x = Math.PI * 0.44;
    hoodCollar.rotation.z = -Math.PI * 0.2;
    chestPivot.add(hoodCollar);

    const hoodBackFold = new THREE.Mesh(
      new THREE.SphereGeometry(0.098, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      outfitMat,
    );
    hoodBackFold.position.set(0, 0.212, -0.088);
    hoodBackFold.rotation.x = -Math.PI * 0.58;
    hoodBackFold.scale.set(1.08, 0.92, 0.74);
    chestPivot.add(hoodBackFold);

    // Subtle contoured hoodie pocket tucked flush against waist curvature
    const curvedPocket = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.13 * waistMult,
        0.132 * waistMult,
        0.09,
        14,
        1,
        false,
        -Math.PI * 0.22,
        Math.PI * 0.44,
      ),
      secondaryClothMat,
    );
    curvedPocket.position.set(0, 0.075, 0.008);
    curvedPocket.scale.set(1.05, 1, 0.73);
    spinePivot.add(curvedPocket);

    // Soft drawstrings hugging chest curve + metallic hood eyelets (mounted on spring chestAccessoryPivot)
    const stringCol = outfitLuma < 0.25 ? new THREE.MeshStandardMaterial({ color: 0x2f313c, roughness: 0.75 }) : secondaryClothMat;
    [-1, 1].forEach((side) => {
      const grommet = new THREE.Mesh(new THREE.TorusGeometry(0.0052, 0.0018, 6, 12), metalMat);
      grommet.position.set(side * 0.025, 0.224, 0.088);
      grommet.rotation.y = side * 0.18;
      chestPivot.add(grommet);

      const cordCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.025, 0.0, 0.0),
        new THREE.Vector3(side * 0.024, -0.056, 0.026),
        new THREE.Vector3(side * 0.023, -0.119, 0.026),
      ]);
      const string = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 10, 0.0033, 6, false), stringCol);
      const aglet = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.012, 6), metalMat);
      aglet.position.set(side * 0.023, -0.126, 0.026);
      chestAccessoryPivot.add(string, aglet);
    });

    // Crisp subtle white heart outline emblem on upper left chest matching reference Boy
    const showHoodieHeart =
      outfit === 'couple_hoodie' ||
      config.presetName === 'Boy Cozy' ||
      config.outfitColor.toLowerCase() === '#1d1f28';
    if (showHoodieHeart) {
      const heartEmblemMat =
        outfit === 'couple_hoodie'
          ? new THREE.MeshStandardMaterial({
              color: 0xf28da0,
              emissive: 0xd95f76,
              emissiveIntensity: 0.35,
            })
          : new THREE.MeshStandardMaterial({
              color: 0xf6f3ee,
              roughness: 0.45,
            });
      const emblem = createChestHeartEmblemMesh(heartEmblemMat);
      emblem.position.set(0.066 * shoulderMult, 0.152, 0.113);
      emblem.rotation.y = 0.36;
      emblem.scale.setScalar(1.12);
      chestPivot.add(emblem);
    }
  } else if (outfit === 'jacket' || outfit === 'formal' || outfit === 'couple_date') {
    const innerFront = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14 * shoulderMult, 0.13 * waistMult, 0.23, 14, 1, false, -0.34, 0.68),
      innerShirtMat,
    );
    innerFront.position.set(0, 0.102, 0.005);
    innerFront.scale.set(1.05, 1, 0.72);
    chestPivot.add(innerFront);

    [-1, 1].forEach((side) => {
      const lapelCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.055, 0.23, 0.066),
        new THREE.Vector3(side * 0.066, 0.14, 0.108),
        new THREE.Vector3(side * 0.032, 0.01, 0.112),
      ]);
      const lapel = new THREE.Mesh(
        new THREE.TubeGeometry(lapelCurve, 12, 0.019, 8, false),
        outfit === 'formal' ? secondaryClothMat : outfitMat,
      );
      lapel.scale.set(1.15, 1, 0.55);
      chestPivot.add(lapel);
    });

    if (outfit === 'couple_date') {
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 10), metalMat);
      pin.position.set(0.072, 0.155, 0.118);
      chestPivot.add(pin);
    }
  }

  let frontTunicPivot: THREE.Group | null = null;
  if (outfit === 'traditional') {
    const backTunic = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.132 * waistMult,
        0.182 * hipMult,
        0.2,
        16,
        1,
        false,
        Math.PI * 0.55,
        Math.PI * 0.9,
      ),
      outfitMat,
    );
    backTunic.position.set(0, -0.04, 0);
    backTunic.scale.set(1.05, 1, 0.76);
    hipsPivot.add(backTunic);

    frontTunicPivot = new THREE.Group();
    frontTunicPivot.position.set(0, 0.055, 0.02);
    const frontTunic = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.13 * waistMult,
        0.18 * hipMult,
        0.195,
        16,
        1,
        false,
        -Math.PI * 0.45,
        Math.PI * 0.9,
      ),
      outfitMat,
    );
    frontTunic.position.set(0, -0.095, -0.02);
    frontTunic.scale.set(1.05, 1, 0.76);
    frontTunicPivot.add(frontTunic);
    hipsPivot.add(frontTunicPivot);

    const stoleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.085, 0.235, 0.048),
      new THREE.Vector3(-0.072, 0.13, 0.114),
      new THREE.Vector3(-0.05, -0.02, 0.11),
    ]);
    const stole = new THREE.Mesh(new THREE.TubeGeometry(stoleCurve, 12, 0.021, 8, false), metalMat);
    stole.scale.set(1.2, 1, 0.48);
    chestPivot.add(stole);
  }

  if (accessories.has('necklace')) {
    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.048, 0.244, 0.036),
      new THREE.Vector3(-0.028, 0.222, 0.078),
      new THREE.Vector3(0, 0.21, 0.09),
      new THREE.Vector3(0.028, 0.222, 0.078),
      new THREE.Vector3(0.048, 0.244, 0.036),
    ]);
    const chain = new THREE.Mesh(new THREE.TubeGeometry(chainCurve, 18, 0.0024, 6, false), metalMat);
    const pendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.0095, 0), metalMat);
    pendant.scale.set(0.95, 1.25, 0.45);
    pendant.position.set(0, -0.018, 0.002);
    chestPivot.add(chain);
    chestAccessoryPivot.add(pendant);
  }

  // --- 4. SMOOTH ARMS (ZERO PROTRUDING SHOULDER/ELBOW BALLS) + 5-FINGER HANDS ---
  const isOffShoulderSweater = pres === 'female' && outfit === 'sweater';
  const armSleeveMat = outfit === 'tshirt' ? skinMat : outfitMat;
  const forearmSkinOrSleeve = outfit === 'tshirt' || outfit === 'casual' ? skinMat : armSleeveMat;

  const palmGeo = new THREE.SphereGeometry(0.024, 14, 12);
  palmGeo.scale(0.98, 1.32, 0.56);
  palmGeo.translate(0, -0.029, 0);

  const buildArm = (side: -1 | 1) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.rotation.order = 'YXZ';
    shoulderPivot.position.set(side * shoulderHalfWidth, 0.215, 0);

    // Tapered shoulder cap (bare skin for off-shoulder sweater, sleeve blend otherwise — zero popping sphere!)
    const shoulderBlend = new THREE.Mesh(
      new THREE.SphereGeometry(0.0385, 14, 12),
      isOffShoulderSweater ? skinMat : outfit === 'tshirt' ? outfitMat : armSleeveMat,
    );
    shoulderBlend.position.set(-side * 0.012, -0.005, 0);
    shoulderBlend.scale.set(0.84, 0.98, 0.86);
    shoulderPivot.add(shoulderBlend);

    if (outfit === 'tshirt') {
      const shortSleeve = new THREE.Mesh(
        makeTaperedProfileLathe(
          [
            [0.044, -0.095],
            [0.043, -0.04],
            [0.039, 0.0],
          ],
          14,
        ),
        outfitMat,
      );
      shortSleeve.castShadow = true;
      shoulderPivot.add(shortSleeve);
    }

    if (isOffShoulderSweater) {
      // Bare upper shoulder skin transitioning cleanly into cozy dropped off-shoulder knit sleeve cuff
      const bareUpperArm = new THREE.Mesh(
        makeTaperedProfileLathe(
          [
            [0.038, -0.056],
            [0.039, -0.028],
            [0.037, 0.0],
          ],
          14,
        ),
        skinMat,
      );
      bareUpperArm.castShadow = true;
      const sleeveCuffRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.039, 0.011, 8, 18),
        secondaryClothMat,
      );
      sleeveCuffRing.rotation.x = Math.PI / 2;
      sleeveCuffRing.position.set(0, -0.046, 0);
      const lowerKnitUpperArm = new THREE.Mesh(
        makeTaperedProfileLathe(
          [
            [0.032, -upperArmLen + 0.004],
            [0.037, -upperArmLen * 0.55],
            [0.041, -0.044],
          ],
          14,
        ),
        outfitMat,
      );
      lowerKnitUpperArm.castShadow = true;
      shoulderPivot.add(bareUpperArm, sleeveCuffRing, lowerKnitUpperArm);
    } else {
      const upperArm = new THREE.Mesh(
        makeTaperedProfileLathe(
          [
            [0.032, -upperArmLen + 0.004],
            [0.037, -upperArmLen * 0.55],
            [0.04, -0.035],
            [0.038, 0],
          ],
          14,
        ),
        armSleeveMat,
      );
      upperArm.castShadow = true;
      shoulderPivot.add(upperArm);
    }

    // Flush-matched elbow joint
    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.0315, 12, 10), forearmSkinOrSleeve);
    elbowCap.position.set(0, -upperArmLen, 0);
    elbowCap.scale.set(0.96, 0.92, 0.96);
    shoulderPivot.add(elbowCap);

    const forearmPivot = new THREE.Group();
    forearmPivot.rotation.order = 'YXZ';
    forearmPivot.position.set(0, -upperArmLen, 0);
    shoulderPivot.add(forearmPivot);

    const forearm = new THREE.Mesh(
      makeTaperedProfileLathe(
        [
          [0.022, -forearmLen + 0.004],
          [0.028, -forearmLen * 0.45],
          [0.033, -0.035],
          [0.032, 0],
        ],
        14,
      ),
      forearmSkinOrSleeve,
    );
    forearm.castShadow = true;
    forearmPivot.add(forearm);

    if (outfit === 'sweater' || outfit === 'hoodie' || outfit === 'couple_hoodie') {
      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.027, 0.024, 0.026, 12),
        secondaryClothMat,
      );
      cuff.position.set(0, -forearmLen + 0.015, 0);
      forearmPivot.add(cuff);
    }

    const wristPivot = new THREE.Group();
    wristPivot.rotation.order = 'YXZ';
    wristPivot.position.set(0, -forearmLen, 0);
    forearmPivot.add(wristPivot);

    const wristBridge = new THREE.Mesh(new THREE.SphereGeometry(0.0205, 10, 8), skinMat);
    wristBridge.scale.set(1.0, 0.75, 0.72);
    wristPivot.add(wristBridge);

    const palmMesh = new THREE.Mesh(palmGeo, skinMat);
    palmMesh.castShadow = true;
    wristPivot.add(palmMesh);

    const palmCenterNode = new THREE.Object3D();
    palmCenterNode.position.set(0, -0.032, 0);
    wristPivot.add(palmCenterNode);

    // 2-Segment Articulated Thumb
    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-side * 0.022, -0.018, 0.008);
    thumbPivot.rotation.z = side * 0.42;
    thumbPivot.rotation.x = 0.24;
    const thumbSeg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.014, 4, 8), skinMat);
    thumbSeg1.position.set(0, -0.011, 0);
    const thumbDistal = new THREE.Group();
    thumbDistal.position.set(0, -0.02, 0);
    thumbDistal.rotation.x = -0.35;
    const thumbSeg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.011, 4, 8), skinMat);
    thumbSeg2.position.set(0, -0.008, 0);
    thumbDistal.add(thumbSeg2);
    thumbPivot.add(thumbSeg1, thumbDistal);
    wristPivot.add(thumbPivot);

    // 4 Articulated 2-Joint Fingers (Index, Middle, Ring, Little)
    const fingersPivot = new THREE.Group();
    fingersPivot.position.set(0, -0.058, 0);
    const distalFingerPivots: THREE.Group[] = [];
    for (let f = 0; f < 4; f++) {
      const fx = (f - 1.5) * 0.0124;
      const totalLen = f === 1 || f === 2 ? 0.044 : f === 0 ? 0.039 : 0.032;
      const proxLen = totalLen * 0.56;
      const distLen = totalLen * 0.44;

      const fProxGroup = new THREE.Group();
      fProxGroup.position.set(fx, 0, 0);
      fProxGroup.rotation.z = (f - 1.5) * -0.045;
      const proxMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, proxLen * 0.65, 4, 8), skinMat);
      proxMesh.position.set(0, -proxLen * 0.5, 0);

      const fDistGroup = new THREE.Group();
      fDistGroup.position.set(0, -proxLen, 0);
      const distMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, distLen * 0.62, 4, 8), skinMat);
      distMesh.position.set(0, -distLen * 0.5, 0);
      fDistGroup.add(distMesh);
      distalFingerPivots.push(fDistGroup);

      fProxGroup.add(proxMesh, fDistGroup);
      fingersPivot.add(fProxGroup);
    }
    wristPivot.add(fingersPivot);

    // Minimalist round-face wristwatch on left wrist (matching Boy reference)
    if (side === -1 && accessories.has('watch')) {
      const dialTex = createWatchDialTexture();
      disposableTextures.push(dialTex);
      const dialMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: dialTex,
        roughness: 0.14,
        metalness: 0.1,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
      });
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.018, 16), darkDetailMat);
      strap.position.set(0, -forearmLen + 0.028, 0);
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.008, 16), metalMat);
      bezel.rotation.z = Math.PI / 2;
      bezel.position.set(-0.026, -forearmLen + 0.028, 0.008);
      const dialFace = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 16), dialMat);
      dialFace.rotation.y = -Math.PI / 2;
      dialFace.position.set(-0.0306, -forearmLen + 0.028, 0.008);
      forearmPivot.add(strap, bezel, dialFace);
    }

    chestPivot.add(shoulderPivot);
    return {
      shoulderPivot,
      forearmPivot,
      wristPivot,
      fingersPivot,
      distalFingerPivots,
      palm: palmCenterNode,
    };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- 5. NATURAL HUMAN NECK & SEAMLESS SCULPTED HEAD ---
  const neckPivot = new THREE.Group();
  neckPivot.rotation.order = 'YXZ';
  neckPivot.position.set(0, 0.24, 0);
  chestPivot.add(neckPivot);

  const neckGeo = makeTaperedProfileLathe(
    [
      [0.068, -0.028],
      [0.053, 0.014],
      [0.048, 0.046],
      [0.054, 0.08],
    ],
    18,
  );
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.rotation.order = 'YXZ';
  headPivot.position.set(0, 0.052, 0.006);
  neckPivot.add(headPivot);

  const headGeo = buildSculptedHeadGeometry(config.faceShape || 'oval', pres);
  const headMesh = new THREE.Mesh(headGeo, headSkinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Sculpted Ears (Outer Helix + Inner Concha)
  [-1, 1].forEach((side) => {
    const earGroup = new THREE.Group();
    earGroup.position.set(side * 0.098, 0.124, -0.008);
    earGroup.rotation.z = side * -0.1;
    earGroup.rotation.y = side * -0.24;

    const earBody = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 10), skinMat);
    earBody.scale.set(0.38, 1.15, 0.68);

    const helixRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.0155, 0.0044, 6, 14, Math.PI * 1.45),
      skinMat,
    );
    helixRim.rotation.y = Math.PI / 2;
    helixRim.rotation.x = -0.35;
    helixRim.position.set(side * 0.003, 0.002, 0.0);

    earGroup.add(earBody, helixRim);
    headPivot.add(earGroup);

    if (accessories.has('earrings')) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.0025, 8, 20), metalMat);
      hoop.position.set(side * 0.107, 0.09, 0.002);
      hoop.rotation.y = Math.PI / 2 - side * 0.24;
      headPivot.add(hoop);
    }
  });

  // Refined Stylized Human Nose (bridge + rounded tip + subtle nostril wings seated cleanly on face front)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, 0.109, 0.109);
  const noseScale = config.noseStyle === 'button' ? 0.88 : config.noseStyle === 'defined' ? 1.04 : 0.96;
  const noseBridge = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0046 * noseScale, 0.02, 6, 10),
    skinMat,
  );
  noseBridge.position.set(0, 0.007, -0.002);
  noseBridge.rotation.x = -0.22;
  noseBridge.scale.set(0.95, 1, 1.05);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0064 * noseScale, 10, 8), skinMat);
  noseTip.position.set(0, -0.005, 0.0032);
  noseTip.scale.set(1.14, 0.84, 0.95);

  [-1, 1].forEach((side) => {
    const nostrilWing = new THREE.Mesh(new THREE.SphereGeometry(0.0041 * noseScale, 8, 8), skinMat);
    nostrilWing.position.set(side * 0.0056 * noseScale, -0.007, -0.0012);
    noseGroup.add(nostrilWing);
  });

  noseGroup.add(noseBridge, noseTip);
  headPivot.add(noseGroup);

  // Expressive Luminous Animated-Film 3D Almond Eyes + Aligned Eyelids + Tapered Brows
  const buildEye = (side: -1 | 1, isWinkStatic: boolean) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * 0.036, 0.135, 0.097);
    eyeSocket.rotation.y = side * 0.12;

    const eyeRadius = pres === 'female' || config.eyeStyle === 'sparkle' ? 0.0205 : 0.0192;
    const eyeScaleY =
      config.eyeStyle === 'relaxed'
        ? 0.86
        : config.eyeStyle === 'round'
          ? 1.06
          : config.eyeStyle === 'sparkle'
            ? 1.02
            : 0.94;

    // Note: eyeball is rotated -90° around Y so local X becomes +Z (depth) and local Z becomes -X (horizontal width)
    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(eyeRadius, 24, 18), eyeBallMat);
    eyeball.rotation.y = -Math.PI / 2;
    eyeball.scale.set(0.84, eyeScaleY, 1.12);

    const eyeballPivot = new THREE.Group();
    eyeballPivot.add(eyeball);
    eyeSocket.add(eyeballPivot);

    const wFactor = (eyeRadius * 1.12) / 0.0155;
    const hFactor = (eyeRadius * eyeScaleY) / 0.014;
    const dFactor = (eyeRadius * 0.84) / 0.0135;
    const lowerLidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.0145 * wFactor, -0.001, 0.0042 * dFactor),
      new THREE.Vector3(-0.0052 * wFactor, -0.0078 * hFactor, 0.0108 * dFactor),
      new THREE.Vector3(0.0052 * wFactor, -0.0078 * hFactor, 0.0108 * dFactor),
      new THREE.Vector3(0.0145 * wFactor, -0.001, 0.0042 * dFactor),
    ]);
    const lowerLidRim = new THREE.Mesh(new THREE.TubeGeometry(lowerLidCurve, 10, 0.0014, 6, false), skinMat);
    eyeSocket.add(lowerLidRim);

    const upperLidPivot = new THREE.Group();
    const wingOut = pres === 'female' ? 0.0046 * side : 0.0018 * side;
    const wingLift = pres === 'female' ? 0.0026 : 0.0006;

    // Permanent sculpted upper eyelash frame hugging open eye contour (never disappears inside skull)
    const upperArchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.0155 * wFactor + (side === -1 ? wingOut : 0), -0.0005 + (side === -1 ? wingLift : 0), 0.0048 * dFactor),
      new THREE.Vector3(-0.0058 * wFactor, 0.0088 * hFactor, 0.0118 * dFactor),
      new THREE.Vector3(0.0058 * wFactor, 0.0088 * hFactor, 0.0118 * dFactor),
      new THREE.Vector3(0.0155 * wFactor + (side === 1 ? wingOut : 0), -0.0005 + (side === 1 ? wingLift : 0), 0.0048 * dFactor),
    ]);
    const lashRim = new THREE.Mesh(
      new THREE.TubeGeometry(upperArchCurve, 14, pres === 'female' ? 0.0022 : 0.0017, 6, false),
      darkDetailMat,
    );
    eyeSocket.add(lashRim);

    if (pres === 'female') {
      const lashWingCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.0145 * wFactor, 0.002, 0.0055 * dFactor),
        new THREE.Vector3(side * (0.0155 * wFactor + 0.0038), 0.0048, 0.0042 * dFactor),
      ]);
      const lashWing = new THREE.Mesh(
        new THREE.TubeGeometry(lashWingCurve, 6, 0.0015, 5, false),
        darkDetailMat,
      );
      eyeSocket.add(lashWing);
    }

    const lidHood = new THREE.Mesh(
      new THREE.SphereGeometry(eyeRadius + 0.0009, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      skinMat,
    );
    // Unrotated lidHood scales match rotated eyeball axes (X=width 1.13, Y=eyeScaleY, Z=depth 0.85)
    lidHood.scale.set(1.13, eyeScaleY, 0.85);
    const blinkLash = new THREE.Mesh(
      new THREE.TubeGeometry(upperArchCurve, 12, 0.0015, 5, false),
      darkDetailMat,
    );
    blinkLash.rotation.x = 0.62;
    upperLidPivot.add(lidHood, blinkLash);
    upperLidPivot.rotation.x = isWinkStatic ? 0.26 : -0.58;
    eyeSocket.add(upperLidPivot);

    const browThickness =
      config.eyebrowStyle === 'thick'
        ? 0.0046
        : config.eyebrowStyle === 'soft'
          ? 0.0028
          : pres === 'male'
            ? 0.0042
            : 0.0029;
    const archH = config.eyebrowStyle === 'arched' ? 0.0052 : config.eyebrowStyle === 'soft' ? 0.0034 : 0.004;
    const browGeo = createTaperedBrowGeometry(
      [
        [side * 0.015, 0.166, 0.106],
        [side * 0.0285, 0.17 + archH * 0.65, 0.105],
        [side * 0.0425, 0.171 + archH, 0.1],
        [side * 0.058, 0.165, 0.09],
      ],
      browThickness,
    );
    const brow = new THREE.Mesh(browGeo, hairMat);

    headPivot.add(eyeSocket, brow);
    return { eyeballPivot, upperLidPivot, lowerLidRim, lashRim, brow };
  };

  const leftEye = buildEye(-1, false);
  const rightEye = buildEye(1, config.expression === 'wink');

  // Curved 3D Sculpted Lips seated cleanly on sculpted lip plane (z = 0.101)
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, 0.071, 0.101);
  const mStyle = config.mouthStyle || 'smile';
  const mouthHalfW = mStyle === 'grin' ? 0.024 : mStyle === 'calm' ? 0.0175 : 0.021;
  const cornerLift = config.expression === 'chill' || mStyle === 'calm' ? 0.0008 : 0.0042;

  const upperLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-mouthHalfW, cornerLift, -0.0065),
    new THREE.Vector3(-mouthHalfW * 0.42, 0.0033, 0.0014),
    new THREE.Vector3(0, 0.0018, 0.0028),
    new THREE.Vector3(mouthHalfW * 0.42, 0.0033, 0.0014),
    new THREE.Vector3(mouthHalfW, cornerLift, -0.0065),
  ]);
  const upperLip = new THREE.Mesh(new THREE.TubeGeometry(upperLipCurve, 14, 0.0029, 6, false), lipMat);

  const lowerLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-mouthHalfW * 0.88, cornerLift - 0.0012, -0.0055),
    new THREE.Vector3(-mouthHalfW * 0.35, -0.0037, 0.0018),
    new THREE.Vector3(0, -0.0045, 0.0026),
    new THREE.Vector3(mouthHalfW * 0.35, -0.0037, 0.0018),
    new THREE.Vector3(mouthHalfW * 0.88, cornerLift - 0.0012, -0.0055),
  ]);
  const lowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerLipCurve, 14, 0.0035, 6, false), lipMat);

  const teethHint = new THREE.Mesh(new THREE.BoxGeometry(mouthHalfW * 1.08, 0.0038, 0.0028), teethMat);
  teethHint.position.set(0, -0.0005, 0.0004);
  teethHint.visible = config.expression === 'happy' || mStyle === 'grin';

  mouthGroup.add(upperLip, lowerLip, teethHint);
  headPivot.add(mouthGroup);

  if (config.faceDetail === 'beard') {
    const beardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.079, 0.106, 0.026),
      new THREE.Vector3(-0.052, 0.04, 0.074),
      new THREE.Vector3(0, 0.026, 0.086),
      new THREE.Vector3(0.052, 0.04, 0.074),
      new THREE.Vector3(0.079, 0.106, 0.026),
    ]);
    const beardStrip = new THREE.Mesh(new THREE.TubeGeometry(beardCurve, 18, 0.013, 8, false), hairMat);
    const mustacheCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.026, 0.078, 0.097),
      new THREE.Vector3(0, 0.081, 0.107),
      new THREE.Vector3(0.026, 0.078, 0.097),
    ]);
    const mustache = new THREE.Mesh(new THREE.TubeGeometry(mustacheCurve, 10, 0.0042, 6, false), hairMat);
    headPivot.add(beardStrip, mustache);
  }

  // --- 6. VOLUMINOUS LAYERED STYLIZED 3D HAIR (Animated-Film Locks + Highlights) ---
  const hairGroup = new THREE.Group();
  headPivot.add(hairGroup);
  const hairBackPivot = new THREE.Group();
  hairBackPivot.position.set(0, 0.18, -0.042);
  hairGroup.add(hairBackPivot);

  const hs = config.hairStyle;
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
  );
  hairCap.position.set(0, 0.152, -0.014);
  hairCap.scale.set(0.95 * (config.faceShape === 'round' ? 1.04 : 0.99), 1.04, 0.99);
  hairCap.rotation.x = -0.32;
  hairCap.castShadow = true;
  hairGroup.add(hairCap);

  // Sculpted nape base
  hairGroup.add(
    makeHairLockTube([[0, 0.19, -0.098], [0, 0.125, -0.106], [0, 0.075, -0.09]], 0.052, hairMat, 0.58, 0.7),
  );

  // Temple sideburn tufts framing hairline naturally
  [-1, 1].forEach((side) => {
    hairGroup.add(
      makeHairLockTube(
        [
          [side * 0.082, 0.192, 0.042],
          [side * 0.094, 0.156, 0.028],
          [side * 0.092, 0.126, 0.018],
        ],
        0.015,
        hairMat,
        0.8,
        0.4,
      ),
    );
  });

  if (hs === 'short') {
    hairGroup.add(
      makeHairLockTube([[0, 0.256, -0.024], [0.022, 0.246, 0.044], [0.054, 0.208, 0.088]], 0.029, hairHighlightMat),
      makeHairLockTube([[-0.038, 0.252, -0.012], [-0.018, 0.24, 0.052], [0.014, 0.21, 0.092]], 0.028, hairMat),
      makeHairLockTube([[0.05, 0.242, -0.024], [0.074, 0.216, 0.026], [0.086, 0.18, 0.054]], 0.023, hairMat),
    );
  } else if (hs === 'side_part') {
    // Rich voluminous Boy tousled layered side-part waves with subtle front lift & temple sweeps
    hairGroup.add(
      makeHairLockTube([[-0.054, 0.268, -0.008], [0.006, 0.264, 0.058], [0.072, 0.212, 0.086]], 0.034, hairHighlightMat, 0.76, 0.35),
      makeHairLockTube([[-0.018, 0.272, -0.03], [0.036, 0.26, 0.042], [0.09, 0.212, 0.062]], 0.031, hairMat, 0.74, 0.35),
      makeHairLockTube([[-0.072, 0.252, 0.012], [-0.032, 0.236, 0.082], [0.012, 0.194, 0.106]], 0.025, hairHighlightMat, 0.72, 0.28),
      makeHairLockTube([[-0.026, 0.258, 0.034], [0.014, 0.228, 0.096], [0.042, 0.188, 0.102]], 0.023, hairMat, 0.72, 0.28),
      makeHairLockTube([[0.022, 0.248, 0.054], [0.054, 0.21, 0.094], [0.084, 0.182, 0.078]], 0.022, hairHighlightMat, 0.72, 0.3),
      makeHairLockTube([[-0.062, 0.236, 0.032], [-0.09, 0.194, 0.05], [-0.098, 0.148, 0.024]], 0.024, hairMat, 0.76, 0.4),
      makeHairLockTube([[0.064, 0.234, 0.002], [0.094, 0.19, 0.028], [0.098, 0.144, 0.01]], 0.023, hairMat, 0.76, 0.4),
      makeHairLockTube([[-0.042, 0.254, -0.055], [-0.084, 0.218, -0.045], [-0.102, 0.155, -0.036]], 0.026, hairMat, 0.7, 0.45),
      makeHairLockTube([[0.042, 0.254, -0.055], [0.084, 0.218, -0.045], [0.102, 0.155, -0.036]], 0.026, hairMat, 0.7, 0.45),
    );
  } else if (hs === 'fade' || hs === 'undercut') {
    for (let i = -2; i <= 2; i++) {
      const lx = i * 0.026;
      const forwardDrop = hs === 'undercut' ? 0.202 : 0.224;
      hairGroup.add(
        makeHairLockTube(
          [
            [lx * 0.85, 0.254, -0.046],
            [lx, 0.268, 0.018],
            [lx * 1.05, forwardDrop, 0.084],
          ],
          0.025,
          i % 2 === 0 ? hairHighlightMat : hairMat,
          0.84,
        ),
      );
    }
  } else if (hs === 'spiky') {
    for (let i = 0; i < 6; i++) {
      const sx = ((i % 3) - 1) * 0.042;
      const sz = i < 3 ? 0.046 : -0.024;
      hairGroup.add(
        makeHairLockTube(
          [
            [sx * 0.5, 0.24, sz * 0.5],
            [sx, 0.285, sz * 1.1],
            [sx * 1.15, 0.308, sz * 1.3],
          ],
          0.02,
          i % 2 === 0 ? hairHighlightMat : hairMat,
          0.75,
          0.18,
        ),
      );
    }
  } else if (hs === 'messy') {
    for (let i = 0; i < 7; i++) {
      const lx = (i - 3) * 0.024;
      hairGroup.add(
        makeHairLockTube(
          [
            [lx * 0.7, 0.258, -0.012],
            [lx, 0.236, 0.058],
            [lx * 1.15, 0.194, 0.092],
          ],
          0.024,
          i % 2 === 0 ? hairHighlightMat : hairMat,
          0.74,
          0.26,
        ),
      );
    }
  } else if (hs === 'bob' || hs === 'medium' || hs === 'layered') {
    const dropY = hs === 'bob' ? 0.055 : hs === 'medium' ? 0.026 : -0.018;
    [-1, 1].forEach((side) => {
      hairGroup.add(
        makeHairLockTube(
          [
            [side * 0.042, 0.244, 0.0],
            [side * 0.108, 0.17, 0.026],
            [side * 0.102, dropY + 0.018, 0.014],
          ],
          0.032,
          hairHighlightMat,
        ),
      );
      hairBackPivot.add(
        makeHairLockTube(
          [
            [side * 0.036, 0.04, -0.006],
            [side * 0.09, -0.046, -0.026],
            [side * 0.082, dropY - 0.185, -0.03],
          ],
          0.039,
          hairMat,
        ),
      );
    });
    hairBackPivot.add(
      makeHairLockTube([[0, 0.04, -0.036], [0, -0.052, -0.068], [0, dropY - 0.185, -0.056]], 0.056, hairMat, 0.58),
    );
  } else if (hs === 'long' || hs === 'straight') {
    [-1, 1].forEach((side) => {
      hairGroup.add(
        makeHairLockTube(
          [
            [side * 0.042, 0.244, 0.006],
            [side * 0.108, 0.164, 0.026],
            [side * 0.102, -0.04, 0.018],
          ],
          0.029,
          hairHighlightMat,
        ),
      );
      hairBackPivot.add(
        makeHairLockTube(
          [
            [side * 0.04, 0.035, -0.018],
            [side * 0.09, -0.082, -0.05],
            [side * 0.082, -0.258, -0.052],
          ],
          0.042,
          hairMat,
          0.65,
        ),
      );
    });
    hairBackPivot.add(
      makeHairLockTube([[0, 0.035, -0.04], [0, -0.092, -0.072], [0, -0.268, -0.064]], 0.064, hairMat, 0.55),
    );
  } else if (hs === 'wavy') {
    // Rich animated-film Girl long cascading chestnut waves: center-parted crown volume + framing S-waves + shoulder locks + back curtain
    [-1, 1].forEach((side) => {
      const crownMound = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), hairMat);
      crownMound.position.set(side * 0.04, 0.228, 0.006);
      crownMound.scale.set(1.05, 0.72, 1.38);
      crownMound.rotation.z = side * -0.18;
      hairGroup.add(crownMound);

      hairGroup.add(
        makeHairLockTube(
          [
            [side * 0.012, 0.264, 0.014],
            [side * 0.088, 0.232, 0.038],
            [side * 0.118, 0.142, 0.014],
            [side * 0.11, 0.038, 0.038],
          ],
          0.035,
          hairMat,
          0.74,
          0.42,
        ),
      );
      hairGroup.add(
        makeHairLockTube(
          [
            [side * 0.024, 0.248, 0.056],
            [side * 0.088, 0.184, 0.07],
            [side * 0.102, 0.094, 0.064],
            [side * 0.09, -0.012, 0.092],
            [side * 0.106, -0.116, 0.078],
          ],
          0.029,
          hairHighlightMat,
          0.7,
          0.32,
        ),
      );
      hairBackPivot.add(
        makeHairLockTube(
          [
            [side * 0.048, 0.036, -0.014],
            [side * 0.11, -0.048, -0.03],
            [side * 0.1, -0.145, -0.012],
            [side * 0.114, -0.248, -0.028],
          ],
          0.048,
          hairMat,
          0.66,
          0.44,
        ),
      );
    });
    hairBackPivot.add(
      makeHairLockTube([[0, 0.036, -0.038], [0.014, -0.075, -0.07], [-0.012, -0.172, -0.056], [0, -0.264, -0.064]], 0.066, hairMat, 0.56, 0.52),
    );
  } else if (hs === 'curly') {
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const rx = Math.cos(ang) * 0.092;
      const rz = Math.sin(ang) * 0.084 - 0.014;
      hairGroup.add(
        makeHairLockTube(
          [
            [rx * 0.6, 0.244, rz * 0.6],
            [rx * 1.06, 0.196, rz * 1.06],
            [rx, 0.135, rz],
          ],
          0.034,
          i % 2 === 0 ? hairHighlightMat : hairMat,
        ),
      );
    }
  } else if (hs === 'ponytail') {
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.007, 6, 14), outfitMat);
    tie.position.set(0, 0.006, -0.068);
    tie.rotation.x = Math.PI * 0.35;
    hairBackPivot.add(
      tie,
      makeHairLockTube([[0, 0.006, -0.07], [0, -0.052, -0.114], [0, -0.168, -0.098]], 0.037, hairHighlightMat, 0.78),
    );
  } else if (hs === 'bun') {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.019, 10, 18), hairMat);
    coil.position.set(0, 0.258, -0.052);
    coil.rotation.x = Math.PI * 0.38;
    const crownCore = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), hairHighlightMat);
    crownCore.position.set(0, 0.26, -0.052);
    hairGroup.add(coil, crownCore);
  } else if (hs === 'braids') {
    [-1, 1].forEach((side) => {
      hairGroup.add(
        makeHairLockTube(
          [
            [side * 0.052, 0.228, -0.018],
            [side * 0.102, 0.146, 0.01],
            [side * 0.095, 0.03, 0.018],
            [side * 0.088, -0.046, 0.014],
          ],
          0.023,
          hairHighlightMat,
        ),
      );
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.005, 6, 12), outfitMat);
      tie.position.set(side * 0.09, -0.026, 0.016);
      tie.rotation.x = Math.PI / 2;
      hairGroup.add(tie);
    });
  }

  if (accessories.has('hair_clip')) {
    const clip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.028, 4, 8), metalMat);
    clip.position.set(0.074, 0.204, 0.058);
    clip.rotation.z = -0.55;
    hairGroup.add(clip);
  }

  // --- 7. HEAD & FACE ACCESSORIES ---
  if (accessories.has('glasses') || accessories.has('sunglasses')) {
    const isSun = accessories.has('sunglasses');
    const rimMat = isSun ? darkDetailMat : metalMat;
    const rimGeo = new THREE.TorusGeometry(0.0235, 0.003, 8, 20);
    const lRim = new THREE.Mesh(rimGeo, rimMat);
    lRim.position.set(-0.0355, 0.135, 0.112);
    const rRim = new THREE.Mesh(rimGeo, rimMat);
    rRim.position.set(0.0355, 0.135, 0.112);
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.0022, 0.022, 4, 8), rimMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.137, 0.113);
    headPivot.add(lRim, rRim, bridge);

    if (isSun) {
      const lensMat = new THREE.MeshStandardMaterial({
        color: 0x0b0b12,
        roughness: 0.12,
        metalness: 0.5,
      });
      const lensGeo = new THREE.CircleGeometry(0.021, 16);
      const lLens = new THREE.Mesh(lensGeo, lensMat);
      lLens.position.set(-0.0355, 0.135, 0.113);
      const rLens = new THREE.Mesh(lensGeo, lensMat);
      rLens.position.set(0.0355, 0.135, 0.113);
      headPivot.add(lLens, rLens);
    }
  }

  if (accessories.has('headphones')) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.009, 8, 24, Math.PI), darkDetailMat);
    band.position.set(0, 0.156, -0.005);
    const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.024, 16), outfitMat);
    cupL.rotation.z = Math.PI / 2;
    cupL.position.set(-0.112, 0.124, -0.005);
    const cupR = cupL.clone();
    cupR.position.set(0.112, 0.124, -0.005);
    headPivot.add(band, cupL, cupR);
  }

  if (accessories.has('beanie')) {
    const beanie = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.43),
      outfitMat,
    );
    beanie.position.set(0, 0.172, -0.012);
    beanie.rotation.x = -0.16;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.014, 8, 22), secondaryClothMat);
    cuff.rotation.x = Math.PI / 2 - 0.16;
    cuff.position.set(0, 0.184, -0.01);
    headPivot.add(beanie, cuff);
  }

  if (accessories.has('cap')) {
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.117, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.42),
      secondaryClothMat,
    );
    capDome.position.set(0, 0.174, -0.012);
    capDome.rotation.x = -0.16;
    capDome.scale.set(0.96, 0.96, 1.0);
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.098, 0.11, 0.011, 18, 1, false, -Math.PI * 0.34, Math.PI * 0.68),
      secondaryClothMat,
    );
    brim.position.set(0, 0.19, 0.068);
    brim.rotation.x = 0.04;
    headPivot.add(capDome, brim);
  }

  if (accessories.has('crown')) {
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.056, 6), metalMat);
    crown.position.set(0, 0.28, -0.005);
    headPivot.add(crown);
  }

  // --- 8. STATE MACHINE, ARM IK, & LOWER-BODY SEAT/FOOT/TOE IK ---
  const legDims: LegIKDimensions = {
    hipHalfWidth,
    hipLocalY: 0,
    hipLocalZ: 0,
    thighLen,
    shinLen,
    thighRadius,
    ankleHeight,
    toeLength,
    torsoBackDepth: 0.115,
    rootScale: baseScale,
  };

  const rigDims: RigDimensions = {
    shoulderHalfWidth,
    shoulderY: 0.215,
    upperArmLen,
    forearmLen: forearmLen + palmCenterLen,
    headY: 0.422,
    headSafeRadius: 0.166,
    torsoRadiusX: shoulderHalfWidth + 0.028,
    torsoRadiusZ: 0.132,
    hipHalfWidth,
    seatedLapMinY: -0.112,
    baseScale,
  };

  const stateMachine = new AvatarActionStateMachine(isSlotB);
  const poseSample: RigPoseSample = createEmptyPoseSample();
  const lShoulderQuat = new THREE.Quaternion();
  const rShoulderQuat = new THREE.Quaternion();
  const seatingSol: SeatingSolution = {
    pelvisWorldPos: new THREE.Vector3(),
    leftFootTargetWorld: new THREE.Vector3(),
    rightFootTargetWorld: new THREE.Vector3(),
    leftKneeWorld: new THREE.Vector3(),
    rightKneeWorld: new THREE.Vector3(),
    leftHipRotX: -Math.PI * 0.48,
    leftHipRotZ: -0.05,
    leftKneeRotX: Math.PI * 0.5,
    leftAnkleRotX: -0.02,
    leftToeRotX: 0,
    rightHipRotX: -Math.PI * 0.48,
    rightHipRotZ: 0.05,
    rightKneeRotX: Math.PI * 0.5,
    rightAnkleRotX: -0.02,
    rightToeRotX: 0,
    seatedSpineRecline: -0.055,
  };

  const defaultPartnerWorld = new THREE.Vector3(isSlotB ? -0.55 : 0.55, 0, -0.078);
  const defaultHighFiveWorld = new THREE.Vector3(0, 1.05, 0.22);
  const runtimeCtx: AvatarRuntimeContext = {
    pose: 'sit',
    mode: 'hangout',
    isSlotB,
    lookAtPartner: 0,
    musicPlaying: false,
    partnerPresent: false,
    partnerWorldPos: defaultPartnerWorld,
    partnerScale: 1,
    coordinatedPartnerAction: false,
    highFiveWorldTarget: defaultHighFiveWorld,
    hasWorldFurniture: false,
  };

  let blinkCooldown = 3.0 + Math.random() * 4.0 + (isSlotB ? 1.2 : 0);
  let blinkProgress = 1;
  let pendingDoubleBlink = false;
  let lastPreviewAction: AvatarActionType = 'idle';

  // Second-Order Spring-Damper Physics for Hair, Chest Accessories (Drawstrings/Necklace), & Pelvis Seat/Landing Cushion
  const hairSpringX = { pos: 0, vel: 0 };
  const hairSpringZ = { pos: 0, vel: 0 };
  const accSpringX = { pos: 0, vel: 0 };
  const accSpringZ = { pos: 0, vel: 0 };
  const pelvisCushionSpring = { pos: 0, vel: 0 };
  let prevHeadRotX = 0;
  let prevHeadRotZ = 0;
  let prevPoseWasStanding = false;
  let hasInitializedPose = false;

  const stepSpring = (
    sp: { pos: number; vel: number },
    target: number,
    stiffness: number,
    damping: number,
    dt: number,
    impulse = 0,
  ) => {
    const safeDt = Math.min(dt, 0.045);
    const force = -stiffness * (sp.pos - target) - damping * sp.vel + impulse;
    sp.vel += force * safeDt;
    sp.pos += sp.vel * safeDt;
    return sp.pos;
  };

  const applyLowerBodySolution = (
    sol: SeatingSolution,
    instant: boolean,
    pelvisBounceY: number,
    dt: number,
  ) => {
    root.position.x = instant
      ? sol.pelvisWorldPos.x
      : THREE.MathUtils.damp(root.position.x, sol.pelvisWorldPos.x, 9, dt);
    root.position.z = instant
      ? sol.pelvisWorldPos.z
      : THREE.MathUtils.damp(root.position.z, sol.pelvisWorldPos.z, 9, dt);

    const targetPelvisLocalY = (sol.pelvisWorldPos.y + pelvisBounceY) / baseScale;
    if (instant) {
      hipsPivot.position.y = targetPelvisLocalY;
      leftLeg.hipPivot.rotation.x = sol.leftHipRotX;
      leftLeg.hipPivot.rotation.z = sol.leftHipRotZ;
      leftLeg.kneePivot.rotation.x = sol.leftKneeRotX;
      leftLeg.anklePivot.rotation.x = sol.leftAnkleRotX;
      leftLeg.toePivot.rotation.x = sol.leftToeRotX;

      rightLeg.hipPivot.rotation.x = sol.rightHipRotX;
      rightLeg.hipPivot.rotation.z = sol.rightHipRotZ;
      rightLeg.kneePivot.rotation.x = sol.rightKneeRotX;
      rightLeg.anklePivot.rotation.x = sol.rightAnkleRotX;
      rightLeg.toePivot.rotation.x = sol.rightToeRotX;

      spinePivot.rotation.x = sol.seatedSpineRecline;
    } else {
      hipsPivot.position.y = THREE.MathUtils.damp(hipsPivot.position.y, targetPelvisLocalY, 10, dt);
      leftLeg.hipPivot.rotation.x = THREE.MathUtils.damp(leftLeg.hipPivot.rotation.x, sol.leftHipRotX, 11, dt);
      leftLeg.hipPivot.rotation.z = THREE.MathUtils.damp(leftLeg.hipPivot.rotation.z, sol.leftHipRotZ, 11, dt);
      leftLeg.kneePivot.rotation.x = THREE.MathUtils.damp(leftLeg.kneePivot.rotation.x, sol.leftKneeRotX, 11, dt);
      leftLeg.anklePivot.rotation.x = THREE.MathUtils.damp(
        leftLeg.anklePivot.rotation.x,
        sol.leftAnkleRotX,
        11,
        dt,
      );
      leftLeg.toePivot.rotation.x = THREE.MathUtils.damp(leftLeg.toePivot.rotation.x, sol.leftToeRotX, 12, dt);

      rightLeg.hipPivot.rotation.x = THREE.MathUtils.damp(rightLeg.hipPivot.rotation.x, sol.rightHipRotX, 11, dt);
      rightLeg.hipPivot.rotation.z = THREE.MathUtils.damp(rightLeg.hipPivot.rotation.z, sol.rightHipRotZ, 11, dt);
      rightLeg.kneePivot.rotation.x = THREE.MathUtils.damp(rightLeg.kneePivot.rotation.x, sol.rightKneeRotX, 11, dt);
      rightLeg.anklePivot.rotation.x = THREE.MathUtils.damp(
        rightLeg.anklePivot.rotation.x,
        sol.rightAnkleRotX,
        11,
        dt,
      );
      rightLeg.toePivot.rotation.x = THREE.MathUtils.damp(rightLeg.toePivot.rotation.x, sol.rightToeRotX, 12, dt);
    }

    if (frontTunicPivot) {
      const avgHipX = (leftLeg.hipPivot.rotation.x + rightLeg.hipPivot.rotation.x) * 0.5;
      frontTunicPivot.rotation.x = THREE.MathUtils.clamp(avgHipX * 0.58, -0.95, 0.05);
    }
  };

  const prevalidateSeatingPose = (
    seatAnchor: SeatAnchor,
    seatXOverride?: number | null,
    yaw?: number,
  ) => {
    const finalYaw = yaw ?? seatAnchor.defaultYaw;
    root.rotation.y = finalYaw;
    solveFullLowerBodyIK(
      seatAnchor,
      legDims,
      false,
      0,
      0,
      0,
      seatXOverride ?? null,
      finalYaw,
      seatingSol,
    );
    applyLowerBodySolution(seatingSol, true, 0, 0.016);
    root.updateMatrixWorld(true);
  };

  const applyFacialExpression = (mood: AvatarMoodExpression, blinkWeight: number, dt: number) => {
    let openLidRotX = -0.58;
    if (mood === 'affectionate' || config.expression === 'chill') openLidRotX = -0.46;
    else if (mood === 'joyful') openLidRotX = -0.54;
    else if (mood === 'surprise') openLidRotX = -0.68;

    const closedLidRotX = 0.26;
    const targetLidRotX = THREE.MathUtils.lerp(openLidRotX, closedLidRotX, blinkWeight);

    leftEye.upperLidPivot.rotation.x = THREE.MathUtils.damp(
      leftEye.upperLidPivot.rotation.x,
      targetLidRotX,
      36,
      dt,
    );
    leftEye.lowerLidRim.position.y = THREE.MathUtils.damp(
      leftEye.lowerLidRim.position.y,
      blinkWeight * 0.0018,
      30,
      dt,
    );
    if (config.expression === 'wink') {
      rightEye.upperLidPivot.rotation.x = closedLidRotX;
    } else {
      rightEye.upperLidPivot.rotation.x = THREE.MathUtils.damp(
        rightEye.upperLidPivot.rotation.x,
        targetLidRotX,
        36,
        dt,
      );
      rightEye.lowerLidRim.position.y = THREE.MathUtils.damp(
        rightEye.lowerLidRim.position.y,
        blinkWeight * 0.0018,
        30,
        dt,
      );
    }

    const clampedYaw = THREE.MathUtils.clamp(poseSample.eyeLookYaw, -0.32, 0.32);
    const clampedPitch = THREE.MathUtils.clamp(poseSample.eyeLookPitch, -0.18, 0.18);
    leftEye.eyeballPivot.rotation.y = THREE.MathUtils.damp(leftEye.eyeballPivot.rotation.y, clampedYaw, 14, dt);
    leftEye.eyeballPivot.rotation.x = THREE.MathUtils.damp(leftEye.eyeballPivot.rotation.x, clampedPitch, 14, dt);
    rightEye.eyeballPivot.rotation.y = THREE.MathUtils.damp(rightEye.eyeballPivot.rotation.y, clampedYaw, 14, dt);
    rightEye.eyeballPivot.rotation.x = THREE.MathUtils.damp(rightEye.eyeballPivot.rotation.x, clampedPitch, 14, dt);

    const browOffset = mood === 'joyful' || mood === 'surprise' ? 0.004 : mood === 'affectionate' ? 0.002 : 0;
    leftEye.brow.position.y = THREE.MathUtils.damp(leftEye.brow.position.y, browOffset, 10, dt);
    rightEye.brow.position.y = THREE.MathUtils.damp(rightEye.brow.position.y, browOffset, 10, dt);

    const lipSmileScaleX = mood === 'joyful' ? 1.12 : mood === 'smile' || mood === 'affectionate' ? 1.06 : 1.0;
    mouthGroup.scale.x = THREE.MathUtils.damp(mouthGroup.scale.x, lipSmileScaleX, 10, dt);
    teethHint.visible = mood === 'joyful' || config.expression === 'happy' || config.mouthStyle === 'grin';
  };

  const update = (elapsed: number, dt: number, state: AvatarAnimState) => {
    const t = elapsed + (isSlotB ? 1.85 : 0.35);

    if (!state.managedByStateMachine) {
      if (state.action === 'dance' && state.actionProgress > 0) {
        stateMachine.setDancingLoop(true);
      } else {
        stateMachine.setDancingLoop(false);
        if (state.action !== lastPreviewAction && state.action !== 'idle') {
          stateMachine.trigger(state.action);
        }
      }
      lastPreviewAction = state.action;
    }

    const activeAction = stateMachine.currentAction;
    const isStanding = state.pose === 'stand' || activeAction === 'stand';

    // Detect Stand -> Sit transition for realistic soft sofa cushion compression recoil (skip frame-0 snap)
    if (!hasInitializedPose) {
      prevPoseWasStanding = isStanding;
      hasInitializedPose = true;
    } else if (prevPoseWasStanding && !isStanding) {
      pelvisCushionSpring.vel = -0.28;
    } else if (!prevPoseWasStanding && isStanding) {
      pelvisCushionSpring.vel = 0.22;
    }
    prevPoseWasStanding = isStanding;

    runtimeCtx.pose = state.pose;
    runtimeCtx.mode = state.mode;
    runtimeCtx.isSlotB = state.isSlotB;
    runtimeCtx.lookAtPartner = state.lookAtPartner;
    runtimeCtx.musicPlaying = state.musicPlaying;
    runtimeCtx.partnerPresent = Boolean(state.partnerPresent);
    runtimeCtx.partnerWorldPos = state.partnerWorldPos || defaultPartnerWorld;
    runtimeCtx.partnerHeadWorldPos = state.partnerHeadWorldPos;
    runtimeCtx.partnerChestWorldPos = state.partnerChestWorldPos;
    runtimeCtx.partnerScale = state.partnerScale || 1;
    runtimeCtx.coordinatedPartnerAction = Boolean(state.coordinatedPartnerAction);
    runtimeCtx.highFiveWorldTarget = state.highFiveWorldTarget || defaultHighFiveWorld;
    runtimeCtx.hasWorldFurniture = Boolean(state.seatAnchor);

    chestPivot.updateWorldMatrix(true, false);
    stateMachine.step(elapsed, dt, rigDims, runtimeCtx, chestPivot, poseSample);

    const seatAnchor = state.seatAnchor || DEFAULT_STAGE_SEAT;
    const desiredYaw =
      state.targetYaw ?? (state.seatAnchor ? state.seatAnchor.defaultYaw : root.rotation.y);
    root.rotation.y = THREE.MathUtils.damp(root.rotation.y, desiredYaw, 8, dt);

    const cushionBounce = THREE.MathUtils.clamp(
      stepSpring(pelvisCushionSpring, 0, 145, 13.5, dt),
      -0.032,
      0.032,
    );

    if (state.seatAnchor) {
      solveFullLowerBodyIK(
        seatAnchor,
        legDims,
        isStanding,
        poseSample.pelvisOffsetY,
        poseSample.danceFootLiftL,
        poseSample.danceFootLiftR,
        state.seatXOverride ?? null,
        root.rotation.y,
        seatingSol,
      );
      applyLowerBodySolution(seatingSol, false, cushionBounce, dt);
    } else {
      solveFullLowerBodyIK(
        DEFAULT_STAGE_SEAT,
        legDims,
        isStanding,
        poseSample.pelvisOffsetY,
        poseSample.danceFootLiftL,
        poseSample.danceFootLiftR,
        0,
        root.rotation.y,
        seatingSol,
      );
      const stagePelvisY = isStanding
        ? (ankleHeight + shinLen + thighLen - 0.016) * baseScale + poseSample.pelvisOffsetY
        : (0.35 + thighRadius) * baseScale;
      seatingSol.pelvisWorldPos.set(0, stagePelvisY, 0);
      applyLowerBodySolution(seatingSol, false, cushionBounce, dt);
    }

    const breathScale = 1 + poseSample.breathFactor * 0.016;
    chestMesh.scale.set(1.05 * breathScale, 1, 0.72 * (1 + poseSample.breathFactor * 0.02));

    spinePivot.rotation.x = THREE.MathUtils.damp(spinePivot.rotation.x, poseSample.spineRot.x, 12, dt);
    spinePivot.rotation.y = THREE.MathUtils.damp(spinePivot.rotation.y, poseSample.spineRot.y, 12, dt);
    spinePivot.rotation.z = THREE.MathUtils.damp(spinePivot.rotation.z, poseSample.spineRot.z, 12, dt);

    chestPivot.rotation.x = THREE.MathUtils.damp(chestPivot.rotation.x, poseSample.chestRot.x, 12, dt);
    chestPivot.rotation.y = THREE.MathUtils.damp(chestPivot.rotation.y, poseSample.chestRot.y, 12, dt);
    chestPivot.rotation.z = THREE.MathUtils.damp(chestPivot.rotation.z, poseSample.chestRot.z, 12, dt);

    neckPivot.rotation.x = THREE.MathUtils.damp(neckPivot.rotation.x, poseSample.neckRot.x, 12, dt);
    neckPivot.rotation.y = THREE.MathUtils.damp(neckPivot.rotation.y, poseSample.neckRot.y, 12, dt);
    neckPivot.rotation.z = THREE.MathUtils.damp(neckPivot.rotation.z, poseSample.neckRot.z, 12, dt);

    headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, poseSample.headRot.x, 11, dt);
    headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, poseSample.headRot.y, 11, dt);
    headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, poseSample.headRot.z, 11, dt);

    // Second-order spring physics for hair drape (driven by head angular velocity + gravity + backrest clamp)
    const safeDt = Math.max(0.004, Math.min(dt, 0.045));
    const headVelX = (headPivot.rotation.x - prevHeadRotX) / safeDt;
    const headVelZ = (headPivot.rotation.z - prevHeadRotZ) / safeDt;
    prevHeadRotX = headPivot.rotation.x;
    prevHeadRotZ = headPivot.rotation.z;

    const hairTargetX = THREE.MathUtils.clamp(
      -headPivot.rotation.x * 0.34 + Math.max(0, poseSample.breathFactor) * 0.015 + Math.sin(t * 1.1) * 0.01,
      !isStanding && state.seatAnchor ? -0.04 : -0.14,
      0.16,
    );
    const hairTargetZ = THREE.MathUtils.clamp(
      -headPivot.rotation.z * 0.55 + Math.sin(t * 0.9) * 0.014,
      -0.14,
      0.14,
    );
    hairBackPivot.rotation.x = THREE.MathUtils.clamp(
      stepSpring(hairSpringX, hairTargetX, 76, 9.2, dt, -headVelX * 1.1 - pelvisCushionSpring.vel * 0.9),
      !isStanding && state.seatAnchor ? -0.045 : -0.18,
      0.22,
    );
    hairBackPivot.rotation.z = THREE.MathUtils.clamp(
      stepSpring(hairSpringZ, hairTargetZ, 76, 9.2, dt, -headVelZ * 1.1),
      -0.18,
      0.18,
    );

    // Gravity-aligned spring physics for hoodie drawstrings & pendant necklace
    const totalTorsoPitch = spinePivot.rotation.x + chestPivot.rotation.x;
    const totalTorsoRoll = spinePivot.rotation.z + chestPivot.rotation.z;
    chestAccessoryPivot.rotation.x = THREE.MathUtils.clamp(
      stepSpring(accSpringX, -totalTorsoPitch * 0.85, 115, 10.5, dt, -pelvisCushionSpring.vel * 1.6),
      -0.25,
      0.42,
    );
    chestAccessoryPivot.rotation.z = THREE.MathUtils.clamp(
      stepSpring(accSpringZ, -totalTorsoRoll * 0.9, 115, 10.5, dt, 0),
      -0.25,
      0.25,
    );

    const lForearmX = solveTwoBoneArmIK(
      -1,
      rigDims,
      poseSample.leftHand,
      poseSample.leftPole,
      poseSample.leftClavicleZ,
      lShoulderQuat,
    );
    const rForearmX = solveTwoBoneArmIK(
      1,
      rigDims,
      poseSample.rightHand,
      poseSample.rightPole,
      poseSample.rightClavicleZ,
      rShoulderQuat,
    );

    const armAlpha = 1 - Math.exp(-16 * dt);
    leftArm.shoulderPivot.position.y = THREE.MathUtils.damp(
      leftArm.shoulderPivot.position.y,
      0.215 + Math.sin(Math.abs(poseSample.leftClavicleZ)) * 0.04,
      12,
      dt,
    );
    rightArm.shoulderPivot.position.y = THREE.MathUtils.damp(
      rightArm.shoulderPivot.position.y,
      0.215 + Math.sin(Math.abs(poseSample.rightClavicleZ)) * 0.04,
      12,
      dt,
    );

    leftArm.shoulderPivot.quaternion.slerp(lShoulderQuat, armAlpha);
    rightArm.shoulderPivot.quaternion.slerp(rShoulderQuat, armAlpha);

    leftArm.forearmPivot.rotation.x = THREE.MathUtils.clamp(
      THREE.MathUtils.damp(leftArm.forearmPivot.rotation.x, lForearmX, 16, dt),
      -2.4,
      -0.05,
    );
    rightArm.forearmPivot.rotation.x = THREE.MathUtils.clamp(
      THREE.MathUtils.damp(rightArm.forearmPivot.rotation.x, rForearmX, 16, dt),
      -2.4,
      -0.05,
    );

    leftArm.wristPivot.rotation.x = THREE.MathUtils.damp(
      leftArm.wristPivot.rotation.x,
      poseSample.leftWrist.x,
      14,
      dt,
    );
    leftArm.wristPivot.rotation.y = THREE.MathUtils.damp(
      leftArm.wristPivot.rotation.y,
      poseSample.leftWrist.y,
      14,
      dt,
    );
    leftArm.wristPivot.rotation.z = THREE.MathUtils.damp(
      leftArm.wristPivot.rotation.z,
      poseSample.leftWrist.z,
      14,
      dt,
    );

    rightArm.wristPivot.rotation.x = THREE.MathUtils.damp(
      rightArm.wristPivot.rotation.x,
      poseSample.rightWrist.x,
      14,
      dt,
    );
    rightArm.wristPivot.rotation.y = THREE.MathUtils.damp(
      rightArm.wristPivot.rotation.y,
      poseSample.rightWrist.y,
      14,
      dt,
    );
    rightArm.wristPivot.rotation.z = THREE.MathUtils.damp(
      rightArm.wristPivot.rotation.z,
      poseSample.rightWrist.z,
      14,
      dt,
    );

    const lCurl = poseSample.leftFingerCurl * -0.92;
    const rCurl = poseSample.rightFingerCurl * -0.92;
    leftArm.fingersPivot.rotation.x = THREE.MathUtils.damp(leftArm.fingersPivot.rotation.x, lCurl, 14, dt);
    rightArm.fingersPivot.rotation.x = THREE.MathUtils.damp(rightArm.fingersPivot.rotation.x, rCurl, 14, dt);
    for (let f = 0; f < leftArm.distalFingerPivots.length; f++) {
      leftArm.distalFingerPivots[f].rotation.x = THREE.MathUtils.damp(
        leftArm.distalFingerPivots[f].rotation.x,
        lCurl * 0.72,
        14,
        dt,
      );
      rightArm.distalFingerPivots[f].rotation.x = THREE.MathUtils.damp(
        rightArm.distalFingerPivots[f].rotation.x,
        rCurl * 0.72,
        14,
        dt,
      );
    }

    // Irregular randomized blink cycle (3.0 - 7.0 seconds) with smooth eyelid close/open pulse
    if (blinkProgress < 1) {
      blinkProgress = Math.min(1, blinkProgress + dt / 0.16);
      if (blinkProgress >= 1 && pendingDoubleBlink) {
        pendingDoubleBlink = false;
        blinkCooldown = 0.09;
      }
    } else {
      blinkCooldown -= dt;
      if (blinkCooldown <= 0) {
        blinkProgress = 0;
        const isDouble = Math.random() < 0.16;
        pendingDoubleBlink = isDouble;
        blinkCooldown = 3.0 + Math.random() * 4.0;
      }
    }
    const blinkWeight = blinkProgress < 1 ? Math.sin(blinkProgress * Math.PI) : 0;
    applyFacialExpression(poseSample.expressionMood, blinkWeight, dt);
  };

  const triggerAction = (action: AvatarActionType) => {
    stateMachine.trigger(action);
  };

  const setDancingLoop = (active: boolean) => {
    stateMachine.setDancingLoop(active);
  };

  const getHandWorldPosition = (side: 'left' | 'right', out: THREE.Vector3) => {
    const obj = side === 'left' ? leftArm.palm : rightArm.palm;
    obj.getWorldPosition(out);
    return out;
  };

  const getHeadWorldPosition = (out: THREE.Vector3) => {
    headPivot.getWorldPosition(out);
    out.y += 0.128 * baseScale;
    return out;
  };

  const getChestWorldPosition = (out: THREE.Vector3) => {
    chestPivot.getWorldPosition(out);
    out.y += 0.11 * baseScale;
    return out;
  };

  const getPelvisWorldPosition = (out: THREE.Vector3) => {
    hipsPivot.getWorldPosition(out);
    return out;
  };

  const getFootWorldPosition = (side: 'left' | 'right', out: THREE.Vector3) => {
    const leg = side === 'left' ? leftLeg : rightLeg;
    leg.anklePivot.getWorldPosition(out);
    out.y -= ankleHeight * baseScale;
    return out;
  };

  const getKneeWorldPosition = (side: 'left' | 'right', out: THREE.Vector3) => {
    const leg = side === 'left' ? leftLeg : rightLeg;
    leg.kneePivot.getWorldPosition(out);
    return out;
  };

  const getDebugTelemetry = (): AnimDebugTelemetry => {
    root.updateMatrixWorld(true);
    hipsPivot.getWorldPosition(_dbgPelvis);
    leftArm.palm.getWorldPosition(_dbgHaL);
    rightArm.palm.getWorldPosition(_dbgHaR);
    getFootWorldPosition('left', _dbgV0);
    getFootWorldPosition('right', _dbgV1);
    getHeadWorldPosition(_dbgHead);

    return {
      action: stateMachine.currentAction,
      clipName: stateMachine.clipSpec.clipName,
      phase: stateMachine.currentPhase,
      progress: stateMachine.normalizedProgress,
      ikEnabled: stateMachine.clipSpec.usesIK,
      collisionClampedCount: stateMachine.lastClampCount,
      lastClampReason: stateMachine.lastClampReason,
      jointLimitsStatus: stateMachine.jointLimitsStatus,
      avatarWorldPos: [root.position.x, root.position.y, root.position.z],
      partnerWorldPos: [
        runtimeCtx.partnerWorldPos.x,
        runtimeCtx.partnerWorldPos.y,
        runtimeCtx.partnerWorldPos.z,
      ],
      pelvisWorldPos: [_dbgPelvis.x, _dbgPelvis.y, _dbgPelvis.z],
      leftHandWorldPos: [_dbgHaL.x, _dbgHaL.y, _dbgHaL.z],
      rightHandWorldPos: [_dbgHaR.x, _dbgHaR.y, _dbgHaR.z],
      leftFootWorldPos: [_dbgV0.x, _dbgV0.y, _dbgV0.z],
      rightFootWorldPos: [_dbgV1.x, _dbgV1.y, _dbgV1.z],
      headWorldPos: [_dbgHead.x, _dbgHead.y, _dbgHead.z],
    };
  };

  const writeDebugSkeletonSegments = (outBuffer: Float32Array) => {
    root.updateMatrixWorld(true);
    hipsPivot.getWorldPosition(_dbgPelvis);
    spinePivot.getWorldPosition(_dbgSpine);
    chestPivot.getWorldPosition(_dbgChest);
    neckPivot.getWorldPosition(_dbgNeck);
    getHeadWorldPosition(_dbgHead);

    leftArm.shoulderPivot.getWorldPosition(_dbgShL);
    leftArm.forearmPivot.getWorldPosition(_dbgElL);
    leftArm.wristPivot.getWorldPosition(_dbgWrL);
    leftArm.palm.getWorldPosition(_dbgHaL);

    rightArm.shoulderPivot.getWorldPosition(_dbgShR);
    rightArm.forearmPivot.getWorldPosition(_dbgElR);
    rightArm.wristPivot.getWorldPosition(_dbgWrR);
    rightArm.palm.getWorldPosition(_dbgHaR);

    leftLeg.hipPivot.getWorldPosition(_dbgHipL);
    leftLeg.kneePivot.getWorldPosition(_dbgKneL);
    leftLeg.anklePivot.getWorldPosition(_dbgAnkL);
    leftLeg.toeTipMarker.getWorldPosition(_dbgToeL);

    rightLeg.hipPivot.getWorldPosition(_dbgHipR);
    rightLeg.kneePivot.getWorldPosition(_dbgKneR);
    rightLeg.anklePivot.getWorldPosition(_dbgAnkR);
    rightLeg.toeTipMarker.getWorldPosition(_dbgToeR);

    writeSeg(outBuffer, 0, _dbgPelvis, _dbgSpine);
    writeSeg(outBuffer, 1, _dbgSpine, _dbgChest);
    writeSeg(outBuffer, 2, _dbgChest, _dbgNeck);
    writeSeg(outBuffer, 3, _dbgNeck, _dbgHead);

    writeSeg(outBuffer, 4, _dbgChest, _dbgShL);
    writeSeg(outBuffer, 5, _dbgShL, _dbgElL);
    writeSeg(outBuffer, 6, _dbgElL, _dbgWrL);
    writeSeg(outBuffer, 7, _dbgWrL, _dbgHaL);

    writeSeg(outBuffer, 8, _dbgChest, _dbgShR);
    writeSeg(outBuffer, 9, _dbgShR, _dbgElR);
    writeSeg(outBuffer, 10, _dbgElR, _dbgWrR);
    writeSeg(outBuffer, 11, _dbgWrR, _dbgHaR);

    writeSeg(outBuffer, 12, _dbgPelvis, _dbgHipL);
    writeSeg(outBuffer, 13, _dbgHipL, _dbgKneL);
    writeSeg(outBuffer, 14, _dbgKneL, _dbgAnkL);
    writeSeg(outBuffer, 15, _dbgAnkL, _dbgToeL);

    writeSeg(outBuffer, 16, _dbgPelvis, _dbgHipR);
    writeSeg(outBuffer, 17, _dbgHipR, _dbgKneR);
    writeSeg(outBuffer, 18, _dbgKneR, _dbgAnkR);
    writeSeg(outBuffer, 19, _dbgAnkR, _dbgToeR);

    _dbgV0.copy(_dbgAnkL);
    _dbgV0.y -= ankleHeight * baseScale;
    _dbgV1.copy(_dbgAnkR);
    _dbgV1.y -= ankleHeight * baseScale;
    writeSeg(outBuffer, 20, _dbgAnkL, _dbgV0);
    writeSeg(outBuffer, 21, _dbgAnkR, _dbgV1);
  };

  const dispose = () => {
    disposableTextures.forEach((tex) => tex.dispose());
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material.dispose();
        }
      }
    });
  };

  return {
    group: root,
    update,
    prevalidateSeatingPose,
    triggerAction,
    setDancingLoop,
    getActionProgress: () => stateMachine.normalizedProgress,
    getCurrentAction: () => stateMachine.currentAction,
    getHandWorldPosition,
    getHeadWorldPosition,
    getChestWorldPosition,
    getPelvisWorldPosition,
    getFootWorldPosition,
    getKneeWorldPosition,
    getDebugTelemetry,
    writeDebugSkeletonSegments,
    dispose,
  };
}
