(() => {
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ph = (s) => esc(s).replace(/(?:\+\s?20|0020)?\s*0?10\s*0?7404888/g, '<bdi dir="ltr" style="unicode-bidi:isolate;direction:ltr;display:inline-block">01007404888</bdi>');
const EGP = (n) => Number(n).toLocaleString('ar-EG');
const PR = (n) => (Number(n) > 0 ? `${EGP(n)}<small>ج.م</small>` : '<small style="font-size:.85rem;color:var(--gold)">السعر يتحدد في الصالون</small>');
const CATS = [['hair', 'قصات الشعر'], ['beard', 'الدقن'], ['service', 'خدمات الحلاقة'], ['package', 'الباقات']];
const TOOLCATS = [['scissors', 'المقصات'], ['clippers', 'الماكينات والترمر']];
let D = null, tab = 'hair', toolTab = 'scissors';
const B = { items: [], barber: 'any', date: '', time: '', pay: '' };
const MIN = (n) => (n ? `${n} دقيقة` : '');

async function jget(u) { const r = await fetch(u); return r.json(); }
async function jpost(u, b) { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'حصل خطأ'); return j; }

function card(i, tool) {
  const act = tool ? `<button class="btn" data-order="${esc(i.id)}">اطلب</button>` : `<button class="btn ${B.items.includes(i.id) ? 'on' : ''}" data-pick="${esc(i.id)}">${B.items.includes(i.id) ? 'تمت الإضافة ✓' : 'احجز'}</button>`;
  return `<article class="card rv"><div class="ph ${tool ? 'tool' : ''}"><img loading="lazy" src="${esc(i.image)}" alt="${esc(i.name)}" style="object-position:${esc(i.focus)}"></div>
  <div class="cb"><h3>${esc(i.name)}</h3><div class="en">${esc(i.en)}</div><p>${esc(i.desc)}</p>
  <div class="row"><div><span class="price">${PR(i.price)}</span>${i.mins ? `<div class="mins">${MIN(i.mins)}</div>` : ''}</div>${act}</div></div></article>`;
}
function tabs(el, list, cur, attr) {
  el.innerHTML = list.map(([k, l]) => `<button class="${k === cur ? 'on' : ''}" ${attr}="${k}">${l}</button>`).join('');
}
function renderMenu() {
  const ct = CATS.filter(([k]) => D.items.some((i) => i.cat === k));
  if (!ct.some(([k]) => k === tab) && ct.length) tab = ct[0][0];
  tabs($('#tabs'), ct, tab, 'data-tab'); $('#tabs').style.display = ct.length > 1 ? '' : 'none';
  $('#grid').innerHTML = D.items.filter((i) => i.cat === tab).map((i) => card(i)).join('') || '<p class="fine">قريبا</p>';
  const tt = TOOLCATS.filter(([k]) => D.items.some((i) => i.cat === k));
  if (!tt.some(([k]) => k === toolTab) && tt.length) toolTab = tt[0][0];
  tabs($('#toolTabs'), tt, toolTab, 'data-ttab'); $('#tools').style.display = tt.length ? '' : 'none'; $('#navTools').style.display = tt.length ? '' : 'none';
  $('#toolGrid').innerHTML = D.items.filter((i) => i.cat === toolTab).map((i) => card(i, true)).join('') || '<p class="fine">قريبا</p>';
}
function renderQueue() {
  const q = D.queue;
  $('#qNum').textContent = q.waiting.toLocaleString('ar-EG');
  $('#qEst').textContent = !q.open ? 'قائمة الانتظار مقفولة حاليا.' : q.waiting ? `وقت الانتظار المتوقع حوالي ${q.estimatedMinutes.toLocaleString('ar-EG')} دقيقة.` : 'مفيش انتظار دلوقتي، تعالى على طول!';
  $('#liveText').textContent = q.open ? (q.waiting ? `${q.waiting.toLocaleString('ar-EG')} في الانتظار الآن` : 'مفيش انتظار الآن، الصالون فاضي') : 'الصالون مقفول حاليا';
  $('#qForm button').disabled = !q.open;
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
function waLink(text) { return `https://wa.me/${D.settings.whatsapp}?text=${encodeURIComponent(text)}`; }
function mono(name) { const w = String(name || '').trim().split(/\s+/).filter(Boolean); const ch = (w.length > 1 ? w[w.length - 1] : (w[0] || '')).replace(/^ال/, '')[0]; return ch || 'eX'; }
function renderStatic() {
  const s = D.settings;
  $('#tagline').textContent = s.tagline; $('#heroTitle').textContent = s.heroTitle; $('#heroText').textContent = s.heroText;
  $('#cPhone').href = 'tel:' + s.phone.replace(/\s/g, ''); $('#cPhoneTxt').innerHTML = ph(s.phone); if (s.mapUrl && /^https:\/\//.test(s.mapUrl) && $('#mapBtn')) $('#mapBtn').href = s.mapUrl;
  $('#cWa').href = waLink('أهلا eX SALOON'); $('#waFab').href = waLink('أهلا eX SALOON');
  $('#cAddr').textContent = s.address;
  if (s.mapUrl && /^https:\/\//.test(s.mapUrl)) { $('#cAddr').outerHTML = `<a id="cAddr" href="${esc(s.mapUrl)}" target="_blank" rel="noopener"><b>${esc(s.address)}</b></a>`; }
  const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  $('#cHours').textContent = `${s.openTime} - ${s.closeTime}` + (s.closedDays.length ? ` (إجازة: ${s.closedDays.map((d) => days[d]).join('، ')})` : '');
  $('#qItem').innerHTML = '<option value="">الخدمة (اختياري)</option>' + D.items.filter((i) => ['hair', 'beard', 'service', 'package'].includes(i.cat)).map((i) => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('');
  $('#team-grid').innerHTML = D.barbers.map((b) => `<div class="tm rv"><div class="av">${b.image ? `<img loading="lazy" src="${esc(b.image)}" alt="${esc(b.name)}" style="object-position:${esc(b.focus)}">` : `<span class="mono">${esc(mono(b.name))}</span>`}</div><h3>${esc(b.name)}</h3><small>${esc(b.title)}</small></div>`).join('');
  $('#year').textContent = new Date().getFullYear();
}
// ---- booking ----
const bookable = () => D.items.filter((i) => ['hair', 'beard', 'service', 'package'].includes(i.cat));
const sel = () => B.items.map((id) => D.items.find((i) => i.id === id)).filter(Boolean);
function renderBook() {
  $('#bChips').innerHTML = bookable().map((i) => `<button type="button" class="chip ${B.items.includes(i.id) ? 'on' : ''}" data-pick="${esc(i.id)}">${esc(i.name)}${i.price > 0 ? `<small>${EGP(i.price)}</small>` : ''}</button>`).join('');
  $('#bBarbers').innerHTML = [{ id: 'any', name: 'أي حلاق متاح' }, ...D.barbers].map((b) => `<button type="button" class="chip ${B.barber === b.id ? 'on' : ''}" data-barber="${esc(b.id)}">${esc(b.name)}</button>`).join('');
  if (!$('#bDays').children.length) {
    const names = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    let h = '';
    for (let k = 0; k < 14; k++) {
      const d = new Date(Date.now() + k * 864e5);
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
      const dow = new Date(parts + 'T12:00:00Z').getUTCDay();
      const closed = D.settings.closedDays.includes(dow);
      h += `<button type="button" class="day" data-date="${parts}" ${closed ? 'disabled' : ''}><small>${k === 0 ? 'اليوم' : names[dow]}</small><b>${Number(parts.slice(8)).toLocaleString('ar-EG')}</b></button>`;
    }
    $('#bDays').innerHTML = h;
    const first = $('#bDays .day:not(:disabled)'); if (first) { first.classList.add('on'); B.date = first.dataset.date; }
  }
  summary(); loadSlots();
}
function summary() {
  const it = sel(), total = it.reduce((a, i) => a + i.price, 0);
  $('#bSum').innerHTML = it.length ? `${it.map((i) => esc(i.name)).join(' + ')}<br>${total > 0 ? `الإجمالي: <b class="t">${EGP(total)} ج.م</b>` : 'السعر يتحدد في الصالون'}` : 'اختار خدمة لعرض الإجمالي';
  const ok = D.payments.filter((p) => total > 0 || p.id === 'arrival');
  if (!ok.some((p) => p.id === B.pay)) B.pay = (ok[0] || {}).id || '';
  $('#bPays').innerHTML = ok.map((p) => `<label class="pay ${B.pay === p.id ? 'on' : ''}"><input type="radio" name="pay" value="${esc(p.id)}" ${B.pay === p.id ? 'checked' : ''}><div><b>${esc(p.label)}</b><span>${ph(p.note)}</span></div></label>`).join('');
  $('#bPick').style.display = it.length ? 'none' : '';
}
async function loadSlots() {
  const el = $('#bSlots'), it = sel();
  if (!it.length || !B.date) { el.innerHTML = '<p class="fine">اختار الخدمات واليوم لعرض المواعيد.</p>'; return; }
  const mins = it.reduce((a, i) => a + (i.mins || 30), 0);
  const j = await jget(`/api/slots?date=${B.date}&barber=${encodeURIComponent(B.barber)}&mins=${mins}`);
  if (!j.slots.includes(B.time)) B.time = '';
  // full grid of the day: free slots are selectable, the rest that are not simply past/outside hours show as taken
  const s = D.settings, step = Math.max(10, Number(s.slotMinutes) || 30), tm = (x) => { const [h, m] = String(x).split(':').map(Number); return h * 60 + m; };
  const open = tm(s.openTime), close = tm(s.closeTime), need = Math.max(mins || step, step);
  const nowC = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  const todayC = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const all = [];
  let closeEff = close;
  if (!isNaN(open) && !isNaN(close)) { if (closeEff <= open) closeEff += 1440; for (let t = open; t + need <= closeEff; t += step) {
    if (B.date < todayC || (B.date === todayC && t < tm(nowC) + 15)) continue;
    all.push(t);
  } }
  j.slots.forEach((t) => { const v = tm(t); const ext = (!isNaN(open) && v < open) ? v + 1440 : v; if (!all.includes(ext)) all.push(ext); });
  all.sort((a, b) => a - b);
  el.innerHTML = all.length ? all.map((t0) => { const tt = t0 % 1440; const t = String(Math.floor(tt / 60)).padStart(2, '0') + ':' + String(tt % 60).padStart(2, '0'); return j.slots.includes(t) ? `<button type="button" class="slot ${B.time === t ? 'on' : ''}" data-time="${t}">${t}</button>` : `<button type="button" class="slot taken" disabled aria-label="${t} محجوز">${t}<small>محجوز</small></button>`; }).join('') + (j.slots.length ? '' : '<p class="fine">كل المواعيد محجوزة في اليوم ده. جرّب يوم تاني.</p>') : '<p class="fine">مفيش مواعيد متاحة في اليوم ده. جرّب يوم تاني.</p>';
}
function toggle(id) {
  B.items = B.items.includes(id) ? B.items.filter((x) => x !== id) : [...B.items, id];
  renderMenu(); renderBook(); watchRv();
}
function modal(html) { $('#mbox').innerHTML = html; $('#modal').hidden = false; }
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-pick],[data-tab],[data-ttab],[data-barber],[data-date],[data-time],[data-order],[data-close],[data-lb]');
  if (!t) { if (e.target.id === 'modal') $('#modal').hidden = true; return; }
  const d = t.dataset;
  if (d.tab) { tab = d.tab; renderMenu(); watchRv(); }
  else if (d.ttab) { toolTab = d.ttab; renderMenu(); watchRv(); }
  else if (d.pick) { const was = B.items.includes(d.pick); toggle(d.pick); if (!was && t.closest('.card')) { const f = $('#bPick'); } }
  else if (d.barber) { B.barber = d.barber; B.time = ''; renderBook(); }
  else if (d.date) { B.date = d.date; B.time = ''; document.querySelectorAll('.day').forEach((x) => x.classList.toggle('on', x === t)); loadSlots(); }
  else if (d.time) { B.time = d.time; document.querySelectorAll('.slot').forEach((x) => x.classList.toggle('on', x === t)); }
  else if (d.order) { const i = D.items.find((x) => x.id === d.order); if (i) window.open(waLink(`أهلا eX SALOON، عايز أطلب: ${i.name} (${i.price} ج.م)`), '_blank', 'noopener'); }
  else if (d.close !== undefined) $('#modal').hidden = true;
  else if (d.lb !== undefined) lbOpenAt(Number(d.lb));
});
$('#bForm').addEventListener('change', (e) => { if (e.target.name === 'pay') { B.pay = e.target.value; document.querySelectorAll('.pay').forEach((x) => x.classList.toggle('on', x.querySelector('input').checked)); } });
$('#bForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, msg = $('#bMsg'); msg.className = 'msg'; msg.textContent = '';
  const fail = (m) => { msg.className = 'msg err'; msg.textContent = m; };
  if (!B.items.length) return fail('اختار خدمة واحدة على الأقل.');
  if (!B.date || !B.time) return fail('اختار اليوم والميعاد.');
  if (!f.name.value.trim() || !f.phone.value.trim()) return fail('اكتب الاسم ورقم الموبايل.');
  const btn = $('#bGo'); btn.disabled = true;
  try {
    const j = await jpost('/api/book', { items: B.items, barberId: B.barber, date: B.date, time: B.time, name: f.name.value, phone: f.phone.value, notes: f.notes.value, payMethod: B.pay });
    if (j.checkoutUrl) { location.href = j.checkoutUrl; return; }
    const b = j.booking, p = b.payment;
    let extra = '';
    if (p.method === 'deposit') extra = `<p>العربون المطلوب: <b style="color:var(--gold2)">${EGP(p.amountDue)} ج.م</b></p><p>${ph(D.payments.find((x) => x.id === 'deposit').note)}</p>
      <input id="refIn" placeholder="رقم عملية التحويل (اختياري)" dir="ltr"><button class="cta" id="refGo">إرسال رقم العملية</button><p class="msg" id="refMsg"></p>`;
    else extra = b.total > 0 ? `<p>الدفع عند الوصول: ${EGP(b.total)} ج.م</p>` : '<p>السعر يتحدد في الصالون والدفع عند الوصول.</p>';
    const waText = `أهلا eX SALOON، أنا حجزت من الموقع.\nالاسم: ${f.name.value.trim()}\nكود الحجز: ${b.ref}\nالخدمة: ${b.items.map((i) => i.name).join(' + ')}\nالتاريخ: ${dayLabel(b.date, b.time, D.settings.openTime)}\nالميعاد: ${b.time}${b.barberName ? '\nالحلاق: ' + b.barberName : ''}`;
    const waBtn = `<a class="cta" style="display:block;margin:.8rem 0;text-align:center" target="_blank" rel="noopener" href="https://wa.me/${esc(D.settings.whatsapp || '201007404888')}?text=${encodeURIComponent(waText)}">ابعت تأكيد الحجز على واتساب</a>`;
    modal(`<h3>تم تسجيل حجزك ✓</h3><div class="ref">${esc(b.ref)}</div><p>${esc(b.items.map((i) => i.name).join(' + '))}</p><p>${esc(dayLabel(b.date, b.time, D.settings.openTime))} - ${esc(b.time)} مع ${esc(b.barberName)}</p>${extra}${waBtn}<p class="fine">الحجز بيتأكد من الصالون. احتفظ بكود الحجز.</p><button class="ghost" style="margin-top:.6rem;background:none;cursor:pointer;font-family:inherit" data-close>تمام</button>`);
    if ($('#refGo')) $('#refGo').onclick = async () => { try { await jpost('/api/booking/reference', { ref: b.ref, phone: f.phone.value, reference: $('#refIn').value }); $('#refMsg').textContent = 'تم الإرسال، هنراجع التحويل ونأكد لك.'; } catch (er) { $('#refMsg').textContent = er.message; } };
    B.items = []; B.time = ''; f.reset(); renderMenu(); renderBook();
  } catch (er) { fail(er.message); loadSlots(); }
  btn.disabled = false;
});
$('#qForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, m = $('#qMsg'); m.className = 'msg';
  try {
    const j = await jpost('/api/queue/join', { name: f.name.value, phone: f.phone.value, itemId: f.itemId.value });
    m.textContent = `تم تسجيلك. ترتيبك ${j.position.toLocaleString('ar-EG')} والانتظار حوالي ${j.estimatedMinutes.toLocaleString('ar-EG')} دقيقة.`; f.reset(); refreshQueue();
  } catch (er) { m.className = 'msg err'; m.textContent = er.message; }
});
$('#burger').onclick = () => $('#nav').classList.toggle('open');
$('#nav').onclick = () => $('#nav').classList.remove('open');
async function refreshQueue() { try { D.queue = await jget('/api/queue'); renderQueue(); } catch (e) {} }
async function renderCredits() {
  try {
    const c = await jget('/img/credits.json');
    $('#credits').innerHTML = Object.values(c).map((x) => `<li>${esc(x.artist)} - ${esc(x.license)} - <a href="${esc(x.page)}" target="_blank" rel="noopener">Wikimedia Commons</a></li>`).join('');
  } catch (e) {}
}

// ---- gallery ----
const G = window.GALLERY || [];
let lbI = 0, lbOpen = false;
function renderGallery() {
  const on = G.length > 0;
  $('#gallery').style.display = on ? '' : 'none';
  const nv = $('#navGal'); if (nv) nv.style.display = on ? '' : 'none';
  if (!on) return;
  $('#galGrid').innerHTML = G.map((g, i) => `<button class="gi rv" data-lb="${i}" aria-label="افتح الصورة ${(i + 1).toLocaleString('ar-EG')}"><img loading="lazy" decoding="async" src="/img/gallery/${g.id}-t.jpg" alt="من شغل eX SALOON"></button>`).join('');
}
function lbShow(i) {
  lbI = (i + G.length) % G.length;
  const g = G[lbI], img = $('#lbImg');
  img.src = `/img/gallery/${g.id}-t.jpg`;
  const full = new Image();
  full.onload = () => { if (G[lbI] === g) img.src = `/img/gallery/${g.id}.jpg`; };
  full.src = `/img/gallery/${g.id}.jpg`;
  $('#lbCount').textContent = `صورة ${(lbI + 1).toLocaleString('ar-EG')} من ${G.length.toLocaleString('ar-EG')}`;
}
function lbOpenAt(i) { lbOpen = true; $('#lb').hidden = false; document.body.style.overflow = 'hidden'; lbShow(i); }
function lbClose() { lbOpen = false; $('#lb').hidden = true; document.body.style.overflow = ''; }
$('#lbX').onclick = lbClose;
$('#lbPrev').onclick = () => lbShow(lbI - 1);
$('#lbNext').onclick = () => lbShow(lbI + 1);
$('#lb').addEventListener('click', (e) => { if (e.target.id === 'lb') lbClose(); });
document.addEventListener('keydown', (e) => {
  if (!lbOpen) return;
  if (e.key === 'Escape') lbClose();
  if (e.key === 'ArrowRight') lbShow(lbI - 1);
  if (e.key === 'ArrowLeft') lbShow(lbI + 1);
});
let tsX = 0;
$('#lb').addEventListener('touchstart', (e) => { tsX = e.touches[0].clientX; }, { passive: true });
$('#lb').addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].clientX - tsX;
  if (Math.abs(dx) > 42) lbShow(lbI + (dx > 0 ? -1 : 1));
}, { passive: true });

// ---- reveal on scroll ----
const rvIO = new IntersectionObserver((es) => {
  es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); rvIO.unobserve(e.target); } });
}, { threshold: 0.07 });
function watchRv() {
  document.querySelectorAll('.rv:not(.in)').forEach((el, i) => {
    el.style.transitionDelay = Math.min((i % 4) * 70, 210) + 'ms';
    rvIO.observe(el);
  });
}

(async () => {
  D = await jget('/api/public');
  B.pay = (D.payments[0] || {}).id || '';
  renderStatic(); renderMenu(); renderQueue(); renderBook(); renderCredits(); renderGallery(); watchRv();
  setInterval(refreshQueue, 20000);
  // keep the floating WhatsApp button off the booking form and queue form so it never covers fields
  const fab = $('#waFab'), vis = new Set();
  const io = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? vis.add(e.target.id) : vis.delete(e.target.id))); fab.classList.toggle('away', vis.size > 0); }, { threshold: 0.02 });
  ['book', 'queue'].forEach((id) => io.observe(document.getElementById(id)));
})();
})();
