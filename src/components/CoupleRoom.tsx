import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Film,
  Gamepad2,
  Gift,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  Lock,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  Music,
  Palette,
  Pause,
  Phone,
  PhoneOff,
  Play,
  Plus,
  RefreshCw,
  Reply,
  Send,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  UserCheck,
  Video,
  VideoOff,
  Volume2,
  Wifi,
} from 'lucide-react';
import { CoupleRoom3D, type AvatarActionSignal, type RoomInteractiveId } from './three/CoupleRoom3D';
import { AvatarEditor } from './AvatarEditor';
import { GamesHub } from './GamesHub';
import { WishlistPanel } from './WishlistPanel';
import { BirthdayCountdown } from './BirthdayCountdown';
import {
  AMBIENT_CINEMA_REELS,
  DAILY_QUESTIONS_BANK,
  DATE_THEMES,
  LIVE_ACTIONS,
  MODE_ACTION_IDS,
  REACTION_EMOJIS,
  ROOM_DECORATIONS,
  ROOM_MODES,
  ROOM_THEMES,
  VIRTUAL_GIFTS,
} from '../constants/coupleData';
import { audioSynth } from '../services/audioSynthService';
import {
  addPlaylistTrack,
  addCallCandidate,
  clearChatMessages,
  createCallSession,
  createMemory,
  deleteOwnMessage,
  deletePlaylistTrack,
  recordCoupleActivity,
  sendChatMessage,
  sendRoomAction,
  subscribeCallCandidates,
  subscribeRoomActions,
  toggleMemoryFavorite,
  updateCallSession,
  updateCoupleSettings,
  updateRoomState,
} from '../services/coupleService';
import {
  fetchIceConfiguration,
  realtimeClient,
  RTC_ICE_SERVERS,
} from '../services/webrtcService';
import { toFriendlyError } from '../services/firebase';
import type {
  AvatarActionType,
  AvatarConfig,
  CallSessionDoc,
  CallStatus,
  ChatMessage,
  CoupleData,
  FloatingReaction,
  GameSession,
  MemoryItem,
  MyScreenSettings,
  PlaylistTrack,
  PresenceDoc,
  PrivateGiftPlan,
  RoomMode,
  RoomQualityMode,
  RoomState,
  RoomTheme,
  TimeAtmosphere,
  UserProfile,
  VirtualGift,
  WishlistItem,
} from '../types/couplegram';

interface CoupleRoomProps {
  profile: UserProfile;
  couple: CoupleData;
  roomState: RoomState | null;
  messages: ChatMessage[];
  memories?: MemoryItem[];
  wishlistItems?: WishlistItem[];
  privateGiftPlans?: Record<string, PrivateGiftPlan>;
  playlist: PlaylistTrack[];
  activeGames: GameSession[];
  partnerPaired: boolean;
  partnerOnline: boolean;
  partnerInRoom: boolean;
  partnerPresence: PresenceDoc | null;
  callSessions: CallSessionDoc[];
  pendingAcceptCallId: string | null;
  onClearPendingCall: () => void;
  onCallStatusChange?: (status: CallStatus, turnConfigured: boolean) => void;
  initialStartDate?: boolean;
  initialPanel?: ActivePanel;
  initialWishlistTab?: 'mine' | 'partner';
  onExitRoom: () => void;
  onDisconnectPartner?: () => void;
  onToast: (title: string, subtitle?: string) => void;
}

type ActivePanel =
  | 'none'
  | 'chat'
  | 'chill'
  | 'memory'
  | 'watch'
  | 'music'
  | 'games'
  | 'wishlist'
  | 'gifts'
  | 'date'
  | 'customize'
  | 'my_screen';

const CHILL_AMBIENT_SOUNDSCAPES = [
  { id: 'lofi_midnight', label: 'Lo-Fi Midnight', subtitle: 'Soft vinyl rain & warm chords' },
  { id: 'rain_piano', label: 'Rainy Glass Piano', subtitle: 'Gentle rain + mellow keys' },
  { id: 'warm_rhodes', label: 'Warm Rhodes Cafe', subtitle: 'Evening lounge electric piano' },
  { id: 'starlight_pad', label: 'Starlight Drift', subtitle: 'Slow dreamy ambient pad' },
] as const;

async function compressRoomMemoryImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.readAsDataURL(file);
  });
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const CoupleRoom: React.FC<CoupleRoomProps> = ({
  profile,
  couple,
  roomState,
  messages,
  memories = [],
  wishlistItems = [],
  privateGiftPlans = {},
  playlist,
  activeGames,
  partnerPaired,
  partnerOnline,
  partnerInRoom,
  partnerPresence,
  callSessions,
  pendingAcceptCallId,
  onClearPendingCall,
  onCallStatusChange,
  initialStartDate = false,
  initialPanel = 'none',
  initialWishlistTab = 'mine',
  onExitRoom,
  onDisconnectPartner,
  onToast,
}) => {
  const isUserA = couple.userA === profile.uid;
  const partner = isUserA ? couple.partnerB : couple.partnerA;
  const partnerId = isUserA ? couple.userB : couple.userA;
  const partnerName = partner?.displayName || 'Partner';

  const currentTheme: RoomTheme = roomState?.theme || 'cozy_home';
  const currentMode: RoomMode = roomState?.mode || 'hangout';
  const currentAtmosphere: TimeAtmosphere = roomState?.timeAtmosphere || 'auto';
  const currentQuality: RoomQualityMode = roomState?.qualityMode || 'auto';
  const enabledDecorations = roomState?.decorations?.length
    ? roomState.decorations
    : ROOM_DECORATIONS.map((d) => d.id);

  const resolvedInitialPanel: ActivePanel =
    initialPanel !== 'none' ? initialPanel : initialStartDate ? 'date' : 'none';
  const [dockExpanded, setDockExpanded] = useState(resolvedInitialPanel === 'none');
  const [activePanel, setActivePanel] = useState<ActivePanel>(resolvedInitialPanel);
  const activePanelRef = useRef<ActivePanel>(resolvedInitialPanel);
  useEffect(() => {
    activePanelRef.current = activePanel;
  }, [activePanel]);
  const [wishlistSubTab, setWishlistSubTab] = useState<'mine' | 'partner'>(initialWishlistTab);
  const [cameraPreset, setCameraPreset] = useState<'lounge' | 'avatars' | 'window' | 'cinema'>('lounge');

  const savedWishCount = useMemo(() => {
    return wishlistItems.filter((item) => {
      if (item.ownerId === profile.uid) return false;
      const plan = privateGiftPlans[item.id];
      return Boolean(plan && (plan.savedForLater || plan.planned));
    }).length;
  }, [wishlistItems, privateGiftPlans, profile.uid]);

  const openPanel = (panel: ActivePanel) => {
    if (panel === 'none') {
      setIsFullscreenWatch(false);
      setActivePanel('none');
      return;
    }
    setActivePanel(panel);
    setDockExpanded(false);
    setActionsDrawerOpen(false);
  };

  const openControlsDock = () => {
    setIsFullscreenWatch(false);
    setActivePanel('none');
    setActionsDrawerOpen(false);
    setDockExpanded(true);
  };

  useEffect(() => {
    if (initialPanel && initialPanel !== 'none') {
      setActivePanel(initialPanel);
      setDockExpanded(false);
      setActionsDrawerOpen(false);
    }
  }, [initialPanel]);

  useEffect(() => {
    setWishlistSubTab(initialWishlistTab);
  }, [initialWishlistTab]);

  const toggleDock = () => {
    setDockExpanded((prev) => {
      const next = !prev;
      if (next) {
        setIsFullscreenWatch(false);
        setActivePanel('none');
        setActionsDrawerOpen(false);
      }
      return next;
    });
  };

  const toggleActionsDrawer = () => {
    setActionsDrawerOpen((prev) => {
      const next = !prev;
      if (next) {
        setIsFullscreenWatch(false);
        setActivePanel('none');
        setDockExpanded(false);
      }
      return next;
    });
  };

  // Avatar Customization & Live Actions
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarNudgeDismissed, setAvatarNudgeDismissed] = useState(false);
  const [livePartnerAvatar, setLivePartnerAvatar] = useState<AvatarConfig | null>(null);
  const [selfStanding, setSelfStanding] = useState(false);
  const [selfDancing, setSelfDancing] = useState(false);
  const [partnerDancing, setPartnerDancing] = useState(false);
  const [actionsDrawerOpen, setActionsDrawerOpen] = useState(false);
  const [showAllActions, setShowAllActions] = useState(false);
  const [activeActionPulse, setActiveActionPulse] = useState<AvatarActionType | null>(null);
  const [localActionEvent, setLocalActionEvent] = useState<AvatarActionSignal | null>(null);
  const [partnerActionEvent, setPartnerActionEvent] = useState<AvatarActionSignal | null>(null);
  const lastActionSentAtRef = useRef<number>(0);
  const processedActionIdsRef = useRef<Set<string>>(new Set());
  const roomMountedAtRef = useRef<number>(Date.now());

  // Reactions
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [lastReactionEmoji, setLastReactionEmoji] = useState<string | null>(null);
  const reactionsEnabled = profile.privacyPrefs?.allowReactions ?? true;

  // Gift Celebration Modal
  const [giftShowcase, setGiftShowcase] = useState<{ gift: VirtualGift; senderName: string } | null>(null);

  // WebRTC & "My Screen" state
  const [myScreen, setMyScreen] = useState<MyScreenSettings>({
    showPartnerVideo: true,
    cameraOn: true,
    micOn: true,
    speakerOn: true,
    layout: 'call_and_activity',
    facingMode: 'user',
  });
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [networkQuality, setNetworkQuality] = useState<'good' | 'fair' | 'poor'>('good');
  const [pipMinimized, setPipMinimized] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const iceConfigRef = useRef<RTCConfiguration>(RTC_ICE_SERVERS);
  const activeCallIdRef = useRef<string | null>(null);
  const callRoleRef = useRef<'caller' | 'callee' | null>(null);
  const candidatesUnsubRef = useRef<(() => void) | null>(null);
  const processedCandidateIdsRef = useRef(new Set<string>());
  const queuedIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  // Chat state
  const [chatText, setChatText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [disappearing, setDisappearing] = useState(profile.privacyPrefs?.disappearingDefault ?? false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [chatPinLock, setChatPinLock] = useState('');
  const [chatUnlocked, setChatUnlocked] = useState(true);
  const [pinEntry, setPinEntry] = useState('');
  const [recordingVoice, setRecordingVoice] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activePanel !== 'chat') return;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activePanel, messages.length, partnerTyping]);

  // Watch Together state
  const [watchSourceType, setWatchSourceType] = useState<'ambient_reel' | 'local_file' | 'url'>('ambient_reel');
  const [selectedReelIdx, setSelectedReelIdx] = useState(0);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(720);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [videoVolume, setVideoVolume] = useState(0.8);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [isFullscreenWatch, setIsFullscreenWatch] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadFileName, setUploadFileName] = useState('');
  const [partnerUploadingVideo, setPartnerUploadingVideo] = useState<{ fileName: string; percent: number } | null>(null);
  const [recentMediaList, setRecentMediaList] = useState<{ fileId: string; url: string; size: number; createdAt: number }[]>([]);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const watchContainerRef = useRef<HTMLDivElement | null>(null);
  const reelCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Music Together state
  const [musicTrackIdx, setMusicTrackIdx] = useState(0);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicVol, setMusicVol] = useState(0.45);
  const [newSongTitle, setNewSongTitle] = useState('');
  const [newSongArtist, setNewSongArtist] = useState('');
  const [newSongPreset, setNewSongPreset] = useState('lofi_midnight');

  // Virtual Date Night state
  const [dateTheme, setDateTheme] = useState(DATE_THEMES[0].id);
  const [datePlan, setDatePlan] = useState<{
    title: string;
    intro: string;
    steps: { stepNumber: number; kind: string; title: string; prompt: string; durationMin: number }[];
  } | null>(null);
  const [dateStepIdx, setDateStepIdx] = useState(0);
  const [dateLoading, setDateLoading] = useState(false);

  // Room Customize state
  const [customRoomName, setCustomRoomName] = useState(roomState?.roomName || 'Our Cozy Loft');

  // Hangout Prompts, Chill Controls, & Memory Drawer state
  const [promptIdx, setPromptIdx] = useState(0);
  const [promptCardOpen, setPromptCardOpen] = useState(true);
  const [chillPreset, setChillPreset] = useState<string>(roomState?.ambientTrack || 'lofi_midnight');
  const [chillSoundPlaying, setChillSoundPlaying] = useState(false);
  const [memoryFilter, setMemoryFilter] = useState<'all' | 'photos' | 'favorites'>('all');
  const [memoryFormOpen, setMemoryFormOpen] = useState(false);
  const [memTitle, setMemTitle] = useState('');
  const [memCaption, setMemCaption] = useState('');
  const [memDate, setMemDate] = useState(new Date().toISOString().slice(0, 10));
  const [memMediaUrl, setMemMediaUrl] = useState('');
  const [memSyncFrame, setMemSyncFrame] = useState(true);
  const [memSaving, setMemSaving] = useState(false);

  // Room Sync refs
  const lastRoomModeRef = useRef<RoomMode | null>(null);
  const lastMediaUpdatedRef = useRef<number>(0);
  const lastMusicUpdatedRef = useRef<number>(0);
  const lastSessionIdRef = useRef<string | null>(null);
  const [partnerLocalFileUnavailable, setPartnerLocalFileUnavailable] = useState(false);

  const triggerReaction = (emoji: string, senderName: string, broadcast = true) => {
    if (reactionsEnabled) {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setFloatingReactions((prev) => [
        ...prev.slice(-14),
        { id, emoji, senderName, xOffset: Math.round(12 + Math.random() * 76) },
      ]);
      setLastReactionEmoji(emoji);
      setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
      }, 2200);
    }
    if (broadcast) {
      realtimeClient.send({ type: 'reaction', emoji });
      audioSynth.playChime('reaction');
    }
  };

  // Load STUN/TURN configuration from backend once
  useEffect(() => {
    void fetchIceConfiguration().then(({ config, turnConfigured: hasTurn }) => {
      iceConfigRef.current = config;
      setTurnConfigured(hasTurn);
      onCallStatusChange?.(callStatus, hasTurn);
    });
  }, []);

  useEffect(() => {
    onCallStatusChange?.(callStatus, turnConfigured);
  }, [callStatus, turnConfigured, onCallStatusChange]);

  // Keep remote/local video refs attached if PiP tile re-mounts
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current && localVideoRef.current.srcObject !== localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current && remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
  }, [callStatus, pipMinimized, myScreen.showPartnerVideo]);

  // Authoritative Firestore roomState.mode synchronization across User A & User B
  useEffect(() => {
    if (!roomState?.mode) return;
    const prevMode = lastRoomModeRef.current;
    lastRoomModeRef.current = roomState.mode;

    const applyModePanel = (m: RoomMode) => {
      if (m === 'movie') {
        setCameraPreset('cinema');
        openPanel('watch');
      } else if (m === 'music') {
        openPanel('music');
      } else if (m === 'game') {
        openPanel('games');
      } else if (m === 'date') {
        openPanel('date');
      } else if (m === 'hangout') {
        setCameraPreset('lounge');
        openPanel('chat');
      } else if (m === 'chill') {
        setCameraPreset('window');
        openPanel('chill');
      } else if (m === 'memory') {
        setCameraPreset('lounge');
        openPanel('memory');
      } else {
        openPanel('none');
      }
    };

    if (prevMode === null) {
      if (roomState.mode === 'movie') {
        applyModePanel('movie');
      }
      return;
    }

    if (prevMode !== roomState.mode) {
      applyModePanel(roomState.mode);
      if (roomState.hostUserId && roomState.hostUserId !== profile.uid) {
        const meta = ROOM_MODES.find((rm) => rm.id === roomState.mode);
        if (meta) {
          onToast(`${partnerName} switched to ${meta.label} ${meta.emoji}`);
        }
      }
    }
  }, [roomState?.mode, roomState?.hostUserId, profile.uid, partnerName]);

  // Toast when partner starts an active Movie/Music/Game/Date session
  useEffect(() => {
    const sess = roomState?.activeSession;
    if (!sess || sess.status !== 'active') return;
    if (lastSessionIdRef.current === sess.sessionId) return;
    lastSessionIdRef.current = sess.sessionId;
    if (sess.startedBy !== profile.uid) {
      const prefix =
        sess.sessionType === 'movie'
          ? '🎬'
          : sess.sessionType === 'game'
            ? '🎮'
            : sess.sessionType === 'music'
              ? '🎵'
              : '❤️';
      onToast(`${prefix} ${sess.startedByName} started ${sess.title}`);
    }
  }, [roomState?.activeSession, profile.uid]);

  // Authoritative Firestore Watch Together sync (supports late-joiners + reload + local file fallback notice)
  useEffect(() => {
    const ms = roomState?.mediaState;
    if (!ms || !ms.lastUpdated || ms.lastUpdated <= lastMediaUpdatedRef.current) return;
    lastMediaUpdatedRef.current = ms.lastUpdated;

    setWatchSourceType(ms.sourceType);
    if (typeof ms.reelIdx === 'number') setSelectedReelIdx(ms.reelIdx);
    if (typeof ms.durationSec === 'number') setVideoDuration(ms.durationSec);
    if (typeof ms.playbackRate === 'number') setPlaybackRate(ms.playbackRate);

    if (ms.mediaUrl) {
      setVideoUrl(ms.mediaUrl);
      setWatchSourceType('url');
      setPartnerLocalFileUnavailable(false);
    } else if (ms.sourceType === 'local_file' && ms.controllerUserId !== profile.uid) {
      setPartnerLocalFileUnavailable(true);
    } else {
      setPartnerLocalFileUnavailable(false);
    }

    const elapsedSec =
      ms.playbackState === 'playing'
        ? Math.max(0, (Date.now() - ms.lastUpdated) / 1000) * (ms.playbackRate || 1)
        : 0;
    const predictedTime = (ms.currentTime || 0) + elapsedSec;
    setVideoTime(predictedTime);
    const shouldPlay = ms.playbackState === 'playing';
    setVideoPlaying(shouldPlay);

    // Auto-open Watch drawer on partner's screen if playback is active
    if (shouldPlay && ms.controllerUserId !== profile.uid && activePanelRef.current !== 'watch') {
      openPanel('watch');
      setCameraPreset('cinema');
      onToast(`🎬 Playing "${ms.title || 'Movie'}" together with ${partnerName}`);
    }

    if (videoElRef.current && ms.sourceType !== 'ambient_reel') {
      if (Math.abs(videoElRef.current.currentTime - predictedTime) > 1.2) {
        videoElRef.current.currentTime = predictedTime;
      }
      videoElRef.current.playbackRate = ms.playbackRate || 1;
      if (shouldPlay) {
        void videoElRef.current.play().catch(() => {});
      } else {
        videoElRef.current.pause();
      }
    }
  }, [roomState?.mediaState, profile.uid, partnerName]);

  // Authoritative Firestore Music Together sync (supports late-joiners)
  useEffect(() => {
    const mus = roomState?.musicState;
    if (!mus || !mus.lastUpdated || mus.lastUpdated <= lastMusicUpdatedRef.current) return;
    lastMusicUpdatedRef.current = mus.lastUpdated;
    const idx = typeof mus.trackIdx === 'number' ? mus.trackIdx : 0;
    setMusicTrackIdx(idx);
    setMusicPlaying(Boolean(mus.isPlaying));
    setChillSoundPlaying(false);
    const track = playlist[idx];
    if (mus.isPlaying && track) {
      audioSynth.setVolume(musicVol);
      audioSynth.playPreset(track.synthPreset);
    } else if (!mus.isPlaying) {
      audioSynth.stop();
    }
  }, [roomState?.musicState, playlist, musicVol]);

  // WebSocket Realtime Subscriptions (Reactions, Typing, WebRTC signaling, Media/Music sync)
  useEffect(() => {
    const unsub = realtimeClient.subscribe((evt) => {
      if (evt.senderUid === profile.uid) return;
      const type = String(evt.type || '');

      if (type === 'reaction' && typeof evt.emoji === 'string') {
        triggerReaction(evt.emoji, String(evt.senderName || 'Partner'), false);
      } else if (type === 'typing') {
        setPartnerTyping(Boolean(evt.isTyping));
      } else if (type === 'im_here') {
        onToast(`${evt.senderName || 'Partner'} says: "I'm Here ❤️"`);
        triggerReaction('❤️', String(evt.senderName || 'Partner'), false);
      } else if (type === 'media:sync') {
        const action = String(evt.action || '');
        const t = Number(evt.currentTime || 0);
        const rate = Number(evt.playbackRate || 1);
        const src = evt.sourceType as 'ambient_reel' | 'local_file' | 'url' | undefined;
        const incomingUrl = typeof evt.mediaUrl === 'string' ? evt.mediaUrl : '';
        const incomingTitle = typeof evt.title === 'string' ? evt.title : 'Movie';

        if (action === 'uploading') {
          const fn = String(evt.fileName || 'a video');
          const p = Number(evt.percent || 0);
          setPartnerUploadingVideo({ fileName: fn, percent: p });
          if (activePanelRef.current !== 'watch') {
            openPanel('watch');
            setCameraPreset('cinema');
          }
          return;
        }

        if (action === 'upload_failed') {
          setPartnerUploadingVideo(null);
          onToast('Upload issue', `${evt.senderName || partnerName}'s video upload could not complete.`);
          return;
        }

        setPartnerUploadingVideo(null);

        if (src) {
          setWatchSourceType(src);
          setPartnerLocalFileUnavailable(false);
        }

        if (incomingUrl) {
          setVideoUrl(incomingUrl);
          setWatchSourceType('url');
          setPartnerLocalFileUnavailable(false);
        }

        setPlaybackRate(rate);

        if (action === 'play') {
          setVideoPlaying(true);
          setVideoTime(t);
          if (activePanelRef.current !== 'watch') {
            openPanel('watch');
            setCameraPreset('cinema');
          }
          onToast(`🎬 ${evt.senderName || partnerName} started playing "${incomingTitle}" together! ❤️`);
          if (videoElRef.current) {
            if (Math.abs(videoElRef.current.currentTime - t) > 1.2) {
              videoElRef.current.currentTime = t;
            }
            videoElRef.current.playbackRate = rate;
            void videoElRef.current.play().catch(() => {});
          }
        } else if (action === 'pause') {
          setVideoPlaying(false);
          if (videoElRef.current) {
            videoElRef.current.pause();
          }
        } else if (action === 'seek') {
          setVideoTime(t);
          if (videoElRef.current) {
            videoElRef.current.currentTime = t;
          }
        }

        if (typeof evt.reelIdx === 'number') {
          setSelectedReelIdx(evt.reelIdx);
        }
      } else if (type === 'music:sync') {
        const idx = Number(evt.trackIdx ?? 0);
        const playing = Boolean(evt.isPlaying);
        setMusicTrackIdx(idx);
        setMusicPlaying(playing);
        setChillSoundPlaying(false);
        const t = playlist[idx];
        if (playing && t) {
          audioSynth.playPreset(t.synthPreset);
        } else {
          audioSynth.stop();
        }
      } else if (type === 'avatar:updated' && evt.avatarConfig) {
        setLivePartnerAvatar(evt.avatarConfig as AvatarConfig);
        onToast(`✨ ${String(evt.senderName || partnerName)} changed their avatar`);
      } else if (type === 'avatar:action' && typeof evt.action === 'string') {
        handleIncomingPartnerAction(
          evt.action as AvatarActionType,
          String(evt.senderName || partnerName),
          typeof evt.actionId === 'string' ? evt.actionId : undefined,
        );
      } else if (type === 'webrtc:signal') {
        void handleIncomingRtcSignal(evt);
      }
    });
    return unsub;
  }, [profile.uid, watchSourceType, playlist, partnerName]);

  // Authoritative single-doc Firestore Room Actions fallback & cross-device sync
  useEffect(() => {
    const unsub = subscribeRoomActions(couple.coupleId, (actionDoc) => {
      if (actionDoc.senderId === profile.uid) return;
      handleIncomingPartnerAction(
        actionDoc.actionType,
        actionDoc.senderName || partnerName,
        actionDoc.actionId,
        actionDoc.timestamp,
      );
    });
    return unsub;
  }, [couple.coupleId, profile.uid, partnerName]);

  // Ambient Cinema Reel Animation Loop
  useEffect(() => {
    if (activePanel !== 'watch' || watchSourceType !== 'ambient_reel') return;
    let rafId = 0;
    const canvas = reelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reel = AMBIENT_CINEMA_REELS[selectedReelIdx % AMBIENT_CINEMA_REELS.length];
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      if (videoPlaying) {
        setVideoTime((prev) => (prev + dt * playbackRate) % reel.durationSec);
      }
      const w = canvas.width;
      const h = canvas.height;
      const t = now * 0.001;
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, reel.palette[0]);
      grad.addColorStop(0.55, reel.palette[1] + '44');
      grad.addColorStop(1, reel.palette[2] + '33');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Soft ambient bokeh circles
      for (let i = 0; i < 16; i++) {
        const x = ((i * 97 + t * (12 + (i % 4) * 6)) % (w + 120)) - 60;
        const y = ((i * 61 + Math.sin(t * 0.6 + i) * 35) % h + h) % h;
        const r = 18 + (i % 5) * 12;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(242,141,160,0.12)' : 'rgba(157,132,212,0.12)';
        ctx.fill();
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [activePanel, watchSourceType, selectedReelIdx, videoPlaying, playbackRate]);

  // --- WebRTC Peer Connection Management (Firestore CallSession + WebSocket Fast Relay) ---
  const flushQueuedCandidates = async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    while (queuedIceCandidatesRef.current.length > 0) {
      const nextCand = queuedIceCandidatesRef.current.shift();
      if (nextCand) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(nextCand));
        } catch {
          // Ignore stale ICE
        }
      }
    }
  };

  const cleanupCallResources = (nextStatus: CallStatus = 'idle') => {
    if (candidatesUnsubRef.current) {
      candidatesUnsubRef.current();
      candidatesUnsubRef.current = null;
    }
    processedCandidateIdsRef.current.clear();
    queuedIceCandidatesRef.current = [];
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    activeCallIdRef.current = null;
    callRoleRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setCallStatus(nextStatus);
  };

  const createPeerConnection = (callId?: string, role?: 'caller' | 'callee') => {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection(iceConfigRef.current);
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const candJson = e.candidate.toJSON();
        realtimeClient.send({
          type: 'webrtc:signal',
          signalType: 'ice',
          callId: callId || activeCallIdRef.current || '',
          candidate: candJson,
        });
        const cid = callId || activeCallIdRef.current;
        const r = role || callRoleRef.current;
        if (cid && r) {
          void addCallCandidate(couple, cid, profile.uid, r, JSON.stringify(candJson));
        }
      }
    };

    pc.ontrack = (e) => {
      const [stream] = e.streams;
      if (stream) {
        remoteStreamRef.current = stream;
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
        }
      }
    };

    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') {
        setCallStatus('connected');
        setNetworkQuality('good');
        if (activeCallIdRef.current) {
          void updateCallSession(couple.coupleId, activeCallIdRef.current, {
            status: 'connected',
          });
        }
      } else if (s === 'connecting') {
        setCallStatus('connecting');
      } else if (s === 'disconnected') {
        setCallStatus('reconnecting');
        setNetworkQuality('poor');
      } else if (s === 'failed' || s === 'closed') {
        cleanupCallResources('idle');
      }
    };

    pc.oniceconnectionstatechange = () => {
      const is = pc.iceConnectionState;
      if (is === 'failed') {
        try {
          pc.restartIce();
        } catch {
          // Fallback cleanup if restart fails
        }
      }
    };

    return pc;
  };

  const attachCandidateListener = (callId: string) => {
    if (candidatesUnsubRef.current) {
      candidatesUnsubRef.current();
    }
    candidatesUnsubRef.current = subscribeCallCandidates(
      couple.coupleId,
      callId,
      profile.uid,
      (candDoc) => {
        if (candDoc.senderId === profile.uid) return;
        const dedupKey = candDoc.id || candDoc.candidateJson;
        if (processedCandidateIdsRef.current.has(dedupKey)) return;
        processedCandidateIdsRef.current.add(dedupKey);
        try {
          const parsed = JSON.parse(candDoc.candidateJson) as RTCIceCandidateInit;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            void pc.addIceCandidate(new RTCIceCandidate(parsed));
          } else {
            queuedIceCandidatesRef.current.push(parsed);
          }
        } catch {
          // Ignore invalid candidate JSON
        }
      },
    );
  };

  const acquireLocalMedia = async (facing: 'user' | 'environment' = myScreen.facingMode) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing },
        audio: true,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      stream.getVideoTracks().forEach((t) => (t.enabled = myScreen.cameraOn));
      stream.getAudioTracks().forEach((t) => (t.enabled = myScreen.micOn));
      return stream;
    } catch {
      onToast('Camera/Mic Permission', 'Allow camera & mic access in browser settings to video call.');
      return null;
    }
  };

  const startVideoCall = async () => {
    if (!partnerPaired) {
      onToast('Partner not paired yet', 'Pair with your partner first before starting a video call.');
      return;
    }
    try {
      setCallStatus('calling');
      callRoleRef.current = 'caller';
      const { config, turnConfigured: hasTurn } = await fetchIceConfiguration();
      iceConfigRef.current = config;
      setTurnConfigured(hasTurn);

      const stream = await acquireLocalMedia();
      const pc = createPeerConnection(undefined, 'caller');
      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      }
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const callId = await createCallSession(
        couple,
        profile,
        partnerId,
        JSON.stringify(offer),
      );
      activeCallIdRef.current = callId;
      attachCandidateListener(callId);

      realtimeClient.send({
        type: 'webrtc:signal',
        signalType: 'offer',
        callId,
        sdp: offer,
      });
      void recordCoupleActivity(couple, 'callsCount', 15);
      onToast(`Calling ${partnerName}…`, partnerOnline ? 'Ringing on their device' : 'Waiting for partner to answer');
    } catch (err) {
      cleanupCallResources('idle');
      onToast('Could not start call', toFriendlyError(err));
    }
  };

  const acceptIncomingCallDoc = async (callDoc: CallSessionDoc) => {
    if (!callDoc.offerSdp) return;
    if (activeCallIdRef.current === callDoc.callId && pcRef.current) return;
    try {
      setCallStatus('connecting');
      activeCallIdRef.current = callDoc.callId;
      callRoleRef.current = 'callee';
      attachCandidateListener(callDoc.callId);

      const { config, turnConfigured: hasTurn } = await fetchIceConfiguration();
      iceConfigRef.current = config;
      setTurnConfigured(hasTurn);

      const pc = createPeerConnection(callDoc.callId, 'callee');
      const stream = await acquireLocalMedia();
      if (stream) {
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      }
      const offer = JSON.parse(callDoc.offerSdp) as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushQueuedCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await updateCallSession(couple.coupleId, callDoc.callId, {
        status: 'connecting',
        receiverId: profile.uid,
        answerSdp: JSON.stringify(answer),
      });

      realtimeClient.send({
        type: 'webrtc:signal',
        signalType: 'answer',
        callId: callDoc.callId,
        sdp: answer,
      });
    } catch (err) {
      cleanupCallResources('idle');
      onToast('Call connection failed', toFriendlyError(err));
    }
  };

  // Auto-complete call acceptance when user tapped "Accept" from App-wide incoming banner
  useEffect(() => {
    if (!pendingAcceptCallId) return;
    const match = callSessions.find((c) => c.callId === pendingAcceptCallId);
    if (match && match.offerSdp) {
      onClearPendingCall();
      void acceptIncomingCallDoc(match);
    }
  }, [pendingAcceptCallId, callSessions, onClearPendingCall]);

  // Synchronize active CallSessionDoc updates from Firestore (ringing, answerSdp, declined, ended)
  useEffect(() => {
    const cid = activeCallIdRef.current;
    if (!cid) return;
    const activeDoc = callSessions.find((c) => c.callId === cid);
    if (!activeDoc) return;

    if (activeDoc.status === 'ringing' && callStatus === 'calling') {
      setCallStatus('ringing');
    } else if (activeDoc.status === 'accepted' && (callStatus === 'calling' || callStatus === 'ringing')) {
      setCallStatus('connecting');
    } else if (activeDoc.status === 'declined') {
      onToast(`${partnerName} declined the call`);
      cleanupCallResources('declined');
      window.setTimeout(() => setCallStatus((s) => (s === 'declined' ? 'idle' : s)), 1600);
    } else if (activeDoc.status === 'ended') {
      onToast('Call ended');
      cleanupCallResources('ended');
      window.setTimeout(() => setCallStatus((s) => (s === 'ended' ? 'idle' : s)), 1400);
    } else if (
      callRoleRef.current === 'caller' &&
      activeDoc.answerSdp &&
      pcRef.current &&
      !pcRef.current.currentRemoteDescription
    ) {
      try {
        const parsedAnswer = JSON.parse(activeDoc.answerSdp) as RTCSessionDescriptionInit;
        setCallStatus('connecting');
        void pcRef.current
          .setRemoteDescription(new RTCSessionDescription(parsedAnswer))
          .then(() => {
            if (pcRef.current) return flushQueuedCandidates(pcRef.current);
          });
      } catch {
        // Ignore invalid answer SDP
      }
    }
  }, [callSessions, callStatus, partnerName]);

  const handleIncomingRtcSignal = async (evt: Record<string, unknown>) => {
    const signalType = String(evt.signalType || '');
    if (signalType === 'end') {
      cleanupCallResources('ended');
      window.setTimeout(() => setCallStatus((s) => (s === 'ended' ? 'idle' : s)), 1200);
      return;
    }

    if (signalType === 'answer' && evt.sdp && pcRef.current && !pcRef.current.currentRemoteDescription) {
      setCallStatus('connecting');
      await pcRef.current.setRemoteDescription(
        new RTCSessionDescription(evt.sdp as RTCSessionDescriptionInit),
      );
      await flushQueuedCandidates(pcRef.current);
    } else if (signalType === 'ice' && evt.candidate && pcRef.current) {
      const cand = evt.candidate as RTCIceCandidateInit;
      const key = JSON.stringify(cand);
      if (processedCandidateIdsRef.current.has(key)) return;
      processedCandidateIdsRef.current.add(key);
      if (pcRef.current.remoteDescription) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // Ignore stale ICE
        }
      } else {
        queuedIceCandidatesRef.current.push(cand);
      }
    }
  };

  const endVideoCall = (notify = true) => {
    const cid = activeCallIdRef.current;
    if (notify) {
      realtimeClient.send({ type: 'webrtc:signal', signalType: 'end', callId: cid || '' });
      if (cid) {
        void updateCallSession(couple.coupleId, cid, { status: 'ended' });
      }
    }
    cleanupCallResources('idle');
  };

  const toggleCamera = () => {
    const next = !myScreen.cameraOn;
    setMyScreen((s) => ({ ...s, cameraOn: next }));
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
  };

  const toggleMic = () => {
    const next = !myScreen.micOn;
    setMyScreen((s) => ({ ...s, micOn: next }));
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
  };

  const flipCamera = async () => {
    const nextFacing = myScreen.facingMode === 'user' ? 'environment' : 'user';
    setMyScreen((s) => ({ ...s, facingMode: nextFacing }));
    if (callStatus !== 'idle') {
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      const stream = await acquireLocalMedia(nextFacing);
      const videoTrack = stream?.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && videoTrack) {
        await sender.replaceTrack(videoTrack);
      }
    }
  };

  useEffect(() => {
    return () => {
      audioSynth.stop();
      const cid = activeCallIdRef.current;
      if (cid) {
        void updateCallSession(couple.coupleId, cid, { status: 'ended' });
      }
      cleanupCallResources('idle');
    };
  }, [couple.coupleId]);

  // --- Chat Handlers ---
  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const text = chatText;
    setChatText('');
    realtimeClient.send({ type: 'typing', isTyping: false });
    try {
      await sendChatMessage(couple, profile, {
        type: 'text',
        content: text,
        replyToId: replyTo?.id,
        replyPreview: replyTo ? replyTo.content.slice(0, 80) : undefined,
        disappearing,
      });
      setReplyTo(null);
      void recordCoupleActivity(couple, undefined, 5);
    } catch (err) {
      onToast('Message failed', toFriendlyError(err));
    }
  };

  const handleChatImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const img = new Image();
      img.onload = async () => {
        const scale = Math.min(1, 720 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/jpeg', 0.75);
        await sendChatMessage(couple, profile, {
          type: 'image',
          content: 'Shared a photo',
          mediaUrl: url,
          disappearing,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceRecording = async () => {
    if (recordingVoice && recorderRef.current) {
      recorderRef.current.stop();
      setRecordingVoice(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || '');
          if (dataUrl.length < 480000) {
            await sendChatMessage(couple, profile, {
              type: 'voice',
              content: 'Voice note',
              mediaUrl: dataUrl,
              disappearing,
            });
          } else {
            onToast('Voice note too long', 'Keep voice notes under ~12 seconds.');
          }
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      recorderRef.current = rec;
      setRecordingVoice(true);
    } catch {
      onToast('Microphone needed', 'Allow microphone permission to send voice notes.');
    }
  };

  // --- Virtual Gift Handler ---
  const handleSendGift = async (gift: VirtualGift) => {
    if ((couple.coins || 0) < gift.cost) {
      onToast('Not enough Couple Coins', 'Play games or answer daily questions to earn more!');
      return;
    }
    try {
      await updateCoupleSettings(couple.coupleId, {
        coins: (couple.coins || 0) - gift.cost,
      });
      await sendChatMessage(couple, profile, {
        type: 'gift',
        content: `Sent ${gift.emoji} ${gift.name}: "${gift.description}"`,
      });
      audioSynth.playChime('gift');
      setGiftShowcase({ gift, senderName: profile.displayName });
      triggerReaction(gift.emoji, profile.displayName, true);
      setTimeout(() => setGiftShowcase(null), 3200);
    } catch (err) {
      onToast('Gift failed', toFriendlyError(err));
    }
  };

  const refreshRecentMedia = async () => {
    try {
      const res = await fetch('/api/media/recent');
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; files?: { fileId: string; url: string; size: number; createdAt: number }[] };
        if (Array.isArray(data.files)) {
          setRecentMediaList(data.files);
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (activePanel === 'watch') {
      void refreshRecentMedia();
    }
  }, [activePanel]);

  // Handle uploading local video to server so both partners can stream it simultaneously
  const handleVideoFileUpload = (file: File) => {
    if (!file) return;
    if (file.size > 500 * 1024 * 1024) {
      onToast('File too large', 'Please choose a video file under 500MB.');
      return;
    }

    setUploadingVideo(true);
    setUploadProgress(0);
    setUploadFileName(file.name);
    setPartnerLocalFileUnavailable(false);

    // Notify partner immediately via WebSocket so their screen opens Watch Together!
    realtimeClient.send({
      type: 'media:sync',
      action: 'uploading',
      fileName: file.name,
      percent: 0,
    });

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media/upload');
    xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    xhr.setRequestHeader('content-type', file.type || 'video/mp4');

    let lastProgressSend = 0;
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        const percent = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        setUploadProgress(percent);
        const now = Date.now();
        if (now - lastProgressSend > 250) {
          lastProgressSend = now;
          realtimeClient.send({
            type: 'media:sync',
            action: 'uploading',
            fileName: file.name,
            percent,
          });
        }
      }
    };

    xhr.onload = () => {
      setUploadingVideo(false);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText) as { ok?: boolean; url?: string; fileId?: string };
          if (data.url) {
            setUploadProgress(100);
            setWatchSourceType('url');
            setVideoUrl(data.url);
            setVideoTime(0);
            setPartnerLocalFileUnavailable(false);
            void refreshRecentMedia();
            onToast('🎬 Video uploaded & ready!', `Now streaming "${file.name}" to both of your screens.`);

            // Broadcast play to both WebSocket and Firestore!
            syncWatchAction('play', 0, 'url', undefined, data.url, file.name);
            return;
          }
        } catch (err) {
          console.error('Error parsing upload response:', err);
        }
      }
      onToast('Upload failed', 'Server was unable to process video file.');
      realtimeClient.send({ type: 'media:sync', action: 'upload_failed' });
    };

    xhr.onerror = () => {
      setUploadingVideo(false);
      onToast('Upload failed', 'Network connection issue while uploading video.');
      realtimeClient.send({ type: 'media:sync', action: 'upload_failed' });
    };

    xhr.send(file);
  };

  // --- Watch Together Controls ---
  const syncWatchAction = (
    action: 'play' | 'pause' | 'seek',
    timeOverride?: number,
    sourceOverride?: 'ambient_reel' | 'local_file' | 'url',
    reelIdxOverride?: number,
    mediaUrlOverride?: string,
    titleOverride?: string,
  ) => {
    const src = sourceOverride ?? watchSourceType;
    const rIdx = reelIdxOverride ?? selectedReelIdx;
    const t = timeOverride ?? videoTime;
    const reel = AMBIENT_CINEMA_REELS[rIdx % AMBIENT_CINEMA_REELS.length];
    const targetUrl = mediaUrlOverride !== undefined ? mediaUrlOverride : (src === 'url' ? videoUrl : '');
    const mediaTitle = titleOverride ?? (src === 'ambient_reel' ? reel.title : (targetUrl ? 'Shared Movie' : 'Shared Video'));
    const mediaId = src === 'ambient_reel' ? reel.id : (targetUrl ? 'custom_stream' : 'custom_video');

    if (action === 'play') {
      setVideoPlaying(true);
      void videoElRef.current?.play().catch(() => {});
      void recordCoupleActivity(couple, 'watchSessions', 15);
    } else if (action === 'pause') {
      setVideoPlaying(false);
      videoElRef.current?.pause();
    } else {
      setVideoTime(t);
      if (videoElRef.current) videoElRef.current.currentTime = t;
    }

    const nowTs = Date.now();
    lastMediaUpdatedRef.current = nowTs;
    realtimeClient.send({
      type: 'media:sync',
      action,
      sourceType: src,
      mediaUrl: targetUrl,
      title: mediaTitle,
      currentTime: t,
      playbackRate,
      reelIdx: rIdx,
    });
    void updateRoomState(couple.coupleId, {
      mode: 'movie',
      hostUserId: profile.uid,
      activeSession: {
        sessionId: `movie_${mediaId}`,
        sessionType: 'movie',
        mediaId,
        title: mediaTitle,
        startedBy: profile.uid,
        startedByName: profile.displayName || 'Partner',
        status: 'active',
        createdAt: nowTs,
      },
      mediaState: {
        mediaId,
        title: mediaTitle,
        sourceType: src,
        mediaUrl: targetUrl.slice(0, 1000),
        reelIdx: rIdx,
        durationSec: src === 'ambient_reel' ? reel.durationSec : Math.round(videoDuration),
        playbackState: action === 'pause' ? 'paused' : 'playing',
        currentTime: Math.floor(t),
        playbackRate,
        controllerUserId: profile.uid,
        lastUpdated: nowTs,
      },
    });
  };

  const handleSyncToAuthoritativeWatch = () => {
    const ms = roomState?.mediaState;
    if (ms && ms.controllerUserId !== profile.uid) {
      const elapsedSec =
        ms.playbackState === 'playing'
          ? Math.max(0, (Date.now() - ms.lastUpdated) / 1000) * (ms.playbackRate || 1)
          : 0;
      const target = (ms.currentTime || 0) + elapsedSec;
      setVideoTime(target);
      setVideoPlaying(ms.playbackState === 'playing');
      if (videoElRef.current && ms.sourceType !== 'ambient_reel') {
        videoElRef.current.currentTime = target;
        if (ms.playbackState === 'playing') void videoElRef.current.play().catch(() => {});
        else videoElRef.current.pause();
      }
      onToast('Synced with partner ❤️');
      return;
    }
    syncWatchAction('seek', videoTime);
    onToast('Broadcast sync timestamp ❤️');
  };

  // --- Music Together Controls ---
  const playMusicTrack = (idx: number, playState: boolean) => {
    const track = playlist[idx];
    if (!track) return;
    setMusicTrackIdx(idx);
    setMusicPlaying(playState);
    setChillSoundPlaying(false);
    if (playState) {
      audioSynth.setVolume(musicVol);
      audioSynth.playPreset(track.synthPreset);
    } else {
      audioSynth.stop();
    }
    const nowTs = Date.now();
    lastMusicUpdatedRef.current = nowTs;
    realtimeClient.send({
      type: 'music:sync',
      trackIdx: idx,
      isPlaying: playState,
    });
    void updateRoomState(couple.coupleId, {
      mode: 'music',
      hostUserId: profile.uid,
      activeSession: {
        sessionId: `music_${track.id}`,
        sessionType: 'music',
        mediaId: track.id,
        title: track.title,
        startedBy: profile.uid,
        startedByName: profile.displayName || 'Partner',
        status: 'active',
        createdAt: nowTs,
      },
      musicState: {
        trackId: track.id,
        trackIdx: idx,
        title: track.title,
        artist: track.artist,
        synthPreset: track.synthPreset,
        isPlaying: playState,
        positionSec: 0,
        controllerUserId: profile.uid,
        lastUpdated: nowTs,
      },
    });
  };

  const handleAddSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSongTitle.trim() || !newSongArtist.trim()) return;
    try {
      await addPlaylistTrack(couple, profile.uid, {
        title: newSongTitle,
        artist: newSongArtist,
        mood: 'Our Vibe',
        durationSec: 195,
        synthPreset: newSongPreset,
      });
      setNewSongTitle('');
      setNewSongArtist('');
      onToast('Added to Our Songs ❤️');
    } catch (err) {
      onToast('Could not add song', toFriendlyError(err));
    }
  };

  // --- Virtual Date Night Generator ---
  const generateDateNight = async () => {
    setDateLoading(true);
    setDateStepIdx(0);
    try {
      const res = await fetch('/api/ai/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intent: 'date_night',
          theme: dateTheme,
          minutes: 30,
          coupleNames: couple.coupleName,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: typeof datePlan };
        if (json.data?.steps?.length) {
          setDatePlan(json.data);
          await updateRoomState(couple.coupleId, {
            mode: 'date',
            hostUserId: profile.uid,
            activeSession: {
              sessionId: `date_${Date.now()}`,
              sessionType: 'date',
              title: json.data.title || `${dateTheme} for Two`,
              startedBy: profile.uid,
              startedByName: profile.displayName || 'Partner',
              status: 'active',
              createdAt: Date.now(),
            },
          });
          await recordCoupleActivity(couple, 'dateNights', 35);
          setDateLoading(false);
          return;
        }
      }
    } catch {
      // Fallback below
    }
    const fallbackTitle = `${dateTheme} for Two`;
    setDatePlan({
      title: fallbackTitle,
      intro: 'Settle in together, light the virtual candle, and take your time through each step.',
      steps: [
        { stepNumber: 1, kind: 'Couple Question', title: 'Warm Opener', prompt: 'What made you smile most this week?', durationMin: 5 },
        { stepNumber: 2, kind: 'Music Session', title: 'Set the Soundtrack', prompt: 'Play Midnight Reflections in Our Songs together.', durationMin: 5 },
        { stepNumber: 3, kind: 'Mini Game', title: 'Playful Spark', prompt: 'Play 3 rounds of Who Knows Me Better?.', durationMin: 7 },
        { stepNumber: 4, kind: 'Fun Challenge', title: '60-Second Appreciation', prompt: 'Each partner shares 3 small things they appreciate.', durationMin: 5 },
        { stepNumber: 5, kind: 'Deep Question', title: 'Looking Ahead', prompt: 'Describe one perfect weekend we should plan this year.', durationMin: 5 },
        { stepNumber: 6, kind: 'Memory Activity', title: 'Save Tonight', prompt: 'Write a quick note in Our Memories to remember tonight.', durationMin: 3 },
      ],
    });
    await updateRoomState(couple.coupleId, {
      mode: 'date',
      hostUserId: profile.uid,
      activeSession: {
        sessionId: `date_${Date.now()}`,
        sessionType: 'date',
        title: fallbackTitle,
        startedBy: profile.uid,
        startedByName: profile.displayName || 'Partner',
        status: 'active',
        createdAt: Date.now(),
      },
    });
    await recordCoupleActivity(couple, 'dateNights', 35);
    setDateLoading(false);
  };

  const activeModeMeta = ROOM_MODES.find((m) => m.id === currentMode) || ROOM_MODES[0];
  const currentReel = AMBIENT_CINEMA_REELS[selectedReelIdx % AMBIENT_CINEMA_REELS.length];
  const currentSubtitle =
    currentReel.subtitles[Math.floor(videoTime / 6) % currentReel.subtitles.length];

  const handleSafeExitRoom = () => {
    if (callStatus !== 'idle' && callStatus !== 'ended' && callStatus !== 'declined') {
      endVideoCall(true);
    }
    audioSynth.stop();
    onExitRoom();
  };

  const handleSafeDisconnect = () => {
    if (callStatus !== 'idle' && callStatus !== 'ended' && callStatus !== 'declined') {
      endVideoCall(true);
    }
    audioSynth.stop();
    if (onDisconnectPartner) {
      onDisconnectPartner();
    } else {
      onExitRoom();
    }
  };

  const handleIncomingPartnerAction = (
    act: AvatarActionType,
    senderName: string,
    actionId?: string,
    timestamp?: number,
  ) => {
    if (timestamp && timestamp < roomMountedAtRef.current - 3000) return;
    if (actionId) {
      if (processedActionIdsRef.current.has(actionId)) return;
      processedActionIdsRef.current.add(actionId);
      if (processedActionIdsRef.current.size > 100) {
        const first = processedActionIdsRef.current.values().next().value;
        if (first) processedActionIdsRef.current.delete(first);
      }
    }

    if (act === 'dance') {
      setPartnerDancing(true);
    } else if (act === 'idle' || act === 'sit' || act === 'stand') {
      setPartnerDancing(false);
    }

    setPartnerActionEvent({ action: act, seq: Date.now() + Math.random() });

    const meta = LIVE_ACTIONS.find((item) => item.id === act);
    if (meta) {
      onToast(`${senderName} ${meta.toastText}`);
      if (meta.reactionEmoji) {
        triggerReaction(meta.reactionEmoji, senderName, false);
      }
    } else if (act === 'idle') {
      onToast(`${senderName} paused dancing`);
    }
  };

  const triggerAvatarAction = (action: AvatarActionType) => {
    const now = Date.now();
    if (now - lastActionSentAtRef.current < 180) return;
    lastActionSentAtRef.current = now;

    let outgoingAction: AvatarActionType = action;
    if (action === 'dance') {
      if (selfDancing) {
        outgoingAction = 'idle';
        setSelfDancing(false);
      } else {
        setSelfDancing(true);
      }
    } else if (action === 'stand' || action === 'sit') {
      setSelfStanding(action === 'stand');
      setSelfDancing(false);
    }

    const actionId = `${profile.uid.slice(0, 6)}_${now}_${Math.random().toString(36).slice(2, 6)}`;
    setActiveActionPulse(action);
    window.setTimeout(() => {
      setActiveActionPulse((curr) => (curr === action ? null : curr));
    }, 750);

    setLocalActionEvent({ action: outgoingAction, seq: now });
    realtimeClient.send({ type: 'avatar:action', action: outgoingAction, actionId });
    void sendRoomAction(couple, profile, outgoingAction, actionId);
  };

  const handleActivateRoomMode = (modeId: RoomMode) => {
    const meta = ROOM_MODES.find((rm) => rm.id === modeId);
    const modeChanged = currentMode !== modeId;

    if (modeChanged || roomState?.hostUserId !== profile.uid) {
      void updateRoomState(couple.coupleId, {
        mode: modeId,
        hostUserId: profile.uid,
      });
    }

    if (modeId === 'movie') {
      setCameraPreset('cinema');
      openPanel('watch');
    } else if (modeId === 'music') {
      openPanel('music');
    } else if (modeId === 'game') {
      openPanel('games');
    } else if (modeId === 'date') {
      openPanel('date');
    } else if (modeId === 'hangout') {
      setCameraPreset('lounge');
      setPromptCardOpen(true);
      openPanel('chat');
    } else if (modeId === 'chill') {
      setCameraPreset('window');
      openPanel('chill');
    } else if (modeId === 'memory') {
      setCameraPreset('lounge');
      openPanel('memory');
    } else {
      openPanel('none');
    }

    if (modeChanged && meta) {
      onToast(`${meta.emoji} ${meta.label}`, meta.subtitle);
    }
  };

  const toggleChillSoundscape = (presetId = chillPreset, forcePlay?: boolean) => {
    const nextPlaying = forcePlay !== undefined ? forcePlay : !(chillSoundPlaying && chillPreset === presetId);
    setChillPreset(presetId);
    setChillSoundPlaying(nextPlaying);
    setMusicPlaying(false);
    if (nextPlaying) {
      audioSynth.setVolume(musicVol);
      audioSynth.playPreset(presetId);
      void updateRoomState(couple.coupleId, { ambientTrack: presetId });
    } else {
      audioSynth.stop();
    }
  };

  const handleSharePromptToChat = async (question: string, category: string) => {
    try {
      await sendChatMessage(couple, profile, {
        type: 'text',
        content: `💬 ${category} Prompt: ${question}`,
        disappearing,
      });
      setPromptIdx((i) => (i + 1) % DAILY_QUESTIONS_BANK.length);
      onToast('Prompt sent to Couple Chat 💬');
    } catch (err) {
      onToast('Could not send prompt', toFriendlyError(err));
    }
  };

  const handleSaveRoomMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memTitle.trim()) return;
    setMemSaving(true);
    try {
      const cleanTitle = memTitle.trim();
      await createMemory(couple, profile.uid, {
        type: memMediaUrl ? 'photo' : 'note',
        title: cleanTitle,
        caption: memCaption.trim(),
        mediaUrl: memMediaUrl || undefined,
        memoryDate: memDate,
        category: 'Moment',
      });
      if (memMediaUrl && memSyncFrame) {
        await updateRoomState(couple.coupleId, {
          featuredPhotoUrl: memMediaUrl,
          featuredPhotoTitle: cleanTitle,
        });
      }
      setMemTitle('');
      setMemCaption('');
      setMemMediaUrl('');
      setMemoryFormOpen(false);
      onToast(
        memMediaUrl && memSyncFrame ? 'Memory saved & shown in 3D frame 🖼️' : 'Memory saved ❤️',
        cleanTitle,
      );
    } catch (err) {
      onToast('Could not save memory', toFriendlyError(err));
    } finally {
      setMemSaving(false);
    }
  };

  const handleObjectInteract = (objectId: RoomInteractiveId) => {
    if (objectId === 'tv_screen') {
      setCameraPreset('cinema');
      openPanel('watch');
    } else if (objectId === 'music_player') {
      openPanel('music');
    } else if (objectId === 'game_console') {
      openPanel('games');
    } else if (objectId === 'photo_frame') {
      openPanel('memory');
      onToast('Couple Photo Frame 🖼️', 'Pick any memory photo to display on your 3D wall frame.');
    } else if (objectId === 'gift_box') {
      openPanel('gifts');
    } else if (objectId === 'candle') {
      openPanel('date');
      onToast('🕯️ Candlelight glow boosted');
    } else if (objectId === 'coffee_cup') {
      onToast('☕ Fresh coffee steam for two');
    } else if (objectId === 'bookshelf_lamp') {
      openPanel('customize');
    } else if (objectId === 'window') {
      const order: TimeAtmosphere[] = ['auto', 'evening', 'night', 'late_night', 'morning'];
      const next = order[(order.indexOf(currentAtmosphere) + 1) % order.length];
      void updateRoomState(couple.coupleId, { timeAtmosphere: next });
      onToast(`🪟 Window ambience: ${next.replace('_', ' ')}`);
    }
  };

  // Real user-owned avatars mapped strictly to Seat A (User A) and Seat B (User B)
  const storedPartnerAvatar = isUserA
    ? couple.partnerB?.avatarConfig
    : couple.partnerA?.avatarConfig;
  const resolvedPartnerAvatar =
    livePartnerAvatar &&
    (!storedPartnerAvatar ||
      (livePartnerAvatar.customizedAt || 0) >= (storedPartnerAvatar.customizedAt || 0))
      ? livePartnerAvatar
      : storedPartnerAvatar;

  const resolvedAvatarA = isUserA ? profile.avatarConfig : resolvedPartnerAvatar;
  const resolvedAvatarB = isUserA ? resolvedPartnerAvatar : profile.avatarConfig;
  const resolvedNameA = isUserA ? profile.displayName : (couple.partnerA?.displayName || 'Partner A');
  const resolvedNameB = isUserA ? (couple.partnerB?.displayName || 'Partner B') : profile.displayName;
  const presentA = isUserA ? true : partnerInRoom;
  const presentB = isUserA ? partnerInRoom : true;

  return (
    <div className="relative w-full h-[calc(100vh-4rem)] sm:h-[calc(100vh-3.5rem)] overflow-hidden bg-[#07070b]">
      {/* 3D Interactive Couple Room Canvas */}
      <div className="absolute inset-0">
        <CoupleRoom3D
          theme={currentTheme}
          mode={currentMode}
          avatarA={resolvedAvatarA}
          avatarB={resolvedAvatarB}
          nameA={resolvedNameA}
          nameB={resolvedNameB}
          presentA={presentA}
          presentB={presentB}
          viewerSlot={isUserA ? 'A' : 'B'}
          cameraPreset={cameraPreset}
          timeAtmosphere={currentAtmosphere}
          decorations={enabledDecorations}
          featuredPhotoUrl={roomState?.featuredPhotoUrl}
          featuredPhotoTitle={roomState?.featuredPhotoTitle}
          qualityMode={currentQuality}
          musicPlaying={musicPlaying}
          activeGiftEmoji={giftShowcase?.gift.emoji || null}
          activeReactionEmoji={lastReactionEmoji}
          localActionEvent={localActionEvent}
          partnerActionEvent={partnerActionEvent}
          dancingA={isUserA ? selfDancing : partnerDancing}
          dancingB={isUserA ? partnerDancing : selfDancing}
          onObjectInteract={handleObjectInteract}
          backdropFallbackUrl="/src/assets/images/couplegram_hero_room_night_1795890809728.jpg"
        />
      </div>

      {/* Top Minimal Room Bar (No backdrop-blur over WebGL) */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 sm:px-4 py-2 rounded-2xl bg-[#0d0d14]/90 border border-white/10">
          <button
            type="button"
            onClick={handleSafeExitRoom}
            className="text-xs font-semibold text-[#f5f2eb] hover:text-[#f28da0] pr-2.5 border-r border-white/10 transition-colors"
          >
            ← Leave Room
          </button>
          <span className="text-sm font-semibold truncate max-w-[120px] sm:max-w-xs">
            {roomState?.roomName || couple.coupleName}
          </span>
          <span className="text-xs text-[#f28da0] hidden sm:inline">
            · {activeModeMeta.emoji} {activeModeMeta.label}
          </span>
          <span className="hidden md:inline-flex items-center gap-1.5 pl-2 border-l border-white/10 text-[11px] text-[#dcd6cb]">
            <span
              className={`w-2 h-2 rounded-full ${
                !partnerPaired
                  ? 'bg-white/25'
                  : partnerInRoom
                    ? 'bg-emerald-400'
                    : partnerOnline
                      ? 'bg-amber-300'
                      : 'bg-white/25'
              }`}
            />
            {!partnerPaired
              ? 'Not paired'
              : partnerInRoom
                ? `${partnerName} in room`
                : partnerOnline
                  ? `${partnerName} online`
                  : `${partnerName} offline`}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {/* Camera presets */}
          <div className="hidden md:flex items-center gap-1 p-1 rounded-2xl bg-[#0d0d14]/90 border border-white/10">
            {([
              ['lounge', 'Lounge'],
              ['avatars', 'Avatars'],
              ['window', 'Skyline'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setCameraPreset(key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  cameraPreset === key ? 'bg-[#d95f76] text-white' : 'text-[#9e9aa8] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAvatarModalOpen(true)}
            className="min-h-[40px] px-3 rounded-2xl bg-[#0d0d14]/90 hover:bg-[#191926] border border-white/15 text-xs font-semibold text-[#f5f2eb] inline-flex items-center gap-1.5 transition-colors"
            title="Customize your personal 3D avatar"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#9d84d4]" />
            <span className="hidden sm:inline">Edit Avatar</span>
          </button>

          <button
            type="button"
            onClick={() => realtimeClient.send({ type: 'im_here' })}
            className="min-h-[40px] px-3 sm:px-3.5 rounded-2xl bg-[#0d0d14]/90 border border-white/10 text-xs font-semibold text-[#f28da0] hover:bg-[#191926]"
          >
            I&apos;m Here ❤️
          </button>

          {callStatus === 'idle' || callStatus === 'declined' || callStatus === 'ended' ? (
            <button
              type="button"
              onClick={() => void startVideoCall()}
              className="min-h-[40px] px-3.5 sm:px-4 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5" />
              Call
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openPanel(activePanel === 'my_screen' ? 'none' : 'my_screen')}
              className="min-h-[40px] px-3.5 rounded-2xl bg-[#9d84d4] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              My Screen
            </button>
          )}

          {partnerPaired && onDisconnectPartner && (
            <button
              type="button"
              onClick={handleSafeDisconnect}
              title={`Disconnect from ${partnerName} (keeps your streak saved)`}
              className="min-h-[40px] px-3 rounded-2xl bg-[#0d0d14]/90 hover:bg-white/15 border border-white/15 text-xs font-semibold text-[#dcd6cb] inline-flex items-center gap-1.5 transition-colors"
            >
              <Unlink className="w-3.5 h-3.5 text-[#f28da0]" />
              <span className="hidden sm:inline">Disconnect</span>
            </button>
          )}
        </div>
      </div>

      {/* Room Status + First-Entry Avatar Prompt + Live Partner Session Banners + Subtle Birthday Corner Widget (gracefully hidden when any menu panel is open) */}
      <AnimatePresence>
        {activePanel === 'none' && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="absolute top-16 left-3 right-3 z-20 flex flex-col sm:flex-row sm:items-start justify-between gap-2 pointer-events-none"
          >
            <div className="flex flex-col gap-2 sm:max-w-md">
              {videoPlaying && (
                <div className="pointer-events-auto rounded-2xl bg-gradient-to-r from-[#14121e]/95 to-[#241228]/95 border border-[#d95f76]/60 px-4 py-2.5 flex items-center justify-between gap-3 shadow-2xl">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-white truncate">
                        🎬 Movie Playing in Sync
                      </p>
                      <p className="text-[11px] text-[#f28da0] truncate">
                        Tap to view Cinema screen together
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCameraPreset('cinema');
                      openPanel('watch');
                    }}
                    className="min-h-[32px] px-3.5 rounded-xl bg-gradient-to-r from-[#d95f76] to-[#7a5af8] text-white text-xs font-semibold shadow-md shrink-0 hover:scale-105 transition-transform"
                  >
                    Open Cinema 🍿
                  </button>
                </div>
              )}
              {!profile.avatarConfig?.customizedAt && !avatarNudgeDismissed && (
                <div className="pointer-events-auto rounded-2xl bg-[#14121e]/95 border border-[#9d84d4]/40 px-4 py-2.5 flex items-center justify-between gap-3 shadow-xl">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#f5f2eb]">
                      ✨ Customize My Avatar
                    </p>
                    <p className="text-[11px] text-[#9e9aa8]">
                      Style your own 3D character so {partnerName} sees the real you.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setAvatarModalOpen(true)}
                      className="min-h-[32px] px-3 rounded-xl bg-[#d95f76] text-white text-[11px] font-semibold"
                    >
                      Customize
                    </button>
                    <button
                      type="button"
                      onClick={() => setAvatarNudgeDismissed(true)}
                      className="min-h-[32px] px-2 rounded-xl bg-white/10 text-[11px] text-[#9e9aa8]"
                    >
                      Later
                    </button>
                  </div>
                </div>
              )}

              {partnerPaired && !partnerInRoom && (
                <div className="pointer-events-auto rounded-2xl bg-[#0d0d14]/92 border border-white/12 px-4 py-2.5 text-xs space-y-1 shadow-xl">
                  <p className="font-semibold text-[#f5f2eb]">
                    ❤️ Connected with {partnerName} · Waiting for {partnerName} to enter the room…
                  </p>
                  <p className="text-[11px] text-[#9e9aa8] flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      You are online in room
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className={`w-1.5 h-1.5 rounded-full ${partnerOnline ? 'bg-amber-300' : 'bg-white/30'}`} />
                      {partnerOnline
                        ? `Partner online (${partnerPresence?.currentMode || 'Home'})`
                        : 'Partner offline'}
                    </span>
                  </p>
                </div>
              )}

              {roomState?.activeSession?.status === 'active' &&
                roomState.activeSession.startedBy !== profile.uid && (
                  <div className="pointer-events-auto rounded-2xl bg-[#14121e]/95 border border-[#d95f76]/40 px-4 py-2.5 flex items-center justify-between gap-3 shadow-xl">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#f28da0] truncate">
                        {roomState.activeSession.sessionType === 'movie' && `🎬 ${roomState.activeSession.startedByName} started a movie night`}
                        {roomState.activeSession.sessionType === 'game' && `🎮 ${roomState.activeSession.startedByName} started Game Night`}
                        {roomState.activeSession.sessionType === 'music' && `🎵 ${roomState.activeSession.startedByName} started Music Together`}
                        {roomState.activeSession.sessionType === 'date' && `❤️ ${roomState.activeSession.startedByName} started Date Night`}
                      </p>
                      <p className="text-[11px] text-[#dcd6cb] truncate">
                        {roomState.activeSession.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const st = roomState.activeSession?.sessionType;
                        if (st === 'movie') {
                          setCameraPreset('cinema');
                          openPanel('watch');
                        } else if (st === 'game') {
                          openPanel('games');
                        } else if (st === 'music') {
                          openPanel('music');
                        } else {
                          openPanel('date');
                        }
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-[#d95f76] text-white text-[11px] font-semibold shrink-0"
                    >
                      {roomState.activeSession.sessionType === 'movie'
                        ? 'Join Movie'
                        : roomState.activeSession.sessionType === 'game'
                          ? 'Join Game'
                          : 'Join'}
                    </button>
                  </div>
                )}
            </div>

            {/* Subtle Partner Birthday Countdown Corner Widget (hidden during active call PiP so it never overlaps video) */}
            {partnerPaired &&
              (callStatus === 'idle' || callStatus === 'declined' || callStatus === 'ended') && (
                <div className="self-end sm:self-start shrink-0">
                  <BirthdayCountdown
                    partner={partner}
                    partnerName={partnerName}
                    savedWishCount={savedWishCount}
                    variant="corner"
                    onOpenWishlist={() => {
                      setWishlistSubTab('partner');
                      openPanel('wishlist');
                    }}
                  />
                </div>
              )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating PiP WebRTC Video Call Tile (slides to top-left while a right-side menu is open so they never collide) */}
      {callStatus !== 'idle' && myScreen.layout !== 'movie_only' && (
        <div
          className={`absolute top-16 z-30 rounded-2xl bg-[#0b0b12]/95 border border-white/15 overflow-hidden shadow-2xl transition-all duration-200 ${
            activePanel !== 'none' && !(activePanel === 'watch' && isFullscreenWatch)
              ? 'left-3 sm:left-4 right-auto'
              : 'right-3 left-auto'
          } ${
            pipMinimized
              ? 'w-44'
              : activePanel !== 'none'
                ? 'w-44 sm:w-64'
                : 'w-60 sm:w-72'
          }`}
        >
          <div className="px-3 py-2 flex items-center justify-between text-[11px] border-b border-white/10">
            <span className="inline-flex items-center gap-1.5 text-[#dcd6cb]">
              <Wifi
                className={`w-3 h-3 ${
                  networkQuality === 'good'
                    ? 'text-emerald-400'
                    : networkQuality === 'fair'
                      ? 'text-amber-300'
                      : 'text-red-400'
                }`}
              />
              {callStatus === 'connected'
                ? 'Live Call'
                : callStatus === 'reconnecting'
                  ? 'Reconnecting…'
                  : callStatus === 'ringing'
                    ? 'Ringing…'
                    : callStatus === 'connecting' || callStatus === 'accepted'
                      ? 'Connecting…'
                      : callStatus === 'declined'
                        ? 'Declined'
                        : callStatus === 'ended'
                          ? 'Ended'
                          : 'Calling…'}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPipMinimized(!pipMinimized)}
                className="p-1 text-[#9e9aa8] hover:text-white"
                aria-label="Minimize or maximize call window"
              >
                {pipMinimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {!pipMinimized && (
            <div className="relative bg-black aspect-video">
              {myScreen.showPartnerVideo ? (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  muted={!myScreen.speakerOn}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-[#12121a]">
                  <EyeOff className="w-5 h-5 text-[#9d84d4] mb-1" />
                  <span className="text-[11px] font-medium text-[#dcd6cb]">
                    Partner hidden on My Screen
                  </span>
                  <span className="text-[10px] text-[#9e9aa8]">
                    Call stays connected
                  </span>
                </div>
              )}

              {/* Local self-preview */}
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`absolute bottom-2 right-2 w-16 h-11 rounded-lg object-cover border border-white/20 ${
                  myScreen.cameraOn ? 'opacity-100' : 'opacity-30'
                }`}
              />
            </div>
          )}

          {/* Call quick controls */}
          <div className="p-2 flex items-center justify-between gap-1 bg-[#111118]">
            <button
              onClick={toggleCamera}
              className={`min-h-[36px] flex-1 rounded-xl flex items-center justify-center ${
                myScreen.cameraOn ? 'bg-white/10 text-white' : 'bg-[#d95f76]/25 text-[#f28da0]'
              }`}
              title="Camera On/Off"
            >
              {myScreen.cameraOn ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={toggleMic}
              className={`min-h-[36px] flex-1 rounded-xl flex items-center justify-center ${
                myScreen.micOn ? 'bg-white/10 text-white' : 'bg-[#d95f76]/25 text-[#f28da0]'
              }`}
              title="Mic On/Off"
            >
              {myScreen.micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => void flipCamera()}
              className="min-h-[36px] flex-1 rounded-xl bg-white/10 text-white flex items-center justify-center"
              title="Flip Front/Rear Camera"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setMyScreen((s) => ({ ...s, showPartnerVideo: !s.showPartnerVideo }))}
              className={`min-h-[36px] flex-1 rounded-xl flex items-center justify-center ${
                myScreen.showPartnerVideo ? 'bg-white/10 text-white' : 'bg-[#9d84d4]/30 text-[#d4c7f5]'
              }`}
              title="Show/Hide Partner on My Screen"
            >
              {myScreen.showPartnerVideo ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => endVideoCall(true)}
              className="min-h-[36px] flex-1 rounded-xl bg-red-600 text-white flex items-center justify-center"
              title="End Call"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Animated Reactions Layer */}
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        <AnimatePresence>
          {floatingReactions.map((r) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 0, scale: 0.7 }}
              animate={{ opacity: [0, 1, 1, 0], y: -260, scale: [0.8, 1.25, 1] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.1, ease: 'easeOut' }}
              style={{ left: `${r.xOffset}%`, bottom: '18%' }}
              className="absolute text-3xl sm:text-4xl select-none"
            >
              {r.emoji}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Virtual Gift 3D Celebration Overlay */}
      <AnimatePresence>
        {giftShowcase && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center p-6"
          >
            <div className="rounded-3xl bg-[#111118]/95 border border-[#d95f76]/40 px-8 py-7 text-center shadow-2xl space-y-3">
              <motion.div
                animate={{ rotateY: [0, 360], scale: [1, 1.15, 1] }}
                transition={{ duration: 2, repeat: Infinity }}
                className="text-6xl"
              >
                {giftShowcase.gift.emoji}
              </motion.div>
              <p className="text-base font-semibold text-[#f5f2eb]">
                {giftShowcase.gift.name} sent with love ❤️
              </p>
              <p className="text-xs text-[#f28da0]">
                From {giftShowcase.senderName}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Feature Overlay Panels (Watch, Music, Chat, My Screen, Games, Wishlist, Gifts, Date Night, Customize) */}
      <AnimatePresence mode="wait">
        {activePanel !== 'none' && (
          <motion.div
            key={activePanel}
            initial={{ opacity: 0, y: 20, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.985 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className={`absolute z-30 ${
              activePanel === 'watch' && isFullscreenWatch
                ? 'inset-0 bg-[#07070b]'
                : 'left-3 right-3 sm:left-auto sm:right-4 bottom-3 sm:bottom-4 sm:w-[440px] lg:w-[520px] max-h-[calc(100%-6.25rem)] sm:max-h-[78vh]'
            } rounded-3xl bg-[#111118]/95 border border-white/12 shadow-2xl flex flex-col overflow-hidden`}
          >
            {/* Panel Header */}
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold truncate">
                {activePanel === 'watch' && 'Watch Together'}
                {activePanel === 'music' && 'Our Songs ❤️'}
                {activePanel === 'chat' && (currentMode === 'hangout' ? '💬 Hangout & Couple Chat' : 'Couple Chat')}
                {activePanel === 'chill' && '🌙 Ambient Chill'}
                {activePanel === 'memory' && '📸 Memory Gallery & Wall Frame'}
                {activePanel === 'games' && 'Room Games'}
                {activePanel === 'wishlist' && '❤️ Couple Wishlist'}
                {activePanel === 'gifts' && `Virtual Gifts · ${couple.coins || 0} Coins`}
                {activePanel === 'date' && 'Virtual Date Night'}
                {activePanel === 'customize' && 'Customize Room'}
                {activePanel === 'my_screen' && 'My Screen Controls'}
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openControlsDock}
                  className="min-h-[34px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-medium text-[#dcd6cb] inline-flex items-center gap-1.5 transition-colors"
                  title="Switch room mode or open controls"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#f28da0]" />
                  <span>Modes</span>
                </button>
                <button
                  type="button"
                  onClick={() => openPanel('none')}
                  className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Panel Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* 1. WATCH TOGETHER */}
              {activePanel === 'watch' && (
                <div ref={watchContainerRef} className="space-y-4">
                  <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-white/5">
                    {([
                      ['ambient_reel', 'Couplegram Reels'],
                      ['local_file', 'Upload Movie 🎬'],
                      ['url', 'Stream URL'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => setWatchSourceType(key)}
                        className={`flex-1 min-h-[36px] px-2.5 rounded-lg text-xs font-medium ${
                          watchSourceType === key ? 'bg-[#d95f76] text-white' : 'text-[#9e9aa8]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {watchSourceType === 'local_file' && (
                    <div className="space-y-3">
                      <label className={`min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-white/10 to-white/5 border border-white/20 hover:border-[#d95f76]/60 text-xs flex items-center justify-center gap-2.5 cursor-pointer transition-all shadow-sm ${uploadingVideo ? 'pointer-events-none opacity-60' : ''}`}>
                        <Upload className={`w-4 h-4 text-[#f28da0] ${uploadingVideo ? 'animate-bounce' : ''}`} />
                        <span className="font-semibold text-[#f5f2eb]">
                          {uploadingVideo ? `Uploading & Streaming (${uploadProgress}%)...` : 'Choose Video File from Device (MP4 / WebM / MOV)'}
                        </span>
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime,video/*"
                          className="hidden"
                          disabled={uploadingVideo}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              handleVideoFileUpload(f);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <p className="text-[11px] text-[#9e9aa8] text-center">
                        💡 Automatically uploads and streams directly to your partner&apos;s phone/app so you both watch simultaneously in real time.
                      </p>

                      {recentMediaList.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-[11px] font-semibold text-[#dcd6cb] flex items-center justify-between">
                            <span>Recently Uploaded Together:</span>
                            <button
                              type="button"
                              onClick={() => void refreshRecentMedia()}
                              className="text-[10px] text-[#f28da0] hover:underline"
                            >
                              Refresh
                            </button>
                          </div>
                          <div className="flex gap-2 overflow-x-auto pb-1">
                            {recentMediaList.map((m) => (
                              <button
                                key={m.fileId}
                                type="button"
                                onClick={() => {
                                  setVideoUrl(m.url);
                                  setWatchSourceType('url');
                                  setPartnerLocalFileUnavailable(false);
                                  setVideoTime(0);
                                  syncWatchAction('play', 0, 'url', undefined, m.url, m.fileId);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left shrink-0 text-xs text-[#dcd6cb] hover:text-white"
                              >
                                <div className="font-medium truncate max-w-[140px]">{m.fileId.split('_').slice(2).join('_') || m.fileId}</div>
                                <div className="text-[10px] text-[#9e9aa8]">{(m.size / (1024 * 1024)).toFixed(1)} MB</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {watchSourceType === 'url' && (
                    <input
                      type="url"
                      value={videoUrl}
                      onChange={(e) => {
                        setPartnerLocalFileUnavailable(false);
                        setVideoUrl(e.target.value);
                      }}
                      placeholder="Paste direct licensed MP4 / WebM URL…"
                      className="w-full min-h-[40px] px-3.5 rounded-xl bg-white/5 border border-white/10 text-xs"
                    />
                  )}

                  {watchSourceType === 'ambient_reel' && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {AMBIENT_CINEMA_REELS.map((r, i) => (
                        <button
                          key={r.id}
                          onClick={() => {
                            setPartnerLocalFileUnavailable(false);
                            setSelectedReelIdx(i);
                            setVideoDuration(r.durationSec);
                            syncWatchAction('seek', 0, 'ambient_reel', i);
                          }}
                          className={`px-3 py-2 rounded-xl text-left shrink-0 border text-xs ${
                            selectedReelIdx === i
                              ? 'bg-[#d95f76]/20 border-[#d95f76] text-white'
                              : 'bg-white/5 border-white/10 text-[#dcd6cb]'
                          }`}
                        >
                          <div className="font-semibold">{r.title}</div>
                          <div className="text-[10px] text-[#9e9aa8]">{r.subtitle}</div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Player Viewport */}
                  <div className="relative rounded-2xl overflow-hidden bg-black aspect-video border border-white/10">
                    {uploadingVideo ? (
                      <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-3 bg-[#111118]">
                        <div className="w-12 h-12 rounded-full bg-[#d95f76]/20 border border-[#d95f76]/40 flex items-center justify-center animate-pulse">
                          <Upload className="w-6 h-6 text-[#f28da0]" />
                        </div>
                        <div className="text-xs font-semibold text-white">Uploading &amp; Syncing Movie...</div>
                        <div className="text-[11px] text-[#9e9aa8] max-w-xs truncate">{uploadFileName}</div>
                        <div className="w-48 bg-white/10 rounded-full h-2 overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-[#d95f76] to-[#f28da0] h-full transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-[#f28da0] font-mono">{uploadProgress}%</span>
                      </div>
                    ) : partnerUploadingVideo ? (
                      <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-3 bg-[#111118]">
                        <div className="w-12 h-12 rounded-full bg-[#7a5af8]/20 border border-[#7a5af8]/40 flex items-center justify-center animate-bounce">
                          <Film className="w-6 h-6 text-[#a78bfa]" />
                        </div>
                        <div className="text-xs font-semibold text-white">
                          {partnerName} is uploading a movie for you two! 🍿
                        </div>
                        <div className="text-[11px] text-[#a78bfa] max-w-xs truncate">
                          &ldquo;{partnerUploadingVideo.fileName}&rdquo;
                        </div>
                        <div className="w-48 bg-white/10 rounded-full h-2 overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-[#7a5af8] to-[#f28da0] h-full transition-all duration-200"
                            style={{ width: `${partnerUploadingVideo.percent}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-[#9e9aa8]">
                          {partnerUploadingVideo.percent}% &bull; Playback will start simultaneously on both screens
                        </span>
                      </div>
                    ) : watchSourceType === 'ambient_reel' ? (
                      <canvas
                        ref={reelCanvasRef}
                        width={640}
                        height={360}
                        className="w-full h-full object-cover"
                      />
                    ) : videoUrl ? (
                      <>
                        <video
                          ref={videoElRef}
                          src={videoUrl}
                          playsInline
                          preload="auto"
                          onTimeUpdate={() => {
                            if (videoElRef.current) setVideoTime(videoElRef.current.currentTime);
                          }}
                          onLoadedMetadata={() => {
                            if (videoElRef.current) setVideoDuration(videoElRef.current.duration || 100);
                          }}
                          onPlay={() => setVideoPlaying(true)}
                          onPause={() => setVideoPlaying(false)}
                          className="w-full h-full object-contain"
                        />
                        {videoPlaying && videoElRef.current?.paused && (
                          <button
                            type="button"
                            onClick={() => {
                              void videoElRef.current?.play().catch(() => {});
                            }}
                            className="absolute inset-0 m-auto w-fit h-fit px-4 py-2.5 rounded-xl bg-[#d95f76] text-white text-xs font-semibold shadow-xl shadow-[#d95f76]/40 flex items-center gap-2 hover:scale-105 transition-transform"
                          >
                            <Play className="w-4 h-4 fill-white" /> Tap to Sync &amp; Play
                          </button>
                        )}
                      </>
                    ) : partnerLocalFileUnavailable ? (
                      <div className="w-full h-full flex flex-col items-center justify-center text-center p-4 space-y-2 bg-[#12121a]">
                        <p className="text-xs font-semibold text-[#f28da0]">
                          Movie stream initializing...
                        </p>
                        <p className="text-[11px] text-[#9e9aa8] max-w-xs">
                          Connecting to the shared media stream with {partnerName}.
                        </p>
                      </div>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-xs text-[#9e9aa8] p-4 text-center space-y-2">
                        <Film className="w-8 h-8 text-white/20" />
                        <span>Upload your video file or select a Reel above to watch simultaneously.</span>
                      </div>
                    )}

                    {showSubtitles && watchSourceType === 'ambient_reel' && (
                      <div className="absolute bottom-3 left-4 right-4 text-center">
                        <span className="inline-block px-3 py-1 rounded-lg bg-black/75 text-xs text-[#f5f2eb]">
                          {currentSubtitle}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Scrub Bar & Controls */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#9e9aa8]">
                      <span>{formatSec(videoTime)}</span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, videoDuration)}
                        value={videoTime}
                        onChange={(e) => syncWatchAction('seek', Number(e.target.value))}
                        className="flex-1 accent-[#d95f76]"
                      />
                      <span>{formatSec(videoDuration)}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => syncWatchAction(videoPlaying ? 'pause' : 'play')}
                          className="min-h-[40px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          {videoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          {videoPlaying ? 'Pause' : 'Play'}
                        </button>
                        <button
                          onClick={handleSyncToAuthoritativeWatch}
                          className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs font-medium"
                        >
                          Sync Now
                        </button>
                        <button
                          onClick={() => realtimeClient.send({ type: 'im_here' })}
                          className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs text-[#f28da0]"
                        >
                          I&apos;m Here ❤️
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            const rates = [0.75, 1, 1.25, 1.5];
                            const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
                            setPlaybackRate(next);
                            if (videoElRef.current) videoElRef.current.playbackRate = next;
                          }}
                          className="min-h-[36px] px-2.5 rounded-lg bg-white/5 text-xs font-mono-tabular"
                        >
                          {playbackRate}x
                        </button>
                        <button
                          onClick={() => setShowSubtitles(!showSubtitles)}
                          className={`min-h-[36px] px-2.5 rounded-lg text-xs ${
                            showSubtitles ? 'bg-[#9d84d4]/25 text-[#d4c7f5]' : 'bg-white/5 text-[#9e9aa8]'
                          }`}
                        >
                          CC
                        </button>
                        <button
                          onClick={() => setIsFullscreenWatch(!isFullscreenWatch)}
                          className="min-h-[36px] px-2.5 rounded-lg bg-white/5 text-xs"
                          aria-label="Toggle fullscreen watch"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. MUSIC TOGETHER (OUR SONGS) */}
              {activePanel === 'music' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-4 p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                    <img
                      src="/src/assets/images/couplegram_vinyl_cover_lofi_1795890812013.jpg"
                      alt="Our Songs cover art"
                      referrerPolicy="no-referrer"
                      className={`w-16 h-16 rounded-xl object-cover shrink-0 ${
                        musicPlaying ? 'ring-2 ring-[#d95f76]' : ''
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">
                        {playlist[musicTrackIdx]?.title || 'Our Songs'}
                      </p>
                      <p className="text-xs text-[#9e9aa8] truncate">
                        {playlist[musicTrackIdx]?.artist || 'Couplegram Studio'}
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          onClick={() => playMusicTrack(musicTrackIdx, !musicPlaying)}
                          disabled={playlist.length === 0}
                          className="min-h-[36px] px-3.5 rounded-xl bg-[#d95f76] text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          {musicPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          {musicPlaying ? 'Pause Sync' : 'Play Together'}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={musicVol}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setMusicVol(v);
                            audioSynth.setVolume(v);
                          }}
                          className="w-20 accent-[#9d84d4]"
                          aria-label="Music volume"
                        />
                      </div>
                    </div>
                  </div>

                  {playlist.length === 0 ? (
                    <p className="text-sm text-[#9e9aa8] text-center py-4">
                      Add the first song to Our Songs.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {playlist.map((t, i) => (
                        <div
                          key={t.id}
                          className={`p-3 rounded-xl flex items-center justify-between gap-2 border ${
                            i === musicTrackIdx && musicPlaying
                              ? 'bg-[#d95f76]/15 border-[#d95f76]/40'
                              : 'bg-white/[0.03] border-white/5'
                          }`}
                        >
                          <button
                            onClick={() => playMusicTrack(i, true)}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="text-xs font-semibold truncate">{t.title}</div>
                            <div className="text-[11px] text-[#9e9aa8] truncate">
                              {t.artist} · {t.mood || 'Ambient'}
                            </div>
                          </button>
                          <button
                            onClick={() => void deletePlaylistTrack(couple.coupleId, t.id)}
                            className="p-1.5 text-[#9e9aa8] hover:text-[#f28da0]"
                            aria-label="Remove track"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleAddSong} className="space-y-2 pt-2 border-t border-white/10">
                    <p className="text-xs font-medium text-[#dcd6cb]">Add to Our Songs</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={100}
                        value={newSongTitle}
                        onChange={(e) => setNewSongTitle(e.target.value)}
                        placeholder="Song title"
                        className="min-h-[40px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={80}
                        value={newSongArtist}
                        onChange={(e) => setNewSongArtist(e.target.value)}
                        placeholder="Artist"
                        className="min-h-[40px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={newSongPreset}
                        onChange={(e) => setNewSongPreset(e.target.value)}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#0b0b12] border border-white/10 text-xs"
                      >
                        <option value="lofi_midnight">Lo-Fi Midnight Chords</option>
                        <option value="rain_piano">Rainy Glass Piano</option>
                        <option value="warm_rhodes">Warm Rhodes Cafe</option>
                        <option value="starlight_pad">Starlight Ambient</option>
                      </select>
                      <button
                        type="submit"
                        className="min-h-[40px] px-4 rounded-xl bg-[#9d84d4] text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* 3. COUPLE CHAT */}
              {activePanel === 'chat' && (
                !chatUnlocked ? (
                  <div className="py-8 text-center space-y-3">
                    <Lock className="w-7 h-7 text-[#f28da0] mx-auto" />
                    <p className="text-sm font-semibold">Chat Locked</p>
                    <div className="flex max-w-[200px] mx-auto gap-2">
                      <input
                        type="password"
                        value={pinEntry}
                        onChange={(e) => setPinEntry(e.target.value)}
                        placeholder="PIN"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white/5 border border-white/10 text-sm text-center"
                      />
                      <button
                        onClick={() => {
                          if (pinEntry === chatPinLock) {
                            setChatUnlocked(true);
                            setPinEntry('');
                          } else {
                            onToast('Incorrect PIN');
                          }
                        }}
                        className="px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold"
                      >
                        Unlock
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Hangout Cozy Conversation Starter Card */}
                    <div className="rounded-2xl bg-[#9d84d4]/12 border border-[#9d84d4]/30 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setPromptCardOpen((v) => !v)}
                          className="text-[11px] font-semibold text-[#dcd6cb] inline-flex items-center gap-1.5 hover:text-white"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#f28da0]" />
                          <span>
                            Hangout Prompt · {DAILY_QUESTIONS_BANK[promptIdx % DAILY_QUESTIONS_BANK.length]?.category}
                          </span>
                          {promptCardOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPromptIdx((i) => (i + 1) % DAILY_QUESTIONS_BANK.length)}
                            className="min-h-[28px] px-2 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-medium text-[#dcd6cb] inline-flex items-center gap-1"
                            title="Next conversation prompt"
                          >
                            <RefreshCw className="w-3 h-3" /> Next
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const currentPrompt = DAILY_QUESTIONS_BANK[promptIdx % DAILY_QUESTIONS_BANK.length];
                              if (currentPrompt) {
                                void handleSharePromptToChat(currentPrompt.question, currentPrompt.category);
                              }
                            }}
                            className="min-h-[28px] px-2.5 rounded-lg bg-[#d95f76] hover:bg-[#e16d83] text-[10px] font-semibold text-white inline-flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" /> Ask
                          </button>
                        </div>
                      </div>
                      {promptCardOpen && (
                        <p className="text-xs text-[#f5f2eb] leading-relaxed">
                          &ldquo;{DAILY_QUESTIONS_BANK[promptIdx % DAILY_QUESTIONS_BANK.length]?.question}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9e9aa8]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={disappearing}
                          onChange={(e) => setDisappearing(e.target.checked)}
                          className="accent-[#d95f76]"
                        />
                        Disappearing
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            if (!chatPinLock) {
                              setChatPinLock('1234');
                              setChatUnlocked(false);
                              onToast('Chat lock set (demo PIN: 1234)');
                            } else {
                              setChatUnlocked(false);
                            }
                          }}
                          className="hover:text-white inline-flex items-center gap-1"
                        >
                          <Lock className="w-3 h-3" /> Lock
                        </button>
                        <button
                          onClick={() => void clearChatMessages(couple.coupleId, profile.uid)}
                          className="hover:text-[#f28da0]"
                        >
                          Clear Mine
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 max-h-[42vh] sm:max-h-72 min-h-[160px] overflow-y-auto pr-1">
                      {messages.length === 0 ? (
                        <p className="text-xs text-[#9e9aa8] text-center py-6">
                          Say hello to your partner ❤️
                        </p>
                      ) : (
                        messages.map((m) => {
                          const mine = m.senderId === profile.uid;
                          return (
                            <div
                              key={m.id}
                              className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 ${
                                  mine
                                    ? 'bg-[#d95f76]/25 border border-[#d95f76]/30 text-[#f5f2eb]'
                                    : 'bg-white/8 border border-white/10 text-[#dcd6cb]'
                                }`}
                              >
                                {m.replyPreview && (
                                  <div className="text-[10px] text-[#9e9aa8] border-b border-white/10 pb-1">
                                    Replying to: {m.replyPreview}
                                  </div>
                                )}
                                {m.type === 'image' && m.mediaUrl && !m.deleted && (
                                  <img
                                    src={m.mediaUrl}
                                    alt="Shared attachment"
                                    referrerPolicy="no-referrer"
                                    className="rounded-xl max-h-40 object-cover mb-1"
                                  />
                                )}
                                {m.type === 'voice' && m.mediaUrl && !m.deleted && (
                                  <audio src={m.mediaUrl} controls className="max-w-full h-8" />
                                )}
                                <p className={m.deleted ? 'italic text-[#9e9aa8]' : ''}>
                                  {m.content}
                                </p>
                                <div className="flex items-center justify-end gap-2 text-[10px] text-[#9e9aa8]">
                                  {m.disappearing && <span>Disappearing</span>}
                                  <button
                                    onClick={() => setReplyTo(m)}
                                    className="hover:text-white"
                                    title="Reply"
                                  >
                                    <Reply className="w-3 h-3" />
                                  </button>
                                  {mine && !m.deleted && (
                                    <button
                                      onClick={() => void deleteOwnMessage(couple.coupleId, m.id)}
                                      className="hover:text-[#f28da0]"
                                      title="Delete message"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                  {mine && <span>✓✓</span>}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                      {partnerTyping && (
                        <p className="text-[11px] text-[#f28da0]">
                          {partner?.displayName || 'Partner'} is typing…
                        </p>
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    {replyTo && (
                      <div className="px-3 py-1.5 rounded-xl bg-white/5 text-[11px] flex justify-between items-center">
                        <span className="truncate">Replying: {replyTo.content}</span>
                        <button onClick={() => setReplyTo(null)} className="text-[#f28da0]">✕</button>
                      </div>
                    )}

                    <form onSubmit={handleSendChat} className="flex items-center gap-1.5">
                      <label className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center cursor-pointer">
                        <ImageIcon className="w-4 h-4 text-[#9e9aa8]" />
                        <input type="file" accept="image/*" onChange={handleChatImageUpload} className="hidden" />
                      </label>
                      <button
                        type="button"
                        onClick={() => void toggleVoiceRecording()}
                        className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center ${
                          recordingVoice ? 'bg-red-500 text-white' : 'bg-white/5 text-[#9e9aa8]'
                        }`}
                        title="Record Voice Note"
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                      <input
                        ref={chatInputRef}
                        type="text"
                        maxLength={2000}
                        value={chatText}
                        onChange={(e) => {
                          setChatText(e.target.value);
                          realtimeClient.send({ type: 'typing', isTyping: true });
                          if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
                          typingTimerRef.current = window.setTimeout(() => {
                            realtimeClient.send({ type: 'typing', isTyping: false });
                          }, 1400);
                        }}
                        placeholder="Message…"
                        className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-white/5 border border-white/10 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={!chatText.trim()}
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-[#d95f76] text-white flex items-center justify-center disabled:opacity-40"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                )
              )}

              {/* 4. MY SCREEN — INDIVIDUAL VIDEO VISIBILITY */}
              {activePanel === 'my_screen' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#9d84d4]/12 border border-[#9d84d4]/30 p-3.5 text-xs text-[#dcd6cb] leading-relaxed">
                    <strong>My Screen</strong> controls only what appears on <em>your</em> device.
                    Hiding your partner removes their video tile from your screen while keeping your call and their camera connected.
                    Turning your <strong>Camera Off</strong> stops sending your video to them.
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      onClick={() => setMyScreen((s) => ({ ...s, showPartnerVideo: true }))}
                      className={`min-h-[46px] px-3 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                        myScreen.showPartnerVideo
                          ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                          : 'bg-white/5 border-white/10 text-[#9e9aa8]'
                      }`}
                    >
                      <Eye className="w-4 h-4" /> Show Partner
                    </button>
                    <button
                      onClick={() => setMyScreen((s) => ({ ...s, showPartnerVideo: false }))}
                      className={`min-h-[46px] px-3 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                        !myScreen.showPartnerVideo
                          ? 'bg-[#9d84d4]/30 border-[#9d84d4] text-white'
                          : 'bg-white/5 border-white/10 text-[#9e9aa8]'
                      }`}
                    >
                      <EyeOff className="w-4 h-4" /> Hide Partner
                    </button>
                    <button
                      onClick={toggleCamera}
                      className={`min-h-[46px] px-3 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                        !myScreen.cameraOn
                          ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                          : 'bg-white/5 border-white/10 text-[#dcd6cb]'
                      }`}
                    >
                      {myScreen.cameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                      {myScreen.cameraOn ? 'Camera On' : 'Camera Off'}
                    </button>
                    <button
                      onClick={toggleMic}
                      className={`min-h-[46px] px-3 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                        !myScreen.micOn
                          ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                          : 'bg-white/5 border-white/10 text-[#dcd6cb]'
                      }`}
                    >
                      {myScreen.micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                      {myScreen.micOn ? 'Mic On' : 'Mic Off'}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs text-[#9e9aa8]">My Screen Layout</span>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        ['call_and_activity', 'Call + Activity'],
                        ['movie_only', 'Movie Only'],
                        ['fullscreen_movie', 'Fullscreen'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => {
                            setMyScreen((s) => ({ ...s, layout: key }));
                            if (key === 'fullscreen_movie') {
                              openPanel('watch');
                              setIsFullscreenWatch(true);
                            }
                          }}
                          className={`min-h-[40px] px-2 rounded-xl text-[11px] font-semibold ${
                            myScreen.layout === key ? 'bg-[#d95f76] text-white' : 'bg-white/5 text-[#9e9aa8]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 5. VIRTUAL GIFTS */}
              {activePanel === 'gifts' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {VIRTUAL_GIFTS.map((gift) => (
                    <button
                      key={gift.id}
                      onClick={() => void handleSendGift(gift)}
                      className="p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-left flex items-center gap-3 transition-all"
                    >
                      <span className="text-2xl">{gift.emoji}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{gift.name}</div>
                        <div className="text-[11px] text-amber-300 font-mono-tabular">
                          {gift.cost} coins
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* 6. VIRTUAL DATE NIGHT */}
              {activePanel === 'date' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {DATE_THEMES.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setDateTheme(t.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium ${
                          dateTheme === t.id ? 'bg-[#d95f76] text-white' : 'bg-white/5 text-[#dcd6cb]'
                        }`}
                      >
                        {t.emoji} {t.label}
                      </button>
                    ))}
                  </div>

                  {!datePlan ? (
                    <button
                      onClick={() => void generateDateNight()}
                      disabled={dateLoading}
                      className="w-full min-h-[48px] rounded-2xl bg-[#d95f76] text-white text-sm font-semibold"
                    >
                      {dateLoading ? 'Curating Date Night…' : `❤️ Start ${dateTheme}`}
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <div className="rounded-2xl bg-white/[0.04] p-4 space-y-2 border border-white/10">
                        <div className="flex justify-between text-xs text-[#f28da0]">
                          <span>Step {dateStepIdx + 1} of {datePlan.steps.length}</span>
                          <span>{datePlan.steps[dateStepIdx]?.kind}</span>
                        </div>
                        <h4 className="text-base font-semibold">
                          {datePlan.steps[dateStepIdx]?.title}
                        </h4>
                        <p className="text-sm text-[#dcd6cb]">
                          {datePlan.steps[dateStepIdx]?.prompt}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() =>
                            setDateStepIdx((i) => Math.min(datePlan.steps.length - 1, i + 1))
                          }
                          className="flex-1 min-h-[44px] rounded-xl bg-[#d95f76] text-white text-xs font-semibold"
                        >
                          {dateStepIdx < datePlan.steps.length - 1 ? 'Next Date Step →' : 'Date Complete ❤️'}
                        </button>
                        <button
                          onClick={() => setDatePlan(null)}
                          className="min-h-[44px] px-4 rounded-xl bg-white/10 text-xs"
                        >
                          New Theme
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 7. ROOM CUSTOMIZATION */}
              {activePanel === 'customize' && (
                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <span className="text-xs text-[#9e9aa8]">Room Name</span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        value={customRoomName}
                        onChange={(e) => setCustomRoomName(e.target.value)}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs"
                      />
                      <button
                        onClick={() =>
                          void updateRoomState(couple.coupleId, {
                            roomName: customRoomName.trim() || 'Our Cozy Loft',
                          })
                        }
                        className="min-h-[40px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs text-[#9e9aa8]">3D Room Themes</span>
                    <div className="grid grid-cols-2 gap-2">
                      {ROOM_THEMES.map((t) => {
                        const locked = t.plusOnly && !profile.isPlus && !couple.isPlus;
                        return (
                          <button
                            key={t.id}
                            onClick={() => {
                              if (locked) {
                                onToast('Couplegram Plus Theme', 'Preview Couplegram Plus in Profile to unlock.');
                                return;
                              }
                              void updateRoomState(couple.coupleId, { theme: t.id });
                            }}
                            className={`min-h-[42px] px-3 rounded-xl border text-xs flex items-center justify-between ${
                              currentTheme === t.id
                                ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                                : 'bg-white/5 border-white/10 text-[#dcd6cb]'
                            }`}
                          >
                            <span>{t.emoji} {t.label}</span>
                            {locked && <Lock className="w-3 h-3 text-amber-300" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <span className="text-xs text-[#9e9aa8]">Window &amp; Lighting Atmosphere</span>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                      {([
                        ['auto', 'Auto'],
                        ['morning', 'Morning'],
                        ['evening', 'Evening'],
                        ['night', 'Night'],
                        ['late_night', 'Late Night'],
                      ] as [TimeAtmosphere, string][]).map(([atmId, label]) => (
                        <button
                          key={atmId}
                          type="button"
                          onClick={() => void updateRoomState(couple.coupleId, { timeAtmosphere: atmId })}
                          className={`min-h-[36px] px-2 rounded-xl text-[11px] font-medium ${
                            currentAtmosphere === atmId
                              ? 'bg-[#9d84d4] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <span className="text-xs text-[#9e9aa8]">3D Room Decorations</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ROOM_DECORATIONS.map((dec) => {
                        const active = enabledDecorations.includes(dec.id);
                        return (
                          <button
                            key={dec.id}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? enabledDecorations.filter((d) => d !== dec.id)
                                : [...enabledDecorations, dec.id];
                              void updateRoomState(couple.coupleId, { decorations: next });
                            }}
                            className={`min-h-[38px] px-3 rounded-xl border text-[11px] font-medium flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-[#d95f76]/20 border-[#d95f76]/60 text-white'
                                : 'bg-white/5 border-white/10 text-[#9e9aa8]'
                            }`}
                          >
                            <span className="truncate">{dec.emoji} {dec.label}</span>
                            {active && <Check className="w-3 h-3 text-[#f28da0] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#9e9aa8]">Couple Photo Frame</span>
                      {roomState?.featuredPhotoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateRoomState(couple.coupleId, {
                              featuredPhotoUrl: '',
                              featuredPhotoTitle: 'Our Favorite Memory',
                            })
                          }
                          className="text-[11px] text-[#f28da0] hover:underline"
                        >
                          Reset frame
                        </button>
                      )}
                    </div>
                    {memories.filter((m) => m.type === 'photo' && m.mediaUrl).length === 0 ? (
                      <p className="text-[11px] text-[#9e9aa8]">
                        Save a photo in Memories, then tap &ldquo;In Room&rdquo; to display it inside your 3D frame.
                      </p>
                    ) : (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {memories
                          .filter((m) => m.type === 'photo' && m.mediaUrl)
                          .slice(0, 8)
                          .map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                void updateRoomState(couple.coupleId, {
                                  featuredPhotoUrl: m.mediaUrl,
                                  featuredPhotoTitle: m.title,
                                })
                              }
                              className={`shrink-0 w-20 rounded-xl overflow-hidden border transition-all ${
                                roomState?.featuredPhotoUrl === m.mediaUrl
                                  ? 'border-[#d95f76] ring-2 ring-[#d95f76]/50'
                                  : 'border-white/10 opacity-80 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={m.mediaUrl}
                                alt={m.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-14 object-cover"
                              />
                              <p className="text-[10px] truncate px-1.5 py-1 bg-[#0b0b12]">
                                {m.title}
                              </p>
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <span className="text-xs text-[#9e9aa8]">3D Quality Mode</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['auto', 'high', 'medium', 'low'] as RoomQualityMode[]).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void updateRoomState(couple.coupleId, { qualityMode: q })}
                          className={`min-h-[36px] rounded-xl text-[11px] font-medium capitalize ${
                            currentQuality === q
                              ? 'bg-[#9d84d4] text-white'
                              : 'bg-white/5 text-[#dcd6cb]'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 8. COMPACT ROOM GAMES */}
              {activePanel === 'games' && (
                <GamesHub
                  profile={profile}
                  couple={couple}
                  roomState={roomState}
                  activeGames={activeGames}
                  compact
                  onToast={onToast}
                />
              )}

              {/* 9. COUPLE WISHLIST */}
              {activePanel === 'wishlist' && (
                <WishlistPanel
                  profile={profile}
                  couple={couple}
                  wishlistItems={wishlistItems}
                  privateGiftPlans={privateGiftPlans}
                  partnerName={partnerName}
                  initialSubTab={wishlistSubTab}
                  onToast={onToast}
                />
              )}

              {/* 10. AMBIENT CHILL DRAWER */}
              {activePanel === 'chill' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#6d7ab8]/15 border border-[#6d7ab8]/35 p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#f5f2eb] flex items-center gap-1.5">
                        <Moon className="w-3.5 h-3.5 text-[#9d84d4]" />
                        Midnight Calm Atmosphere
                      </p>
                      <p className="text-[11px] text-[#9e9aa8] mt-0.5">
                        Softens room lighting and syncs cozy lo-fi presence for two.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleChillSoundscape(chillPreset)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                        chillSoundPlaying
                          ? 'bg-[#d95f76] text-white'
                          : 'bg-[#9d84d4] hover:bg-[#ad96e0] text-white'
                      }`}
                    >
                      {chillSoundPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {chillSoundPlaying ? 'Pause' : 'Play Lo-Fi'}
                    </button>
                  </div>

                  {/* Soundscape Presets & Volume */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#dcd6cb] inline-flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-[#9d84d4]" />
                        Ambient Soundscape
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={musicVol}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setMusicVol(v);
                          audioSynth.setVolume(v);
                        }}
                        className="w-24 accent-[#9d84d4]"
                        aria-label="Chill ambient volume"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {CHILL_AMBIENT_SOUNDSCAPES.map((sound) => {
                        const isSelected = chillPreset === sound.id;
                        const isPlayingThis = isSelected && chillSoundPlaying;
                        return (
                          <button
                            key={sound.id}
                            type="button"
                            onClick={() => toggleChillSoundscape(sound.id, isPlayingThis ? false : true)}
                            className={`p-2.5 rounded-2xl border text-left transition-all ${
                              isPlayingThis
                                ? 'bg-[#9d84d4]/25 border-[#9d84d4] text-white'
                                : isSelected
                                  ? 'bg-white/8 border-white/20 text-[#f5f2eb]'
                                  : 'bg-white/[0.03] border-white/10 text-[#dcd6cb] hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-semibold truncate">{sound.label}</span>
                              {isPlayingThis && <span className="text-[10px] text-[#f28da0]">Playing</span>}
                            </div>
                            <p className="text-[10px] text-[#9e9aa8] truncate mt-0.5">{sound.subtitle}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Window & Lamp Lighting Mood */}
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <span className="text-xs font-medium text-[#dcd6cb]">Window &amp; Lighting Mood</span>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                      {([
                        ['auto', 'Auto'],
                        ['morning', 'Morning'],
                        ['evening', 'Evening'],
                        ['night', 'Night'],
                        ['late_night', 'Late Night'],
                      ] as [TimeAtmosphere, string][]).map(([atmId, label]) => (
                        <button
                          key={atmId}
                          type="button"
                          onClick={() => {
                            void updateRoomState(couple.coupleId, { timeAtmosphere: atmId });
                            onToast(`🪟 Atmosphere: ${label}`);
                          }}
                          className={`min-h-[38px] px-2 rounded-xl text-[11px] font-medium transition-colors ${
                            currentAtmosphere === atmId
                              ? 'bg-[#9d84d4] text-white'
                              : 'bg-white/5 hover:bg-white/10 text-[#dcd6cb]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Cozy Room Vibes */}
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <span className="text-xs font-medium text-[#dcd6cb]">Cozy Backdrop Vibe</span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {ROOM_THEMES.slice(0, 6).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            void updateRoomState(couple.coupleId, { theme: t.id });
                            onToast(`${t.emoji} ${t.label} vibe`);
                          }}
                          className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                            currentTheme === t.id
                              ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                              : 'bg-white/5 border-white/10 text-[#dcd6cb] hover:bg-white/10'
                          }`}
                        >
                          <span>{t.emoji}</span>
                          <span className="truncate">{t.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Camera Framing Quick Picks */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <span className="text-[11px] text-[#9e9aa8]">Camera View</span>
                    <div className="flex items-center gap-1.5">
                      {([
                        ['window', 'Skyline'],
                        ['lounge', 'Lounge'],
                        ['avatars', 'Couple'],
                      ] as const).map(([preset, label]) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCameraPreset(preset)}
                          className={`min-h-[34px] px-3 rounded-xl text-[11px] font-medium ${
                            cameraPreset === preset
                              ? 'bg-[#d95f76] text-white'
                              : 'bg-white/5 text-[#dcd6cb] hover:bg-white/10'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 11. MEMORY GALLERY & 3D WALL FRAME SYNC */}
              {activePanel === 'memory' && (
                <div className="space-y-4">
                  {/* Currently Synced Wall Frame Card */}
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center gap-3">
                    {roomState?.featuredPhotoUrl ? (
                      <img
                        src={roomState.featuredPhotoUrl}
                        alt={roomState.featuredPhotoTitle || '3D Wall Frame'}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-xl object-cover shrink-0 border border-white/15"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-[#d95f76]/15 border border-[#d95f76]/30 flex items-center justify-center shrink-0">
                        <Camera className="w-5 h-5 text-[#f28da0]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] uppercase tracking-wider text-[#f28da0]">
                        3D Wall Frame
                      </p>
                      <p className="text-xs font-semibold text-[#f5f2eb] truncate mt-0.5">
                        {roomState?.featuredPhotoTitle || 'Our Favorite Memory'}
                      </p>
                      <p className="text-[10px] text-[#9e9aa8]">
                        {roomState?.featuredPhotoUrl
                          ? 'Synced live in your 3D room'
                          : 'Pick any photo below to display on the wall'}
                      </p>
                    </div>
                    {roomState?.featuredPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          void updateRoomState(couple.coupleId, {
                            featuredPhotoUrl: '',
                            featuredPhotoTitle: 'Our Favorite Memory',
                          });
                          onToast('Wall frame reset');
                        }}
                        className="min-h-[34px] px-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-[11px] text-[#dcd6cb] shrink-0"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  {/* Filter Tabs + Inline Add Button */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
                      {([
                        ['all', 'All'],
                        ['photos', 'Photos'],
                        ['favorites', 'Favorites'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setMemoryFilter(key)}
                          className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold transition-colors ${
                            memoryFilter === key
                              ? 'bg-[#d95f76] text-white'
                              : 'text-[#9e9aa8] hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setMemoryFormOpen((v) => !v)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#9d84d4] hover:bg-[#ad96e0] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {memoryFormOpen ? 'Cancel' : 'Add Memory'}
                    </button>
                  </div>

                  {/* Inline Quick Add Memory Form */}
                  {memoryFormOpen && (
                    <form
                      onSubmit={handleSaveRoomMemory}
                      className="rounded-2xl bg-white/[0.04] border border-white/12 p-3.5 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          maxLength={120}
                          value={memTitle}
                          onChange={(e) => setMemTitle(e.target.value)}
                          placeholder="Memory title…"
                          className="min-h-[38px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs"
                        />
                        <input
                          type="date"
                          value={memDate}
                          onChange={(e) => setMemDate(e.target.value)}
                          className="min-h-[38px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs"
                        />
                      </div>
                      <input
                        type="text"
                        maxLength={1000}
                        value={memCaption}
                        onChange={(e) => setMemCaption(e.target.value)}
                        placeholder="Short caption or story (optional)"
                        className="w-full min-h-[38px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#f28da0]" />
                          <span>{memMediaUrl ? 'Change Photo' : 'Attach Photo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const dataUrl = await compressRoomMemoryImage(file);
                                setMemMediaUrl(dataUrl);
                              } catch (err) {
                                onToast('Photo error', toFriendlyError(err));
                              }
                            }}
                          />
                        </label>
                        {memMediaUrl && (
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#dcd6cb] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={memSyncFrame}
                              onChange={(e) => setMemSyncFrame(e.target.checked)}
                              className="accent-[#d95f76]"
                            />
                            Show in 3D frame
                          </label>
                        )}
                        <button
                          type="submit"
                          disabled={memSaving || !memTitle.trim()}
                          className="min-h-[36px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold disabled:opacity-50 ml-auto"
                        >
                          {memSaving ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Memory Cards Grid */}
                  {(() => {
                    const filteredMemories = memories.filter((m) => {
                      if (memoryFilter === 'photos') return Boolean(m.mediaUrl);
                      if (memoryFilter === 'favorites') return Boolean(m.isFavorite);
                      return true;
                    });
                    if (filteredMemories.length === 0) {
                      return (
                        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 text-center space-y-2">
                          <Camera className="w-6 h-6 text-[#f28da0] mx-auto" />
                          <p className="text-xs font-semibold text-[#f5f2eb]">
                            {memories.length === 0
                              ? 'Capture your first couple memory'
                              : 'No memories match this filter'}
                          </p>
                          <p className="text-[11px] text-[#9e9aa8]">
                            Add a favorite photo here and display it right on your 3D room wall.
                          </p>
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-2.5 max-h-[40vh] overflow-y-auto pr-1">
                        {filteredMemories.map((m) => {
                          const isInFrame = Boolean(m.mediaUrl && roomState?.featuredPhotoUrl === m.mediaUrl);
                          return (
                            <div
                              key={m.id}
                              className={`p-2.5 rounded-2xl border flex items-center gap-3 transition-colors ${
                                isInFrame
                                  ? 'bg-[#d95f76]/15 border-[#d95f76]/60'
                                  : 'bg-white/[0.03] border-white/10'
                              }`}
                            >
                              {m.mediaUrl ? (
                                <img
                                  src={m.mediaUrl}
                                  alt={m.title}
                                  referrerPolicy="no-referrer"
                                  className="w-14 h-14 rounded-xl object-cover shrink-0 bg-black/40"
                                />
                              ) : (
                                <div className="w-14 h-14 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                                  <Heart className="w-4 h-4 text-[#f28da0]" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-[#f5f2eb] truncate">{m.title}</p>
                                <p className="text-[10px] text-[#9e9aa8]">{m.memoryDate}</p>
                                {m.caption && (
                                  <p className="text-[11px] text-[#dcd6cb] truncate mt-0.5">{m.caption}</p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void toggleMemoryFavorite(couple.coupleId, m.id, !m.isFavorite)}
                                  className={`min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center transition-colors ${
                                    m.isFavorite
                                      ? 'bg-[#d95f76]/25 text-[#f28da0]'
                                      : 'bg-white/5 text-[#9e9aa8] hover:text-white'
                                  }`}
                                  title={m.isFavorite ? 'Remove favorite' : 'Favorite memory'}
                                >
                                  <Heart className={`w-3.5 h-3.5 ${m.isFavorite ? 'fill-current' : ''}`} />
                                </button>
                                {m.mediaUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void updateRoomState(couple.coupleId, {
                                        featuredPhotoUrl: m.mediaUrl,
                                        featuredPhotoTitle: m.title,
                                      });
                                      onToast('Shown on 3D Wall Frame 🖼️', m.title);
                                    }}
                                    className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 ${
                                      isInFrame
                                        ? 'bg-[#d95f76] text-white'
                                        : 'bg-white/10 hover:bg-white/20 text-[#f5f2eb]'
                                    }`}
                                  >
                                    {isInFrame ? <Check className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                                    <span>{isInFrame ? 'On Wall' : 'In Frame'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Live Actions Trigger + One-Hand Mobile-Friendly Actions Drawer (gracefully hides while a feature panel is open so it never overlaps inputs) */}
      <AnimatePresence>
        {activePanel === 'none' && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.94 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={`fixed sm:absolute right-3 sm:right-4 z-30 flex flex-col items-end gap-2 transition-all ${
              dockExpanded ? 'bottom-44 sm:bottom-44' : 'bottom-14 sm:bottom-16'
            }`}
          >
          <AnimatePresence>
            {actionsDrawerOpen && (
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.16 }}
                className="w-[min(340px,92vw)] rounded-3xl bg-[#111118]/95 border border-white/15 p-3.5 shadow-2xl space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#f5f2eb] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#f28da0]" />
                      Live Actions
                    </p>
                    <p className="text-[10px] text-[#9e9aa8]">
                      {showAllActions
                        ? 'All couple gestures'
                        : `${activeModeMeta.emoji} ${activeModeMeta.label} suggestions`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowAllActions((v) => !v)}
                      className="px-2.5 py-1 rounded-xl bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-[#dcd6cb]"
                    >
                      {showAllActions ? 'Mode Picks' : 'Show All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActionsDrawerOpen(false)}
                      className="px-2 py-1 rounded-xl bg-white/8 hover:bg-white/15 text-[10px] text-[#9e9aa8]"
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {(showAllActions
                    ? LIVE_ACTIONS
                    : LIVE_ACTIONS.filter((a) =>
                        (MODE_ACTION_IDS[currentMode] || MODE_ACTION_IDS.hangout).includes(a.id),
                      )
                  ).map((act) => {
                    const isDancingBtn = act.id === 'dance' && selfDancing;
                    const isPulsing = activeActionPulse === act.id;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => triggerAvatarAction(act.id)}
                        className={`relative min-h-[44px] px-2 py-1.5 rounded-2xl border text-[11px] font-medium flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
                          isDancingBtn || isPulsing
                            ? 'bg-[#d95f76]/30 border-[#d95f76] text-white ring-1 ring-[#d95f76]/50 scale-[1.03]'
                            : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/10 text-[#dcd6cb]'
                        }`}
                      >
                        <span className={`text-base leading-none transition-transform ${isPulsing ? 'scale-125' : ''}`}>
                          {isDancingBtn ? '⏹️' : act.emoji}
                        </span>
                        <span className="truncate w-full text-center">
                          {isDancingBtn ? 'Stop Dance' : act.label}
                        </span>
                        {isPulsing && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-2 right-1.5 text-xs animate-bounce"
                          >
                            {act.reactionEmoji || '✨'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => triggerAvatarAction(selfStanding ? 'sit' : 'stand')}
                    className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#9d84d4]/25 hover:bg-[#9d84d4]/40 text-xs font-semibold text-[#e8e1fb]"
                  >
                    {selfStanding ? '🪑 Sit Down' : '🧍 Stand Up'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarModalOpen(true)}
                    className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-medium text-[#dcd6cb]"
                  >
                    Edit Avatar
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={toggleActionsDrawer}
            className={`min-h-[42px] px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 shadow-xl transition-all active:scale-95 ${
              actionsDrawerOpen || selfDancing
                ? 'bg-[#d95f76] border-[#f28da0] text-white'
                : 'bg-[#141320]/95 hover:bg-[#1d1b2c] border-white/15 text-[#f5f2eb]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{selfDancing ? 'Dancing 💃' : '✨ Actions'}</span>
          </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible Unified Bottom Control Dock (gracefully animates away when a menu/panel opens) */}
      <AnimatePresence>
        {activePanel === 'none' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(940px,95vw)] flex flex-col items-center"
          >
            <button
              type="button"
              onClick={toggleDock}
              className="mb-1.5 px-4 py-1.5 rounded-full bg-[#111118]/92 border border-white/15 text-[11px] font-medium text-[#dcd6cb] inline-flex items-center gap-1.5 hover:text-white shadow-lg transition-colors"
            >
              {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              {dockExpanded
                ? 'Hide Room Controls'
                : `Show Room Controls · ${activeModeMeta.emoji} ${activeModeMeta.label}`}
            </button>

            <AnimatePresence>
              {dockExpanded && (
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.985 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="w-full rounded-3xl bg-[#111118]/94 border border-white/12 p-2.5 sm:p-3 shadow-2xl space-y-2.5"
                >
                  {/* Live Reaction Bar + Room Modes */}
                  <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
                    <div className="flex items-center gap-1 shrink-0">
                      {ROOM_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleActivateRoomMode(m.id)}
                          className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors ${
                            currentMode === m.id
                              ? 'bg-[#d95f76] text-white'
                              : 'bg-white/5 text-[#9e9aa8] hover:text-white'
                          }`}
                        >
                          {m.emoji} {m.label}
                        </button>
                      ))}
                </div>

                <div className="flex items-center gap-1 shrink-0 pl-2 border-l border-white/10">
                  {REACTION_EMOJIS.slice(0, 6).map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => triggerReaction(em, profile.displayName, true)}
                      className="w-8 h-8 rounded-lg hover:bg-white/10 text-base flex items-center justify-center active:scale-125 transition-transform"
                      title={`Send ${em}`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              {/* Couple Avatar Interactions Quick Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="text-[10px] uppercase tracking-wider text-[#9e9aa8] px-1 shrink-0">
                  Quick
                </span>
                {([
                  ['wave', '👋 Wave', '✨'],
                  ['heart', '❤️ Heart', '❤️'],
                  ['kiss', '💋 Kiss', '💋'],
                  ['love', '🫶 Love', '💗'],
                  ['hug', '🫂 Hug', '🤗'],
                  ['high_five', '🖐️ High Five', '✨'],
                  ['dance', selfDancing ? '⏹️ Stop Dance' : '💃 Dance', '🎵'],
                ] as [AvatarActionType, string, string][]).map(([act, label, burstIcon]) => {
                  const isActive = (act === 'dance' && selfDancing) || activeActionPulse === act;
                  return (
                    <button
                      key={act}
                      type="button"
                      onClick={() => triggerAvatarAction(act)}
                      className={`relative min-h-[30px] px-2.5 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                        isActive
                          ? 'bg-[#d95f76]/35 text-white ring-1 ring-[#f28da0]/60 scale-[1.03]'
                          : 'bg-white/5 hover:bg-white/12 text-[#dcd6cb]'
                      }`}
                    >
                      {label}
                      {activeActionPulse === act && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none ml-1 inline-block animate-bounce text-[10px]"
                        >
                          {burstIcon}
                        </span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => triggerAvatarAction(selfStanding ? 'sit' : 'stand')}
                  className="min-h-[30px] px-2.5 rounded-lg bg-[#9d84d4]/20 hover:bg-[#9d84d4]/35 text-[11px] text-[#e5dcf8] whitespace-nowrap shrink-0 transition-colors"
                >
                  {selfStanding ? '🪑 Sit' : '🧍 Stand'}
                </button>
              </div>

              {/* Primary Dock Actions */}
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                {[
                  { id: 'chat' as const, label: 'Chat', icon: MessageCircle, badge: 0 },
                  { id: 'watch' as const, label: 'Watch', icon: Film, badge: 0 },
                  { id: 'music' as const, label: 'Music', icon: Music, badge: 0 },
                  { id: 'games' as const, label: 'Games', icon: Gamepad2, badge: 0 },
                  { id: 'wishlist' as const, label: 'Wishlist', icon: Heart, badge: wishlistItems.length },
                  { id: 'gifts' as const, label: 'Gifts', icon: Gift, badge: 0 },
                  { id: 'date' as const, label: 'Date Night', icon: Sparkles, badge: 0 },
                  { id: 'customize' as const, label: 'Room', icon: Palette, badge: 0 },
                ].map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => openPanel(btn.id)}
                      className="relative min-h-[44px] px-2 rounded-2xl text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 transition-colors bg-white/5 hover:bg-white/10 text-[#dcd6cb]"
                    >
                      <Icon
                        className={`w-4 h-4 ${
                          btn.id === 'wishlist' ? 'text-[#f28da0]' : ''
                        }`}
                      />
                      <span className="truncate">{btn.label}</span>
                      {btn.badge > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-[#d95f76]/30 text-[9px] font-mono-tabular text-[#f5f2eb]">
                          {btn.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Personal Avatar Editor Modal */}
      {avatarModalOpen && (
        <AvatarEditor
          profile={profile}
          couple={couple}
          mode="modal"
          title="Customize My Avatar"
          onClose={() => setAvatarModalOpen(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
