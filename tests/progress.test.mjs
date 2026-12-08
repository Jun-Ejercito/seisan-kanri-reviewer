import assert from 'node:assert/strict';

function same(actual, expected) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected));
}
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../progress-model.js', import.meta.url), 'utf8');
const context = { window: {} };
vm.createContext(context);
vm.runInContext(code, context);
const P = context.window.SeisanProgress;

const bank = {
  topics: { '1': '生産・調達', '2': '作業管理' },
  questions: [
    { id: 1, sourceCategory: '1', correct: 'ウ' },
    { id: 2, sourceCategory: '1', correct: 'ア' },
    { id: 3, sourceCategory: '2', correct: 'イ' }
  ]
};

const stats = P.categoryStats(bank, { 1: 'ウ', 2: 'エ', 3: '' });
assert.equal(JSON.stringify(stats), JSON.stringify([
  { category: '1', topic: '生産・調達', total: 2, answered: 2, correct: 1 },
  { category: '2', topic: '作業管理', total: 1, answered: 0, correct: 0 }
]));
same(P.summarizeStats(stats), { total: 3, answered: 2, correct: 1, pct: 50 });

same(P.mergeReview([3, 1, 1], ['2', 3]), [1, 2, 3]);

const remoteNewer = P.chooseStudy(
  { 1: 'ア' },
  [1],
  Date.parse('2026-12-01T00:00:00Z'),
  { answers: { 1: 'ウ', 2: 'イ' }, review_ids: [2], updated_at: '2026-12-02T00:00:00Z' }
);
assert.equal(remoteNewer.source, 'remote');
assert.equal(remoteNewer.answers['1'], 'ウ');
assert.equal(remoteNewer.push, false);

const localNewer = P.chooseStudy(
  { 1: 'ア' },
  [1],
  Date.parse('2026-12-03T00:00:00Z'),
  { answers: { 1: 'ウ' }, review_ids: [9], updated_at: '2026-12-02T00:00:00Z' }
);
assert.equal(localNewer.source, 'local');
assert.equal(localNewer.answers['1'], 'ア');
same(localNewer.review, [1, 9]);
assert.equal(localNewer.push, true);

const noStampKeepsMoreAnswers = P.chooseStudy(
  { 1: 'ア', 2: 'イ' },
  [],
  0,
  { answers: { 1: 'ウ' }, review_ids: [], updated_at: '2026-12-02T00:00:00Z' }
);
assert.equal(noStampKeepsMoreAnswers.answers['2'], 'イ');

const breakdown = P.areaBreakdownFromEval({
  sen: { c: 2, t: 3 },
  com: { c: 1, t: 1 },
  cats: {
    'S:2': { a: 'S', k: '2', c: 1, t: 2 },
    'C:1': { a: 'C', k: '1', c: 1, t: 1 },
    'S:1': { a: 'S', k: '1', c: 1, t: 1 }
  }
}, { senmon: { '1': '生産・調達', '2': '作業管理' }, common: { '1': '品質管理' } });
same(breakdown.categories.map(row => row.category), ['1', '2', '1']);
assert.equal(breakdown.categories[0].topic, '生産・調達');
assert.equal(breakdown.categories[2].area, 'common');

const row = P.cbtRow('user-1', {
  id: 'cbt-1',
  at: '2026-12-08T01:00:00.000Z',
  secs: 600,
  auto: false,
  ids: [1, 2],
  answers: { 1: 'ウ' },
  flags: [],
  score: 24,
  total: 40,
  pass: true,
  sen: { c: 18, t: 25 },
  com: { c: 6, t: 15 }
}, breakdown);
assert.equal(row.passed, true);
assert.equal(row.score, 24);
assert.equal(row.started_at, '2026-12-08T00:50:00.000Z');
assert.equal(P.cbtRow('user-1', { id: 'x', at: '2026-12-08T01:00:00Z', secs: 1, score: 41, total: 40, pass: false }), null);

const restored = P.attemptFromRow(row);
assert.equal(restored.id, 'cbt-1');
assert.equal(restored.score, 24);
same(restored.ids, [1, 2]);

const merged = P.mergeHistory(
  [{ id: 'local', at: '2026-12-08T02:00:00Z', score: 10, total: 40 }],
  [row, { ...row, client_attempt_id: 'local', finished_at: '2026-12-08T02:00:00Z' }]
);
same(merged.map(item => item.id), ['local', 'cbt-1']);
assert.equal(merged[0].score, 10);

console.log('progress-model tests passed');
