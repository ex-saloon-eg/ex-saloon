// eX SALOON - barbershop website server. Zero dependencies (Node 18+).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const payments = require('./payments');

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const UPLOADS = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(UPLOADS, { recursive: true });

// ---------------- storage ----------------
// Two backends: Upstash Redis over its HTTPS REST API when UPSTASH_REDIS_REST_URL +
// UPSTASH_REDIS_REST_TOKEN are set (survives hosts that wipe the disk, e.g. Render free),
// otherwise a single local JSON file in DATA_DIR (written atomically).
const KV_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const KV_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
if ((KV_URL && !KV_TOKEN) || (!KV_URL && KV_TOKEN)) {
  console.error('FATAL: set BOTH UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, or neither.');
  process.exit(1);
}
const useKv = !!(KV_URL && KV_TOKEN);
const KV_DOC = 'exsaloon_db_v1';
async function kvGet(key) {
  const r = await fetch(KV_URL + '/get/' + key, { headers: { Authorization: 'Bearer ' + KV_TOKEN } });
  if (!r.ok) throw new Error('Upstash GET failed: HTTP ' + r.status);
  return (await r.json()).result;
}
async function kvSet(key, val) {
  const r = await fetch(KV_URL + '/set/' + key, { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN, 'Content-Type': 'text/plain' }, body: val });
  if (!r.ok) throw new Error('Upstash SET failed: HTTP ' + r.status + ' (value ' + val.length + ' bytes)');
}
let db, storeBroken = false;
async function load() {
  let raw = null;
  if (useKv) {
    try { raw = await kvGet(KV_DOC); }
    catch (e) { console.error('FATAL: the external data store is set but unreachable: ' + e.message + '. Refusing to start (a local file would be wiped by the host and lose bookings).'); process.exit(1); }
  } else if (fs.existsSync(DB_FILE)) raw = fs.readFileSync(DB_FILE, 'utf8');
  db = raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(require('./seed')));
  db.settings = Object.assign({}, require('./seed').settings, db.settings);
  if (!Array.isArray(db.uploads)) db.uploads = [];
  if (!raw) save();
}
function save() {
  const raw = JSON.stringify(db);
  if (useKv) {
    kvSet(KV_DOC, raw).then(() => { storeBroken = false; }).catch((e) => { storeBroken = true; console.error('ERROR: data change NOT persisted to the external store: ' + e.message); });
  } else {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, DB_FILE);
  }
}
const uid = (p) => p + '_' + crypto.randomBytes(5).toString('hex');

// ---------------- auth ----------------
const sessions = new Map(); // token -> expiry
const fails = new Map();    // ip -> {n, until}
// ---------------- real client IP (behind a proxy) + login lockout window ----------------
const FAIL_WINDOW_MS = 10 * 60 * 1000; // failed attempts older than this are forgotten
const LOCK_MS = 5 * 60 * 1000;         // lock length after 5 failures from the same client
function clientIp(req) {
  // Render's proxy chain has more than one hop, so the LAST X-Forwarded-For entry is a Render-internal
  // proxy address shared by many users; keying the login lockout on it made everyone's attempts share one
  // counter and locked out people who never failed a login. The FIRST entry is the real client address
  // as seen by the outermost proxy, which is what the lockout must key on.
  const h = req.headers || {};
  const xff = String(Array.isArray(h['x-forwarded-for']) ? h['x-forwarded-for'].join(',') : h['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
  const ip = xff.length ? xff[0] : (req.socket && req.socket.remoteAddress) || 'unknown';
  return ip.replace(/^::ffff:/, '').slice(0, 64);
}
setInterval(() => { const t = Date.now(); for (const [k, v] of fails) if (v.until <= t && t - (v.at || 0) > FAIL_WINDOW_MS) fails.delete(k); }, 5 * 60 * 1000).unref();
function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 32).toString('hex'); }
function adminEnabled() { return !!(db.adminHash || cfg.ADMIN_PASSWORD); }
function checkPassword(pw) {
  if (db.adminHash) return crypto.timingSafeEqual(Buffer.from(hashPw(pw, db.adminSalt), 'hex'), Buffer.from(db.adminHash, 'hex'));
  if (!cfg.ADMIN_PASSWORD) return false;
  const a = crypto.createHash('sha256').update(String(pw)).digest();
  const b = crypto.createHash('sha256').update(String(cfg.ADMIN_PASSWORD)).digest();
  return crypto.timingSafeEqual(a, b);
}
function isAdmin(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const exp = sessions.get(t);
  if (!exp || exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}

// ---------------- helpers ----------------
const upCache = new Map(); // name -> {buf, mime} for KV-served uploads
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' }, headers));
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function json(req, limit) { const b = await readBody(req, limit); return b.length ? JSON.parse(b.toString('utf8')) : {}; }
const str = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const addDays = (date, n) => { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const crossesMidnight = () => toMin(db.settings.closeTime) <= toMin(db.settings.openTime);
// business day starts at openTime: a time before opening (00:30) happens on the next calendar day
const realDate = (date, time) => (crossesMidnight() && toMin(time) < toMin(db.settings.openTime) ? addDays(date, 1) : date);
function normPhone(p) { return str(p, 30).replace(/[^\d+]/g, ''); }
function validPhone(p) { return /^\+?\d{9,15}$/.test(p); }
function cairoNow() {
  // current date/time in Cairo, as {date:'YYYY-MM-DD', min:minutes}
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, min: (Number(g('hour')) % 24) * 60 + Number(g('minute')) };
}
function dayOfWeek(date) { return new Date(date + 'T12:00:00Z').getUTCDay(); }

function queueInfo() {
  const waiting = db.queue.filter((q) => q.status === 'waiting');
  const serving = db.queue.filter((q) => q.status === 'serving').length;
  return { waiting: waiting.length, serving, estimatedMinutes: waiting.length * num(db.settings.minutesPerClient, 25), open: !!db.settings.queueOpen };
}
function paymentMethods() {
  const s = db.settings, m = [];
  if (s.payOnArrival) m.push({ id: 'arrival', label: 'الدفع عند الوصول', note: 'تدفع كاش أو كارت في الصالون بعد الخدمة.' });
  if (s.depositEnabled) m.push({ id: 'deposit', label: `عربون ${s.depositPercent}% (تحويل)`, note: s.depositInstructions });
  if (payments.enabled()) m.push({ id: 'card', label: 'دفع أونلاين بالكارت', note: 'دفع آمن عن طريق Paymob.' });
  return m;
}
function publicItems() { return db.items.filter((i) => i.active); }
function itemsTotal(ids) {
  const found = ids.map((id) => db.items.find((i) => i.id === id && i.active && ['hair', 'beard', 'service', 'package'].includes(i.cat))).filter(Boolean);
  return { found, total: found.reduce((a, i) => a + i.price, 0), mins: found.reduce((a, i) => a + (i.mins || 30), 0) };
}
function busySlots(date, barberId) {
  return db.bookings.filter((b) => b.date === date && b.barberId === barberId && !['cancelled', 'noshow'].includes(b.status));
}
function freeSlots(date, barberId, mins) {
  const s = db.settings, step = num(s.slotMinutes, 30) || 30;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  if ((s.closedDays || []).includes(dayOfWeek(date))) return [];
  const open = toMin(s.openTime), need = Math.max(mins || step, step);
  let close = toMin(s.closeTime);
  if (close <= open) close += 1440; // closing time crosses midnight
  const now = cairoNow();
  const out = [];
  const busy = busySlots(date, barberId).map((b) => {
    let bt = toMin(b.time);
    if (bt < open) bt += 1440; // a booking after midnight belongs to this business day
    return [bt, bt + b.mins];
  });
  for (let t = open; t + need <= close; t += step) {
    if (date < now.date || (date === now.date && t < now.min + 15)) continue;
    if (busy.some(([a, b]) => t < b && t + need > a)) continue;
    out.push(fromMin(t % 1440));
  }
  return out;
}

// ---------------- owner alert (optional): WhatsApp via CallMeBot free API ----------------
// Set CALLMEBOT_PHONE (owner's WhatsApp number with country code) and CALLMEBOT_APIKEY. If unset, nothing happens.
const CMB_PHONE = process.env.CALLMEBOT_PHONE || '', CMB_KEY = process.env.CALLMEBOT_APIKEY || '';
function notifyOwner(text) {
  if (!CMB_PHONE || !CMB_KEY) return;
  try {
    const u = 'https://api.callmebot.com/whatsapp.php?phone=' + encodeURIComponent(CMB_PHONE) + '&text=' + encodeURIComponent(text) + '&apikey=' + encodeURIComponent(CMB_KEY);
    fetch(u, { signal: AbortSignal.timeout(10000) }).then((r) => { if (!r.ok) console.error('owner alert failed: HTTP ' + r.status); }).catch((e) => console.error('owner alert failed: ' + e.message));
  } catch (e) { console.error('owner alert failed: ' + e.message); }
}
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
// "الأربعاء 2 ديسمبر 2026" from the real calendar date. A time before opening time (after-midnight slot) belongs to the next calendar day.
function dayLabel(date, time, openTime) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date)); if (!m) return String(date);
  const tm = (x) => { const [h, mi] = String(x).split(':').map(Number); return h * 60 + mi; };
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  if (time && openTime && /^\d{2}:\d{2}$/.test(time) && /^\d{2}:\d{2}$/.test(openTime) && tm(time) < tm(openTime)) d.setUTCDate(d.getUTCDate() + 1);
  return AR_DAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + AR_MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}
function alertBooking(bk) {
  notifyOwner('حجز جديد ' + bk.ref + '\nالخدمة: ' + bk.items.map((i) => i.name).join(' + ') + '\nالتاريخ: ' + dayLabel(bk.date, bk.time, db.settings.openTime) + '\nالميعاد: ' + bk.time + '\nالحلاق: ' + bk.barberName + '\nالعميل: ' + bk.name + '\nالموبايل: ' + bk.phone + (bk.payMethod === 'card' ? '\n(دفع بالكارت: في انتظار تأكيد الدفع)' : ''));
}
function alertQueue(q) {
  notifyOwner('عميل جديد في قائمة الانتظار\nالاسم: ' + q.name + '\nالموبايل: ' + q.phone + (q.service ? '\nالخدمة: ' + q.service : ''));
}

// ---------------- limit: same person (name + phone) max 2 bookings per appointment date ----------------
const MAX_BOOKINGS_PER_PERSON_PER_DAY = 2;
function canonPhone(p) {
  let d = String(p == null ? '' : p).replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0)).replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(2);        // 0020 10... -> 20 10...
  else if (d.startsWith('0')) d = '20' + d.slice(1); // 010... -> 2010...
  return d;
}
function canonName(n) { return String(n == null ? '' : n).replace(/\s+/g, ' ').trim().toLowerCase(); }
function bookingsByPersonOnDate(name, phone, date) {
  const cn = canonName(name), cp = canonPhone(phone);
  return db.bookings.filter((x) => x.date === date && x.status !== 'cancelled' && canonName(x.name) === cn && canonPhone(x.phone) === cp).length;
}

// ---------------- API ----------------
async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  const ip = clientIp(req);

  // ---- public ----
  if (p === '/api/public' && m === 'GET') {
    const { adminHash, adminSalt, ...s } = db.settings;
    return send(res, 200, { settings: s, items: publicItems(), barbers: db.barbers.filter((b) => b.active), queue: queueInfo(), payments: paymentMethods() });
  }
  if (p === '/api/queue' && m === 'GET') return send(res, 200, queueInfo());
  if (p === '/api/slots' && m === 'GET') {
    const date = url.searchParams.get('date'), mins = num(url.searchParams.get('mins'), 30);
    let barberId = url.searchParams.get('barber');
    const barbers = db.barbers.filter((b) => b.active);
    if (!barbers.length) return send(res, 200, { slots: [] });
    if (barberId && barberId !== 'any') return send(res, 200, { slots: freeSlots(date, barberId, mins) });
    const set = new Set();
    barbers.forEach((b) => freeSlots(date, b.id, mins).forEach((t) => set.add(t)));
    const openM = toMin(db.settings.openTime);
    const ord = (t) => { const m = toMin(t); return m < openM ? m + 1440 : m; };
    return send(res, 200, { slots: [...set].sort((a, b) => ord(a) - ord(b)) });
  }
  if (p === '/api/book' && m === 'POST') {
    const b = await json(req);
    const { found, total, mins } = itemsTotal(Array.isArray(b.items) ? b.items.slice(0, 10) : []);
    if (!found.length) return send(res, 400, { error: 'اختار خدمة واحدة على الأقل.' });
    const name = str(b.name, 60), phone = normPhone(b.phone);
    if (name.length < 2) return send(res, 400, { error: 'اكتب اسمك.' });
    if (!validPhone(phone)) return send(res, 400, { error: 'رقم الموبايل غير صحيح.' });
    const date = str(b.date, 10), time = str(b.time, 5);
    if (bookingsByPersonOnDate(name, phone, date) >= MAX_BOOKINGS_PER_PERSON_PER_DAY) return send(res, 409, { error: 'انت حاجز قبل كده في اليوم ده. مسموح بحجزين فقط في اليوم للشخص الواحد، ولو محتاج تعديل كلم الصالون.' });
    if (!freeSlots(date, 'x', mins).length && !db.barbers.length) return send(res, 400, { error: 'لا يوجد حلاقين متاحين.' });
    let barberId = str(b.barberId, 40);
    const barbers = db.barbers.filter((x) => x.active);
    const candidates = barberId && barberId !== 'any' ? barbers.filter((x) => x.id === barberId) : barbers;
    const chosen = candidates.find((x) => freeSlots(date, x.id, mins).includes(time));
    if (!chosen) return send(res, 409, { error: 'الميعاد ده اتحجز أو غير متاح. اختار ميعاد تاني.' });
    const methods = paymentMethods().map((x) => x.id);
    let payMethod = methods.includes(b.payMethod) ? b.payMethod : methods[0] || 'arrival';
    if (total <= 0) payMethod = 'arrival'; // no price set yet: nothing to take a deposit on
    const deposit = payMethod === 'deposit' || payMethod === 'card' ? Math.ceil((total * num(db.settings.depositPercent, 30)) / 100) : 0;
    const bk = {
      id: uid('bk'), ref: 'EX' + crypto.randomInt(10000, 99999), createdAt: new Date().toISOString(),
      items: found.map((i) => ({ id: i.id, name: i.name, price: i.price })), total, mins, date, time,
      barberId: chosen.id, barberName: chosen.name, name, phone, notes: str(b.notes, 300),
      status: 'pending', payMethod,
      // payment status is ALWAYS recorded truthfully: nothing is "paid" until money really arrives.
      payment: { method: payMethod, amountDue: payMethod === 'card' ? deposit : payMethod === 'deposit' ? deposit : total, deposit, status: payMethod === 'arrival' ? 'pay_on_arrival' : 'awaiting_payment', reference: '' },
    };
    if (payMethod === 'card') {
      try {
        const r = await payments.createCheckout(bk, db.settings);
        bk.payment.gatewayOrder = r.orderId;
        db.bookings.push(bk); save(); alertBooking(bk);
        return send(res, 200, { ok: true, booking: pubBooking(bk), checkoutUrl: r.url });
      } catch (e) { return send(res, 502, { error: 'تعذر فتح صفحة الدفع الآن. اختار طريقة دفع تانية.' }); }
    }
    db.bookings.push(bk); save(); alertBooking(bk);
    return send(res, 200, { ok: true, booking: pubBooking(bk) });
  }
  if (p === '/api/booking/reference' && m === 'POST') { // client adds transfer reference to a deposit booking
    const b = await json(req);
    const bk = db.bookings.find((x) => x.ref === str(b.ref, 12) && x.phone === normPhone(b.phone));
    if (!bk || bk.payment.method !== 'deposit') return send(res, 404, { error: 'لم يتم العثور على الحجز.' });
    bk.payment.reference = str(b.reference, 60); bk.payment.status = 'reported'; save();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/queue/join' && m === 'POST') {
    const b = await json(req);
    if (!db.settings.queueOpen) return send(res, 400, { error: 'قائمة الانتظار مقفولة حاليا.' });
    const name = str(b.name, 60), phone = normPhone(b.phone);
    if (name.length < 2 || !validPhone(phone)) return send(res, 400, { error: 'اكتب الاسم ورقم موبايل صحيح.' });
    if (db.queue.some((q) => q.phone === phone && ['waiting', 'serving'].includes(q.status))) return send(res, 409, { error: 'انت مسجل بالفعل في قائمة الانتظار.' });
    const item = db.items.find((i) => i.id === b.itemId);
    const q = { id: uid('q'), createdAt: new Date().toISOString(), name, phone, service: item ? item.name : str(b.service, 80), status: 'waiting', source: 'web' };
    db.queue.push(q); save(); alertQueue(q);
    const pos = db.queue.filter((x) => x.status === 'waiting').length;
    return send(res, 200, { ok: true, position: pos, estimatedMinutes: pos * num(db.settings.minutesPerClient, 25) });
  }
  if (p === '/api/paymob/callback' && m === 'POST') {
    const body = await json(req);
    const r = payments.verifyCallback(body, url.searchParams);
    if (!r.ok) return send(res, 400, { error: 'bad signature' });
    const bk = db.bookings.find((x) => x.payment.gatewayOrder && String(x.payment.gatewayOrder) === String(r.orderId));
    if (bk && r.success) { bk.payment.status = 'paid'; bk.payment.reference = String(r.txnId); bk.status = bk.status === 'pending' ? 'confirmed' : bk.status; save(); }
    return send(res, 200, { ok: true });
  }

  // ---- admin login ----
  if (p === '/api/admin/login' && m === 'POST') {
    const f = fails.get(ip) || { n: 0, until: 0, at: 0 }; if (f.until <= Date.now() && Date.now() - (f.at || 0) > FAIL_WINDOW_MS) f.n = 0;
    if (f.until > Date.now()) return send(res, 429, { error: 'محاولات كتير. حاول بعد شوية.' });
    if (!adminEnabled()) return send(res, 503, { error: 'لوحة التحكم غير مفعّلة. اضبط متغير البيئة ADMIN_PASSWORD على الخادم.' });
    const b = await json(req);
    if (!str(b.password, 200) || !checkPassword(str(b.password, 200))) {
      f.n++; f.at = Date.now(); if (f.n >= 5) { f.until = Date.now() + LOCK_MS; f.n = 0; } fails.set(ip, f);
      return send(res, 401, { error: 'كلمة السر غير صحيحة.' });
    }
    fails.delete(ip);
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, Date.now() + 12 * 3600 * 1000);
    return send(res, 200, { token });
  }

  if (!p.startsWith('/api/admin/')) return send(res, 404, { error: 'not found' });
  if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });

  // ---- admin ----
  if (p === '/api/admin/all' && m === 'GET') {
    const { adminHash, adminSalt, ...s } = db.settings;
    return send(res, 200, { settings: s, items: db.items, barbers: db.barbers, bookings: db.bookings.map((b) => ({ ...b, date: realDate(b.date, b.time) })).sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1)), queue: db.queue, paymobReady: payments.enabled() });
  }
  if (p === '/api/admin/logout' && m === 'POST') { sessions.delete((req.headers.authorization || '').replace(/^Bearer\s+/i, '')); return send(res, 200, { ok: true }); }
  if (p === '/api/admin/password' && m === 'POST') {
    const b = await json(req);
    if (!checkPassword(str(b.current, 200))) return send(res, 400, { error: 'كلمة السر الحالية غير صحيحة.' });
    if (str(b.next, 200).length < 8) return send(res, 400, { error: 'كلمة السر الجديدة لازم تكون 8 حروف على الأقل.' });
    db.adminSalt = crypto.randomBytes(16).toString('hex'); db.adminHash = hashPw(str(b.next, 200), db.adminSalt); save();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/settings' && m === 'PUT') {
    const b = await json(req), s = db.settings;
    const textKeys = ['name', 'nameEn', 'tagline', 'phone', 'whatsapp', 'address', 'mapUrl', 'openTime', 'closeTime', 'heroTitle', 'heroText', 'depositInstructions', 'instagram', 'facebook'];
    textKeys.forEach((k) => { if (k in b) s[k] = str(b[k], k === 'heroText' || k === 'depositInstructions' ? 500 : 200); });
    if ('slotMinutes' in b) s.slotMinutes = Math.min(120, Math.max(10, num(b.slotMinutes, 30)));
    if ('minutesPerClient' in b) s.minutesPerClient = Math.min(240, num(b.minutesPerClient, 25));
    if ('depositPercent' in b) s.depositPercent = Math.min(100, num(b.depositPercent, 30));
    ['queueOpen', 'payOnArrival', 'depositEnabled'].forEach((k) => { if (k in b) s[k] = !!b[k]; });
    if (Array.isArray(b.closedDays)) s.closedDays = b.closedDays.map(Number).filter((d) => d >= 0 && d <= 6);
    save(); return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/upload' && m === 'POST') {
    const buf = await readBody(req, 4e6);
    let ext = null;
    if (buf.slice(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ext = '.jpg';
    else if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = '.png';
    else if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') ext = '.webp';
    if (!ext) return send(res, 400, { error: 'الصورة لازم تكون JPG أو PNG أو WEBP.' });
    const name = uid('img') + ext;
    const mime = MIME[ext] || 'image/jpeg';
    if (useKv) {
      try { await kvSet('exsaloon_up_' + name, buf.toString('base64')); }
      catch (e) { console.error('upload persist failed: ' + e.message); return send(res, 502, { error: 'تعذر حفظ الصورة في مخزن البيانات. حاول مرة أخرى.' }); }
    } else {
      fs.writeFileSync(path.join(UPLOADS, name), buf);
    }
    db.uploads.push({ name, mime, size: buf.length, at: new Date().toISOString() });
    if (db.uploads.length > 60) db.uploads = db.uploads.slice(-60);
    save();
    return send(res, 200, { url: '/uploads/' + name });
  }
  // generic CRUD for items / barbers
  const crud = { items: { list: db.items, fields: ['cat', 'name', 'en', 'desc', 'price', 'mins', 'image', 'focus', 'active'], pre: 'i' }, barbers: { list: db.barbers, fields: ['name', 'title', 'image', 'focus', 'active'], pre: 'b' } };
  const mm = p.match(/^\/api\/admin\/(items|barbers)(?:\/([\w-]+))?$/);
  if (mm) {
    const c = crud[mm[1]], idv = mm[2];
    const clean = (b, cur) => {
      const o = Object.assign({}, cur);
      c.fields.forEach((k) => {
        if (!(k in b)) return;
        if (k === 'price' || k === 'mins') o[k] = num(b[k], 0);
        else if (k === 'active') o[k] = !!b[k];
        else if (k === 'desc') o[k] = str(b[k], 400);
        else if (k === 'image') { const v = str(b[k], 300); o[k] = v === '' && mm[1] === 'barbers' ? '' : /^(\/img\/|\/uploads\/|https:\/\/)[\w\-./%?=&]+$/.test(v) ? v : (cur || {})[k] || ''; }
        else if (k === 'cat') o[k] = ['hair', 'beard', 'service', 'package', 'scissors', 'clippers'].includes(b[k]) ? b[k] : (cur || {}).cat || 'service';
        else o[k] = str(b[k], 120);
      });
      return o;
    };
    if (m === 'POST' && !idv) {
      const b = await json(req); const o = clean(b, { active: true, price: 0, mins: 30, focus: '50% 50%', cat: 'service' });
      if (!o.name) return send(res, 400, { error: 'الاسم مطلوب.' });
      o.id = uid(c.pre); c.list.push(o); save(); return send(res, 200, o);
    }
    const idx = c.list.findIndex((x) => x.id === idv);
    if (idx < 0) return send(res, 404, { error: 'not found' });
    if (m === 'PUT') { const b = await json(req); c.list[idx] = clean(b, c.list[idx]); save(); return send(res, 200, c.list[idx]); }
    if (m === 'DELETE') { c.list.splice(idx, 1); save(); return send(res, 200, { ok: true }); }
  }
  const bm = p.match(/^\/api\/admin\/bookings(?:\/([\w-]+))?$/);
  if (bm) {
    const idv = bm[1];
    if (m === 'POST' && !idv) { // manual booking added by the owner (phone/walk-in)
      const b = await json(req);
      const { found, total, mins } = itemsTotal(Array.isArray(b.items) ? b.items : []);
      const barber = db.barbers.find((x) => x.id === b.barberId) || db.barbers[0];
      if (!found.length || !str(b.name) || !/^\d{4}-\d{2}-\d{2}$/.test(str(b.date)) || !/^\d{2}:\d{2}$/.test(str(b.time))) return send(res, 400, { error: 'بيانات ناقصة.' });
      const bk = { id: uid('bk'), ref: 'EX' + crypto.randomInt(10000, 99999), createdAt: new Date().toISOString(), items: found.map((i) => ({ id: i.id, name: i.name, price: i.price })), total, mins, date: str(b.date), time: str(b.time), barberId: barber ? barber.id : '', barberName: barber ? barber.name : '', name: str(b.name, 60), phone: normPhone(b.phone), notes: str(b.notes, 300), status: 'confirmed', payMethod: 'arrival', payment: { method: 'arrival', amountDue: total, deposit: 0, status: 'pay_on_arrival', reference: '' } };
      db.bookings.push(bk); save(); return send(res, 200, bk);
    }
    const bk = db.bookings.find((x) => x.id === idv);
    if (!bk) return send(res, 404, { error: 'not found' });
    if (m === 'PATCH') {
      const b = await json(req);
      if (['pending', 'confirmed', 'done', 'cancelled', 'noshow'].includes(b.status)) bk.status = b.status;
      if (['pay_on_arrival', 'awaiting_payment', 'reported', 'paid', 'refunded'].includes(b.paymentStatus)) bk.payment.status = b.paymentStatus;
      save(); return send(res, 200, bk);
    }
    if (m === 'DELETE') { db.bookings.splice(db.bookings.indexOf(bk), 1); save(); return send(res, 200, { ok: true }); }
  }
  const qm = p.match(/^\/api\/admin\/queue(?:\/([\w-]+))?$/);
  if (qm) {
    const idv = qm[1];
    if (m === 'POST' && !idv) {
      const b = await json(req);
      if (!str(b.name)) return send(res, 400, { error: 'الاسم مطلوب.' });
      const q = { id: uid('q'), createdAt: new Date().toISOString(), name: str(b.name, 60), phone: normPhone(b.phone), service: str(b.service, 80), status: 'waiting', source: 'walkin' };
      db.queue.push(q); save(); return send(res, 200, q);
    }
    if (m === 'DELETE' && idv === 'done') { db.queue = db.queue.filter((q) => ['waiting', 'serving'].includes(q.status)); save(); return send(res, 200, { ok: true }); }
    const q = db.queue.find((x) => x.id === idv);
    if (!q) return send(res, 404, { error: 'not found' });
    if (m === 'PATCH') { const b = await json(req); if (['waiting', 'serving', 'done', 'left'].includes(b.status)) q.status = b.status; save(); return send(res, 200, q); }
    if (m === 'DELETE') { db.queue.splice(db.queue.indexOf(q), 1); save(); return send(res, 200, { ok: true }); }
  }
  return send(res, 404, { error: 'not found' });
}
function pubBooking(b) { return { ref: b.ref, date: realDate(b.date, b.time), time: b.time, barberName: b.barberName, total: b.total, items: b.items, payment: b.payment }; }

// ---------------- static ----------------
function serveFile(res, file, cache) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    send(res, 200, buf, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cache });
  });
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let p = decodeURIComponent(url.pathname);
    if (p === '/admin' || p === '/admin/') p = '/admin.html';
    if (p === '/') p = '/index.html';
    if (p === '/thanks') p = '/thanks.html';
    if (p.startsWith('/uploads/') && useKv) {
      const name = p.slice(9);
      if (!/^[\w.-]+$/.test(name)) return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' });
      if (upCache.has(name)) return send(res, 200, upCache.get(name).buf, { 'Content-Type': upCache.get(name).mime, 'Cache-Control': 'public, max-age=31536000, immutable' });
      const meta = db.uploads.find((u) => u.name === name);
      if (!meta) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      try {
        const b64 = await kvGet('exsaloon_up_' + name);
        if (!b64) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
        const rec = { buf: Buffer.from(b64, 'base64'), mime: meta.mime };
        if (upCache.size > 200) upCache.clear();
        upCache.set(name, rec);
        return send(res, 200, rec.buf, { 'Content-Type': rec.mime, 'Cache-Control': 'public, max-age=31536000, immutable' });
      } catch (e) { return send(res, 502, 'Store error', { 'Content-Type': 'text/plain; charset=utf-8' }); }
    }
    const base = p.startsWith('/uploads/') ? UPLOADS : PUB;
    const rel = p.startsWith('/uploads/') ? p.slice(9) : p;
    const file = path.normalize(path.join(base, rel));
    if (!file.startsWith(base + path.sep)) return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' });
    serveFile(res, file, /\.(html|js|css)$/.test(file) ? 'no-cache' : 'public, max-age=86400');
  } catch (e) {
    send(res, 500, { error: 'خطأ في الخادم.' });
  }
});
load().then(() => {
  if (!adminEnabled()) console.warn('WARNING: ADMIN_PASSWORD is not set. Admin login is DISABLED until the ADMIN_PASSWORD environment variable is configured.');
  if (!useKv) console.warn('NOTE: using the local JSON file store (' + DB_FILE + '). On hosts that wipe the disk (e.g. Render free tier) bookings and admin edits are lost on restart. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for a persistent store.');
  if (!payments.enabled()) console.log('Paymob keys not set: card payment stays hidden; deposit instructions are shown instead.');
  server.listen(cfg.PORT, () => console.log('eX SALOON running on http://localhost:' + cfg.PORT + '  (admin: /admin)  store: ' + (useKv ? 'Upstash Redis' : 'local file')));
});
