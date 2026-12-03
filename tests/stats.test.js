// Run with: node tests/stats.test.js
const assert = require('node:assert/strict');
const S = require('../js/stats.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    console.error('FAIL  ' + name + '\n' + e.stack);
    process.exitCode = 1;
  }
}

// Fixed "now": Thursday 3 Dec 2026, 20:00 local time.
const NOW = new Date(2026, 11, 3, 20, 0, 0).getTime();
const at = (daysAgo, h = 10) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(h, 0, 0, 0);
  return d.getTime();
};
const sess = (daysAgo, minutes, extra) => Object.assign({ id: 'x' + daysAgo + minutes, intention: 'Work', minutes, completedFully: true, endedAt: at(daysAgo), rating: 0, note: '', mix: 'Silence' }, extra);

console.log('stats');

test('formatClock pads and rounds up', () => {
  assert.equal(S.formatClock(25 * 60000), '25:00');
  assert.equal(S.formatClock(1), '00:01');
  assert.equal(S.formatClock(61000), '01:01');
  assert.equal(S.formatClock(0), '00:00');
  assert.equal(S.formatClock(3600000 + 5000), '1:00:05');
});

test('formatMinutes', () => {
  assert.equal(S.formatMinutes(25), '25 min');
  assert.equal(S.formatMinutes(60), '1 h');
  assert.equal(S.formatMinutes(100), '1 h 40 min');
});

test('weekBuckets returns 7 days, oldest first, today last', () => {
  const b = S.weekBuckets([sess(0, 25), sess(0, 15), sess(2, 50), sess(9, 99)], NOW);
  assert.equal(b.length, 7);
  assert.equal(b[6].isToday, true);
  assert.equal(b[6].minutes, 40);
  assert.equal(b[4].minutes, 50);
  assert.equal(b.reduce((a, x) => a + x.minutes, 0), 90); // the 9-day-old session is excluded
  assert.equal(b[6].label, 'Thu');
});

test('streak counts back from today', () => {
  assert.equal(S.streak([sess(0, 25), sess(1, 25), sess(2, 25)], NOW), 3);
});

test('streak survives a day with nothing logged yet today', () => {
  assert.equal(S.streak([sess(1, 25), sess(2, 25)], NOW), 2);
});

test('streak breaks on a gap', () => {
  assert.equal(S.streak([sess(0, 25), sess(2, 25)], NOW), 1);
  assert.equal(S.streak([sess(3, 25)], NOW), 0);
  assert.equal(S.streak([], NOW), 0);
});

test('totals', () => {
  const t = S.totals([sess(0, 25, { rating: 4 }), sess(1, 45, { rating: 5 }), sess(10, 60)], NOW);
  assert.equal(t.weekMinutes, 70);
  assert.equal(t.weekCount, 2);
  assert.equal(t.totalMinutes, 130);
  assert.equal(t.avgRating, 4.5);
  assert.equal(t.longest, 60);
  assert.equal(t.todayMinutes, 25);
});

test('totals with no ratings has null average', () => {
  assert.equal(S.totals([sess(0, 25)], NOW).avgRating, null);
});

test('groupByDay sorts newest first and sums minutes', () => {
  const g = S.groupByDay([sess(1, 20), sess(0, 25), sess(0, 15, { endedAt: at(0, 14) })]);
  assert.equal(g.length, 2);
  assert.equal(g[0].minutes, 40);
  assert.equal(g[0].items[0].endedAt, at(0, 14));
  assert.equal(g[1].minutes, 20);
});

test('formatDayHeading', () => {
  assert.equal(S.formatDayHeading(at(0), NOW).name, 'Today');
  assert.equal(S.formatDayHeading(at(1), NOW).name, 'Yesterday');
  assert.equal(S.formatDayHeading(at(2), NOW).name, 'Tuesday');
  assert.equal(S.formatDayHeading(at(2), NOW).date, '1 Dec');
});

test('toCSV quotes, escapes and defuses formulas', () => {
  const csv = S.toCSV([sess(0, 25, { intention: 'Say "hi", then go', note: '=HYPERLINK("x")', rating: 3 })]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'date,time,intention,minutes,finished,rating,note,sound');
  assert.ok(lines[1].includes('"Say ""hi"", then go"'));
  assert.ok(lines[1].includes("'=HYPERLINK"));
  assert.ok(lines[1].startsWith('2026-12-03,10:00,'));
});

console.log('\n' + passed + ' passed');
