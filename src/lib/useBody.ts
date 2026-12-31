import { useMemo } from 'react';
import { todayISO, useStore } from './store';
import { buildBodyModel } from './body';

/** The daily body model for the current data. Rebuilt only when the data it reads changes. */
export function useBodyModel() {
  const weighIns = useStore((s) => s.weighIns);
  const measurements = useStore((s) => s.measurements);
  const heightCm = useStore((s) => s.settings.heightCm);
  const bodyRef = useStore((s) => s.settings.bodyRef);
  const scans = useStore((s) => s.settings.scans);
  const today = todayISO();
  return useMemo(() => buildBodyModel(weighIns, measurements, { heightCm, scans, bodyRef }, today), [weighIns, measurements, heightCm, scans, bodyRef, today]);
}
