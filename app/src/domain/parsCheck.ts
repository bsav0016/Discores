// Checking a course's pars while playing it. On a course whose pars players have not confirmed, the round screen asks, once
// per hole and without getting in the way, "is par N right for this hole?": Yes, or a different par. A round whose holes
// were all checked is the player's vote for the pars of that course (the same kind of suggestion an edit makes, see
// sync/suggestions.ts); two players voting for identical pars confirm the course. Pure, so it is unit tested.
import { MAX_PAR, MIN_PAR } from './pars';

/** The holes checked so far, from what the round stores (a JSON list). Anything unreadable counts as nothing checked. */
export function parseChecked(stored: unknown): number[] {
  if (typeof stored !== 'string') return [];
  try {
    const v = JSON.parse(stored);
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n) && n >= 1).sort((a, b) => a - b) : [];
  } catch {
    return [];
  }
}

/** The checked holes with `hole` added (sorted, no repeats). */
export function withChecked(checked: number[], hole: number): number[] {
  return checked.includes(hole) ? checked : [...checked, hole].sort((a, b) => a - b);
}

/** True when every hole 1..holeCount has been checked, so the round's pars are the player's own word, not placeholders. */
export function allChecked(checked: number[], holeCount: number): boolean {
  return holeCount >= 1 && Array.from({ length: holeCount }, (_, i) => i + 1).every((h) => checked.includes(h));
}

/** The pars with hole `hole` (1-based) set to `par`, or null when the hole or the par is not valid. */
export function withHolePar(pars: number[], hole: number, par: number): number[] | null {
  if (!Number.isInteger(hole) || hole < 1 || hole > pars.length) return null;
  if (!Number.isInteger(par) || par < MIN_PAR || par > MAX_PAR) return null;
  return pars.map((p, i) => (i === hole - 1 ? par : p));
}

/** Whether to show the par check for this hole: the player is scoring their own round on an unconfirmed course, and has not checked this hole yet. */
export function shouldAskPar(args: { canEdit: boolean; verified: boolean; checked: number[]; hole: number }): boolean {
  return args.canEdit && !args.verified && !args.checked.includes(args.hole);
}
