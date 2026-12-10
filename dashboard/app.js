'use strict';
/* Harvest Atlas board: renders window.ATLAS (written by main.ts as data.js).
   No network, no framework: search, category/chain filters, odds floor,
   watchlist toggle, five sort orders and a detail panel per protocol. */
const A = window.ATLAS;
const $ = (id) => document.getElementById(id);
const money = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B'
  : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M'
  : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + n;
const pct = (x) => Math.round(x * 100) + '%';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let selected = A.rows[0] ? A.rows[0].slug : null;

function masthead() {
  $('mastStats').innerHTML = [
    [A.rows.length, 'pre-token ranked'],
    [A.watchlist, 'watchlist covered'],
    [A.live, 'live tokens set aside'],
    [money(A.topValue), 'top implied value'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  $('method').innerHTML = `<div class="method-card">
    <h2>How to read this atlas</h2>
    <div class="formula">implied value = TVL × category multiple × maturity discount</div>
    <p>Multiple = median mcap/TVL of token-bearing peers in the same category, shrunk to the
    global median. Discount prices the wait: age, 7-day growth, chain breadth. Against the
    ${A.validation.sample} traded protocols the model orders market caps at
    ${A.validation.concordance.toFixed(3)} concordance vs ${A.validation.tvlOnly.toFixed(3)} for TVL alone.</p></div>`;
  $('colophon').textContent =
    `Snapshot as of ${A.asOf} · ${A.source} · ${A.rows.length} pre-token protocols ranked, ` +
    `${A.early} of them below the $${(A.floor / 1e6)}M watchlist floor — the floor is never the ceiling.`;
}

function fillFilters() {
  const cats = [...new Set(A.rows.map((r) => r.category))].sort();
  const chains = [...new Set(A.rows.flatMap((r) => r.chains))].sort();
  $('cat').innerHTML = '<option value="">All categories</option>' +
    cats.map((c) => `<option>${esc(c)}</option>`).join('');
  $('chain').innerHTML = '<option value="">All chains</option>' +
    chains.map((c) => `<option>${esc(c)}</option>`).join('');
}

function visibleRows() {
  const q = $('q').value.trim().toLowerCase();
  const cat = $('cat').value, chain = $('chain').value;
  const watchOnly = $('watchOnly').checked;
  const minOdds = Number($('minOdds').value) / 100;
  let rows = A.rows.filter((r) =>
    (!q || (r.name + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().includes(q)) &&
    (!cat || r.category === cat) &&
    (!chain || r.chains.includes(chain)) &&
    (!watchOnly || r.watchlist) &&
    r.odds >= minOdds);
  const by = {
    rank: (a, b) => a.rank - b.rank,
    odds: (a, b) => b.odds - a.odds,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    growth: (a, b) => (b.change_7d ?? -999) - (a.change_7d ?? -999),
    cost: (a, b) => a.farm_cost_usd - b.farm_cost_usd || a.rank - b.rank,
  }[$('sort').value];
  return rows.sort(by);
}

function growthCell(r) {
  if (r.change_7d === null) return '<span class="pmeta">7d —</span>';
  const cls = r.change_7d >= 0 ? 'up' : 'down';
  const sign = r.change_7d >= 0 ? '+' : '';
  return `<span class="${cls}">7d ${sign}${r.change_7d.toFixed(1)}%</span>`;
}

function renderBoard() {
  const rows = visibleRows();
  $('count').textContent = `${rows.length} of ${A.rows.length} protocols shown`;
  $('board').querySelector('tbody').innerHTML = rows.slice(0, 60).map((r) => `
    <tr data-slug="${esc(r.slug)}" class="${r.slug === selected ? 'selected' : ''}">
      <td class="rank">#${r.rank}</td>
      <td><span class="pname">${esc(r.name)}</span>${r.watchlist
        ? '<span class="badge">watchlist</span>' : '<span class="badge early">early</span>'}
        <div class="pmeta">${esc(r.chains.slice(0, 3).join(' · '))}${r.chains.length > 3 ? ' +' + (r.chains.length - 3) : ''} · ${growthCell(r)}</div></td>
      <td>${esc(r.category)}</td>
      <td class="num">${money(r.tvl_usd)}</td>
      <td class="num"><span class="value">${money(r.implied_value_usd)}</span>
        <div class="pmeta">${r.multiple.toFixed(2)}× TVL · ${r.confidence} conf.</div></td>
      <td class="odds-cell"><div class="odds-bar"><div class="odds-fill" style="width:${pct(r.odds)}"></div></div>
        <span class="odds-num">${pct(r.odds)} launch odds</span></td>
      <td class="num">${money(r.farm_cost_usd)}<div class="pmeta">${r.farm_weeks} weeks</div></td>
      <td>›</td>
    </tr>`).join('');
  for (const tr of $('board').querySelectorAll('tbody tr')) {
    tr.addEventListener('click', () => { selected = tr.dataset.slug; renderBoard(); renderDetail(); });
  }
}

function renderDetail() {
  const r = A.rows.find((x) => x.slug === selected) || A.rows[0];
  if (!r) { $('detail').innerHTML = ''; return; }
  const age = r.age_days === null ? 'not reported'
    : r.age_days >= 365 ? (r.age_days / 365).toFixed(1) + ' years'
    : r.age_days + ' days';
  $('detail').innerHTML = `
    <p class="kicker">Rank #${r.rank} · ${r.watchlist ? 'watchlist' : 'early find'}</p>
    <h2>${esc(r.name)}</h2>
    <p class="detail-sub">${esc(r.category)} · ${esc(r.chains.join(', '))}</p>
    <dl class="kv">
      <dt>Implied launch value</dt><dd>${money(r.implied_value_usd)}</dd>
      <dt>TVL in snapshot</dt><dd>${money(r.tvl_usd)}</dd>
      <dt>Category multiple</dt><dd>${r.multiple.toFixed(2)}× TVL</dd>
      <dt>Launch odds</dt><dd>${pct(r.odds)}</dd>
      <dt>7-day TVL change</dt><dd>${r.change_7d === null ? 'not reported' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%'}</dd>
      <dt>Running without a token</dt><dd>${age}</dd>
      <dt>Model confidence</dt><dd>${r.confidence}</dd>
      <dt>Farm budget / horizon</dt><dd>${money(r.farm_cost_usd)} · ${r.farm_weeks} weeks</dd>
    </dl>
    <h3>Farm plan</h3>
    <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
}

for (const id of ['q', 'cat', 'chain', 'sort', 'watchOnly']) {
  $(id).addEventListener('input', renderBoard);
}
$('minOdds').addEventListener('input', () => {
  $('oddsVal').textContent = $('minOdds').value + '%';
  renderBoard();
});

/* Deep links for screenshots and sharing: ?detail=<slug>&cat=<category>&watch=1 */
const params = new URLSearchParams(location.search);
if (params.get('detail')) selected = params.get('detail');
masthead();
fillFilters();
if (params.get('cat')) $('cat').value = params.get('cat');
if (params.get('watch')) $('watchOnly').checked = true;
if (params.get('odds')) { $('minOdds').value = params.get('odds'); $('oddsVal').textContent = params.get('odds') + '%'; }
renderBoard();
renderDetail();
