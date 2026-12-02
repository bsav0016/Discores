// The command the nightly course research runs. See docs/COURSE_RESEARCH.md.
//
//   node app/scripts/course-research.js next [n]            prints the next n courses as JSON (default 10, at most 50)
//   node app/scripts/course-research.js submit findings.json  sends the findings in the file, prints what happened
//   node app/scripts/course-research.js submit-answer answer.txt  the same, for a file holding a model's answer (the JSON list in it)
//
// Needs the secret key in DISCORES_RESEARCH_KEY (or ~/.discores-research-key); it is only ever sent to the database and is
// never printed. The project address and anon key are the public values the app ships with.
const fs = require('node:fs');
const { MAX_ITEMS, readKey, publicSettings, nextCourses, submitFindings, extractFindings, upgradeLinks, verifyLinks } = require('./courseResearch');

async function main(argv) {
  const [command, arg] = argv;
  const settings = publicSettings();
  const key = readKey();
  if (command === 'next') {
    const n = Math.min(Math.max(parseInt(arg || '10', 10) || 10, 1), MAX_ITEMS);
    console.log(JSON.stringify(await nextCourses({ settings, key, n }), null, 2));
  } else if (command === 'submit') {
    if (!arg) throw new Error('Usage: submit findings.json');
    const findings = await verifyLinks(await upgradeLinks(JSON.parse(fs.readFileSync(arg, 'utf8'))));
    const out = await submitFindings({ settings, key, findings });
    console.log(JSON.stringify(out, null, 2));
  } else if (command === 'submit-answer') {
    if (!arg) throw new Error('Usage: submit-answer answer.txt');
    const findings = await verifyLinks(await upgradeLinks(extractFindings(fs.readFileSync(arg, 'utf8'))));
    console.log(JSON.stringify(await submitFindings({ settings, key, findings }), null, 2));
  } else {
    throw new Error('Usage: course-research.js next [n] | submit findings.json | submit-answer answer.txt');
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { main };
