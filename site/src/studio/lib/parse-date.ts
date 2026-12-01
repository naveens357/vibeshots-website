// Reads the dates people type into the website forms ("12 Mangsir 2083",
// "Mangsir 12, 2083", "2083-08-12", "4 Dec 2026", "2026-12-04") and returns
// the AD date as "YYYY-MM-DD", or null when it is only a month or unreadable.
// Used by the Worker when a lead arrives and by the dashboard.
import { bsMonthLength, fromBs } from './bs';

// Spellings people use for BS months, in month order (0 = Baisakh).
const BS_NAMES = [
  ['baisakh', 'baishakh', 'baisak', 'vaisakh', 'vaishakh', 'besakh'],
  ['jestha', 'jeth', 'jeshtha', 'jyestha', 'jesth'],
  ['asar', 'asadh', 'ashadh', 'ashar', 'asaar', 'ashad'],
  ['shrawan', 'saun', 'sawan', 'srawan', 'shravan', 'sharwan'],
  ['bhadra', 'bhadau', 'bhadrapad', 'bhado'],
  ['asoj', 'ashoj', 'ashwin', 'aswin', 'ashwoj'],
  ['kartik', 'kattik', 'kartick'],
  ['mangsir', 'mangshir', 'marga', 'mansir', 'mangsheer'],
  ['poush', 'push', 'paush', 'pous', 'poosh'],
  ['magh', 'maagh'],
  ['falgun', 'phalgun', 'fagun', 'phagun', 'falgoon'],
  ['chaitra', 'chait', 'chaita', 'chaitr'],
];
const AD_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const bsMonth = (w: string) => BS_NAMES.findIndex((names) => names.includes(w));
const adMonth = (w: string) => (w.length >= 3 ? AD_NAMES.indexOf(w.slice(0, 3)) : -1);
const pad = (n: number) => String(n).padStart(2, '0');

function bsToAd(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 0 || month > 11 || day < 1) return null;
  try {
    if (day > bsMonthLength(year, month)) return null;
    return fromBs({ year, month, day });
  } catch {
    return null; // outside the converter's range
  }
}

function adIso(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 0 || month > 11 || day < 1) return null;
  const d = new Date(Date.UTC(year, month, day));
  if (d.getUTCMonth() !== month) return null;
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

/**
 * AD "YYYY-MM-DD" for a typed date. `cal` says which calendar the person
 * picked ('BS' or 'AD'); without it, years above 2050 are taken as BS.
 */
export function parseDateText(text: string | null | undefined, cal?: string | null): string | null {
  const s = (text || '').toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[,./]/g, ' ').trim();
  if (!s) return null;
  const isBs = (year: number) => (cal ? cal.toUpperCase() === 'BS' : year > 2050);

  // 2083-08-12 or 2026-12-04 (numbers only, year first)
  let m = s.match(/^(\d{4})[-\s](\d{1,2})[-\s](\d{1,2})$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    return isBs(y) ? bsToAd(y, mo, d) : adIso(y, mo, d);
  }
  // 12-08-2083 (day first)
  m = s.match(/^(\d{1,2})[-\s](\d{1,2})[-\s](\d{4})$/);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    return isBs(y) ? bsToAd(y, mo, d) : adIso(y, mo, d);
  }

  // words: "12 mangsir 2083", "mangsir 12 2083", "4 dec 2026"
  const words = s.split(/[\s-]+/).filter(Boolean);
  const nums = words.filter((w) => /^\d+$/.test(w)).map(Number);
  const year = nums.find((n) => n >= 1990);
  const day = nums.find((n) => n >= 1 && n <= 32);
  if (!year || !day) return null;
  for (const w of words) {
    const bm = bsMonth(w);
    if (bm >= 0) return bsToAd(year, bm, day);
  }
  for (const w of words) {
    const am = adMonth(w);
    if (am >= 0) return year > 2050 ? null : adIso(year, am, day);
  }
  return null;
}
