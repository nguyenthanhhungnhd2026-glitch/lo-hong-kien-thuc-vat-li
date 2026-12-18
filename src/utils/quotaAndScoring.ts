export const MAX_DAILY_QUOTA = 6;
const QUOTA_STORAGE_KEY = 'physics_repair_daily_quota_v1';

interface QuotaRecord {
  date: string;
  count: number;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyQuotaUsage(): { used: number; remaining: number; limit: number } {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as QuotaRecord;
      if (parsed.date === today && typeof parsed.count === 'number') {
        const used = Math.max(0, parsed.count);
        return {
          used,
          remaining: Math.max(0, MAX_DAILY_QUOTA - used),
          limit: MAX_DAILY_QUOTA,
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { used: 0, remaining: MAX_DAILY_QUOTA, limit: MAX_DAILY_QUOTA };
}

export function incrementDailyQuota(): { used: number; remaining: number; limit: number } {
  const today = getTodayKey();
  const current = getDailyQuotaUsage();
  const nextUsed = current.used + 1;
  try {
    localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify({ date: today, count: nextUsed }));
  } catch {
    // Ignore storage errors
  }
  return {
    used: nextUsed,
    remaining: Math.max(0, MAX_DAILY_QUOTA - nextUsed),
    limit: MAX_DAILY_QUOTA,
  };
}

export function normalizeNumericString(raw: string): number | null {
  if (!raw) return null;
  // Convert Vietnamese comma decimal to dot, strip whitespace and common non-numeric unit chars
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/[^0-9eE.+-]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function compareNumericAnswer(userRaw: string, expectedRaw: string): boolean {
  const userNum = normalizeNumericString(userRaw);
  const expNum = normalizeNumericString(expectedRaw);
  if (userNum === null || expNum === null) return false;
  if (expNum === 0) return Math.abs(userNum) < 1e-6;
  const absDiff = Math.abs(userNum - expNum);
  const relDiff = absDiff / Math.abs(expNum);
  return absDiff <= 0.015 || relDiff <= 0.02;
}
