// Online card payment through Paymob (Egypt). DISABLED until you put your keys in config.js.
// Nothing here ever marks a booking as paid by itself: a booking becomes "paid" ONLY when
// Paymob calls /api/paymob/callback with a valid HMAC signature saying the transaction succeeded.
//
// NOTE: this code follows Paymob's public "Unified Checkout / Intention API" docs but it has NOT been
// run against a live Paymob account (no keys were available when this was built). Test it in Paymob's
// test mode first (use their test card) before taking real payments.
const crypto = require('crypto');
const https = require('https');
const cfg = require('./config');

function enabled() {
  const p = cfg.PAYMOB;
  return !!(p.SECRET_KEY && p.PUBLIC_KEY && p.INTEGRATION_ID && p.HMAC_SECRET);
}

function post(host, pathname, headers, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = https.request({ host, path: pathname, method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }, headers) }, (res) => {
      let s = ''; res.on('data', (c) => (s += c));
      res.on('end', () => { try { const j = JSON.parse(s); res.statusCode < 300 ? resolve(j) : reject(new Error('paymob ' + res.statusCode)); } catch (e) { reject(e); } });
    });
    req.on('error', reject); req.setTimeout(15000, () => req.destroy(new Error('timeout'))); req.write(data); req.end();
  });
}

// Amount charged online = the deposit (booking.payment.amountDue), in EGP.
async function createCheckout(booking, settings) {
  const p = cfg.PAYMOB;
  const cents = Math.round(booking.payment.amountDue * 100);
  const [first, ...rest] = booking.name.split(' ');
  const r = await post('accept.paymob.com', '/v1/intention/', { Authorization: 'Token ' + p.SECRET_KEY }, {
    amount: cents, currency: p.CURRENCY || 'EGP', payment_methods: [Number(p.INTEGRATION_ID)],
    items: [{ name: 'Deposit ' + booking.ref, amount: cents, description: 'eX SALOON booking ' + booking.ref, quantity: 1 }],
    billing_data: { first_name: first || 'Client', last_name: rest.join(' ') || '-', phone_number: booking.phone, email: 'client@example.com', country: 'EG', city: 'Cairo', street: 'NA', building: 'NA', floor: 'NA', apartment: 'NA' },
    special_reference: booking.ref,
    redirection_url: cfg.PUBLIC_URL.replace(/\/$/, '') + '/thanks?ref=' + booking.ref,
    notification_url: cfg.PUBLIC_URL.replace(/\/$/, '') + '/api/paymob/callback',
  });
  return { orderId: r.intention_order_id || (r.id && String(r.id)), url: `https://accept.paymob.com/unifiedcheckout/?publicKey=${encodeURIComponent(p.PUBLIC_KEY)}&clientSecret=${encodeURIComponent(r.client_secret)}` };
}

// Paymob "transaction processed" callback HMAC (SHA512 over the documented field order).
function verifyCallback(body, query) {
  const t = body && body.obj;
  const given = (query && query.get('hmac')) || (body && body.hmac);
  if (!enabled() || !t || !given) return { ok: false };
  const get = (o, k) => k.split('.').reduce((a, x) => (a == null ? '' : a[x]), o);
  const keys = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
  const concat = keys.map((k) => String(get(t, k) == null ? '' : get(t, k))).join('');
  const mine = crypto.createHmac('sha512', cfg.PAYMOB.HMAC_SECRET).update(concat).digest('hex');
  let ok = false;
  try { ok = crypto.timingSafeEqual(Buffer.from(mine), Buffer.from(String(given))); } catch (e) { ok = false; }
  return { ok, success: ok && t.success === true && t.pending !== true, orderId: t.order && t.order.id, txnId: t.id };
}

module.exports = { enabled, createCheckout, verifyCallback };
