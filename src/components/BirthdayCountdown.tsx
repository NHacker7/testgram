import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Cake, ChevronDown, ChevronUp, Gift, Heart, Sparkles } from 'lucide-react';
import {
  formatBirthdayShort,
  getNextBirthdayCountdown,
  getPartnerBirthdayDisplayName,
  parseBirthdayParts,
} from '../utils/birthdayUtils';
import type { PartnerSnapshot } from '../types/couplegram';

export interface BirthdayCountdownProps {
  partner?: (PartnerSnapshot & { birthday?: string; birthdayYear?: number }) | null;
  partnerName: string;
  savedWishCount?: number;
  variant?: 'corner' | 'card';
  onOpenWishlist?: () => void;
}

export const BirthdayCountdown: React.FC<BirthdayCountdownProps> = ({
  partner,
  partnerName,
  savedWishCount = 0,
  variant = 'corner',
  onOpenWishlist,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Parse from structured fields or birthday string locally without any Firestore writes
  const { month, day } = useMemo(() => parseBirthdayParts(partner), [
    partner?.birthday,
    partner?.birthdayMonth,
    partner?.birthdayDay,
    partner?.birthdayYear,
  ]);

  const hasBirthday = Boolean(month && day && month >= 1 && month <= 12 && day >= 1 && day <= 31);

  useEffect(() => {
    if (!hasBirthday) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasBirthday]);

  // Automatically rolls forward to next year's birthday once this year's date passes
  const countdown = useMemo(() => {
    if (!hasBirthday || !month || !day) return null;
    return getNextBirthdayCountdown(month, day, nowMs);
  }, [hasBirthday, month, day, nowMs]);

  if (!countdown || !month || !day) return null;

  const displayName = getPartnerBirthdayDisplayName(partner, partnerName);
  const dateLabel = formatBirthdayShort(month, day);

  if (variant === 'card') {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border p-4 transition-all ${
          countdown.isToday
            ? 'bg-gradient-to-br from-[#d95f76]/22 via-[#15121d] to-[#9d84d4]/20 border-[#f28da0]/50 shadow-[0_0_28px_rgba(217,95,118,0.25)]'
            : 'bg-white/[0.04] border-white/10'
        }`}
      >
        {countdown.isToday && !prefersReducedMotion && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {['🎂', '✨', '❤️', '🎉'].map((em, idx) => (
              <motion.span
                key={em}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: [0, 0.85, 0], y: [-4, -36] }}
                transition={{ duration: 2.6, repeat: Infinity, delay: idx * 0.55 }}
                style={{ left: `${18 + idx * 22}%`, bottom: '6px' }}
                className="absolute text-sm select-none"
              >
                {em}
              </motion.span>
            ))}
          </div>
        )}

        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-[#f28da0] font-medium flex items-center gap-1.5">
              <Cake className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{displayName}&apos;s birthday</span>
              <span className="text-[#9e9aa8] font-normal">· {dateLabel}</span>
            </p>
            {countdown.isToday ? (
              <p className="text-base font-bold text-[#f5f2eb] flex items-center gap-1.5">
                <span>🎂 Happy Birthday ❤️</span>
              </p>
            ) : (
              <p className="text-lg font-bold font-mono-tabular text-[#f5f2eb]">
                {countdown.days}d{' '}
                <span className="text-sm font-semibold text-[#cfc9d8]">
                  {String(countdown.hours).padStart(2, '0')}h{' '}
                  {String(countdown.minutes).padStart(2, '0')}m{' '}
                  {String(countdown.seconds).padStart(2, '0')}s
                </span>
              </p>
            )}
          </div>

          {onOpenWishlist && (
            <button
              type="button"
              onClick={onOpenWishlist}
              className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-[#f5f2eb] inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <Gift className="w-3.5 h-3.5 text-[#f28da0]" />
              {savedWishCount > 0 ? `${savedWishCount} Ideas` : 'Wishlist'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Subtle floating corner pill / expandable mini widget for Couple Room
  return (
    <div className="pointer-events-auto flex flex-col items-end">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={`min-h-[36px] px-3 py-1.5 rounded-2xl border text-[11px] font-medium inline-flex items-center gap-2 shadow-lg transition-all ${
          countdown.isToday
            ? 'bg-[#211320]/95 border-[#f28da0]/60 text-[#f5f2eb] shadow-[0_0_24px_rgba(217,95,118,0.35)]'
            : 'bg-[#0d0d14]/90 hover:bg-[#151522] border-white/12 text-[#dcd6cb]'
        }`}
        aria-expanded={expanded}
        aria-label={`${displayName}'s birthday countdown`}
      >
        <span className="text-sm leading-none">🎂</span>
        {countdown.isToday ? (
          <span className="font-semibold text-[#f28da0] whitespace-nowrap">
            Happy Birthday ❤️
          </span>
        ) : (
          <span className="whitespace-nowrap">
            <span className="text-[#f5f2eb] font-semibold">{displayName}</span>
            <span className="text-[#9e9aa8] mx-1">·</span>
            <span className="font-mono-tabular text-[#f28da0] font-semibold">
              {countdown.totalDaysUntil === 1 ? 'Tomorrow' : `${countdown.totalDaysUntil}d left`}
            </span>
          </span>
        )}
        {expanded ? (
          <ChevronUp className="w-3 h-3 text-[#9e9aa8]" />
        ) : (
          <ChevronDown className="w-3 h-3 text-[#9e9aa8]" />
        )}
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className={`mt-1.5 w-64 rounded-2xl border p-3.5 shadow-2xl space-y-2.5 relative overflow-hidden ${
              countdown.isToday
                ? 'bg-[#19101a]/95 border-[#f28da0]/50'
                : 'bg-[#111118]/95 border-white/15'
            }`}
          >
            {countdown.isToday && !prefersReducedMotion && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {['✨', '❤️', '🎉'].map((em, idx) => (
                  <motion.span
                    key={em}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: [0, 0.9, 0], y: [-2, -26] }}
                    transition={{ duration: 2.4, repeat: Infinity, delay: idx * 0.65 }}
                    style={{ left: `${20 + idx * 28}%`, bottom: '6px' }}
                    className="absolute text-xs select-none"
                  >
                    {em}
                  </motion.span>
                ))}
              </div>
            )}

            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#f5f2eb] truncate flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#f28da0] shrink-0" />
                  {displayName}&apos;s birthday
                </p>
                <p className="text-[11px] text-[#9e9aa8] mt-0.5">{dateLabel}</p>
              </div>
              <Heart className="w-3.5 h-3.5 text-[#d95f76] fill-current shrink-0" />
            </div>

            {countdown.isToday ? (
              <div className="relative z-10 rounded-xl bg-[#d95f76]/20 border border-[#d95f76]/35 px-3 py-2 text-center">
                <p className="text-xs font-bold text-[#f5f2eb]">🎂 Happy Birthday ❤️</p>
                <p className="text-[10px] text-[#f28da0] mt-0.5">
                  Celebrate together in your room
                </p>
              </div>
            ) : (
              <div className="relative z-10 grid grid-cols-4 gap-1.5 text-center">
                {[
                  { val: countdown.days, unit: 'd' },
                  { val: countdown.hours, unit: 'h' },
                  { val: countdown.minutes, unit: 'm' },
                  { val: countdown.seconds, unit: 's' },
                ].map((cell) => (
                  <div
                    key={cell.unit}
                    className="rounded-xl bg-white/[0.05] border border-white/8 py-1.5"
                  >
                    <div className="text-sm font-bold font-mono-tabular text-[#f5f2eb] leading-none">
                      {String(cell.val).padStart(2, '0')}
                    </div>
                    <div className="text-[9px] text-[#9e9aa8] mt-0.5 uppercase">{cell.unit}</div>
                  </div>
                ))}
              </div>
            )}

            {onOpenWishlist && (
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenWishlist();
                }}
                className="relative z-10 w-full min-h-[34px] rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-[#f5f2eb] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Gift className="w-3.5 h-3.5 text-[#f28da0]" />
                {savedWishCount > 0
                  ? `View ${savedWishCount} Saved Gift Ideas`
                  : `Open ${partnerName}'s Wishlist`}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default BirthdayCountdown;
