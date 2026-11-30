import type { PartnerSnapshot } from '../types/couplegram';

export const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const MONTH_NAMES_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const BIRTHDAY_LABEL_PRESETS = [
  'My Love',
  'Baby',
  'Princess',
  'King',
  'My Person',
] as const;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(month: number, year?: number): number {
  if (month === 2) {
    if (year && year > 0) return isLeapYear(year) ? 29 : 28;
    return 29;
  }
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export interface ParsedBirthday {
  month?: number;
  day?: number;
  year?: number;
  label?: string;
}

export function parseBirthdayParts(input?: {
  birthday?: string;
  birthdayMonth?: number;
  birthdayDay?: number;
  birthdayYear?: number;
  birthdayLabel?: string;
} | null): ParsedBirthday {
  if (!input) return {};

  let month =
    typeof input.birthdayMonth === 'number' &&
    input.birthdayMonth >= 1 &&
    input.birthdayMonth <= 12
      ? Math.floor(input.birthdayMonth)
      : undefined;
  let day =
    typeof input.birthdayDay === 'number' &&
    input.birthdayDay >= 1 &&
    input.birthdayDay <= 31
      ? Math.floor(input.birthdayDay)
      : undefined;
  let year =
    typeof input.birthdayYear === 'number' &&
    input.birthdayYear >= 1900 &&
    input.birthdayYear <= 2100
      ? Math.floor(input.birthdayYear)
      : undefined;

  if ((!month || !day) && typeof input.birthday === 'string' && input.birthday.trim()) {
    const raw = input.birthday.trim();
    // Matches YYYY-MM-DD or --MM-DD
    const fullMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const noYearMatch = raw.match(/^--(\d{1,2})-(\d{1,2})$/);
    if (fullMatch) {
      const y = Number(fullMatch[1]);
      const m = Number(fullMatch[2]);
      const d = Number(fullMatch[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        month = month ?? m;
        day = day ?? d;
        if (y >= 1900 && y <= 2100) year = year ?? y;
      }
    } else if (noYearMatch) {
      const m = Number(noYearMatch[1]);
      const d = Number(noYearMatch[2]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        month = month ?? m;
        day = day ?? d;
      }
    }
  }

  if (month && day) {
    day = Math.min(day, daysInMonth(month, year));
  }

  return {
    month,
    day,
    year,
    label: typeof input.birthdayLabel === 'string' ? input.birthdayLabel.trim() : undefined,
  };
}

export function formatBirthdayInputString(month?: number, day?: number, year?: number): string {
  if (!month || !day) return '';
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  if (year && year >= 1900 && year <= 2100) {
    return `${year}-${m}-${d}`;
  }
  return `--${m}-${d}`;
}

export function formatBirthdayShort(month?: number, day?: number): string {
  if (!month || !day || month < 1 || month > 12) return '';
  return `${day} ${MONTH_NAMES_SHORT[month - 1]}`;
}

export function formatBirthdayLong(month?: number, day?: number): string {
  if (!month || !day || month < 1 || month > 12) return '';
  return `${day} ${MONTH_NAMES_LONG[month - 1]}`;
}

export interface BirthdayCountdownResult {
  isToday: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalDaysUntil: number;
  targetYear: number;
}

function effectiveDayForYear(month: number, day: number, year: number): number {
  return Math.min(day, daysInMonth(month, year));
}

export function getNextBirthdayCountdown(
  month: number,
  day: number,
  nowMs = Date.now(),
): BirthdayCountdownResult {
  const now = new Date(nowMs);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDate = now.getDate();

  const todayEffDay = effectiveDayForYear(month, day, currentYear);
  if (currentMonth === month && currentDate === todayEffDay) {
    return {
      isToday: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalDaysUntil: 0,
      targetYear: currentYear,
    };
  }

  let targetYear = currentYear;
  if (
    currentMonth > month ||
    (currentMonth === month && currentDate > todayEffDay)
  ) {
    targetYear = currentYear + 1;
  }

  const targetDay = effectiveDayForYear(month, day, targetYear);
  const targetMidnight = new Date(targetYear, month - 1, targetDay, 0, 0, 0, 0);
  const todayMidnight = new Date(currentYear, now.getMonth(), currentDate, 0, 0, 0, 0);

  const diffMs = Math.max(0, targetMidnight.getTime() - now.getTime());
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const totalDaysUntil = Math.max(
    1,
    Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / 86400000),
  );

  return {
    isToday: false,
    days,
    hours,
    minutes,
    seconds,
    totalDaysUntil,
    targetYear,
  };
}

export function getPartnerBirthdayDisplayName(
  partner?: PartnerSnapshot | null,
  fallbackName = 'Partner',
): string {
  const custom = partner?.birthdayLabel?.trim();
  if (custom) return custom;
  const nick = partner?.nickname?.trim();
  if (nick) return nick;
  return partner?.displayName?.trim() || fallbackName;
}

export function formatRelativeTime(createdAtMs?: number): string {
  if (!createdAtMs) return 'Added recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - createdAtMs) / 1000));
  if (diffSec < 60) return 'Added just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Added ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Added ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Added yesterday';
  if (days < 30) return `Added ${days}d ago`;
  const months = Math.floor(days / 30);
  return `Added ${months}mo ago`;
}
