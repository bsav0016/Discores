// Where throw tracking stands with the phone's location permission. Pure: the permission answer comes in as plain data.
//
// Phones let a person allow location but switch "Precise" off (iPhone: a switch in the same system prompt; Android: a choice
// between precise and approximate). Approximate is a few kilometres wide, useless for throw lengths, so tracking needs precise.

export type PermissionAnswer = { granted: boolean; canAskAgain: boolean; scope?: string };

export type LocationAccess =
  | 'precise' // allowed with precise location: tracking works
  | 'approximate' // allowed, but only roughly: tracking is blocked until Precise is switched on in Settings
  | 'not-asked' // the system prompt has not been shown (or can still be shown)
  | 'blocked'; // refused, and the phone will not ask again: only Settings can change it

export function locationAccess(p: PermissionAnswer): LocationAccess {
  if (p.granted) return p.scope === 'coarse' ? 'approximate' : 'precise';
  return p.canAskAgain ? 'not-asked' : 'blocked';
}

/** Throw tracking only runs with precise location. */
export function canTrack(access: LocationAccess): boolean {
  return access === 'precise';
}

/** What to tell the player when tracking is on but cannot run, or null when it can. */
export function accessProblem(access: LocationAccess): { title: string; text: string; settings: boolean } | null {
  switch (access) {
    case 'precise':
      return null;
    case 'approximate':
      return {
        title: 'Turn on Precise Location',
        text: 'Discores has only your approximate location, which is too rough to measure a throw. Open Settings, tap Location and switch Precise Location on.',
        settings: true,
      };
    case 'blocked':
      return {
        title: 'Location is off',
        text: 'Throw tracking needs your location while Discores is open. Open Settings, tap Location, choose While Using the App and switch Precise Location on.',
        settings: true,
      };
    default:
      return {
        title: 'Location needed',
        text: 'Throw tracking needs your precise location while Discores is open.',
        settings: false,
      };
  }
}
