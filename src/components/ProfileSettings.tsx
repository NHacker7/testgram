import React, { useMemo, useState } from 'react';
import { deleteUser, signOut } from 'firebase/auth';
import {
  Activity,
  Award,
  Bell,
  Coins,
  Crown,
  Heart,
  Link2,
  LogOut,
  MapPin,
  Shield,
  Sliders,
  Trash2,
  Unlink,
  UserX,
  AlertTriangle,
} from 'lucide-react';
import { AvatarBadge3D } from './three/AvatarBadge3D';
import { AvatarEditor } from './AvatarEditor';
import { BirthdayCountdownWidget } from './BirthdayCountdownWidget';
import {
  BIRTHDAY_LABEL_PRESETS,
  daysInMonth,
  formatBirthdayInputString,
  MONTH_NAMES_LONG,
  parseBirthdayParts,
} from '../utils/birthdayUtils';
import {
  deleteAccountData,
  submitSafetyReport,
  unpairCouple,
  updateCoupleSettings,
  updateUserProfile,
} from '../services/coupleService';
import { auth, toFriendlyError } from '../services/firebase';
import type {
  AchievementBadge,
  CoupleData,
  MemoryItem,
  PrivateGiftPlan,
  UserProfile,
  WishlistItem,
} from '../types/couplegram';

interface ProfileSettingsProps {
  profile: UserProfile;
  couple: CoupleData | null;
  memories: MemoryItem[];
  wishlistItems?: WishlistItem[];
  privateGiftPlans?: Record<string, PrivateGiftPlan>;
  partnerOnline?: boolean;
  partnerInRoom?: boolean;
  isSelfDisconnected?: boolean;
  isPartnerDisconnected?: boolean;
  onOpenWishlist?: () => void;
  onDisconnectPartner?: () => void;
  onReconnectPartner?: () => void;
  onOpenDiagnostics?: () => void;
  onToast: (title: string, subtitle?: string) => void;
}

export const ProfileSettings: React.FC<ProfileSettingsProps> = ({
  profile,
  couple,
  memories,
  wishlistItems = [],
  privateGiftPlans = {},
  partnerOnline = false,
  partnerInRoom = false,
  isSelfDisconnected = false,
  isPartnerDisconnected = false,
  onOpenWishlist,
  onDisconnectPartner,
  onReconnectPartner,
  onOpenDiagnostics,
  onToast,
}) => {
  const [section, setSection] = useState<
    'overview' | 'avatar' | 'journey' | 'plus' | 'privacy' | 'safety'
  >('overview');

  const initialBday = useMemo(() => parseBirthdayParts(profile), [profile]);
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [nickname, setNickname] = useState(profile.nickname || '');
  const [bdayMonth, setBdayMonth] = useState<string>(
    initialBday.month ? String(initialBday.month) : '',
  );
  const [bdayDay, setBdayDay] = useState<string>(
    initialBday.day ? String(initialBday.day) : '',
  );
  const [bdayYear, setBdayYear] = useState<string>(
    initialBday.year ? String(initialBday.year) : '',
  );
  const [birthdayLabel, setBirthdayLabel] = useState<string>(
    profile.birthdayLabel || '',
  );
  const [country, setCountry] = useState(profile.country || '');
  const [coupleName, setCoupleName] = useState(couple?.coupleName || '');
  const [relDate, setRelDate] = useState(couple?.relationshipDate || '');
  const [distanceKm, setDistanceKm] = useState(String(couple?.distanceKm || 0));
  const [shareLocation, setShareLocation] = useState(Boolean(profile.shareLocation));
  const [notifPrefs, setNotifPrefs] = useState({
    partnerOnline: profile.notificationPrefs?.partnerOnline ?? true,
    newMessage: profile.notificationPrefs?.newMessage ?? true,
    dailyQuestion: profile.notificationPrefs?.dailyQuestion ?? true,
    dateReminder: profile.notificationPrefs?.dateReminder ?? true,
    loveNote: profile.notificationPrefs?.loveNote ?? true,
    missYouNudge: profile.notificationPrefs?.missYouNudge ?? true,
    wishlistAlert: profile.notificationPrefs?.wishlistAlert ?? true,
    birthdayReminder: profile.notificationPrefs?.birthdayReminder ?? true,
  });
  const [allowReactions, setAllowReactions] = useState(
    profile.privacyPrefs?.allowReactions ?? true,
  );
  const [disappearingDefault, setDisappearingDefault] = useState(
    profile.privacyPrefs?.disappearingDefault ?? false,
  );

  const isUserA = couple?.userA === profile.uid;
  const partnerSnap = couple ? (isUserA ? couple.partnerB : couple.partnerA) : undefined;
  const partnerName = partnerSnap?.displayName || 'Partner';
  const partnerSavedWishesCount = useMemo(() => {
    return wishlistItems.filter((w) => {
      if (w.ownerId === profile.uid) return false;
      const plan = privateGiftPlans[w.id];
      return Boolean(plan && (plan.savedForLater || plan.planned));
    }).length;
  }, [wishlistItems, privateGiftPlans, profile.uid]);

  // Safety / Unpair / Delete confirmations
  const [confirmUnpair, setConfirmUnpair] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reportReason, setReportReason] = useState('Harassment or unwanted behavior');
  const [reportDetails, setReportDetails] = useState('');
  const [saving, setSaving] = useState(false);

  const achievements: AchievementBadge[] = useMemo(() => {
    const s = couple?.stats;
    const streak = couple?.streakCount || 0;
    const hours = couple?.totalHours || 0;
    return [
      {
        id: 'first_movie',
        title: 'First Movie Together',
        description: 'Start a Watch Together session',
        icon: '🎬',
        unlocked: (s?.watchSessions || 0) >= 1,
        progressText: `${Math.min(1, s?.watchSessions || 0)}/1`,
      },
      {
        id: 'first_date',
        title: 'First Date Night',
        description: 'Complete a guided Virtual Date Night',
        icon: '❤️',
        unlocked: (s?.dateNights || 0) >= 1,
        progressText: `${Math.min(1, s?.dateNights || 0)}/1`,
      },
      {
        id: 'streak_7',
        title: '7-Day Streak',
        description: 'Spend meaningful time 7 days in a row',
        icon: '🔥',
        unlocked: streak >= 7,
        progressText: `${Math.min(7, streak)}/7`,
      },
      {
        id: 'questions_100',
        title: '100 Questions',
        description: 'Answer daily & game questions together',
        icon: '💬',
        unlocked: (s?.questionsAnswered || 0) >= 100,
        progressText: `${Math.min(100, s?.questionsAnswered || 0)}/100`,
      },
      {
        id: 'games_10',
        title: '10 Games Played',
        description: 'Play 10 rounds in Couple Games',
        icon: '🎮',
        unlocked: (s?.gamesPlayed || 0) >= 10,
        progressText: `${Math.min(10, s?.gamesPlayed || 0)}/10`,
      },
      {
        id: 'hours_100',
        title: '100 Hours Together',
        description: 'Co-presence across calls & rooms',
        icon: '🌙',
        unlocked: hours >= 100,
        progressText: `${Math.min(100, hours)}/100h`,
      },
      {
        id: 'memories_100',
        title: '100 Memories',
        description: 'Build your shared photo & note archive',
        icon: '📸',
        unlocked: memories.length >= 100,
        progressText: `${Math.min(100, memories.length)}/100`,
      },
      {
        id: 'anniversary',
        title: 'First Anniversary',
        description: '365 days in your Couplegram space',
        icon: '🏆',
        unlocked: streak >= 365,
        progressText: `${Math.min(365, streak)}/365`,
      },
    ];
  }, [couple, memories.length]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedMonth = bdayMonth ? Number(bdayMonth) : 0;
      const maxDays = parsedMonth ? daysInMonth(parsedMonth, bdayYear ? Number(bdayYear) : undefined) : 31;
      const parsedDay = bdayDay ? Math.min(maxDays, Math.max(1, Number(bdayDay))) : 0;
      const rawYear = bdayYear.trim() ? Number(bdayYear.trim()) : 0;
      const parsedYear = rawYear >= 1900 && rawYear <= 2100 ? rawYear : 0;
      const formattedBday =
        parsedMonth && parsedDay
          ? formatBirthdayInputString(parsedMonth, parsedDay, parsedYear || undefined)
          : '';

      await updateUserProfile(
        profile.uid,
        {
          displayName,
          nickname,
          birthday: formattedBday,
          birthdayMonth: parsedMonth,
          birthdayDay: parsedDay,
          birthdayYear: parsedYear,
          birthdayLabel: birthdayLabel.trim(),
          country,
          shareLocation,
          notificationPrefs: notifPrefs,
          privacyPrefs: {
            shareLocation,
            showOnlineStatus: true,
            disappearingDefault,
            allowReactions,
          },
        },
        couple,
      );
      if (couple) {
        await updateCoupleSettings(couple.coupleId, {
          coupleName: coupleName.trim() || couple.coupleName,
          relationshipDate: relDate,
          distanceKm: Math.max(0, Number(distanceKm) || 0),
        });
      }
      onToast('Profile & settings saved ❤️');
    } catch (err) {
      onToast('Could not save settings', toFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePlus = async () => {
    const next = !profile.isPlus;
    try {
      await updateUserProfile(profile.uid, { isPlus: next }, couple);
      if (couple) {
        await updateCoupleSettings(couple.coupleId, { isPlus: next });
      }
      onToast(next ? 'Welcome to Couplegram Plus ✨' : 'Switched to Couplegram Core');
    } catch (err) {
      onToast('Update failed', toFriendlyError(err));
    }
  };

  const handleUnpair = async () => {
    if (!couple) return;
    try {
      const savedDays = couple.streakCount || 1;
      await unpairCouple(profile.uid, couple.coupleId, couple, profile.savedStreaks);
      setConfirmUnpair(false);
      onToast(
        'You have unpaired from the shared space.',
        `Your 🔥 ${savedDays} day streak was saved if you re-pair later.`,
      );
    } catch (err) {
      onToast('Could not unpair', toFriendlyError(err));
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await deleteAccountData(profile.uid, couple?.coupleId);
      if (auth.currentUser) {
        await deleteUser(auth.currentUser);
      }
    } catch (err) {
      onToast(
        'Re-authentication needed',
        toFriendlyError(err, 'Please sign out and sign back in right before deleting your account.'),
      );
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple) return;
    try {
      await submitSafetyReport(couple.coupleId, profile.uid, reportReason, reportDetails);
      setReportDetails('');
      onToast('Safety report submitted', 'Our safety team logs and respects your privacy.');
    } catch (err) {
      onToast('Could not submit report', toFriendlyError(err));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 space-y-6">
      {/* Header Profile Summary */}
      <div className="glass-surface rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <AvatarBadge3D config={profile.avatarConfig} name={profile.displayName} size="xl" online />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{profile.displayName}</h1>
              {profile.isPlus && (
                <span className="text-xs font-semibold text-amber-300 inline-flex items-center gap-1">
                  <Crown className="w-3.5 h-3.5" /> Plus
                </span>
              )}
            </div>
            <p className="text-xs text-[#9e9aa8] mt-1">
              {couple ? `${couple.coupleName} · ${couple.streakCount || 1} Day Streak` : 'Not paired yet'}
              {' · '}
              <span className="text-amber-300 tabular-nums">{couple?.coins ?? profile.coins} Couple Coins</span>
              {couple?.userB && (
                <>
                  {' · '}
                  <span
                    className={
                      isSelfDisconnected || isPartnerDisconnected
                        ? 'text-[#f28da0]'
                        : partnerInRoom
                          ? 'text-emerald-400'
                          : partnerOnline
                            ? 'text-amber-300'
                            : 'text-[#9e9aa8]'
                    }
                  >
                    {isSelfDisconnected
                      ? 'Disconnected (Streak Saved)'
                      : isPartnerDisconnected
                        ? 'Partner Disconnected'
                        : partnerInRoom
                          ? 'Partner In Room'
                          : partnerOnline
                            ? 'Partner Online'
                            : 'Partner Offline'}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          {onOpenDiagnostics && (
            <button
              type="button"
              onClick={onOpenDiagnostics}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/8 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-2"
            >
              <Activity className="w-4 h-4 text-[#9d84d4]" />
              Connection Status
            </button>
          )}
          <button
            onClick={() => void signOut(auth)}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/8 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10 w-fit">
        {([
          ['overview', 'Account & Settings'],
          ['avatar', 'Edit Avatar'],
          ['journey', 'Our Journey & Badges'],
          ['plus', 'Couplegram Plus'],
          ['privacy', 'Privacy & Notifications'],
          ['safety', 'Safety & Unpair'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setSection(key)}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              section === key ? 'bg-[#d95f76] text-white' : 'text-[#9e9aa8] hover:text-[#f5f2eb]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW / ACCOUNT */}
      {section === 'overview' && (
        <div className="space-y-6 max-w-3xl">
          {couple?.userB && partnerSnap?.birthdayMonth && partnerSnap?.birthdayDay && (
            <BirthdayCountdownWidget
              partner={partnerSnap}
              partnerName={partnerName}
              savedWishCount={partnerSavedWishesCount}
              variant="card"
              onOpenWishlist={onOpenWishlist}
            />
          )}

          <form onSubmit={handleSaveProfile} className="glass-surface rounded-3xl p-6 sm:p-8 space-y-5">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#f28da0]" />
              Profile &amp; Couple Details
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs text-[#9e9aa8]">Display Name</span>
                <input
                  type="text"
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs text-[#9e9aa8]">Nickname</span>
                <input
                  type="text"
                  maxLength={40}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs text-[#9e9aa8]">Country / City</span>
                <input
                  type="text"
                  maxLength={80}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
              </label>
              <div className="space-y-1.5">
                <span className="text-xs text-[#9e9aa8] flex items-center justify-between gap-2">
                  <span>Birthday Name Shown to Partner</span>
                  <span className="text-[10px] text-[#9e9aa8]">Optional</span>
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={birthdayLabel}
                  onChange={(e) => setBirthdayLabel(e.target.value)}
                  placeholder="e.g. My Love, Baby, Princess…"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {BIRTHDAY_LABEL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBirthdayLabel(preset)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] border transition-colors ${
                        birthdayLabel === preset
                          ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                          : 'bg-white/5 border-white/10 text-[#9e9aa8] hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Birthday Month / Day / Optional Private Year */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#f5f2eb]">
                  🎂 Your Birthday (powers subtle partner countdown)
                </span>
                <span className="text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                  🔒 Birth year stays private
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <select
                  value={bdayMonth}
                  onChange={(e) => setBdayMonth(e.target.value)}
                  aria-label="Birthday Month"
                  className="min-h-[42px] px-3 rounded-xl bg-[#0d0d14] border border-white/10 text-xs text-[#f5f2eb]"
                >
                  <option value="">Month</option>
                  {MONTH_NAMES_LONG.map((mName, idx) => (
                    <option key={mName} value={String(idx + 1)}>
                      {mName}
                    </option>
                  ))}
                </select>
                <select
                  value={bdayDay}
                  onChange={(e) => setBdayDay(e.target.value)}
                  aria-label="Birthday Day"
                  className="min-h-[42px] px-3 rounded-xl bg-[#0d0d14] border border-white/10 text-xs text-[#f5f2eb]"
                >
                  <option value="">Day</option>
                  {Array.from(
                    {
                      length: bdayMonth
                        ? daysInMonth(
                            Number(bdayMonth),
                            bdayYear ? Number(bdayYear) : undefined,
                          )
                        : 31,
                    },
                    (_, i) => i + 1,
                  ).map((d) => (
                    <option key={d} value={String(d)}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  value={bdayYear}
                  onChange={(e) => setBdayYear(e.target.value)}
                  placeholder="Year (optional)"
                  aria-label="Birth Year (optional and private)"
                  className="min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs text-[#f5f2eb]"
                />
              </div>
            </div>

          {couple && (
            <div className="grid sm:grid-cols-3 gap-4 pt-3 border-t border-white/10">
              <label className="space-y-1.5">
                <span className="text-xs text-[#9e9aa8]">Couple Space Name</span>
                <input
                  type="text"
                  maxLength={80}
                  value={coupleName}
                  onChange={(e) => setCoupleName(e.target.value)}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs text-[#9e9aa8]">Anniversary / Start Date</span>
                <input
                  type="date"
                  value={relDate}
                  onChange={(e) => setRelDate(e.target.value)}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs text-[#9e9aa8]">Long-Distance Gap (km)</span>
                <input
                  type="number"
                  min={0}
                  max={25000}
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                />
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] px-6 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-sm font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Profile'}
          </button>
        </form>
        </div>
      )}

      {/* 2. AVATAR CUSTOMIZER */}
      {section === 'avatar' && (
        <AvatarEditor
          profile={profile}
          couple={couple}
          mode="inline"
          title="Edit My Avatar"
          onToast={onToast}
        />
      )}

      {/* 3. OUR JOURNEY & COLLECTIBLE ACHIEVEMENTS */}
      {section === 'journey' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Streak', value: `${couple?.streakCount || 1} days` },
              { label: 'Games Played', value: String(couple?.stats?.gamesPlayed || 0) },
              { label: 'Questions Answered', value: String(couple?.stats?.questionsAnswered || 0) },
              { label: 'Memories Created', value: String(memories.length) },
              { label: 'Watch Sessions', value: String(couple?.stats?.watchSessions || 0) },
              { label: 'Date Nights', value: String(couple?.stats?.dateNights || 0) },
              { label: 'Voice/Video Calls', value: String(couple?.stats?.callsCount || 0) },
              { label: 'Couple Coins', value: String(couple?.coins ?? profile.coins) },
            ].map((stat) => (
              <div key={stat.label} className="glass-surface rounded-2xl p-4">
                <p className="text-xs text-[#9e9aa8]">{stat.label}</p>
                <p className="text-2xl font-semibold font-mono-tabular mt-1">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="glass-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-300" />
              Collectible Couple Milestones
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {achievements.map((b) => (
                <div
                  key={b.id}
                  className={`rounded-2xl p-4 border transition-all ${
                    b.unlocked
                      ? 'bg-[#d95f76]/12 border-[#d95f76]/35'
                      : 'bg-white/[0.03] border-white/5 opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-2xl">{b.icon}</span>
                    <span className="text-[11px] font-mono-tabular text-[#9e9aa8]">
                      {b.progressText}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold mt-3">{b.title}</h3>
                  <p className="text-xs text-[#9e9aa8] mt-1">{b.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. COUPLEGRAM PLUS */}
      {section === 'plus' && (
        <div className="glass-surface rounded-3xl p-6 sm:p-8 max-w-2xl space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
                <Crown className="w-4 h-4" />
                Couplegram Plus
              </p>
              <h2 className="text-2xl font-semibold mt-1">
                Elevate your private world
              </h2>
              <p className="text-sm text-[#9e9aa8] mt-1">
                Free users always keep full calls, chat, daily questions, and core games. Plus unlocks extra worlds and custom touches.
              </p>
            </div>
          </div>

          <ul className="grid sm:grid-cols-2 gap-3 text-sm text-[#dcd6cb]">
            {[
              'Galaxy, Beach, Forest & Winter Eve 3D themes',
              'AI Date Night Planner & custom prompts',
              'Unlimited Scheduled Love Notes',
              'Premium 3D virtual gift animations',
              'Expanded shared gallery storage',
              'Deep Our Journey insights',
            ].map((feat) => (
              <li key={feat} className="rounded-2xl bg-white/[0.04] p-3.5 text-xs">
                ✦ {feat}
              </li>
            ))}
          </ul>

          <button
            onClick={handleTogglePlus}
            className="min-h-[48px] px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#07070b] font-semibold text-sm transition-colors"
          >
            {profile.isPlus ? 'Couplegram Plus Active (Switch to Core)' : 'Activate Couplegram Plus Preview ✨'}
          </button>
        </div>
      )}

      {/* 5. PRIVACY & NOTIFICATIONS */}
      {section === 'privacy' && (
        <div className="glass-surface rounded-3xl p-6 sm:p-8 max-w-3xl space-y-6">
          <div className="space-y-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              Privacy Controls
            </h2>
            <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.03] cursor-pointer">
              <div>
                <p className="text-sm font-medium flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#f28da0]" />
                  Share Long-Distance Distance Display
                </p>
                <p className="text-xs text-[#9e9aa8]">
                  Only shows approximate km distance inside Our Space when enabled. Never tracks live GPS.
                </p>
              </div>
              <input
                type="checkbox"
                checked={shareLocation}
                onChange={(e) => setShareLocation(e.target.checked)}
                className="w-5 h-5 accent-[#d95f76]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.03] cursor-pointer">
              <div>
                <p className="text-sm font-medium">Live Animated Reactions</p>
                <p className="text-xs text-[#9e9aa8]">
                  Show floating emoji &amp; heart animations inside the Couple Room.
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowReactions}
                onChange={(e) => setAllowReactions(e.target.checked)}
                className="w-5 h-5 accent-[#d95f76]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.03] cursor-pointer">
              <div>
                <p className="text-sm font-medium">Disappearing Messages by Default</p>
                <p className="text-xs text-[#9e9aa8]">
                  New chat messages sent by you auto-hide after viewing when toggled.
                </p>
              </div>
              <input
                type="checkbox"
                checked={disappearingDefault}
                onChange={(e) => setDisappearingDefault(e.target.checked)}
                className="w-5 h-5 accent-[#d95f76]"
              />
            </label>
          </div>

          <div className="space-y-3 pt-4 border-t border-white/10">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#9d84d4]" />
              Notification Preferences
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {([
                ['partnerOnline', 'Partner came online'],
                ['newMessage', 'New room message'],
                ['dailyQuestion', 'Daily couple question'],
                ['dateReminder', 'Date Night reminder'],
                ['loveNote', 'Scheduled love note unlocked'],
                ['missYouNudge', '"Someone misses you ❤️" nudges'],
                ['wishlistAlert', 'Partner added a new wish'],
                ['birthdayReminder', 'Partner birthday milestone reminders'],
              ] as const).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/[0.03] cursor-pointer text-xs"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={notifPrefs[key]}
                    onChange={(e) =>
                      setNotifPrefs({ ...notifPrefs, [key]: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#d95f76]"
                  />
                </label>
              ))}
            </div>
          </div>

          <button
            onClick={handleSaveProfile}
            className="min-h-[46px] px-6 rounded-2xl bg-[#d95f76] text-white text-sm font-semibold"
          >
            Save Privacy &amp; Notification Settings
          </button>
        </div>
      )}

      {/* 6. SAFETY, UNPAIR & DELETE ACCOUNT */}
      {section === 'safety' && (
        <div className="grid lg:grid-cols-2 gap-6 max-w-5xl">
          {/* Report / Block */}
          <form onSubmit={handleReport} className="glass-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300" />
              Safety &amp; Report Center
            </h2>
            <p className="text-xs text-[#9e9aa8]">
              You are always in control. Video calls are peer-to-peer and never recorded by default. You can report an issue or unpair anytime.
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#111118] border border-white/10 text-sm"
            >
              <option value="Harassment or unwanted behavior">Harassment or unwanted behavior</option>
              <option value="Privacy concern">Privacy concern</option>
              <option value="Technical abuse">Technical abuse</option>
            </select>
            <textarea
              rows={3}
              maxLength={1000}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Optional details…"
              className="w-full px-4 py-3 rounded-2xl bg-white/5 border border-white/10 text-sm"
            />
            <button
              type="submit"
              disabled={!couple}
              className="min-h-[44px] px-5 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold disabled:opacity-40"
            >
              Submit Safety Report
            </button>
          </form>

          {/* Disconnect / Reconnect & Unpair & Delete */}
          <div className="glass-surface rounded-3xl p-6 space-y-5">
            {couple?.userB && (
              <div className="space-y-2.5 pb-4 border-b border-white/10">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  {isSelfDisconnected ? (
                    <Link2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Unlink className="w-4 h-4 text-[#f28da0]" />
                  )}
                  {isSelfDisconnected ? 'Reconnect With Partner' : 'Disconnect Live (Keep Streak)'}
                </h2>
                <p className="text-xs text-[#9e9aa8] leading-relaxed">
                  {isSelfDisconnected
                    ? `You are currently disconnected. Your 🔥 ${couple.streakCount || 1} day streak, memories, and room are safe—reconnect anytime.`
                    : `Step out of live rooms, calls, and partner presence whenever you want. Your 🔥 ${couple.streakCount || 1} day streak stays preserved and you can reconnect in one tap.`}
                </p>
                {isSelfDisconnected && onReconnectPartner ? (
                  <button
                    type="button"
                    onClick={onReconnectPartner}
                    className="min-h-[44px] px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-[#07070b] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Connect Back Now ❤️
                  </button>
                ) : onDisconnectPartner ? (
                  <button
                    type="button"
                    onClick={onDisconnectPartner}
                    className="min-h-[44px] px-4 rounded-2xl bg-white/10 hover:bg-white/15 text-[#f5f2eb] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Unlink className="w-3.5 h-3.5 text-[#f28da0]" />
                    Disconnect Now (Maintain Streak)
                  </button>
                ) : null}
              </div>
            )}

            <div className="space-y-2">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <UserX className="w-4 h-4 text-[#f28da0]" />
                Unpair Couple
              </h2>
              <p className="text-xs text-[#9e9aa8] leading-relaxed">
                Unpairing returns both accounts to the pairing screen. Your current 🔥 {couple?.streakCount || 1} day streak is saved and automatically restores if you re-pair with the same partner later.
              </p>
              {couple && (
                !confirmUnpair ? (
                  <button
                    onClick={() => setConfirmUnpair(true)}
                    className="min-h-[44px] px-4 rounded-2xl bg-[#d95f76]/15 hover:bg-[#d95f76]/25 text-[#f28da0] text-xs font-semibold"
                  >
                    Unpair From Couple
                  </button>
                ) : (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      onClick={handleUnpair}
                      className="min-h-[44px] px-4 rounded-2xl bg-[#d95f76] text-white text-xs font-semibold"
                    >
                      Confirm Unpair (Saves Streak)
                    </button>
                    <button
                      onClick={() => setConfirmUnpair(false)}
                      className="min-h-[44px] px-4 rounded-2xl bg-white/10 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                )
              )}
            </div>

            <div className="pt-4 border-t border-white/10 space-y-2">
              <h2 className="text-lg font-semibold flex items-center gap-2 text-red-300">
                <Trash2 className="w-4 h-4" />
                Delete Account
              </h2>
              <p className="text-xs text-[#9e9aa8]">
                Permanently deletes your profile document and removes your Couplegram authentication account.
              </p>
              {!confirmDelete ? (
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[44px] px-4 rounded-2xl bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-semibold"
                >
                  Delete My Account
                </button>
              ) : (
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    onClick={handleDeleteAccount}
                    className="min-h-[44px] px-4 rounded-2xl bg-red-600 text-white text-xs font-semibold"
                  >
                    Yes, Permanently Delete
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] px-4 rounded-2xl bg-white/10 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
