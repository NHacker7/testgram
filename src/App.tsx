/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  Camera,
  Gamepad2,
  Heart,
  Home,
  Phone,
  PhoneOff,
  Sparkles,
  User as UserIcon,
  WifiOff,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthOnboarding } from './components/AuthOnboarding';
import { HomeSpace } from './components/HomeSpace';
import { CoupleRoom } from './components/CoupleRoom';
import { GamesHub } from './components/GamesHub';
import { MemoriesGallery } from './components/MemoriesGallery';
import { ProfileSettings } from './components/ProfileSettings';
import { ConnectionDebugModal } from './components/ConnectionDebugModal';
import { auth } from './services/firebase';
import {
  clearDanglingCoupleId,
  ensureStarterContent,
  ensureUserProfile,
  setCoupleConnectionPaused,
  subscribeActiveGames,
  subscribeCalls,
  subscribeCouple,
  subscribeDailyQuestion,
  subscribeLoveNotes,
  subscribeMemories,
  subscribeMessages,
  subscribePlaylist,
  subscribePresence,
  subscribePrivateGiftPlans,
  subscribeRoomState,
  subscribeUserProfile,
  subscribeWishlist,
  syncOwnAvatarToCouple,
  syncSubcollectionMembers,
  todayDateKey,
  unpairCouple,
  updateCallSession,
  updateCoupleSettings,
  updateRoomState,
  upsertPresence,
} from './services/coupleService';
import { realtimeClient } from './services/webrtcService';
import {
  getNextBirthdayCountdown,
  getPartnerBirthdayDisplayName,
} from './utils/birthdayUtils';
import type {
  AppToast,
  CallSessionDoc,
  CallStatus,
  ChatMessage,
  CoupleData,
  DailyQuestionDoc,
  GameSession,
  LoveNoteItem,
  MainTab,
  MemoryItem,
  PlaylistTrack,
  PresenceDoc,
  PrivateGiftPlan,
  RoomMode,
  RoomState,
  UserProfile,
  WishlistItem,
} from './types/couplegram';

const NAV_ITEMS: { id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'room', label: 'Our Room', icon: Heart },
  { id: 'play', label: 'Play', icon: Gamepad2 },
  { id: 'memories', label: 'Memories', icon: Camera },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

interface WsParticipant {
  uid: string;
  displayName: string;
  inRoom: boolean;
  currentMode: string;
}

function CouplegramApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [couple, setCouple] = useState<CoupleData | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [dailyQuestion, setDailyQuestion] = useState<DailyQuestionDoc | null>(null);
  const [loveNotes, setLoveNotes] = useState<LoveNoteItem[]>([]);
  const [playlist, setPlaylist] = useState<PlaylistTrack[]>([]);
  const [activeGames, setActiveGames] = useState<GameSession[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [privateGiftPlans, setPrivateGiftPlans] = useState<Record<string, PrivateGiftPlan>>({});
  const [presenceDocs, setPresenceDocs] = useState<PresenceDoc[]>([]);
  const [callSessions, setCallSessions] = useState<CallSessionDoc[]>([]);

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [roomStartDate, setRoomStartDate] = useState(false);
  const [roomInitialPanel, setRoomInitialPanel] = useState<'none' | 'wishlist' | 'date'>('none');
  const [roomWishlistTab, setRoomWishlistTab] = useState<'mine' | 'partner'>('mine');
  const [wsParticipants, setWsParticipants] = useState<WsParticipant[]>([]);
  const [wsConnected, setWsConnected] = useState(true);
  const [firestoreListening, setFirestoreListening] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [toasts, setToasts] = useState<AppToast[]>([]);
  const [nowTick, setNowTick] = useState(Date.now());

  // Pairing & Room Auto-Entry States
  const [holdOnboardingCode, setHoldOnboardingCode] = useState('');
  const [connectedScreen, setConnectedScreen] = useState<{
    partnerName: string;
    coupleId: string;
  } | null>(null);

  // App-wide Call & Diagnostics States
  const [pendingAcceptCallId, setPendingAcceptCallId] = useState<string | null>(null);
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [debugOpen, setDebugOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('debug') === '1';
  });

  const syncedKeyRef = useRef('');
  const partnerNotifyRef = useRef<boolean | undefined>(true);
  const consumedInitialRouteRef = useRef(false);
  const wasPairedRef = useRef<boolean | null>(null);
  const justJoinedByCodeRef = useRef(false);
  const prevPartnerInRoomRef = useRef<boolean | null>(null);
  const prevPartnerOnlineRef = useRef<boolean | null>(null);
  const markedRingingCallIdsRef = useRef(new Set<string>());
  const lastCoupleRef = useRef<CoupleData | null>(null);
  const clearedDanglingRef = useRef(false);
  const seenPartnerWishIdsRef = useRef<Set<string> | null>(null);
  const wishlistAlertRef = useRef<boolean>(true);

  const initialInviteCode = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('invite') || '';
    return raw.replace(/\D/g, '').slice(0, 6);
  }, []);

  const initialRoomIdFromPath = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const m = window.location.pathname.match(/^\/couple-room\/([a-zA-Z0-9_-]+)/);
    return m?.[1] || '';
  }, []);

  const pushToast = useCallback(
    (title: string, subtitle?: string, tone: AppToast['tone'] = 'rose') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, subtitle, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  // Refresh freshness clock every 15s for Firestore presence TTL checks
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  // Track browser online/offline state
  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auth listener
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (!user) {
        setProfile(null);
        setCouple(null);
        setHoldOnboardingCode('');
        setConnectedScreen(null);
        wasPairedRef.current = null;
        consumedInitialRouteRef.current = false;
        setAuthReady(true);
        realtimeClient.disconnect();
        return;
      }

      try {
        await ensureUserProfile(user);
      } catch {
        // Subscription below handles live state
      }

      unsubProfile = subscribeUserProfile(user.uid, (nextProfile) => {
        setProfile(nextProfile);
        setAuthReady(true);
      });
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  useEffect(() => {
    partnerNotifyRef.current = profile?.notificationPrefs?.partnerOnline ?? true;
    wishlistAlertRef.current = profile?.notificationPrefs?.wishlistAlert ?? true;
  }, [profile?.notificationPrefs?.partnerOnline, profile?.notificationPrefs?.wishlistAlert]);

  // Keep user's own avatarConfig snapshot aligned on the couple doc so partner always renders real avatar
  useEffect(() => {
    if (!couple || !profile) return;
    void syncOwnAvatarToCouple(couple, profile);
  }, [
    couple?.coupleId,
    profile?.uid,
    profile?.displayName,
    profile?.avatarConfig,
    profile?.birthdayMonth,
    profile?.birthdayDay,
    profile?.birthdayLabel,
  ]);

  // Couple document subscription
  useEffect(() => {
    if (!profile?.coupleId) {
      setCouple(null);
      setRoomState(null);
      setMessages([]);
      setMemories([]);
      setDailyQuestion(null);
      setLoveNotes([]);
      setPlaylist([]);
      setActiveGames([]);
      setWishlistItems([]);
      setPrivateGiftPlans({});
      setPresenceDocs([]);
      setCallSessions([]);
      setWsParticipants([]);
      setFirestoreListening(false);
      wasPairedRef.current = null;
      prevPartnerInRoomRef.current = null;
      prevPartnerOnlineRef.current = null;
      lastCoupleRef.current = null;
      clearedDanglingRef.current = false;
      seenPartnerWishIdsRef.current = null;
      realtimeClient.disconnect();
      return;
    }

    const unsub = subscribeCouple(profile.coupleId, (nextCouple) => {
      setCouple(nextCouple);
      if (nextCouple) {
        lastCoupleRef.current = nextCouple;
        clearedDanglingRef.current = false;
      } else {
        setFirestoreListening(false);
        realtimeClient.disconnect();
        if (profile && !clearedDanglingRef.current) {
          clearedDanglingRef.current = true;
          void clearDanglingCoupleId(profile, lastCoupleRef.current).then(() => {
            if (window.location.pathname.startsWith('/couple-room/')) {
              window.history.pushState({ tab: 'home' }, '', '/');
            }
            setActiveTab('home');
            pushToast(
              'Shared space ended',
              lastCoupleRef.current?.streakCount
                ? `Your 🔥 ${lastCoupleRef.current.streakCount} day streak was saved`
                : 'You can pair again anytime',
              'neutral',
            );
          });
        }
      }
    });
    return unsub;
  }, [profile?.coupleId, profile?.uid, pushToast]);

  const navigateTab = useCallback(
    (tab: MainTab, startDateNight = false, initialRoomPanel?: 'none' | 'wishlist' | 'date') => {
      if (tab === 'room' && couple) {
        setRoomStartDate(startDateNight);
        setRoomInitialPanel(initialRoomPanel ?? (startDateNight ? 'date' : 'none'));
        setActiveTab('room');
        const targetPath = `/couple-room/${couple.coupleId}`;
        if (window.location.pathname !== targetPath) {
          window.history.pushState({ tab: 'room', coupleId: couple.coupleId }, '', targetPath);
        }
      } else {
        setRoomStartDate(false);
        setRoomInitialPanel('none');
        setActiveTab(tab);
        if (window.location.pathname.startsWith('/couple-room/')) {
          window.history.pushState({ tab }, '', '/');
        }
      }
    },
    [couple],
  );

  // Sync browser Back/Forward buttons with /couple-room/{coupleId}
  useEffect(() => {
    const onPopState = () => {
      if (!couple) return;
      const roomPath = `/couple-room/${couple.coupleId}`;
      if (window.location.pathname === roomPath) {
        setActiveTab('room');
      } else if (activeTab === 'room') {
        setRoomStartDate(false);
        setActiveTab('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [couple, activeTab]);

  // Restore /couple-room/{coupleId} route on refresh
  useEffect(() => {
    if (!couple || consumedInitialRouteRef.current) return;
    consumedInitialRouteRef.current = true;
    if (initialRoomIdFromPath && initialRoomIdFromPath === couple.coupleId) {
      setActiveTab('room');
    }
  }, [couple, initialRoomIdFromPath]);

  // Detect live pairing completion -> show "You're connected ❤️" -> auto-enter /couple-room/{coupleId}
  useEffect(() => {
    if (!couple || !profile) return;
    const isNowPaired = Boolean(couple.userB && couple.members.length >= 2);
    const partnerSnap = couple.userA === profile.uid ? couple.partnerB : couple.partnerA;
    const partnerName = partnerSnap?.displayName || 'your partner';

    const transitionedToPaired = wasPairedRef.current === false && isNowPaired;
    const joinedJustNow = isNowPaired && justJoinedByCodeRef.current;

    if (transitionedToPaired || joinedJustNow) {
      justJoinedByCodeRef.current = false;
      setHoldOnboardingCode('');
      setConnectedScreen({ partnerName, coupleId: couple.coupleId });
      pushToast(`You're connected with ${partnerName} ❤️`, 'Entering your private room…', 'success');

      // Restore highest saved streak if re-pairing with the same partner
      const partnerUid = couple.userA === profile.uid ? couple.userB : couple.userA;
      const saved = partnerUid ? profile.savedStreaks?.[partnerUid] : undefined;
      if (saved && saved.streakCount > (couple.streakCount || 1)) {
        void updateCoupleSettings(couple.coupleId, {
          streakCount: saved.streakCount,
          lastActivityDate: saved.lastActivityDate,
        });
      }
    }

    wasPairedRef.current = isNowPaired;
  }, [couple, profile, pushToast]);

  // Auto-enter Couple Room after brief connected screen
  useEffect(() => {
    if (!connectedScreen || !couple) return;
    const timer = window.setTimeout(() => {
      setConnectedScreen(null);
      navigateTab('room', false);
    }, 1450);
    return () => clearTimeout(timer);
  }, [connectedScreen, couple, navigateTab]);

  const isSelfDisconnected = Boolean(
    couple && profile && Array.isArray(couple.pausedUids) && couple.pausedUids.includes(profile.uid),
  );

  // Subcollections + Realtime WebSocket sync once couple is loaded
  useEffect(() => {
    if (!couple || !profile) return;

    const coupleId = couple.coupleId;
    const uid = profile.uid;
    const dateKey = todayDateKey();

    const syncKey = `${coupleId}_${couple.members.length}`;
    if (syncedKeyRef.current !== syncKey) {
      syncedKeyRef.current = syncKey;
      void ensureStarterContent(couple, uid);
      void syncSubcollectionMembers(couple, uid);
    }

    if (isSelfDisconnected) {
      realtimeClient.disconnect();
    } else {
      realtimeClient.connect(
        coupleId,
        uid,
        profile.displayName || 'Partner',
        activeTab === 'room',
        activeTab === 'room' ? roomState?.mode || 'hangout' : 'idle',
      );
    }
    setFirestoreListening(true);

    const unsubRoom = subscribeRoomState(coupleId, setRoomState);
    const unsubMessages = subscribeMessages(coupleId, uid, setMessages);
    const unsubMemories = subscribeMemories(coupleId, uid, setMemories);
    const unsubDq = subscribeDailyQuestion(coupleId, dateKey, setDailyQuestion);
    const unsubNotes = subscribeLoveNotes(coupleId, uid, setLoveNotes);
    const unsubPlaylist = subscribePlaylist(coupleId, uid, setPlaylist);
    const unsubGames = subscribeActiveGames(coupleId, uid, setActiveGames);
    const unsubPresence = subscribePresence(coupleId, uid, setPresenceDocs);
    const unsubCalls = subscribeCalls(coupleId, uid, setCallSessions);
    const unsubWishlist = subscribeWishlist(coupleId, uid, (items) => {
      setWishlistItems(items);
      const partnerItems = items.filter((w) => w.ownerId !== uid);
      if (seenPartnerWishIdsRef.current === null) {
        seenPartnerWishIdsRef.current = new Set(partnerItems.map((w) => w.id));
      } else {
        const newlyAdded = partnerItems.filter(
          (w) => !seenPartnerWishIdsRef.current?.has(w.id),
        );
        partnerItems.forEach((w) => seenPartnerWishIdsRef.current?.add(w.id));
        if (newlyAdded.length > 0 && wishlistAlertRef.current) {
          const latest = newlyAdded[0];
          pushToast(
            `❤️ ${latest.ownerName || 'Your partner'} added a wish`,
            latest.title,
            'rose',
          );
        }
      }
    });
    const unsubGiftPlans = subscribePrivateGiftPlans(uid, coupleId, setPrivateGiftPlans);

    const unsubStatus = realtimeClient.onStatus((connected) => {
      setWsConnected(connected);
    });

    const unsubRealtime = realtimeClient.subscribe((evt) => {
      const type = String(evt.type || '');
      if (type === 'room:participants' && Array.isArray(evt.participants)) {
        const list = (evt.participants as WsParticipant[]).filter((p) => p && p.uid);
        setWsParticipants(list);
      } else if (type === 'presence' && evt.uid && evt.uid !== uid) {
        const otherUid = String(evt.uid);
        const online = evt.status === 'online';
        setWsParticipants((prev) => {
          const rest = prev.filter((p) => p.uid !== otherUid);
          if (!online) return rest;
          return [
            ...rest,
            {
              uid: otherUid,
              displayName: String(evt.displayName || 'Partner'),
              inRoom: Boolean(evt.inRoom),
              currentMode: String(evt.currentMode || 'idle'),
            },
          ];
        });
      } else if (type === 'nudge' && evt.senderUid !== uid) {
        if (profile.notificationPrefs?.missYouNudge ?? true) {
          pushToast(
            `${String(evt.senderName || 'Someone')} misses you ❤️`,
            'Tap Our Room to say hi',
            'rose',
          );
        }
      }
    });

    return () => {
      unsubRoom();
      unsubMessages();
      unsubMemories();
      unsubDq();
      unsubNotes();
      unsubPlaylist();
      unsubGames();
      unsubPresence();
      unsubCalls();
      unsubWishlist();
      unsubGiftPlans();
      unsubStatus();
      unsubRealtime();
    };
  }, [couple?.coupleId, couple?.members.length, profile?.uid, profile?.displayName, isSelfDisconnected, pushToast]);

  // Publish live presence (online, activeRoom, currentMode) across Firestore + WebSocket
  useEffect(() => {
    if (!couple || !profile) return;

    if (isSelfDisconnected) {
      realtimeClient.disconnect();
      if (activeTab === 'room') {
        navigateTab('home');
      }
      void upsertPresence(couple, profile, {
        online: false,
        inRoom: false,
        currentMode: 'idle',
      });
      return;
    }

    const inRoom = activeTab === 'room' && !connectedScreen && !holdOnboardingCode;
    const currentMode = inRoom ? roomState?.mode || 'hangout' : 'idle';

    realtimeClient.setRoomStatus(inRoom, currentMode);
    void upsertPresence(couple, profile, {
      online: true,
      inRoom,
      currentMode,
    });

    const heartbeatId = window.setInterval(() => {
      void upsertPresence(couple, profile, {
        online: true,
        inRoom,
        currentMode,
      });
    }, 25000);

    const markOffline = () => {
      void upsertPresence(couple, profile, {
        online: false,
        inRoom: false,
        currentMode: 'idle',
      });
    };
    window.addEventListener('beforeunload', markOffline);
    window.addEventListener('pagehide', markOffline);

    return () => {
      clearInterval(heartbeatId);
      window.removeEventListener('beforeunload', markOffline);
      window.removeEventListener('pagehide', markOffline);
    };
  }, [
    couple,
    profile,
    activeTab,
    roomState?.mode,
    connectedScreen,
    holdOnboardingCode,
    isSelfDisconnected,
    navigateTab,
  ]);

  // Derived real-time presence states (never faked!)
  const partnerId = couple
    ? couple.userA === profile?.uid
      ? couple.userB
      : couple.userA
    : '';
  const partnerSnap = couple
    ? couple.userA === profile?.uid
      ? couple.partnerB
      : couple.partnerA
    : undefined;
  const partnerName = partnerSnap?.displayName || 'Your partner';
  const partnerPaired = Boolean(couple && couple.userB && couple.members.length >= 2);
  const isPartnerDisconnected = Boolean(
    partnerId && Array.isArray(couple?.pausedUids) && couple?.pausedUids.includes(partnerId),
  );

  const partnerPresence = useMemo(
    () =>
      presenceDocs.find((p) => p.uid !== profile?.uid) || null,
    [presenceDocs, profile?.uid],
  );

  const wsPartner = useMemo(
    () => wsParticipants.find((p) => p.uid !== profile?.uid) || null,
    [wsParticipants, profile?.uid],
  );

  const fsPartnerFresh = Boolean(
    partnerPresence?.online && nowTick - (partnerPresence.lastSeen || 0) < 90000,
  );

  const partnerOnline =
    partnerPaired &&
    !isSelfDisconnected &&
    !isPartnerDisconnected &&
    (Boolean(wsPartner) || fsPartnerFresh);
  const partnerInRoom =
    partnerOnline &&
    (Boolean(wsPartner?.inRoom) ||
      Boolean(partnerPresence?.inRoom && partnerPresence.activeRoom === couple?.coupleId));
  const partnerMode =
    wsPartner?.currentMode || partnerPresence?.currentMode || 'idle';

  // Real-time room join / leave notifications
  useEffect(() => {
    if (!partnerPaired || isSelfDisconnected) {
      prevPartnerInRoomRef.current = null;
      prevPartnerOnlineRef.current = null;
      return;
    }

    if (prevPartnerInRoomRef.current === false && partnerInRoom) {
      pushToast(
        `${partnerName} joined your room ❤️`,
        'Both of you are in the Couple Room now',
        'success',
      );
    } else if (prevPartnerInRoomRef.current === true && !partnerInRoom) {
      pushToast(
        `${partnerName} left the room`,
        partnerOnline ? 'Still online in Our Space' : 'Partner went offline',
        'neutral',
      );
    } else if (
      prevPartnerOnlineRef.current === false &&
      partnerOnline &&
      !partnerInRoom &&
      partnerNotifyRef.current
    ) {
      pushToast(
        `${partnerName} is online ❤️`,
        'Open Our Room to spend time together',
        'success',
      );
    }

    prevPartnerInRoomRef.current = partnerInRoom;
    prevPartnerOnlineRef.current = partnerOnline;
  }, [partnerPaired, partnerInRoom, partnerOnline, partnerName, pushToast]);

  // Subtle daily-deduped partner birthday milestone reminder (30d, 7d, 1d, today)
  useEffect(() => {
    if (
      !couple ||
      !profile ||
      !partnerPaired ||
      isSelfDisconnected ||
      !(profile.notificationPrefs?.birthdayReminder ?? true)
    ) {
      return;
    }
    const m = partnerSnap?.birthdayMonth;
    const d = partnerSnap?.birthdayDay;
    if (!m || !d) return;

    const cd = getNextBirthdayCountdown(m, d);
    const milestoneDays = new Set([30, 7, 1, 0]);
    if (!cd.isToday && !milestoneDays.has(cd.totalDaysUntil)) return;

    const dedupeKey = `cg_bday_${couple.coupleId}_${todayDateKey()}_${cd.isToday ? 'today' : cd.totalDaysUntil}`;
    try {
      if (window.localStorage.getItem(dedupeKey)) return;
      window.localStorage.setItem(dedupeKey, '1');
    } catch {
      // Ignore storage failures
    }

    const label = getPartnerBirthdayDisplayName(partnerSnap, partnerName);
    if (cd.isToday) {
      pushToast(`🎂 Happy Birthday to ${label}! ❤️`, 'Celebrate together in Our Room', 'rose');
    } else if (cd.totalDaysUntil === 1) {
      pushToast(`🎂 ${label}'s birthday is tomorrow!`, 'Check their wishlist for gift ideas', 'rose');
    } else {
      pushToast(
        `🎂 ${label}'s birthday is in ${cd.totalDaysUntil} days`,
        'Check saved gift ideas in Couple Wishlist',
        'rose',
      );
    }
  }, [
    couple,
    profile,
    partnerPaired,
    isSelfDisconnected,
    partnerSnap,
    partnerName,
    pushToast,
  ]);

  // Incoming video call detection across ANY tab (suppressed while disconnected)
  const incomingCall = useMemo(() => {
    if (!profile || !couple || isSelfDisconnected) return null;
    return (
      callSessions.find(
        (c) =>
          c.callerId !== profile.uid &&
          (c.status === 'calling' || c.status === 'ringing') &&
          c.callId !== pendingAcceptCallId,
      ) || null
    );
  }, [callSessions, profile, couple, pendingAcceptCallId, isSelfDisconnected]);

  useEffect(() => {
    if (!couple || !profile || !incomingCall) return;
    if (
      incomingCall.status === 'calling' &&
      !markedRingingCallIdsRef.current.has(incomingCall.callId)
    ) {
      markedRingingCallIdsRef.current.add(incomingCall.callId);
      void updateCallSession(couple.coupleId, incomingCall.callId, {
        status: 'ringing',
        receiverId: profile.uid,
      });
    }
  }, [couple, profile, incomingCall]);

  const handleDisconnectPartner = useCallback(async () => {
    if (!couple || !profile) return;
    try {
      await setCoupleConnectionPaused(couple, profile, true);
      realtimeClient.disconnect();
      navigateTab('home');
      pushToast(
        `Disconnected from ${partnerName}`,
        `Your 🔥 ${couple.streakCount || 1} day streak is saved. Reconnect anytime!`,
        'neutral',
      );
    } catch {
      pushToast('Could not disconnect right now');
    }
  }, [couple, profile, partnerName, navigateTab, pushToast]);

  const handleReconnectPartner = useCallback(
    async (enterRoomAfter = false) => {
      if (!couple || !profile) return;
      try {
        await setCoupleConnectionPaused(couple, profile, false);
        pushToast(
          `Connected with ${partnerName} ❤️`,
          `Your 🔥 ${couple.streakCount || 1} day streak continues`,
          'success',
        );
        if (enterRoomAfter) {
          navigateTab('room', false);
        }
      } catch {
        pushToast('Could not reconnect right now');
      }
    },
    [couple, profile, partnerName, navigateTab, pushToast],
  );

  const handleUnpairNow = useCallback(async () => {
    if (!couple || !profile) return;
    try {
      const savedDays = couple.streakCount || 1;
      await unpairCouple(profile.uid, couple.coupleId, couple, profile.savedStreaks);
      realtimeClient.disconnect();
      navigateTab('home');
      pushToast(
        `Unpaired from ${partnerName}`,
        `Your 🔥 ${savedDays} day streak is saved if you pair again later`,
        'neutral',
      );
    } catch {
      pushToast('Could not unpair right now');
    }
  }, [couple, profile, partnerName, navigateTab, pushToast]);

  const handleEnterRoom = useCallback(
    async (mode?: RoomMode, startDateNight = false) => {
      if (!couple) return;
      if (isSelfDisconnected) {
        await handleReconnectPartner(true);
        return;
      }
      navigateTab('room', startDateNight);
      if (mode && roomState?.mode !== mode) {
        try {
          await updateRoomState(couple.coupleId, {
            mode,
            hostUserId: profile?.uid || couple.userA,
          });
        } catch {
          // Non-fatal
        }
      }
    },
    [couple, isSelfDisconnected, handleReconnectPartner, roomState?.mode, profile?.uid, navigateTab],
  );

  const handleOpenRoomWishlist = useCallback(
    (subTab: 'mine' | 'partner' = 'mine') => {
      if (!couple) return;
      setRoomWishlistTab(subTab);
      if (isSelfDisconnected) {
        void handleReconnectPartner(true).then(() => {
          navigateTab('room', false, 'wishlist');
        });
        return;
      }
      navigateTab('room', false, 'wishlist');
    },
    [couple, isSelfDisconnected, handleReconnectPartner, navigateTab],
  );

  const handleAcceptIncomingCall = async () => {
    if (!couple || !profile || !incomingCall) return;
    setPendingAcceptCallId(incomingCall.callId);
    await updateCallSession(couple.coupleId, incomingCall.callId, {
      status: 'accepted',
      receiverId: profile.uid,
    });
    navigateTab('room', false);
  };

  const handleDeclineIncomingCall = async () => {
    if (!couple || !incomingCall) return;
    await updateCallSession(couple.coupleId, incomingCall.callId, {
      status: 'declined',
    });
    pushToast('Call declined');
  };

  const handleSendNudge = useCallback(() => {
    if (isSelfDisconnected) {
      pushToast('Reconnect first', 'Tap Connect to resume live interaction ❤️');
      return;
    }
    realtimeClient.send({ type: 'nudge' });
    pushToast('Miss you nudge sent ❤️', 'Your partner will see it right away');
  }, [isSelfDisconnected, pushToast]);

  const showOfflineBanner = !isSelfDisconnected && (!browserOnline || (Boolean(couple) && !wsConnected));

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#07070b] text-[#f5f2eb] flex items-center justify-center px-6">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#d95f76]/20 border border-[#d95f76]/35 flex items-center justify-center mx-auto">
            <Heart className="w-6 h-6 text-[#f28da0]" />
          </div>
          <p className="text-sm text-[#9e9aa8] tracking-wide">Opening your private space...</p>
        </div>
      </div>
    );
  }

  // Show Onboarding if unsigned, unpaired, OR User A is holding on invite code screen before partner joins
  if (
    !firebaseUser ||
    !profile ||
    !profile.coupleId ||
    !couple ||
    (holdOnboardingCode && !partnerPaired)
  ) {
    return (
      <>
        <AuthOnboarding
          firebaseUser={firebaseUser}
          profile={profile}
          initialInviteCode={initialInviteCode}
          initialGeneratedCode={holdOnboardingCode}
          onInviteCreated={(code) => setHoldOnboardingCode(code)}
          onEnterSpaceWaiting={() => {
            setHoldOnboardingCode('');
            navigateTab('home');
          }}
          onPairedSuccess={(msg) => {
            justJoinedByCodeRef.current = true;
            pushToast(msg, 'Entering your private room…', 'success');
          }}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  // Connected Celebration Interstitial right after pairing completes -> enters /couple-room/{coupleId}
  if (connectedScreen) {
    return (
      <div className="min-h-screen bg-[#07070b] text-[#f5f2eb] flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass-surface rounded-3xl p-8 sm:p-10 max-w-md w-full text-center space-y-5 border border-[#d95f76]/30"
        >
          <div className="w-16 h-16 rounded-full bg-[#d95f76]/20 text-[#f28da0] flex items-center justify-center mx-auto">
            <Heart className="w-8 h-8 fill-current" />
          </div>
          <h2 className="text-2xl font-semibold">
            You&apos;re connected with {connectedScreen.partnerName} ❤️
          </h2>
          <p className="text-sm text-[#9e9aa8]">
            Entering your private virtual room <span className="font-mono-tabular text-[#dcd6cb]">/couple-room/{connectedScreen.coupleId}</span>…
          </p>
          <button
            type="button"
            onClick={() => {
              setConnectedScreen(null);
              navigateTab('room', false);
            }}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white font-semibold text-sm transition-colors"
          >
            Enter Our Room Now ❤️
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07070b] text-[#f5f2eb] flex flex-col">
      {/* Desktop Top Navigation Bar */}
      <header className="hidden md:block sticky top-0 z-30 bg-[#07070b]/85 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTab('home')}
            className="text-lg font-bold tracking-tight text-[#f5f2eb] whitespace-nowrap shrink-0 hover:text-[#f28da0] transition-colors"
          >
            Couplegram
          </button>

          {/* Zone 2: Primary Navigation (5 items) */}
          <nav className="flex items-center gap-1" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#181822] text-[#f5f2eb] border border-white/10'
                      : 'text-[#9e9aa8] hover:text-[#f5f2eb] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-[#f28da0]' : ''}`} />
                  {item.label}
                  {item.id === 'room' && partnerInRoom && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400" title="Partner is in room" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action + Dev Diagnostic Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            {import.meta.env.DEV && (
              <button
                type="button"
                onClick={() => setDebugOpen(true)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#9e9aa8] hover:text-[#f5f2eb] transition-colors min-h-[38px]"
                title="Connection & Sync Diagnostics"
                aria-label="Open connection diagnostics"
              >
                <Activity className="w-4 h-4" />
              </button>
            )}
            {activeTab === 'room' ? (
              <button
                type="button"
                onClick={() => navigateTab('home')}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#f5f2eb] transition-colors min-h-[40px] whitespace-nowrap shrink-0"
              >
                Leave Room
              </button>
            ) : isSelfDisconnected ? (
              <button
                type="button"
                onClick={() => void handleReconnectPartner(false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-[#07070b] transition-colors min-h-[40px] whitespace-nowrap shrink-0"
              >
                <Heart className="w-3.5 h-3.5 fill-current" />
                Connect with {partnerName}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleEnterRoom('hangout', false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#d95f76] hover:bg-[#e16d83] text-xs font-semibold text-white transition-colors min-h-[40px] whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {partnerInRoom ? 'Join Partner in Room ❤️' : 'Spend Time Together ❤️'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Network instability / offline indicator */}
      <AnimatePresence>
        {showOfflineBanner && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="bg-[#181822] border-b border-[#f28da0]/25 px-4 py-2 text-center text-xs text-[#f5f2eb] flex items-center justify-center gap-2 z-30"
          >
            <WifiOff className="w-3.5 h-3.5 text-[#f28da0]" />
            <span>Connection is unstable. Trying to reconnect…</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* App-Wide Incoming Video Call Banner */}
      <AnimatePresence>
        {incomingCall && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[min(420px,92vw)] glass-panel-solid rounded-3xl p-4 border border-[#d95f76]/45 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#d95f76]/25 text-[#f28da0] flex items-center justify-center shrink-0 animate-pulse">
                <Phone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#f5f2eb] truncate">
                  📹 {incomingCall.callerName} is calling you
                </p>
                <p className="text-xs text-[#9e9aa8] truncate">
                  Couple Room video call
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleDeclineIncomingCall()}
                className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-red-500/25 text-xs font-semibold text-[#dcd6cb] inline-flex items-center gap-1"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                Decline
              </button>
              <button
                type="button"
                onClick={() => void handleAcceptIncomingCall()}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#07070b] text-xs font-bold inline-flex items-center gap-1"
              >
                <Phone className="w-3.5 h-3.5" />
                Accept
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area with smooth transitions */}
      <main className={`flex-1 ${activeTab === 'room' ? '' : 'pb-24 md:pb-10'}`}>
        <AnimatePresence mode="wait">
          {activeTab === 'home' && (
            <motion.div
              key="tab-home"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <HomeSpace
                profile={profile}
                couple={couple}
                roomState={roomState}
                dailyQuestion={dailyQuestion}
                loveNotes={loveNotes}
                wishlistItems={wishlistItems}
                privateGiftPlans={privateGiftPlans}
                partnerPaired={partnerPaired}
                partnerOnline={partnerOnline}
                partnerInRoom={partnerInRoom}
                partnerMode={partnerMode}
                isSelfDisconnected={isSelfDisconnected}
                isPartnerDisconnected={isPartnerDisconnected}
                onEnterRoom={(mode, startDate) => void handleEnterRoom(mode, Boolean(startDate))}
                onOpenWishlist={(subTab) => handleOpenRoomWishlist(subTab)}
                onDisconnectPartner={() => void handleDisconnectPartner()}
                onReconnectPartner={(enterRoomAfter) => void handleReconnectPartner(enterRoomAfter)}
                onUnpairPartner={() => void handleUnpairNow()}
                onNavigateTab={(tab) => navigateTab(tab)}
                onSendNudge={handleSendNudge}
                onToast={(title, sub) => pushToast(title, sub)}
              />
            </motion.div>
          )}

          {activeTab === 'room' && (
            <motion.div
              key="tab-room"
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.985 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
              <CoupleRoom
                profile={profile}
                couple={couple}
                roomState={roomState}
                messages={messages}
                memories={memories}
                wishlistItems={wishlistItems}
                privateGiftPlans={privateGiftPlans}
                playlist={playlist}
                activeGames={activeGames}
                partnerPaired={partnerPaired}
                partnerOnline={partnerOnline}
                partnerInRoom={partnerInRoom}
                partnerPresence={partnerPresence}
                callSessions={callSessions}
                pendingAcceptCallId={pendingAcceptCallId}
                onClearPendingCall={() => setPendingAcceptCallId(null)}
                onCallStatusChange={(status, hasTurn) => {
                  setCallStatus(status);
                  setTurnConfigured(hasTurn);
                }}
                initialStartDate={roomStartDate}
                initialPanel={roomInitialPanel}
                initialWishlistTab={roomWishlistTab}
                onExitRoom={() => navigateTab('home')}
                onDisconnectPartner={() => void handleDisconnectPartner()}
                onToast={(title, sub) => pushToast(title, sub)}
              />
            </motion.div>
          )}

          {activeTab === 'play' && (
            <motion.div
              key="tab-play"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-5xl mx-auto px-4 md:px-8 pt-6 pb-8"
            >
              <GamesHub
                profile={profile}
                couple={couple}
                roomState={roomState}
                activeGames={activeGames}
                onToast={(title, sub) => pushToast(title, sub)}
              />
            </motion.div>
          )}

          {activeTab === 'memories' && (
            <motion.div
              key="tab-memories"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <MemoriesGallery
                profile={profile}
                couple={couple}
                memories={memories}
                onToast={(title, sub) => pushToast(title, sub)}
              />
            </motion.div>
          )}

          {activeTab === 'profile' && (
            <motion.div
              key="tab-profile"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <ProfileSettings
                profile={profile}
                couple={couple}
                memories={memories}
                wishlistItems={wishlistItems}
                privateGiftPlans={privateGiftPlans}
                partnerOnline={partnerOnline}
                partnerInRoom={partnerInRoom}
                isSelfDisconnected={isSelfDisconnected}
                isPartnerDisconnected={isPartnerDisconnected}
                onOpenWishlist={() => handleOpenRoomWishlist('partner')}
                onDisconnectPartner={() => void handleDisconnectPartner()}
                onReconnectPartner={() => void handleReconnectPartner(false)}
                onOpenDiagnostics={() => setDebugOpen(true)}
                onToast={(title, sub) => pushToast(title, sub)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Navigation (hidden inside fullscreen Couple Room) */}
      {activeTab !== 'room' && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 glass-panel-solid border-t border-white/10 pb-safe"
        >
          <div className="grid grid-cols-5 h-16 px-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                    active ? 'text-[#f28da0]' : 'text-[#9e9aa8] hover:text-[#f5f2eb]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.id === 'room' && partnerInRoom && (
                    <span className="absolute top-2.5 right-4 w-2 h-2 rounded-full bg-emerald-400" />
                  )}
                  <span className="text-[11px] font-medium leading-none">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <ConnectionDebugModal
        open={debugOpen}
        onClose={() => setDebugOpen(false)}
        profile={profile}
        couple={couple}
        roomState={roomState}
        partnerPresence={partnerPresence}
        partnerOnline={partnerOnline}
        partnerInRoom={partnerInRoom}
        wsConnected={wsConnected}
        firestoreListening={firestoreListening}
        callStatus={callStatus}
        turnConfigured={turnConfigured}
        inRoomSelf={activeTab === 'room'}
      />

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}

function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: AppToast[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-xs w-[calc(100vw-2rem)] pointer-events-none">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            className="pointer-events-auto glass-panel-solid rounded-2xl px-4 py-3 flex items-start gap-3 border border-white/10"
          >
            <Heart
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                toast.tone === 'success' ? 'text-emerald-400' : 'text-[#f28da0]'
              }`}
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#f5f2eb] truncate">{toast.title}</p>
              {toast.subtitle && (
                <p className="text-[11px] text-[#9e9aa8] mt-0.5 leading-snug">{toast.subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-[#9e9aa8] hover:text-[#f5f2eb] p-0.5"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CouplegramApp />
    </ErrorBoundary>
  );
}
