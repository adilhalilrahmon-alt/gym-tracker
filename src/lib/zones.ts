// Heart-rate zones from per-minute averages, as % of max heart rate.
export const ZONES = [
  { name: 'Warm-up', lo: 0.5, color: '#5B6B9C' },
  { name: 'Easy', lo: 0.6, color: '#22E8FF' },
  { name: 'Aerobic', lo: 0.7, color: '#9DFF4A' },
  { name: 'Hard', lo: 0.8, color: '#FFC23D' },
  { name: 'Max', lo: 0.9, color: '#FF3EA5' },
];

export function zoneMinutes(series: (number | null)[], maxHr: number): number[] {
  const z = [0, 0, 0, 0, 0];
  for (const b of series) {
    if (b == null) continue;
    const p = b / maxHr;
    for (let i = ZONES.length - 1; i >= 0; i--) if (p >= ZONES[i].lo) { z[i]++; break; }
  }
  return z;
}

/** Tanaka formula, more accurate than 220 − age for adults. */
export const maxHrFromAge = (age: number) => Math.round(208 - 0.7 * age);
