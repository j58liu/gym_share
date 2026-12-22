// Runs on Cloudflare Workers. One Durable Object holds the whole group: accounts, photos and rules.
// The files in public/ are served by Cloudflare itself; only /api and /photo reach this code.
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';

const GOAL = 3; // gym days per week
// Starting values only. The first member to join changes them in the app.
const DEFAULTS = { start: '2027-01-04', end: '2027-04-04', penalty: 5 };
const TIMEZONE = 'America/Toronto'; // a gym day ends at midnight here
// Everyone keeps one plate colour everywhere: [plate, text on it].
const COLORS = [['#ffc21a', '#17191c'], ['#e02f3c', '#fff'], ['#2b6be4', '#fff'], ['#12834a', '#fff'],
  ['#ff7a2f', '#17191c'], ['#5fd0c5', '#17191c'], ['#ff9fb2', '#17191c'], ['#dfe3e1', '#17191c']];
const SESSION_DAYS = 180;
const MAX_PHOTO = 3e6;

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
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: TIMEZONE });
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
    this.invite = env.INVITE; // set with: npx wrangler secret put INVITE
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
    `);
    this.q("INSERT OR IGNORE INTO settings VALUES ('rules', ?)", JSON.stringify(DEFAULTS));
  }

  q(sql, ...args) { return this.sql.exec(sql, ...args).toArray(); }
  rules() { return { goal: GOAL, ...JSON.parse(this.q("SELECT value FROM settings WHERE key = 'rules'")[0].value) }; }
  organizer() { return this.q('SELECT id, name FROM users ORDER BY id LIMIT 1')[0]; } // first to join
  currentUser(req) {
    return this.q(`SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id
                   WHERE s.token = ? AND s.expires > ?`, sha(sessionToken(req)), Date.now())[0];
  }

  logIn(req, headers, user) {
    const token = random(32);
    this.q('DELETE FROM sessions WHERE expires < ?', Date.now());
    this.q('INSERT INTO sessions VALUES (?, ?, ?)', sha(token), user.id, Date.now() + SESSION_DAYS * DAY);
    if (req.headers.get('x-client') === 'app') return { ...this.state(user), token };
    setCookie(req, headers, token, SESSION_DAYS * 86400);
    return this.state(user);
  }

  state(me) {
    const now = today(), rules = this.rules();
    const visits = {};
    for (const { user_id, ...v } of this.q('SELECT id, user_id, day, at FROM checkins ORDER BY day DESC')) {
      // Visits before the term are practice. Changing the dates hides later ones; it does not delete them.
      if (v.day <= rules.end) (visits[user_id] ||= []).push(v);
    }
    const members = this.q('SELECT id, name, joined FROM users').map(u => {
      const mine = visits[u.id] || [];
      const counted = mine.map(v => v.day).filter(day => day >= rules.start);
      const weeks = ledger(u.joined, counted, now, rules);
      return {
        id: u.id, name: u.name, color: COLORS[(u.id - 1) % COLORS.length], visits: mine, days: counted.length,
        thisWeek: mine.filter(v => monday(v.day) === monday(now)).length, weeks, owed: weeks.reduce((sum, w) => sum + w.owes, 0),
        status: status(weeks, mine[0]?.day === now, now, rules, u.id === me.id),
      };
    }).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
    // Equal totals share a rank.
    for (const m of members) m.rank = 1 + members.filter(o => o.days > m.days).length;
    return {
      me: me.id, today: now, timezone: TIMEZONE, invite: this.invite, rules, organizer: this.organizer().id, members,
      pot: members.reduce((sum, m) => sum + m.owed, 0),
    };
  }

  routes = {
    'POST /api/join': async (req, headers) => {
      const { name, password, code } = await credentials(req);
      if (!this.invite || !same(code, this.invite)) fail(403, 'That invite code is not right. Ask a friend for the link.');
      if (password.length < 8) fail(400, 'Use a password of at least 8 characters.');
      if (this.q('SELECT 1 FROM users WHERE name = ?', name).length) fail(409, 'That name is taken.');
      const salt = random(16);
      const [user] = this.q('INSERT INTO users (name, salt, hash, joined) VALUES (?, ?, ?, ?) RETURNING id',
        name, salt, hashPassword(password, salt), today());
      return this.logIn(req, headers, user);
    },
    'POST /api/login': async (req, headers) => {
      const { name, password } = await credentials(req);
      const key = name.toLowerCase(), now = Date.now();
      this.q('DELETE FROM failures WHERE until < ?', now);
      if (this.q('SELECT count FROM failures WHERE name = ?', key)[0]?.count >= 10) fail(429, 'Too many tries. Wait 15 minutes.');
      const [user] = this.q('SELECT id, salt, hash FROM users WHERE name = ?', name);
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
    'GET /api/state': (req, headers, me) => this.state(me),
    // One check-in per day, dated by the server. A second photo the same day replaces the first.
    'POST /api/checkin': async (req, headers, me) => {
      const photo = await body(req, MAX_PHOTO);
      if (photo.length < 4 || photo.readUIntBE(0, 3) !== 0xffd8ff) fail(400, 'That is not a JPEG photo.');
      const day = today(), rules = this.rules();
      if (day > rules.end) fail(403, `The term ended on ${rules.end}.`);
      this.q(`INSERT INTO checkins (user_id, day, at, photo) VALUES (?, ?, ?, ?)
              ON CONFLICT (user_id, day) DO UPDATE SET at = excluded.at, photo = excluded.photo`,
        me.id, day, Date.now(), photo);
      return this.state(me);
    },
    'POST /api/rules': async (req, headers, me) => {
      const boss = this.organizer();
      if (me.id !== boss.id) fail(403, `Only ${boss.name} can change the bet.`);
      const { start, end, penalty } = await json(req);
      const problem = rulesProblem({ start, end, penalty });
      if (problem) fail(400, problem);
      this.q("UPDATE settings SET value = ? WHERE key = 'rules'", JSON.stringify({ start, end, penalty }));
      return this.state(me);
    },
    // For a friend who forgot theirs: the organizer gets a new password to pass on.
    'POST /api/reset': async (req, headers, me) => {
      const boss = this.organizer();
      if (me.id !== boss.id) fail(403, `Only ${boss.name} can reset a password.`);
      const { id } = await json(req);
      const [user] = this.q('SELECT id, name FROM users WHERE id = ?', Number(id) || 0);
      if (!user || user.id === me.id) fail(400, 'Pick another member.');
      const password = random(5), salt = random(16);
      this.q('UPDATE users SET salt = ?, hash = ? WHERE id = ?', salt, hashPassword(password, salt), user.id);
      this.q('DELETE FROM sessions WHERE user_id = ?', user.id);
      this.q('DELETE FROM failures WHERE name = ?', user.name.toLowerCase());
      return { password };
    },
  };

  async fetch(req) {
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    try {
      const key = `${req.method} ${new URL(req.url).pathname}`;
      const photoId = /^GET \/photo\/(\d+)$/.exec(key)?.[1];
      if (!photoId && !Object.hasOwn(this.routes, key)) fail(404, 'Not found.');
      const me = this.currentUser(req);
      if (!me && !['POST /api/join', 'POST /api/login', 'POST /api/logout'].includes(key)) fail(401, 'Please log in.');
      if (photoId) {
        const [row] = this.q('SELECT photo FROM checkins WHERE id = ?', Number(photoId));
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
