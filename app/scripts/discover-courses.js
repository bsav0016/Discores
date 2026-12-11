// The commands the course-discovery pilot runs. See docs/COURSE_DISCOVERY.md.
//
//   node app/scripts/discover-courses.js known <STATE>                         prints the state's live courses as JSON
//                                                                               (feed this into the prompt's {{KNOWN}})
//   node app/scripts/discover-courses.js review <STATE> <answer.txt> [out.json]  checks a model's answer against the live
//                                                                               courses, writes a review file, prints a summary
//
// Nothing here writes to the database. "review" only ever produces a local file for a human to read; loading a proposed
// course still means writing it into an Overture- or OSM-style SQL file by hand and running it in the SQL editor, exactly
// like every other bulk course load in this project.
const fs = require('node:fs');
const { extractCandidates, reviewCandidates, liveCoursesInState } = require('./discoverCourses');

async function main(argv) {
  const [command, state, arg2, arg3] = argv;
  if (command === 'known') {
    if (!state) throw new Error('Usage: known <STATE>');
    console.log(JSON.stringify(await liveCoursesInState(state.toUpperCase()), null, 2));
  } else if (command === 'review') {
    if (!state || !arg2) throw new Error('Usage: review <STATE> <answer.txt> [out.json]');
    const live = await liveCoursesInState(state.toUpperCase());
    const candidates = extractCandidates(fs.readFileSync(arg2, 'utf8'));
    const { proposed, dropped } = reviewCandidates(candidates, live);
    const outFile = arg3 || `discover-${state.toUpperCase()}-review.json`;
    fs.writeFileSync(outFile, JSON.stringify({ state: state.toUpperCase(), checkedAt: new Date().toISOString(), proposed, dropped }, null, 2));
    console.log(JSON.stringify({ state: state.toUpperCase(), proposed: proposed.length, dropped: dropped.length, outFile }, null, 2));
  } else {
    throw new Error('Usage: discover-courses.js known <STATE> | review <STATE> <answer.txt> [out.json]');
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { main };
