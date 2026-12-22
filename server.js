const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const env = process.env;
const rules = {
  start: env.TERM_START || '2027-01-04', // must be a Monday
  end: env.TERM_END || '2027-04-04',     // must be a Sunday
  goal: 3,                               // gym days per week
  penalty: 5,                            // dollars per missed session
};
const TIMEZONE = env.TIMEZONE || 'America/Toronto';
const SESSION_DAYS = 180;
const MAX_PHOTO = 3e6;

// ---- The bet. Days are 'YYYY-MM-DD' strings; weeks run Monday to Sunday. ----
const WEEK = 7 * 864e5;
const weeksIn = (day, start) => (Date.parse(day) - Date.parse(start)) / WEEK;

// One entry per week of the term. Only finished weeks are charged.
// Joining mid-week makes that week free; you are on the hook from the next Monday.
function ledger(joined, days, today, r) {
  const length = Math.round(weeksIn(r.end, r.start) + 1 / 7);
  const now = Math.floor(weeksIn(today, r.start)), first = weeksIn(joined, r.start);
  const weeks = Array.from({ length }, (_, w) => ({
    count: 0, owes: 0, free: w < first, when: w < now ? 'past' : w === now ? 'now' : 'ahead',
  }));
  for (const d of days) weeks[Math.floor(weeksIn(d, r.start))].count++;
  for (const w of weeks) {
    if (w.when === 'past' && !w.free) w.owes = Math.max(0, r.goal - w.count) * r.penalty;
  }
  return weeks;
}

function checkRules(r) {
  const weekday = d => new Date(d).getUTCDay();
  if (weekday(r.start) !== 1) throw new Error(`TERM_START ${r.start} must be a Monday (YYYY-MM-DD)`);
  if (weekday(r.end) !== 0 || r.end < r.start) throw new Error(`TERM_END ${r.end} must be a Sunday after TERM_START (YYYY-MM-DD)`);
}

module.exports = { ledger, checkRules };
if (require.main === module) main();

function main() {
  checkRules(rules);
  const { DatabaseSync } = require('node:sqlite');
  const dataDir = env.DATA_DIR || path.join(__dirname, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'gym.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      salt TEXT NOT NULL, hash TEXT NOT NULL, joined TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS checkins (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      day TEXT NOT NULL, at INTEGER NOT NULL, photo BLOB NOT NULL, UNIQUE (user_id, day));
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  const q = (sql, ...args) => db.prepare(sql).all(...args);

  const sha = s => crypto.createHash('sha256').update(s).digest('hex');
  const hashPassword = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
  const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: TIMEZONE });

  // Forgotten password: node server.js reset <name>
  if (process.argv[2] === 'reset') {
    const name = process.argv.slice(3).join(' ');
    const [user] = q('SELECT id FROM users WHERE name = ?', name);
    if (!user) { console.error(`No member called "${name}"`); process.exit(1); }
    const pw = crypto.randomBytes(5).toString('hex'), salt = crypto.randomBytes(16).toString('hex');
    q('UPDATE users SET salt = ?, hash = ? WHERE id = ?', salt, hashPassword(pw, salt), user.id);
    q('DELETE FROM sessions WHERE user_id = ?', user.id);
    console.log(`New password for ${name}: ${pw}`);
    return;
  }

  q("INSERT OR IGNORE INTO settings VALUES ('invite', ?)", crypto.randomBytes(6).toString('hex'));
  const invite = q("SELECT value FROM settings WHERE key = 'invite'")[0].value;

  const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

  async function body(req, limit) {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      // Read to the end even when too large: stopping midway freezes the browser's next request.
      if ((size += c.length) <= limit) chunks.push(c);
    }
    if (size > limit) fail(413, 'That is too large to upload.');
    return Buffer.concat(chunks);
  }

  function cookieToken(req) {
    return /(?:^|;\s*)session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1] || '';
  }
  function currentUser(req) {
    return q(`SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id
              WHERE s.token = ? AND s.expires > ?`, sha(cookieToken(req)), Date.now())[0];
  }
  function setCookie(req, res, value, maxAge) {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
  }
  function logIn(req, res, userId) {
    const token = crypto.randomBytes(32).toString('hex');
    q('DELETE FROM sessions WHERE expires < ?', Date.now());
    q('INSERT INTO sessions VALUES (?, ?, ?)', sha(token), userId, Date.now() + SESSION_DAYS * 864e5);
    setCookie(req, res, token, SESSION_DAYS * 86400);
  }

  // ponytail: in-memory, resets on restart; fine for one process and a group of friends.
  const failures = new Map();
  function tooManyFailures(name) {
    const f = failures.get(name);
    if (f && f.until < Date.now()) failures.delete(name);
    return failures.get(name)?.count >= 10;
  }

  async function credentials(req) {
    let b;
    const raw = await body(req, 1e4);
    try { b = JSON.parse(raw); } catch { fail(400, 'Bad request.'); }
    const name = String(b?.name ?? '').trim(), password = String(b?.password ?? '');
    if (!name || name.length > 20) fail(400, 'Enter a name of up to 20 characters.');
    return { name, password, code: String(b.code ?? '').trim() };
  }

  function state(me) {
    const now = today();
    const visits = {};
    for (const { user_id, ...v } of q('SELECT id, user_id, day, at FROM checkins ORDER BY day DESC')) {
      // Changing TERM_START or TERM_END later hides visits outside the term; it does not delete them.
      if (v.day >= rules.start && v.day <= rules.end) (visits[user_id] ||= []).push(v);
    }
    const members = q('SELECT id, name, joined FROM users').map(u => {
      const mine = visits[u.id] || [];
      const weeks = ledger(u.joined, mine.map(v => v.day), now, rules);
      return { id: u.id, name: u.name, visits: mine, weeks, owed: weeks.reduce((sum, w) => sum + w.owes, 0) };
    }).sort((a, b) => b.visits.length - a.visits.length || a.name.localeCompare(b.name));
    return {
      me: me.id, today: now, timezone: TIMEZONE, invite, rules, members,
      pot: members.reduce((sum, m) => sum + m.owed, 0),
    };
  }

  const routes = {
    'POST /api/join': async (req, res) => {
      const { name, password, code } = await credentials(req);
      if (!same(code, invite)) fail(403, 'That invite code is not right. Ask a friend for the link.');
      if (password.length < 8) fail(400, 'Use a password of at least 8 characters.');
      if (q('SELECT 1 FROM users WHERE name = ?', name).length) fail(409, 'That name is taken.');
      const salt = crypto.randomBytes(16).toString('hex');
      const [user] = q('INSERT INTO users (name, salt, hash, joined) VALUES (?, ?, ?, ?) RETURNING id',
        name, salt, hashPassword(password, salt), today());
      logIn(req, res, user.id);
      return state(user);
    },
    'POST /api/login': async (req, res) => {
      const { name, password } = await credentials(req);
      const key = name.toLowerCase();
      if (tooManyFailures(key)) fail(429, 'Too many tries. Wait 15 minutes.');
      const [user] = q('SELECT id, salt, hash FROM users WHERE name = ?', name);
      if (!user || !same(hashPassword(password, user.salt), user.hash)) {
        if (user) failures.set(key, { count: (failures.get(key)?.count || 0) + 1, until: Date.now() + 9e5 });
        fail(401, 'Wrong name or password.');
      }
      failures.delete(key);
      logIn(req, res, user.id);
      return state(user);
    },
    'POST /api/logout': (req, res) => {
      q('DELETE FROM sessions WHERE token = ?', sha(cookieToken(req)));
      setCookie(req, res, '', 0);
      return {};
    },
    'GET /api/state': (req, res, me) => state(me),
    // One check-in per day, dated by the server. A second photo the same day replaces the first.
    'POST /api/checkin': async (req, res, me) => {
      const photo = await body(req, MAX_PHOTO);
      if (photo.length < 4 || photo.readUIntBE(0, 3) !== 0xffd8ff) fail(400, 'That is not a JPEG photo.');
      const day = today();
      if (day < rules.start || day > rules.end) fail(403, `Check-ins run from ${rules.start} to ${rules.end}.`);
      q(`INSERT INTO checkins (user_id, day, at, photo) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, day) DO UPDATE SET at = excluded.at, photo = excluded.photo`,
        me.id, day, Date.now(), photo);
      return state(me);
    },
  };
  const open = new Set(['POST /api/join', 'POST /api/login', 'POST /api/logout']);
  const files = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/manifest.json': ['manifest.json', 'application/manifest+json'],
    '/icon.png': ['icon.png', 'image/png'],
    '/archivo.woff2': ['archivo.woff2', 'font/woff2'],
  };

  http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob: data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
    const send = (status, type, data, cache = 'no-store') => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache });
      res.end(data);
    };
    try {
      const url = req.url.split('?')[0];
      if (req.method === 'GET' && Object.hasOwn(files, url)) {
        const [file, type] = files[url];
        return send(200, type, fs.readFileSync(path.join(__dirname, 'public', file)), 'no-cache');
      }
      const key = `${req.method} ${url}`;
      const photoId = /^GET \/photo\/(\d+)$/.exec(key)?.[1];
      if (!photoId && !Object.hasOwn(routes, key)) fail(404, 'Not found.');
      const me = currentUser(req);
      if (!me && !open.has(key)) fail(401, 'Please log in.');
      if (photoId) {
        const [row] = q('SELECT photo FROM checkins WHERE id = ?', Number(photoId));
        if (!row) fail(404, 'Not found.');
        return send(200, 'image/jpeg', row.photo, 'private, max-age=86400');
      }
      send(200, 'application/json', JSON.stringify(await routes[key](req, res, me)));
    } catch (e) {
      if (!e.status) console.error(e);
      if (!res.headersSent) send(e.status || 500, 'application/json',
        JSON.stringify({ error: e.status ? e.message : 'Something broke. Try again.' }));
    }
  }).listen(env.PORT || 3000, () => {
    console.log(`Running at http://localhost:${env.PORT || 3000}\nInvite link: <your address>/?code=${invite}`);
  });
}
