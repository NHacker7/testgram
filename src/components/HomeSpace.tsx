import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  CalendarHeart,
  Camera,
  Check,
  Clock,
  Copy,
  Film,
  Flame,
  Gamepad2,
  Heart,
  Link2,
  Lock,
  MailCheck,
  MapPin,
  MessageCircle,
  Music,
  Send,
  Sparkles,
  Unlink,
  UserX,
  Wand2,
} from 'lucide-react';
import { AvatarBadge3D } from './three/AvatarBadge3D';
import { BirthdayCountdownWidget } from './BirthdayCountdownWidget';
import {
  createLoveNote,
  markLoveNoteOpened,
  regenerateInviteCode,
  submitDailyQuestionAnswer,
  todayDateKey,
  updateCoupleSettings,
} from '../services/coupleService';
import { toFriendlyError } from '../services/firebase';
import type {
  CoupleData,
  DailyQuestionDoc,
  LoveNoteItem,
  MainTab,
  PrivateGiftPlan,
  RoomMode,
  RoomState,
  UserProfile,
  WishlistItem,
} from '../types/couplegram';

interface HomeSpaceProps {
  profile: UserProfile;
  couple: CoupleData;
  roomState: RoomState | null;
  dailyQuestion: DailyQuestionDoc | null;
  loveNotes: LoveNoteItem[];
  wishlistItems?: WishlistItem[];
  privateGiftPlans?: Record<string, PrivateGiftPlan>;
  partnerPaired: boolean;
  partnerOnline: boolean;
  partnerInRoom: boolean;
  partnerMode: string;
  isSelfDisconnected?: boolean;
  isPartnerDisconnected?: boolean;
  onEnterRoom: (mode?: RoomMode, startDateNight?: boolean) => void;
  onOpenWishlist?: (subTab?: 'mine' | 'partner') => void;
  onDisconnectPartner?: () => void;
  onReconnectPartner?: (enterRoomAfter?: boolean) => void;
  onUnpairPartner?: () => void;
  onNavigateTab: (tab: MainTab) => void;
  onSendNudge: () => void;
  onToast: (title: string, subtitle?: string) => void;
}

function formatLocalTime(tz?: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: tz || Intl.DateTimeFormat().resolvedOptions().timeZone,
    }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date());
  }
}

function getDurationLabel(relDate?: string): string {
  if (!relDate) return 'New Chapter';
  const start = new Date(relDate);
  if (Number.isNaN(start.getTime())) return 'Together';
  const diffDays = Math.max(0, Math.floor((Date.now() - start.getTime()) / 86400000));
  if (diffDays >= 365) {
    const yrs = Math.floor(diffDays / 365);
    const rem = diffDays % 365;
    return `${yrs}y ${rem}d together`;
  }
  return `${diffDays} days together`;
}

function getCountdownParts(dateIso?: string) {
  if (!dateIso) return null;
  const target = new Date(dateIso).getTime();
  if (Number.isNaN(target)) return null;
  const diff = target - Date.now();
  if (diff <= 0) return { arrived: true, days: 0, hours: 0, mins: 0 };
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  return { arrived: false, days, hours, mins };
}

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const HomeSpace: React.FC<HomeSpaceProps> = ({
  profile,
  couple,
  roomState,
  dailyQuestion,
  loveNotes,
  wishlistItems = [],
  privateGiftPlans = {},
  partnerPaired,
  partnerOnline,
  partnerInRoom,
  partnerMode,
  isSelfDisconnected = false,
  isPartnerDisconnected = false,
  onEnterRoom,
  onOpenWishlist,
  onDisconnectPartner,
  onReconnectPartner,
  onUnpairPartner,
  onNavigateTab,
  onSendNudge,
  onToast,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isUserA = couple.userA === profile.uid;
  const partner = isUserA ? couple.partnerB : couple.partnerA;
  const me = isUserA ? couple.partnerA : couple.partnerB;
  const dateKey = todayDateKey();

  const savedPartnerWishCount = useMemo(() => {
    return wishlistItems.filter((item) => {
      if (item.ownerId === profile.uid) return false;
      const plan = privateGiftPlans[item.id];
      return Boolean(plan && (plan.savedForLater || plan.planned));
    }).length;
  }, [wishlistItems, privateGiftPlans, profile.uid]);

  const [enteringRoom, setEnteringRoom] = useState(false);
  const [answerText, setAnswerText] = useState('');
  const [submittingAnswer, setSubmittingAnswer] = useState(false);

  // "We're Bored" & Couple AI
  const [boredResult, setBoredResult] = useState<{
    suggestion: string;
    actionLabel: string;
    targetTab: string;
  } | null>(null);
  const [boredLoading, setBoredLoading] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInput, setAiInput] = useState('');
  const [aiMessages, setAiMessages] = useState<{ role: 'user' | 'ai'; text: string }[]>([
    {
      role: 'ai',
      text: "Hi you two! Tell me how much time you have or what mood you're in, and I'll suggest something fun.",
    },
  ]);
  const [aiLoading, setAiLoading] = useState(false);

  // Next meeting editor
  const [editingMeeting, setEditingMeeting] = useState(false);
  const [meetingTitle, setMeetingTitle] = useState(
    couple.nextMeeting?.title || 'Our Next Meetup',
  );
  const [meetingDate, setMeetingDate] = useState(
    couple.nextMeeting?.dateIso?.slice(0, 16) || '',
  );
  const [meetingLocation, setMeetingLocation] = useState(
    couple.nextMeeting?.location || '',
  );

  // Love Notes modal
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteUnlock, setNoteUnlock] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 16),
  );

  // Invite code for solo waiting user
  const [inviteCode, setInviteCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmUnpairHere, setConfirmUnpairHere] = useState(false);

  const [tickNow, setTickNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setTickNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const countdown = useMemo(
    () => getCountdownParts(couple.nextMeeting?.dateIso),
    [couple.nextMeeting?.dateIso, tickNow],
  );

  const myTime = useMemo(
    () => formatLocalTime(me?.timezone || profile.timezone),
    [me?.timezone, profile.timezone, tickNow],
  );
  const partnerTime = useMemo(
    () => (partner ? formatLocalTime(partner.timezone) : null),
    [partner, tickNow],
  );

  const myAnswer = isUserA ? dailyQuestion?.answerA : dailyQuestion?.answerB;
  const partnerAnswer = isUserA ? dailyQuestion?.answerB : dailyQuestion?.answerA;

  const myName = me?.displayName || profile.displayName;
  const partnerName = partner?.displayName || 'Waiting for partner';
  const durationLabel = getDurationLabel(couple.relationshipDate);

  const triggerRoomTransition = (mode?: RoomMode, startDateNight = false) => {
    if (enteringRoom) return;
    setEnteringRoom(true);
    window.setTimeout(
      () => {
        onEnterRoom(mode, startDateNight);
        setEnteringRoom(false);
      },
      prefersReducedMotion ? 0 : 180,
    );
  };

  const handleAnswerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answerText.trim()) return;
    setSubmittingAnswer(true);
    try {
      await submitDailyQuestionAnswer(
        couple,
        profile.uid,
        dateKey,
        answerText,
        dailyQuestion,
      );
      setAnswerText('');
      onToast(
        'Answer saved ❤️',
        partnerAnswer ? 'Both answers revealed!' : "Waiting for your partner's answer.",
      );
    } catch (err) {
      onToast('Could not save answer', toFriendlyError(err));
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleWereBored = async () => {
    setBoredLoading(true);
    const localFallbacks = [
      {
        suggestion:
          'Play a quick round of Who Knows Me Better? and see how many you match.',
        actionLabel: 'Play Who Knows Me Better?',
        targetTab: 'play',
      },
      {
        suggestion:
          'Drop into Music Mode and queue a cozy midnight track in Our Songs.',
        actionLabel: 'Listen Together',
        targetTab: 'music',
      },
      {
        suggestion:
          'Launch a 20-minute Coffee Date Night with guided prompts and warm lighting.',
        actionLabel: 'Start Date Night',
        targetTab: 'date',
      },
      {
        suggestion:
          'Create a new shared memory or open an unreleased Love Note together.',
        actionLabel: 'Open Memories',
        targetTab: 'memories',
      },
    ];
    try {
      const res = await fetch('/api/ai/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intent: 'bored',
          minutes: 25,
          mood: 'playful',
          coupleNames: couple.coupleName,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: { suggestion?: string; actionLabel?: string; targetTab?: string };
        };
        if (json.data?.suggestion) {
          setBoredResult({
            suggestion: json.data.suggestion,
            actionLabel: json.data.actionLabel || 'Try This Now',
            targetTab: json.data.targetTab || 'room',
          });
          setBoredLoading(false);
          return;
        }
      }
    } catch {
      // Fallback smoothly below
    }
    const pick = localFallbacks[Math.floor(Math.random() * localFallbacks.length)];
    setBoredResult(pick);
    setBoredLoading(false);
  };

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiInput.trim() || aiLoading) return;
    const prompt = aiInput.trim();
    setAiInput('');
    setAiMessages((prev) => [...prev, { role: 'user', text: prompt }]);
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intent: 'chat',
          message: prompt,
          coupleNames: couple.coupleName,
        }),
      });
      const json = (await res.json()) as { data?: { reply?: string }; error?: string };
      if (!res.ok) {
        setAiMessages((prev) => [
          ...prev,
          {
            role: 'ai',
            text:
              json.error ||
              'Couple AI is resting right now — try a quick game or Date Night!',
          },
        ]);
      } else {
        setAiMessages((prev) => [
          ...prev,
          { role: 'ai', text: json.data?.reply || 'How about a cozy Watch Together session?' },
        ]);
      }
    } catch {
      setAiMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: "Couldn't reach Couple AI right now, but Date Night or Truth or Dare are ready anytime!",
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateCoupleSettings(couple.coupleId, {
        nextMeeting: {
          title: meetingTitle.trim() || 'Our Next Meetup',
          dateIso: meetingDate,
          location: meetingLocation.trim(),
        },
      });
      setEditingMeeting(false);
      onToast('Countdown updated ❤️');
    } catch (err) {
      onToast('Update failed', toFriendlyError(err));
    }
  };

  const handleSaveLoveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    try {
      await createLoveNote(couple, profile, {
        title: noteTitle,
        content: noteContent,
        noteType: 'text',
        unlockAt: noteUnlock,
      });
      setNoteTitle('');
      setNoteContent('');
      setNoteModalOpen(false);
      onToast('Scheduled Love Note sealed 💌');
    } catch (err) {
      onToast('Could not seal note', toFriendlyError(err));
    }
  };

  const handleGenerateInvite = async () => {
    try {
      const code = await regenerateInviteCode(profile, couple.coupleId);
      setInviteCode(code);
    } catch (err) {
      onToast('Could not create code', toFriendlyError(err));
    }
  };

  const sectionInitial = prefersReducedMotion ? false : { opacity: 0, y: 14 };
  const sectionAnimate = { opacity: 1, y: 0 };

  return (
    <div className="relative overflow-hidden">
      {/* Subtle ambient backdrop aura so frosted glass surfaces refract warm depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-36 left-1/2 -translate-x-1/2 w-[780px] h-[420px] rounded-full bg-[#d95f76]/12 blur-[120px]" />
        <div className="absolute top-[38%] -left-40 w-[460px] h-[460px] rounded-full bg-[#9d84d4]/10 blur-[130px]" />
        <div className="absolute bottom-0 -right-40 w-[440px] h-[440px] rounded-full bg-[#d95f76]/8 blur-[130px]" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 space-y-6">
        {/* Waiting for Partner B Invite Banner */}
        {!couple.userB && (
          <motion.div
            initial={sectionInitial}
            animate={sectionAnimate}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="glass-surface rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#9d84d4]/30"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#f5f2eb]">
                Invite your partner to complete Our Space
              </h3>
              <p className="text-xs text-[#9e9aa8]">
                Generate a 6-digit code so your partner can connect to this private room.
              </p>
            </div>
            {inviteCode ? (
              <div className="flex items-center gap-3">
                <span className="font-mono-tabular text-lg font-semibold tracking-[0.22em] px-4 py-2 rounded-xl bg-white/5 border border-white/10">
                  {inviteCode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(inviteCode);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1800);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#9d84d4] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGenerateInvite}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#9d84d4] hover:bg-[#ad96e0] text-white text-xs font-semibold shrink-0 transition-colors"
              >
                Get 6-Digit Invite Code
              </button>
            )}
          </motion.div>
        )}

        {/* Disconnected State Banner — Connect Back Anytime & Streak Preserved */}
        {partnerPaired && isSelfDisconnected && (
          <motion.div
            initial={sectionInitial}
            animate={sectionAnimate}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="glass-surface rounded-3xl p-5 sm:p-6 border border-[#d95f76]/35 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-xs font-semibold text-[#f28da0]">
                  <Unlink className="w-3.5 h-3.5" />
                  Disconnected from {partnerName}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-xs font-semibold text-emerald-300">
                  <Flame className="w-3.5 h-3.5" />
                  {couple.streakCount || 1} Day Streak Maintained
                </span>
              </div>
              <p className="text-xs text-[#9e9aa8] max-w-2xl">
                You stepped away from live room sync and calls. Your pairing, memories, and streak are safely preserved—reconnect anytime or unpair completely.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onReconnectPartner && (
                <>
                  <button
                    type="button"
                    onClick={() => onReconnectPartner(false)}
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-[#07070b] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Connect Back
                  </button>
                  <button
                    type="button"
                    onClick={() => onReconnectPartner(true)}
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Heart className="w-3.5 h-3.5 fill-current" />
                    Connect &amp; Enter Room
                  </button>
                </>
              )}
              {onUnpairPartner && (
                !confirmUnpairHere ? (
                  <button
                    type="button"
                    onClick={() => setConfirmUnpairHere(true)}
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-[#dcd6cb] inline-flex items-center gap-1.5"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    Unpair
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmUnpairHere(false);
                        onUnpairPartner();
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-red-500/80 hover:bg-red-500 text-white text-xs font-semibold"
                    >
                      Confirm Unpair (Saves Streak)
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUnpairHere(false)}
                      className="min-h-[44px] px-3 py-2 rounded-2xl bg-white/10 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                )
              )}
            </div>
          </motion.div>
        )}

        {/* Live Partner Room Activity Prompt */}
        {!isSelfDisconnected && roomState?.activeSession?.status === 'active' && (
          <motion.div
            initial={sectionInitial}
            animate={sectionAnimate}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="glass-surface rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#d95f76]/35"
          >
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[#f28da0]">
                {roomState.activeSession.sessionType === 'movie' && '🎬 Watch Together Active'}
                {roomState.activeSession.sessionType === 'music' && '🎵 Music Session Active'}
                {roomState.activeSession.sessionType === 'game' && '🎮 Game Night Active'}
                {roomState.activeSession.sessionType === 'date' && '❤️ Date Night Active'}
              </p>
              <p className="text-sm font-medium text-[#f5f2eb]">
                {roomState.activeSession.startedBy === profile.uid
                  ? `You started ${roomState.activeSession.title}`
                  : `${roomState.activeSession.startedByName} started ${roomState.activeSession.title}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const sessType = roomState.activeSession?.sessionType;
                const mode: RoomMode =
                  sessType === 'movie'
                    ? 'movie'
                    : sessType === 'music'
                      ? 'music'
                      : sessType === 'game'
                        ? 'game'
                        : 'date';
                triggerRoomTransition(mode, mode === 'date');
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold shrink-0 transition-colors"
            >
              Join Session ❤️
            </button>
          </motion.div>
        )}

        {/* OUR SPACE HERO GLASS STAGE: Couple Metadata + Central CTA */}
        <motion.section
          initial={sectionInitial}
          animate={sectionAnimate}
          transition={{ duration: 0.35, ease: EASE_OUT }}
          className="glass-surface rounded-3xl p-6 sm:p-8 lg:p-10 relative overflow-hidden"
        >
          <img
            src="/src/assets/images/couplegram_hero_room_night_1795890809728.jpg"
            alt="Our Space cozy midnight atmosphere"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-20"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0a0a10]/70 via-[#0b0b12]/80 to-[#08080e]/95" />

          <div className="relative z-10 space-y-8">
            {/* Top Row: Couple Avatars, Names & Miss You Nudge */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="flex items-center -space-x-3 shrink-0">
                  <AvatarBadge3D
                    config={me?.avatarConfig || profile.avatarConfig}
                    name={myName}
                    size="lg"
                    online={true}
                  />
                  <AvatarBadge3D
                    config={partner?.avatarConfig}
                    name={partnerName}
                    size="lg"
                    online={partner ? partnerOnline : undefined}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#f28da0] font-medium tracking-wide">
                    Our Space · Private Sanctuary
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#f5f2eb] mt-0.5 text-balance">
                    {couple.coupleName}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#cfc9d8] mt-1.5">
                    <span className="font-medium text-[#f5f2eb]">
                      {myName} &amp; {partnerName}
                    </span>
                    <span aria-hidden="true" className="text-[#9e9aa8]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#9e9aa8]">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          !partnerPaired
                            ? 'bg-white/25'
                            : partnerInRoom
                              ? 'bg-emerald-400'
                              : partnerOnline
                                ? 'bg-amber-300'
                                : 'bg-white/30'
                        }`}
                      />
                      {!partnerPaired
                        ? 'Partner not paired yet'
                        : isSelfDisconnected
                          ? `You disconnected from ${partnerName} · Streak saved`
                          : isPartnerDisconnected
                            ? `${partnerName} stepped away · Streak maintained`
                            : partnerInRoom
                              ? `${partnerName} is in Our Room${partnerMode && partnerMode !== 'idle' && partnerMode !== 'hangout' ? ` (${partnerMode})` : ''}`
                              : partnerOnline
                                ? `${partnerName} is online · Not in room yet`
                                : `Partner Connected · ${partnerName} is offline`}
                    </span>
                  </div>
                </div>
              </div>

              {partner && partnerPaired && (
                <div className="flex flex-wrap items-center gap-2 self-start md:self-center shrink-0">
                  {!isSelfDisconnected && (
                    <motion.button
                      type="button"
                      whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                      onClick={onSendNudge}
                      className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-[#f5f2eb] transition-colors whitespace-nowrap"
                    >
                      Send Miss You ❤️
                    </motion.button>
                  )}
                  {!isSelfDisconnected && onDisconnectPartner ? (
                    <button
                      type="button"
                      onClick={onDisconnectPartner}
                      className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-[#dcd6cb] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      title="Disconnect from partner live session while keeping your streak"
                    >
                      <Unlink className="w-3.5 h-3.5 text-[#f28da0]" />
                      Disconnect
                    </button>
                  ) : isSelfDisconnected && onReconnectPartner ? (
                    <button
                      type="button"
                      onClick={() => onReconnectPartner(false)}
                      className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-[#07070b] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Connect Back ❤️
                    </button>
                  ) : null}
                </div>
              )}
            </div>

            {/* Subtle Partner Birthday Countdown Card (renders only if partner has set their birthday) */}
            {partnerPaired && partner?.birthdayMonth && partner?.birthdayDay && (
              <BirthdayCountdownWidget
                partner={partner}
                partnerName={partnerName}
                savedWishCount={savedPartnerWishCount}
                variant="card"
                onOpenWishlist={
                  onOpenWishlist ? () => onOpenWishlist('partner') : () => triggerRoomTransition('hangout')
                }
              />
            )}

            {/* Couple Metadata Dashboard Strip: Names/Time, Streak Duration, Next Date */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Metadata Cell 1: Streak Duration */}
              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs text-[#9e9aa8]">
                  <span>Streak &amp; Duration</span>
                  <Flame className="w-4 h-4 text-[#f28da0]" />
                </div>
                <div>
                  <p className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#f5f2eb]">
                    {couple.streakCount || 1}{' '}
                    <span className="text-base font-semibold text-[#f28da0]">days</span>
                  </p>
                  <p className="text-xs text-[#9e9aa8] mt-1 tabular-nums">
                    {durationLabel} · {couple.totalHours || 1}h shared
                  </p>
                </div>
              </motion.div>

              {/* Metadata Cell 2: Next Planned Date */}
              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#9e9aa8]">
                  <span className="truncate">
                    Next Date · {couple.nextMeeting?.title || 'Counting down'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingMeeting(!editingMeeting)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-medium text-[#f5f2eb] transition-colors shrink-0"
                  >
                    {editingMeeting ? 'Close' : 'Edit'}
                  </button>
                </div>

                {editingMeeting ? (
                  <form onSubmit={handleSaveMeeting} className="space-y-2 mt-1">
                    <input
                      type="text"
                      maxLength={60}
                      value={meetingTitle}
                      onChange={(e) => setMeetingTitle(e.target.value)}
                      placeholder="Date title"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-black/30 border border-white/10 text-xs text-[#f5f2eb]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="datetime-local"
                        value={meetingDate}
                        onChange={(e) => setMeetingDate(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-black/30 border border-white/10 text-[11px] text-[#f5f2eb]"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={meetingLocation}
                        onChange={(e) => setMeetingLocation(e.target.value)}
                        placeholder="Place"
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-black/30 border border-white/10 text-xs text-[#f5f2eb]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[38px] rounded-xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold transition-colors"
                    >
                      Save Next Date
                    </button>
                  </form>
                ) : countdown?.arrived ? (
                  <div>
                    <p className="text-xl font-bold text-[#f28da0]">Today is the day ❤️</p>
                    <p className="text-xs text-[#dcd6cb] mt-1">
                      {couple.nextMeeting?.location || 'Have a wonderful time together'}
                    </p>
                  </div>
                ) : countdown ? (
                  <div>
                    <p className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#f5f2eb]">
                      {countdown.days}d{' '}
                      <span className="text-lg font-semibold text-[#cfc9d8]">
                        {countdown.hours}h {countdown.mins}m
                      </span>
                    </p>
                    <p className="text-xs text-[#9e9aa8] mt-1 truncate">
                      {couple.nextMeeting?.location || 'Tap Edit to customize your date'}
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-base font-semibold text-[#f5f2eb]">Plan your next date</p>
                    <p className="text-xs text-[#9e9aa8] mt-1">Set a countdown together</p>
                  </div>
                )}
              </motion.div>

              {/* Metadata Cell 3: Local Times & Distance */}
              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs text-[#9e9aa8]">
                  <span>Local Times &amp; Presence</span>
                  <Clock className="w-4 h-4 text-[#9d84d4]" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-[#9e9aa8] truncate">{myName}</span>
                    <span className="text-lg font-semibold font-mono-tabular text-[#f5f2eb]">
                      {myTime}
                    </span>
                  </div>
                  {partner && partnerTime ? (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-[#9e9aa8] truncate">{partnerName}</span>
                      <span className="text-lg font-semibold font-mono-tabular text-[#f28da0]">
                        {partnerTime}
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs text-[#9e9aa8]">Partner time appears once joined</p>
                  )}
                  {(me?.shareLocation || partner?.shareLocation) &&
                    (couple.distanceKm ?? 0) > 0 && (
                      <p className="text-[11px] text-[#9e9aa8] pt-1 inline-flex items-center gap-1 tabular-nums">
                        <MapPin className="w-3 h-3 text-[#d95f76]" />
                        {couple.distanceKm?.toLocaleString()} km apart
                      </p>
                    )}
                </div>
              </motion.div>
            </div>

            {/* Prominent Central Call-To-Action Anchor */}
            <div className="pt-2 flex flex-col items-center text-center space-y-3">
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full">
                {isSelfDisconnected && onReconnectPartner ? (
                  <motion.button
                    type="button"
                    whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => onReconnectPartner(true)}
                    className="group relative w-full sm:w-auto min-w-[270px] min-h-[56px] px-8 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-[#07070b] font-bold text-base shadow-[0_14px_40px_rgba(16,185,129,0.28)] flex items-center justify-center gap-2.5 whitespace-nowrap transition-colors"
                  >
                    <Link2 className="w-4 h-4" />
                    <span>Connect &amp; Enter Room ❤️</span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    animate={
                      enteringRoom && !prefersReducedMotion
                        ? { scale: 1.04, opacity: 0.85 }
                        : { scale: 1, opacity: 1 }
                    }
                    transition={{ duration: 0.18, ease: EASE_OUT }}
                    onClick={() => triggerRoomTransition('hangout', false)}
                    className="group relative w-full sm:w-auto min-w-[270px] min-h-[56px] px-8 py-4 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white font-semibold text-base shadow-[0_14px_40px_rgba(217,95,118,0.34)] flex items-center justify-center gap-2.5 whitespace-nowrap transition-colors"
                  >
                    <Heart className="w-4 h-4 fill-current" />
                    <span>{enteringRoom ? 'Opening Couple Room…' : 'Spend Time Together ❤️'}</span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </motion.button>
                )}

                <motion.button
                  type="button"
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  onClick={() => triggerRoomTransition('date', true)}
                  className="w-full sm:w-auto min-h-[56px] px-6 py-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-[#f5f2eb] font-medium text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 text-[#f28da0]" />
                  <span>Start Date Night</span>
                </motion.button>
              </div>
              <p className="text-xs text-[#9e9aa8]">
                {isSelfDisconnected
                  ? `Paused with ${partnerName} · Tap Connect anytime and your ${couple.streakCount || 1}-day streak stays intact.`
                  : 'Step into your 3D Couple Room to watch, listen, play, or call together.'}
              </p>
            </div>
          </div>
        </motion.section>

        {/* Quick Actions Grid */}
        <motion.section
          initial={sectionInitial}
          animate={sectionAnimate}
          transition={{ duration: 0.35, delay: 0.05, ease: EASE_OUT }}
          aria-label="Quick actions"
          className="grid grid-cols-4 sm:grid-cols-7 gap-3"
        >
          {[
            {
              label: 'Watch',
              icon: Film,
              action: () => triggerRoomTransition('movie'),
              color: 'text-[#f28da0]',
              badge: 0,
            },
            {
              label: 'Play',
              icon: Gamepad2,
              action: () => onNavigateTab('play'),
              color: 'text-[#9d84d4]',
              badge: 0,
            },
            {
              label: 'Music',
              icon: Music,
              action: () => triggerRoomTransition('music'),
              color: 'text-amber-300',
              badge: 0,
            },
            {
              label: 'Chat',
              icon: MessageCircle,
              action: () => triggerRoomTransition('hangout'),
              color: 'text-sky-300',
              badge: 0,
            },
            {
              label: 'Wishlist',
              icon: Heart,
              action: () =>
                onOpenWishlist ? onOpenWishlist('mine') : triggerRoomTransition('hangout'),
              color: 'text-[#f28da0]',
              badge: wishlistItems.length,
            },
            {
              label: 'Memories',
              icon: Camera,
              action: () => onNavigateTab('memories'),
              color: 'text-emerald-300',
              badge: 0,
            },
            {
              label: 'Date Night',
              icon: CalendarHeart,
              action: () => triggerRoomTransition('date', true),
              color: 'text-[#d95f76]',
              badge: 0,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <motion.button
                key={item.label}
                type="button"
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
                onClick={item.action}
                className="relative glass-surface rounded-2xl p-4 hover:bg-white/[0.08] transition-colors flex flex-col items-center justify-center gap-2 min-h-[84px]"
              >
                <Icon className={`w-5 h-5 ${item.color}`} />
                <span className="text-xs font-medium text-[#f5f2eb] whitespace-nowrap">
                  {item.label}
                </span>
                {item.badge > 0 && (
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-[#d95f76]/25 text-[#f28da0] text-[10px] font-mono-tabular">
                    {item.badge}
                  </span>
                )}
              </motion.button>
            );
          })}
        </motion.section>

        {/* Bottom Bento Row: Today's Couple Question + What Should We Do + Scheduled Love Notes */}
        <motion.div
          initial={sectionInitial}
          animate={sectionAnimate}
          transition={{ duration: 0.35, delay: 0.1, ease: EASE_OUT }}
          className="grid lg:grid-cols-12 gap-6"
        >
          {/* Left Column (7 cols): Today's Couple Question */}
          <div className="lg:col-span-7 glass-surface rounded-3xl p-6 sm:p-7 space-y-5 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <p className="text-xs text-[#f28da0] font-medium">
                  Today&apos;s Question ❤️ · {dailyQuestion?.category || 'Connection'}
                </p>
                <h2 className="text-xl font-semibold mt-1 text-balance">
                  {dailyQuestion?.question || "What's one small thing I do that makes you happy?"}
                </h2>
              </div>

              {dailyQuestion?.revealed ? (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-white/[0.04] p-4 space-y-1.5 border border-white/10">
                    <p className="text-xs text-[#9e9aa8]">
                      {couple.partnerA?.displayName || 'Partner A'}
                    </p>
                    <p className="text-sm text-[#f5f2eb] leading-relaxed">
                      {dailyQuestion.answerA}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/[0.04] p-4 space-y-1.5 border border-white/10">
                    <p className="text-xs text-[#9e9aa8]">
                      {couple.partnerB?.displayName || 'Partner B'}
                    </p>
                    <p className="text-sm text-[#f5f2eb] leading-relaxed">
                      {dailyQuestion.answerB}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {myAnswer ? (
                    <div className="rounded-2xl bg-white/[0.04] p-4 border border-white/10 space-y-1">
                      <p className="text-xs text-emerald-400 font-medium">
                        Your answer is locked in
                      </p>
                      <p className="text-sm text-[#dcd6cb]">{myAnswer}</p>
                      <p className="text-xs text-[#9e9aa8] pt-1">
                        {partnerAnswer
                          ? 'Both answered!'
                          : `Answers reveal as soon as ${partnerName} replies.`}
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleAnswerSubmit} className="space-y-3">
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={answerText}
                        onChange={(e) => setAnswerText(e.target.value)}
                        placeholder="Write your honest answer — hidden until you both reply…"
                        className="w-full px-4 py-3 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] placeholder-[#9e9aa8] focus:outline-none focus:border-[#d95f76]"
                      />
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-[#9e9aa8]">
                          {partnerAnswer
                            ? `${partnerName} already answered!`
                            : 'Secret until both answer'}
                        </span>
                        <button
                          type="submit"
                          disabled={submittingAnswer || !answerText.trim()}
                          className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                        >
                          {submittingAnswer ? 'Saving…' : 'Submit Answer'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* "We're Bored" + Couple AI inline launcher */}
            <div className="pt-5 border-t border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">What should we do?</h3>
                  <p className="text-xs text-[#9e9aa8]">Instant ideas tailored for two.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleWereBored}
                    disabled={boredLoading}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-[#f5f2eb] transition-colors whitespace-nowrap"
                  >
                    {boredLoading ? 'Finding an idea…' : "😴 We're Bored"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiOpen(!aiOpen)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#9d84d4]/20 hover:bg-[#9d84d4]/30 text-[#d4c7f5] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Couple AI
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {boredResult && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <p className="text-sm text-[#dcd6cb] leading-relaxed">
                      {boredResult.suggestion}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const t = boredResult.targetTab;
                        if (t === 'play') onNavigateTab('play');
                        else if (t === 'memories') onNavigateTab('memories');
                        else if (t === 'date') triggerRoomTransition('date', true);
                        else if (t === 'music') triggerRoomTransition('music');
                        else if (t === 'watch') triggerRoomTransition('movie');
                        else triggerRoomTransition('hangout');
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold shrink-0 whitespace-nowrap"
                    >
                      {boredResult.actionLabel}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Right Column (5 cols): Scheduled Love Notes */}
          <div className="lg:col-span-5 glass-surface rounded-3xl p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Scheduled Love Notes</h2>
                <p className="text-xs text-[#9e9aa8]">Time-locked notes to open later.</p>
              </div>
              <button
                type="button"
                onClick={() => setNoteModalOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold whitespace-nowrap transition-colors"
              >
                + Write Note
              </button>
            </div>

            {loveNotes.length === 0 ? (
              <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-6 text-center space-y-2">
                <MailCheck className="w-6 h-6 text-[#f28da0] mx-auto" />
                <p className="text-sm font-medium">Leave a surprise for tomorrow</p>
                <p className="text-xs text-[#9e9aa8] leading-relaxed">
                  Schedule a note for morning coffee, an anniversary, or a hard day.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {loveNotes.map((note) => {
                  const unlockTime = new Date(note.unlockAt).getTime();
                  const unlocked = Number.isNaN(unlockTime) || Date.now() >= unlockTime;
                  const isMine = note.authorId === profile.uid;
                  return (
                    <div
                      key={note.id}
                      className="rounded-2xl bg-white/[0.04] border border-white/8 p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm font-medium truncate">{note.title}</p>
                        <p className="text-xs text-[#9e9aa8]">
                          From {note.authorName || 'Partner'} ·{' '}
                          {unlocked
                            ? 'Unlocked'
                            : `Opens ${new Date(note.unlockAt).toLocaleDateString()}`}
                        </p>
                        {(unlocked && note.opened) || isMine ? (
                          <p className="text-xs text-[#dcd6cb] pt-1 leading-relaxed">
                            {note.content}
                          </p>
                        ) : null}
                      </div>
                      {!note.opened && !isMine && (
                        <button
                          type="button"
                          disabled={!unlocked}
                          onClick={() => void markLoveNoteOpened(couple.coupleId, note.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#d95f76]/20 text-[#f28da0] text-xs font-semibold shrink-0 disabled:opacity-40 inline-flex items-center gap-1"
                        >
                          {unlocked ? (
                            'Open ❤️'
                          ) : (
                            <>
                              <Lock className="w-3 h-3" /> Locked
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>

        {/* Couple AI Drawer Modal */}
        <AnimatePresence>
          {aiOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
            >
              <motion.div
                initial={{ y: 30, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 30, opacity: 0 }}
                className="w-full sm:max-w-lg glass-panel-solid rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[85vh] flex flex-col"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold flex items-center gap-2">
                      <Wand2 className="w-4 h-4 text-[#9d84d4]" />
                      Couple AI
                    </h3>
                    <p className="text-xs text-[#9e9aa8]">
                      Warm ideas for dates, questions, and boredom.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiOpen(false)}
                    className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs"
                  >
                    Close
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    "We're bored, we have 30 minutes",
                    'Give us a cozy date idea',
                    'Ask us something interesting',
                  ].map((quick) => (
                    <button
                      key={quick}
                      type="button"
                      onClick={() => setAiInput(quick)}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-[#dcd6cb]"
                    >
                      {quick}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 py-2 min-h-[180px]">
                  {aiMessages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-2xl text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-[#d95f76]/20 ml-8 text-[#f5f2eb]'
                          : 'bg-white/5 mr-8 text-[#dcd6cb]'
                      }`}
                    >
                      {m.text}
                    </div>
                  ))}
                  {aiLoading && (
                    <div className="p-3.5 rounded-2xl bg-white/5 mr-8 text-xs text-[#9e9aa8]">
                      Thinking of something thoughtful…
                    </div>
                  )}
                </div>

                <form onSubmit={handleAskAi} className="flex gap-2">
                  <input
                    type="text"
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    placeholder="Ask Couple AI…"
                    className="flex-1 min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9d84d4]"
                  />
                  <button
                    type="submit"
                    disabled={aiLoading || !aiInput.trim()}
                    className="min-h-[44px] min-w-[44px] px-4 rounded-2xl bg-[#9d84d4] text-white flex items-center justify-center disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Write Love Note Modal */}
        <AnimatePresence>
          {noteModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
            >
              <motion.form
                onSubmit={handleSaveLoveNote}
                initial={{ y: 30, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 30, opacity: 0 }}
                className="w-full sm:max-w-md glass-panel-solid rounded-t-3xl sm:rounded-3xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Schedule a Love Note</h3>
                  <button
                    type="button"
                    onClick={() => setNoteModalOpen(false)}
                    className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs"
                  >
                    Cancel
                  </button>
                </div>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Open this tomorrow morning ❤️"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
                <textarea
                  rows={4}
                  required
                  maxLength={2000}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write something heartfelt for your partner to discover later…"
                  className="w-full px-4 py-3 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
                <label className="block space-y-1">
                  <span className="text-xs text-[#9e9aa8]">Unlock Date &amp; Time</span>
                  <input
                    type="datetime-local"
                    required
                    value={noteUnlock}
                    onChange={(e) => setNoteUnlock(e.target.value)}
                    className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full min-h-[48px] rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white font-semibold text-sm transition-colors"
                >
                  Seal Love Note 💌
                </button>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
