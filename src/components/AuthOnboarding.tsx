import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowRight,
  Check,
  Copy,
  Heart,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { auth, googleProvider, toFriendlyError } from '../services/firebase';
import {
  createCoupleWithInvite,
  ensureUserProfile,
  joinCoupleByCode,
  updateUserProfile,
} from '../services/coupleService';
import { AvatarBadge3D } from './three/AvatarBadge3D';
import { AvatarEditor } from './AvatarEditor';
import {
  daysInMonth,
  formatBirthdayInputString,
  MONTH_NAMES_LONG,
  parseBirthdayParts,
} from '../utils/birthdayUtils';
import type { UserProfile } from '../types/couplegram';

interface AuthOnboardingProps {
  firebaseUser: import('firebase/auth').User | null;
  profile: UserProfile | null;
  initialInviteCode?: string;
  initialGeneratedCode?: string;
  onInviteCreated?: (code: string) => void;
  onEnterSpaceWaiting?: () => void;
  onPairedSuccess: (message: string, coupleId?: string) => void;
  onSkipSolo?: () => void;
}

const SLIDES = [
  {
    title: 'Welcome to Couplegram',
    subtitle: 'Your private place to spend time together.',
    body: 'Designed exclusively for two — a quiet midnight world where distance feels smaller.',
    accent: 'Together, even when you are apart.',
  },
  {
    title: 'A private place for two.',
    subtitle: 'Invite-only rooms with strict privacy.',
    body: 'No public feeds, no strangers, no noise. Only your shared room, memories, and voice.',
    accent: 'Protected by private couple isolation.',
  },
  {
    title: 'Watch. Play. Talk. Create memories.',
    subtitle: 'Everything to answer "What should we do together?"',
    body: 'Cozy 3D lounge, synced movies and music, two-player games, daily questions, and virtual date nights.',
    accent: 'Built for late-night talks and rainy weekends.',
  },
];

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({
  firebaseUser,
  profile,
  initialInviteCode = '',
  initialGeneratedCode = '',
  onInviteCreated,
  onEnterSpaceWaiting,
  onPairedSuccess,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [nickname, setNickname] = useState(profile?.nickname || '');
  const [country, setCountry] = useState(profile?.country || '');
  const [relationshipStatus, setRelationshipStatus] = useState(
    profile?.relationshipStatus || 'In a Relationship',
  );
  const [coupleName, setCoupleName] = useState('Our Cozy Space');
  const [relationshipDate, setRelationshipDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [pairTab, setPairTab] = useState<'create' | 'join'>(
    initialInviteCode ? 'join' : 'create',
  );
  const [joinCode, setJoinCode] = useState(initialInviteCode);
  const [generatedCode, setGeneratedCode] = useState(initialGeneratedCode);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [connectedCelebration, setConnectedCelebration] = useState('');
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
  const initialBday = parseBirthdayParts(profile);
  const [bdayMonth, setBdayMonth] = useState(initialBday.month ? String(initialBday.month) : '');
  const [bdayDay, setBdayDay] = useState(initialBday.day ? String(initialBday.day) : '');
  const [bdayYear, setBdayYear] = useState(initialBday.year ? String(initialBday.year) : '');

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfile(cred.user);
    } catch (err) {
      setErrorMsg(toFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      if (authMode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfoMsg('Password reset link sent to your email.');
        setLoading(false);
        return;
      }
      if (authMode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
        }
        await ensureUserProfile(cred.user, {
          displayName: displayName.trim() || 'Partner',
          nickname: nickname.trim(),
          country: country.trim(),
          relationshipStatus,
        });
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await ensureUserProfile(cred.user);
      }
    } catch (err) {
      setErrorMsg(toFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCouple = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const m = bdayMonth ? Number(bdayMonth) : 0;
      const d = bdayDay ? Number(bdayDay) : 0;
      const yRaw = bdayYear.trim() ? Number(bdayYear.trim()) : 0;
      const y = yRaw >= 1900 && yRaw <= 2100 ? yRaw : 0;
      const hasBday = m >= 1 && m <= 12 && d >= 1 && d <= 31;

      if ((displayName.trim() && displayName.trim() !== profile.displayName) || hasBday) {
        await updateUserProfile(profile.uid, {
          displayName: displayName.trim() || profile.displayName,
          nickname: nickname.trim(),
          country: country.trim(),
          relationshipStatus,
          ...(hasBday
            ? {
                birthday: formatBirthdayInputString(m, d, y || undefined),
                birthdayMonth: m,
                birthdayDay: d,
                ...(y ? { birthdayYear: y } : {}),
              }
            : {}),
        });
      }
      const res = await createCoupleWithInvite(
        {
          ...profile,
          displayName: displayName.trim() || profile.displayName,
          ...(hasBday ? { birthdayMonth: m, birthdayDay: d } : {}),
        },
        coupleName.trim() || 'Our Private Space',
        relationshipDate,
      );
      setGeneratedCode(res.inviteCode);
      onInviteCreated?.(res.inviteCode);
    } catch (err) {
      setErrorMsg(toFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleJoinCouple = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const m = bdayMonth ? Number(bdayMonth) : 0;
      const d = bdayDay ? Number(bdayDay) : 0;
      const yRaw = bdayYear.trim() ? Number(bdayYear.trim()) : 0;
      const y = yRaw >= 1900 && yRaw <= 2100 ? yRaw : 0;
      const hasBday = m >= 1 && m <= 12 && d >= 1 && d <= 31;

      const updatedProfile = {
        ...profile,
        displayName: displayName.trim() || profile.displayName,
        ...(hasBday ? { birthdayMonth: m, birthdayDay: d } : {}),
      };
      if ((displayName.trim() && displayName.trim() !== profile.displayName) || hasBday) {
        await updateUserProfile(profile.uid, {
          displayName: displayName.trim() || profile.displayName,
          nickname: nickname.trim(),
          country: country.trim(),
          relationshipStatus,
          ...(hasBday
            ? {
                birthday: formatBirthdayInputString(m, d, y || undefined),
                birthdayMonth: m,
                birthdayDay: d,
                ...(y ? { birthdayYear: y } : {}),
              }
            : {}),
        });
      }
      const res = await joinCoupleByCode(updatedProfile, joinCode);
      const msg = `You're connected with ${res.creatorName} ❤️`;
      setConnectedCelebration(msg);
      onPairedSuccess(msg, res.coupleId);
    } catch (err) {
      setErrorMsg(toFriendlyError(err, err instanceof Error ? err.message : undefined));
    } finally {
      setLoading(false);
    }
  };

  const inviteLink = generatedCode
    ? `${window.location.origin}/?invite=${generatedCode}`
    : '';

  const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="min-h-screen bg-[#07070b] text-[#f5f2eb] relative overflow-hidden flex items-center justify-center p-4 sm:p-8">
      {/* Subtle midnight ambient glow */}
      <div
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          background:
            'radial-gradient(circle at 20% 20%, rgba(217, 95, 118, 0.16), transparent 45%), radial-gradient(circle at 80% 75%, rgba(157, 132, 212, 0.14), transparent 48%)',
        }}
      />

      <div className="relative z-10 w-full max-w-5xl grid lg:grid-cols-2 gap-8 items-stretch">
        {/* Left Editorial / Onboarding Story Column */}
        <div className="glass-surface rounded-3xl p-7 sm:p-10 flex flex-col justify-between relative overflow-hidden min-h-[380px]">
          <img
            src="/src/assets/images/couplegram_hero_room_night_1795890809728.jpg"
            alt="Couplegram cozy apartment at night"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07070b] via-[#07070b]/75 to-[#07070b]/55" />

          <div className="relative z-10 flex items-center justify-between">
            <span className="text-lg font-semibold tracking-tight text-[#f5f2eb]">
              Couplegram
            </span>
            <span className="text-xs text-[#9e9aa8] tabular-nums">
              0{slideIdx + 1} / 03
            </span>
          </div>

          <div className="relative z-10 my-auto py-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={slideIdx}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.22 }}
                className="space-y-4"
              >
                <p className="text-xs font-medium text-[#f28da0]">
                  {SLIDES[slideIdx].accent}
                </p>
                <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-balance">
                  {SLIDES[slideIdx].title}
                </h1>
                <p className="text-base text-[#dcd6cb] font-medium">
                  {SLIDES[slideIdx].subtitle}
                </p>
                <p className="text-sm text-[#9e9aa8] leading-relaxed max-w-md">
                  {SLIDES[slideIdx].body}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="relative z-10 flex items-center justify-between pt-4 border-t border-white/10">
            <div className="flex items-center gap-2">
              {SLIDES.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setSlideIdx(i)}
                  aria-label={`Onboarding slide ${i + 1}`}
                  className={`h-2 rounded-full transition-all min-h-[10px] ${
                    slideIdx === i ? 'w-7 bg-[#d95f76]' : 'w-2 bg-white/25 hover:bg-white/40'
                  }`}
                />
              ))}
            </div>
            <button
              onClick={() => setSlideIdx((s) => (s + 1) % SLIDES.length)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#f5f2eb] hover:text-[#f28da0] transition-colors min-h-[44px] px-2"
            >
              Next story
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Interactive Auth / Pairing Card */}
        <div className="glass-surface rounded-3xl p-7 sm:p-10 flex flex-col justify-center">
          {connectedCelebration ? (
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-center space-y-5 py-10"
            >
              <div className="w-16 h-16 rounded-full bg-[#d95f76]/20 text-[#f28da0] flex items-center justify-center mx-auto">
                <Heart className="w-8 h-8 fill-current" />
              </div>
              <h2 className="text-2xl font-semibold">{connectedCelebration}</h2>
              <p className="text-sm text-[#9e9aa8]">
                Entering your private virtual room…
              </p>
            </motion.div>
          ) : !firebaseUser ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-2xl font-semibold tracking-tight">
                  {authMode === 'signin'
                    ? 'Enter your private space'
                    : authMode === 'signup'
                      ? 'Create your Couplegram profile'
                      : 'Reset your password'}
                </h2>
                <p className="text-sm text-[#9e9aa8]">
                  Sign in securely to create or join your couple room.
                </p>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#f5f2eb] hover:bg-white text-[#07070b] font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4 text-[#d95f76]" />
                Continue with Google
              </button>

              <div className="flex items-center gap-3 text-xs text-[#9e9aa8]">
                <div className="h-px flex-1 bg-white/10" />
                <span>or with email</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              <form onSubmit={handleEmailAuth} className="space-y-3.5">
                {authMode === 'signup' && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      maxLength={60}
                      placeholder="Your name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] placeholder-[#9e9aa8] focus:outline-none focus:border-[#d95f76]"
                    />
                    <input
                      type="text"
                      maxLength={40}
                      placeholder="Pet name / nickname"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] placeholder-[#9e9aa8] focus:outline-none focus:border-[#d95f76]"
                    />
                  </div>
                )}

                <div className="relative">
                  <Mail className="w-4 h-4 text-[#9e9aa8] absolute left-4 top-3.5" />
                  <input
                    type="email"
                    required
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full min-h-[44px] pl-11 pr-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] placeholder-[#9e9aa8] focus:outline-none focus:border-[#d95f76]"
                  />
                </div>

                {authMode !== 'reset' && (
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#9e9aa8] absolute left-4 top-3.5" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Password (min 6 characters)"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[44px] pl-11 pr-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] placeholder-[#9e9aa8] focus:outline-none focus:border-[#d95f76]"
                    />
                  </div>
                )}

                {errorMsg && (
                  <p className="text-xs text-[#f28da0] bg-[#d95f76]/10 border border-[#d95f76]/25 rounded-xl p-3">
                    {errorMsg}
                  </p>
                )}
                {infoMsg && (
                  <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3">
                    {infoMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white font-semibold text-sm transition-colors disabled:opacity-60"
                >
                  {loading
                    ? 'Please wait…'
                    : authMode === 'signin'
                      ? 'Sign In'
                      : authMode === 'signup'
                        ? 'Create Account'
                        : 'Send Reset Link'}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9e9aa8]">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
                  }}
                  className="hover:text-[#f5f2eb] transition-colors py-2"
                >
                  {authMode === 'signin'
                    ? 'New here? Create an account'
                    : 'Already have an account? Sign in'}
                </button>
                {authMode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => setAuthMode('reset')}
                    className="hover:text-[#f5f2eb] transition-colors py-2"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Step 4: Create or Join Couple */
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <h2 className="text-2xl font-semibold tracking-tight">
                    Create your Couple
                  </h2>
                  <p className="text-sm text-[#9e9aa8]">
                    Pair with your partner using a private 6-digit invite code.
                  </p>
                </div>
                {profile && (
                  <button
                    type="button"
                    onClick={() => setAvatarEditorOpen(true)}
                    className="shrink-0 inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-[#f5f2eb] transition-colors"
                  >
                    <AvatarBadge3D config={profile.avatarConfig} name={profile.displayName} size="sm" />
                    <span className="hidden sm:inline">Customize My Avatar</span>
                    <span className="sm:hidden">Avatar</span>
                  </button>
                )}
              </div>

              {profile?.savedStreaks && Object.keys(profile.savedStreaks).length > 0 && (
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 px-4 py-3 text-xs text-emerald-200 space-y-1">
                  <p className="font-semibold text-emerald-300">
                    🔥 Saved Streak Preserved
                  </p>
                  <p className="text-[11px] text-[#dcd6cb]">
                    Re-pairing with{' '}
                    {Object.values(profile.savedStreaks)
                      .map((s) => `${s.partnerName} (${s.streakCount}d)`)
                      .join(', ')}{' '}
                    will automatically restore your streak.
                  </p>
                </div>
              )}

              {/* Segmented Pairing Switch */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setPairTab('create')}
                  className={`min-h-[44px] rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                    pairTab === 'create'
                      ? 'bg-[#d95f76] text-white'
                      : 'text-[#9e9aa8] hover:text-[#f5f2eb]'
                  }`}
                >
                  <Heart className="w-4 h-4" />
                  Create Couple
                </button>
                <button
                  type="button"
                  onClick={() => setPairTab('join')}
                  className={`min-h-[44px] rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                    pairTab === 'join'
                      ? 'bg-[#9d84d4] text-white'
                      : 'text-[#9e9aa8] hover:text-[#f5f2eb]'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  Join Couple
                </button>
              </div>

              {pairTab === 'create' ? (
                generatedCode ? (
                  <div className="space-y-5 bg-white/[0.03] border border-white/10 rounded-2xl p-6 text-center">
                    <p className="text-xs text-[#f28da0] font-medium">
                      Private Invite Ready
                    </p>
                    <div className="text-4xl font-semibold tracking-[0.28em] font-mono-tabular text-[#f5f2eb]">
                      {generatedCode}
                    </div>
                    <p className="text-xs text-[#9e9aa8]">
                      Share this 6-digit code or invite link with your partner. As soon as they join, both of you enter Our Space.
                    </p>
                    <div className="flex flex-wrap gap-2.5 justify-center">
                      <button
                        type="button"
                        onClick={() => copyText(generatedCode)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-2"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        Copy Code
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(inviteLink)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-2"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        Copy Invite Link
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (onEnterSpaceWaiting) {
                          onEnterSpaceWaiting();
                        } else {
                          onPairedSuccess('Your Couple Space is ready ❤️');
                        }
                      }}
                      className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white font-semibold text-sm transition-colors"
                    >
                      Enter Our Space While Waiting
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleCreateCouple} className="space-y-4">
                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className="block space-y-1.5">
                        <span className="text-xs text-[#9e9aa8]">Your Display Name</span>
                        <input
                          type="text"
                          required
                          maxLength={60}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="e.g. Maya"
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d95f76]"
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-xs text-[#9e9aa8]">Country / City</span>
                        <input
                          type="text"
                          maxLength={80}
                          value={country}
                          onChange={(e) => setCountry(e.target.value)}
                          placeholder="e.g. London"
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d95f76]"
                        />
                      </label>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className="block space-y-1.5">
                        <span className="text-xs text-[#9e9aa8]">Couple Space Name</span>
                        <input
                          type="text"
                          required
                          maxLength={80}
                          value={coupleName}
                          onChange={(e) => setCoupleName(e.target.value)}
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d95f76]"
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-xs text-[#9e9aa8]">Together Since</span>
                        <input
                          type="date"
                          value={relationshipDate}
                          onChange={(e) => setRelationshipDate(e.target.value)}
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d95f76]"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#9e9aa8]">Relationship Status</span>
                      <select
                        value={relationshipStatus}
                        onChange={(e) => setRelationshipStatus(e.target.value)}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#111118] border border-white/10 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d95f76]"
                      >
                        <option value="In a Relationship">In a Relationship</option>
                        <option value="Long Distance">Long Distance</option>
                        <option value="Engaged">Engaged</option>
                        <option value="Married">Married</option>
                      </select>
                    </label>

                    <div className="space-y-1.5">
                      <span className="text-xs text-[#9e9aa8] flex items-center justify-between">
                        <span>🎂 Your Birthday (Optional)</span>
                        <span className="text-[10px] text-emerald-300">Year stays private</span>
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          value={bdayMonth}
                          onChange={(e) => setBdayMonth(e.target.value)}
                          className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-white/10 text-xs text-[#f5f2eb]"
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
                          className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-white/10 text-xs text-[#f5f2eb]"
                        >
                          <option value="">Day</option>
                          {Array.from(
                            { length: bdayMonth ? daysInMonth(Number(bdayMonth)) : 31 },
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
                          placeholder="Year (opt.)"
                          className="min-h-[40px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs text-[#f5f2eb]"
                        />
                      </div>
                    </div>

                    {errorMsg && (
                      <p className="text-xs text-[#f28da0] bg-[#d95f76]/10 border border-[#d95f76]/25 rounded-xl p-3">
                        {errorMsg}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white font-semibold text-sm transition-colors disabled:opacity-60"
                    >
                      {loading ? 'Generating Invite…' : 'Generate 6-Digit Invite Code'}
                    </button>
                  </form>
                )
              ) : (
                <form onSubmit={handleJoinCouple} className="space-y-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#9e9aa8]">Your Display Name</span>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Liam"
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#9d84d4]"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#9e9aa8]">6-Digit Invite Code</span>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#9e9aa8] absolute left-4 top-3.5" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="w-full min-h-[48px] pl-11 pr-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-lg tracking-[0.3em] font-mono-tabular text-[#f5f2eb] focus:outline-none focus:border-[#9d84d4]"
                      />
                    </div>
                  </label>

                  <div className="space-y-1.5">
                    <span className="text-xs text-[#9e9aa8] flex items-center justify-between">
                      <span>🎂 Your Birthday (Optional)</span>
                      <span className="text-[10px] text-emerald-300">Year stays private</span>
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={bdayMonth}
                        onChange={(e) => setBdayMonth(e.target.value)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-white/10 text-xs text-[#f5f2eb]"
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
                        className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-white/10 text-xs text-[#f5f2eb]"
                      >
                        <option value="">Day</option>
                        {Array.from(
                          { length: bdayMonth ? daysInMonth(Number(bdayMonth)) : 31 },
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
                        placeholder="Year (opt.)"
                        className="min-h-[40px] px-3 rounded-xl bg-white/5 border border-white/10 text-xs text-[#f5f2eb]"
                      />
                    </div>
                  </div>

                  {errorMsg && (
                    <p className="text-xs text-[#f28da0] bg-[#d95f76]/10 border border-[#d95f76]/25 rounded-xl p-3">
                      {errorMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading || joinCode.length !== 6}
                    className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#9d84d4] hover:bg-[#ad96e0] text-white font-semibold text-sm transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Connecting…' : 'Connect With Partner ❤️'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {avatarEditorOpen && profile && (
        <AvatarEditor
          profile={profile}
          mode="modal"
          title="Customize My Avatar"
          onClose={() => setAvatarEditorOpen(false)}
          onToast={(t, s) => setInfoMsg(s ? `${t} — ${s}` : t)}
        />
      )}
    </div>
  );
};
