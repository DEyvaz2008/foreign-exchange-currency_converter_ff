const API = 'https://api.frankfurter.dev/v2/rates';
const CODES = 'USD EUR GBP JPY CHF CAD AUD NZD CNY HKD SGD SEK NOK DKK PLN CZK HUF RON BGN TRY AZN RUB UAH GEL KZT UZS AMD BYN ILS AED SAR QAR KWD BHD OMR JOD EGP MAD ZAR NGN KES INR PKR BDT LKR IDR MYR THB PHP VND KRW TWD BRL MXN ARS'.split(' ');
const PAIRS = ['EUR/USD', 'USD/JPY', 'GBP/USD', 'USD/CHF', 'EUR/GBP', 'AUD/USD', 'USD/CAD'];
const RANGES = { '1D': 1, '1W': 7, '1M': 30, '3M': 90, '1Y': 365, '5Y': 1825 };

const $ = id => document.getElementById(id);
const load = key => { try { return JSON.parse(localStorage[key]); } catch { return []; } };
const save = () => { try { localStorage.favs = JSON.stringify(favs); localStorage.log = JSON.stringify(log); } catch {} };

let favs = load('favs'), log = load('log');
let range = '1M', tab = 'history', latest = {}, request = 0;

const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const get = async params => {
  const res = await fetch(`${API}?${new URLSearchParams(params)}`);
  if (!res.ok) throw new Error(res.status);
  return res.json();
};
const cross = (a, b, rates = latest) => rates[b] / rates[a];
const amount = () => parseFloat($('amount').value.replace(/,/g, '')) || 0;
const money = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const fmt = n => n.toFixed(n >= 100 ? 2 : 4);
const sign = n => (n >= 0 ? '+' : '');
const trend = n => (n >= 0 ? 'up' : 'down');
const pairKey = () => `${$('from').value}/${$('to').value}`;

async function init() {
  const names = new Intl.DisplayNames('en', { type: 'currency' });
  for (const id of ['from', 'to'])
    $(id).innerHTML = CODES.map(c => `<option value="${c}" title="${names.of(c)}">${c}</option>`).join('');
  $('from').value = 'USD';
  $('to').value = 'EUR';
  $('count').textContent = CODES.length;
  $('ranges').innerHTML = Object.keys(RANGES).map(r => `<button data-range="${r}">${r}</button>`).join('');

  try {
    // Son 10 günün USD məzənnələri: hazırkı kurs və ticker üçün
    const rows = await get({ base: 'USD', quotes: CODES.join(','), from: daysAgo(10) });
    const days = {};
    rows.forEach(r => (days[r.date] ??= { USD: 1 })[r.quote] = r.rate);
    let previous = {};
    Object.keys(days).sort().forEach(d => { previous = latest; latest = { ...latest, ...days[d] }; });
    renderTicker(previous);
    update();
  } catch {
    $('rate').textContent = 'Məzənnələri yükləmək mümkün olmadı. Səhifəni yeniləyin.';
  }
}

function renderTicker(previous) {
  const html = PAIRS.map(p => {
    const [a, b] = p.split('/');
    const now = cross(a, b), change = (now / cross(a, b, previous) - 1) * 100 || 0;
    return `<span>${p} <b>${fmt(now)}</b> <span class="${trend(change)}" style="padding:0;border:0">${change >= 0 ? '▲' : '▼'} ${sign(change)}${change.toFixed(2)}%</span></span>`;
  }).join('');
  $('ticker').innerHTML = html + html; // fasiləsiz sürüşmə üçün iki dəfə
}

// Valyuta və ya məbləğ dəyişəndə
function render() {
  const from = $('from').value, to = $('to').value;
  for (const id of ['from', 'to'])
    $(id + 'Flag').src = `https://flagcdn.com/w40/${$(id).value.slice(0, 2).toLowerCase()}.png`;
  const rate = cross(from, to);
  if (rate) {
    $('result').textContent = money(amount() * rate);
    $('rate').textContent = `1 ${from} = ${fmt(rate)} ${to}`;
  }
  const isFav = favs.includes(pairKey());
  $('fav').textContent = isFav ? '★ FAVORITED' : '☆ FAVORITE';
  $('fav').classList.toggle('on', isFav);
  $('favCount').textContent = favs.length;
  $('logCount').textContent = log.length;
  renderList();
}

function renderList() {
  $('history').hidden = tab !== 'history';
  $('list').hidden = tab === 'history';
  const row = (left, right, data = '') => `<div class="row" ${data}><span>${left}</span><span>${right}</span></div>`;
  const from = $('from').value;
  let rows = [];

  if (tab === 'compare')
    rows = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'TRY', 'AZN', 'RUB', 'CNY', 'AED']
      .filter(c => c !== from && latest[c])
      .map(c => row(`${from} → ${c}`, `<b>${money(amount() * cross(from, c))}</b> <small>@ ${fmt(cross(from, c))}</small>`, `data-pair="${from}/${c}"`));

  if (tab === 'favorites')
    rows = favs.map((p, i) => {
      const [a, b] = p.split('/');
      return row(p, `<b>${latest[b] ? fmt(cross(a, b)) : '—'}</b> <button data-unfav="${i}" aria-label="Remove">✕</button>`, `data-pair="${p}"`);
    });

  if (tab === 'log') {
    rows = log.map((l, i) => row(`${l.text} <br><small>${l.time}</small>`, `<button data-unlog="${i}" aria-label="Delete">✕</button>`));
    if (rows.length) rows.push('<button class="btn" data-clear>CLEAR ALL</button>');
  }
  $('list').innerHTML = rows.join('') || '<small>Hələ heç nə yoxdur.</small>';
}

async function loadHistory() {
  const from = $('from').value, to = $('to').value, id = ++request;
  $('pair').textContent = pairKey();
  document.querySelectorAll('[data-range]').forEach(b => b.classList.toggle('active', b.dataset.range === range));
  $('graph').innerHTML = '<small>Loading…</small>';
  $('stats').innerHTML = $('last').textContent = '';
  try {
    // 1D üçün bir neçə gün əvvəldən götürürük (həftəsonu boşluğu ola bilər)
    const params = { base: from, quotes: to, from: daysAgo(range === '1D' ? 6 : RANGES[range]) };
    if (range === '5Y') params.group = 'week';
    let data = from === to
      ? [{ date: daysAgo(1), rate: 1 }, { date: daysAgo(0), rate: 1 }]
      : await get(params);
    if (id !== request) return; // köhnə cavabı nəzərə alma
    if (range === '1D') data = data.slice(-2);
    drawChart(data);
  } catch {
    if (id === request) $('graph').innerHTML = '<small>Bu cütlük üçün tarixçə tapılmadı.</small>';
  }
}

function drawChart(data) {
  if (data.length < 2) throw new Error('no data');
  const values = data.map(d => d.rate);
  const open = values[0], last = values.at(-1), diff = last - open, pct = diff / open * 100;
  const stat = (title, value, cls = '') => `<div><small>${title}</small><b class="${cls}">${value}</b></div>`;
  $('stats').innerHTML = stat('OPEN', fmt(open)) + stat('LAST', fmt(last)) +
    stat('CHANGE', sign(diff) + diff.toFixed(4), trend(diff)) + stat('% CHANGE', sign(pct) + pct.toFixed(2) + '%', trend(diff));
  $('last').textContent = `${fmt(last)} · ${data.at(-1).date}`;

  const W = Math.max($('graph').clientWidth, 280), H = 230, L = 50;
  const min = Math.min(...values), max = Math.max(...values);
  const x = i => L + i / (values.length - 1) * (W - L);
  const y = v => 10 + (max - v) / (max - min || 1) * (H - 40);
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');

  const grid = [max, (max + min) / 2, min].map(v =>
    `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#333" stroke-dasharray="3"/><text x="0" y="${y(v) + 3}">${fmt(v)}</text>`).join('');
  const dates = [0, .25, .5, .75, 1].map(p => {
    const d = new Date(data[Math.round(p * (data.length - 1))].date);
    const label = d.toLocaleDateString('en-US', range === '1Y' || range === '5Y' ? { month: 'short', year: '2-digit' } : { month: 'short', day: '2-digit' });
    return `<text x="${L + p * (W - L)}" y="${H - 4}" text-anchor="${p === 0 ? 'start' : p === 1 ? 'end' : 'middle'}">${label}</text>`;
  }).join('');

  $('graph').innerHTML = `<svg viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#cef739" stop-opacity=".7"/><stop offset="1" stop-color="#cef739" stop-opacity="0"/>
    </linearGradient></defs>
    ${grid}
    <polygon points="${L},${H - 30} ${points} ${W},${H - 30}" fill="url(#g)"/>
    <polyline points="${points}" fill="none" stroke="#cef739" stroke-width="1.5"/>
    ${dates}</svg>`;
}

function update() { render(); loadHistory(); }

$('amount').oninput = render;
$('amount').onblur = () => $('amount').value = money(amount());
$('from').onchange = $('to').onchange = update;
$('swap').onclick = () => {
  [$('from').value, $('to').value] = [$('to').value, $('from').value];
  update();
};
$('fav').onclick = () => {
  const p = pairKey();
  favs = favs.includes(p) ? favs.filter(f => f !== p) : [p, ...favs];
  save(); render();
};
$('logBtn').onclick = () => {
  if (!latest.USD) return;
  log.unshift({
    text: `${money(amount())} ${$('from').value} = ${$('result').textContent} ${$('to').value}`,
    time: new Date().toLocaleString()
  });
  save(); render();
};
$('tabs').onclick = e => {
  const button = e.target.closest('[data-tab]');
  if (!button) return;
  tab = button.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b === button));
  renderList();
  if (tab === 'history') loadHistory();
};
$('ranges').onclick = e => {
  if (!e.target.dataset.range) return;
  range = e.target.dataset.range;
  loadHistory();
};
$('list').onclick = e => {
  const t = e.target.closest('[data-unfav], [data-unlog], [data-clear], [data-pair]');
  if (!t) return;
  const { unfav, unlog, clear, pair } = t.dataset;
  if (pair) {
    [$('from').value, $('to').value] = pair.split('/');
    return update();
  }
  if (unfav) favs.splice(unfav, 1);
  if (unlog) log.splice(unlog, 1);
  if (clear !== undefined) log = [];
  save(); render();
};

init();