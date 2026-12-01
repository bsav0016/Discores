// The "More from Savidge Apps" line in each website's footer: one list of the sites, with each site leaving itself out.
// Plain text links with a one-line description, no images. The same list is in the other sites' repositories (Discores,
// AFT Score Calculator, Diagonal Duel, FrameOn); Math Mad Minute's own site shows no list (its pages are for parents and
// teachers of children), but the others link to it.
const APPS = [
  { key: 'discores', name: 'Discores', url: 'https://bsav0016.github.io/Discores/', text: 'a free disc golf scorecard that works offline' },
  { key: 'mad-minute', name: 'Math Mad Minute', url: 'https://bsav0016.github.io/MadMinute/', text: 'timed math drills with free printable worksheets' },
  { key: 'aft', name: 'AFT Score Calculator', url: 'https://bsav0016.github.io/ACFTScoreCalculatorFrontend/', text: 'an Army Fitness Test score calculator' },
  { key: 'diagonal-duel', name: 'Diagonal Duel', url: 'https://bsav0016.github.io/DiagonalDuelFrontend/', text: 'a four-in-a-row game on an 8x8 board' },
  { key: 'frameon', name: 'FrameOn', url: 'https://bsav0016.github.io/frameon/', text: 'a place to share and sell artwork' },
];

/** The footer line for the site `selfKey`: a link and a few words for each of the other sites. */
function moreFrom(selfKey) {
  const others = APPS.filter((app) => app.key !== selfKey);
  if (others.length === APPS.length) throw new Error(`Unknown site: ${selfKey}`);
  return `More from Savidge Apps: ${others.map((app) => `<a href="${app.url}">${app.name}</a> (${app.text})`).join(', ')}.`;
}

module.exports = { APPS, moreFrom };
