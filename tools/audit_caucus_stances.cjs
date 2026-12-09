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
const coverage = [];
const statementIssues = [];
const reviewCases = new Set();
const placeholder = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}\s+[\p{L}〔〕・]+$/u;

function committeeKey(session) {
  return (session.committee || '').normalize('NFKC')
    .match(/[^\s　・]+?(?:特別委員会|委員会|本会議)/)?.[0] || '';
}

function validSource(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
const later = /(?:次回|明日|後日)[^。]{0,50}(?:各会派|討論|採決|表決)/;
const decision = /(?:不採択|採択|継続審査|取下げ)[^。]{0,35}(?:決定|といたします|と認めます)|(?:賛成者|起立者)(?:多数|少数)/;
const solicitation = /各会派[^。]{0,45}(?:取(?:り)?扱い|態度|ご意見|御意見)/;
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
  for (const stance of detail.fields.stances || []) {
    const body = (stance.text || '').normalize('NFKC').trim();
    const flags = [];
    if (!body || placeholder.test(body)) flags.push('missing_statement_body');
    if (!validSource(stance.source)) flags.push('missing_statement_source');
    if (!flags.length) continue;
    reviewCases.add(c.id);
    statementIssues.push({
      council:c.org, case_id:c.id, date:stance.date, speaker:stance.speaker,
      party:stance.party, source:stance.source, flags
    });
  }
  for (const session of sessions) {
    const speeches = session.speeches;
    const ending = speeches.slice(-2).map(s => s.text || '').join('\n');
    const flags = [];
    if (later.test(ending)) flags.push('later_hearing_referenced');
    if (solicitation.test(ending) && !decision.test(ending)) flags.push('statement_boundary_review');
    if (session.boundary === 'partial') flags.push('partial_transcript');
    if (!flags.length) continue;
    const committee = committeeKey(session);
    const laterDates = committee && session.date ? [...new Set(sessions.filter(other =>
      other.date > session.date && committeeKey(other) === committee
    ).map(other => other.date))].sort() : [];
    const laterReview = !flags.includes('later_hearing_referenced') ? null :
      laterDates.length ? 'later_session_recorded' : 'later_session_not_linked';
    if (laterReview === 'later_session_not_linked' || flags.includes('partial_transcript')) {
      reviewCases.add(c.id);
    }
    coverage.push({
      council:c.org, case_id:c.id, date:session.date,
      source:session.source || speeches.at(-1).source, flags, laterReview, laterDates
    });
  }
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
console.log(JSON.stringify({snapshot:index.source_sha256, checked, byCouncil, pending, coverage, statementIssues, reviewCaseCount:reviewCases.size}, null, 2));

