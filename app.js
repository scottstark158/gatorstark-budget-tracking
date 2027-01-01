import * as store from './store.js';

const $ = s => document.querySelector(s);
const app = $('#app'), sheet = $('#sheet'), toastBox = $('#toast');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const two = n => String(n).padStart(2, '0');
const isoDay = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const thisMonth = () => isoDay().slice(0, 7);
const shift = (m, n) => { const [y, mo] = m.split('-').map(Number); return isoDay(new Date(y, mo - 1 + n, 1)).slice(0, 7); };
const asDate = s => { const [y, m, d = 1] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const monthName = (m, short) => asDate(m).toLocaleDateString('en-US', { month: short ? 'short' : 'long', year: 'numeric' });
// Amounts are whole cents everywhere, so sums are exact.
const money = (c, whole) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-US',
  whole || c % 100 === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toCents = s => {
  const t = String(s).replace(/[$,\s]/g, '');
  return /^(\d{1,7}(\.\d{0,2})?|\.\d{1,2})$/.test(t) ? Math.round(Number(t) * 100) : null;
};

const first = shift(thisMonth(), -11);
const S = { user: undefined, budget: undefined, entries: null, meta: {}, error: '', view: 'month', month: thisMonth(), who: '', asked: false };
let today = isoDay();

/* ---------- numbers ---------- */
const cats = () => Object.entries(S.budget?.cats || {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
// A budget amount counts from the month it was set until the next change, so old months stay as they were.
function planned(cat, month) {
  const keys = Object.keys(cat.amounts || {}).sort();
  const key = keys.filter(k => k <= month).pop();
  return key ? cat.amounts[key] : 0; // nothing was budgeted before the first amount
}
// hidden holds the month a category was removed from the budget.
const isGone = (c, m) => Boolean(c.hidden) && m >= c.hidden;
const ofMonth = m => (S.entries || []).filter(e => e.month === m);
const INCOME = '_income'; // entries with this category add money instead of spending it
const sum = list => list.reduce((t, e) => t + e.cents, 0);
function summary(month) {
  const list = ofMonth(month), rows = cats().map(c => {
    const spent = sum(list.filter(e => e.cat === c.id)), gone = isGone(c, month), plan = gone ? 0 : planned(c, month);
    return { ...c, gone, spent, plan, left: plan - spent };
  }).filter(r => !r.gone || r.spent);
  const spend = rows.filter(r => r.group !== 'bill'), bills = rows.filter(r => r.group === 'bill');
  const tot = (a, k) => a.reduce((t, r) => t + r[k], 0);
  const extra = sum(list.filter(e => e.cat === INCOME)), base = tot(spend, 'plan'), spent = tot(spend, 'spent');
  // A bill that costs more than planned has to come out of spending money.
  const billOver = bills.reduce((t, r) => t + Math.max(0, r.spent - r.plan), 0), plan = base + extra - billOver;
  return { spend, bills, extra, base, billOver, plan, spent, left: plan - spent, billPlan: tot(bills, 'plan'), billSpent: tot(bills, 'spent') };
}
const person = uid => S.budget?.people?.[uid] || 'Someone';
const catName = id => id === INCOME ? 'Extra income' : S.budget?.cats?.[id]?.name || 'Removed category';
const pct = (a, b) => b > 0 ? Math.max(0, Math.min(100, a / b * 100)) : a > 0 ? 100 : 0;

/* ---------- small pieces ---------- */
let toastTimer;
function toast(text, label, fn) {
  toastBox.innerHTML = `<span>${esc(text)}</span>${label ? `<button>${esc(label)}</button>` : ''}`;
  if (label) toastBox.querySelector('button').onclick = () => { toastBox.className = ''; fn(); };
  toastBox.className = 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.className = '', label ? 6000 : 3500);
}
const write = p => Promise.resolve(p).catch(e => { console.error(e); toast("That didn't save. Check that this account is allowed, then try again."); });
const put = (e, msg, label, fn) => { write(store.saveEntry(e)); if (msg) toast(msg, label, fn); };
const monthBar = () => `<div class="mon"><button data-go="-1" aria-label="Previous month" ${S.month <= first ? 'disabled' : ''}>‹</button>
  <span>${monthName(S.month)}</span><button data-go="1" aria-label="Next month" ${S.month >= thisMonth() ? 'disabled' : ''}>›</button></div>`;
const syncNote = () => store.demo ? '<p class="pill">Preview. Made-up purchases, nothing is saved.</p>' : !navigator.onLine ? '<p class="pill">Offline. New entries will sync later.</p>' : S.meta.hasPendingWrites ? '<p class="pill">Syncing…</p>' : '';
const entryRow = (e, showCat = true) => `<button class="row" data-edit="${esc(e.id)}"><b>${esc(showCat ? catName(e.cat) : e.note || asDate(e.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</b>
  <span class="amt">${money(e.cents)}</span><small>${esc([showCat && e.note, !showCat && e.note && asDate(e.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })].filter(Boolean).join(''))}</small><small>${esc(person(e.by))}</small></button>`;

/* ---------- screens ---------- */
function monthView() {
  const m = summary(S.month), left = m.left, now = S.month === thisMonth();
  const d = new Date(), daysLeft = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1;
  const list = ofMonth(S.month).filter(e => e.cat !== INCOME && S.budget.cats[e.cat]?.group !== 'bill');
  const people = [...new Set(list.map(e => e.by))].map(u => [person(u), sum(list.filter(e => e.by === u))]).sort((a, b) => b[1] - a[1]);
  const side = now ? (left > 0 ? `about ${money(Math.floor(left / daysLeft), true)} a day` : '') : '';
  return `<header class="top">${monthBar()}<p>${left < 0 ? 'Over budget by' : now ? 'Left to spend' : 'Left over'}</p>
    <h1 class="big">${money(Math.abs(left), true)}</h1><span class="track"><i style="width:${pct(m.spent, m.plan)}%"></i></span>
    <p class="under"><span>${money(m.spent, true)} of ${money(m.plan, true)} spent</span><span>${side}</span></p>
    ${m.extra || m.billOver ? `<p class="under"><span>${money(m.base, true)} budget${m.extra ? ` + ${money(m.extra, true)} extra income` : ''}${m.billOver ? ` − ${money(m.billOver, true)} bills over plan` : ''}</span></p>` : ''}${syncNote()}</header>
  <section class="pad"><h2>Spending</h2>${m.spend.map(r => `<button class="row ${r.left < 0 ? 'over' : ''}" data-cat="${esc(r.id)}"><b>${esc(r.name)}</b>
    <span class="amt">${r.left < 0 ? money(-r.left, true) + ' over' : money(r.left, true) + ' left'}</span>
    <span class="track"><i style="width:${pct(r.spent, r.plan)}%"></i></span></button>`).join('')}
    ${people.length > 1 && people.every(p => p[1] > 0) ? `<div class="split">${people.map(([n, c]) => `<span style="flex:${c}">${esc(n)}<b>${money(c, true)}</b></span>`).join('')}</div>` : ''}</section>
  <section class="bills pad"><h2>Bills and savings</h2><p>${money(m.billSpent, true)} of ${money(m.billPlan, true)} paid</p>
    ${m.bills.map(r => `<button class="row ${r.spent ? 'done' : ''}" data-${r.spent ? 'cat' : 'pay'}="${esc(r.id)}"><b>${esc(r.name)}</b>
      <span class="amt">${r.spent ? 'Paid ' + money(r.spent) : money(r.plan)}</span></button>`).join('')}</section>
  <section class="pad"><h2>Extra income</h2><p class="note">Anything beyond the regular paychecks. It adds to what’s left to spend.</p>
    ${ofMonth(S.month).filter(e => e.cat === INCOME).map(e => entryRow(e, false)).join('')}<button class="btn alt" data-do="income">Add extra income</button></section>`;
}
function listView() {
  let list = ofMonth(S.month);
  const people = [...new Set(list.map(e => e.by))];
  if (!people.includes(S.who)) S.who = '';
  if (S.who) list = list.filter(e => e.by === S.who);
  list.sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  let day = '', html = '';
  for (const e of list) {
    if (e.date !== day) html += `<h3 class="day">${asDate(day = e.date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</h3>`;
    html += entryRow(e);
  }
  return `<header class="top">${monthBar()}<h2>Entries</h2>${syncNote()}</header><section class="pad">
    ${people.length > 1 ? `<div class="chips">${['', ...people].map(u => `<button data-who="${esc(u)}" aria-pressed="${u === S.who}">${u ? esc(person(u)) : 'Everyone'}</button>`).join('')}</div>` : ''}
    ${html || '<p class="note">Nothing logged this month. Tap + to add the first one.</p>'}</section>`;
}
function yearView() {
  const months = Array.from({ length: 12 }, (_, i) => shift(thisMonth(), -i)).filter(m => m === thisMonth() || ofMonth(m).length);
  return `<header class="top"><h2 style="padding-top:12px">Past months</h2></header><section class="pad">${months.map(k => {
    const m = summary(k), left = m.left;
    return `<button class="row ${left < 0 ? 'over' : ''}" data-month="${k}"><b>${monthName(k)}</b><span class="amt">${money(Math.abs(left), true)} ${left < 0 ? 'over' : 'left'}</span>
      <span class="track"><i style="width:${pct(m.spent, m.plan)}%"></i></span><small>${money(m.spent, true)} of ${money(m.plan, true)}</small><small>Bills ${money(m.billSpent, true)}</small></button>`;
  }).join('')}<p class="note">Spending only. Bills and savings are shown beside each month. Tap a month to open it.</p></section>`;
}
function budgetView() {
  const list = cats().filter(c => !c.hidden), now = thisMonth();
  const total = list.reduce((t, c) => t + planned(c, now), 0), income = S.budget.income || 0, extra = summary(now).extra;
  const block = (g, title) => `<h2 style="margin-top:24px">${title}</h2>${list.filter(c => (c.group === 'bill') === (g === 'bill')).map(c =>
    `<div class="bud"><button data-rename="${esc(c.id)}">${esc(c.name)}</button><input inputmode="decimal" id="b-${esc(c.id)}" data-amt="${esc(c.id)}" aria-label="${esc(c.name)} per month" value="${(planned(c, now) / 100).toFixed(2).replace('.00', '')}"></div>`).join('')}
    <button class="btn alt" data-new="${g}">Add a category</button>`;
  return `<header class="top"><h2 style="padding-top:12px">Monthly budget</h2><p>Changes count from ${monthName(now)} on.</p></header><section class="pad">
    ${block('spend', 'Spending')}${block('bill', 'Bills and savings')}
    <h2 style="margin-top:28px">Does it fit?</h2><div class="bud"><label for="income">Take-home a month</label><input id="income" inputmode="decimal" value="${(income / 100).toFixed(2).replace('.00', '')}"></div>
    <p class="sum"><span>Extra income in ${monthName(now)}</span><span>${money(extra)}</span></p><p class="sum"><span>Planned</span><span>${money(total)}</span></p>
    <p class="sum"><span>Left over</span><span class="${income + extra < total ? 'neg' : ''}">${money(income + extra - total)}</span></p>
    <h2 style="margin-top:28px">This phone</h2><label class="f" for="me">Your name</label><input id="me" maxlength="30" value="${esc(S.budget.people?.[S.user.uid])}">
    <button class="btn alt" data-do="csv">Export entries as a spreadsheet</button>
    <label class="btn alt" style="display:grid;place-items:center;cursor:pointer">Load a budget file<input id="file" type="file" accept=".json,application/json" hidden></label>
    <button class="btn alt warn" data-do="out">Sign out</button></section>`;
}
const views = { month: monthView, list: listView, year: yearView, budget: budgetView };
const signView = () => `<div class="sign"><form id="sign"><h1>Spending</h1><label class="f" for="email">Email</label><input id="email" type="email" autocomplete="username" autocapitalize="none" required>
  <label class="f" for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required><p class="err" id="signerr" role="alert"></p>
  <button class="btn">Sign in</button><button type="button" class="link" data-do="reset">Forgot password</button></form></div>`;
const message = (title, text, extra = '') => `<div class="sign"><div><h1>${title}</h1><p>${text}</p>${extra}</div></div>`;

let shown = '';
function render(force) {
  // Don't redraw a screen while someone is typing in it.
  if (!force && app.contains(document.activeElement) && document.activeElement.matches('input')) return;
  let html, key = S.view + S.month;
  if (!store.configured) html = message('Almost there', 'This app isn’t connected to its database yet. Fill in config.js with the values from Firebase.');
  else if (S.user === undefined) return;
  else if (!S.user) html = signView();
  else if (S.error) html = message('No access', esc(S.error), '<button class="btn" data-do="reload">Try again</button><button class="link" data-do="out">Sign out</button>');
  else if (S.budget === undefined || !S.entries) return void (app.innerHTML = '<p class="wait">Loading…</p>');
  else if (!S.budget?.cats) html = message('Add your budget', 'Load the budget file to start, or begin with an empty budget and type it in.',
    `<label class="btn" style="display:grid;place-items:center;cursor:pointer">Load a budget file<input id="file" type="file" accept=".json,application/json" hidden></label>
     <button class="link" data-do="empty">Start empty</button><button class="link" data-do="out">Sign out</button>`);
  else {
    const tab = (v, t) => `<button data-view="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${t}</button>`;
    html = `<main>${views[S.view]()}</main><nav><div>${tab('month', 'Month')}${tab('list', 'Entries')}<button class="add" data-do="add" aria-label="Add spending">+</button>${tab('year', 'Past')}${tab('budget', 'Budget')}</div></nav>`;
    if (!S.budget.people?.[S.user.uid] && !S.asked && !sheet.open) { S.asked = true; setTimeout(nameSheet); }
  }
  app.innerHTML = html;
  if (key !== shown) scrollTo(0, 0);
  shown = key;
}

/* ---------- sheets ---------- */
function openSheet(title, body) {
  sheet.innerHTML = `<div class="in"><div class="hd"><h2>${esc(title)}</h2><button data-do="close">Close</button></div>${body}</div>`;
  if (!sheet.open) sheet.showModal();
}
// Budget changes reach both phones, so each one is confirmed first.
function confirmBudget(lines, patch, done = 'Budget changed') {
  openSheet('Change the budget?', `${lines.map(l => `<p style="margin-top:12px;font-size:18px">${esc(l)}</p>`).join('')}
    <p class="note">This changes the budget for everyone, from ${monthName(thisMonth())} on. Earlier months stay as they were.</p>
    <button class="btn" id="yes">Change budget</button><button class="btn alt" data-do="close">Keep it as it is</button>`);
  $('#yes').onclick = () => { sheet.close(); write(store.mergeBudget(patch)); toast(done); };
}
function entrySheet(entry, preset = {}) {
  const old = entry?.id ? entry : null, v = { date: isoDay(), ...preset, ...entry };
  const options = cats().filter(c => !c.hidden || c.id === v.cat);
  const chip = c => `<button type="button" data-pick="${esc(c.id)}" aria-pressed="${c.id === v.cat}">${esc(c.name)}</button>`;
  const spend = options.filter(c => c.group !== 'bill'), bill = options.filter(c => c.group === 'bill');
  let cat = v.cat === INCOME ? null : v.cat, income = v.cat === INCOME, sent = false;
  openSheet(old ? 'Edit entry' : 'Add to the month', `<form id="entry" novalidate>
    <div class="chips"><button type="button" data-kind="" aria-pressed="${!income}">Spending</button><button type="button" data-kind="1" aria-pressed="${income}">Extra income</button></div>
    <input id="amount" inputmode="decimal" autocomplete="off" placeholder="$0" aria-label="Amount" value="${v.cents ? (Math.abs(v.cents) / 100).toFixed(2).replace('.00', '') : ''}">
    <div id="picks" ${income ? 'hidden' : ''}><div class="chips" role="group" aria-label="Category">${spend.map(chip).join('')}</div>
    <p class="f" style="margin-top:16px;font-weight:600;font-size:14px;color:var(--soft)">Bills and savings</p><div class="chips" style="margin-top:6px" role="group" aria-label="Bills and savings">${bill.map(chip).join('')}</div></div>
    <div class="two"><label class="f">Date<input id="date" type="date" value="${esc(v.date)}" min="${first}-01"></label><label class="f">Note<input id="note" maxlength="80" autocomplete="off" placeholder="Optional" value="${esc(v.note)}"></label></div>
    <label class="chk" id="refrow" ${income ? 'hidden' : ''}><input id="refund" type="checkbox" ${v.cents < 0 ? 'checked' : ''}> This is a refund</label>
    <p class="err" id="enterr" role="alert"></p><button class="btn">Save</button>${old ? '<button type="button" class="btn alt warn" id="del">Delete</button>' : ''}</form>`);
  const form = $('#entry');
  if (!old && !v.cents) $('#amount').focus();
  form.onclick = ev => {
    const k = ev.target.closest('[data-kind]'), b = ev.target.closest('[data-pick]');
    if (k) {
      income = Boolean(k.dataset.kind);
      form.querySelectorAll('[data-kind]').forEach(x => x.setAttribute('aria-pressed', x === k));
      $('#picks').hidden = $('#refrow').hidden = income;
    }
    if (!b) return;
    cat = b.dataset.pick;
    form.querySelectorAll('[data-pick]').forEach(x => x.setAttribute('aria-pressed', x === b));
  };
  if (old) $('#del').onclick = () => {
    sheet.close();
    write(store.removeEntry(old.id));
    toast(`Deleted ${money(old.cents)}`, 'Undo', () => put(old));
  };
  form.onsubmit = ev => {
    ev.preventDefault();
    if (sent) return;
    const cents = toCents($('#amount').value), date = $('#date').value;
    const fail = !cents ? 'Enter an amount, such as 42.18.' : !income && !cat ? 'Pick a category.' : !/^\d{4}-\d\d-\d\d$/.test(date) ? 'Pick a date.' : date < first + '-01' ? 'Pick a date within the past year.' : '';
    if (fail) return void ($('#enterr').textContent = fail);
    sent = true;
    const e = { ...(old || { id: store.newId(), by: S.user.uid, at: Date.now() }), cents: !income && $('#refund').checked ? -cents : cents, cat: income ? INCOME : cat, date, month: date.slice(0, 7), note: $('#note').value.trim() };
    sheet.close();
    if (income) return put(e, `Saved. ${money(cents)} added to what’s left`);
    const c = S.budget.cats[cat], left = planned(c, e.month) - sum(ofMonth(e.month).filter(x => x.cat === cat && x.id !== e.id)) - e.cents;
    put(e, c.group === 'bill' ? `Saved ${c.name}` : `Saved. ${c.name}: ${money(Math.abs(left), true)} ${left < 0 ? 'over' : 'left'}`);
  };
}
function catSheet(id) {
  const c = S.budget.cats[id], list = ofMonth(S.month).filter(e => e.cat === id).sort((a, b) => b.date.localeCompare(a.date));
  const spent = sum(list), plan = isGone(c, S.month) ? 0 : planned(c, S.month);
  openSheet(c.name, `<p>${money(spent)} of ${money(plan)} in ${monthName(S.month)}</p>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}
    ${list.map(e => entryRow(e, false)).join('') || '<p class="note">Nothing logged yet.</p>'}<button class="btn" data-addcat="${esc(id)}">Add to ${esc(c.name)}</button>`);
}
function nameSheet() {
  openSheet('What’s your name?', `<form id="nf"><p class="note">It shows next to what you log.</p><label class="f" for="nm">Name</label><input id="nm" maxlength="30" required autocomplete="given-name"><button class="btn">Save</button></form>`);
  $('#nf').onsubmit = ev => {
    ev.preventDefault();
    const n = $('#nm').value.trim();
    if (!n) return;
    sheet.close();
    write(store.mergeBudget({ people: { [S.user.uid]: n } }));
  };
}
function categorySheet(id, group) {
  const c = id && S.budget.cats[id];
  openSheet(c ? 'Edit category' : 'New category', `<form id="cf"><label class="f" for="cn">Name</label><input id="cn" maxlength="40" required value="${esc(c?.name)}">
    ${c ? `<label class="f" for="ct">What goes here</label><input id="ct" maxlength="200" value="${esc(c.note)}">` : '<label class="f" for="ca">Amount a month</label><input id="ca" inputmode="decimal" value="0">'}
    <p class="err" id="cerr" role="alert"></p><button class="btn">Save</button>${c ? '<button type="button" class="btn alt warn" id="hide">Remove from budget</button><p class="note">Entries already logged stay in past months.</p>' : ''}</form>`);
  const save = patch => { sheet.close(); write(store.mergeBudget(patch)); };
  if (c) $('#hide').onclick = () => confirmBudget([`Remove ${c.name} (${money(planned(c, thisMonth()))} a month)`], { cats: { [id]: { hidden: thisMonth() } } });
  $('#cf').onsubmit = ev => {
    ev.preventDefault();
    const name = $('#cn').value.trim(), cents = c ? 0 : toCents($('#ca').value);
    if (!name || cents === null) return void ($('#cerr').textContent = 'Enter a name and an amount.');
    if (c) return save({ cats: { [id]: { name, note: $('#ct').value.trim() } } });
    confirmBudget([`Add ${name}: ${money(cents)} a month`], { cats: { ['c' + store.newId().replace(/\W/g, '')]: { name, group, note: '', order: 1 + Math.max(0, ...cats().map(x => x.order ?? 0)), amounts: { [thisMonth()]: cents } } } });
  };
}

/* ---------- budget file and export ---------- */
async function loadFile(file) {
  try {
    const data = JSON.parse(await file.text()), now = thisMonth(), patch = { cats: {} };
    if (!Array.isArray(data.categories) || !data.categories.length) throw new Error('no categories');
    data.categories.forEach((c, i) => {
      if (!c.name || !Number.isFinite(c.amount) || c.amount < 0) throw new Error('bad category');
      const same = cats().find(x => x.name === c.name);
      const id = same?.id || c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'c' + i;
      patch.cats[id] = { name: c.name, group: c.group === 'bill' ? 'bill' : 'spend', note: c.note || '', order: i, hidden: false, amounts: { [now]: Math.round(c.amount * 100) } };
    });
    if (Number.isFinite(data.income)) patch.income = Math.round(data.income * 100);
    const done = `Loaded ${data.categories.length} categories`;
    if (!S.budget?.cats) { write(store.mergeBudget(patch)); toast(done); }
    else confirmBudget([`Load ${data.categories.length} categories from ${file.name}. Amounts with the same name are replaced.`], patch, done);
  } catch (e) { console.error(e); toast("That file isn't a budget file for this app."); }
}
async function exportCsv() {
  if (store.demo) return toast('Exporting works in the real app.');
  const cell = v => { v = String(v ?? ''); if (/^[=+@\t\r]|^-(?![\d.]+$)/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const rows = [...S.entries].sort((a, b) => a.date.localeCompare(b.date)).map(e => [e.date, e.cat === INCOME ? 'Income' : 'Spending', (e.cents / 100).toFixed(2), catName(e.cat), person(e.by), e.note]);
  const file = new File(['\ufeff' + [['Date', 'Type', 'Amount', 'Category', 'Who', 'Note'], ...rows].map(r => r.map(cell).join(',')).join('\r\n')], `spending-${isoDay()}.csv`, { type: 'text/csv' });
  if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const signErrors = { 'auth/network-request-failed': 'No connection. Try again when you’re online.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.', 'auth/operation-not-allowed': 'Email sign-in isn’t turned on in Firebase yet.' };
const actions = {
  add: () => entrySheet(null), income: () => entrySheet(null, { cat: INCOME, date: S.month === thisMonth() ? isoDay() : S.month + '-01' }), close: () => sheet.close(), csv: exportCsv, reload: () => location.reload(),
  empty: () => write(store.mergeBudget({ cats: { groceries: { name: 'Groceries', group: 'spend', order: 0, amounts: { [thisMonth()]: 0 } } } })),
  out: () => {
    const waiting = S.meta.hasPendingWrites;
    openSheet('Sign out?', `<p class="note">${waiting ? 'Some entries haven’t synced yet. Signing out now loses them.' : 'You’ll need your password to sign in again.'}</p><button class="btn alt warn" data-do="reallyout">Sign out</button>`);
  },
  reallyout: () => store.signOut().finally(() => location.reload()),
  reset: async () => {
    const email = $('#email').value.trim(), err = $('#signerr');
    if (!email) return void (err.textContent = 'Type your email first, then tap Forgot password.');
    try { await store.resetPassword(email); err.textContent = 'If that email has an account, a reset link is on its way.'; }
    catch (e) { err.textContent = signErrors[e.code] || 'That didn’t work. Check the email and try again.'; }
  }
};

/* ---------- events ---------- */
document.addEventListener('click', ev => {
  if (ev.target === sheet) return sheet.close();
  const b = ev.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.do) actions[d.do]();
  else if (d.view) { S.view = d.view; if (d.view === 'month') S.month = thisMonth(); render(true); }
  else if (d.go) { S.month = shift(S.month, Number(d.go)); render(true); }
  else if (d.month) { S.month = d.month; S.view = 'month'; render(true); }
  else if ('who' in d) { S.who = d.who; render(true); }
  else if (d.cat) catSheet(d.cat);
  else if (d.addcat || d.pay) {
    const id = d.addcat || d.pay, date = S.month === thisMonth() ? isoDay() : S.month + '-01';
    entrySheet(null, { cat: id, date, cents: d.pay ? planned(S.budget.cats[id], S.month) : 0 });
  }
  else if (d.edit) { const e = S.entries.find(x => x.id === d.edit); if (e) entrySheet(e); }
  else if (d.rename) categorySheet(d.rename);
  else if (d.new) categorySheet(null, d.new);
});
document.addEventListener('submit', async ev => {
  if (ev.target.id !== 'sign') return;
  ev.preventDefault();
  const btn = ev.target.querySelector('.btn');
  btn.disabled = true;
  try { await store.signIn($('#email').value.trim(), $('#pw').value); }
  catch (e) { $('#signerr').textContent = signErrors[e.code] || 'That email and password don’t match.'; btn.disabled = false; }
});
app.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'file') { if (t.files[0]) loadFile(t.files[0]); t.value = ''; return; }
  if (t.id === 'me') { if (t.value.trim()) write(store.mergeBudget({ people: { [S.user.uid]: t.value.trim() } })); return; }
  if (!t.dataset.amt && t.id !== 'income') return;
  const cents = toCents(t.value);
  if (cents === null) { toast('Enter an amount, such as 325.'); return render(true); }
  const c = S.budget.cats[t.dataset.amt], was = c ? planned(c, thisMonth()) : S.budget.income || 0;
  if (cents === was) return;
  confirmBudget([`${c ? c.name : 'Take-home'}: ${money(was)} to ${money(cents)} a month`],
    c ? { cats: { [t.dataset.amt]: { amounts: { [thisMonth()]: cents } } } } : { income: cents });
});
app.addEventListener('focusout', () => setTimeout(render));
addEventListener('online', () => render());
addEventListener('offline', () => render());
document.addEventListener('visibilitychange', () => {
  if (document.hidden || today === isoDay()) return;
  if (S.month === today.slice(0, 7)) S.month = thisMonth();
  today = isoDay();
  render();
});

/* ---------- start ---------- */
render();
if (store.configured) store.start({
  since: first,
  onUser: u => { S.user = u; S.budget = undefined; S.entries = null; S.error = ''; render(true); },
  // An empty answer from this phone's own copy may only mean it hasn't heard from the server yet.
  onBudget: (b, meta) => { if (!b && meta.fromCache && navigator.onLine) return; S.budget = b; render(); },
  onEntries: (list, meta) => { S.entries = list; S.meta = meta; render(); },
  onError: e => {
    console.error(e);
    S.error = e.code === 'permission-denied' ? 'This account isn’t on the list of people who can see the budget. Check the emails in the Firestore rules.' : 'The data couldn’t be loaded. Try again in a moment.';
    render(true);
  }
});
if (!store.demo && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
