import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DEFAULT_AVATAR_B, ROOM_THEMES } from '../../constants/coupleData';
import {
  buildAvatarRig,
  normalizeAvatarConfig,
  type AvatarRigInstance,
} from './Avatar3DBuilder';
import { ROOM_COLLISION_WORLD } from './RoomCollisionPhysics';
import type {
  AvatarActionType,
  AvatarConfig,
  RoomMode,
  RoomQualityMode,
  RoomTheme,
  TimeAtmosphere,
} from '../../types/couplegram';

export type RoomInteractiveId =
  | 'tv_screen'
  | 'music_player'
  | 'game_console'
  | 'photo_frame'
  | 'gift_box'
  | 'candle'
  | 'coffee_cup'
  | 'window'
  | 'bookshelf_lamp';

export interface AvatarActionSignal {
  action: AvatarActionType;
  seq: number;
}

interface CoupleRoom3DProps {
  theme: RoomTheme;
  mode: RoomMode;
  avatarA?: AvatarConfig;
  avatarB?: AvatarConfig;
  nameA?: string;
  nameB?: string;
  presentA?: boolean;
  presentB?: boolean;
  viewerSlot?: 'A' | 'B';
  cameraPreset?: 'lounge' | 'avatars' | 'window' | 'cinema';
  timeAtmosphere?: TimeAtmosphere;
  decorations?: string[];
  featuredPhotoUrl?: string;
  featuredPhotoTitle?: string;
  qualityMode?: RoomQualityMode;
  musicPlaying?: boolean;
  activeGiftEmoji?: string | null;
  activeReactionEmoji?: string | null;
  localActionEvent?: AvatarActionSignal | null;
  partnerActionEvent?: AvatarActionSignal | null;
  dancingA?: boolean;
  dancingB?: boolean;
  onObjectInteract?: (objectId: RoomInteractiveId) => void;
  backdropFallbackUrl?: string;
}

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _highFivePoint = new THREE.Vector3(0, 1.04, 0.24);
const _handFxPos = new THREE.Vector3();
const _partnerHeadA = new THREE.Vector3();
const _partnerHeadB = new THREE.Vector3();
const _partnerChestA = new THREE.Vector3();
const _partnerChestB = new THREE.Vector3();

function createHeartMesh(colorHex = 0xf28da0, emissiveHex = 0xd95f76): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.045);
  shape.bezierCurveTo(0, 0.075, -0.05, 0.075, -0.05, 0.035);
  shape.bezierCurveTo(-0.05, -0.005, 0, -0.035, 0, -0.06);
  shape.bezierCurveTo(0, -0.035, 0.05, -0.005, 0.05, 0.035);
  shape.bezierCurveTo(0.05, 0.075, 0, 0.075, 0, 0.045);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.025,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.006,
    bevelThickness: 0.006,
  });
  geo.center();

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.15,
  });
  return new THREE.Mesh(geo, mat);
}

function createMarbleTableTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 280);
  grad.addColorStop(0, '#f3efe9');
  grad.addColorStop(0.65, '#e6dfd7');
  grad.addColorStop(1, '#d6cdc4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Delicate diagonal warm-gray marble veins
  const veins: Array<[number, number, number, number, number, number]> = [
    [20, 90, 180, 145, 340, 210],
    [140, 20, 260, 190, 480, 290],
    [60, 320, 220, 280, 450, 420],
    [110, 460, 290, 360, 490, 140],
    [0, 220, 170, 260, 330, 480],
  ];
  veins.forEach(([x0, y0, cx, cy, x1, y1], idx) => {
    ctx.strokeStyle = idx % 2 === 0 ? 'rgba(138, 126, 122, 0.24)' : 'rgba(175, 162, 152, 0.2)';
    ctx.lineWidth = idx % 2 === 0 ? 3.2 : 1.8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const DEFAULT_DECORATIONS = [
  'plants',
  'candles',
  'photo_frame',
  'wall_art',
  'coffee_mugs',
  'bookshelf',
  'fairy_lights',
  'gift_box',
];

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function resolveTimeAtmosphere(pref?: TimeAtmosphere): Exclude<TimeAtmosphere, 'auto'> {
  if (pref && pref !== 'auto') return pref;
  const hr = new Date().getHours();
  if (hr >= 6 && hr < 12) return 'morning';
  if (hr >= 12 && hr < 18) return 'evening';
  if (hr >= 18 && hr < 23) return 'night';
  return 'late_night';
}

function createSkylineCanvasTexture(
  theme: RoomTheme,
  atmosphere: Exclude<TimeAtmosphere, 'auto'>,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (atmosphere === 'morning') {
    grad.addColorStop(0, '#3a4f7a');
    grad.addColorStop(0.55, '#a87d8b');
    grad.addColorStop(1, '#f3b78b');
  } else if (atmosphere === 'evening') {
    grad.addColorStop(0, '#1e193b');
    grad.addColorStop(0.5, '#6d395c');
    grad.addColorStop(1, '#e07a5f');
  } else if (theme === 'galaxy') {
    grad.addColorStop(0, '#040512');
    grad.addColorStop(0.5, '#19133a');
    grad.addColorStop(1, '#2d1c4d');
  } else if (theme === 'beach') {
    grad.addColorStop(0, '#091a2e');
    grad.addColorStop(0.55, '#16354d');
    grad.addColorStop(1, '#26495c');
  } else if (theme === 'forest') {
    grad.addColorStop(0, '#06120e');
    grad.addColorStop(0.6, '#122921');
    grad.addColorStop(1, '#1a3529');
  } else if (atmosphere === 'late_night') {
    grad.addColorStop(0, '#03040a');
    grad.addColorStop(0.6, '#0a0d1c');
    grad.addColorStop(1, '#14172b');
  } else {
    grad.addColorStop(0, '#080b18');
    grad.addColorStop(0.55, '#171630');
    grad.addColorStop(1, '#2a1d36');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Stars & moon in night/galaxy/forest/christmas modes
  if (atmosphere !== 'morning') {
    for (let i = 0; i < 140; i++) {
      const sx = (i * 197 + 41) % 1024;
      const sy = (i * 113 + 17) % 340;
      const sr = (i % 3 === 0 ? 1.8 : 1.0);
      ctx.fillStyle = `rgba(248, 244, 255, ${0.35 + (i % 5) * 0.13})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    // Soft moon / galaxy nebula glow
    const moonGrad = ctx.createRadialGradient(780, 115, 8, 780, 115, 76);
    moonGrad.addColorStop(0, 'rgba(255, 240, 220, 0.92)');
    moonGrad.addColorStop(0.25, 'rgba(242, 180, 198, 0.25)');
    moonGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(780, 115, 76, 0, Math.PI * 2);
    ctx.fill();
  }

  // Horizon silhouette per theme
  if (theme === 'forest' || theme === 'christmas') {
    ctx.fillStyle = '#091410';
    for (let i = 0; i < 24; i++) {
      const tx = i * 46 - 10;
      const th = 110 + (i % 4) * 38;
      ctx.beginPath();
      ctx.moveTo(tx, 512);
      ctx.lineTo(tx + 28, 512 - th);
      ctx.lineTo(tx + 56, 512);
      ctx.fill();
    }
  } else if (theme === 'beach') {
    ctx.fillStyle = '#0d2538';
    ctx.fillRect(0, 350, 1024, 162);
    ctx.fillStyle = 'rgba(255, 214, 150, 0.28)';
    for (let i = 0; i < 9; i++) {
      ctx.fillRect(745 - i * 4, 360 + i * 16, 70 + i * 8, 4);
    }
  } else {
    // City skyline silhouettes with warm glowing windows
    const buildings = [
      [20, 210, 82],
      [110, 290, 74],
      [192, 180, 90],
      [290, 250, 72],
      [370, 320, 88],
      [466, 220, 76],
      [550, 280, 92],
      [650, 200, 80],
      [738, 300, 84],
      [830, 235, 86],
      [924, 265, 92],
    ];
    buildings.forEach(([bx, bh, bw], idx) => {
      const top = 512 - bh;
      ctx.fillStyle = idx % 2 === 0 ? '#0c0e1b' : '#111324';
      ctx.fillRect(bx, top, bw, bh);

      // Lit apartment windows
      for (let wy = top + 16; wy < 492; wy += 20) {
        for (let wx = bx + 10; wx < bx + bw - 14; wx += 15) {
          const lit = ((wx * 7 + wy * 13 + idx) % 11) > 4;
          if (!lit) continue;
          ctx.fillStyle =
            (wx + wy) % 3 === 0 ? 'rgba(255, 205, 132, 0.72)' : 'rgba(242, 162, 182, 0.55)';
          ctx.fillRect(wx, wy, 7, 10);
        }
      }
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPhotoFallbackTexture(title = 'Our Story'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 384);
  grad.addColorStop(0, '#2a1826');
  grad.addColorStop(0.55, '#4c263d');
  grad.addColorStop(1, '#201936');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 384);

  // Decorative subtle frame glow
  ctx.strokeStyle = 'rgba(242, 141, 160, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 464, 336);

  // Heart emblem
  ctx.fillStyle = '#f28da0';
  ctx.font = '64px serif';
  ctx.textAlign = 'center';
  ctx.fillText('❤️', 256, 175);

  ctx.fillStyle = '#f5f2eb';
  ctx.font = '600 26px sans-serif';
  ctx.fillText(title.slice(0, 26), 256, 238);

  ctx.fillStyle = '#cfc7d8';
  ctx.font = '16px sans-serif';
  ctx.fillText('Tap to feature a memory', 256, 275);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMovieScreenTexture(mode: RoomMode): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 288);
  if (mode === 'movie') {
    grad.addColorStop(0, '#1e1028');
    grad.addColorStop(0.5, '#5b2243');
    grad.addColorStop(1, '#1a203e');
  } else {
    grad.addColorStop(0, '#0f1019');
    grad.addColorStop(1, '#181828');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 288);

  ctx.fillStyle = mode === 'movie' ? '#f5f2eb' : 'rgba(245,242,235,0.45)';
  ctx.textAlign = 'center';
  ctx.font = '600 24px sans-serif';
  ctx.fillText(mode === 'movie' ? '🎬 Cinema Together' : 'Couplegram OLED TV', 256, 142);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#f28da0';
  ctx.fillText(mode === 'movie' ? 'Now Playing in Sync' : 'Tap screen to Watch Together', 256, 176);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function tagInteractive(obj: THREE.Object3D, id: RoomInteractiveId, label: string) {
  obj.userData.interactiveId = id;
  obj.userData.interactiveLabel = label;
  obj.traverse((child) => {
    child.userData.interactiveId = id;
    child.userData.interactiveLabel = label;
  });
}

function isEffectivelyVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function buildLoungeSofa(): THREE.Group {
  const sofa = new THREE.Group();
  const frameFabric = new THREE.MeshStandardMaterial({ color: 0x241f31, roughness: 0.9, metalness: 0.02 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x3c3450, roughness: 0.86, metalness: 0.02 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b261d, roughness: 0.48, metalness: 0.08 });
  const pillowLavender = new THREE.MeshStandardMaterial({ color: 0x9d84d4, roughness: 0.8, metalness: 0.02 });
  const pillowRosePink = new THREE.MeshStandardMaterial({ color: 0xea7d98, roughness: 0.8, metalness: 0.02 });

  // Lower deck frame
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.14, 0.86), frameFabric);
  base.position.set(0, 0.17, 0);
  base.castShadow = true;
  base.receiveShadow = true;
  sofa.add(base);

  // Two tailored plush seat cushions side-by-side (top at y = 0.35 for flush seated avatar thighs)
  [-0.53, 0.53].forEach((x) => {
    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(1.03, 0.11, 0.74), cushionMat);
    seatCushion.position.set(x, 0.295, 0.04);
    seatCushion.castShadow = true;
    seatCushion.receiveShadow = true;
    sofa.add(seatCushion);
  });

  // Sculpted backrest frame
  const backFrame = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.62, 0.16), frameFabric);
  backFrame.position.set(0, 0.52, -0.35);
  backFrame.castShadow = true;
  backFrame.receiveShadow = true;
  sofa.add(backFrame);

  // Two plump backrest cushions
  [-0.53, 0.53].forEach((x) => {
    const backCushion = new THREE.Mesh(new THREE.BoxGeometry(1.01, 0.42, 0.13), cushionMat);
    backCushion.position.set(x, 0.53, -0.21);
    backCushion.rotation.x = -0.07;
    backCushion.castShadow = true;
    sofa.add(backCushion);
  });

  // Tailored armrests
  [-1.17, 1.17].forEach((x) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.84), frameFabric);
    arm.position.set(x, 0.41, 0);
    arm.castShadow = true;
    sofa.add(arm);
  });

  // Two plump corner accent throw pillows resting flush on seat cushion & nestled cleanly in sofa corners
  const pillowShape = new THREE.Shape();
  pillowShape.moveTo(-0.145, -0.14);
  pillowShape.quadraticCurveTo(0, -0.165, 0.145, -0.14);
  pillowShape.quadraticCurveTo(0.165, 0, 0.145, 0.14);
  pillowShape.quadraticCurveTo(0, 0.165, -0.145, 0.14);
  pillowShape.quadraticCurveTo(-0.165, 0, -0.145, -0.14);
  const pillowGeo = new THREE.ExtrudeGeometry(pillowShape, {
    depth: 0.068,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.024,
    bevelThickness: 0.024,
  });
  pillowGeo.center();

  const leftPillow = new THREE.Mesh(pillowGeo, pillowLavender);
  leftPillow.position.set(-0.91, 0.495, -0.06);
  leftPillow.rotation.set(-0.26, 0.44, -0.06);
  leftPillow.castShadow = true;
  leftPillow.receiveShadow = true;

  const rightPillow = new THREE.Mesh(pillowGeo, pillowRosePink);
  rightPillow.position.set(0.91, 0.495, -0.06);
  rightPillow.rotation.set(-0.26, -0.44, 0.06);
  rightPillow.castShadow = true;
  rightPillow.receiveShadow = true;
  sofa.add(leftPillow, rightPillow);

  // Tapered walnut legs
  const legGeo = new THREE.CylinderGeometry(0.028, 0.018, 0.11, 10);
  [
    [-1.12, 0.055, 0.34],
    [1.12, 0.055, 0.34],
    [-1.12, 0.055, -0.34],
    [1.12, 0.055, -0.34],
  ].forEach(([x, y, z]) => {
    const l = new THREE.Mesh(legGeo, wood);
    l.position.set(x, y, z);
    l.castShadow = true;
    sofa.add(l);
  });
  return sofa;
}

function buildCoffeeTable(): {
  group: THREE.Group;
  candleGroup: THREE.Group;
  flame: THREE.Mesh;
  candleLight: THREE.PointLight;
  mugsGroup: THREE.Group;
  steamMeshes: THREE.Mesh[];
  marbleTex: THREE.CanvasTexture;
} {
  const table = new THREE.Group();
  const marbleTex = createMarbleTableTexture();
  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: marbleTex,
    roughness: 0.22,
    metalness: 0.04,
  });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd4b275, roughness: 0.26, metalness: 0.85 });
  const mugMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.3 });
  const coffeeMat = new THREE.MeshStandardMaterial({ color: 0x2c1810, roughness: 0.14 });

  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.055, 32), marbleMat);
  top.position.y = 0.36;
  top.castShadow = true;
  top.receiveShadow = true;
  table.add(top);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.012, 8, 36), brass);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.385;
  table.add(rim);

  const legGeo = new THREE.CylinderGeometry(0.022, 0.015, 0.36, 10);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(legGeo, brass);
    leg.position.set(Math.cos(ang) * 0.42, 0.18, Math.sin(ang) * 0.42);
    table.add(leg);
  }

  // Steaming Coffee Mugs (spaced cleanly clear of heart lamp sightline)
  const mugsGroup = new THREE.Group();
  const steamMeshes: THREE.Mesh[] = [];
  const steamGeo = new THREE.SphereGeometry(0.026, 8, 8);
  [-0.35, 0.31].forEach((x, idx) => {
    const zPos = idx === 0 ? 0.11 : -0.14;
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.105, 14), mugMat);
    mug.position.set(x, 0.44, zPos);
    mug.castShadow = true;
    const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), coffeeMat);
    liquid.rotation.x = -Math.PI / 2;
    liquid.position.set(x, 0.494, zPos);
    mugsGroup.add(mug, liquid);

    for (let s = 0; s < 3; s++) {
      const puff = new THREE.Mesh(
        steamGeo,
        new THREE.MeshBasicMaterial({ color: 0xf7f2ea, transparent: true, opacity: 0.28 }),
      );
      puff.position.set(x, 0.54 + s * 0.06, zPos);
      puff.userData.baseX = x;
      puff.userData.baseZ = zPos;
      puff.userData.offset = s * 0.9 + idx * 1.4;
      mugsGroup.add(puff);
      steamMeshes.push(puff);
    }
  });
  tagInteractive(mugsGroup, 'coffee_cup', '☕ Warm Coffee Steam');
  table.add(mugsGroup);

  // Warm Glowing 3D Heart Table Lamp (center-rear marble spot, clear of mugs & candle)
  const heartLampGroup = new THREE.Group();
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.018, 18), brass);
  lampBase.position.y = 0.009;
  const heartLampGlow = createHeartMesh(0xffe7ab, 0xffaa44);
  heartLampGlow.scale.setScalar(1.52);
  heartLampGlow.position.y = 0.102;
  const heartLampLight = new THREE.PointLight(0xffca7a, 0.95, 2.4, 1.7);
  heartLampLight.position.set(0, 0.14, 0);
  heartLampGroup.add(lampBase, heartLampGlow, heartLampLight);
  heartLampGroup.position.set(-0.04, 0.388, -0.14);
  table.add(heartLampGroup);

  // Mini Table Succulent Plant Pot (flush on marble top)
  const miniPlant = new THREE.Group();
  const miniPot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.044, 0.088, 14),
    new THREE.MeshStandardMaterial({ color: 0xe6dcd1, roughness: 0.48 }),
  );
  miniPot.position.y = 0.044;
  miniPot.castShadow = true;
  miniPlant.add(miniPot);
  const miniLeafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a5a, roughness: 0.46, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), miniLeafMat);
    leaf.scale.set(0.62, 1.5, 0.22);
    leaf.position.set(Math.cos(a) * 0.026, 0.105 + (i % 2) * 0.018, Math.sin(a) * 0.026);
    leaf.rotation.z = -Math.cos(a) * 0.42;
    leaf.rotation.x = Math.sin(a) * 0.42;
    miniPlant.add(leaf);
  }
  miniPlant.position.set(0.28, 0.388, 0.19);
  table.add(miniPlant);

  // Scented Candle
  const candleGroup = new THREE.Group();
  const jar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.1, 16),
    new THREE.MeshStandardMaterial({ color: 0xd95f76, roughness: 0.24, transparent: true, opacity: 0.88 }),
  );
  jar.position.set(-0.14, 0.44, 0.25);
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd275 }),
  );
  flame.scale.set(0.75, 1.5, 0.75);
  flame.position.set(-0.14, 0.515, 0.25);
  const candleLight = new THREE.PointLight(0xffb56b, 0.85, 3.2, 1.8);
  candleLight.position.set(-0.14, 0.58, 0.25);
  candleGroup.add(jar, flame, candleLight);
  tagInteractive(candleGroup, 'candle', '🕯️ Date Night Glow');
  table.add(candleGroup);

  return { group: table, candleGroup, flame, candleLight, mugsGroup, steamMeshes, marbleTex };
}

function buildFloorLamp(lampHex: number): {
  group: THREE.Group;
  shadeMat: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
} {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xc29e65, roughness: 0.28, metalness: 0.84 });
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xf9ebd8,
    emissive: new THREE.Color(lampHex),
    emissiveIntensity: 0.8,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });

  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.04, 20), metal);
  foot.position.y = 0.02;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.65, 12), metal);
  pole.position.y = 0.84;
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.34, 0.36, 22, 1, true), shadeMat);
  shade.position.y = 1.68;

  const light = new THREE.PointLight(lampHex, 2.7, 9, 1.45);
  light.position.set(0, 1.62, 0);

  group.add(foot, pole, shade, light);
  tagInteractive(group, 'bookshelf_lamp', '✨ Customize Room');
  return { group, shadeMat, light };
}

function buildPlant(): THREE.Group {
  const group = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({ color: 0x3d3338, roughness: 0.62 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f634b, roughness: 0.48, side: THREE.DoubleSide });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.34, 16), potMat);
  pot.position.y = 0.17;
  pot.castShadow = true;
  group.add(pot);

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), leafMat);
    leaf.scale.set(0.72, 1.65, 0.16);
    leaf.position.set(Math.cos(ang) * 0.14, 0.45 + (i % 3) * 0.1, Math.sin(ang) * 0.14);
    leaf.rotation.z = -Math.cos(ang) * 0.48;
    leaf.rotation.x = Math.sin(ang) * 0.48;
    leaf.rotation.y = ang;
    group.add(leaf);
  }
  return group;
}

function buildMusicCorner(): {
  group: THREE.Group;
  vinyl: THREE.Mesh;
  ledMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x241c1a, roughness: 0.55 });
  const walnutMat = new THREE.MeshStandardMaterial({ color: 0x422b23, roughness: 0.42 });
  const platterMat = new THREE.MeshStandardMaterial({ color: 0x111116, roughness: 0.22, metalness: 0.45 });
  const labelMat = new THREE.MeshStandardMaterial({ color: 0xd95f76, roughness: 0.4 });
  const speakerMat = new THREE.MeshStandardMaterial({ color: 0x171720, roughness: 0.7 });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xf28da0 });

  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.62, 0.46), cabinetMat);
  cabinet.position.y = 0.31;
  cabinet.castShadow = true;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.36), walnutMat);
  plinth.position.set(-0.08, 0.65, 0);

  const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 24), platterMat);
  vinyl.position.set(-0.11, 0.684, 0);
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.016, 16), labelMat);
  vinyl.add(label);

  const speaker = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.22), speakerMat);
  speaker.position.set(0.27, 0.785, -0.02);
  const cone = new THREE.Mesh(
    new THREE.RingGeometry(0.03, 0.068, 18),
    new THREE.MeshBasicMaterial({
      color: 0x3b384c,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  cone.position.set(0.27, 0.785, 0.096);

  const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), ledMat);
  led.position.set(0.12, 0.68, 0.16);

  group.add(cabinet, plinth, vinyl, speaker, cone, led);
  tagInteractive(group, 'music_player', '🎵 Our Songs');
  return { group, vinyl, ledMat };
}

function buildGameConsoleProp(): THREE.Group {
  const group = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x1e1d27, roughness: 0.5 });
  const consoleMat = new THREE.MeshStandardMaterial({ color: 0x12131c, roughness: 0.3, metalness: 0.45 });
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x9d84d4 });
  const ctrlMat = new THREE.MeshStandardMaterial({ color: 0xf28da0, roughness: 0.35 });

  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 0.4), standMat);
  stand.position.y = 0.16;
  stand.castShadow = true;

  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.24), consoleMat);
  consoleBox.position.set(-0.14, 0.365, 0);
  const glowLine = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.012, 0.016), stripMat);
  glowLine.position.set(-0.14, 0.37, 0.126);

  // Two controllers
  [0.14, 0.27].forEach((x, idx) => {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.03, 0.07),
      idx === 0 ? ctrlMat : new THREE.MeshStandardMaterial({ color: 0x9d84d4, roughness: 0.35 }),
    );
    pad.position.set(x, 0.34, 0.04);
    pad.rotation.y = idx === 0 ? -0.25 : 0.2;
    group.add(pad);
  });

  group.add(stand, consoleBox, glowLine);
  tagInteractive(group, 'game_console', '🎮 Couple Games');
  return group;
}

function buildGiftBoxProp(): THREE.Group {
  const group = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xd95f76, roughness: 0.42 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xe9c46a, roughness: 0.25, metalness: 0.7 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), boxMat);
  box.position.y = 0.1;
  box.castShadow = true;

  const rib1 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.21, 0.035), ribbonMat);
  rib1.position.y = 0.1;
  const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.216, 0.25), ribbonMat);
  rib2.position.y = 0.101;
  const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(0.042, 0.012, 24, 6), ribbonMat);
  bow.position.y = 0.224;

  group.add(box, rib1, rib2, bow);
  tagInteractive(group, 'gift_box', '🎁 Send Virtual Gift');
  return group;
}

function buildRecessedFrame(
  outerW: number,
  outerH: number,
  borderThickness: number,
  borderDepth: number,
  frameMat: THREE.Material,
  backingMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const innerW = outerW - borderThickness * 2;
  const innerH = outerH - borderThickness * 2;

  const backing = new THREE.Mesh(new THREE.BoxGeometry(innerW + 0.01, innerH + 0.01, 0.018), backingMat);
  backing.position.z = 0;
  g.add(backing);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(outerW, borderThickness, borderDepth), frameMat);
  topBar.position.set(0, outerH / 2 - borderThickness / 2, 0.014);
  const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(outerW, borderThickness, borderDepth), frameMat);
  bottomBar.position.set(0, -outerH / 2 + borderThickness / 2, 0.014);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(borderThickness, innerH, borderDepth), frameMat);
  leftBar.position.set(-outerW / 2 + borderThickness / 2, 0, 0.014);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(borderThickness, innerH, borderDepth), frameMat);
  rightBar.position.set(outerW / 2 - borderThickness / 2, 0, 0.014);
  g.add(topBar, bottomBar, leftBar, rightBar);
  return g;
}

function buildBookshelfAndWallArt(): { bookshelf: THREE.Group; wallArt: THREE.Group } {
  const bookshelf = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a251d, roughness: 0.52, metalness: 0.06 });
  const backWood = new THREE.MeshStandardMaterial({ color: 0x241712, roughness: 0.72, metalness: 0.03 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a96e, roughness: 0.28, metalness: 0.82 });

  // Open-shelf architectural bookcase (back panel + sides + top/bottom + shelves; no solid intersecting front box!)
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.48, 0.026), backWood);
  backPanel.position.set(0, 0.78, -0.145);
  backPanel.receiveShadow = true;
  bookshelf.add(backPanel);

  [-0.415, 0.415].forEach((x) => {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.52, 0.31), wood);
    side.position.set(x, 0.78, 0);
    side.castShadow = true;
    side.receiveShadow = true;
    bookshelf.add(side);
  });

  const bottomPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.866, 0.06, 0.31), wood);
  bottomPlinth.position.set(0, 0.03, 0);
  bottomPlinth.castShadow = true;
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.036, 0.34), wood);
  topCap.position.set(0, 1.545, 0.005);
  topCap.castShadow = true;
  bookshelf.add(bottomPlinth, topCap);

  // 3 cleanly separated shelves with books resting flush ON TOP of each shelf inside the open cavity
  const shelfHeights = [0.36, 0.76, 1.16];
  const bookColors = [0xd95f76, 0x9d84d4, 0xe9c46a, 0x4f7a6b, 0xdcd6cb];
  shelfHeights.forEach((shelfY, row) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.028, 0.28), wood);
    shelf.position.set(0, shelfY, 0.004);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    bookshelf.add(shelf);

    // Subtle brass shelf-edge accent strip
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.01, 0.008), brass);
    trim.position.set(0, shelfY, 0.148);
    bookshelf.add(trim);

    const shelfTopY = shelfY + 0.014;
    for (let b = 0; b < 5; b++) {
      const bookH = 0.22 + ((b + row) % 3) * 0.035;
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.088, bookH, 0.19),
        new THREE.MeshStandardMaterial({
          color: bookColors[(b + row) % bookColors.length],
          roughness: 0.68,
          metalness: 0.04,
        }),
      );
      book.position.set(-0.26 + b * 0.125, shelfTopY + bookH / 2, 0.01);
      book.castShadow = true;
      bookshelf.add(book);
    }
  });

  // Small ceramic vase accent on top cap (y = 1.563)
  const vase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.056, 0.13, 14),
    new THREE.MeshStandardMaterial({ color: 0xe6dcd1, roughness: 0.35 }),
  );
  vase.position.set(0.24, 1.628, 0.02);
  vase.castShadow = true;
  bookshelf.add(vase);

  tagInteractive(bookshelf, 'bookshelf_lamp', '✨ Customize Room');

  // Recessed Neon Heart Wall Art Frame (zero coplanar overlap)
  const artFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e1a2a, roughness: 0.35, metalness: 0.55 });
  const artBackingMat = new THREE.MeshStandardMaterial({ color: 0x110e1a, roughness: 0.88 });
  const wallArt = buildRecessedFrame(0.8, 0.92, 0.048, 0.044, artFrameMat, artBackingMat);

  const artCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(0.69, 0.81),
    new THREE.MeshStandardMaterial({
      color: 0x1b152a,
      roughness: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  artCanvas.position.z = 0.016;

  // Soft rose halo behind neon heart tube
  const neonHalo = new THREE.Mesh(
    new THREE.CircleGeometry(0.24, 28),
    new THREE.MeshBasicMaterial({
      color: 0xd95f94,
      transparent: true,
      opacity: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  neonHalo.position.set(0, 0.02, 0.021);

  // Glowing Rose-Pink Neon Heart Tube
  const neonHeartPts = [
    new THREE.Vector3(0, 0.075, 0.028),
    new THREE.Vector3(-0.085, 0.165, 0.028),
    new THREE.Vector3(-0.185, 0.125, 0.028),
    new THREE.Vector3(-0.175, -0.015, 0.028),
    new THREE.Vector3(0, -0.175, 0.028),
    new THREE.Vector3(0.175, -0.015, 0.028),
    new THREE.Vector3(0.185, 0.125, 0.028),
    new THREE.Vector3(0.085, 0.165, 0.028),
  ];
  const neonHeartCurve = new THREE.CatmullRomCurve3(neonHeartPts, true, 'centripetal', 0.45);
  const neonHeartTube = new THREE.Mesh(
    new THREE.TubeGeometry(neonHeartCurve, 48, 0.014, 10, true),
    new THREE.MeshBasicMaterial({ color: 0xffa6d0 }),
  );

  wallArt.add(artCanvas, neonHalo, neonHeartTube);

  return { bookshelf, wallArt };
}

export const CoupleRoom3D: React.FC<CoupleRoom3DProps> = ({
  theme,
  mode,
  avatarA,
  avatarB,
  nameA = 'Partner A',
  nameB = 'Partner B',
  presentA = true,
  presentB = false,
  viewerSlot = 'A',
  cameraPreset = 'lounge',
  timeAtmosphere = 'auto',
  decorations,
  featuredPhotoUrl,
  featuredPhotoTitle,
  qualityMode = 'auto',
  musicPlaying = false,
  activeGiftEmoji,
  activeReactionEmoji,
  localActionEvent,
  partnerActionEvent,
  dancingA = false,
  dancingB = false,
  onObjectInteract,
  backdropFallbackUrl,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [hoveredTip, setHoveredTip] = useState<{
    id: RoomInteractiveId;
    label: string;
    x: number;
    y: number;
  } | null>(null);

  const stateRef = useRef({
    theme,
    mode,
    presentA,
    presentB,
    viewerSlot,
    cameraPreset,
    timeAtmosphere,
    musicPlaying,
    dancingA,
    dancingB,
  });
  stateRef.current = {
    theme,
    mode,
    presentA,
    presentB,
    viewerSlot,
    cameraPreset,
    timeAtmosphere,
    musicPlaying,
    dancingA,
    dancingB,
  };

  const onInteractRef = useRef(onObjectInteract);
  onInteractRef.current = onObjectInteract;

  const animCtrlRef = useRef<{
    poseA: 'sit' | 'stand';
    poseB: 'sit' | 'stand';
    coordinatedType: 'none' | 'hug' | 'high_five';
    coordinatedTimer: number;
    highFiveBurstDelay: number;
    danceNoteCooldownA: number;
    danceNoteCooldownB: number;
    lookAtTimer: number;
    candleBoost: number;
    steamBoost: number;
    prevPresentA: boolean;
    prevPresentB: boolean;
    lastLocalSeq: number;
    lastPartnerSeq: number;
  }>({
    poseA: 'sit',
    poseB: 'sit',
    coordinatedType: 'none',
    coordinatedTimer: 0,
    highFiveBurstDelay: 0,
    danceNoteCooldownA: 0,
    danceNoteCooldownB: 0,
    lookAtTimer: 2.2,
    candleBoost: 0,
    steamBoost: 0,
    prevPresentA: presentA,
    prevPresentB: presentB,
    lastLocalSeq: 0,
    lastPartnerSeq: 0,
  });

  const sceneRefs = useRef<{
    scene?: THREE.Scene;
    renderer?: THREE.WebGLRenderer;
    wallMat?: THREE.MeshStandardMaterial;
    floorMat?: THREE.MeshStandardMaterial;
    lampLight?: THREE.PointLight;
    lampShadeMat?: THREE.MeshStandardMaterial;
    hemiLight?: THREE.HemisphereLight;
    keyLight?: THREE.DirectionalLight;
    rimLight?: THREE.DirectionalLight;
    skyBackdropMat?: THREE.MeshBasicMaterial;
    skyTex?: THREE.CanvasTexture;
    rigA?: AvatarRigInstance | null;
    rigB?: AvatarRigInstance | null;
    vinyl?: THREE.Mesh;
    musicLedMat?: THREE.MeshBasicMaterial;
    cinemaScreenGroup?: THREE.Group;
    tvMat?: THREE.MeshBasicMaterial;
    tvTex?: THREE.CanvasTexture;
    photoPlaneMat?: THREE.MeshBasicMaterial;
    photoTex?: THREE.Texture;
    marbleTex?: THREE.CanvasTexture;
    burstGroup?: THREE.Group;
    rainMesh?: THREE.InstancedMesh;
    decoGroups?: Record<string, THREE.Object3D[]>;
    controls?: OrbitControls;
    camera?: THREE.PerspectiveCamera;
    userInteracting?: boolean;
    isSoftwareGl?: boolean;
  }>({});

  // Trigger brief look-at greeting whenever partner enters the room
  useEffect(() => {
    const ac = animCtrlRef.current;
    if ((!ac.prevPresentA && presentA) || (!ac.prevPresentB && presentB)) {
      ac.lookAtTimer = 2.8;
    }
    ac.prevPresentA = presentA;
    ac.prevPresentB = presentB;
  }, [presentA, presentB]);

  const spawnHighFiveImpactBurst = (worldPoint: THREE.Vector3) => {
    const burst = sceneRefs.current.burstGroup;
    if (!burst) return;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.085, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
      }),
    );
    ring.position.copy(worldPoint);
    ring.userData.expandingRing = { t: 0, duration: 0.55 };
    burst.add(ring);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const spark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.036, 0),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xffd166 : 0xf28da0,
          emissive: i % 2 === 0 ? 0xf4a261 : 0xd95f76,
          emissiveIntensity: 1.1,
          roughness: 0.2,
        }),
      );
      spark.position.copy(worldPoint);
      spark.userData.velX = Math.cos(ang) * 0.022;
      spark.userData.velY = 0.012 + Math.sin(ang) * 0.016;
      spark.userData.velZ = (Math.random() - 0.5) * 0.014;
      spark.userData.life = 0.72;
      burst.add(spark);
    }
  };

  const spawnActionVisualEffect = (fromIsA: boolean, act: AvatarActionType) => {
    const burst = sceneRefs.current.burstGroup;
    if (!burst) return;
    const refs = sceneRefs.current;
    const both = stateRef.current.presentA && stateRef.current.presentB;
    const senderRig = fromIsA ? refs.rigA : refs.rigB;
    const fromX = senderRig ? senderRig.group.position.x : fromIsA ? -0.6 : 0.6;
    const fromZ = senderRig ? senderRig.group.position.z : -0.02;
    const toX = both ? (fromIsA ? 0.6 : -0.6) : fromX;

    if (act === 'wave') {
      if (senderRig) {
        senderRig.getHandWorldPosition('right', _handFxPos);
      } else {
        _handFxPos.set(fromX + 0.28, 1.05, fromZ + 0.22);
      }
      for (let i = 0; i < 5; i++) {
        const spark = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.032, 0),
          new THREE.MeshStandardMaterial({
            color: i % 2 === 0 ? 0xffd166 : 0xf7b2bd,
            emissive: 0xe9c46a,
            emissiveIntensity: 0.9,
            roughness: 0.25,
          }),
        );
        spark.position.set(
          _handFxPos.x + (Math.random() - 0.5) * 0.16,
          _handFxPos.y + (Math.random() - 0.3) * 0.12,
          _handFxPos.z + 0.08,
        );
        spark.userData.velX = (Math.random() - 0.5) * 0.008;
        spark.userData.velY = 0.012 + Math.random() * 0.01;
        spark.userData.velZ = 0.004;
        spark.userData.life = 0.85;
        burst.add(spark);
      }
      return;
    }

    if (act === 'heart') {
      // Forms glowing 3D heart right between chest/hands before launching smoothly to partner
      const mesh = createHeartMesh(0xff5d8f, 0xd95f76);
      mesh.position.set(fromX, 0.82, fromZ + 0.28);
      mesh.scale.setScalar(0.55);
      mesh.userData.projectile = {
        fromX,
        toX,
        startY: 0.82,
        startZ: fromZ + 0.28,
        t: 0,
        holdDelay: 0.55,
        duration: both ? 0.9 : 1.0,
        solo: !both,
      };
      burst.add(mesh);
      return;
    }

    if (act === 'kiss') {
      // Petite rose kiss-heart launched from mouth level toward partner
      const mesh = createHeartMesh(0xf28da0, 0xe05780);
      mesh.position.set(fromX, 1.02, fromZ + 0.28);
      mesh.scale.setScalar(0.75);
      mesh.userData.projectile = {
        fromX,
        toX,
        startY: 1.02,
        startZ: fromZ + 0.28,
        t: 0,
        holdDelay: 0.45,
        duration: both ? 0.78 : 0.95,
        solo: !both,
      };
      burst.add(mesh);
      return;
    }

    if (act === 'love' || act === 'send_love') {
      // Multiple soft pastel floating hearts blooming outward
      const colors = [0xff6b8b, 0xf28da0, 0xe5989b];
      colors.forEach((col, idx) => {
        const h = createHeartMesh(col, 0xd95f76);
        h.scale.setScalar(0.62 + idx * 0.08);
        h.position.set(fromX + (idx - 1) * 0.14, 0.82 + idx * 0.07, fromZ + 0.24);
        h.userData.velX = both ? (fromIsA ? 0.011 : -0.011) + (idx - 1) * 0.004 : (idx - 1) * 0.006;
        h.userData.velY = 0.014 + idx * 0.003;
        h.userData.velZ = 0.004;
        h.userData.life = 1.15;
        burst.add(h);
      });
      return;
    }

    if (act === 'hug') {
      // Warm glowing rose embrace aura ring around the couple (or avatar if solo)
      const centerX = both ? 0 : fromX;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(both ? 0.64 : 0.38, 0.022, 10, 40),
        new THREE.MeshStandardMaterial({
          color: 0xf28da0,
          emissive: 0xd95f76,
          emissiveIntensity: 1.1,
          transparent: true,
          opacity: 0.75,
        }),
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(centerX, 0.72, -0.02);
      halo.userData.hugAura = { t: 0, duration: 2.35 };
      burst.add(halo);

      for (let i = 0; i < 3; i++) {
        const h = createHeartMesh(0xff8fab, 0xd95f76);
        h.scale.setScalar(0.65);
        h.position.set(centerX + (i - 1) * 0.22, 1.08 + i * 0.08, 0.08);
        h.userData.velX = 0;
        h.userData.velY = 0.009 + i * 0.002;
        h.userData.velZ = 0;
        h.userData.life = 1.25;
        burst.add(h);
      }
      return;
    }

    if (act === 'clap' || act === 'celebrate') {
      const count = act === 'celebrate' ? 8 : 4;
      for (let i = 0; i < count; i++) {
        const spark = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.038, 0),
          new THREE.MeshStandardMaterial({
            color: i % 2 === 0 ? 0xffd166 : 0x9d84d4,
            emissive: i % 2 === 0 ? 0xe9c46a : 0x7e64c4,
            emissiveIntensity: 0.95,
            roughness: 0.2,
          }),
        );
        spark.position.set(fromX + (Math.random() - 0.5) * 0.45, 0.95 + Math.random() * 0.35, fromZ + 0.18);
        spark.userData.velX = (Math.random() - 0.5) * 0.015;
        spark.userData.velY = 0.015 + Math.random() * 0.015;
        spark.userData.velZ = (Math.random() - 0.5) * 0.012;
        spark.userData.life = 1.0;
        burst.add(spark);
      }
    }
  };

  const dispatchRoomAvatarAction = (actorIsA: boolean, act: AvatarActionType) => {
    const refs = sceneRefs.current;
    const ac = animCtrlRef.current;
    const both = stateRef.current.presentA && stateRef.current.presentB;

    if (act === 'sit' || act === 'stand') {
      if (actorIsA) {
        ac.poseA = act;
        refs.rigA?.triggerAction(act);
      } else {
        ac.poseB = act;
        refs.rigB?.triggerAction(act);
      }
      return;
    }

    if (act === 'dance') {
      if (actorIsA) refs.rigA?.setDancingLoop(true);
      else refs.rigB?.setDancingLoop(true);
      return;
    }

    if (act === 'idle') {
      if (actorIsA) refs.rigA?.setDancingLoop(false);
      else refs.rigB?.setDancingLoop(false);
      return;
    }

    // Two-person synchronized Hug & High Five when both avatars are present
    if ((act === 'hug' || act === 'high_five') && both) {
      ac.coordinatedType = act;
      ac.coordinatedTimer = act === 'hug' ? 2.65 : 1.7;
      ac.highFiveBurstDelay = act === 'high_five' ? 0.72 : 0;
      refs.rigA?.triggerAction(act);
      refs.rigB?.triggerAction(act);
      if (act === 'hug') {
        spawnActionVisualEffect(actorIsA, 'hug');
      }
      return;
    }

    ac.coordinatedType = 'none';
    ac.coordinatedTimer = 0;
    ac.highFiveBurstDelay = 0;
    if (actorIsA) {
      refs.rigA?.triggerAction(act);
    } else {
      refs.rigB?.triggerAction(act);
    }
    if (act === 'high_five') {
      // Solo high-five spark above raised hand
      ac.highFiveBurstDelay = 0.68;
    } else {
      spawnActionVisualEffect(actorIsA, act);
    }
  };

  // Trigger local avatar action event
  useEffect(() => {
    if (!localActionEvent || localActionEvent.seq === animCtrlRef.current.lastLocalSeq) return;
    animCtrlRef.current.lastLocalSeq = localActionEvent.seq;
    dispatchRoomAvatarAction(viewerSlot === 'A', localActionEvent.action);
  }, [localActionEvent, viewerSlot]);

  // Trigger partner avatar action event
  useEffect(() => {
    if (!partnerActionEvent || partnerActionEvent.seq === animCtrlRef.current.lastPartnerSeq) return;
    animCtrlRef.current.lastPartnerSeq = partnerActionEvent.seq;
    dispatchRoomAvatarAction(viewerSlot === 'B', partnerActionEvent.action);
  }, [partnerActionEvent, viewerSlot]);

  // Sync continuous dancing loop flags cleanly
  useEffect(() => {
    sceneRefs.current.rigA?.setDancingLoop(dancingA);
  }, [dancingA]);

  useEffect(() => {
    sceneRefs.current.rigB?.setDancingLoop(dancingB);
  }, [dancingB]);

  // Floating 3D crystal orbs ONLY for explicit gift / emoji reactions (never hijack avatar action state machine!)
  useEffect(() => {
    const burst = sceneRefs.current.burstGroup;
    if (burst && (activeGiftEmoji || activeReactionEmoji)) {
      for (let i = 0; i < (activeGiftEmoji ? 4 : 2); i++) {
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.075, 1),
          new THREE.MeshStandardMaterial({
            color: activeGiftEmoji ? 0xf28da0 : 0x9d84d4,
            emissive: activeGiftEmoji ? 0xd95f76 : 0x9d84d4,
            emissiveIntensity: 0.9,
            roughness: 0.2,
          }),
        );
        orb.position.set((Math.random() - 0.5) * 1.4, 0.58 + Math.random() * 0.2, 0.28);
        orb.userData.velY = 0.014 + Math.random() * 0.012;
        orb.userData.life = 0.95;
        burst.add(orb);
      }
    }
  }, [activeGiftEmoji, activeReactionEmoji]);

  // Update theme, mode, time-of-day atmosphere, decorations, & quality without tearing down WebGL
  useEffect(() => {
    const refs = sceneRefs.current;
    const t = ROOM_THEMES.find((r) => r.id === theme) || ROOM_THEMES[0];
    const atm = resolveTimeAtmosphere(timeAtmosphere);

    if (refs.wallMat) refs.wallMat.color.setHex(t.wallHex);
    if (refs.floorMat) refs.floorMat.color.setHex(t.floorHex);

    // Update panoramic skyline backdrop texture
    if (refs.skyBackdropMat) {
      const nextSkyTex = createSkylineCanvasTexture(theme, atm);
      refs.skyTex?.dispose();
      refs.skyTex = nextSkyTex;
      refs.skyBackdropMat.map = nextSkyTex;
      refs.skyBackdropMat.needsUpdate = true;
    }

    if (refs.scene) {
      const bgColor = atm === 'morning' ? 0x26324d : atm === 'evening' ? 0x2b1d33 : t.skyHex;
      refs.scene.background = new THREE.Color(bgColor);
      if (refs.scene.fog instanceof THREE.FogExp2) {
        refs.scene.fog.color.setHex(bgColor);
      }
    }

    if (refs.hemiLight && refs.keyLight && refs.rimLight) {
      if (atm === 'morning') {
        refs.hemiLight.intensity = 1.05;
        refs.keyLight.color.setHex(0xfff1dc);
        refs.keyLight.intensity = 1.55;
        refs.rimLight.intensity = 0.55;
      } else if (atm === 'evening') {
        refs.hemiLight.intensity = 0.85;
        refs.keyLight.color.setHex(0xffb88c);
        refs.keyLight.intensity = 1.3;
        refs.rimLight.intensity = 0.65;
      } else if (atm === 'late_night') {
        refs.hemiLight.intensity = 0.45;
        refs.keyLight.color.setHex(0xc8d2f0);
        refs.keyLight.intensity = 0.78;
        refs.rimLight.intensity = 0.75;
      } else {
        refs.hemiLight.intensity = 0.68;
        refs.keyLight.color.setHex(0xffe1c4);
        refs.keyLight.intensity = 1.15;
        refs.rimLight.intensity = 0.65;
      }
    }

    if (refs.lampLight && refs.lampShadeMat) {
      const modeColor =
        mode === 'date'
          ? 0xf28da0
          : mode === 'movie'
            ? 0x8b6fd9
            : mode === 'music'
              ? 0xffb36b
              : mode === 'chill'
                ? 0x8c9be8
                : mode === 'memory'
                  ? 0xf5b39c
                  : t.lampHex;
      refs.lampLight.color.setHex(modeColor);
      refs.lampLight.intensity =
        mode === 'movie'
          ? 1.4
          : mode === 'chill'
            ? 1.9
            : mode === 'date'
              ? 2.4
              : mode === 'memory'
                ? 2.65
                : atm === 'late_night'
                  ? 3.2
                  : 2.7;
      refs.lampShadeMat.emissive.setHex(modeColor);
    }

    if (refs.cinemaScreenGroup && refs.tvMat) {
      refs.cinemaScreenGroup.visible = mode === 'movie' || mode === 'game';
      const nextTvTex = createMovieScreenTexture(mode);
      refs.tvTex?.dispose();
      refs.tvTex = nextTvTex;
      refs.tvMat.map = nextTvTex;
      refs.tvMat.needsUpdate = true;
    }

    if (refs.rainMesh) {
      refs.rainMesh.visible = theme === 'rainy_night' || theme === 'christmas';
    }

    if (refs.decoGroups) {
      const enabledSet = new Set(decorations && decorations.length > 0 ? decorations : DEFAULT_DECORATIONS);
      Object.entries(refs.decoGroups).forEach(([key, objs]) => {
        const show = enabledSet.has(key);
        objs.forEach((o) => {
          o.visible = show;
        });
      });
    }

    if (refs.renderer && !refs.isSoftwareGl) {
      const targetPr =
        qualityMode === 'low'
          ? 1
          : qualityMode === 'medium'
            ? Math.min(window.devicePixelRatio || 1, 1.4)
            : Math.min(window.devicePixelRatio || 1, 2);
      refs.renderer.setPixelRatio(targetPr);
      refs.renderer.shadowMap.enabled = qualityMode !== 'low';
    }
  }, [theme, mode, timeAtmosphere, decorations, qualityMode]);

  // Load Couple Photo Frame Texture dynamically
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs.photoPlaneMat) return;
    const mat = refs.photoPlaneMat;

    if (!featuredPhotoUrl) {
      const fallbackTex = createPhotoFallbackTexture(featuredPhotoTitle || 'Our Favorite Memory');
      refs.photoTex?.dispose();
      refs.photoTex = fallbackTex;
      mat.map = fallbackTex;
      mat.needsUpdate = true;
      return;
    }

    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      featuredPhotoUrl,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        refs.photoTex?.dispose();
        refs.photoTex = tex;
        mat.map = tex;
        mat.needsUpdate = true;
      },
      undefined,
      () => {
        if (cancelled) return;
        const fallbackTex = createPhotoFallbackTexture(featuredPhotoTitle || 'Couple Memory');
        refs.photoTex?.dispose();
        refs.photoTex = fallbackTex;
        mat.map = fallbackTex;
        mat.needsUpdate = true;
      },
    );

    return () => {
      cancelled = true;
    };
  }, [featuredPhotoUrl, featuredPhotoTitle]);

  // Rebuild User A (seatA) and User B (seatB) real custom avatars independently — never fake a missing partner!
  useEffect(() => {
    const refs = sceneRefs.current;
    const scene = refs.scene;
    if (!scene) return;

    if (refs.rigA) {
      scene.remove(refs.rigA.group);
      refs.rigA.dispose();
      refs.rigA = null;
    }
    if (refs.rigB) {
      scene.remove(refs.rigB.group);
      refs.rigB.dispose();
      refs.rigB = null;
    }

    if (presentA && avatarA) {
      const rigA = buildAvatarRig(normalizeAvatarConfig(avatarA), false);
      rigA.prevalidateSeatingPose(
        ROOM_COLLISION_WORLD.seatA,
        ROOM_COLLISION_WORLD.seatA.seatX,
        ROOM_COLLISION_WORLD.seatA.defaultYaw,
      );
      rigA.setDancingLoop(stateRef.current.dancingA);
      scene.add(rigA.group);
      refs.rigA = rigA;
    }

    if (presentB && avatarB) {
      const rigB = buildAvatarRig(normalizeAvatarConfig(avatarB, DEFAULT_AVATAR_B), true);
      rigB.prevalidateSeatingPose(
        ROOM_COLLISION_WORLD.seatB,
        ROOM_COLLISION_WORLD.seatB.seatX,
        ROOM_COLLISION_WORLD.seatB.defaultYaw,
      );
      rigB.setDancingLoop(stateRef.current.dancingB);
      scene.add(rigB.group);
      refs.rigB = rigB;
    }
  }, [avatarA, avatarB, presentA, presentB]);

  // Reset OrbitControls override whenever cameraPreset button is explicitly selected
  useEffect(() => {
    sceneRefs.current.userInteracting = false;
  }, [cameraPreset]);

  // Main WebGL Scene Setup
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    const initialTheme = ROOM_THEMES.find((r) => r.id === stateRef.current.theme) || ROOM_THEMES[0];
    const initialAtm = resolveTimeAtmosphere(stateRef.current.timeAtmosphere);
    scene.background = new THREE.Color(initialTheme.skyHex);
    scene.fog = new THREE.FogExp2(initialTheme.skyHex, 0.042);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.25, 60);
    camera.position.set(-0.16, 1.58, 3.36);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0.82, -0.12);
    controls.minDistance = 2.0;
    controls.maxDistance = 7.6;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.addEventListener('start', () => {
      sceneRefs.current.userInteracting = true;
    });

    // Studio 3-point + hemisphere lighting
    const hemiLight = new THREE.HemisphereLight(0x8aa2d8, 0x241918, 0.68);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe1c4, 1.15);
    keyLight.position.set(3.5, 5.2, 4.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3.8;
    keyLight.shadow.camera.right = 3.8;
    keyLight.shadow.camera.top = 3.8;
    keyLight.shadow.camera.bottom = -3.8;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9d84d4, 0.65);
    rimLight.position.set(-3.2, 3.0, -3.5);
    scene.add(rimLight);

    // Soft front fill light so faces, eyes, knit texture, and dark hoodie details read clearly
    const fillLight = new THREE.DirectionalLight(0xffeedd, 0.56);
    fillLight.position.set(-1.9, 2.0, 3.8);
    scene.add(fillLight);

    // Clean architectural diorama floor slab + layered circular rug (clean Y offsets to avoid Z-fighting)
    const floorMat = new THREE.MeshStandardMaterial({
      color: initialTheme.floorHex,
      roughness: 0.72,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.14, 6.4), floorMat);
    floor.position.set(0, -0.07, 1.38);
    floor.receiveShadow = true;
    scene.add(floor);

    const outerRug = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 2.05, 0.016, 42),
      new THREE.MeshStandardMaterial({ color: 0x1c1a27, roughness: 0.96 }),
    );
    outerRug.position.set(0, 0.008, 0.34);
    outerRug.receiveShadow = true;
    const innerRug = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, 0.016, 40),
      new THREE.MeshStandardMaterial({ color: 0x292235, roughness: 0.94 }),
    );
    innerRug.position.set(0, 0.024, 0.34);
    innerRug.receiveShadow = true;
    scene.add(outerRug, innerRug);

    // Architectural Wall Groups (camera-aware cutaway ensures full 360-degree visibility from every side!)
    const wallMat = new THREE.MeshStandardMaterial({
      color: initialTheme.wallHex,
      roughness: 0.9,
      metalness: 0.02,
    });
    const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x2c1e18, roughness: 0.52 });

    const backWallGroup = new THREE.Group();
    const backWallLeft = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.1, 0.16), wallMat);
    backWallLeft.position.set(-2.55, 2.05, -1.73);
    const backWallRight = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.1, 0.16), wallMat);
    backWallRight.position.set(2.55, 2.05, -1.73);
    const backWallBottom = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.88, 0.16), wallMat);
    backWallBottom.position.set(0, 0.44, -1.73);
    const backWallTop = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.02, 0.16), wallMat);
    backWallTop.position.set(0, 3.59, -1.73);
    const backBaseboard = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.1, 0.03), baseboardMat);
    backBaseboard.position.set(0, 0.05, -1.635);
    backWallGroup.add(backWallLeft, backWallRight, backWallBottom, backWallTop, backBaseboard);

    // Side architectural walls meeting the back wall cleanly at x = ±3.6
    const leftWallGroup = new THREE.Group();
    const leftSideWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.1, 6.4), wallMat);
    leftSideWall.position.set(-3.68, 2.05, 1.38);
    const leftBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 6.24), baseboardMat);
    leftBaseboard.position.set(-3.585, 0.05, 1.44);
    leftWallGroup.add(leftSideWall, leftBaseboard);

    const rightWallGroup = new THREE.Group();
    const rightSideWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.1, 6.4), wallMat);
    rightSideWall.position.set(3.68, 2.05, 1.38);
    const rightBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 6.24), baseboardMat);
    rightBaseboard.position.set(3.585, 0.05, 1.44);
    rightWallGroup.add(rightSideWall, rightBaseboard);

    scene.add(backWallGroup, leftWallGroup, rightWallGroup);

    // Slatted Walnut Accent Strips flanking the window (stopped before x = ±2.05 so frames sit cleanly on flat wall)
    const slatMat = new THREE.MeshStandardMaterial({ color: 0x3a251c, roughness: 0.52 });
    for (let i = 0; i < 3; i++) {
      const slatL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 3.7, 0.036), slatMat);
      slatL.position.set(-1.66 - i * 0.13, 1.95, -1.63);
      const slatR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 3.7, 0.036), slatMat);
      slatR.position.set(1.66 + i * 0.13, 1.95, -1.63);
      backWallGroup.add(slatL, slatR);
    }

    // Panoramic Window Frame (recessed 4-bar casing + non-coplanar mullions, clickable to cycle sky ambience)
    const windowGroup = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x16161e, roughness: 0.42, metalness: 0.35 });
    const winTop = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.06, 0.175), frameMat);
    winTop.position.set(0, 3.05, -1.73);
    const winBottom = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.06, 0.19), frameMat);
    winBottom.position.set(0, 0.91, -1.725);
    const winLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.08, 0.175), frameMat);
    winLeft.position.set(-1.47, 1.98, -1.73);
    const winRight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.08, 0.175), frameMat);
    winRight.position.set(1.47, 1.98, -1.73);
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.08, 0.065), frameMat);
    mullionV.position.set(0, 1.98, -1.73);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.05, 0.085), frameMat);
    mullionH.position.set(0, 1.98, -1.73);
    const glassPane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.88, 2.08),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.1,
        roughness: 0.08,
        metalness: 0.1,
        depthWrite: false,
      }),
    );
    glassPane.position.set(0, 1.98, -1.70);
    windowGroup.add(winTop, winBottom, winLeft, winRight, mullionV, mullionH, glassPane);
    tagInteractive(windowGroup, 'window', '🪟 Cycle Sky Ambience');
    backWallGroup.add(windowGroup);

    // Panoramic CanvasTexture City Skyline Backdrop
    const skyTex = createSkylineCanvasTexture(initialTheme.id, initialAtm);
    const skyBackdropMat = new THREE.MeshBasicMaterial({ map: skyTex });
    const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 5.75), skyBackdropMat);
    skyPlane.position.set(0, 2.25, -4.6);
    scene.add(skyPlane);

    // Fairy string lights across top window arch
    const fairyGroup = new THREE.Group();
    const fairyBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
    for (let i = 0; i <= 10; i++) {
      const tNorm = i / 10;
      const fx = -1.42 + tNorm * 2.84;
      const fy = 2.98 - Math.sin(tNorm * Math.PI) * 0.16;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), fairyBulbMat);
      bulb.position.set(fx, fy, -1.58);
      fairyGroup.add(bulb);
    }
    backWallGroup.add(fairyGroup);

    // Rain / Snow streaks outside window
    const rainCount = 65;
    const rainGeo = new THREE.BoxGeometry(0.012, 0.18, 0.012);
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xbad2f5, transparent: true, opacity: 0.55 });
    const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
    rainMesh.visible = initialTheme.id === 'rainy_night' || initialTheme.id === 'christmas';
    const rainSeeds: { x: number; y: number; z: number; speed: number }[] = [];
    const rainDummy = new THREE.Object3D();
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 4.0;
      const ry = 0.8 + Math.random() * 2.8;
      const rz = -2.2 - Math.random() * 1.6;
      rainSeeds.push({ x: rx, y: ry, z: rz, speed: 1.8 + Math.random() * 1.4 });
      rainDummy.position.set(rx, ry, rz);
      rainDummy.updateMatrix();
      rainMesh.setMatrixAt(i, rainDummy.matrix);
    }
    rainMesh.frustumCulled = false;
    scene.add(rainMesh);

    // Floating warm dust particles
    const particleCount = 48;
    const pGeo = new THREE.SphereGeometry(0.015, 6, 6);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xf5d6e0, transparent: true, opacity: 0.55 });
    const particles = new THREE.InstancedMesh(pGeo, pMat, particleCount);
    const dummy = new THREE.Object3D();
    const pSeeds: { x: number; y: number; z: number; speed: number }[] = [];
    for (let i = 0; i < particleCount; i++) {
      const x = (Math.random() - 0.5) * 5.6;
      const y = 0.5 + Math.random() * 2.6;
      const z = -1.3 + Math.random() * 3.4;
      pSeeds.push({ x, y, z, speed: 0.14 + Math.random() * 0.25 });
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      particles.setMatrixAt(i, dummy.matrix);
    }
    particles.frustumCulled = false;
    scene.add(particles);

    // Single Cohesive Seating Piece: Couple Lounge Sofa (both avatars sit together; no duplicate armchairs) + Coffee Table
    const sofa = buildLoungeSofa();
    sofa.position.set(0, 0, -0.14);
    scene.add(sofa);

    const {
      group: coffeeTable,
      candleGroup,
      flame,
      candleLight,
      mugsGroup,
      steamMeshes,
      marbleTex,
    } = buildCoffeeTable();
    coffeeTable.position.set(0, 0, 1.14);
    scene.add(coffeeTable);

    // Floor lamp + Plant
    const { group: lamp, shadeMat: lampShadeMat, light: lampLight } = buildFloorLamp(initialTheme.lampHex);
    lamp.position.set(1.92, 0, -0.68);
    scene.add(lamp);

    const plantL = buildPlant();
    plantL.position.set(-1.95, 0, -0.78);
    scene.add(plantL);

    const plantR = buildPlant();
    plantR.scale.setScalar(0.82);
    plantR.position.set(2.92, 0, -0.25);
    scene.add(plantR);

    // Open-Shelf Bookcase + Recessed Neon Heart Wall Art
    const { bookshelf, wallArt } = buildBookshelfAndWallArt();
    bookshelf.position.set(-2.72, 0, -1.16);
    bookshelf.rotation.y = 0.34;
    scene.add(bookshelf);

    wallArt.position.set(2.46, 2.02, -1.635);
    backWallGroup.add(wallArt);

    // Recessed Digital Couple Photo Frame (mounted cleanly clear of slats & bookshelf)
    const photoFrameMat = new THREE.MeshStandardMaterial({ color: 0xd4b275, roughness: 0.25, metalness: 0.85 });
    const photoBackingMat = new THREE.MeshStandardMaterial({ color: 0x15131d, roughness: 0.85 });
    const photoFrameGroup = buildRecessedFrame(0.92, 0.7, 0.055, 0.048, photoFrameMat, photoBackingMat);
    const photoTex = createPhotoFallbackTexture(featuredPhotoTitle || 'Our Favorite Memory');
    const photoPlaneMat = new THREE.MeshBasicMaterial({
      map: photoTex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.58), photoPlaneMat);
    photoMesh.position.z = 0.017;
    photoFrameGroup.add(photoMesh);
    photoFrameGroup.position.set(-2.68, 2.08, -1.635);
    tagInteractive(photoFrameGroup, 'photo_frame', '🖼️ Couple Photo Frame');
    backWallGroup.add(photoFrameGroup);

    // Music Vinyl Corner (Left foreground)
    const { group: musicCorner, vinyl, ledMat: musicLedMat } = buildMusicCorner();
    musicCorner.position.set(-2.3, 0, 0.62);
    musicCorner.rotation.y = 0.52;
    scene.add(musicCorner);

    // Game Console Area (Right foreground)
    const gameConsole = buildGameConsoleProp();
    gameConsole.position.set(2.3, 0, 0.66);
    gameConsole.rotation.y = -0.52;
    scene.add(gameConsole);

    // Keepsake Gift Box
    const giftBox = buildGiftBoxProp();
    giftBox.position.set(1.45, 0, 0.96);
    giftBox.rotation.y = -0.3;
    scene.add(giftBox);

    // Cinema OLED TV Screen (Retractable / active in Movie & Game modes)
    const cinemaScreenGroup = new THREE.Group();
    const tvBezel = new THREE.Mesh(
      new THREE.BoxGeometry(2.74, 1.56, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0e0f14, roughness: 0.3, metalness: 0.5 }),
    );
    const tvTex = createMovieScreenTexture(stateRef.current.mode);
    const tvMat = new THREE.MeshBasicMaterial({
      map: tvTex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const tvDisplay = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.44), tvMat);
    tvDisplay.position.z = 0.036;
    cinemaScreenGroup.add(tvBezel, tvDisplay);
    cinemaScreenGroup.position.set(0, 1.92, -1.48);
    cinemaScreenGroup.visible = stateRef.current.mode === 'movie' || stateRef.current.mode === 'game';
    tagInteractive(cinemaScreenGroup, 'tv_screen', '🎬 Watch Together');
    scene.add(cinemaScreenGroup);

    // Burst group
    const burstGroup = new THREE.Group();
    scene.add(burstGroup);

    sceneRefs.current = {
      scene,
      renderer,
      wallMat,
      floorMat,
      lampLight,
      lampShadeMat,
      hemiLight,
      keyLight,
      rimLight,
      skyBackdropMat,
      skyTex,
      vinyl,
      musicLedMat,
      cinemaScreenGroup,
      tvMat,
      tvTex,
      photoPlaneMat,
      photoTex,
      marbleTex,
      burstGroup,
      rainMesh,
      decoGroups: {
        plants: [plantL, plantR],
        candles: [candleGroup],
        photo_frame: [photoFrameGroup],
        wall_art: [wallArt],
        coffee_mugs: [mugsGroup],
        bookshelf: [bookshelf],
        fairy_lights: [fairyGroup],
        gift_box: [giftBox],
      },
      controls,
      camera,
      userInteracting: false,
      isSoftwareGl,
    };

    // Initial Avatar Rigs seated via pre-validated Seating IK on Couple Lounge Sofa
    if (presentA && avatarA) {
      const rigA = buildAvatarRig(normalizeAvatarConfig(avatarA), false);
      rigA.prevalidateSeatingPose(
        ROOM_COLLISION_WORLD.seatA,
        ROOM_COLLISION_WORLD.seatA.seatX,
        ROOM_COLLISION_WORLD.seatA.defaultYaw,
      );
      scene.add(rigA.group);
      sceneRefs.current.rigA = rigA;
    }
    if (presentB && avatarB) {
      const rigB = buildAvatarRig(normalizeAvatarConfig(avatarB, DEFAULT_AVATAR_B), true);
      rigB.prevalidateSeatingPose(
        ROOM_COLLISION_WORLD.seatB,
        ROOM_COLLISION_WORLD.seatB.seatX,
        ROOM_COLLISION_WORLD.seatB.defaultYaw,
      );
      scene.add(rigB.group);
      sceneRefs.current.rigB = rigB;
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster Pointer Hover & Click Handlers (drag-safe!)
    let downX = 0;
    let downY = 0;
    let lastHoverCheck = 0;

    const pickInteractive = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(scene.children, true);
      for (const h of hits) {
        if (!isEffectivelyVisible(h.object)) continue;
        const id = h.object.userData.interactiveId as RoomInteractiveId | undefined;
        const label = h.object.userData.interactiveLabel as string | undefined;
        if (id && label) {
          return {
            id,
            label,
            x: clientX - rect.left,
            y: clientY - rect.top,
          };
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;
      const hit = pickInteractive(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      setHoveredTip(hit);
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 8) return; // User was orbiting/panning camera
      const hit = pickInteractive(e.clientX, e.clientY);
      if (!hit) return;

      if (hit.id === 'candle') {
        animCtrlRef.current.candleBoost = 1.4;
      } else if (hit.id === 'coffee_cup') {
        animCtrlRef.current.steamBoost = 1.5;
      }
      onInteractRef.current?.(hit.id);
    };

    const onPointerLeave = () => {
      setHoveredTip(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const ac = animCtrlRef.current;

      // Coordinated action & effect timers
      if (ac.coordinatedTimer > 0) {
        ac.coordinatedTimer = Math.max(0, ac.coordinatedTimer - dt);
        if (ac.coordinatedTimer === 0) ac.coordinatedType = 'none';
      }
      if (ac.highFiveBurstDelay > 0) {
        ac.highFiveBurstDelay -= dt;
        if (ac.highFiveBurstDelay <= 0) {
          ac.highFiveBurstDelay = 0;
          if (stateRef.current.presentA && stateRef.current.presentB) {
            spawnHighFiveImpactBurst(_highFivePoint);
          } else if (sceneRefs.current.rigA) {
            sceneRefs.current.rigA.getHandWorldPosition('right', _handFxPos);
            spawnHighFiveImpactBurst(_handFxPos);
          } else if (sceneRefs.current.rigB) {
            sceneRefs.current.rigB.getHandWorldPosition('left', _handFxPos);
            spawnHighFiveImpactBurst(_handFxPos);
          }
        }
      }
      if (ac.lookAtTimer > 0) {
        ac.lookAtTimer = Math.max(0, ac.lookAtTimer - dt);
      }
      if (ac.candleBoost > 0) ac.candleBoost = Math.max(0, ac.candleBoost - dt);
      if (ac.steamBoost > 0) ac.steamBoost = Math.max(0, ac.steamBoost - dt);

      const lookBlend =
        stateRef.current.presentA && stateRef.current.presentB
          ? Math.min(1, ac.lookAtTimer > 0 ? Math.min(1, ac.lookAtTimer) : stateRef.current.mode === 'date' ? 0.65 : 0.22)
          : 0;

      const rigA = sceneRefs.current.rigA;
      const rigB = sceneRefs.current.rigB;
      const actA = rigA ? rigA.getCurrentAction() : 'idle';
      const actB = rigB ? rigB.getCurrentAction() : 'idle';

      const bothInRoom = Boolean(rigA && rigB && stateRef.current.presentA && stateRef.current.presentB);
      const isHugging = bothInRoom && (actA === 'hug' || actB === 'hug');
      const isHighFiving = bothInRoom && (actA === 'high_five' || actB === 'high_five');

      const seatXAbs = isHugging ? 0.42 : isHighFiving ? 0.48 : 0.55;
      const targetYawAbs = isHugging ? 0.52 : isHighFiving ? 0.36 : 0.14;

      // Sync world matrices BEFORE dynamic partner & IK target queries
      rigA?.group.updateMatrixWorld(true);
      rigB?.group.updateMatrixWorld(true);

      if (rigA) {
        rigA.getHeadWorldPosition(_partnerHeadA);
        rigA.getChestWorldPosition(_partnerChestA);
      }
      if (rigB) {
        rigB.getHeadWorldPosition(_partnerHeadB);
        rigB.getChestWorldPosition(_partnerChestB);
      }

      if (bothInRoom && rigA && rigB) {
        _highFivePoint.set(
          (_partnerChestA.x + _partnerChestB.x) * 0.5,
          (_partnerChestA.y + _partnerChestB.y) * 0.5 + 0.27,
          Math.max(_partnerChestA.z, _partnerChestB.z) + 0.26,
        );
      } else {
        _highFivePoint.set(0, 1.04, 0.24);
      }

      // Update Avatars via Full Humanoid Leg/Seat/Arm/LookAt IK + Furniture Collision Boundaries
      if (rigA) {
        rigA.update(elapsed, dt, {
          pose: ac.poseA,
          mode: stateRef.current.mode,
          action: actA,
          actionProgress: rigA.getActionProgress(),
          lookAtPartner: lookBlend,
          isSlotB: false,
          musicPlaying: stateRef.current.musicPlaying,
          partnerPresent: Boolean(rigB && stateRef.current.presentB),
          partnerWorldPos: rigB?.group.position,
          partnerHeadWorldPos: rigB ? _partnerHeadB : undefined,
          partnerChestWorldPos: rigB ? _partnerChestB : undefined,
          partnerScale: rigB?.group.scale.x || 1,
          coordinatedPartnerAction: ac.coordinatedType !== 'none' && bothInRoom,
          highFiveWorldTarget: _highFivePoint,
          managedByStateMachine: true,
          seatAnchor: ROOM_COLLISION_WORLD.seatA,
          seatXOverride: bothInRoom ? -seatXAbs : ROOM_COLLISION_WORLD.seatA.seatX,
          targetYaw: bothInRoom ? targetYawAbs : ROOM_COLLISION_WORLD.seatA.defaultYaw,
        });
      }
      if (rigB) {
        rigB.update(elapsed, dt, {
          pose: ac.poseB,
          mode: stateRef.current.mode,
          action: actB,
          actionProgress: rigB.getActionProgress(),
          lookAtPartner: lookBlend,
          isSlotB: true,
          musicPlaying: stateRef.current.musicPlaying,
          partnerPresent: Boolean(rigA && stateRef.current.presentA),
          partnerWorldPos: rigA?.group.position,
          partnerHeadWorldPos: rigA ? _partnerHeadA : undefined,
          partnerChestWorldPos: rigA ? _partnerChestA : undefined,
          partnerScale: rigA?.group.scale.x || 1,
          coordinatedPartnerAction: ac.coordinatedType !== 'none' && bothInRoom,
          highFiveWorldTarget: _highFivePoint,
          managedByStateMachine: true,
          seatAnchor: ROOM_COLLISION_WORLD.seatB,
          seatXOverride: bothInRoom ? seatXAbs : ROOM_COLLISION_WORLD.seatB.seatX,
          targetYaw: bothInRoom ? -targetYawAbs : ROOM_COLLISION_WORLD.seatB.defaultYaw,
        });
      }

      // Subtle floating dance music beat particles while dancing
      if (!prefersReduced) {
        if (actA === 'dance' && rigA) {
          ac.danceNoteCooldownA -= dt;
          if (ac.danceNoteCooldownA <= 0) {
            ac.danceNoteCooldownA = 0.55;
            const note = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.04, 0),
              new THREE.MeshStandardMaterial({
                color: 0x9d84d4,
                emissive: 0x9d84d4,
                emissiveIntensity: 0.9,
              }),
            );
            note.position.set(
              rigA.group.position.x + (Math.random() - 0.5) * 0.35,
              1.18,
              rigA.group.position.z + 0.1,
            );
            note.userData.velY = 0.015;
            note.userData.life = 0.9;
            burstGroup.add(note);
          }
        }
        if (actB === 'dance' && rigB) {
          ac.danceNoteCooldownB -= dt;
          if (ac.danceNoteCooldownB <= 0) {
            ac.danceNoteCooldownB = 0.55;
            const note = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.04, 0),
              new THREE.MeshStandardMaterial({
                color: 0xf28da0,
                emissive: 0xd95f76,
                emissiveIntensity: 0.9,
              }),
            );
            note.position.set(
              rigB.group.position.x + (Math.random() - 0.5) * 0.35,
              1.18,
              rigB.group.position.z + 0.1,
            );
            note.userData.velY = 0.015;
            note.userData.life = 0.9;
            burstGroup.add(note);
          }
        }
      }

      if (!prefersReduced) {
        // Candle flicker + glow boost
        flame.scale.y = 1.4 + Math.sin(elapsed * 8.5) * 0.25 + ac.candleBoost * 0.4;
        candleLight.intensity = 0.85 + Math.sin(elapsed * 7) * 0.14 + ac.candleBoost * 0.9;

        // Coffee steam rising smoothly
        steamMeshes.forEach((puff) => {
          const cycle = (elapsed * (0.45 + ac.steamBoost * 0.4) + (puff.userData.offset as number)) % 1.8;
          puff.position.y = 0.52 + cycle * 0.16;
          puff.position.x = (puff.userData.baseX as number) + Math.sin(elapsed * 2 + cycle * 4) * 0.015;
          const mat = puff.material as THREE.MeshBasicMaterial;
          mat.opacity = Math.max(0, 0.34 * (1 - cycle / 1.8));
          const sc = 0.7 + cycle * 0.65;
          puff.scale.setScalar(sc);
        });

        // Vinyl spin in music mode or when musicPlaying
        if (stateRef.current.mode === 'music' || stateRef.current.musicPlaying) {
          vinyl.rotation.y += dt * 1.8;
          musicLedMat.color.setHex(0x34d399);
        } else {
          musicLedMat.color.setHex(0xf28da0);
        }

        // Rain / Snow streaks
        if (rainMesh.visible) {
          for (let i = 0; i < rainCount; i++) {
            const rs = rainSeeds[i];
            const ry = 3.5 - ((elapsed * rs.speed + (3.5 - rs.y)) % 2.9);
            rainDummy.position.set(rs.x, ry, rs.z);
            rainDummy.updateMatrix();
            rainMesh.setMatrixAt(i, rainDummy.matrix);
          }
          rainMesh.instanceMatrix.needsUpdate = true;
        }

        // Floating ambient dust particles
        for (let i = 0; i < particleCount; i++) {
          const s = pSeeds[i];
          const py = ((s.y + elapsed * s.speed * 0.24) % 2.9) + 0.35;
          dummy.position.set(s.x + Math.sin(elapsed * 0.5 + i) * 0.08, py, s.z);
          dummy.updateMatrix();
          particles.setMatrixAt(i, dummy.matrix);
        }
        particles.instanceMatrix.needsUpdate = true;

        // Burst orbs, Hug Aura, Expanding High-Five Rings, & Traveling Heart/Kiss Projectiles
        for (let i = burstGroup.children.length - 1; i >= 0; i--) {
          const child = burstGroup.children[i] as THREE.Mesh;
          const proj = child.userData.projectile as
            | {
                fromX: number;
                toX: number;
                startY?: number;
                startZ?: number;
                t: number;
                holdDelay?: number;
                duration: number;
                solo: boolean;
              }
            | undefined;
          const expandingRing = child.userData.expandingRing as
            | { t: number; duration: number }
            | undefined;
          const hugAura = child.userData.hugAura as
            | { t: number; duration: number }
            | undefined;

          if (expandingRing) {
            expandingRing.t += dt / expandingRing.duration;
            const prog = Math.min(1, expandingRing.t);
            child.scale.setScalar(1 + prog * 3.8);
            (child.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - prog);
            if (prog >= 1) {
              burstGroup.remove(child);
              child.geometry.dispose();
              (child.material as THREE.Material).dispose();
            }
          } else if (hugAura) {
            hugAura.t += dt / hugAura.duration;
            const prog = Math.min(1, hugAura.t);
            const pulse = 1 + Math.sin(prog * Math.PI * 3) * 0.08;
            child.scale.setScalar(pulse);
            (child.material as THREE.MeshStandardMaterial).opacity = Math.sin(prog * Math.PI) * 0.72;
            if (prog >= 1) {
              burstGroup.remove(child);
              child.geometry.dispose();
              (child.material as THREE.Material).dispose();
            }
          } else if (proj) {
            if (proj.holdDelay && proj.holdDelay > 0) {
              proj.holdDelay -= dt;
              const grow = 0.55 + Math.sin(elapsed * 8) * 0.08;
              child.scale.setScalar(grow);
              child.rotation.y += dt * 3;
            } else {
              proj.t += dt / proj.duration;
              const prog = Math.min(1, proj.t);
              const baseY = proj.startY ?? 0.92;
              const baseZ = proj.startZ ?? 0.22;
              if (proj.solo) {
                child.position.set(
                  proj.fromX + Math.sin(prog * Math.PI * 2) * 0.1,
                  baseY + prog * 0.75,
                  baseZ + 0.06,
                );
              } else {
                child.position.set(
                  THREE.MathUtils.lerp(proj.fromX, proj.toX, prog),
                  THREE.MathUtils.lerp(baseY, 0.92, prog) + Math.sin(prog * Math.PI) * 0.34,
                  baseZ + Math.sin(prog * Math.PI) * 0.14,
                );
              }
              const pulse = 1.05 + Math.sin(elapsed * 10) * 0.15;
              child.scale.setScalar(pulse);
              child.rotation.y += dt * 4;
              if (prog >= 1) {
                for (let s = 0; s < 5; s++) {
                  const spark = new THREE.Mesh(
                    new THREE.OctahedronGeometry(0.04, 0),
                    new THREE.MeshStandardMaterial({
                      color: 0xf28da0,
                      emissive: 0xd95f76,
                      emissiveIntensity: 1.0,
                      roughness: 0.2,
                    }),
                  );
                  spark.position.copy(child.position);
                  spark.userData.velX = (Math.random() - 0.5) * 0.022;
                  spark.userData.velY = 0.012 + Math.random() * 0.016;
                  spark.userData.velZ = (Math.random() - 0.5) * 0.022;
                  spark.userData.life = 0.85;
                  burstGroup.add(spark);
                }
                burstGroup.remove(child);
                child.geometry.dispose();
                (child.material as THREE.Material).dispose();
              }
            }
          } else {
            child.position.x += (child.userData.velX as number) || 0;
            child.position.y += (child.userData.velY as number) || 0.015;
            child.position.z += (child.userData.velZ as number) || 0;
            child.rotation.y += dt * 2.5;
            child.userData.life = ((child.userData.life as number) || 1) - dt * 0.55;
            if ((child.userData.life as number) <= 0) {
              burstGroup.remove(child);
              child.geometry.dispose();
              (child.material as THREE.Material).dispose();
            }
          }
        }
      }

      // Camera presets
      if (!sceneRefs.current.userInteracting) {
        const preset = stateRef.current.cameraPreset;
        const viewerBiasX = stateRef.current.viewerSlot === 'B' ? 0.24 : -0.24;
        if (preset === 'avatars') {
          _targetPos.set(viewerBiasX * 0.5, 1.32, 2.38);
          _targetLook.set(0, 0.85, -0.05);
        } else if (preset === 'window') {
          _targetPos.set(0, 1.88, 2.18);
          _targetLook.set(0, 1.9, -2.0);
        } else if (preset === 'cinema') {
          _targetPos.set(0, 1.7, 2.85);
          _targetLook.set(0, 1.78, -1.4);
        } else {
          _targetPos.set(viewerBiasX * 0.7, 1.58, 3.36);
          _targetLook.set(0, 0.82, -0.12);
        }
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 4.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 4.5, dt);
      }

      controls.update();

      // Camera-aware architectural wall cutaway for unobstructed 360-degree viewing (left, right, front, and rear)
      leftWallGroup.visible = camera.position.x > -3.15;
      rightWallGroup.visible = camera.position.x < 3.15;
      const showBackWall = camera.position.z > -1.25;
      backWallGroup.visible = showBackWall;
      skyPlane.visible = showBackWall;
      cinemaScreenGroup.visible =
        showBackWall && (stateRef.current.mode === 'movie' || stateRef.current.mode === 'game');
      rainMesh.visible =
        showBackWall && (stateRef.current.theme === 'rainy_night' || stateRef.current.theme === 'christmas');

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      sceneRefs.current.rigA?.dispose();
      sceneRefs.current.rigB?.dispose();
      sceneRefs.current.skyTex?.dispose();
      sceneRefs.current.tvTex?.dispose();
      sceneRefs.current.photoTex?.dispose();
      sceneRefs.current.marbleTex?.dispose();
      controls.dispose();
      scene.traverse((obj) => {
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
      renderer.dispose();
    };
  }, []);

  // Seat name badges for non-blurred HUD clarity
  const leftLabel = presentA ? nameA : `Waiting for ${nameA} ❤️`;
  const rightLabel = presentB ? nameB : `Waiting for ${nameB} ❤️`;

  if (webglFailed) {
    return (
      <div className="relative w-full h-full overflow-hidden bg-[#0a0a12]">
        {backdropFallbackUrl ? (
          <img
            src={backdropFallbackUrl}
            alt="Couplegram cozy midnight room"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-80"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-b from-[#111322] via-[#0c0c14] to-[#07070b]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#07070b] via-transparent to-[#07070b]/50" />
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div
        ref={mountRef}
        className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D Couple Room"
      />

      {/* Interactive Object Hover Tooltip (no backdrop-blur over WebGL) */}
      {hoveredTip && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-1.5 rounded-xl bg-[#0d0d16]/95 border border-white/15 text-xs font-medium text-[#f5f2eb] shadow-xl -translate-x-1/2 -translate-y-full"
          style={{
            left: hoveredTip.x,
            top: Math.max(44, hoveredTip.y - 10),
          }}
        >
          {hoveredTip.label}
        </div>
      )}

      {/* Subtle Seat Presence Indicator Strip */}
      <div className="pointer-events-none absolute bottom-32 sm:bottom-36 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 px-3 py-1 rounded-full bg-[#0d0d14]/80 border border-white/10 text-[11px] text-[#dcd6cb]">
        <span className="inline-flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${presentA ? 'bg-emerald-400' : 'bg-white/30'}`} />
          <span className={presentA ? 'text-[#f5f2eb] font-medium' : 'text-[#9e9aa8]'}>{leftLabel}</span>
        </span>
        <span className="text-[#f28da0]" aria-hidden="true">❤️</span>
        <span className="inline-flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${presentB ? 'bg-emerald-400' : 'bg-white/30'}`} />
          <span className={presentB ? 'text-[#f5f2eb] font-medium' : 'text-[#9e9aa8]'}>{rightLabel}</span>
        </span>
      </div>
    </div>
  );
};
