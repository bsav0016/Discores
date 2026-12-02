// What the nightly course research (docs/COURSE_RESEARCH.md) found for one course, shaped for the screens. The database keeps
// one row per course and kind (website, map, pars); anyone may read the accepted ones. Pure, so it is unit tested.

export type CourseResearch = {
  website: string | null;
  map: string | null;
  /** Pars as listed on a web page, not confirmed by players. Null when none, or when the list is not usable. */
  pars: number[] | null;
  /** The sites the pars were listed on (host names), for the "as listed by" line. */
  parsSources: string[];
};

type Row = { kind?: unknown; url?: unknown; pars?: unknown; source_urls?: unknown };

const HTTPS = /^https:\/\/[^\s]+$/;

const safeUrl = (u: unknown): string | null => (typeof u === 'string' && u.length <= 500 && HTTPS.test(u) ? u : null);

const hostOf = (u: string): string | null => {
  const m = /^https:\/\/([^/:?#]+)/.exec(u);
  return m ? m[1].replace(/^www\./, '') : null;
};

const goodPars = (p: unknown): number[] | null =>
  Array.isArray(p) && p.length >= 1 && p.length <= 36 && p.every((n) => Number.isInteger(n) && n >= 2 && n <= 6) ? (p as number[]) : null;

/** The rows the server returned for one course, or null when there is nothing to show. Only https links are kept. */
export function shapeResearch(rows: unknown): CourseResearch | null {
  if (!Array.isArray(rows)) return null;
  const out: CourseResearch = { website: null, map: null, pars: null, parsSources: [] };
  for (const r of rows as Row[]) {
    if (!r || typeof r !== 'object') continue;
    if (r.kind === 'website') out.website = safeUrl(r.url);
    else if (r.kind === 'map') out.map = safeUrl(r.url);
    else if (r.kind === 'pars') {
      out.pars = goodPars(r.pars);
      const sources = Array.isArray(r.source_urls) ? r.source_urls : [];
      out.parsSources = [...new Set(sources.map((u) => safeUrl(u)).filter((u): u is string => !!u).map(hostOf).filter((h): h is string => !!h))];
    }
  }
  return out.website || out.map || out.pars ? out : null;
}

/** Researched pars are offered only for a course whose pars players have not confirmed. */
export function offerResearchedPars(research: CourseResearch | null, verified: boolean): number[] | null {
  return research && research.pars && !verified ? research.pars : null;
}
