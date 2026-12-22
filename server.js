// Runs on Cloudflare Workers. One Durable Object holds everything: accounts, photos and groups.
// Accounts and photos belong to a person; dates, price and pot belong to a group.
// The files in public/ are served by Cloudflare itself; only /api and /photo reach this code.
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';

const GOAL = 3; // gym days per week
const TIMEZONE = 'America/Toronto'; // a gym day ends at midnight here
// Everyone keeps one plate colour within a group: [plate, text on it].
const COLORS = [['#ffc21a', '#17191c'], ['#e02f3c', '#fff'], ['#2b6be4', '#fff'], ['#12834a', '#fff'],
  ['#ff7a2f', '#17191c'], ['#5fd0c5', '#17191c'], ['#ff9fb2', '#17191c'], ['#dfe3e1', '#17191c']];
const SESSION_DAYS = 180;
const MAX_PHOTO = 3e6;
const MAX_GROUPS = 20; // per person
const RESTORE_DAYS = 7; // how long a deleted group can be brought back

// ---- The bet. Days are 'YYYY-MM-DD' strings; weeks run Monday to Sunday. ----
const DAY = 864e5, WEEK = 7 * DAY;
const monday = day => Date.parse(day) - (new Date(day).getUTCDay() + 6) % 7 * DAY;
const weekOf = (day, start) => Math.round((monday(day) - monday(start)) / WEEK);

// One entry per week of the term. Only finished weeks are charged.
// A week is free when the term covers only part of it, or the member joined partway through it.
export function ledger(joined, days, today, r) {
  const now = weekOf(today, r.start);
  const weeks = Array.from({ length: weekOf(r.end, r.start) + 1 }, (_, w) => {
    const first = monday(r.start) + w * WEEK;
    const part = first < Date.parse(r.start) || first + 6 * DAY > Date.parse(r.end);
    return {
      monday: new Date(first).toISOString().slice(0, 10), count: 0, owes: 0,
      free: part ? 'term' : first < Date.parse(joined) ? 'joined' : '',
      when: w < now ? 'past' : w === now ? 'now' : 'ahead',
    };
  });
  for (const d of days) weeks[weekOf(d, r.start)].count++;
  for (const w of weeks) {
    if (w.when === 'past' && !w.free) w.owes = Math.max(0, r.goal - w.count) * r.penalty;
  }
  return weeks;
}

// How a member's current week stands, in words. `wentToday` also means today is used up.
export function status(weeks, wentToday, today, r, mine) {
  const short = d => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  if (today < r.start) return { title: 'Starts ' + short(r.start), text: 'Photos before then are practice. They do not count toward the pot or the ranking.' };
  if (today > r.end) return { title: 'Term over', text: `${mine ? 'You put' : 'Put'} $${weeks.reduce((sum, w) => sum + w.owes, 0)} in the pot.` };
  const i = weekOf(today, r.start), { count, free } = weeks[i], next = weeks[i + 1];
  if (free) {
    const why = free === 'joined' ? 'Joined mid-week' : i === 0 ? 'The term starts mid-week' : 'The term ends mid-week';
    return { title: 'Free week', text: why + (next && !next.free ? ', so the bet starts on Monday.' : ', so there is nothing to pay.') };
  }
  const weekday = new Date(today).getUTCDay(); // 0 is Sunday
  const need = r.goal - count, left = (7 - weekday) % 7 + (wentToday ? 0 : 1);
  if (need <= 0) return { title: 'Week done', text: `${count} gym days. Nothing to pay this week.` };
  if (need > left) return { title: `Short by ${need - left}`, text: `This week will cost at least $${(need - left) * r.penalty}.` };
  if (need < left) return { title: `${need} to go`, text: `${need} more by Sunday, or pay $${need * r.penalty}.` };
  return { title: `${need} to go`, text: need === 1 ? `${weekday === 0 ? 'Today' : 'Sunday'} is the last chance, or pay $${r.penalty}.` : 'No rest days left this week.' };
}

// Returns what is wrong with new rules, or '' when they are fine.
export function rulesProblem({ start, end, penalty }) {
  const isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)
    && !isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
  if (!isDay(start) || !isDay(end)) return 'Pick a start date and an end date.';
  if (end <= start) return 'The end date must be after the start date.';
  if (Date.parse(end) - Date.parse(start) > 366 * DAY) return 'Keep the term to a year or less.';
  if (!Number.isInteger(penalty) || penalty < 1 || penalty > 1000) return 'Use a whole dollar amount from 1 to 1000.';
  return '';
}

export default {
  fetch: (req, env) => env.GYM.get(env.GYM.idFromName('gym')).fetch(req),
};

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hashPassword = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const random = bytes => crypto.randomBytes(bytes).toString('hex');
const dayOf = at => new Date(at).toLocaleDateString('sv-SE', { timeZone: TIMEZONE });
const today = () => dayOf(Date.now());
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

async function body(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const c of req.body || []) {
    // Read to the end even when too large: stopping midway freezes the browser's next request.
    if ((size += c.length) <= limit) chunks.push(c);
  }
  if (size > limit) fail(413, 'That is too large to upload.');
  return Buffer.concat(chunks);
}

async function json(req) {
  const raw = await body(req, 1e4);
  try { return JSON.parse(raw) || {}; } catch { fail(400, 'Bad request.'); }
}

async function credentials(req) {
  const b = await json(req);
  const name = String(b.name ?? '').trim(), password = String(b.password ?? '');
  if (!name || name.length > 20) fail(400, 'Enter a name of up to 20 characters.');
  return { name, password, code: String(b.code ?? '').trim() };
}

// The website keeps its token in a cookie, the phone app sends it in a header.
function sessionToken(req) {
  return /^Bearer ([a-f0-9]+)$/.exec(req.headers.get('authorization') || '')?.[1]
    || /(?:^|;\s*)session=([a-f0-9]+)/.exec(req.headers.get('cookie') || '')?.[1] || '';
}

function setCookie(req, headers, value, maxAge) {
  const secure = req.url.startsWith('https:') ? '; Secure' : '';
  headers.set('Set-Cookie', `session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
}

export class Gym {
  constructor(ctx, env) {
    this.sql = ctx.storage.sql;
    this.invite = env.INVITE; // lets the very first person in; set with: npx wrangler secret put INVITE
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        salt TEXT NOT NULL, hash TEXT NOT NULL, joined TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS checkins (
        id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
        day TEXT NOT NULL, at INTEGER NOT NULL, photo BLOB NOT NULL, UNIQUE (user_id, day));
      CREATE TABLE IF NOT EXISTS failures (name TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, invite TEXT NOT NULL UNIQUE,
        organizer INTEGER NOT NULL REFERENCES users(id),
        starts TEXT NOT NULL, ends TEXT NOT NULL, penalty INTEGER NOT NULL, deleted INTEGER);
      CREATE TABLE IF NOT EXISTS members (
        group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id), joined TEXT NOT NULL, PRIMARY KEY (group_id, user_id));
    `);
    // Before there were groups, everyone shared one bet. Turn that into the first group, once.
    if (!this.q("SELECT 1 FROM settings WHERE key = 'groups'").length) ctx.storage.transactionSync(() => {
      const [old] = this.q("SELECT value FROM settings WHERE key = 'rules'"), [first] = this.q('SELECT id FROM users ORDER BY id LIMIT 1');
      if (old && first) {
        const { start, end, penalty } = JSON.parse(old.value);
        this.q("INSERT INTO groups (id, name, invite, organizer, starts, ends, penalty) VALUES (1, 'Gym friends', ?, ?, ?, ?, ?)",
          this.invite || random(8), first.id, start, end, penalty);
        this.q('INSERT INTO members SELECT 1, id, joined FROM users ORDER BY id');
      }
      this.q("INSERT INTO settings VALUES ('groups', '1')");
    });
  }

  q(sql, ...args) { return this.sql.exec(sql, ...args).toArray(); }
  currentUser(req) {
    return this.q(`SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id
                   WHERE s.token = ? AND s.expires > ?`, sha(sessionToken(req)), Date.now())[0];
  }

  logIn(req, headers, user, extra) {
    const token = random(32);
    this.q('DELETE FROM sessions WHERE expires < ?', Date.now());
    this.q('INSERT INTO sessions VALUES (?, ?, ?)', sha(token), user.id, Date.now() + SESSION_DAYS * DAY);
    if (req.headers.get('x-client') === 'app') return { ...this.state(user), ...extra, token };
    setCookie(req, headers, token, SESSION_DAYS * 86400);
    return { ...this.state(user), ...extra };
  }

  // ---- Groups ----
  myGroups(me) {
    return this.q(`SELECT g.* FROM groups g JOIN members m ON m.group_id = g.id
                   WHERE m.user_id = ? AND g.deleted IS NULL ORDER BY g.ends < ?, m.rowid`, me.id, today());
  }
  groupByCode(code) { return this.q('SELECT * FROM groups WHERE invite = ? AND deleted IS NULL', code)[0]; }
  nameOf(id) { return this.q('SELECT name FROM users WHERE id = ?', id)[0].name; }

  // The group with this id, if it is one the member is in (and runs, when `run` is set).
  group(id, me, run) {
    const g = this.myGroups(me).find(g => g.id === id);
    if (!g) fail(404, 'That group is no longer here.');
    if (run && g.organizer !== me.id) fail(403, `Only ${this.nameOf(g.organizer)} can do that.`);
    return g;
  }

  // Checks the form for a new or changed group.
  fields({ name, start, end, penalty }, me, id) {
    name = String(name ?? '').trim();
    if (!name || name.length > 30) fail(400, 'Give the group a name of up to 30 characters.');
    if (this.myGroups(me).some(g => g.id !== id && g.name.toLowerCase() === name.toLowerCase())) fail(409, `You already have a group called ${name}. Pick another name.`);
    const problem = rulesProblem({ start, end, penalty });
    if (problem) fail(400, problem);
    return [name, start, end, penalty];
  }

  addMember(g, me) {
    if (this.myGroups(me).length >= MAX_GROUPS) fail(403, `You can be in ${MAX_GROUPS} groups at most. Leave or delete one first.`);
    this.q('INSERT OR IGNORE INTO members VALUES (?, ?, ?)', g.id, me.id, today());
  }

  // A new password opens the whole account, so organizers get this only for people who are in no one else's group.
  // The first account runs the site and can help anyone.
  mayReset(me, id) {
    if (id === me.id) return false;
    if (me.id === this.q('SELECT min(id) AS id FROM users')[0].id) return true;
    const theirs = this.q('SELECT g.organizer FROM groups g JOIN members m ON m.group_id = g.id WHERE m.user_id = ?', id);
    return theirs.length > 0 && theirs.every(g => g.organizer === me.id);
  }

  view(g, me) {
    const now = today(), rules = { goal: GOAL, start: g.starts, end: g.ends, penalty: g.penalty };
    const visits = {};
    // A group sees a member's photos only from the day they joined it. Those before the term are practice.
    // Changing the dates hides later ones; it does not delete them.
    for (const { user_id, ...v } of this.q(`SELECT c.id, c.user_id, c.day, c.at FROM checkins c JOIN members m ON m.user_id = c.user_id
        WHERE m.group_id = ? AND c.day BETWEEN m.joined AND ? ORDER BY c.day DESC`, g.id, g.ends)) (visits[user_id] ||= []).push(v);
    const members = this.q('SELECT u.id, u.name, m.joined FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY m.rowid', g.id).map((u, i) => {
      const mine = visits[u.id] || [];
      const counted = mine.map(v => v.day).filter(day => day >= rules.start);
      const weeks = ledger(u.joined, counted, now, rules);
      return {
        id: u.id, name: u.name, color: COLORS[i % COLORS.length], visits: mine, days: counted.length,
        thisWeek: mine.filter(v => monday(v.day) === monday(now)).length, weeks, owed: weeks.reduce((sum, w) => sum + w.owes, 0),
        status: status(weeks, mine[0]?.day === now, now, rules, u.id === me.id), canReset: this.mayReset(me, u.id),
      };
    }).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
    // Equal totals share a rank.
    for (const m of members) m.rank = 1 + members.filter(o => o.days > m.days).length;
    return {
      id: g.id, name: g.name, invite: g.invite, organizer: g.organizer, rules, members,
      pot: members.reduce((sum, m) => sum + m.owed, 0),
      // Nobody can walk out of a bet: leaving is possible until your first week that counts begins.
      canLeave: g.organizer !== me.id && members.find(m => m.id === me.id).weeks.every(w => w.free || w.when === 'ahead'),
    };
  }

  state(me) {
    // Groups deleted long enough ago go for good, with the photos no other group can show.
    if (this.q('DELETE FROM groups WHERE deleted < ? RETURNING id', Date.now() - RESTORE_DAYS * DAY).length) {
      this.q('DELETE FROM checkins WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.user_id = checkins.user_id AND checkins.day >= m.joined)');
    }
    return {
      me: me.id, name: me.name, today: today(), timezone: TIMEZONE, groups: this.myGroups(me).map(g => this.view(g, me)),
      deleted: this.q('SELECT id, name, deleted FROM groups WHERE organizer = ? AND deleted IS NOT NULL ORDER BY deleted DESC', me.id)
        .map(g => ({ id: g.id, name: g.name, until: dayOf(g.deleted + RESTORE_DAYS * DAY) })),
    };
  }

  routes = {
    'POST /api/join': async (req, headers) => {
      const { name, password, code } = await credentials(req);
      const g = this.groupByCode(code);
      if (!g && !this.isSetup(code)) fail(403, 'That invite link does not work any more. Ask your friend for a new one.');
      if (password.length < 8) fail(400, 'Use a password of at least 8 characters.');
      if (this.q('SELECT 1 FROM users WHERE name = ?', name).length) fail(409, 'That name is taken. If it is you, log in instead.');
      const salt = random(16);
      const [user] = this.q('INSERT INTO users (name, salt, hash, joined) VALUES (?, ?, ?, ?) RETURNING id, name',
        name, salt, hashPassword(password, salt), today());
      if (g) this.addMember(g, user);
      return this.logIn(req, headers, user, { opened: g?.id });
    },
    'POST /api/login': async (req, headers) => {
      const { name, password } = await credentials(req);
      const key = name.toLowerCase(), now = Date.now();
      this.q('DELETE FROM failures WHERE until < ?', now);
      if (this.q('SELECT count FROM failures WHERE name = ?', key)[0]?.count >= 10) fail(429, 'Too many tries. Wait 15 minutes.');
      const [user] = this.q('SELECT id, name, salt, hash FROM users WHERE name = ?', name);
      if (!user || !same(hashPassword(password, user.salt), user.hash)) {
        if (user) this.q(`INSERT INTO failures VALUES (?, 1, ?)
                          ON CONFLICT (name) DO UPDATE SET count = count + 1, until = excluded.until`, key, now + 9e5);
        fail(401, 'Wrong name or password.');
      }
      this.q('DELETE FROM failures WHERE name = ?', key);
      return this.logIn(req, headers, user);
    },
    'POST /api/logout': (req, headers) => {
      this.q('DELETE FROM sessions WHERE token = ?', sha(sessionToken(req)));
      setCookie(req, headers, '', 0);
      return {};
    },
    // What an invite link leads to, shown before anyone joins.
    'POST /api/invite': async (req, headers, me) => {
      const code = String((await json(req)).code ?? '').trim(), g = this.groupByCode(code);
      if (!g && this.isSetup(code)) return {};
      if (!g) fail(404, 'That invite link does not work any more. Ask your friend for a new one.');
      const people = this.q('SELECT user_id FROM members WHERE group_id = ?', g.id).map(m => m.user_id);
      return {
        id: g.id, name: g.name, people: people.length, organizer: this.nameOf(g.organizer), member: !!me && people.includes(me.id),
        rules: { goal: GOAL, start: g.starts, end: g.ends, penalty: g.penalty },
      };
    },
    'GET /api/home': (req, headers, me) => this.state(me),
    // Pages left open since before there were groups still ask for this.
    'GET /api/state': () => fail(409, 'Gym Pot has been updated. Close this page and open it again.'),
    // One check-in per day, dated by the server; it counts in every group. A second photo the same day replaces the first.
    'POST /api/checkin': async (req, headers, me) => {
      const photo = await body(req, MAX_PHOTO);
      if (photo.length < 4 || photo.readUIntBE(0, 3) !== 0xffd8ff) fail(400, 'That is not a JPEG photo.');
      const day = today(), groups = this.myGroups(me);
      if (!groups.length) fail(403, 'Create or join a group first.');
      if (groups.every(g => day > g.ends)) fail(403, 'The term is over in all your groups.');
      this.q(`INSERT INTO checkins (user_id, day, at, photo) VALUES (?, ?, ?, ?)
              ON CONFLICT (user_id, day) DO UPDATE SET at = excluded.at, photo = excluded.photo`,
        me.id, day, Date.now(), photo);
      return this.state(me);
    },
    'POST /api/groups/create': async (req, headers, me) => {
      const values = this.fields(await json(req), me);
      if (this.myGroups(me).length >= MAX_GROUPS) fail(403, `You can be in ${MAX_GROUPS} groups at most. Leave or delete one first.`);
      const [g] = this.q('INSERT INTO groups (name, starts, ends, penalty, invite, organizer) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
        ...values, random(8), me.id);
      this.addMember(g, me);
      return { ...this.state(me), opened: g.id };
    },
    'POST /api/groups/join': async (req, headers, me) => {
      const g = this.groupByCode(String((await json(req)).code ?? '').trim());
      if (!g) fail(404, 'That invite link does not work any more. Ask your friend for a new one.');
      if (!this.myGroups(me).some(mine => mine.id === g.id)) this.addMember(g, me);
      return { ...this.state(me), opened: g.id };
    },
    'POST /api/groups/save': async (req, headers, me) => {
      const b = await json(req), g = this.group(b.id, me, true);
      this.q('UPDATE groups SET name = ?, starts = ?, ends = ?, penalty = ? WHERE id = ?', ...this.fields(b, me, g.id), g.id);
      return this.state(me);
    },
    'POST /api/groups/leave': async (req, headers, me) => {
      const g = this.group((await json(req)).id, me);
      if (!this.view(g, me).canLeave) fail(403, g.organizer === me.id ? 'You run this group, so delete it instead.' : 'The bet has started for you, so you cannot leave it now.');
      this.q('DELETE FROM members WHERE group_id = ? AND user_id = ?', g.id, me.id);
      return this.state(me);
    },
    'POST /api/groups/delete': async (req, headers, me) => {
      this.q('UPDATE groups SET deleted = ? WHERE id = ?', Date.now(), this.group((await json(req)).id, me, true).id);
      return this.state(me);
    },
    'POST /api/groups/restore': async (req, headers, me) => {
      const { id } = await json(req);
      if (!this.q('UPDATE groups SET deleted = NULL WHERE id = ? AND organizer = ? AND deleted IS NOT NULL RETURNING id', Number(id) || 0, me.id).length) fail(404, 'That group is gone for good.');
      return this.state(me);
    },
    // For a friend who forgot theirs: you get a new password to pass on.
    'POST /api/reset': async (req, headers, me) => {
      const { id } = await json(req);
      const [user] = this.q('SELECT id, name FROM users WHERE id = ?', Number(id) || 0);
      if (!user || !this.mayReset(me, user.id)) fail(403, 'You cannot reset that password.');
      const password = random(5), salt = random(16);
      this.q('UPDATE users SET salt = ?, hash = ? WHERE id = ?', salt, hashPassword(password, salt), user.id);
      this.q('DELETE FROM sessions WHERE user_id = ?', user.id);
      this.q('DELETE FROM failures WHERE name = ?', user.name.toLowerCase());
      return { password };
    },
  };

  // On a brand new site the INVITE secret lets the first person make an account.
  isSetup(code) { return !!this.invite && same(code, this.invite) && !this.q('SELECT 1 FROM users LIMIT 1').length; }

  async fetch(req) {
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    try {
      const key = `${req.method} ${new URL(req.url).pathname}`;
      const photoId = /^GET \/photo\/(\d+)$/.exec(key)?.[1];
      if (!photoId && !Object.hasOwn(this.routes, key)) fail(404, 'Not found.');
      const me = this.currentUser(req);
      if (!me && !['POST /api/join', 'POST /api/login', 'POST /api/logout', 'POST /api/invite'].includes(key)) fail(401, 'Please log in.');
      if (photoId) {
        // Your own photos, and those of people who share a group with you.
        const [row] = this.q(`SELECT photo FROM checkins c WHERE id = ? AND (user_id = ? OR EXISTS (
            SELECT 1 FROM groups g JOIN members them ON them.group_id = g.id JOIN members you ON you.group_id = g.id
            WHERE g.deleted IS NULL AND you.user_id = ? AND them.user_id = c.user_id AND c.day BETWEEN them.joined AND g.ends))`, Number(photoId), me.id, me.id);
        if (!row) fail(404, 'Not found.');
        headers.set('Content-Type', 'image/jpeg');
        headers.set('Cache-Control', 'private, max-age=86400');
        return new Response(row.photo, { headers });
      }
      return Response.json(await this.routes[key](req, headers, me), { headers });
    } catch (e) {
      if (!e.status) console.error(e);
      return Response.json({ error: e.status ? e.message : 'Something broke. Try again.' }, { status: e.status || 500, headers });
    }
  }
}
