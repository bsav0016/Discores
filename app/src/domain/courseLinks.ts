// Links for the course screen. Pure, so it is unit tested. Mirrors the map-search links on the website's course pages
// (app/scripts/courseSite.js): a search by name and town lands on the real place; a course's own position is not used.

/** Google Maps and Apple Maps searches for a course by its name and area. */
export function courseMapLinks(name: string, area: string | null): { google: string; apple: string } {
  // "disc golf" helps a map search when the name does not already say what it is.
  const says = /\b(disc|disk|frisbee)\s*golf\b|\bdgc\b|\bfrolf\b/i.test(name);
  const q = encodeURIComponent(`${name.trim()}${says ? '' : ' disc golf'}${area ? ` ${area.trim()}` : ''}`);
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    apple: `https://maps.apple.com/?q=${q}`,
  };
}

/** "Par 54" for a list of pars. */
export function totalPar(pars: number[]): number {
  return pars.reduce((a, b) => a + b, 0);
}
