import * as THREE from 'three';
import type { AvatarActionType, RoomMode } from '../../types/couplegram';
import {
  enforceFurnitureElbowCollision,
  enforceFurnitureHandCollision,
} from './RoomCollisionPhysics';

export type AnimationPhase = 'idle' | 'starting' | 'main' | 'ending';
export type AvatarMoodExpression = 'neutral' | 'smile' | 'affectionate' | 'joyful' | 'surprise';

export interface ActionClipSpec {
  action: AvatarActionType;
  clipName: string;
  duration: number;
  looping: boolean;
  startEnd: number;
  mainEnd: number;
  blendInDuration: number;
  usesIK: boolean;
}

export const ACTION_CLIP_SPECS: Record<AvatarActionType, ActionClipSpec> = {
  idle: {
    action: 'idle',
    clipName: 'IdleBreathing',
    duration: 4.4,
    looping: true,
    startEnd: 0,
    mainEnd: 1,
    blendInDuration: 0.34,
    usesIK: true,
  },
  wave: {
    action: 'wave',
    clipName: 'WaveGreeting',
    duration: 2.15,
    looping: false,
    startEnd: 0.22,
    mainEnd: 0.78,
    blendInDuration: 0.25,
    usesIK: true,
  },
  heart: {
    action: 'heart',
    clipName: 'TwoHandHeart',
    duration: 2.6,
    looping: false,
    startEnd: 0.24,
    mainEnd: 0.76,
    blendInDuration: 0.26,
    usesIK: true,
  },
  kiss: {
    action: 'kiss',
    clipName: 'BlowKiss',
    duration: 1.95,
    looping: false,
    startEnd: 0.26,
    mainEnd: 0.72,
    blendInDuration: 0.22,
    usesIK: true,
  },
  love: {
    action: 'love',
    clipName: 'WarmLoveBloom',
    duration: 2.5,
    looping: false,
    startEnd: 0.24,
    mainEnd: 0.76,
    blendInDuration: 0.26,
    usesIK: true,
  },
  send_love: {
    action: 'send_love',
    clipName: 'WarmLoveOffer',
    duration: 2.5,
    looping: false,
    startEnd: 0.24,
    mainEnd: 0.76,
    blendInDuration: 0.26,
    usesIK: true,
  },
  hug: {
    action: 'hug',
    clipName: 'SeatedEmbraceHug',
    duration: 2.7,
    looping: false,
    startEnd: 0.25,
    mainEnd: 0.76,
    blendInDuration: 0.28,
    usesIK: true,
  },
  high_five: {
    action: 'high_five',
    clipName: 'SyncHighFive',
    duration: 1.75,
    looping: false,
    startEnd: 0.24,
    mainEnd: 0.72,
    blendInDuration: 0.2,
    usesIK: true,
  },
  dance: {
    action: 'dance',
    clipName: 'RhythmicDanceLoop',
    duration: 2.0,
    looping: true,
    startEnd: 0.16,
    mainEnd: 0.9,
    blendInDuration: 0.34,
    usesIK: true,
  },
  laugh: {
    action: 'laugh',
    clipName: 'JoyfulLaugh',
    duration: 2.05,
    looping: false,
    startEnd: 0.18,
    mainEnd: 0.8,
    blendInDuration: 0.22,
    usesIK: true,
  },
  clap: {
    action: 'clap',
    clipName: 'ApplauseClap',
    duration: 2.0,
    looping: false,
    startEnd: 0.18,
    mainEnd: 0.82,
    blendInDuration: 0.22,
    usesIK: true,
  },
  celebrate: {
    action: 'celebrate',
    clipName: 'CheerCelebrate',
    duration: 2.35,
    looping: false,
    startEnd: 0.2,
    mainEnd: 0.78,
    blendInDuration: 0.24,
    usesIK: true,
  },
  smile: {
    action: 'smile',
    clipName: 'WarmSmileNod',
    duration: 1.7,
    looping: false,
    startEnd: 0.2,
    mainEnd: 0.75,
    blendInDuration: 0.24,
    usesIK: true,
  },
  come_here: {
    action: 'come_here',
    clipName: 'ComeCloserBeckon',
    duration: 1.85,
    looping: false,
    startEnd: 0.22,
    mainEnd: 0.76,
    blendInDuration: 0.22,
    usesIK: true,
  },
  sit: {
    action: 'sit',
    clipName: 'SeatedTransition',
    duration: 0.8,
    looping: false,
    startEnd: 0.2,
    mainEnd: 0.8,
    blendInDuration: 0.3,
    usesIK: true,
  },
  stand: {
    action: 'stand',
    clipName: 'StandTransition',
    duration: 0.8,
    looping: false,
    startEnd: 0.2,
    mainEnd: 0.8,
    blendInDuration: 0.3,
    usesIK: true,
  },
};

/**
 * Dimensions in `chestPivot` local space for adult stylized human rig (~1.65m standing).
 */
export interface RigDimensions {
  shoulderHalfWidth: number;
  shoulderY: number; // Y offset of shoulder sockets inside chestPivot
  upperArmLen: number;
  forearmLen: number; // Forearm + palm center
  headY: number; // Y offset of head center inside chestPivot
  headSafeRadius: number;
  torsoRadiusX: number;
  torsoRadiusZ: number;
  hipHalfWidth: number;
  seatedLapMinY: number; // Minimum Y in chestPivot space so hands rest ON thighs, never inside
  baseScale: number;
}

export interface RigPoseSample {
  spineRot: THREE.Euler;
  chestRot: THREE.Euler;
  neckRot: THREE.Euler;
  headRot: THREE.Euler;
  pelvisOffsetY: number;
  danceFootLiftL: number;
  danceFootLiftR: number;
  leftClavicleZ: number;
  rightClavicleZ: number;
  leftHand: THREE.Vector3;
  leftPole: THREE.Vector3;
  leftWrist: THREE.Euler;
  leftFingerCurl: number;
  rightHand: THREE.Vector3;
  rightPole: THREE.Vector3;
  rightWrist: THREE.Euler;
  rightFingerCurl: number;
  eyeLookYaw: number;
  eyeLookPitch: number;
  breathFactor: number;
  expressionMood: AvatarMoodExpression;
}

export interface AvatarRuntimeContext {
  pose: 'sit' | 'stand';
  mode: RoomMode;
  isSlotB: boolean;
  lookAtPartner: number;
  musicPlaying?: boolean;
  partnerPresent: boolean;
  partnerWorldPos: THREE.Vector3;
  partnerHeadWorldPos?: THREE.Vector3;
  partnerChestWorldPos?: THREE.Vector3;
  partnerScale: number;
  coordinatedPartnerAction: boolean;
  highFiveWorldTarget: THREE.Vector3;
  hasWorldFurniture?: boolean;
}

export interface AnimDebugTelemetry {
  action: AvatarActionType;
  clipName: string;
  phase: AnimationPhase;
  progress: number;
  ikEnabled: boolean;
  collisionClampedCount: number;
  lastClampReason: string;
  jointLimitsStatus: string;
  avatarWorldPos: [number, number, number];
  partnerWorldPos: [number, number, number];
  pelvisWorldPos: [number, number, number];
  leftHandWorldPos: [number, number, number];
  rightHandWorldPos: [number, number, number];
  leftFootWorldPos: [number, number, number];
  rightFootWorldPos: [number, number, number];
  headWorldPos: [number, number, number];
}

// Pre-allocated scratch math objects (ZERO per-frame heap allocations)
const _vS = new THREE.Vector3();
const _vV = new THREE.Vector3();
const _vU = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vBend = new THREE.Vector3();
const _vElbowWorld = new THREE.Vector3();
const _vForearmWorld = new THREE.Vector3();
const _vBasisX = new THREE.Vector3();
const _vBasisY = new THREE.Vector3();
const _vBasisZ = new THREE.Vector3();
const _mRot = new THREE.Matrix4();
const _vHeadCenter = new THREE.Vector3();
const _vDelta = new THREE.Vector3();
const _vTmpWorld = new THREE.Vector3();
const _vPartnerHeadWorld = new THREE.Vector3();
const _vPartnerChestWorld = new THREE.Vector3();
const _vElbowLocal = new THREE.Vector3();
const _vElbowCheckWorld = new THREE.Vector3();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/**
 * 5-stage smooth envelope: 0 -> 1 over [0, startEnd], holds 1 over [startEnd, mainEnd], 1 -> 0 over [mainEnd, 1].
 */
function actionEnvelope(u: number, spec: ActionClipSpec): number {
  if (spec.looping) return 1;
  if (u <= 0 || u >= 1) return 0;
  if (u < spec.startEnd && spec.startEnd > 0) {
    return smoothstep01(u / spec.startEnd);
  }
  if (u > spec.mainEnd && spec.mainEnd < 1) {
    return smoothstep01((1 - u) / (1 - spec.mainEnd));
  }
  return 1;
}

/**
 * Analytical 2-bone arm IK in `chestPivot` local space.
 * Forearm bends STRICTLY forward around local +X (rotation.x in [-2.40, -0.05] rad)
 * so elbows NEVER hyperextend backward and hands never detach or twist impossibly.
 */
export function solveTwoBoneArmIK(
  side: -1 | 1,
  dims: RigDimensions,
  targetLocal: THREE.Vector3,
  poleDirLocal: THREE.Vector3,
  clavicleRaiseZ: number,
  outShoulderQuat: THREE.Quaternion,
): number {
  const L1 = dims.upperArmLen;
  const L2 = dims.forearmLen;
  const clavLiftY = Math.sin(Math.abs(clavicleRaiseZ)) * 0.04;
  _vS.set(side * dims.shoulderHalfWidth, dims.shoulderY + clavLiftY, 0);

  _vV.subVectors(targetLocal, _vS);
  const rawDist = _vV.length();
  const minDist = Math.max(0.09, Math.abs(L1 - L2) + 0.035);
  const maxDist = L1 + L2 - 0.008;
  const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  if (rawDist < 1e-5) {
    _vU.set(0, -1, 0);
  } else {
    _vU.copy(_vV).divideScalar(rawDist);
  }

  const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const cosElbowSupplement = THREE.MathUtils.clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
  const thetaFlex = THREE.MathUtils.clamp(Math.acos(cosElbowSupplement), 0.05, 2.4);

  _vPole.copy(poleDirLocal);
  if (_vPole.lengthSq() < 1e-5) {
    _vPole.set(side * 0.45, -0.65, -0.58);
  }
  _vPole.normalize();

  _vBend.copy(_vPole).addScaledVector(_vU, -_vPole.dot(_vU));
  if (_vBend.lengthSq() < 1e-4) {
    _vBend.set(side * 0.5, -0.55, -0.62);
    _vBend.addScaledVector(_vU, -_vBend.dot(_vU));
  }
  _vBend.normalize();

  _vElbowWorld.copy(_vU).multiplyScalar(cosAlpha).addScaledVector(_vBend, sinAlpha).normalize();

  _vForearmWorld
    .copy(_vU)
    .multiplyScalar(d)
    .addScaledVector(_vElbowWorld, -L1);
  if (_vForearmWorld.lengthSq() < 1e-5) {
    _vForearmWorld.copy(_vBend).negate();
  } else {
    _vForearmWorld.normalize();
  }

  _vBasisY.copy(_vElbowWorld).negate();
  _vBasisZ.copy(_vForearmWorld).addScaledVector(_vElbowWorld, -_vForearmWorld.dot(_vElbowWorld));
  if (_vBasisZ.lengthSq() < 1e-4) {
    _vBasisZ.copy(_vBend).negate();
    _vBasisZ.addScaledVector(_vElbowWorld, -_vBasisZ.dot(_vElbowWorld));
  }
  _vBasisZ.normalize();
  _vBasisX.crossVectors(_vBasisY, _vBasisZ).normalize();
  _vBasisZ.crossVectors(_vBasisX, _vBasisY).normalize();

  _mRot.makeBasis(_vBasisX, _vBasisY, _vBasisZ);
  outShoulderQuat.setFromRotationMatrix(_mRot);

  return -thetaFlex;
}

/**
 * Multi-layer collision protection in chestPivot & World Space:
 * 1. Self head sphere (prevents hands cutting into nose/cheeks/eyes/cranium)
 * 2. Self torso elliptical cylinder (prevents hands clipping through chest/waist/back)
 * 3. Self seated lap/thigh boundary (hands rest cleanly ON TOP of thighs when seated)
 * 4. World furniture collision (sofa seat, backrest, armrests, coffee table, floor/rug)
 * 5. Partner head & torso clearance (prevents hands penetrating partner mesh during hug/high_five)
 */
export function enforceHandCollisionGuard(
  targetLocal: THREE.Vector3,
  dims: RigDimensions,
  isSeated: boolean,
  chestPivot: THREE.Object3D,
  ctx: AvatarRuntimeContext,
  allowMouthProximity: boolean,
): string | null {
  let clampedReason: string | null = null;

  // 1. Self Head Sphere Clearance
  const headRadius = allowMouthProximity
    ? Math.max(0.145, dims.headSafeRadius - 0.015)
    : dims.headSafeRadius;
  _vHeadCenter.set(0, dims.headY, 0.01);
  _vDelta.subVectors(targetLocal, _vHeadCenter);
  const headDist = _vDelta.length();
  if (headDist < headRadius) {
    if (headDist < 1e-4) {
      _vDelta.set(targetLocal.x >= 0 ? 0.5 : -0.5, 0, 0.86);
    } else {
      _vDelta.divideScalar(headDist);
    }
    targetLocal.copy(_vHeadCenter).addScaledVector(_vDelta, headRadius);
    clampedReason = 'head_sphere';
  }

  // 2. Self Torso Elliptical Cylinder Clearance (chestPivot covers waist..shoulders y in [-0.23, 0.25])
  if (targetLocal.y >= -0.23 && targetLocal.y <= 0.255) {
    const rx = dims.torsoRadiusX;
    const rz = dims.torsoRadiusZ;
    const nx = targetLocal.x / rx;
    const nz = targetLocal.z / rz;
    const e = Math.hypot(nx, nz);
    if (e < 1.0) {
      if (e < 1e-4) {
        targetLocal.z = rz * 1.04;
      } else {
        const pushScale = 1.04 / e;
        targetLocal.x = nx * pushScale * rx;
        targetLocal.z = nz * pushScale * rz;
        if (targetLocal.z < 0 && targetLocal.z > -0.05) {
          targetLocal.z = Math.abs(targetLocal.z) + 0.04;
        }
      }
      clampedReason = clampedReason ? `${clampedReason}+torso` : 'torso_cyl';
    }
  }

  // 3. Self Seated Thigh Top Protection (hands sit ON thighs rather than sinking into thighs)
  if (isSeated && targetLocal.z > 0.08 && Math.abs(targetLocal.x) < dims.hipHalfWidth * 2.2) {
    if (targetLocal.y < dims.seatedLapMinY) {
      targetLocal.y = dims.seatedLapMinY;
      clampedReason = clampedReason ? `${clampedReason}+thigh_top` : 'thigh_top';
    }
  }

  // 4 & 5. World-Space Furniture + Partner Body Protection
  const needWorldCheck = Boolean(ctx.hasWorldFurniture) || ctx.partnerPresent;
  if (needWorldCheck) {
    chestPivot.localToWorld(_vTmpWorld.copy(targetLocal));
    let worldModified = false;

    if (ctx.hasWorldFurniture) {
      const furnHit = enforceFurnitureHandCollision(_vTmpWorld, 0.042);
      if (furnHit) {
        worldModified = true;
        clampedReason = clampedReason ? `${clampedReason}+${furnHit}` : furnHit;
      }
    }

    if (ctx.partnerPresent) {
      const pScale = ctx.partnerScale || 1.0;
      if (ctx.partnerHeadWorldPos) {
        _vPartnerHeadWorld.copy(ctx.partnerHeadWorldPos);
      } else {
        _vPartnerHeadWorld.set(
          ctx.partnerWorldPos.x,
          (ctx.pose === 'stand' ? 1.52 : 1.12) * pScale,
          ctx.partnerWorldPos.z + 0.01 * pScale,
        );
      }

      const pHeadSafe = 0.165 * pScale;
      _vDelta.subVectors(_vTmpWorld, _vPartnerHeadWorld);
      const pHeadDist = _vDelta.length();
      if (pHeadDist < pHeadSafe) {
        if (pHeadDist < 1e-4) _vDelta.set(0, 0.35, 0.93);
        else _vDelta.divideScalar(pHeadDist);
        _vTmpWorld.copy(_vPartnerHeadWorld).addScaledVector(_vDelta, pHeadSafe);
        worldModified = true;
        clampedReason = clampedReason ? `${clampedReason}+partner_head` : 'partner_head';
      }

      if (ctx.partnerChestWorldPos) {
        _vPartnerChestWorld.copy(ctx.partnerChestWorldPos);
      } else {
        _vPartnerChestWorld.set(
          ctx.partnerWorldPos.x,
          (ctx.pose === 'stand' ? 1.15 : 0.75) * pScale,
          ctx.partnerWorldPos.z,
        );
      }

      if (
        _vTmpWorld.y >= _vPartnerChestWorld.y - 0.25 * pScale &&
        _vTmpWorld.y <= _vPartnerChestWorld.y + 0.22 * pScale
      ) {
        const dx = _vTmpWorld.x - _vPartnerChestWorld.x;
        const dz = _vTmpWorld.z - _vPartnerChestWorld.z;
        const pTorsoR = 0.2 * pScale;
        const radial = Math.hypot(dx, dz);
        if (radial < pTorsoR) {
          if (radial < 1e-4) {
            _vTmpWorld.z += pTorsoR;
          } else {
            _vTmpWorld.x = _vPartnerChestWorld.x + (dx / radial) * pTorsoR;
            _vTmpWorld.z = _vPartnerChestWorld.z + (dz / radial) * pTorsoR;
          }
          worldModified = true;
          clampedReason = clampedReason ? `${clampedReason}+partner_torso` : 'partner_torso';
        }
      }
    }

    if (worldModified) {
      chestPivot.worldToLocal(targetLocal.copy(_vTmpWorld));
    }
  }

  return clampedReason;
}

/**
 * Computes candidate analytical elbow position and adjusts `poleLocal` so elbows
 * never penetrate the self torso or clip into the sofa backrest/armrests/seat when seated.
 */
export function enforceElbowPoleCollisionGuard(
  side: -1 | 1,
  dims: RigDimensions,
  targetLocal: THREE.Vector3,
  poleLocal: THREE.Vector3,
  clavicleRaiseZ: number,
  isSeated: boolean,
  chestPivot: THREE.Object3D,
  ctx: AvatarRuntimeContext,
): boolean {
  const L1 = dims.upperArmLen;
  const L2 = dims.forearmLen;
  const clavLiftY = Math.sin(Math.abs(clavicleRaiseZ)) * 0.04;
  _vS.set(side * dims.shoulderHalfWidth, dims.shoulderY + clavLiftY, 0);

  _vV.subVectors(targetLocal, _vS);
  const rawDist = _vV.length();
  const minDist = Math.max(0.09, Math.abs(L1 - L2) + 0.035);
  const maxDist = L1 + L2 - 0.008;
  const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  if (rawDist < 1e-5) _vU.set(0, -1, 0);
  else _vU.copy(_vV).divideScalar(rawDist);

  const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  let adjusted = false;
  for (let pass = 0; pass < 2; pass++) {
    _vPole.copy(poleLocal);
    if (_vPole.lengthSq() < 1e-5) _vPole.set(side * 0.45, -0.65, -0.58);
    _vPole.normalize();

    _vBend.copy(_vPole).addScaledVector(_vU, -_vPole.dot(_vU));
    if (_vBend.lengthSq() < 1e-4) {
      _vBend.set(side * 0.5, -0.55, -0.62);
      _vBend.addScaledVector(_vU, -_vBend.dot(_vU));
    }
    _vBend.normalize();

    _vElbowLocal
      .copy(_vS)
      .addScaledVector(_vU, L1 * cosAlpha)
      .addScaledVector(_vBend, L1 * sinAlpha);

    // 1. Self-torso clearance for elbow
    const rx = dims.torsoRadiusX * 0.96;
    const rz = dims.torsoRadiusZ * 0.94;
    if (_vElbowLocal.y >= -0.22 && _vElbowLocal.y <= 0.24) {
      const ex = _vElbowLocal.x / rx;
      const ez = _vElbowLocal.z / rz;
      const radial = Math.hypot(ex, ez);
      if (radial < 1.0) {
        poleLocal.x += side * 0.28;
        poleLocal.z -= 0.14;
        adjusted = true;
      }
    }

    // 2. Seated sofa backrest / armrest / seat cushion clearance in world space
    if (isSeated && ctx.hasWorldFurniture) {
      chestPivot.localToWorld(_vElbowCheckWorld.copy(_vElbowLocal));
      if (enforceFurnitureElbowCollision(_vElbowCheckWorld, 0.044)) {
        chestPivot.worldToLocal(_vTmpWorld.copy(_vElbowCheckWorld));
        poleLocal.x += THREE.MathUtils.clamp((_vTmpWorld.x - _vElbowLocal.x) * 4.2, -0.45, 0.45);
        poleLocal.y += THREE.MathUtils.clamp((_vTmpWorld.y - _vElbowLocal.y) * 4.2, -0.25, 0.45);
        poleLocal.z += THREE.MathUtils.clamp((_vTmpWorld.z - _vElbowLocal.z) * 4.8, -0.1, 0.58);
        adjusted = true;
      }
    }
  }

  return adjusted;
}

export function createEmptyPoseSample(): RigPoseSample {
  return {
    spineRot: new THREE.Euler(0, 0, 0, 'YXZ'),
    chestRot: new THREE.Euler(0, 0, 0, 'YXZ'),
    neckRot: new THREE.Euler(0, 0, 0, 'YXZ'),
    headRot: new THREE.Euler(0, 0, 0, 'YXZ'),
    pelvisOffsetY: 0,
    danceFootLiftL: 0,
    danceFootLiftR: 0,
    leftClavicleZ: 0,
    rightClavicleZ: 0,
    leftHand: new THREE.Vector3(-0.15, -0.135, 0.23),
    leftPole: new THREE.Vector3(-0.48, -0.45, -0.68),
    leftWrist: new THREE.Euler(0, 0, 0, 'YXZ'),
    leftFingerCurl: 0.35,
    rightHand: new THREE.Vector3(0.15, -0.135, 0.23),
    rightPole: new THREE.Vector3(0.48, -0.45, -0.68),
    rightWrist: new THREE.Euler(0, 0, 0, 'YXZ'),
    rightFingerCurl: 0.35,
    eyeLookYaw: 0,
    eyeLookPitch: 0,
    breathFactor: 0,
    expressionMood: 'neutral',
  };
}

function copyPoseSample(dst: RigPoseSample, src: RigPoseSample): void {
  dst.spineRot.copy(src.spineRot);
  dst.chestRot.copy(src.chestRot);
  dst.neckRot.copy(src.neckRot);
  dst.headRot.copy(src.headRot);
  dst.pelvisOffsetY = src.pelvisOffsetY;
  dst.danceFootLiftL = src.danceFootLiftL;
  dst.danceFootLiftR = src.danceFootLiftR;
  dst.leftClavicleZ = src.leftClavicleZ;
  dst.rightClavicleZ = src.rightClavicleZ;
  dst.leftHand.copy(src.leftHand);
  dst.leftPole.copy(src.leftPole);
  dst.leftWrist.copy(src.leftWrist);
  dst.leftFingerCurl = src.leftFingerCurl;
  dst.rightHand.copy(src.rightHand);
  dst.rightPole.copy(src.rightPole);
  dst.rightWrist.copy(src.rightWrist);
  dst.rightFingerCurl = src.rightFingerCurl;
  dst.eyeLookYaw = src.eyeLookYaw;
  dst.eyeLookPitch = src.eyeLookPitch;
  dst.breathFactor = src.breathFactor;
  dst.expressionMood = src.expressionMood;
}

function lerpEulerAngles(dst: THREE.Euler, a: THREE.Euler, b: THREE.Euler, t: number): void {
  dst.x = THREE.MathUtils.lerp(a.x, b.x, t);
  dst.y = THREE.MathUtils.lerp(a.y, b.y, t);
  dst.z = THREE.MathUtils.lerp(a.z, b.z, t);
}

export class AvatarActionStateMachine {
  public currentAction: AvatarActionType = 'idle';
  public currentPhase: AnimationPhase = 'idle';
  public actionElapsed = 0;
  public normalizedProgress = 0;
  public lastClampCount = 0;
  public lastClampReason = 'none';
  public jointLimitsStatus = 'OK';

  private crossfadeRemaining = 0;
  private crossfadeDuration = 0.25;
  private loopDancing = false;
  private lastSample: RigPoseSample = createEmptyPoseSample();
  private blendSnapshot: RigPoseSample = createEmptyPoseSample();
  private workSample: RigPoseSample = createEmptyPoseSample();

  private readonly phaseOffset: number;
  private readonly breathRate: number;
  private readonly breathModRate: number;
  private readonly breathPhase: number;

  constructor(isSlotB: boolean) {
    this.phaseOffset = isSlotB ? 1.85 : 0.35;
    this.breathRate = 1.24 + Math.random() * 0.28;
    this.breathModRate = 0.37 + Math.random() * 0.18;
    this.breathPhase = (isSlotB ? 1.9 : 0.35) + Math.random() * 1.4;
  }

  public get clipSpec(): ActionClipSpec {
    return ACTION_CLIP_SPECS[this.currentAction] || ACTION_CLIP_SPECS.idle;
  }

  public setDancingLoop(active: boolean): void {
    if (active === this.loopDancing) return;
    this.loopDancing = active;
    if (active) {
      if (this.currentAction !== 'dance') {
        this.trigger('dance', true);
      }
    } else if (this.currentAction === 'dance') {
      this.transitionTo('idle', 0.36);
    }
  }

  public trigger(action: AvatarActionType, fromDanceLoop = false): void {
    if (action === 'sit' || action === 'stand') {
      if (this.currentAction === 'dance') {
        this.loopDancing = false;
        this.transitionTo('idle', 0.32);
      }
      return;
    }

    if (action === 'idle') {
      this.loopDancing = false;
      this.transitionTo('idle', 0.32);
      return;
    }

    if (action === 'dance' && !fromDanceLoop) {
      this.loopDancing = true;
    }

    this.transitionTo(action, ACTION_CLIP_SPECS[action]?.blendInDuration ?? 0.25);
  }

  private transitionTo(next: AvatarActionType, blendSec: number): void {
    copyPoseSample(this.blendSnapshot, this.lastSample);
    this.crossfadeDuration = Math.max(0.18, blendSec);
    this.crossfadeRemaining = this.crossfadeDuration;
    this.currentAction = next;
    this.actionElapsed = 0;
    this.normalizedProgress = 0;
    this.currentPhase = next === 'idle' ? 'idle' : 'starting';
  }

  public step(
    elapsed: number,
    dt: number,
    dims: RigDimensions,
    ctx: AvatarRuntimeContext,
    chestPivot: THREE.Object3D,
    outPose: RigPoseSample,
  ): void {
    const spec = this.clipSpec;

    if (this.currentAction === 'idle') {
      if (this.loopDancing) {
        this.transitionTo('dance', 0.32);
      } else {
        this.currentPhase = 'idle';
        this.normalizedProgress = 0;
      }
    }

    if (this.currentAction !== 'idle') {
      this.actionElapsed += dt;
      if (spec.looping) {
        const cyclePos = (this.actionElapsed % spec.duration) / spec.duration;
        this.normalizedProgress = cyclePos;
        this.currentPhase = this.actionElapsed < spec.duration * spec.startEnd ? 'starting' : 'main';
      } else {
        const u = this.actionElapsed / Math.max(0.2, spec.duration);
        if (u >= 1) {
          this.transitionTo(this.loopDancing ? 'dance' : 'idle', 0.26);
        } else {
          this.normalizedProgress = u;
          if (u < spec.startEnd) this.currentPhase = 'starting';
          else if (u < spec.mainEnd) this.currentPhase = 'main';
          else this.currentPhase = 'ending';
        }
      }
    }

    this.evaluateSample(elapsed, dims, ctx, chestPivot, this.workSample);

    if (this.crossfadeRemaining > 0) {
      this.crossfadeRemaining = Math.max(0, this.crossfadeRemaining - dt);
      const alpha = smoothstep01(1 - this.crossfadeRemaining / this.crossfadeDuration);
      lerpEulerAngles(outPose.spineRot, this.blendSnapshot.spineRot, this.workSample.spineRot, alpha);
      lerpEulerAngles(outPose.chestRot, this.blendSnapshot.chestRot, this.workSample.chestRot, alpha);
      lerpEulerAngles(outPose.neckRot, this.blendSnapshot.neckRot, this.workSample.neckRot, alpha);
      lerpEulerAngles(outPose.headRot, this.blendSnapshot.headRot, this.workSample.headRot, alpha);
      outPose.pelvisOffsetY = THREE.MathUtils.lerp(
        this.blendSnapshot.pelvisOffsetY,
        this.workSample.pelvisOffsetY,
        alpha,
      );
      outPose.danceFootLiftL = THREE.MathUtils.lerp(
        this.blendSnapshot.danceFootLiftL,
        this.workSample.danceFootLiftL,
        alpha,
      );
      outPose.danceFootLiftR = THREE.MathUtils.lerp(
        this.blendSnapshot.danceFootLiftR,
        this.workSample.danceFootLiftR,
        alpha,
      );
      outPose.leftClavicleZ = THREE.MathUtils.lerp(
        this.blendSnapshot.leftClavicleZ,
        this.workSample.leftClavicleZ,
        alpha,
      );
      outPose.rightClavicleZ = THREE.MathUtils.lerp(
        this.blendSnapshot.rightClavicleZ,
        this.workSample.rightClavicleZ,
        alpha,
      );
      outPose.leftHand.lerpVectors(this.blendSnapshot.leftHand, this.workSample.leftHand, alpha);
      outPose.leftPole.lerpVectors(this.blendSnapshot.leftPole, this.workSample.leftPole, alpha);
      lerpEulerAngles(outPose.leftWrist, this.blendSnapshot.leftWrist, this.workSample.leftWrist, alpha);
      outPose.leftFingerCurl = THREE.MathUtils.lerp(
        this.blendSnapshot.leftFingerCurl,
        this.workSample.leftFingerCurl,
        alpha,
      );
      outPose.rightHand.lerpVectors(this.blendSnapshot.rightHand, this.workSample.rightHand, alpha);
      outPose.rightPole.lerpVectors(this.blendSnapshot.rightPole, this.workSample.rightPole, alpha);
      lerpEulerAngles(outPose.rightWrist, this.blendSnapshot.rightWrist, this.workSample.rightWrist, alpha);
      outPose.rightFingerCurl = THREE.MathUtils.lerp(
        this.blendSnapshot.rightFingerCurl,
        this.workSample.rightFingerCurl,
        alpha,
      );
      outPose.eyeLookYaw = THREE.MathUtils.lerp(this.blendSnapshot.eyeLookYaw, this.workSample.eyeLookYaw, alpha);
      outPose.eyeLookPitch = THREE.MathUtils.lerp(
        this.blendSnapshot.eyeLookPitch,
        this.workSample.eyeLookPitch,
        alpha,
      );
      outPose.breathFactor = THREE.MathUtils.lerp(
        this.blendSnapshot.breathFactor,
        this.workSample.breathFactor,
        alpha,
      );
      outPose.expressionMood = this.workSample.expressionMood;
    } else {
      copyPoseSample(outPose, this.workSample);
    }

    // Hard Post-Blend Hand & Furniture Collision Guard
    const isSeated = ctx.pose === 'sit';
    const allowMouth = this.currentAction === 'kiss';
    let clamps = 0;
    let lastReason = 'none';

    const cL = enforceHandCollisionGuard(outPose.leftHand, dims, isSeated, chestPivot, ctx, false);
    if (cL) {
      clamps += 1;
      lastReason = `L:${cL}`;
    }
    const cR = enforceHandCollisionGuard(outPose.rightHand, dims, isSeated, chestPivot, ctx, allowMouth);
    if (cR) {
      clamps += 1;
      lastReason = cL ? `${lastReason}, R:${cR}` : `R:${cR}`;
    }

    // Elbow / Pole Furniture & Self-Torso Clearance
    const eL = enforceElbowPoleCollisionGuard(
      -1,
      dims,
      outPose.leftHand,
      outPose.leftPole,
      outPose.leftClavicleZ,
      isSeated,
      chestPivot,
      ctx,
    );
    const eR = enforceElbowPoleCollisionGuard(
      1,
      dims,
      outPose.rightHand,
      outPose.rightPole,
      outPose.rightClavicleZ,
      isSeated,
      chestPivot,
      ctx,
    );
    if (eL || eR) {
      clamps += 1;
      if (lastReason === 'none') {
        lastReason = eL && eR ? 'L+R:elbow_guard' : eL ? 'L:elbow_guard' : 'R:elbow_guard';
      }
    }

    // Strict Anatomical Joint Limit Enforcement across Spine, Chest, Neck, Head, Clavicle, Wrists
    let clampedJoint = false;
    const clampAxis = (v: number, min: number, max: number) => {
      if (v < min) {
        clampedJoint = true;
        return min;
      }
      if (v > max) {
        clampedJoint = true;
        return max;
      }
      return v;
    };

    outPose.spineRot.x = clampAxis(outPose.spineRot.x, -0.22, 0.28);
    outPose.spineRot.y = clampAxis(outPose.spineRot.y, -0.35, 0.35);
    outPose.spineRot.z = clampAxis(outPose.spineRot.z, -0.18, 0.18);

    outPose.chestRot.x = clampAxis(outPose.chestRot.x, -0.18, 0.24);
    outPose.chestRot.y = clampAxis(outPose.chestRot.y, -0.32, 0.32);
    outPose.chestRot.z = clampAxis(outPose.chestRot.z, -0.16, 0.16);

    outPose.neckRot.x = clampAxis(outPose.neckRot.x, -0.24, 0.24);
    outPose.neckRot.y = clampAxis(outPose.neckRot.y, -0.4, 0.4);
    outPose.neckRot.z = clampAxis(outPose.neckRot.z, -0.2, 0.2);

    outPose.headRot.x = clampAxis(outPose.headRot.x, -0.34, 0.34);
    outPose.headRot.y = clampAxis(outPose.headRot.y, -0.52, 0.52);
    outPose.headRot.z = clampAxis(outPose.headRot.z, -0.28, 0.28);

    outPose.leftClavicleZ = clampAxis(outPose.leftClavicleZ, -0.18, 0.26);
    outPose.rightClavicleZ = clampAxis(outPose.rightClavicleZ, -0.26, 0.18);

    outPose.leftWrist.x = clampAxis(outPose.leftWrist.x, -0.78, 0.78);
    outPose.leftWrist.y = clampAxis(outPose.leftWrist.y, -1.05, 1.05);
    outPose.leftWrist.z = clampAxis(outPose.leftWrist.z, -0.62, 0.62);

    outPose.rightWrist.x = clampAxis(outPose.rightWrist.x, -0.78, 0.78);
    outPose.rightWrist.y = clampAxis(outPose.rightWrist.y, -1.05, 1.05);
    outPose.rightWrist.z = clampAxis(outPose.rightWrist.z, -0.62, 0.62);

    outPose.leftFingerCurl = THREE.MathUtils.clamp(outPose.leftFingerCurl, 0.05, 1.0);
    outPose.rightFingerCurl = THREE.MathUtils.clamp(outPose.rightFingerCurl, 0.05, 1.0);
    outPose.eyeLookYaw = THREE.MathUtils.clamp(outPose.eyeLookYaw, -0.35, 0.35);
    outPose.eyeLookPitch = THREE.MathUtils.clamp(outPose.eyeLookPitch, -0.2, 0.2);

    this.lastClampCount = clamps;
    this.lastClampReason = lastReason;
    this.jointLimitsStatus = clampedJoint ? 'CLAMPED_SAFE' : 'OK';
    copyPoseSample(this.lastSample, outPose);
  }

  private evaluateSample(
    elapsed: number,
    dims: RigDimensions,
    ctx: AvatarRuntimeContext,
    chestPivot: THREE.Object3D,
    out: RigPoseSample,
  ): void {
    const t = elapsed + this.phaseOffset;
    const isSeated = ctx.pose === 'sit';
    const sx = dims.shoulderHalfWidth;
    const towardSign = ctx.isSlotB ? -1 : 1;

    // --- Realistic Randomized Sine-Wave Idle Breathing + Micro Posture Weight Shift ---
    const breathPrimary = Math.sin(elapsed * this.breathRate + this.breathPhase);
    const breathDepthMod = 0.84 + 0.16 * Math.sin(elapsed * this.breathModRate + this.breathPhase * 0.7);
    const breathWave = breathPrimary * breathDepthMod;
    const shoulderInhale = Math.max(0, breathWave + 0.22) * 0.82;
    const weightShift = Math.sin(t * 0.42);
    let spineX = (isSeated ? -0.042 : 0.015) + breathWave * 0.018;
    let spineZ = weightShift * 0.018;
    let spineY = 0;

    let chestX = breathWave * 0.028;
    let chestZ = weightShift * 0.012;
    let chestY = 0;

    let neckY = Math.sin(t * 0.52) * 0.055;
    let neckX = breathWave * -0.014 + Math.sin(t * 0.75) * 0.016;
    let neckZ = Math.sin(t * 0.4) * 0.015;

    let headY = Math.sin(t * 0.55) * 0.085;
    let headX = Math.sin(t * 0.85) * 0.025;
    let headZ = Math.sin(t * 0.45) * 0.016;

    // Subtle natural eye saccades so gaze feels alive rather than frozen
    const saccadePulse = Math.sin(elapsed * 0.72 + this.phaseOffset) * 0.65 +
      Math.sin(elapsed * 2.15 + this.phaseOffset * 1.4) * 0.35;
    let eyeYaw = saccadePulse * 0.032;
    let eyePitch = Math.sin(elapsed * 0.55 + this.phaseOffset * 0.8) * 0.022;
    let mood: AvatarMoodExpression = 'neutral';

    if (ctx.mode === 'music' && ctx.musicPlaying !== false) {
      headX += Math.sin(elapsed * 5.0 + this.phaseOffset) * 0.045;
      chestZ += Math.sin(elapsed * 2.5 + this.phaseOffset) * 0.032;
      mood = 'smile';
    } else if (ctx.mode === 'date') {
      spineX += 0.038;
      mood = 'affectionate';
    } else if (ctx.mode === 'chill') {
      spineX -= 0.025;
      headZ += Math.sin(elapsed * 0.7 + this.phaseOffset) * 0.028;
      mood = 'smile';
    } else if (ctx.mode === 'memory') {
      spineX += 0.022;
      headZ += Math.sin(elapsed * 0.5 + this.phaseOffset) * 0.02;
      mood = 'affectionate';
    } else if (ctx.mode === 'game') {
      spineX += 0.065;
    }

    // Look-at IK & subtle affectionate tilt when partner is present
    if (ctx.lookAtPartner > 0.01 && ctx.partnerPresent) {
      neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.14, ctx.lookAtPartner);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.24, ctx.lookAtPartner);
      headZ = THREE.MathUtils.lerp(headZ, -towardSign * 0.055, ctx.lookAtPartner);
      chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.08, ctx.lookAtPartner);
      spineZ = THREE.MathUtils.lerp(spineZ, -towardSign * 0.025, ctx.lookAtPartner);
      eyeYaw = THREE.MathUtils.lerp(eyeYaw, towardSign * 0.22 + saccadePulse * 0.018, ctx.lookAtPartner);
      if (mood === 'neutral') mood = 'smile';
    }

    // Natural relaxed cozy seated hands resting warmly ON TOP of thighs (fingers curving gently forward/downward)
    if (isSeated) {
      const lapX = Math.max(0.112, dims.hipHalfWidth * 1.15);
      const lapY = dims.seatedLapMinY + 0.018 + breathWave * 0.005;
      if (ctx.isSlotB) {
        // Girl cozy seated poise: relaxed hands resting gracefully near center/thighs
        out.leftHand.set(-lapX * 0.86, lapY + 0.012, 0.258);
        out.rightHand.set(lapX * 0.96, lapY + 0.006, 0.242);
        out.leftWrist.set(-0.34, 0.16, 0.1);
        out.rightWrist.set(-0.32, -0.16, -0.1);
      } else {
        // Boy relaxed lounge poise: hands resting smoothly forward on thighs with natural finger drape
        out.leftHand.set(-lapX * 0.98, lapY + 0.006, 0.25);
        out.rightHand.set(lapX * 0.92, lapY + 0.008, 0.255);
        out.leftWrist.set(-0.36, 0.14, 0.08);
        out.rightWrist.set(-0.36, -0.14, -0.08);
      }
      out.leftPole.set(-0.56, -0.45, -0.68);
      out.rightPole.set(0.56, -0.45, -0.68);
      out.leftFingerCurl = 0.44;
      out.rightFingerCurl = 0.44;
    } else {
      const hangX = sx + 0.068;
      out.leftHand.set(-hangX, -0.24 + breathWave * 0.008, 0.072);
      out.rightHand.set(hangX, -0.24 + breathWave * 0.008, 0.072);
      out.leftPole.set(-0.52, -0.58, -0.62);
      out.rightPole.set(0.52, -0.58, -0.62);
      out.leftWrist.set(-0.08, 0, 0.08);
      out.rightWrist.set(-0.08, 0, -0.08);
      out.leftFingerCurl = 0.36;
      out.rightFingerCurl = 0.36;
    }

    out.leftClavicleZ = shoulderInhale * 0.036;
    out.rightClavicleZ = -shoulderInhale * 0.036;
    out.breathFactor = breathWave;
    out.pelvisOffsetY = 0;
    out.danceFootLiftL = 0;
    out.danceFootLiftR = 0;

    const act = this.currentAction;
    if (act === 'idle') {
      out.spineRot.set(spineX, spineY, spineZ);
      out.chestRot.set(chestX, chestY, chestZ);
      out.neckRot.set(neckX, neckY, neckZ);
      out.headRot.set(headX, headY, headZ);
      out.eyeLookYaw = eyeYaw;
      out.eyeLookPitch = eyePitch;
      out.expressionMood = mood;
      return;
    }

    const spec = ACTION_CLIP_SPECS[act];
    const u = this.normalizedProgress;
    const env = actionEnvelope(u, spec);

    // --- Distinct Choreographies Mapped 1:1 per Action (chestPivot space) ---
    if (act === 'wave') {
      const waveFreq = 11.2;
      const sway = Math.sin(this.actionElapsed * waveFreq);
      const bob = Math.cos(this.actionElapsed * waveFreq) * 0.024;
      const waveX = sx + 0.175 + sway * 0.068;
      const waveY = 0.48 + bob;
      const waveZ = 0.16;

      out.rightHand.lerp(_vS.set(waveX, waveY, waveZ), env);
      out.rightPole.set(0.74, -0.65, -0.22);
      out.rightWrist.set(0.05 * env, (ctx.partnerPresent ? -towardSign * 0.16 : 0), sway * 0.32 * env);
      out.rightFingerCurl = THREE.MathUtils.lerp(out.rightFingerCurl, 0.1, env);
      out.rightClavicleZ = -0.14 * env;

      chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.16, env);
      chestZ = THREE.MathUtils.lerp(chestZ, -0.06, env);
      neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.14, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.24, env);
      headZ = THREE.MathUtils.lerp(headZ, 0.08, env);
      eyeYaw = towardSign * 0.24 * env;
      mood = 'joyful';
    } else if (act === 'heart') {
      // Two-hand heart framed strictly in front of upper chest (z = 0.305, y = 0.215)
      const pulse = 1 + Math.sin(this.actionElapsed * 6.5) * 0.012;
      const hx = 0.05 * pulse;
      const hy = 0.215;
      const hz = 0.305;

      out.leftHand.lerp(_vS.set(-hx, hy, hz), env);
      out.rightHand.lerp(_vS.set(hx, hy, hz), env);
      out.leftPole.set(-0.78, -0.42, -0.35);
      out.rightPole.set(0.78, -0.42, -0.35);
      out.leftWrist.set(-0.22 * env, 0.54 * env, -0.42 * env);
      out.rightWrist.set(-0.22 * env, -0.54 * env, 0.42 * env);
      out.leftFingerCurl = THREE.MathUtils.lerp(out.leftFingerCurl, 0.58, env);
      out.rightFingerCurl = THREE.MathUtils.lerp(out.rightFingerCurl, 0.58, env);
      out.leftClavicleZ = 0.08 * env;
      out.rightClavicleZ = -0.08 * env;

      spineX = THREE.MathUtils.lerp(spineX, 0.06, env);
      chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.18, env);
      neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.12, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.22, env);
      headZ = THREE.MathUtils.lerp(headZ, towardSign * 0.08, env);
      eyeYaw = towardSign * 0.22 * env;
      mood = 'affectionate';
    } else if (act === 'kiss') {
      // Phase 1: hand pauses cleanly in front of lips (never penetrating face); Phase 2: blows kiss toward partner!
      const blowPhase = smoothstep01((u - 0.3) / 0.34);
      let destX = 0.18 * towardSign + 0.075;
      let destY = 0.385;
      let destZ = 0.39;
      if (ctx.partnerPresent && ctx.partnerHeadWorldPos) {
        _vTmpWorld.copy(ctx.partnerHeadWorldPos);
        chestPivot.worldToLocal(_vTmpWorld);
        const dirLen = Math.max(0.1, _vTmpWorld.length());
        destX = THREE.MathUtils.clamp((_vTmpWorld.x / dirLen) * 0.32, -0.28, 0.28);
        destY = THREE.MathUtils.clamp(0.37 + (_vTmpWorld.y - 0.45) * 0.25, 0.28, 0.48);
        destZ = THREE.MathUtils.clamp((_vTmpWorld.z / dirLen) * 0.36 + 0.14, 0.28, 0.42);
      }

      const kissX = THREE.MathUtils.lerp(0.054, destX, blowPhase);
      const kissY = THREE.MathUtils.lerp(0.398, destY, blowPhase);
      const kissZ = THREE.MathUtils.lerp(0.242, destZ, blowPhase);

      out.rightHand.lerp(_vS.set(kissX, kissY, kissZ), env);
      out.rightPole.set(0.7, -0.54, -0.3);
      out.rightWrist.set(
        THREE.MathUtils.lerp(-0.24, 0.38, blowPhase) * env,
        -0.3 * env,
        0,
      );
      out.rightFingerCurl = THREE.MathUtils.lerp(0.42, 0.08, blowPhase);
      out.rightClavicleZ = -0.1 * env;

      spineX = THREE.MathUtils.lerp(spineX, THREE.MathUtils.lerp(-0.04, 0.12, blowPhase), env);
      chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.22, env);
      neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.14, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.26, env);
      headX = THREE.MathUtils.lerp(headX, THREE.MathUtils.lerp(-0.08, 0.04, blowPhase), env);
      headZ = THREE.MathUtils.lerp(headZ, 0.07, env);
      eyeYaw = towardSign * 0.24 * env;
      mood = 'affectionate';
    } else if (act === 'love' || act === 'send_love') {
      // Phase 1: warm gather over heart (chest center); Phase 2: graceful open-arm bloom toward partner
      const bloom = smoothstep01((u - 0.28) / 0.36);
      const targetXL = THREE.MathUtils.lerp(-0.082, -sx - 0.165, bloom);
      const targetXR = THREE.MathUtils.lerp(0.082, sx + 0.165, bloom);
      const targetY = THREE.MathUtils.lerp(0.14, 0.26, bloom);
      const targetZ = THREE.MathUtils.lerp(0.25, 0.32, bloom);

      out.leftHand.lerp(_vS.set(targetXL, targetY, targetZ), env);
      out.rightHand.lerp(_vS.set(targetXR, targetY, targetZ), env);
      out.leftPole.set(-0.7, -0.55, -0.45);
      out.rightPole.set(0.7, -0.55, -0.45);
      out.leftWrist.set(0.32 * bloom * env, 0.32 * env, -0.18 * env);
      out.rightWrist.set(0.32 * bloom * env, -0.32 * env, 0.18 * env);
      out.leftFingerCurl = THREE.MathUtils.lerp(0.45, 0.12, bloom);
      out.rightFingerCurl = THREE.MathUtils.lerp(0.45, 0.12, bloom);

      chestX = THREE.MathUtils.lerp(chestX, 0.08 * bloom, env);
      chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.2, env);
      neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.14, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.24, env);
      headZ = THREE.MathUtils.lerp(headZ, -towardSign * 0.09, env);
      eyeYaw = towardSign * 0.22 * env;
      mood = 'affectionate';
    } else if (act === 'hug') {
      if (ctx.partnerPresent && ctx.coordinatedPartnerAction) {
        // Coordinated Side-Hug using dynamic partner chest position so arms wrap AROUND outside torso
        const wrap = smoothstep01((u - 0.12) / 0.26);
        const sideSign = ctx.isSlotB ? -1 : 1;

        if (ctx.partnerChestWorldPos) {
          // Near shoulder/upper-back wrap vs opposite waist wrap (asymmetric Y & partner-scaled X/Z avoids arm clash)
          const pChest = ctx.partnerChestWorldPos;
          const pScale = ctx.partnerScale || 1.0;
          _vTmpWorld.set(
            pChest.x + sideSign * 0.13 * pScale,
            pChest.y + (ctx.isSlotB ? 0.14 : -0.02) * pScale,
            pChest.z - 0.22 * pScale,
          );
          chestPivot.worldToLocal(_vTmpWorld);
          const innerOpenX = sideSign * (sx + 0.16);
          const innerTargetX = THREE.MathUtils.lerp(innerOpenX, _vTmpWorld.x, wrap);
          const innerTargetY = THREE.MathUtils.lerp(0.18, _vTmpWorld.y, wrap);
          const innerTargetZ = THREE.MathUtils.lerp(0.28, Math.max(-0.08, _vTmpWorld.z), wrap);

          _vTmpWorld.set(
            pChest.x - sideSign * 0.15 * pScale,
            pChest.y + (ctx.isSlotB ? -0.03 : 0.15) * pScale,
            pChest.z + 0.17 * pScale,
          );
          chestPivot.worldToLocal(_vTmpWorld);
          const outerOpenX = -sideSign * (sx + 0.14);
          const outerTargetX = THREE.MathUtils.lerp(outerOpenX, _vTmpWorld.x, wrap);
          const outerTargetY = THREE.MathUtils.lerp(0.16, _vTmpWorld.y, wrap);
          const outerTargetZ = THREE.MathUtils.lerp(0.26, _vTmpWorld.z, wrap);

          if (ctx.isSlotB) {
            out.leftHand.lerp(_vS.set(innerTargetX, innerTargetY, innerTargetZ), env);
            out.rightHand.lerp(_vS.set(outerTargetX, outerTargetY, outerTargetZ), env);
          } else {
            out.rightHand.lerp(_vS.set(innerTargetX, innerTargetY, innerTargetZ), env);
            out.leftHand.lerp(_vS.set(outerTargetX, outerTargetY, outerTargetZ), env);
          }
        } else {
          out.leftHand.lerp(_vS.set(-0.08, 0.16, 0.34), env);
          out.rightHand.lerp(_vS.set(0.08, 0.24, 0.34), env);
        }

        out.leftPole.set(-0.82, -0.38, -0.32);
        out.rightPole.set(0.82, -0.38, -0.32);
        out.leftFingerCurl = 0.55;
        out.rightFingerCurl = 0.55;

        spineX = THREE.MathUtils.lerp(spineX, 0.14, env);
        chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.2, env);
        neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.12, env);
        headY = THREE.MathUtils.lerp(headY, towardSign * 0.22, env);
        // Opposite head tilts keep cheeks safely clear of partner's head
        headZ = THREE.MathUtils.lerp(headZ, ctx.isSlotB ? 0.16 : -0.16, env);
        mood = 'affectionate';
      } else {
        out.leftHand.lerp(_vS.set(0.11, 0.16, 0.24), env);
        out.rightHand.lerp(_vS.set(-0.11, 0.11, 0.26), env);
        out.leftPole.set(-0.72, -0.45, -0.35);
        out.rightPole.set(0.72, -0.45, -0.35);
        spineX = THREE.MathUtils.lerp(spineX, 0.08, env);
        headZ = THREE.MathUtils.lerp(headZ, 0.09, env);
        mood = 'affectionate';
      }
    } else if (act === 'high_five') {
      const isRightReach = !ctx.isSlotB;
      if (ctx.partnerPresent && ctx.coordinatedPartnerAction) {
        const strike = smoothstep01((u - 0.18) / 0.26);
        const recoil = u > 0.5 ? Math.sin(Math.min(1, (u - 0.5) / 0.25) * Math.PI) * 0.065 : 0;

        _vTmpWorld.copy(ctx.highFiveWorldTarget);
        const avgScale = 0.5 * (dims.baseScale + (ctx.partnerScale || 1));
        const palmOffset = 0.028 * avgScale;
        // 2.8cm scaled palm-face offset prevents hand mesh clipping across any height scale
        _vTmpWorld.x += (ctx.isSlotB ? palmOffset : -palmOffset) + (ctx.isSlotB ? recoil : -recoil);
        chestPivot.worldToLocal(_vTmpWorld);

        const windupX = (isRightReach ? 1 : -1) * (sx + 0.14);
        const windupY = 0.42;
        const windupZ = 0.04;

        const targetX = THREE.MathUtils.lerp(windupX, _vTmpWorld.x, strike);
        const targetY = THREE.MathUtils.lerp(windupY, _vTmpWorld.y, strike);
        const targetZ = THREE.MathUtils.lerp(windupZ, _vTmpWorld.z, strike);

        if (isRightReach) {
          out.rightHand.lerp(_vS.set(targetX, targetY, targetZ), env);
          out.rightPole.set(0.74, -0.58, -0.28);
          out.rightWrist.set(0.1 * env, -0.84 * env, 0.14 * env);
          out.rightFingerCurl = 0.08;
          out.rightClavicleZ = -0.14 * env;
        } else {
          out.leftHand.lerp(_vS.set(targetX, targetY, targetZ), env);
          out.leftPole.set(-0.74, -0.58, -0.28);
          out.leftWrist.set(0.1 * env, 0.84 * env, -0.14 * env);
          out.leftFingerCurl = 0.08;
          out.leftClavicleZ = 0.14 * env;
        }
      } else {
        const reachPos = _vS.set(isRightReach ? sx + 0.06 : -(sx + 0.06), 0.48, 0.26);
        if (isRightReach) {
          out.rightHand.lerp(reachPos, env);
          out.rightPole.set(0.68, -0.55, -0.3);
          out.rightFingerCurl = 0.08;
        } else {
          out.leftHand.lerp(reachPos, env);
          out.leftPole.set(-0.68, -0.55, -0.3);
          out.leftFingerCurl = 0.08;
        }
      }

      chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.24, env);
      spineX = THREE.MathUtils.lerp(spineX, 0.08, env);
      neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.14, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.26, env);
      eyeYaw = towardSign * 0.24 * env;
      mood = 'joyful';
    } else if (act === 'dance') {
      // Believable Seated Dance (shoulders, torso groove, head nod, arms, floor-planted toe taps)
      // or full Standing Dance when ctx.pose === 'stand' — legs NEVER clip through the sofa!
      const beat = elapsed * 5.8 + this.phaseOffset * 0.35;
      const bounce = Math.abs(Math.sin(beat));
      const sway = Math.sin(beat * 0.5);

      out.pelvisOffsetY = isSeated ? bounce * 0.012 : bounce * 0.042;
      out.danceFootLiftL = Math.max(0, Math.sin(beat)) * (isSeated ? 0.022 : 0.042);
      out.danceFootLiftR = Math.max(0, -Math.sin(beat)) * (isSeated ? 0.022 : 0.042);

      spineZ = sway * 0.095;
      spineY = Math.sin(beat * 0.5 + 0.4) * 0.14;
      spineX = (isSeated ? -0.02 : 0.03) + Math.cos(beat) * 0.035;

      chestZ = sway * 0.085;
      chestY = Math.sin(beat * 0.5 + 0.8) * 0.17;
      neckY = -chestY * 0.45;
      headY = -spineY * 0.35 + sway * 0.11;
      headZ = -sway * 0.095;
      headX = Math.sin(beat * 2) * 0.042;

      out.leftClavicleZ = Math.max(0, Math.sin(beat)) * 0.11;
      out.rightClavicleZ = -Math.max(0, -Math.sin(beat)) * 0.11;

      const lLift = Math.max(0, Math.sin(beat));
      const rLift = Math.max(0, -Math.sin(beat));
      out.leftHand.set(-sx - 0.105 + sway * 0.05, 0.1 + lLift * 0.27, 0.24 + lLift * 0.06);
      out.rightHand.set(sx + 0.105 + sway * 0.05, 0.1 + rLift * 0.27, 0.24 + rLift * 0.06);
      out.leftPole.set(-0.7, -0.5, -0.45);
      out.rightPole.set(0.7, -0.5, -0.45);
      out.leftWrist.set(0, 0, Math.sin(beat) * 0.24);
      out.rightWrist.set(0, 0, Math.cos(beat) * 0.24);
      out.leftFingerCurl = 0.28;
      out.rightFingerCurl = 0.28;
      mood = 'joyful';
    } else if (act === 'laugh') {
      const ch = Math.sin(this.actionElapsed * 14.5);
      spineX = THREE.MathUtils.lerp(spineX, -0.09 + ch * 0.05, env);
      chestX = THREE.MathUtils.lerp(chestX, -0.06 + ch * 0.04, env);
      headX = THREE.MathUtils.lerp(headX, -0.14 + Math.sin(this.actionElapsed * 16.5) * 0.07, env);
      out.leftHand.lerp(_vS.set(-0.125, 0.08 + Math.abs(ch) * 0.04, 0.25), env);
      out.rightHand.lerp(_vS.set(0.125, 0.08 + Math.abs(ch) * 0.04, 0.25), env);
      out.leftPole.set(-0.68, -0.48, -0.46);
      out.rightPole.set(0.68, -0.48, -0.46);
      mood = 'joyful';
    } else if (act === 'clap') {
      const clapWave = Math.abs(Math.sin(this.actionElapsed * 11.5));
      const gap = 0.036 + (1 - clapWave) * 0.11;
      out.leftHand.lerp(_vS.set(-gap, 0.16, 0.29), env);
      out.rightHand.lerp(_vS.set(gap, 0.16, 0.29), env);
      out.leftPole.set(-0.7, -0.48, -0.46);
      out.rightPole.set(0.7, -0.48, -0.46);
      out.leftWrist.set(0, 0.45 * env, 0);
      out.rightWrist.set(0, -0.45 * env, 0);
      out.leftFingerCurl = 0.15;
      out.rightFingerCurl = 0.15;
      spineX = THREE.MathUtils.lerp(spineX, 0.05, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.2, env);
      mood = 'joyful';
    } else if (act === 'celebrate') {
      const cheer = Math.sin(this.actionElapsed * 8.5);
      out.pelvisOffsetY = Math.abs(cheer) * 0.045 * env;
      out.leftHand.lerp(_vS.set(-sx - 0.12, 0.5 + cheer * 0.05, 0.16), env);
      out.rightHand.lerp(_vS.set(sx + 0.12, 0.5 - cheer * 0.05, 0.16), env);
      out.leftPole.set(-0.7, -0.58, -0.3);
      out.rightPole.set(0.7, -0.58, -0.3);
      out.leftClavicleZ = 0.16 * env;
      out.rightClavicleZ = -0.16 * env;
      out.leftFingerCurl = 0.12;
      out.rightFingerCurl = 0.12;
      headX = THREE.MathUtils.lerp(headX, -0.09, env);
      mood = 'joyful';
    } else if (act === 'smile') {
      headZ = THREE.MathUtils.lerp(headZ, towardSign * 0.1 + Math.sin(this.actionElapsed * 3.5) * 0.04, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.25, env);
      neckY = THREE.MathUtils.lerp(neckY, towardSign * 0.12, env);
      spineX = THREE.MathUtils.lerp(spineX, 0.05, env);
      eyeYaw = towardSign * 0.24 * env;
      mood = 'smile';
    } else if (act === 'come_here') {
      const curl = Math.abs(Math.sin(this.actionElapsed * 7.5));
      out.rightHand.lerp(_vS.set(sx * 0.78, 0.22 + curl * 0.04, 0.34 - curl * 0.09), env);
      out.rightPole.set(0.58, -0.54, -0.45);
      out.rightWrist.set(curl * 0.55 * env, 0, 0);
      out.rightFingerCurl = THREE.MathUtils.lerp(0.1, 0.72, curl);
      spineX = THREE.MathUtils.lerp(spineX, 0.08, env);
      chestY = THREE.MathUtils.lerp(chestY, towardSign * 0.16, env);
      headY = THREE.MathUtils.lerp(headY, towardSign * 0.24, env);
      eyeYaw = towardSign * 0.22 * env;
      mood = 'smile';
    }

    out.spineRot.set(spineX, spineY, spineZ);
    out.chestRot.set(chestX, chestY, chestZ);
    out.neckRot.set(neckX, neckY, neckZ);
    out.headRot.set(headX, headY, headZ);
    out.eyeLookYaw = eyeYaw;
    out.eyeLookPitch = eyePitch;
    out.expressionMood = mood;
  }
}
