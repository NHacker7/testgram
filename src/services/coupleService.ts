import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  deleteField,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { formatBirthdayInputString, parseBirthdayParts } from '../utils/birthdayUtils';
import {
  DEFAULT_AVATAR_A,
  DEFAULT_AVATAR_B,
  DEFAULT_PLAYLIST_TRACKS,
  DAILY_QUESTIONS_BANK,
} from '../constants/coupleData';
import type {
  AvatarActionType,
  AvatarConfig,
  CallCandidateDoc,
  CallSessionDoc,
  CallStatus,
  ChatMessage,
  CoupleData,
  CoupleStats,
  DailyQuestionDoc,
  GameSession,
  LoveNoteItem,
  MemoryItem,
  NextMeeting,
  PlaylistTrack,
  PresenceDoc,
  PrivateGiftPlan,
  RoomActionDoc,
  RoomState,
  UserProfile,
  WishlistCategory,
  WishlistItem,
} from '../types/couplegram';

export function todayDateKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function defaultDailyQuestionForDate(dateKey: string) {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) % DAILY_QUESTIONS_BANK.length;
  }
  return DAILY_QUESTIONS_BANK[Math.abs(hash) % DAILY_QUESTIONS_BANK.length];
}

function clampStr(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

export async function ensureUserProfile(
  firebaseUser: User,
  overrides?: Partial<UserProfile>,
): Promise<UserProfile> {
  const path = `users/${firebaseUser.uid}`;
  const ref = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const newProfile: Record<string, unknown> = {
      uid: firebaseUser.uid,
      email: clampStr(firebaseUser.email || '', 200),
      displayName: clampStr(
        overrides?.displayName || firebaseUser.displayName || 'Couplegram User',
        60,
      ) || 'Couplegram User',
      nickname: clampStr(overrides?.nickname || '', 40),
      birthday: clampStr(overrides?.birthday || '', 20),
      ...(overrides?.birthdayMonth ? { birthdayMonth: overrides.birthdayMonth } : {}),
      ...(overrides?.birthdayDay ? { birthdayDay: overrides.birthdayDay } : {}),
      ...(overrides?.birthdayYear ? { birthdayYear: overrides.birthdayYear } : {}),
      ...(overrides?.birthdayLabel ? { birthdayLabel: clampStr(overrides.birthdayLabel, 40) } : {}),
      timezone: clampStr(overrides?.timezone || tz, 80),
      country: clampStr(overrides?.country || '', 80),
      relationshipStatus: clampStr(overrides?.relationshipStatus || 'In a Relationship', 40),
      photoUrl: clampStr(firebaseUser.photoURL || '', 500),
      avatarConfig: overrides?.avatarConfig || DEFAULT_AVATAR_A,
      coupleId: '',
      coins: 250,
      isPlus: false,
      shareLocation: false,
      notificationPrefs: {
        partnerOnline: true,
        newMessage: true,
        dailyQuestion: true,
        dateReminder: true,
        loveNote: true,
        missYouNudge: true,
        wishlistAlert: true,
        birthdayReminder: true,
      },
      privacyPrefs: {
        shareLocation: false,
        showOnlineStatus: true,
        disappearingDefault: false,
        allowReactions: true,
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    const createdSnap = await getDoc(ref);
    return (createdSnap.exists() ? createdSnap.data() : newProfile) as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<UserProfile>,
  couple?: CoupleData | null,
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const allowed: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.displayName !== undefined) allowed.displayName = clampStr(updates.displayName, 60) || 'Partner';
    if (updates.nickname !== undefined) allowed.nickname = clampStr(updates.nickname, 40);
    if (updates.birthday !== undefined) allowed.birthday = clampStr(updates.birthday, 20);
    if (updates.birthdayMonth !== undefined) {
      if (updates.birthdayMonth >= 1 && updates.birthdayMonth <= 12) {
        allowed.birthdayMonth = Math.floor(updates.birthdayMonth);
      } else {
        allowed.birthdayMonth = deleteField();
      }
    }
    if (updates.birthdayDay !== undefined) {
      if (updates.birthdayDay >= 1 && updates.birthdayDay <= 31) {
        allowed.birthdayDay = Math.floor(updates.birthdayDay);
      } else {
        allowed.birthdayDay = deleteField();
      }
    }
    if (updates.birthdayYear !== undefined) {
      if (updates.birthdayYear >= 1900 && updates.birthdayYear <= 2100) {
        allowed.birthdayYear = Math.floor(updates.birthdayYear);
      } else {
        allowed.birthdayYear = 0;
      }
    }
    if (updates.birthdayLabel !== undefined) {
      allowed.birthdayLabel = clampStr(updates.birthdayLabel, 40);
    }

    // Derive month/day/year automatically if legacy birthday string updated alone
    if (
      updates.birthday !== undefined &&
      updates.birthdayMonth === undefined &&
      updates.birthdayDay === undefined
    ) {
      const parsed = parseBirthdayParts({ birthday: updates.birthday });
      if (parsed.month && parsed.day) {
        allowed.birthdayMonth = parsed.month;
        allowed.birthdayDay = parsed.day;
        if (parsed.year) allowed.birthdayYear = parsed.year;
      }
    } else if (
      updates.birthday === undefined &&
      updates.birthdayMonth !== undefined &&
      updates.birthdayDay !== undefined
    ) {
      allowed.birthday = formatBirthdayInputString(
        updates.birthdayMonth,
        updates.birthdayDay,
        updates.birthdayYear,
      );
    }

    if (updates.timezone !== undefined) allowed.timezone = clampStr(updates.timezone, 80);
    if (updates.country !== undefined) allowed.country = clampStr(updates.country, 80);
    if (updates.relationshipStatus !== undefined) allowed.relationshipStatus = clampStr(updates.relationshipStatus, 40);
    if (updates.photoUrl !== undefined) allowed.photoUrl = clampStr(updates.photoUrl, 500);
    if (updates.avatarConfig !== undefined) allowed.avatarConfig = updates.avatarConfig;
    if (updates.coins !== undefined) allowed.coins = Math.max(0, Math.min(10000000, Math.round(updates.coins)));
    if (updates.isPlus !== undefined) allowed.isPlus = Boolean(updates.isPlus);
    if (updates.shareLocation !== undefined) allowed.shareLocation = Boolean(updates.shareLocation);
    if (updates.notificationPrefs !== undefined) allowed.notificationPrefs = updates.notificationPrefs;
    if (updates.privacyPrefs !== undefined) allowed.privacyPrefs = updates.privacyPrefs;

    await updateDoc(ref, allowed);

    // Sync partner snapshot inside couple doc if paired (never expose private birth year)
    if (couple && couple.members.includes(uid)) {
      const isA = couple.userA === uid;
      const key = isA ? 'partnerA' : 'partnerB';
      const existingSnapshot = isA ? couple.partnerA : couple.partnerB;

      const resolvedMonth =
        typeof allowed.birthdayMonth === 'number'
          ? allowed.birthdayMonth
          : updates.birthdayMonth === 0
            ? undefined
            : existingSnapshot?.birthdayMonth;
      const resolvedDay =
        typeof allowed.birthdayDay === 'number'
          ? allowed.birthdayDay
          : updates.birthdayDay === 0
            ? undefined
            : existingSnapshot?.birthdayDay;
      const resolvedLabel =
        updates.birthdayLabel !== undefined
          ? clampStr(updates.birthdayLabel, 40)
          : (existingSnapshot?.birthdayLabel ?? '');

      const mergedSnapshot: Record<string, unknown> = {
        uid,
        displayName: (allowed.displayName as string) ?? existingSnapshot?.displayName ?? 'Partner',
        nickname: (allowed.nickname as string) ?? existingSnapshot?.nickname ?? '',
        timezone: (allowed.timezone as string) ?? existingSnapshot?.timezone ?? 'UTC',
        country: (allowed.country as string) ?? existingSnapshot?.country ?? '',
        avatarConfig: (allowed.avatarConfig as AvatarConfig) ?? existingSnapshot?.avatarConfig ?? DEFAULT_AVATAR_A,
        shareLocation: (allowed.shareLocation as boolean) ?? existingSnapshot?.shareLocation ?? false,
        birthdayLabel: resolvedLabel,
      };
      if (resolvedMonth && resolvedDay) {
        mergedSnapshot.birthdayMonth = resolvedMonth;
        mergedSnapshot.birthdayDay = resolvedDay;
      }

      await updateDoc(doc(db, 'couples', couple.coupleId), {
        [key]: mergedSnapshot,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncOwnAvatarToCouple(
  couple: CoupleData,
  profile: UserProfile,
): Promise<void> {
  if (!couple || !couple.members.includes(profile.uid)) return;
  const isA = couple.userA === profile.uid;
  const key = isA ? 'partnerA' : 'partnerB';
  const snap = isA ? couple.partnerA : couple.partnerB;
  const parsedBday = parseBirthdayParts(profile);
  const currentJson = JSON.stringify(snap?.avatarConfig || {});
  const nextJson = JSON.stringify(profile.avatarConfig || {});
  const bdayChanged =
    (parsedBday.month || undefined) !== (snap?.birthdayMonth || undefined) ||
    (parsedBday.day || undefined) !== (snap?.birthdayDay || undefined) ||
    (parsedBday.label || '') !== (snap?.birthdayLabel || '');
  if (currentJson === nextJson && snap?.displayName === profile.displayName && !bdayChanged) {
    return;
  }
  try {
    const nextSnapshot: Record<string, unknown> = {
      uid: profile.uid,
      displayName: clampStr(profile.displayName, 60) || 'Partner',
      nickname: clampStr(profile.nickname || '', 40),
      timezone: clampStr(profile.timezone || 'UTC', 80),
      country: clampStr(profile.country || '', 80),
      avatarConfig: profile.avatarConfig,
      shareLocation: Boolean(profile.shareLocation),
      birthdayLabel: clampStr(profile.birthdayLabel || '', 40),
    };
    if (parsedBday.month && parsedBday.day) {
      nextSnapshot.birthdayMonth = parsedBday.month;
      nextSnapshot.birthdayDay = parsedBday.day;
    }
    await updateDoc(doc(db, 'couples', couple.coupleId), {
      [key]: nextSnapshot,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal background snapshot alignment
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

function generateSixDigitCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function createCoupleWithInvite(
  profile: UserProfile,
  coupleName: string,
  relationshipDate: string,
): Promise<{ coupleId: string; inviteCode: string }> {
  const coupleId = `cpl_${profile.uid.slice(0, 8)}_${Date.now().toString(36)}`;
  const inviteCode = generateSixDigitCode();

  try {
    const couplePayload = {
      coupleId,
      userA: profile.uid,
      userB: '',
      members: [profile.uid],
      pausedUids: [],
      coupleName: clampStr(coupleName, 80) || `${profile.displayName}'s Space`,
      relationshipDate: clampStr(relationshipDate, 20) || todayDateKey(),
      streakCount: 1,
      lastActivityDate: todayDateKey(),
      coins: 300,
      totalHours: 1,
      distanceKm: 0,
      isPlus: Boolean(profile.isPlus),
      stats: {
        gamesPlayed: 0,
        questionsAnswered: 0,
        watchSessions: 0,
        memoriesCreated: 0,
        callsCount: 0,
        dateNights: 0,
      },
      nextMeeting: {
        title: 'Our Next Meetup',
        dateIso: new Date(Date.now() + 26 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
        location: 'Together Soon',
      },
      partnerA: (() => {
        const bday = parseBirthdayParts(profile);
        return {
          uid: profile.uid,
          displayName: profile.displayName,
          nickname: profile.nickname || '',
          timezone: profile.timezone || 'UTC',
          country: profile.country || '',
          avatarConfig: profile.avatarConfig || DEFAULT_AVATAR_A,
          shareLocation: Boolean(profile.shareLocation),
          birthdayLabel: bday.label || '',
          ...(bday.month && bday.day
            ? { birthdayMonth: bday.month, birthdayDay: bday.day }
            : {}),
        };
      })(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'couples', coupleId), couplePayload);

    await setDoc(doc(db, 'couples', coupleId, 'room', 'state'), {
      theme: 'cozy_home',
      mode: 'hangout',
      roomName: clampStr(coupleName, 60) || 'Our Cozy Loft',
      hostUserId: profile.uid,
      wallpaper: 'midnight_slate',
      lighting: 'warm_lamp',
      ambientTrack: 'lofi_midnight',
      furnitureIds: ['sofa', 'chairA', 'chairB', 'lamp', 'coffee_table', 'plant', 'photo_frame'],
      timeAtmosphere: 'auto',
      decorations: ['plants', 'candles', 'photo_frame', 'wall_art', 'coffee_mugs', 'bookshelf', 'fairy_lights', 'gift_box'],
      qualityMode: 'auto',
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'invites', inviteCode), {
      code: inviteCode,
      coupleId,
      creatorId: profile.uid,
      creatorName: clampStr(profile.displayName, 60),
      status: 'active',
      createdAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'users', profile.uid), {
      coupleId,
      updatedAt: serverTimestamp(),
    });

    return { coupleId, inviteCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `couples/${coupleId}`);
  }
}

export async function regenerateInviteCode(
  profile: UserProfile,
  coupleId: string,
): Promise<string> {
  const code = generateSixDigitCode();
  const path = `invites/${code}`;
  try {
    await setDoc(doc(db, 'invites', code), {
      code,
      coupleId,
      creatorId: profile.uid,
      creatorName: clampStr(profile.displayName, 60),
      status: 'active',
      createdAt: serverTimestamp(),
    });
    return code;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinCoupleByCode(
  profile: UserProfile,
  rawCode: string,
): Promise<{ coupleId: string; creatorName: string }> {
  const code = rawCode.replace(/\D/g, '').slice(0, 6);
  if (code.length !== 6) {
    throw new Error('Please enter a valid 6-digit invite code.');
  }

  const invitePath = `invites/${code}`;
  try {
    const inviteRef = doc(db, 'invites', code);
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists()) {
      throw new Error('Invite code not found. Double-check the 6 digits with your partner.');
    }
    const invite = inviteSnap.data() as {
      code: string;
      coupleId: string;
      creatorId: string;
      creatorName: string;
      status: string;
    };

    if (invite.status !== 'active') {
      throw new Error('This invite code has already been used or revoked.');
    }
    if (invite.creatorId === profile.uid) {
      throw new Error('You created this invite code! Share it with your partner to connect.');
    }

    const coupleRef = doc(db, 'couples', invite.coupleId);
    const savedStreak = profile.savedStreaks?.[invite.creatorId];
    const coupleJoinUpdates: Record<string, unknown> = {
      userB: profile.uid,
      members: [invite.creatorId, profile.uid],
      partnerB: (() => {
        const bday = parseBirthdayParts(profile);
        return {
          uid: profile.uid,
          displayName: profile.displayName,
          nickname: profile.nickname || '',
          timezone: profile.timezone || 'UTC',
          country: profile.country || '',
          avatarConfig: profile.avatarConfig || DEFAULT_AVATAR_B,
          shareLocation: Boolean(profile.shareLocation),
          birthdayLabel: bday.label || '',
          ...(bday.month && bday.day
            ? { birthdayMonth: bday.month, birthdayDay: bday.day }
            : {}),
        };
      })(),
      updatedAt: serverTimestamp(),
    };
    if (savedStreak && savedStreak.streakCount >= 1) {
      coupleJoinUpdates.streakCount = Math.min(100000, Math.max(1, savedStreak.streakCount));
      if (savedStreak.lastActivityDate) {
        coupleJoinUpdates.lastActivityDate = clampStr(savedStreak.lastActivityDate, 20);
      }
    }

    const batch = writeBatch(db);
    batch.update(coupleRef, coupleJoinUpdates);
    batch.update(inviteRef, { status: 'claimed' });
    batch.update(doc(db, 'users', profile.uid), {
      coupleId: invite.coupleId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return { coupleId: invite.coupleId, creatorName: invite.creatorName };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Invite code') || error.message.includes('created this'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, invitePath);
  }
}

export async function ensureStarterContent(couple: CoupleData, currentUid: string): Promise<void> {
  try {
    const playlistCol = collection(db, 'couples', couple.coupleId, 'playlist');
    const existingTracks = await getDocs(
      query(playlistCol, where('members', 'array-contains', currentUid), limit(1)),
    );
    if (existingTracks.empty) {
      const batch = writeBatch(db);
      for (const track of DEFAULT_PLAYLIST_TRACKS) {
        batch.set(doc(db, 'couples', couple.coupleId, 'playlist', track.id), {
          addedBy: currentUid,
          title: track.title,
          artist: track.artist,
          mood: track.mood,
          durationSec: track.durationSec,
          synthPreset: track.synthPreset,
          members: couple.members,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    const dateKey = todayDateKey();
    const dqRef = doc(db, 'couples', couple.coupleId, 'dailyQuestions', dateKey);
    const dqSnap = await getDoc(dqRef);
    if (!dqSnap.exists()) {
      const q = defaultDailyQuestionForDate(dateKey);
      await setDoc(dqRef, {
        dateKey,
        question: q.question,
        category: q.category,
        answerA: '',
        answerB: '',
        revealed: false,
        members: couple.members,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    // Non-fatal starter content sync
    console.warn('Starter content sync note:', error);
  }
}

export async function syncSubcollectionMembers(couple: CoupleData, uid: string): Promise<void> {
  if (couple.members.length < 2) return;
  const subNames = [
    'messages',
    'memories',
    'games',
    'dailyQuestions',
    'loveNotes',
    'playlist',
    'wishlist',
    'presence',
    'calls',
  ];
  try {
    for (const sub of subNames) {
      const q = query(
        collection(db, 'couples', couple.coupleId, sub),
        where('members', 'array-contains', uid),
        limit(30),
      );
      const snap = await getDocs(q);
      const batch = writeBatch(db);
      let count = 0;
      snap.forEach((d) => {
        const data = d.data() as { members?: string[] };
        if (!data.members || data.members.length < 2) {
          batch.update(d.ref, { members: couple.members });
          count += 1;
        }
      });
      if (count > 0) {
        await batch.commit();
      }
    }
  } catch {
    // Ignore background backfill errors
  }
}

export function subscribeCouple(
  coupleId: string,
  onData: (couple: CoupleData | null) => void,
): Unsubscribe {
  const path = `couples/${coupleId}`;
  return onSnapshot(
    doc(db, 'couples', coupleId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CoupleData) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeRoomState(
  coupleId: string,
  onData: (room: RoomState | null) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/room/state`;
  return onSnapshot(
    doc(db, 'couples', coupleId, 'room', 'state'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as RoomState) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export async function updateRoomState(
  coupleId: string,
  updates: Partial<RoomState>,
): Promise<void> {
  const path = `couples/${coupleId}/room/state`;
  try {
    await updateDoc(doc(db, 'couples', coupleId, 'room', 'state'), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Real-Time Member Presence ---
export async function upsertPresence(
  couple: CoupleData,
  profile: UserProfile,
  state: { online: boolean; inRoom: boolean; currentMode: string },
): Promise<void> {
  try {
    await setDoc(doc(db, 'couples', couple.coupleId, 'presence', profile.uid), {
      uid: profile.uid,
      displayName: clampStr(profile.displayName, 60) || 'Partner',
      online: Boolean(state.online),
      inRoom: Boolean(state.inRoom),
      activeRoom: state.inRoom ? couple.coupleId : '',
      currentMode: clampStr(state.currentMode || 'idle', 32) || 'idle',
      lastSeen: Date.now(),
      members: couple.members,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Presence update warning:', error);
  }
}

export function subscribePresence(
  coupleId: string,
  uid: string,
  onData: (docs: PresenceDoc[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/presence`;
  const q = query(
    collection(db, 'couples', coupleId, 'presence'),
    where('members', 'array-contains', uid),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as PresenceDoc));
    },
    (error) => {
      console.warn(`Presence subscription note (${path}):`, error);
    },
  );
}

// --- WebRTC Firestore Call Signaling ---
export async function createCallSession(
  couple: CoupleData,
  caller: UserProfile,
  receiverId: string,
  offerSdp?: string,
): Promise<string> {
  const callId = `call_${caller.uid.slice(0, 6)}_${Date.now().toString(36)}`;
  const path = `couples/${couple.coupleId}/calls/${callId}`;
  try {
    const payload: Record<string, unknown> = {
      callId,
      coupleId: couple.coupleId,
      roomId: couple.coupleId,
      callerId: caller.uid,
      callerName: clampStr(caller.displayName, 60) || 'Partner',
      receiverId: clampStr(receiverId, 128),
      status: 'calling',
      members: couple.members,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (offerSdp) {
      payload.offerSdp = offerSdp.slice(0, 20000);
    }
    await setDoc(doc(db, 'couples', couple.coupleId, 'calls', callId), payload);
    return callId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCallSession(
  coupleId: string,
  callId: string,
  updates: {
    status?: CallStatus;
    offerSdp?: string;
    answerSdp?: string;
    receiverId?: string;
    members?: string[];
  },
): Promise<void> {
  const path = `couples/${coupleId}/calls/${callId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.offerSdp !== undefined) payload.offerSdp = updates.offerSdp.slice(0, 20000);
    if (updates.answerSdp !== undefined) payload.answerSdp = updates.answerSdp.slice(0, 20000);
    if (updates.receiverId !== undefined) payload.receiverId = clampStr(updates.receiverId, 128);
    if (updates.members !== undefined) payload.members = updates.members;
    await updateDoc(doc(db, 'couples', coupleId, 'calls', callId), payload);
  } catch (error) {
    console.warn(`Call update warning (${path}):`, error);
  }
}

export async function addCallCandidate(
  couple: CoupleData,
  callId: string,
  senderId: string,
  role: 'caller' | 'callee',
  candidateJson: string,
): Promise<void> {
  const path = `couples/${couple.coupleId}/calls/${callId}/candidates`;
  try {
    await addDoc(collection(db, 'couples', couple.coupleId, 'calls', callId, 'candidates'), {
      senderId,
      role,
      candidateJson: candidateJson.slice(0, 4000),
      members: couple.members,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn(`ICE candidate write warning (${path}):`, error);
  }
}

function toTimestampMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function subscribeCalls(
  coupleId: string,
  uid: string,
  onData: (calls: CallSessionDoc[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/calls`;
  const q = query(
    collection(db, 'couples', coupleId, 'calls'),
    where('members', 'array-contains', uid),
  );
  return onSnapshot(
    q,
    (snap) => {
      const sorted = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CallSessionDoc, 'id'>),
        }))
        .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt))
        .slice(0, 10);
      onData(sorted);
    },
    (error) => {
      console.warn(`Calls subscription warning (${path}):`, error);
    },
  );
}

export function subscribeCallCandidates(
  coupleId: string,
  callId: string,
  uid: string,
  onAdded: (cand: CallCandidateDoc) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/calls/${callId}/candidates`;
  const q = query(
    collection(db, 'couples', coupleId, 'calls', callId, 'candidates'),
    where('members', 'array-contains', uid),
  );
  return onSnapshot(
    q,
    (snap) => {
      const added = snap
        .docChanges()
        .filter((change) => change.type === 'added')
        .map((change) => ({
          id: change.doc.id,
          ...(change.doc.data() as Omit<CallCandidateDoc, 'id'>),
        }))
        .sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt));
      added.forEach(onAdded);
    },
    (error) => {
      console.warn(`ICE candidate subscription warning (${path}):`, error);
    },
  );
}

export async function recordCoupleActivity(
  couple: CoupleData,
  statKey?: keyof CoupleStats,
  coinReward = 15,
): Promise<void> {
  const path = `couples/${couple.coupleId}`;
  try {
    const today = todayDateKey();
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    let nextStreak = couple.streakCount || 1;
    if (couple.lastActivityDate !== today) {
      nextStreak = couple.lastActivityDate === yesterday ? nextStreak + 1 : nextStreak === 0 ? 1 : nextStreak;
      if (couple.lastActivityDate && couple.lastActivityDate !== yesterday && couple.lastActivityDate !== today) {
        nextStreak = 1;
      }
    }

    const currentStats: CoupleStats = {
      gamesPlayed: couple.stats?.gamesPlayed || 0,
      questionsAnswered: couple.stats?.questionsAnswered || 0,
      watchSessions: couple.stats?.watchSessions || 0,
      memoriesCreated: couple.stats?.memoriesCreated || 0,
      callsCount: couple.stats?.callsCount || 0,
      dateNights: couple.stats?.dateNights || 0,
    };
    if (statKey) {
      currentStats[statKey] = (currentStats[statKey] || 0) + 1;
    }

    await updateDoc(doc(db, 'couples', couple.coupleId), {
      streakCount: nextStreak,
      lastActivityDate: today,
      coins: Math.min(10000000, (couple.coins || 0) + coinReward),
      stats: currentStats,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCoupleSettings(
  coupleId: string,
  updates: {
    coupleName?: string;
    relationshipDate?: string;
    nextMeeting?: NextMeeting;
    distanceKm?: number;
    isPlus?: boolean;
    coins?: number;
    streakCount?: number;
    lastActivityDate?: string;
  },
): Promise<void> {
  const path = `couples/${coupleId}`;
  try {
    await updateDoc(doc(db, 'couples', coupleId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Messages ---
export function subscribeMessages(
  coupleId: string,
  uid: string,
  onData: (messages: ChatMessage[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/messages`;
  const q = query(
    collection(db, 'couples', coupleId, 'messages'),
    where('members', 'array-contains', uid),
    orderBy('createdAt', 'asc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatMessage[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ChatMessage, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function sendChatMessage(
  couple: CoupleData,
  sender: UserProfile,
  payload: {
    type: 'text' | 'image' | 'voice' | 'gift' | 'system';
    content: string;
    mediaUrl?: string;
    replyToId?: string;
    replyPreview?: string;
    disappearing?: boolean;
  },
): Promise<void> {
  const path = `couples/${couple.coupleId}/messages`;
  try {
    const docData: Record<string, unknown> = {
      senderId: sender.uid,
      senderName: clampStr(sender.displayName, 60) || 'Partner',
      type: payload.type,
      content: clampStr(payload.content, 2000),
      disappearing: Boolean(payload.disappearing),
      deleted: false,
      readBy: [sender.uid],
      members: couple.members,
      createdAt: serverTimestamp(),
    };
    if (payload.mediaUrl) docData.mediaUrl = payload.mediaUrl.slice(0, 500000);
    if (payload.replyToId) docData.replyToId = payload.replyToId.slice(0, 128);
    if (payload.replyPreview) docData.replyPreview = payload.replyPreview.slice(0, 200);

    await addDoc(collection(db, 'couples', couple.coupleId, 'messages'), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteOwnMessage(coupleId: string, messageId: string): Promise<void> {
  const path = `couples/${coupleId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'couples', coupleId, 'messages', messageId), {
      deleted: true,
      content: 'Message removed',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearChatMessages(coupleId: string, uid: string): Promise<void> {
  const path = `couples/${coupleId}/messages`;
  try {
    const snap = await getDocs(
      query(collection(db, 'couples', coupleId, 'messages'), where('members', 'array-contains', uid)),
    );
    const batch = writeBatch(db);
    snap.docs.forEach((d) => {
      const data = d.data() as { senderId?: string };
      if (data.senderId === uid) {
        batch.delete(d.ref);
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Memories & Gallery ---
export function subscribeMemories(
  coupleId: string,
  uid: string,
  onData: (items: MemoryItem[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/memories`;
  const q = query(
    collection(db, 'couples', coupleId, 'memories'),
    where('members', 'array-contains', uid),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MemoryItem, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createMemory(
  couple: CoupleData,
  authorId: string,
  data: {
    type: 'photo' | 'video' | 'note' | 'date';
    title: string;
    caption?: string;
    mediaUrl?: string;
    category?: string;
    memoryDate?: string;
  },
): Promise<void> {
  const path = `couples/${couple.coupleId}/memories`;
  try {
    const payload: Record<string, unknown> = {
      authorId,
      type: data.type,
      title: clampStr(data.title, 120) || 'Our Memory',
      caption: clampStr(data.caption || '', 1000),
      category: clampStr(data.category || 'Moment', 40),
      isFavorite: false,
      memoryDate: clampStr(data.memoryDate || todayDateKey(), 20),
      members: couple.members,
      createdAt: serverTimestamp(),
    };
    if (data.mediaUrl) payload.mediaUrl = data.mediaUrl.slice(0, 500000);
    await addDoc(collection(db, 'couples', couple.coupleId, 'memories'), payload);
    await recordCoupleActivity(couple, 'memoriesCreated', 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleMemoryFavorite(
  coupleId: string,
  memoryId: string,
  isFavorite: boolean,
): Promise<void> {
  const path = `couples/${coupleId}/memories/${memoryId}`;
  try {
    await updateDoc(doc(db, 'couples', coupleId, 'memories', memoryId), {
      isFavorite,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemory(coupleId: string, memoryId: string): Promise<void> {
  const path = `couples/${coupleId}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'couples', coupleId, 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Daily Couple Question ---
export function subscribeDailyQuestion(
  coupleId: string,
  dateKey: string,
  onData: (q: DailyQuestionDoc | null) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/dailyQuestions/${dateKey}`;
  return onSnapshot(
    doc(db, 'couples', coupleId, 'dailyQuestions', dateKey),
    (snap) => {
      onData(snap.exists() ? (snap.data() as DailyQuestionDoc) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export async function submitDailyQuestionAnswer(
  couple: CoupleData,
  uid: string,
  dateKey: string,
  answer: string,
  currentDoc: DailyQuestionDoc | null,
): Promise<void> {
  const path = `couples/${couple.coupleId}/dailyQuestions/${dateKey}`;
  const isA = couple.userA === uid;
  const cleaned = clampStr(answer, 1000);
  if (!cleaned) return;

  try {
    const ref = doc(db, 'couples', couple.coupleId, 'dailyQuestions', dateKey);
    if (!currentDoc) {
      const q = defaultDailyQuestionForDate(dateKey);
      await setDoc(ref, {
        dateKey,
        question: q.question,
        category: q.category,
        answerA: isA ? cleaned : '',
        answerB: isA ? '' : cleaned,
        revealed: false,
        members: couple.members,
        updatedAt: serverTimestamp(),
      });
    } else {
      const nextA = isA ? cleaned : currentDoc.answerA || '';
      const nextB = isA ? currentDoc.answerB || '' : cleaned;
      const revealed = Boolean(nextA.trim() && nextB.trim());
      await updateDoc(ref, {
        answerA: nextA,
        answerB: nextB,
        revealed,
        members: couple.members,
        updatedAt: serverTimestamp(),
      });
    }
    await recordCoupleActivity(couple, 'questionsAnswered', 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Love Notes ---
export function subscribeLoveNotes(
  coupleId: string,
  uid: string,
  onData: (notes: LoveNoteItem[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/loveNotes`;
  const q = query(
    collection(db, 'couples', coupleId, 'loveNotes'),
    where('members', 'array-contains', uid),
    orderBy('createdAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LoveNoteItem, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createLoveNote(
  couple: CoupleData,
  author: UserProfile,
  payload: {
    title: string;
    content: string;
    noteType: 'text' | 'photo' | 'voice';
    mediaUrl?: string;
    unlockAt: string;
  },
): Promise<void> {
  const path = `couples/${couple.coupleId}/loveNotes`;
  try {
    const docData: Record<string, unknown> = {
      authorId: author.uid,
      authorName: clampStr(author.displayName, 60),
      title: clampStr(payload.title, 100) || 'Open when...',
      content: clampStr(payload.content, 2000),
      noteType: payload.noteType,
      unlockAt: clampStr(payload.unlockAt, 40),
      opened: false,
      members: couple.members,
      createdAt: serverTimestamp(),
    };
    if (payload.mediaUrl) docData.mediaUrl = payload.mediaUrl.slice(0, 500000);
    await addDoc(collection(db, 'couples', couple.coupleId, 'loveNotes'), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markLoveNoteOpened(coupleId: string, noteId: string): Promise<void> {
  const path = `couples/${coupleId}/loveNotes/${noteId}`;
  try {
    await updateDoc(doc(db, 'couples', coupleId, 'loveNotes', noteId), {
      opened: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Our Songs Playlist ---
export function subscribePlaylist(
  coupleId: string,
  uid: string,
  onData: (tracks: PlaylistTrack[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/playlist`;
  const q = query(
    collection(db, 'couples', coupleId, 'playlist'),
    where('members', 'array-contains', uid),
    orderBy('createdAt', 'asc'),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PlaylistTrack, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function addPlaylistTrack(
  couple: CoupleData,
  uid: string,
  track: { title: string; artist: string; mood: string; durationSec: number; synthPreset: string },
): Promise<void> {
  const path = `couples/${couple.coupleId}/playlist`;
  try {
    await addDoc(collection(db, 'couples', couple.coupleId, 'playlist'), {
      addedBy: uid,
      title: clampStr(track.title, 100),
      artist: clampStr(track.artist, 80),
      mood: clampStr(track.mood, 40),
      durationSec: Math.max(10, Math.min(7200, track.durationSec)),
      synthPreset: clampStr(track.synthPreset, 40),
      members: couple.members,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deletePlaylistTrack(coupleId: string, trackId: string): Promise<void> {
  const path = `couples/${coupleId}/playlist/${trackId}`;
  try {
    await deleteDoc(doc(db, 'couples', coupleId, 'playlist', trackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Synced Couple Games ---
export function subscribeActiveGames(
  coupleId: string,
  uid: string,
  onData: (games: GameSession[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/games`;
  const q = query(
    collection(db, 'couples', coupleId, 'games'),
    where('members', 'array-contains', uid),
    orderBy('updatedAt', 'desc'),
    limit(20),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<GameSession, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createOrResetGameSession(
  couple: CoupleData,
  uid: string,
  type: string,
  initialState: Record<string, unknown>,
): Promise<string> {
  const path = `couples/${couple.coupleId}/games`;
  try {
    const ref = await addDoc(collection(db, 'couples', couple.coupleId, 'games'), {
      type: clampStr(type, 48),
      status: 'active',
      createdBy: uid,
      turnUid: uid,
      winnerUid: '',
      state: initialState,
      scores: { [couple.userA]: 0, ...(couple.userB ? { [couple.userB]: 0 } : {}) },
      members: couple.members,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGameSession(
  coupleId: string,
  gameId: string,
  updates: {
    status?: 'active' | 'finished';
    turnUid?: string;
    winnerUid?: string;
    state: Record<string, unknown>;
    scores?: Record<string, number>;
  },
): Promise<void> {
  const path = `couples/${coupleId}/games/${gameId}`;
  try {
    await updateDoc(doc(db, 'couples', coupleId, 'games', gameId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Safety, Unpair, Account Deletion ---
export async function submitSafetyReport(
  coupleId: string,
  reporterId: string,
  reason: string,
  details: string,
): Promise<void> {
  const path = `couples/${coupleId}/reports`;
  try {
    await addDoc(collection(db, 'couples', coupleId, 'reports'), {
      reporterId,
      reason: clampStr(reason, 100),
      details: clampStr(details, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function setCoupleConnectionPaused(
  couple: CoupleData,
  profile: UserProfile,
  paused: boolean,
): Promise<void> {
  const path = `couples/${couple.coupleId}`;
  try {
    const existing = Array.isArray(couple.pausedUids) ? couple.pausedUids : [];
    const nextPaused = paused
      ? Array.from(new Set([...existing, profile.uid])).slice(0, 2)
      : existing.filter((id) => id !== profile.uid);

    await updateDoc(doc(db, 'couples', couple.coupleId), {
      pausedUids: nextPaused,
      updatedAt: serverTimestamp(),
    });

    if (paused) {
      await upsertPresence(couple, profile, {
        online: false,
        inRoom: false,
        currentMode: 'idle',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearDanglingCoupleId(
  profile: UserProfile,
  lastCouple?: CoupleData | null,
): Promise<void> {
  const path = `users/${profile.uid}`;
  try {
    const payload: Record<string, unknown> = {
      coupleId: '',
      updatedAt: serverTimestamp(),
    };
    if (lastCouple && lastCouple.userB) {
      const partnerId =
        lastCouple.userA === profile.uid ? lastCouple.userB : lastCouple.userA;
      const partnerName =
        (lastCouple.userA === profile.uid
          ? lastCouple.partnerB?.displayName
          : lastCouple.partnerA?.displayName) || 'Partner';
      if (partnerId) {
        payload.savedStreaks = {
          ...(profile.savedStreaks || {}),
          [partnerId]: {
            streakCount: Math.max(1, lastCouple.streakCount || 1),
            lastActivityDate: lastCouple.lastActivityDate || todayDateKey(),
            partnerName: clampStr(partnerName, 60),
            coupleName: clampStr(lastCouple.coupleName, 80),
            updatedAt: Date.now(),
          },
        };
      }
    }
    await updateDoc(doc(db, 'users', profile.uid), payload);
  } catch (error) {
    console.warn('Could not clear dangling coupleId:', error);
  }
}

export async function unpairCouple(
  uid: string,
  coupleId: string,
  couple?: CoupleData | null,
  existingSavedStreaks?: UserProfile['savedStreaks'],
): Promise<void> {
  const path = `couples/${coupleId}`;
  try {
    const userUpdates: Record<string, unknown> = {
      coupleId: '',
      updatedAt: serverTimestamp(),
    };
    if (couple && couple.userB) {
      const partnerId = couple.userA === uid ? couple.userB : couple.userA;
      const partnerName =
        (couple.userA === uid
          ? couple.partnerB?.displayName
          : couple.partnerA?.displayName) || 'Partner';
      if (partnerId) {
        userUpdates.savedStreaks = {
          ...(existingSavedStreaks || {}),
          [partnerId]: {
            streakCount: Math.max(1, couple.streakCount || 1),
            lastActivityDate: couple.lastActivityDate || todayDateKey(),
            partnerName: clampStr(partnerName, 60),
            coupleName: clampStr(couple.coupleName, 80),
            updatedAt: Date.now(),
          },
        };
      }
    }
    await updateDoc(doc(db, 'users', uid), userUpdates);
    await deleteDoc(doc(db, 'couples', coupleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function sendRoomAction(
  couple: CoupleData,
  sender: UserProfile,
  actionType: AvatarActionType,
  actionId: string,
): Promise<void> {
  const path = `couples/${couple.coupleId}/actions/latest`;
  try {
    await setDoc(doc(db, 'couples', couple.coupleId, 'actions', 'latest'), {
      actionId: clampStr(actionId, 64),
      senderId: sender.uid,
      senderName: clampStr(sender.displayName, 60) || 'Partner',
      actionType: clampStr(actionType, 24),
      timestamp: Date.now(),
      members: couple.members,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn(`Room action write note (${path}):`, error);
  }
}

export function subscribeRoomActions(
  coupleId: string,
  onAction: (action: RoomActionDoc) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/actions/latest`;
  return onSnapshot(
    doc(db, 'couples', coupleId, 'actions', 'latest'),
    (snap) => {
      if (snap.exists()) {
        onAction(snap.data() as RoomActionDoc);
      }
    },
    (error) => {
      console.warn(`Room action subscription note (${path}):`, error);
    },
  );
}

export async function deleteAccountData(uid: string, coupleId?: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    if (coupleId) {
      try {
        await deleteDoc(doc(db, 'couples', coupleId));
      } catch {
        // Couple may already be deleted
      }
    }
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Couple Wishlist & Strictly Private Gift Plans ---
export function subscribeWishlist(
  coupleId: string,
  uid: string,
  onData: (items: WishlistItem[]) => void,
): Unsubscribe {
  const path = `couples/${coupleId}/wishlist`;
  const q = query(
    collection(db, 'couples', coupleId, 'wishlist'),
    where('members', 'array-contains', uid),
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WishlistItem, 'id'>),
        }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function addWishlistItem(
  couple: CoupleData,
  owner: UserProfile,
  data: {
    title: string;
    description?: string;
    category: WishlistCategory;
    imageUrl?: string;
    linkUrl?: string;
    priceText?: string;
    priceValue?: number;
    isFavorite?: boolean;
  },
): Promise<string> {
  const path = `couples/${couple.coupleId}/wishlist`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: owner.uid,
      ownerName: clampStr(owner.displayName, 60) || 'Partner',
      title: clampStr(data.title, 120) || 'My Wish',
      category: data.category,
      isFavorite: Boolean(data.isFavorite),
      createdAtMs: Date.now(),
      members: couple.members,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (data.description?.trim()) {
      payload.description = clampStr(data.description, 600);
    }
    if (data.imageUrl?.trim()) {
      payload.imageUrl = data.imageUrl.trim().slice(0, 500000);
    }
    if (data.linkUrl?.trim()) {
      payload.linkUrl = data.linkUrl.trim().slice(0, 500);
    }
    if (data.priceText?.trim()) {
      payload.priceText = clampStr(data.priceText, 32);
    }
    if (typeof data.priceValue === 'number' && Number.isFinite(data.priceValue) && data.priceValue >= 0) {
      payload.priceValue = Math.round(data.priceValue * 100) / 100;
    }

    const ref = await addDoc(collection(db, 'couples', couple.coupleId, 'wishlist'), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWishlistItem(
  coupleId: string,
  wishId: string,
  updates: {
    title?: string;
    description?: string;
    category?: WishlistCategory;
    imageUrl?: string;
    linkUrl?: string;
    priceText?: string;
    priceValue?: number | null;
    isFavorite?: boolean;
  },
): Promise<void> {
  const path = `couples/${coupleId}/wishlist/${wishId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) {
      payload.title = clampStr(updates.title, 120) || 'My Wish';
    }
    if (updates.description !== undefined) {
      payload.description = clampStr(updates.description, 600);
    }
    if (updates.category !== undefined) {
      payload.category = updates.category;
    }
    if (updates.imageUrl !== undefined) {
      payload.imageUrl = updates.imageUrl.trim().slice(0, 500000);
    }
    if (updates.linkUrl !== undefined) {
      payload.linkUrl = updates.linkUrl.trim().slice(0, 500);
    }
    if (updates.priceText !== undefined) {
      payload.priceText = clampStr(updates.priceText, 32);
    }
    if (updates.priceValue !== undefined) {
      if (updates.priceValue === null || !Number.isFinite(updates.priceValue) || updates.priceValue < 0) {
        payload.priceValue = deleteField();
      } else {
        payload.priceValue = Math.round(updates.priceValue * 100) / 100;
      }
    }
    if (updates.isFavorite !== undefined) {
      payload.isFavorite = Boolean(updates.isFavorite);
    }
    await updateDoc(doc(db, 'couples', coupleId, 'wishlist', wishId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWishlistItem(coupleId: string, wishId: string): Promise<void> {
  const path = `couples/${coupleId}/wishlist/${wishId}`;
  try {
    await deleteDoc(doc(db, 'couples', coupleId, 'wishlist', wishId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribePrivateGiftPlans(
  uid: string,
  coupleId: string,
  onData: (plans: Record<string, PrivateGiftPlan>) => void,
): Unsubscribe {
  const path = `users/${uid}/privateGiftPlans`;
  const q = query(
    collection(db, 'users', uid, 'privateGiftPlans'),
    where('ownerId', '==', uid),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, PrivateGiftPlan> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as PrivateGiftPlan;
        if (data.coupleId === coupleId) {
          map[data.wishId || d.id] = data;
        }
      });
      onData(map);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function upsertPrivateGiftPlan(
  uid: string,
  coupleId: string,
  wishId: string,
  current: PrivateGiftPlan | undefined,
  updates: Partial<Pick<PrivateGiftPlan, 'savedForLater' | 'planned' | 'purchased' | 'privateNote' | 'reminderDate'>>,
): Promise<void> {
  const path = `users/${uid}/privateGiftPlans/${wishId}`;
  try {
    const payload: Record<string, unknown> = {
      wishId,
      coupleId,
      ownerId: uid,
      savedForLater: updates.savedForLater ?? current?.savedForLater ?? false,
      planned: updates.planned ?? current?.planned ?? false,
      purchased: updates.purchased ?? current?.purchased ?? false,
      privateNote: clampStr(updates.privateNote ?? current?.privateNote ?? '', 1000),
      reminderDate: clampStr(updates.reminderDate ?? current?.reminderDate ?? '', 20),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'privateGiftPlans', wishId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

