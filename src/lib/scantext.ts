// Reads scan results out of pasted text, one scan per line or per block:
//   "2026-03-01  190 lb  24.0% fat  ALMI 8.1"
import type { Scan } from './store';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

function dateIn(t: string): string | null {
  const iso = t.match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}`;
  const w = t.match(/\b([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\b/i) ?? null;
  if (w && MONTHS.includes(w[1].toLowerCase())) return `${w[3]}-${pad(MONTHS.indexOf(w[1].toLowerCase()) + 1)}-${pad(+w[2])}`;
  const r = t.match(/\b(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(20\d\d)\b/i);
  return r && MONTHS.includes(r[2].toLowerCase()) ? `${r[3]}-${pad(MONTHS.indexOf(r[2].toLowerCase()) + 1)}-${pad(+r[1])}` : null;
}

/** Scans found in the text. A scan needs a date and a body-fat percentage; weight and ALMI are read when present. */
export function parseScans(text: string, today: string): Scan[] {
  // Start a new block at each date.
  const blocks: string[] = [];
  for (const line of text.split(/\n+/)) { if (dateIn(line) || !blocks.length) blocks.push(line); else blocks[blocks.length - 1] += ` ${line}`; }
  const out = new Map<string, Scan>();
  for (const b of blocks) {
    const date = dateIn(b);
    const bf = b.match(/(\d{1,2}(?:\.\d+)?)\s*%/);
    if (!date || date > today || !bf || +bf[1] < 3 || +bf[1] > 60) continue;
    const scan: Scan = { date, bodyFat: +bf[1], method: /bod\s*pod/i.test(b) ? 'bodpod' : 'dexa' };
    const w = b.match(/(\d{2,3}(?:\.\d+)?)\s*(lbs?|pounds|kgs?)\b/i);
    if (w) { const lb = /^k/i.test(w[2]) ? +w[1] * 2.2046226 : +w[1]; if (lb > 70 && lb < 600) scan.weight = Math.round(lb * 10) / 10; }
    const al = b.replace(/kg\s*\/\s*m\S?/gi, '').match(/almi\D{0,12}(\d{1,2}(?:\.\d+)?)/i);
    if (al && +al[1] > 3 && +al[1] < 14) scan.almi = +al[1];
    out.set(date, scan);
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}
