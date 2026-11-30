import * as THREE from 'three';

export interface AABB3 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CylinderCollider {
  centerX: number;
  centerZ: number;
  radius: number;
  minY: number;
  maxY: number;
}

export interface SeatAnchor {
  seatX: number;
  seatTopY: number;
  seatFrontZ: number;
  backrestFrontZ: number;
  defaultYaw: number;
}

export interface RoomCollisionWorld {
  sofaSeat: AABB3;
  sofaBack: AABB3;
  sofaArmLeft: AABB3;
  sofaArmRight: AABB3;
  coffeeTable: CylinderCollider;
  seatA: SeatAnchor;
  seatB: SeatAnchor;
}

/**
 * Exact physical collision volumes matching CoupleRoom3D furniture geometry.
 * Sofa is positioned at (0, 0, -0.14); coffee table at (0, 0, 1.14).
 */
export const ROOM_COLLISION_WORLD: RoomCollisionWorld = {
  sofaSeat: {
    minX: -1.06,
    maxX: 1.06,
    minY: 0.23,
    maxY: 0.35, // Exact top of plush seat cushions
    minZ: -0.47,
    maxZ: 0.27, // Exact front edge of seat cushions
  },
  sofaBack: {
    minX: -1.26,
    maxX: 1.26,
    minY: 0.35,
    maxY: 0.84,
    minZ: -0.57,
    maxZ: -0.275, // Exact front surface of backrest cushions
  },
  sofaArmLeft: {
    minX: -1.27,
    maxX: -1.07,
    minY: 0.1,
    maxY: 0.64,
    minZ: -0.56,
    maxZ: 0.28,
  },
  sofaArmRight: {
    minX: 1.07,
    maxX: 1.27,
    minY: 0.1,
    maxY: 0.64,
    minZ: -0.56,
    maxZ: 0.28,
  },
  coffeeTable: {
    centerX: 0,
    centerZ: 1.14,
    radius: 0.655,
    minY: 0.0,
    maxY: 0.395,
  },
  seatA: {
    seatX: -0.55,
    seatTopY: 0.35,
    seatFrontZ: 0.27,
    backrestFrontZ: -0.275,
    defaultYaw: 0.14,
  },
  seatB: {
    seatX: 0.55,
    seatTopY: 0.35,
    seatFrontZ: 0.27,
    backrestFrontZ: -0.275,
    defaultYaw: -0.14,
  },
};

/**
 * Exact floor/rug height at world (x, z) so Foot IK plants shoes flush without floating or sinking.
 */
export function sampleFloorHeight(x: number, z: number): number {
  const dz = z - 0.34;
  const rSq = x * x + dz * dz;
  if (rSq <= 1.45 * 1.45) return 0.032; // Inner plush rug top
  if (rSq <= 2.05 * 2.05) return 0.016; // Outer rug top
  return 0.0; // Hardwood floor slab
}

export interface LegIKDimensions {
  hipHalfWidth: number;
  hipLocalY: number;
  hipLocalZ: number;
  thighLen: number;
  shinLen: number;
  thighRadius: number;
  ankleHeight: number;
  toeLength: number;
  torsoBackDepth: number;
  rootScale: number;
}

export interface SeatingSolution {
  pelvisWorldPos: THREE.Vector3;
  leftFootTargetWorld: THREE.Vector3;
  rightFootTargetWorld: THREE.Vector3;
  leftKneeWorld: THREE.Vector3;
  rightKneeWorld: THREE.Vector3;
  leftHipRotX: number;
  leftHipRotZ: number;
  leftKneeRotX: number;
  leftAnkleRotX: number;
  leftToeRotX: number;
  rightHipRotX: number;
  rightHipRotZ: number;
  rightKneeRotX: number;
  rightAnkleRotX: number;
  rightToeRotX: number;
  seatedSpineRecline: number;
}

// Pre-allocated scratch vectors for Leg IK (zero per-frame heap allocs)
const _hipW = new THREE.Vector3();
const _ankleW = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _rootQuat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _kneeEuler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Computes physically valid pelvis position & foot targets for Seated vs Standing states
 * BEFORE rendering, preventing thigh/shin/foot/backrest/armrest clipping across all avatar heights (0.9..1.1).
 */
export function computeSeatingAndFootTargets(
  seat: SeatAnchor,
  dims: LegIKDimensions,
  isStanding: boolean,
  danceBounceY: number,
  danceFootLiftL: number,
  danceFootLiftR: number,
  seatXOverride: number | null,
  yaw: number,
  outPelvisWorld: THREE.Vector3,
  outLeftFootWorld: THREE.Vector3,
  outRightFootWorld: THREE.Vector3,
): void {
  const s = dims.rootScale;
  const thighW = dims.thighLen * s;
  const shinW = dims.shinLen * s;
  const ankleH = dims.ankleHeight * s;
  const thighR = dims.thighRadius * s;
  const hipSpacing = dims.hipHalfWidth * s;

  // Clamp X inside sofa inner armrests when seated
  const rawX = seatXOverride ?? seat.seatX;
  const armClearHalf = hipSpacing + 0.085 * s;
  const safeMinX = ROOM_COLLISION_WORLD.sofaArmLeft.maxX + armClearHalf;
  const safeMaxX = ROOM_COLLISION_WORLD.sofaArmRight.minX - armClearHalf;
  const targetX = isStanding ? rawX : THREE.MathUtils.clamp(rawX, safeMinX, safeMaxX);

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  if (!isStanding) {
    // 1. Seated Pelvis: thighs & glutes rest flush ON TOP of sofa seat cushion (y = 0.35),
    //    and pelvis Z ensures knees overhang the front cushion edge (z = 0.27) while
    //    the lower back clears the backrest cushion (z = -0.275).
    const minHipZForBackrest = seat.backrestFrontZ + dims.torsoBackDepth * s + 0.025;
    const minHipZForKneeOverhang = seat.seatFrontZ - thighW * 0.87;
    const seatedHipWorldZ = Math.max(minHipZForBackrest, minHipZForKneeOverhang);
    const seatedHipWorldY = seat.seatTopY + thighR + 0.004 * s + danceBounceY;

    // Convert hip joint center back to root/hipsPivot world pos
    outPelvisWorld.set(
      targetX - sinY * dims.hipLocalZ * s,
      seatedHipWorldY - dims.hipLocalY * s,
      seatedHipWorldZ - cosY * dims.hipLocalZ * s,
    );

    // 2. Seated Foot Targets on rug floor: in front of sofa (z >= 0.36), clear of coffee table (z <= 0.445)
    const desiredFootForwardZ = Math.max(
      seat.seatFrontZ + 0.115,
      Math.min(seatedHipWorldZ + thighW * 0.96, 0.425),
    );
    const maxTableSafeZ =
      ROOM_COLLISION_WORLD.coffeeTable.centerZ - ROOM_COLLISION_WORLD.coffeeTable.radius - 0.06;
    const footWorldZ = Math.min(desiredFootForwardZ, maxTableSafeZ);

    const stanceSpread = hipSpacing * 1.15;
    const footLX = targetX - cosY * stanceSpread + sinY * 0.02;
    const footRX = targetX + cosY * stanceSpread + sinY * 0.02;
    const footLZ = footWorldZ + sinY * stanceSpread;
    const footRZ = footWorldZ - sinY * stanceSpread;

    outLeftFootWorld.set(footLX, sampleFloorHeight(footLX, footLZ) + ankleH + danceFootLiftL, footLZ);
    outRightFootWorld.set(footRX, sampleFloorHeight(footRX, footRZ) + ankleH + danceFootLiftR, footRZ);
  } else {
    // Standing cleanly on rug in front of sofa (z = 0.41, comfortably behind table edge 0.485)
    const standZ = 0.41;
    const stanceSpread = hipSpacing * 1.12;
    const footLX = targetX - cosY * stanceSpread;
    const footRX = targetX + cosY * stanceSpread;
    const footLZ = standZ + sinY * stanceSpread;
    const footRZ = standZ - sinY * stanceSpread;

    const floorL = sampleFloorHeight(footLX, footLZ);
    const floorR = sampleFloorHeight(footRX, footRZ);
    const baseFloor = Math.max(floorL, floorR);

    // Standing hip joint height leaves ~1.6cm natural knee softness so legs never lock straight
    const standingHipWorldY = baseFloor + ankleH + shinW + thighW - 0.016 * s + danceBounceY;
    outPelvisWorld.set(
      targetX - sinY * dims.hipLocalZ * s,
      standingHipWorldY - dims.hipLocalY * s,
      standZ - cosY * dims.hipLocalZ * s,
    );

    outLeftFootWorld.set(footLX, floorL + ankleH + danceFootLiftL, footLZ);
    outRightFootWorld.set(footRX, floorR + ankleH + danceFootLiftR, footRZ);
  }
}

/**
 * Solves 2-Bone Analytical Leg IK (Hip -> Knee -> Ankle -> Toe) in avatar root-yaw local space,
 * enforcing anatomical forward-only knee bending (+X flexion in [0.05, 2.32] rad)
 * and computing exact ankle & toe articulation so the forefoot/shoe stays planted on the floor.
 */
function solveSingleLegIK(
  side: -1 | 1,
  pelvisWorldPos: THREE.Vector3,
  avatarYaw: number,
  dims: LegIKDimensions,
  footTargetWorld: THREE.Vector3,
  footLiftHeight: number,
  isSeated: boolean,
  outKneeWorld: THREE.Vector3,
): { hipRotX: number; hipRotZ: number; kneeRotX: number; ankleRotX: number; toeRotX: number } {
  const s = dims.rootScale;
  const L1 = dims.thighLen * s;
  const L2 = dims.shinLen * s;

  _rootQuat.setFromAxisAngle(_upAxis, avatarYaw);
  _invQuat.copy(_rootQuat).invert();

  // Hip socket in world space
  _hipW
    .set(side * dims.hipHalfWidth * s, dims.hipLocalY * s, dims.hipLocalZ * s)
    .applyQuaternion(_rootQuat)
    .add(pelvisWorldPos);

  _ankleW.copy(footTargetWorld);

  // Convert Hip->Ankle vector into avatar-yaw-aligned local frame (+Z forward, +Y up)
  _delta.subVectors(_ankleW, _hipW).applyQuaternion(_invQuat);

  const rawDist = _delta.length();
  const minReach = Math.max(0.12 * s, Math.abs(L1 - L2) + 0.03 * s);
  const maxReach = L1 + L2 - 0.008 * s;
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  _localDir.copy(_delta);
  if (rawDist > 1e-5) _localDir.divideScalar(rawDist);
  else _localDir.set(0, -1, 0);

  // Subtle lateral hip splay Z when seated
  const hipRotZ = THREE.MathUtils.clamp(Math.atan2(_localDir.x, -_localDir.y) * 0.75, -0.3, 0.3);

  // Planar 2-bone solution in sagittal (Y, Z) plane
  const planarY = _localDir.y;
  const planarZ = _localDir.z;
  const aimAngle = Math.atan2(planarZ, -planarY);

  const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const alpha = Math.acos(cosAlpha);

  const cosKneeExt = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const kneeInterior = Math.acos(cosKneeExt);
  // Anatomical knee flexion: +X rotation bends lower leg BACKWARD (-Z) relative to thigh (+Z)
  const kneeFlexion = THREE.MathUtils.clamp(Math.PI - kneeInterior, 0.05, 2.32);

  let thighForwardAngle = aimAngle + alpha;
  if (isSeated) {
    // Prevent thigh from dipping into sofa cushion
    thighForwardAngle = THREE.MathUtils.clamp(thighForwardAngle, 1.32, 1.82);
  } else {
    thighForwardAngle = THREE.MathUtils.clamp(thighForwardAngle, -0.35, 1.45);
  }

  const hipRotX = -thighForwardAngle;
  const kneeRotX = kneeFlexion;

  // Keep shoe sole parallel to floor at rest; when heel lifts subtly (tap/dance), pitch foot slightly down and flex toes back onto floor
  const heelTapAngle = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(footLiftHeight / Math.max(0.06, dims.toeLength * s), 0, 0.65)), 0, 0.48);
  const ankleRotX = THREE.MathUtils.clamp(-(hipRotX + kneeRotX) + heelTapAngle, -0.68, 0.68);
  const toeRotX = THREE.MathUtils.clamp(-heelTapAngle, -0.52, 0.25);

  _kneeEuler.set(hipRotX, 0, hipRotZ, 'YXZ');
  outKneeWorld
    .set(0, -L1, 0)
    .applyEuler(_kneeEuler)
    .applyQuaternion(_rootQuat)
    .add(_hipW);

  return { hipRotX, hipRotZ, kneeRotX, ankleRotX, toeRotX };
}

export function solveFullLowerBodyIK(
  seat: SeatAnchor,
  dims: LegIKDimensions,
  isStanding: boolean,
  danceBounceY: number,
  danceFootLiftL: number,
  danceFootLiftR: number,
  seatXOverride: number | null,
  avatarYaw: number,
  out: SeatingSolution,
): void {
  computeSeatingAndFootTargets(
    seat,
    dims,
    isStanding,
    danceBounceY,
    danceFootLiftL,
    danceFootLiftR,
    seatXOverride,
    avatarYaw,
    out.pelvisWorldPos,
    out.leftFootTargetWorld,
    out.rightFootTargetWorld,
  );

  let lRes = solveSingleLegIK(
    -1,
    out.pelvisWorldPos,
    avatarYaw,
    dims,
    out.leftFootTargetWorld,
    danceFootLiftL,
    !isStanding,
    out.leftKneeWorld,
  );
  let rRes = solveSingleLegIK(
    1,
    out.pelvisWorldPos,
    avatarYaw,
    dims,
    out.rightFootTargetWorld,
    danceFootLiftR,
    !isStanding,
    out.rightKneeWorld,
  );

  if (!isStanding) {
    // Verify knees strictly clear the front face of sofa cushion (z >= seatFrontZ + 0.03)
    const minKneeZ = Math.min(out.leftKneeWorld.z, out.rightKneeWorld.z);
    if (minKneeZ < seat.seatFrontZ + 0.032) {
      const nudgeZ = seat.seatFrontZ + 0.038 - minKneeZ;
      out.leftFootTargetWorld.z = Math.min(out.leftFootTargetWorld.z + nudgeZ, 0.44);
      out.rightFootTargetWorld.z = Math.min(out.rightFootTargetWorld.z + nudgeZ, 0.44);
      lRes = solveSingleLegIK(
        -1,
        out.pelvisWorldPos,
        avatarYaw,
        dims,
        out.leftFootTargetWorld,
        danceFootLiftL,
        true,
        out.leftKneeWorld,
      );
      rRes = solveSingleLegIK(
        1,
        out.pelvisWorldPos,
        avatarYaw,
        dims,
        out.rightFootTargetWorld,
        danceFootLiftR,
        true,
        out.rightKneeWorld,
      );
    }
  }

  out.leftHipRotX = lRes.hipRotX;
  out.leftHipRotZ = lRes.hipRotZ;
  out.leftKneeRotX = lRes.kneeRotX;
  out.leftAnkleRotX = lRes.ankleRotX;
  out.leftToeRotX = lRes.toeRotX;

  out.rightHipRotX = rRes.hipRotX;
  out.rightHipRotZ = rRes.hipRotZ;
  out.rightKneeRotX = rRes.kneeRotX;
  out.rightAnkleRotX = rRes.ankleRotX;
  out.rightToeRotX = rRes.toeRotX;

  out.seatedSpineRecline = isStanding ? 0.0 : -0.055; // Upright seated posture gently supported by backrest
}

function clampOutOfAABB(pt: THREE.Vector3, box: AABB3, clearance: number): boolean {
  const minX = box.minX - clearance;
  const maxX = box.maxX + clearance;
  const minY = box.minY - clearance;
  const maxY = box.maxY + clearance;
  const minZ = box.minZ - clearance;
  const maxZ = box.maxZ + clearance;

  if (
    pt.x <= minX ||
    pt.x >= maxX ||
    pt.y <= minY ||
    pt.y >= maxY ||
    pt.z <= minZ ||
    pt.z >= maxZ
  ) {
    return false;
  }

  const dTop = maxY - pt.y;
  const dFront = maxZ - pt.z;
  const dLeft = pt.x - minX;
  const dRight = maxX - pt.x;

  const minPush = Math.min(dTop, dFront, dLeft, dRight);
  if (minPush === dTop) pt.y = maxY;
  else if (minPush === dFront) pt.z = maxZ;
  else if (minPush === dLeft) pt.x = minX;
  else pt.x = maxX;
  return true;
}

/**
 * World-space furniture collision protection for hands & limbs:
 * prevents penetration into Sofa Seat, Backrest, Armrests, Coffee Table, and Floor.
 */
export function enforceFurnitureHandCollision(
  worldPt: THREE.Vector3,
  handRadius = 0.045,
): string | null {
  let hit: string | null = null;

  // 1. Floor / Rug clearance
  const floorY = sampleFloorHeight(worldPt.x, worldPt.z);
  if (worldPt.y < floorY + handRadius) {
    worldPt.y = floorY + handRadius;
    hit = 'floor';
  }

  // 2. Sofa Seat, Backrest, Armrests
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaSeat, handRadius)) {
    hit = hit ? `${hit}+sofa_seat` : 'sofa_seat';
  }
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaBack, handRadius)) {
    hit = hit ? `${hit}+sofa_back` : 'sofa_back';
  }
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaArmLeft, handRadius)) {
    hit = hit ? `${hit}+sofa_armL` : 'sofa_armL';
  }
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaArmRight, handRadius)) {
    hit = hit ? `${hit}+sofa_armR` : 'sofa_armR';
  }

  // 3. Coffee Table Cylinder clearance
  const tbl = ROOM_COLLISION_WORLD.coffeeTable;
  if (worldPt.y >= tbl.minY && worldPt.y <= tbl.maxY + handRadius) {
    const dx = worldPt.x - tbl.centerX;
    const dz = worldPt.z - tbl.centerZ;
    const safeR = tbl.radius + handRadius;
    const dist = Math.hypot(dx, dz);
    if (dist < safeR) {
      if (worldPt.y >= tbl.maxY - 0.04) {
        worldPt.y = tbl.maxY + handRadius;
      } else if (dist > 1e-4) {
        worldPt.x = tbl.centerX + (dx / dist) * safeR;
        worldPt.z = tbl.centerZ + (dz / dist) * safeR;
      } else {
        worldPt.z = tbl.centerZ - safeR;
      }
      hit = hit ? `${hit}+table` : 'table';
    }
  }

  return hit;
}

/**
 * World-space furniture collision protection for elbows (pole vectors):
 * prevents elbows from clipping into the sofa backrest, armrests, or seat cushions.
 */
export function enforceFurnitureElbowCollision(
  worldPt: THREE.Vector3,
  elbowRadius = 0.044,
): boolean {
  let hit = false;
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaBack, elbowRadius)) hit = true;
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaSeat, elbowRadius)) hit = true;
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaArmLeft, elbowRadius)) hit = true;
  if (clampOutOfAABB(worldPt, ROOM_COLLISION_WORLD.sofaArmRight, elbowRadius)) hit = true;
  return hit;
}

export const DEBUG_SKELETON_SEGMENT_COUNT = 22;

export interface PhysicsDebugVisuals {
  group: THREE.Group;
  leftHandMarkerA: THREE.Mesh;
  rightHandMarkerA: THREE.Mesh;
  leftFootMarkerA: THREE.Mesh;
  rightFootMarkerA: THREE.Mesh;
  leftKneeMarkerA: THREE.Mesh;
  rightKneeMarkerA: THREE.Mesh;
  pelvisMarkerA: THREE.Mesh;
  leftHandMarkerB: THREE.Mesh;
  rightHandMarkerB: THREE.Mesh;
  leftFootMarkerB: THREE.Mesh;
  rightFootMarkerB: THREE.Mesh;
  leftKneeMarkerB: THREE.Mesh;
  rightKneeMarkerB: THREE.Mesh;
  pelvisMarkerB: THREE.Mesh;
  skeletonLinesA: THREE.LineSegments;
  skeletonLinesB: THREE.LineSegments;
  dispose: () => void;
}

function makeBoxWireframe(box: AABB3, color: number): THREE.LineSegments {
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const d = box.maxZ - box.minZ;
  const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 });
  const lines = new THREE.LineSegments(edges, mat);
  lines.position.set((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2);
  return lines;
}

export function createPhysicsDebugVisuals(): PhysicsDebugVisuals {
  const group = new THREE.Group();
  group.visible = false;

  // Furniture collision wireframes (Sofa Seat, Backrest, Armrests, Table, Floor Grid)
  group.add(makeBoxWireframe(ROOM_COLLISION_WORLD.sofaSeat, 0x34d399));
  group.add(makeBoxWireframe(ROOM_COLLISION_WORLD.sofaBack, 0x60a5fa));
  group.add(makeBoxWireframe(ROOM_COLLISION_WORLD.sofaArmLeft, 0x60a5fa));
  group.add(makeBoxWireframe(ROOM_COLLISION_WORLD.sofaArmRight, 0x60a5fa));

  const tbl = ROOM_COLLISION_WORLD.coffeeTable;
  const tblWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.CylinderGeometry(tbl.radius, tbl.radius, tbl.maxY, 24)),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.7 }),
  );
  tblWire.position.set(tbl.centerX, tbl.maxY / 2, tbl.centerZ);
  group.add(tblWire);

  const floorRing = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.CylinderGeometry(1.45, 1.45, 0.004, 32)),
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 }),
  );
  floorRing.position.set(0, 0.034, 0.34);
  group.add(floorRing);

  const makeMarker = (color: number, r = 0.028) =>
    new THREE.Mesh(
      new THREE.SphereGeometry(r, 8, 8),
      new THREE.MeshBasicMaterial({ color, depthTest: false }),
    );

  const leftHandMarkerA = makeMarker(0xf472b6);
  const rightHandMarkerA = makeMarker(0xf472b6);
  const leftFootMarkerA = makeMarker(0x34d399);
  const rightFootMarkerA = makeMarker(0x34d399);
  const leftKneeMarkerA = makeMarker(0x38bdf8, 0.022);
  const rightKneeMarkerA = makeMarker(0x38bdf8, 0.022);
  const pelvisMarkerA = makeMarker(0xfbbf24, 0.036);

  const leftHandMarkerB = makeMarker(0xa78bfa);
  const rightHandMarkerB = makeMarker(0xa78bfa);
  const leftFootMarkerB = makeMarker(0x34d399);
  const rightFootMarkerB = makeMarker(0x34d399);
  const leftKneeMarkerB = makeMarker(0x38bdf8, 0.022);
  const rightKneeMarkerB = makeMarker(0x38bdf8, 0.022);
  const pelvisMarkerB = makeMarker(0xfbbf24, 0.036);

  group.add(
    leftHandMarkerA,
    rightHandMarkerA,
    leftFootMarkerA,
    rightFootMarkerA,
    leftKneeMarkerA,
    rightKneeMarkerA,
    pelvisMarkerA,
    leftHandMarkerB,
    rightHandMarkerB,
    leftFootMarkerB,
    rightFootMarkerB,
    leftKneeMarkerB,
    rightKneeMarkerB,
    pelvisMarkerB,
  );

  // 22 bone segments = 44 vertices per avatar
  const makeSkelLines = (color: number) => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(DEBUG_SKELETON_SEGMENT_COUNT * 2 * 3), 3),
    );
    const lines = new THREE.LineSegments(
      geom,
      new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.94 }),
    );
    lines.frustumCulled = false;
    lines.renderOrder = 99;
    return lines;
  };

  const skeletonLinesA = makeSkelLines(0xfef08a);
  const skeletonLinesB = makeSkelLines(0xc4b5fd);
  group.add(skeletonLinesA, skeletonLinesB);

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return {
    group,
    leftHandMarkerA,
    rightHandMarkerA,
    leftFootMarkerA,
    rightFootMarkerA,
    leftKneeMarkerA,
    rightKneeMarkerA,
    pelvisMarkerA,
    leftHandMarkerB,
    rightHandMarkerB,
    leftFootMarkerB,
    rightFootMarkerB,
    leftKneeMarkerB,
    rightKneeMarkerB,
    pelvisMarkerB,
    skeletonLinesA,
    skeletonLinesB,
    dispose,
  };
}
