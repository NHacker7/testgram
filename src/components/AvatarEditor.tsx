import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Check, Heart, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  ACCESSORY_COLORS,
  AVATAR_PRESETS,
  BODY_SHAPE_OPTIONS,
  BOTTOM_COLORS,
  DEFAULT_AVATAR_A,
  DEFAULT_AVATAR_B,
  FEMALE_HAIR_STYLES,
  HAIR_COLORS,
  HEIGHT_OPTIONS,
  MALE_HAIR_STYLES,
  NEUTRAL_HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
} from '../constants/coupleData';
import { Avatar2DCharacter } from './Avatar2DCharacter';
import {
  buildAvatarRig,
  getActiveAccessories,
  normalizeAvatarConfig,
  type AvatarRigInstance,
} from './three/Avatar3DBuilder';
import { updateUserProfile } from '../services/coupleService';
import { realtimeClient } from '../services/webrtcService';
import { toFriendlyError } from '../services/firebase';
import type {
  AvatarAccessoryId,
  AvatarActionType,
  AvatarBaseModel,
  AvatarConfig,
  AvatarEyeStyle,
  AvatarEyebrowStyle,
  AvatarFaceDetail,
  AvatarFaceShape,
  AvatarHairStyle,
  AvatarMouthStyle,
  AvatarNoseStyle,
  AvatarOutfitStyle,
  CoupleData,
  UserProfile,
} from '../types/couplegram';

export interface AvatarEditorProps {
  profile: UserProfile;
  couple?: CoupleData | null;
  mode?: 'inline' | 'modal';
  title?: string;
  onClose?: () => void;
  onSaved?: (config: AvatarConfig) => void;
  onToast?: (title: string, subtitle?: string) => void;
}

type EditorTab = 'body' | 'face' | 'hair' | 'outfit' | 'accessories';

const PRESENTATION_OPTIONS: { id: AvatarBaseModel; label: string; badge: string }[] = [
  { id: 'male', label: 'Male', badge: '👨' },
  { id: 'female', label: 'Female', badge: '👩' },
  { id: 'neutral', label: 'Neutral', badge: '🧑' },
];

const OUTFIT_OPTIONS: { id: AvatarOutfitStyle; label: string }[] = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'sweater', label: 'Sweater' },
  { id: 'tshirt', label: 'T-Shirt' },
  { id: 'shirt', label: 'Shirt' },
  { id: 'jacket', label: 'Jacket' },
  { id: 'casual', label: 'Casual' },
  { id: 'formal', label: 'Formal' },
  { id: 'traditional', label: 'Traditional' },
  { id: 'couple_hoodie', label: 'Couple Hoodie' },
  { id: 'couple_date', label: 'Couple Date' },
];

const ACCESSORY_OPTIONS: { id: AvatarAccessoryId; label: string; emoji: string }[] = [
  { id: 'watch', label: 'Watch', emoji: '⌚' },
  { id: 'necklace', label: 'Necklace', emoji: '📿' },
  { id: 'earrings', label: 'Earrings', emoji: '✨' },
  { id: 'hair_clip', label: 'Hair Clip', emoji: '🎀' },
  { id: 'cap', label: 'Cap', emoji: '🧢' },
  { id: 'beanie', label: 'Beanie', emoji: '🧶' },
  { id: 'glasses', label: 'Glasses', emoji: '👓' },
  { id: 'sunglasses', label: 'Shades', emoji: '🕶️' },
  { id: 'headphones', label: 'Headphones', emoji: '🎧' },
  { id: 'crown', label: 'Crown', emoji: '👑' },
];

const ALL_HAIR_STYLES = Array.from(
  new Map(
    [...MALE_HAIR_STYLES, ...FEMALE_HAIR_STYLES, ...NEUTRAL_HAIR_STYLES].map((h) => [h.id, h]),
  ).values(),
);

export const AvatarEditor: React.FC<AvatarEditorProps> = ({
  profile,
  couple,
  mode = 'inline',
  title,
  onClose,
  onSaved,
  onToast,
}) => {
  const [avatar, setAvatar] = useState<AvatarConfig>(() =>
    normalizeAvatarConfig(profile.avatarConfig),
  );
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('3d');
  const [tab, setTab] = useState<EditorTab>('body');
  const [showAllHair, setShowAllHair] = useState(false);
  const [previewPose, setPreviewPose] = useState<'stand' | 'sit'>('stand');
  const [previewAction, setPreviewAction] = useState<AvatarActionType>('idle');
  const [saving, setSaving] = useState(false);
  const hasUnsavedRef = useRef(false);
  const prevUidRef = useRef(profile.uid);

  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<AvatarRigInstance | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const actionRef = useRef<{ action: AvatarActionType; progress: number }>({
    action: 'idle',
    progress: 0,
  });
  const poseRef = useRef<'stand' | 'sit'>('stand');
  poseRef.current = previewPose;

  const updateAvatarDraft = (updater: AvatarConfig | ((prev: AvatarConfig) => AvatarConfig)) => {
    hasUnsavedRef.current = true;
    setAvatar(updater);
  };

  // Keep synced if authenticated profile switches or Firestore updates before unsaved local edits
  useEffect(() => {
    if (prevUidRef.current !== profile.uid) {
      prevUidRef.current = profile.uid;
      hasUnsavedRef.current = false;
      setAvatar(normalizeAvatarConfig(profile.avatarConfig));
      return;
    }
    if (!hasUnsavedRef.current) {
      setAvatar(normalizeAvatarConfig(profile.avatarConfig));
    }
  }, [profile.uid, profile.avatarConfig]);

  const triggerPreviewAction = (act: AvatarActionType) => {
    setPreviewAction(act);
    actionRef.current = { action: act, progress: 1 };
    window.setTimeout(() => {
      setPreviewAction((curr) => (curr === act ? 'idle' : curr));
    }, 1800);
  };

  // Mount optional 3D Preview Stage only when 3D view toggle is selected
  useEffect(() => {
    if (viewMode !== '3d') return;
    const container = previewMountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const glProbe = document.createElement('canvas').getContext('webgl2');
      if (!glProbe) return true;
      const ext = glProbe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : glProbe.RENDERER;
      const gpu = String(glProbe.getParameter(param));
      glProbe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setViewMode('2d');
      return;
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setViewMode('2d');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const w = container.clientWidth || 320;
    const h = container.clientHeight || 320;
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = !isSoftwareGl;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 30);
    camera.position.set(0, 1.04, 2.72);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.target.set(0, 0.86, 0);
    controls.minDistance = 1.45;
    controls.maxDistance = 4.25;
    controls.minPolarAngle = Math.PI * 0.2;
    controls.maxPolarAngle = Math.PI * 0.56;

    const hemi = new THREE.HemisphereLight(0xc8d6ff, 0x2b1d22, 0.78);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffead6, 1.32);
    key.position.set(2.2, 3.4, 3.3);
    key.castShadow = !isSoftwareGl;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.45);
    fill.position.set(-2.4, 1.8, 2.4);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xe09bb8, 0.85);
    rim.position.set(-2.3, 2.4, -2.4);
    scene.add(rim);

    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x1a1926,
      roughness: 0.45,
      metalness: 0.25,
    });
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.08, 36), stageMat);
    stage.position.set(0, -0.04, 0);
    stage.receiveShadow = true;
    scene.add(stage);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd95f76,
      transparent: true,
      opacity: 0.45,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.64, 0.67, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.002, 0);
    scene.add(ring);

    const benchMat = new THREE.MeshStandardMaterial({
      color: 0x5c4a72,
      roughness: 0.85,
    });
    const studioSeat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.35, 0.48), benchMat);
    studioSeat.position.set(0, 0.175, -0.02);
    studioSeat.castShadow = true;
    studioSeat.receiveShadow = true;
    studioSeat.visible = poseRef.current === 'sit';
    scene.add(studioSeat);

    const initialRig = buildAvatarRig(avatar, false);
    scene.add(initialRig.group);
    rigRef.current = initialRig;

    const clock = new THREE.Clock();
    let rafId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        rafId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          rafId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          rafId = window.setTimeout(cb, 80);
        }
      };
      rafId = window.setTimeout(poll, 5);
    };

    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      if (actionRef.current.progress > 0) {
        actionRef.current.progress = Math.max(0, actionRef.current.progress - dt * 0.48);
        if (actionRef.current.progress === 0) {
          actionRef.current.action = 'idle';
        }
      }

      studioSeat.visible = poseRef.current === 'sit';
      rigRef.current?.update(elapsed, dt, {
        pose: poseRef.current,
        mode: 'hangout',
        action: actionRef.current.action,
        actionProgress: actionRef.current.progress,
        lookAtPartner: 0,
        isSlotB: false,
      });

      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(animate);
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };
    animate();

    const onResize = () => {
      if (!container || disposed) return;
      const nw = container.clientWidth || 320;
      const nh = container.clientHeight || 320;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      rigRef.current?.dispose();
      rigRef.current = null;
      sceneRef.current = null;
      stage.geometry.dispose();
      stageMat.dispose();
      ring.geometry.dispose();
      ringMat.dispose();
      studioSeat.geometry.dispose();
      benchMat.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, [viewMode]);

  // Rebuild 3D rig smoothly whenever avatar changes while 3D view is active
  useEffect(() => {
    if (viewMode !== '3d') return;
    const scene = sceneRef.current;
    if (!scene) return;
    if (rigRef.current) {
      scene.remove(rigRef.current.group);
      rigRef.current.dispose();
    }
    const nextRig = buildAvatarRig(avatar, false);
    scene.add(nextRig.group);
    rigRef.current = nextRig;
  }, [avatar, viewMode]);

  const handleSelectBaseModel = (nextModel: AvatarBaseModel) => {
    const groupList =
      nextModel === 'male'
        ? MALE_HAIR_STYLES
        : nextModel === 'female'
          ? FEMALE_HAIR_STYLES
          : NEUTRAL_HAIR_STYLES;
    const isCompatible = groupList.some((h) => h.id === avatar.hairStyle);
    const fallbackHair: AvatarHairStyle =
      nextModel === 'male' ? 'side_part' : nextModel === 'female' ? 'wavy' : 'medium';

    updateAvatarDraft((prev) => {
      const usingStarterOutfit =
        (prev.outfit === DEFAULT_AVATAR_A.outfit && prev.outfitColor === DEFAULT_AVATAR_A.outfitColor) ||
        (prev.outfit === DEFAULT_AVATAR_B.outfit && prev.outfitColor === DEFAULT_AVATAR_B.outfitColor);

      const nextOutfit = usingStarterOutfit
        ? nextModel === 'female'
          ? DEFAULT_AVATAR_B.outfit
          : DEFAULT_AVATAR_A.outfit
        : prev.outfit;
      const nextOutfitColor = usingStarterOutfit
        ? nextModel === 'female'
          ? DEFAULT_AVATAR_B.outfitColor
          : DEFAULT_AVATAR_A.outfitColor
        : prev.outfitColor;
      const nextBottomColor = usingStarterOutfit
        ? nextModel === 'female'
          ? DEFAULT_AVATAR_B.bottomColor
          : DEFAULT_AVATAR_A.bottomColor
        : prev.bottomColor;

      const starterAcc: AvatarAccessoryId[] =
        nextModel === 'female' ? ['earrings', 'necklace'] : nextModel === 'male' ? ['watch'] : prev.accessories || [];

      return {
        ...prev,
        baseModel: nextModel,
        bodyType:
          usingStarterOutfit && nextModel === 'male'
            ? DEFAULT_AVATAR_A.bodyType
            : usingStarterOutfit && nextModel === 'female'
              ? DEFAULT_AVATAR_B.bodyType
              : prev.bodyType,
        heightScale:
          usingStarterOutfit && nextModel === 'male'
            ? DEFAULT_AVATAR_A.heightScale
            : usingStarterOutfit && nextModel === 'female'
              ? DEFAULT_AVATAR_B.heightScale
              : prev.heightScale,
        hairStyle: isCompatible ? prev.hairStyle : fallbackHair,
        hairColor:
          usingStarterOutfit &&
          (prev.hairColor === DEFAULT_AVATAR_A.hairColor || prev.hairColor === DEFAULT_AVATAR_B.hairColor)
            ? nextModel === 'female'
              ? DEFAULT_AVATAR_B.hairColor
              : DEFAULT_AVATAR_A.hairColor
            : prev.hairColor,
        skinTone:
          usingStarterOutfit &&
          (prev.skinTone === DEFAULT_AVATAR_A.skinTone || prev.skinTone === DEFAULT_AVATAR_B.skinTone)
            ? nextModel === 'female'
              ? DEFAULT_AVATAR_B.skinTone
              : DEFAULT_AVATAR_A.skinTone
            : prev.skinTone,
        outfit: nextOutfit,
        outfitColor: nextOutfitColor,
        bottomColor: nextBottomColor,
        accessories: usingStarterOutfit ? starterAcc : prev.accessories,
        accessory: usingStarterOutfit ? starterAcc[0] || 'none' : prev.accessory,
        accessoryColor:
          usingStarterOutfit && nextModel === 'female'
            ? DEFAULT_AVATAR_B.accessoryColor
            : usingStarterOutfit && nextModel === 'male'
              ? DEFAULT_AVATAR_A.accessoryColor
              : prev.accessoryColor,
        eyebrowStyle:
          usingStarterOutfit && nextModel === 'male'
            ? 'thick'
            : usingStarterOutfit && nextModel === 'female'
              ? 'soft'
              : prev.eyebrowStyle,
        presetName:
          usingStarterOutfit && nextModel === 'male'
            ? 'Boy Cozy'
            : usingStarterOutfit && nextModel === 'female'
              ? 'Girl Cozy'
              : prev.presetName,
        faceDetail:
          nextModel === 'male' && prev.faceDetail === 'blush'
            ? 'none'
            : nextModel === 'female' && (prev.faceDetail === 'beard' || prev.faceDetail === 'stubble')
              ? 'blush'
              : prev.faceDetail,
      };
    });
  };

  const filteredHairStyles = useMemo(() => {
    if (showAllHair) return ALL_HAIR_STYLES;
    if (avatar.baseModel === 'male') return MALE_HAIR_STYLES;
    if (avatar.baseModel === 'female') return FEMALE_HAIR_STYLES;
    return NEUTRAL_HAIR_STYLES;
  }, [avatar.baseModel, showAllHair]);

  const activeAccessories = getActiveAccessories(avatar);

  const toggleAccessory = (acc: AvatarAccessoryId) => {
    const next = new Set(activeAccessories);
    if (next.has(acc)) next.delete(acc);
    else next.add(acc);
    const arr = Array.from(next);
    updateAvatarDraft({
      ...avatar,
      accessories: arr,
      accessory: arr[0] || 'none',
    });
  };

  const handleSave = async () => {
    setSaving(true);
    const finalized: AvatarConfig = {
      ...normalizeAvatarConfig(avatar),
      customizedAt: Date.now(),
    };
    try {
      // Strictly save ONLY to the current authenticated user's profile & own partner snapshot
      await updateUserProfile(profile.uid, { avatarConfig: finalized }, couple);
      hasUnsavedRef.current = false;
      setAvatar(finalized);
      if (couple) {
        realtimeClient.send({
          type: 'avatar:updated',
          avatarConfig: finalized,
        });
      }
      onToast?.('Avatar saved ❤️', 'Your character is synced across your profile and Couple Room.');
      onSaved?.(finalized);
      onClose?.();
    } catch (err) {
      onToast?.('Could not save avatar', toFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const editorBody = (
    <div className="space-y-6">
      {/* Step 1: Visual Avatar Presentation Selector + Live 2D/3D Stage */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        {/* Centered / Left Visual Stage */}
        <div className="lg:col-span-5 rounded-3xl bg-[#0e0e17] border border-white/10 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#f28da0] font-semibold">
                {profile.displayName}&apos;s Avatar
              </p>
              <p className="text-xs text-[#9e9aa8]">
                {viewMode === '2d' ? 'Live 2D Studio Preview' : 'Drag to rotate 360° 3D rig'}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {viewMode === '3d' && (
                <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-xl border border-white/10">
                  {(['stand', 'sit'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPreviewPose(p)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-medium capitalize ${
                        previewPose === p ? 'bg-[#9d84d4] text-white' : 'text-[#9e9aa8]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}

              {/* 2D / 3D Inspection Switch */}
              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-xl border border-white/10">
                {(['2d', '3d'] as const).map((vm) => (
                  <button
                    key={vm}
                    type="button"
                    onClick={() => setViewMode(vm)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold uppercase transition-colors ${
                      viewMode === vm
                        ? 'bg-[#d95f76] text-white'
                        : 'text-[#9e9aa8] hover:text-white'
                    }`}
                  >
                    {vm}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Model Switcher + Preview Canvas */}
          <div className="flex items-center gap-1.5 bg-white/[0.04] p-1 rounded-2xl border border-white/10">
            {PRESENTATION_OPTIONS.map((opt) => {
              const active = (avatar.baseModel || 'neutral') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectBaseModel(opt.id)}
                  className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#d95f76] text-white'
                      : 'text-[#9e9aa8] hover:text-white hover:bg-white/5'
                  }`}
                >
                  {opt.badge} {opt.label}
                </button>
              );
            })}
          </div>

          {/* Preview Canvas / 2D Stage */}
          <div className="relative w-full h-64 sm:h-72 rounded-2xl overflow-hidden bg-gradient-to-b from-[#1a182b] via-[#12111d] to-[#0a0a11] border border-white/5 flex items-center justify-center">
            {viewMode === '2d' ? (
              <div
                className={`w-52 h-60 sm:w-56 sm:h-64 transition-transform duration-300 flex items-center justify-center ${
                  previewAction === 'dance'
                    ? 'animate-bounce'
                    : previewAction === 'wave' || previewAction === 'laugh'
                      ? 'scale-105 -rotate-2'
                      : previewAction === 'heart' || previewAction === 'kiss' || previewAction === 'hug'
                        ? 'scale-105'
                        : ''
                }`}
              >
                <Avatar2DCharacter config={avatar} variant="full" className="w-full h-full drop-shadow-2xl" />
                {previewAction !== 'idle' && (
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#d95f76]/25 border border-[#d95f76]/50 text-xs text-white font-medium">
                    {previewAction === 'wave' && '👋 Waving'}
                    {previewAction === 'heart' && '❤️ Sending Heart'}
                    {previewAction === 'kiss' && '😘 Blowing Kiss'}
                    {previewAction === 'love' && '🫶 Sending Love'}
                    {previewAction === 'hug' && '🤗 Hugging'}
                    {previewAction === 'high_five' && '🙌 High Five'}
                    {previewAction === 'laugh' && '😂 Laughing'}
                    {previewAction === 'dance' && '💃 Dancing'}
                  </span>
                )}
              </div>
            ) : (
              <div
                ref={previewMountRef}
                className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
                aria-label="Live 3D Avatar Preview"
              />
            )}
          </div>

          {/* Action Animation Test Strip */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {([
              ['wave', '👋 Wave'],
              ['heart', '❤️ Heart'],
              ['kiss', '😘 Kiss'],
              ['love', '🫶 Love'],
              ['hug', '🤗 Hug'],
              ['high_five', '🙌 High Five'],
              ['dance', '💃 Dance'],
            ] as const).map(([act, label]) => (
              <button
                key={act}
                type="button"
                onClick={() => triggerPreviewAction(act)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
                  previewAction === act
                    ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                    : 'bg-white/5 border-white/10 text-[#dcd6cb] hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="w-full min-h-[48px] rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Heart className="w-4 h-4 fill-current" />
            {saving ? 'Saving Avatar…' : 'Save Avatar ❤️'}
          </button>
        </div>

        {/* Right Controls Pane */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Step 1: Choose Your Avatar (Visual 2D Character Cards) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#dcd6cb]">
                Step 1 · Gender &amp; Avatar Base
              </span>
              <button
                type="button"
                onClick={() => {
                  hasUnsavedRef.current = false;
                  setAvatar(normalizeAvatarConfig(profile.avatarConfig));
                }}
                className="text-[11px] text-[#9e9aa8] hover:text-white inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {PRESENTATION_OPTIONS.map((opt) => {
                const selected = (avatar.baseModel || 'neutral') === opt.id;
                const previewCfg: AvatarConfig = {
                  ...avatar,
                  baseModel: opt.id,
                  hairStyle:
                    opt.id === 'male'
                      ? MALE_HAIR_STYLES.some((h) => h.id === avatar.hairStyle)
                        ? avatar.hairStyle
                        : 'side_part'
                      : opt.id === 'female'
                        ? FEMALE_HAIR_STYLES.some((h) => h.id === avatar.hairStyle)
                          ? avatar.hairStyle
                          : 'wavy'
                        : avatar.hairStyle,
                  faceDetail:
                    opt.id === 'male' && avatar.faceDetail === 'blush'
                      ? 'none'
                      : opt.id === 'female' &&
                          (avatar.faceDetail === 'beard' || avatar.faceDetail === 'stubble')
                        ? 'blush'
                        : avatar.faceDetail,
                };
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectBaseModel(opt.id)}
                    className={`p-2.5 rounded-2xl border flex flex-col items-center gap-1.5 transition-all ${
                      selected
                        ? 'bg-[#d95f76]/20 border-[#d95f76] text-white ring-1 ring-[#d95f76]/50'
                        : 'bg-white/[0.04] border-white/10 text-[#dcd6cb] hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="w-14 h-14 rounded-xl bg-[#131220] overflow-hidden border border-white/10">
                      <Avatar2DCharacter config={previewCfg} variant="bust" />
                    </div>
                    <span className="text-xs font-semibold">
                      {opt.badge} {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Style Presets Strip */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#9e9aa8] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#f28da0]" />
              Quick Style Presets
            </span>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {AVATAR_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateAvatarDraft((prev) => ({ ...prev, ...p.patch }))}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium shrink-0 transition-colors ${
                    avatar.presetName === p.patch.presetName
                      ? 'bg-[#d95f76]/20 border-[#d95f76] text-white'
                      : 'bg-white/5 border-white/10 text-[#dcd6cb] hover:bg-white/10'
                  }`}
                >
                  {p.emoji} {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Customization Categories */}
          <div className="flex flex-wrap gap-1 p-1 rounded-2xl bg-white/5 border border-white/10">
            {([
              ['body', 'Body & Skin'],
              ['face', 'Face'],
              ['hair', 'Hair'],
              ['outfit', 'Clothing'],
              ['accessories', 'Accessories'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex-1 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  tab === key ? 'bg-[#9d84d4] text-white' : 'text-[#9e9aa8] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Active Category Controls */}
          <div className="space-y-4 flex-1">
            {tab === 'body' && (
              <>
                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Body Shape</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BODY_SHAPE_OPTIONS.map((bt) => {
                      const active = (avatar.bodyType || 'average') === bt.id;
                      return (
                        <button
                          key={bt.id}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, bodyType: bt.id })}
                          className={`p-2.5 rounded-xl border text-left transition-colors ${
                            active
                              ? 'bg-[#9d84d4]/25 border-[#9d84d4] text-white'
                              : 'bg-white/5 border-white/10 text-[#dcd6cb] hover:bg-white/10'
                          }`}
                        >
                          <div className="text-xs font-semibold">{bt.label}</div>
                          <div className="text-[10px] text-[#9e9aa8]">{bt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Height</span>
                  <div className="grid grid-cols-3 gap-2">
                    {HEIGHT_OPTIONS.map((hOpt) => {
                      const currentScale = avatar.heightScale || 1.0;
                      const active = Math.abs(currentScale - hOpt.scale) < 0.03;
                      return (
                        <button
                          key={hOpt.id}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, heightScale: hOpt.scale })}
                          className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                            active
                              ? 'bg-[#d95f76] border-[#d95f76] text-white'
                              : 'bg-white/5 border-white/10 text-[#dcd6cb]'
                          }`}
                        >
                          {hOpt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Skin Tone</span>
                  <div className="flex flex-wrap gap-2.5">
                    {SKIN_TONES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => updateAvatarDraft({ ...avatar, skinTone: s.hex })}
                        className={`w-9 h-9 rounded-full border-2 transition-transform ${
                          avatar.skinTone === s.hex ? 'border-white scale-110' : 'border-white/15'
                        }`}
                        style={{ backgroundColor: s.hex }}
                        title={s.label}
                        aria-label={`Skin tone ${s.label}`}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'face' && (
              <>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs text-[#9e9aa8]">Face Shape</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['oval', 'round', 'square', 'soft', 'heart'] as AvatarFaceShape[]).map((fs) => (
                        <button
                          key={fs}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, faceShape: fs })}
                          className={`px-3 min-h-[34px] rounded-xl text-xs capitalize ${
                            avatar.faceShape === fs
                              ? 'bg-[#d95f76] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {fs}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs text-[#9e9aa8]">Expression</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['smile', 'happy', 'chill', 'wink'] as const).map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, expression: ex })}
                          className={`min-h-[34px] rounded-xl text-xs capitalize ${
                            avatar.expression === ex
                              ? 'bg-[#9d84d4] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs text-[#9e9aa8]">Eyes</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['almond', 'round', 'relaxed', 'sparkle'] as AvatarEyeStyle[]).map((es) => (
                        <button
                          key={es}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, eyeStyle: es })}
                          className={`min-h-[34px] rounded-xl text-xs capitalize ${
                            avatar.eyeStyle === es
                              ? 'bg-[#d95f76] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {es}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs text-[#9e9aa8]">Eyebrows</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['natural', 'arched', 'thick', 'soft'] as AvatarEyebrowStyle[]).map((eb) => (
                        <button
                          key={eb}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, eyebrowStyle: eb })}
                          className={`min-h-[34px] rounded-xl text-xs capitalize ${
                            avatar.eyebrowStyle === eb
                              ? 'bg-[#9d84d4] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {eb}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs text-[#9e9aa8]">Nose &amp; Mouth</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['classic', 'button', 'defined'] as AvatarNoseStyle[]).map((ns) => (
                        <button
                          key={ns}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, noseStyle: ns })}
                          className={`px-2.5 py-1.5 rounded-xl text-xs capitalize ${
                            avatar.noseStyle === ns
                              ? 'bg-[#d95f76] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {ns} nose
                        </button>
                      ))}
                      {(['smile', 'soft', 'grin', 'calm'] as AvatarMouthStyle[]).map((ms) => (
                        <button
                          key={ms}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, mouthStyle: ms })}
                          className={`px-2.5 py-1.5 rounded-xl text-xs capitalize ${
                            avatar.mouthStyle === ms
                              ? 'bg-[#9d84d4] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {ms}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs text-[#9e9aa8]">Face Details</span>
                    <div className="flex flex-wrap gap-1.5">
                      {([
                        ['none', 'Clean'],
                        ['blush', 'Blush'],
                        ['freckles', 'Freckles'],
                        ['stubble', 'Stubble'],
                        ['beard', 'Beard'],
                        ['beauty_mark', 'Beauty Mark'],
                      ] as [AvatarFaceDetail, string][]).map(([fd, label]) => (
                        <button
                          key={fd}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, faceDetail: fd })}
                          className={`px-2.5 py-1.5 rounded-xl text-xs ${
                            avatar.faceDetail === fd
                              ? 'bg-[#d95f76] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === 'hair' && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#9e9aa8]">
                      Hairstyle ({showAllHair ? 'All Styles' : `${avatar.baseModel || 'neutral'} picks`})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllHair((v) => !v)}
                      className="text-[11px] font-medium text-[#f28da0] hover:underline"
                    >
                      {showAllHair ? 'Show Recommended' : 'Show All Styles'}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-60 overflow-y-auto pr-1">
                    {filteredHairStyles.map((hs) => {
                      const active = avatar.hairStyle === hs.id;
                      return (
                        <button
                          key={hs.id}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, hairStyle: hs.id })}
                          className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-all ${
                            active
                              ? 'bg-[#9d84d4]/25 border-[#9d84d4] text-white'
                              : 'bg-white/5 border-white/10 text-[#dcd6cb] hover:bg-white/10'
                          }`}
                        >
                          <div className="w-12 h-12 rounded-lg bg-[#131220] overflow-hidden">
                            <Avatar2DCharacter
                              config={{ ...avatar, hairStyle: hs.id }}
                              variant="hair_thumb"
                            />
                          </div>
                          <span className="text-[10px] font-medium truncate w-full text-center">
                            {hs.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Hair Color</span>
                  <div className="flex flex-wrap gap-2.5">
                    {HAIR_COLORS.map((hc) => (
                      <button
                        key={hc.id}
                        type="button"
                        onClick={() => updateAvatarDraft({ ...avatar, hairColor: hc.hex })}
                        className={`w-9 h-9 rounded-full border-2 transition-transform ${
                          avatar.hairColor === hc.hex ? 'border-white scale-110' : 'border-white/15'
                        }`}
                        style={{ backgroundColor: hc.hex }}
                        title={hc.label}
                        aria-label={`Hair color ${hc.label}`}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'outfit' && (
              <>
                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Clothing Style</span>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-60 overflow-y-auto pr-1">
                    {OUTFIT_OPTIONS.map((o) => {
                      const active = avatar.outfit === o.id;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => updateAvatarDraft({ ...avatar, outfit: o.id })}
                          className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-all ${
                            active
                              ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                              : 'bg-white/5 border-white/10 text-[#dcd6cb] hover:bg-white/10'
                          }`}
                        >
                          <div className="w-12 h-12 rounded-lg bg-[#131220] overflow-hidden">
                            <Avatar2DCharacter
                              config={{ ...avatar, outfit: o.id }}
                              variant="outfit_thumb"
                            />
                          </div>
                          <span className="text-[10px] font-medium truncate w-full text-center">
                            {o.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Top / Outfit Color</span>
                  <div className="flex flex-wrap gap-2.5">
                    {OUTFIT_COLORS.map((oc) => (
                      <button
                        key={oc.id}
                        type="button"
                        onClick={() => updateAvatarDraft({ ...avatar, outfitColor: oc.hex })}
                        className={`w-9 h-9 rounded-full border-2 transition-transform ${
                          avatar.outfitColor === oc.hex
                            ? 'border-white scale-110'
                            : 'border-white/15'
                        }`}
                        style={{ backgroundColor: oc.hex }}
                        title={oc.label}
                        aria-label={`Outfit color ${oc.label}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Pants / Jeans Color</span>
                  <div className="flex flex-wrap gap-2.5">
                    {BOTTOM_COLORS.map((bc) => (
                      <button
                        key={bc.id}
                        type="button"
                        onClick={() => updateAvatarDraft({ ...avatar, bottomColor: bc.hex })}
                        className={`w-9 h-9 rounded-full border-2 transition-transform ${
                          (avatar.bottomColor || '') === bc.hex
                            ? 'border-white scale-110'
                            : 'border-white/15'
                        }`}
                        style={{ backgroundColor: bc.hex }}
                        title={bc.label}
                        aria-label={`Pants color ${bc.label}`}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'accessories' && (
              <>
                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">
                    Accessories (Select multiple)
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {ACCESSORY_OPTIONS.map((acc) => {
                      const selected = activeAccessories.has(acc.id);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => toggleAccessory(acc.id)}
                          className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                            selected
                              ? 'bg-[#9d84d4]/25 border-[#9d84d4] text-white'
                              : 'bg-white/5 border-white/10 text-[#dcd6cb] hover:bg-white/10'
                          }`}
                        >
                          <span className="truncate">
                            {acc.emoji} {acc.label}
                          </span>
                          {selected && <Check className="w-3.5 h-3.5 text-[#f28da0] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs text-[#9e9aa8]">Accessory Metal / Accent Color</span>
                  <div className="flex flex-wrap gap-2.5">
                    {ACCESSORY_COLORS.map((ac) => (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={() => updateAvatarDraft({ ...avatar, accessoryColor: ac.hex })}
                        className={`w-9 h-9 rounded-full border-2 transition-transform ${
                          (avatar.accessoryColor || '#e9c46a') === ac.hex
                            ? 'border-white scale-110'
                            : 'border-white/15'
                        }`}
                        style={{ backgroundColor: ac.hex }}
                        title={ac.label}
                        aria-label={`Accent color ${ac.label}`}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (mode === 'inline') {
    return (
      <div className="glass-surface rounded-3xl p-5 sm:p-7 space-y-4">
        {title && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{title}</h2>
            <span className="text-[11px] text-[#9e9aa8]">
              Only you can edit your own avatar
            </span>
          </div>
        )}
        {editorBody}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Edit My Avatar"
    >
      <div className="w-full max-w-5xl rounded-3xl bg-[#111118] border border-white/15 p-5 sm:p-7 shadow-2xl max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold">
              {title || 'Customize My Avatar'}
            </h2>
            <p className="text-xs text-[#9e9aa8]">
              Only you can edit your own avatar. Saved permanently to your profile.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#dcd6cb]"
              aria-label="Close avatar editor"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {editorBody}
      </div>
    </div>
  );
};
