// Run with: node tests/focus.test.js
const assert = require('node:assert/strict');
const F = require('../js/focus-core.js');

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

const MIN = 60000;
const T0 = 1_700_000_000_000;

console.log('focus state machine');

test('starts idle with 25 minutes', () => {
  const f = F.initial();
  assert.equal(f.status, 'idle');
  assert.equal(F.remaining(f, T0), 25 * MIN);
  assert.equal(F.progress(f, T0), 0);
});

test('start sets end time and trims the intention', () => {
  const f = F.start(F.initial(), { durationMin: 45, intention: '  write  ', mix: 'Rain' }, T0);
  assert.equal(f.status, 'running');
  assert.equal(f.endsAt, T0 + 45 * MIN);
  assert.equal(f.intention, 'write');
  assert.equal(F.remaining(f, T0 + 5 * MIN), 40 * MIN);
});

test('start clamps duration to 1..240', () => {
  assert.equal(F.start(F.initial(), { durationMin: 0.2 }, T0).durationMin, 1);
  assert.equal(F.start(F.initial(), { durationMin: 999 }, T0).durationMin, 240);
});

test('progress is 0.5 halfway', () => {
  const f = F.start(F.initial(), { durationMin: 20 }, T0);
  assert.equal(F.progress(f, T0 + 10 * MIN), 0.5);
  assert.equal(F.progress(f, T0 + 99 * MIN), 1);
});

test('pause freezes the clock, resume continues from where it stopped', () => {
  let f = F.start(F.initial(), { durationMin: 10 }, T0);
  f = F.pause(f, T0 + 4 * MIN);
  assert.equal(f.status, 'paused');
  assert.equal(F.remaining(f, T0 + 60 * MIN), 6 * MIN);
  f = F.resume(f, T0 + 60 * MIN);
  assert.equal(f.status, 'running');
  assert.equal(f.endsAt, T0 + 66 * MIN);
});

test('pause and resume ignore the wrong state', () => {
  const f = F.initial();
  assert.equal(F.pause(f, T0), f);
  assert.equal(F.resume(f, T0), f);
});

test('tick leaves a running session alone until time is up', () => {
  const f = F.start(F.initial(), { durationMin: 5 }, T0);
  assert.equal(F.tick(f, T0 + 4 * MIN), f);
});

test('tick completes the session and records the full length', () => {
  const f = F.start(F.initial(), { durationMin: 5, intention: 'Read', mix: 'Waves' }, T0);
  const done = F.tick(f, T0 + 5 * MIN + 1200);
  assert.equal(done.status, 'reflect');
  assert.equal(done.pending.minutes, 5);
  assert.equal(done.pending.completedFully, true);
  assert.equal(done.pending.endedAt, T0 + 5 * MIN); // time the sun set, not when the tab woke up
  assert.equal(F.progress(done, T0 + 99 * MIN), 1);
});

test('finishing early records elapsed minutes, never less than one', () => {
  const f = F.start(F.initial(), { durationMin: 25 }, T0);
  const a = F.finish(f, T0 + 12 * MIN, true);
  assert.equal(a.pending.minutes, 12);
  assert.equal(a.pending.completedFully, false);
  const b = F.finish(f, T0 + 5000, true);
  assert.equal(b.pending.minutes, 1);
});

test('finishing while paused uses the paused remaining time', () => {
  let f = F.start(F.initial(), { durationMin: 30 }, T0);
  f = F.pause(f, T0 + 10 * MIN);
  const done = F.finish(f, T0 + 500 * MIN, true);
  assert.equal(done.pending.minutes, 10);
});

test('toSession builds a ledger entry from the reflection', () => {
  let f = F.start(F.initial(), { durationMin: 25, intention: 'Draft', mix: 'Rain' }, T0);
  f = F.tick(f, T0 + 25 * MIN);
  const s = F.toSession(f, { rating: '4', note: '  good one ' }, 'id1');
  assert.deepEqual(s, { id: 'id1', intention: 'Draft', minutes: 25, completedFully: true, endedAt: T0 + 25 * MIN, rating: 4, note: 'good one', mix: 'Rain' });
});

test('toSession with no pending result returns null; empty mix becomes Silence', () => {
  assert.equal(F.toSession(F.initial(), {}, 'x'), null);
  let f = F.start(F.initial(), { durationMin: 1 }, T0);
  f = F.tick(f, T0 + MIN);
  assert.equal(F.toSession(f, {}, 'y').mix, 'Silence');
});

test('reset returns to idle and clears pending', () => {
  let f = F.start(F.initial(), { durationMin: 1 }, T0);
  f = F.reset(F.tick(f, T0 + MIN));
  assert.equal(f.status, 'idle');
  assert.equal(f.pending, null);
});

console.log('\n' + passed + ' passed');
