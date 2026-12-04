import { unitForRegion, type DistanceUnit } from '@/domain/shots';

/** Feet or metres, from the phone's region. */
export function deviceUnit(): DistanceUnit {
  try {
    return unitForRegion(new Intl.NumberFormat().resolvedOptions().locale.split('-')[1]?.toUpperCase());
  } catch {
    return 'm';
  }
}
