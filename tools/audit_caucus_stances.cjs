// Audit the public caucus panel for every case with transcript text.
// Usage: node tools/audit_caucus_stances.cjs /path/to/site
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const root = path.resolve(process.argv[2] || '.');
const raw = file => fs.readFileSync(path.join(root, file));
const index = JSON.parse(raw('data/index.json'));
function load(file) {
  const body = raw(file);
  const expected = index.files[file];
  if (!expected || crypto.createHash('sha256').update(body).digest('hex') !== expected.sha256) {
    throw Error('Snapshot checksum mismatch: ' + file);
  }
  return JSON.parse(body);
}
const app = raw('app.js').toString('utf8');
const start = app.indexOf('function collectedStances(');
const end = app.indexOf('function caseActions(', start);
if (start < 0 || end < 0) throw Error('Cannot locate stance renderer');
const render = vm.runInNewContext(app.slice(start, end) + '\ncaseStances', {E:String, link:()=>''});
const lookup = load('data/case_index.json');
const cases = load('data/search.json');
let checked = 0;
const pending = [];
const byCouncil = Object.create(null);
for (const c of cases) {
  const ref = lookup[c.id]?.detail;
  if (!ref) continue;
  const detail = load(ref);
  if (detail.case_id !== c.id) throw Error('Case mismatch: ' + c.id);
  const sessions = (detail.fields.sessions || []).filter(s => s.speeches?.some(x => x.text?.trim()));
  if (!sessions.length) continue;
  checked++;
  const totals = byCouncil[c.org] ??= { checked: 0, withStatements: 0, empty: 0 };
  totals.checked++;
  const rendered = render({...c, ...detail.fields});
  if (rendered.includes('<article class="recordcard">')) {
    totals.withStatements++;
    continue;
  }
  totals.empty++;
  pending.push({
    council:c.org, case_id:c.id, year:c.year, number:c.number, title:c.title,
    status:rendered.includes('取下げを承認')?'withdrawal_recorded':
      rendered.includes('次回以降')?'later_hearing_referenced':'source_review',
    sessions:sessions.map(s => {
      const last = s.speeches.at(-1);
      return {date:s.date, meeting_id:s.meeting_id, source:s.source || last.source, sequence:last.sequence, ending:last.text};
    })
  });
}
console.log(JSON.stringify({snapshot:index.source_sha256, checked, byCouncil, pending}, null, 2));

