// The commands the course-discovery pipeline runs. See docs/COURSE_DISCOVERY.md.
//
//   node app/scripts/discover-courses.js known <STATE>                            prints the state's live courses as JSON
//                                                                                  (feed this into a prompt's {{KNOWN}})
//   node app/scripts/discover-courses.js review <STATE> <answer.txt> [out.json]    checks a model's answer against the live
//                                                                                  courses, writes a review file, prints a summary
//   node app/scripts/discover-courses.js geocode <review.json> [out.json]         resolves a real position for every
//                                                                                  `proposed` candidate in a review file (or
//                                                                                  drops it, never guesses one), re-checks for
//                                                                                  duplicates now that positions are known,
//                                                                                  and writes a geocoded review file
//   node app/scripts/discover-courses.js merge <a.json> <b.json> [out.json]       combines two review files' `proposed`
//                                                                                  lists into one (the shallow and deep
//                                                                                  passes over the same state, say) - exists
//                                                                                  mainly so this merge is written by Node,
//                                                                                  never PowerShell's Set-Content, which adds
//                                                                                  a byte-order mark in Windows PowerShell
//                                                                                  5.1 that JSON.parse chokes on
//   node app/scripts/discover-courses.js build-sql <geocoded.json> [out.sql]      writes one import_overture_courses SQL
//                                                                                  statement for every candidate still
//                                                                                  standing after geocoding
//
// Nothing here writes to the database on its own - "build-sql" only ever produces a local .sql file; running it against
// production (`npx supabase db query -f <file> --yes`) is a separate, explicit step, same as every other bulk course load
// in this project.
const fs = require('node:fs');
const {
  extractCandidates, reviewCandidates, liveCoursesInState, geocode, looksLikeDuplicate, buildImportStatement,
} = require('./discoverCourses');

/** Reads a JSON file, tolerating a leading byte-order mark - Windows editors and Windows PowerShell 5.1's
    `-Encoding UTF8` both write one, and plain JSON.parse does not strip it on its own. */
function readJsonFile(path) {
  return JSON.parse(fs.readFileSync(path, 'utf8').replace(/^﻿/, ''));
}

async function main(argv) {
  const [command, arg1, arg2, arg3] = argv;
  if (command === 'known') {
    if (!arg1) throw new Error('Usage: known <STATE>');
    console.log(JSON.stringify(await liveCoursesInState(arg1.toUpperCase()), null, 2));
  } else if (command === 'review') {
    const state = arg1;
    if (!state || !arg2) throw new Error('Usage: review <STATE> <answer.txt> [out.json]');
    const live = await liveCoursesInState(state.toUpperCase());
    const candidates = extractCandidates(fs.readFileSync(arg2, 'utf8').replace(/^﻿/, ''));
    const { proposed, dropped } = reviewCandidates(candidates, live);
    const outFile = arg3 || `discover-${state.toUpperCase()}-review.json`;
    fs.writeFileSync(outFile, JSON.stringify({ state: state.toUpperCase(), checkedAt: new Date().toISOString(), proposed, dropped }, null, 2));
    console.log(JSON.stringify({ state: state.toUpperCase(), proposed: proposed.length, dropped: dropped.length, outFile }, null, 2));
  } else if (command === 'merge') {
    const fileA = arg1, fileB = arg2;
    if (!fileA || !fileB) throw new Error('Usage: merge <a.json> <b.json> [out.json]');
    const a = readJsonFile(fileA);
    const b = readJsonFile(fileB);
    if (a.state !== b.state) throw new Error(`Cannot merge different states: ${a.state} vs ${b.state}`);
    const outFile = arg3 || fileA.replace(/\.json$/, '-merged.json');
    const result = { state: a.state, checkedAt: new Date().toISOString(), proposed: [...(a.proposed || []), ...(b.proposed || [])], dropped: [] };
    fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ state: a.state, merged: result.proposed.length, outFile }, null, 2));
  } else if (command === 'geocode') {
    const reviewFile = arg1;
    if (!reviewFile) throw new Error('Usage: geocode <review.json> [out.json]');
    const review = readJsonFile(reviewFile);
    const live = await liveCoursesInState(review.state);
    const geocoded = [];
    const dropped = [];
    // One at a time, never in parallel: geocode() itself already sleeps to respect Nominatim's rate limit, but that
    // only holds if calls are awaited in sequence rather than fired off together.
    for (const c of review.proposed || []) {
      const position = await geocode(c);
      const withPosition = { ...c, ...position };
      if (looksLikeDuplicate(withPosition, live) || looksLikeDuplicate(withPosition, geocoded)) {
        dropped.push({ name: c.name, problem: 'looks like a duplicate once its real position is known' });
        continue;
      }
      geocoded.push(withPosition);
    }
    const outFile = arg2 || reviewFile.replace(/\.json$/, '-geocoded.json');
    const result = { state: review.state, checkedAt: new Date().toISOString(), proposed: geocoded, dropped };
    fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
    const withPosition = geocoded.filter((c) => c.lat != null).length;
    console.log(JSON.stringify({ state: review.state, geocoded: geocoded.length, withPosition, droppedAsDuplicate: dropped.length, outFile }, null, 2));
  } else if (command === 'build-sql') {
    const geocodedFile = arg1;
    if (!geocodedFile) throw new Error('Usage: build-sql <geocoded.json> [out.sql]');
    const review = readJsonFile(geocodedFile);
    const items = review.proposed || [];
    const outFile = arg2 || geocodedFile.replace(/\.json$/, '.sql');
    const withPosition = items.filter((c) => c.lat != null).length;
    const header = `-- ${review.state} discovery pass, built ${new Date().toISOString().slice(0, 10)}: ${items.length} courses, ${items.length - withPosition} with no position.\n` +
      `-- Loaded through import_overture_courses with id prefix "ai-search-v2:"; these rows show source='overture'.\n` +
      `-- Run alone or with anything else; it returns how many it actually added. Then supabase/overture/after-load.sql.\n\n`;
    fs.writeFileSync(outFile, header + buildImportStatement(items) + '\n');
    console.log(JSON.stringify({ state: review.state, courses: items.length, withPosition, outFile }, null, 2));
  } else {
    throw new Error('Usage: discover-courses.js known <STATE> | review ... | geocode ... | build-sql ...');
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { main };
