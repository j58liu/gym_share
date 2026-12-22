// node test.js
import assert from 'node:assert';
import { parseInvite } from './mobile/src/invite.js';
import { ledger, rulesProblem, status } from './server.js';
const owed = (...args) => ledger(...args).reduce((sum, w) => sum + w.owes, 0);
const r = { start: '2027-01-04', end: '2027-01-17', goal: 3, penalty: 5 }; // two weeks
const early = '2026-12-25', full = ['2027-01-04', '2027-01-06', '2027-01-10'];

assert.equal(owed(early, [], '2027-01-01', r), 0);              // before term
assert.equal(owed(early, [], '2027-01-10', r), 0);              // Sunday: week still open
assert.equal(owed(early, [], '2027-01-11', r), 15);             // Monday: week one charged
assert.equal(owed(early, full, '2027-01-11', r), 0);            // Monday and Sunday both count
assert.equal(owed(early, full.slice(1), '2027-01-11', r), 5);   // one missed
assert.equal(owed(early, [...full, '2027-01-09'], '2027-01-18', r), 15); // extras do not carry over
assert.equal(owed(early, [], '2027-01-17', r), 15);             // last day: week two still open
assert.equal(owed(early, [], '2027-01-18', r), 30);             // term over
assert.equal(owed(early, [], '2027-06-01', r), 30);             // stops growing after term
assert.equal(owed('2027-01-06', [], '2027-01-18', r), 15);      // joined mid week one
assert.equal(owed('2027-01-11', [], '2027-01-18', r), 15);      // joined on a Monday
assert.deepEqual(ledger('2027-01-06', full, '2027-01-12', r).map(w => [w.count, w.free, w.when]),
  [[3, 'joined', 'past'], [0, '', 'now']]);

// Wednesday to Wednesday: part weeks at both ends are free, the full week between is charged.
const mid = { ...r, start: '2027-01-06', end: '2027-01-20' };
assert.deepEqual(ledger(early, ['2027-01-06'], '2027-02-01', mid).map(w => [w.monday, w.count, w.free, w.owes]),
  [['2027-01-04', 1, 'term', 0], ['2027-01-11', 0, '', 15], ['2027-01-18', 0, 'term', 0]]);
assert.equal(owed(early, [], '2027-01-11', { ...r, penalty: 8 }), 24); // price is adjustable

const says = (joined, days, today, rules = r) =>
  Object.values(status(ledger(joined, days, today, rules), days.includes(today), today, rules, true)).join(' | ');
assert.equal(says(early, [], '2027-01-01'), 'Starts Jan 4 | Photos before then are practice. They do not count toward the pot or the ranking.');
assert.equal(says(early, [], '2027-01-04'), '3 to go | 3 more by Sunday, or pay $15.');
assert.equal(says(early, [], '2027-01-08'), '3 to go | No rest days left this week.');
assert.equal(says(early, [], '2027-01-09'), 'Short by 1 | This week will cost at least $5.');
assert.equal(says(early, ['2027-01-09'], '2027-01-09'), 'Short by 1 | This week will cost at least $5.');
assert.equal(says(early, ['2027-01-05', '2027-01-09'], '2027-01-09'), '1 to go | Sunday is the last chance, or pay $5.');
assert.equal(says(early, full.slice(0, 2), '2027-01-10'), '1 to go | Today is the last chance, or pay $5.');
assert.equal(says(early, full, '2027-01-10'), 'Week done | 3 gym days. Nothing to pay this week.');
assert.equal(says('2027-01-06', [], '2027-01-07'), 'Free week | Joined mid-week, so the bet starts on Monday.');
assert.equal(says(early, [], '2027-01-19', mid), 'Free week | The term ends mid-week, so there is nothing to pay.');
assert.equal(says(early, [], '2027-01-18'), 'Term over | You put $30 in the pot.');

assert.equal(rulesProblem(r), '');
assert.equal(rulesProblem(mid), '');
for (const bad of [{ end: r.start }, { start: 'nope' }, { start: '2027-02-31', end: '2027-04-01' }, { end: '2030-01-01' },
  { penalty: 0 }, { penalty: 2.5 }, { penalty: '5' }, { penalty: undefined }]) assert.ok(rulesProblem({ ...r, ...bad }), JSON.stringify(bad));
// The phone app gets the server address out of the invite link.
assert.deepEqual(parseInvite(' https://gym.example.com/?code=ab12 '), { server: 'https://gym.example.com', code: 'ab12' });
assert.deepEqual(parseInvite('gym.example.com'), { server: 'https://gym.example.com', code: '' });
assert.deepEqual(parseInvite('http://192.168.1.5:3000/?code=ab12'), { server: 'http://192.168.1.5:3000', code: 'ab12' });
for (const bad of ['', 'hello', 'http://gym.example.com/?code=ab12', 'http://10.evil.com', 'javascript:alert(1)']) assert.equal(parseInvite(bad), null, bad);
console.log('ok');
