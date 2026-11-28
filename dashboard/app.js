// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, the live-token set, the excluded
// set, the model, and a per-protocol detail view with the farm plan. No
// network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchlist: false, verdict: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtUsd2(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var sign = n < 0 ? '-' : '';
    var v = Math.abs(n);
    if (v >= 1e6) return sign + '$' + (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return sign + '$' + (v / 1e3).toFixed(1) + 'K';
    return sign + '$' + v.toFixed(2);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtOdds(o) { return (o * 100).toFixed(0) + '%'; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('wl') === '1') state.watchlist = true;
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.watchlist) params.set('wl', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function chainsOf(rows) {
    var s = {};
    rows.forEach(function (r) { (r.chains || []).forEach(function (c) { s[c] = 1; }); });
    return Object.keys(s).sort();
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.watchlist && !r.watchlist) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
      else if (key === 'perhour') { av = a.per_hour_usd; bv = b.per_hour_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function verdictBadge(v) {
    var cls = v === 'FARM' ? 'farm' : v === 'THIN' ? 'thin' : 'skip';
    return el('span', { class: 'badge ' + cls, text: v });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'DefiLlama protocol index'),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    var farm = DATA.rows.filter(function (r) { return r.verdict === 'FARM'; }).length;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor, and the farm verdict says which ones are worth the hours. Implied value is a fitted expected value, not a price.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Verdict FARM' }), el('b', { text: String(farm) }), el('small', { text: ' of ' + DATA.board_size + ' rows' })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Excluded, with reasons' }), el('b', { text: String(DATA.excluded_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Snapshot total' }), el('b', { text: String(DATA.total_protocols) }), el('small', { text: DATA.board_size + ' + ' + DATA.live_size + ' + ' + DATA.excluded_size + ' = ' + DATA.total_protocols }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = chainsOf(DATA.rows);
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSel = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var verdictSel = el('select', { id: 'verdict', 'aria-label': 'Filter by farm verdict' },
      el('option', { value: 'all', text: 'Any verdict' }),
      ['FARM', 'THIN', 'SKIP'].map(function (v) { return el('option', { value: v, text: 'Verdict: ' + v, selected: v === state.verdict ? 'selected' : null }); })
    );
    verdictSel.addEventListener('change', function () { state.verdict = verdictSel.value; writeHash(); render(); });
    var wl = el('label', { class: 'check', for: 'wl' },
      el('input', { type: 'checkbox', id: 'wl', checked: state.watchlist ? 'checked' : null }),
      'Watchlist only'
    );
    wl.querySelector('input').addEventListener('change', function (e) { state.watchlist = e.target.checked; writeHash(); render(); });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Farm verdict' }), verdictSel),
      wl
    );
  }

  function tabs() {
    function tabBtn(id, label, count) {
      return el('button', {
        type: 'button',
        'aria-pressed': state.tab === id ? 'true' : 'false',
        text: label + (count !== undefined ? ' (' + count + ')' : ''),
        onclick: function () { state.tab = id; state.selected = null; writeHash(); render(); }
      });
    }
    return el('div', { class: 'tabs' },
      tabBtn('pre-token', 'Pre-token', DATA.board_size),
      tabBtn('live', 'Live token', DATA.live_size),
      tabBtn('excluded', 'Excluded', DATA.excluded_size),
      tabBtn('model', 'Model')
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    var shown = el('p', { class: 'count', text: list.length + ' of ' + DATA.board_size + ' rows shown' });
    if (list.length === 0) {
      return el('div', null, shown,
        el('div', { class: 'panel' }, el('div', { class: 'empty' },
          el('h2', { text: 'No protocol matches that filter' }),
          el('p', { text: 'Clear the search or pick another category, chain or verdict to see the board again.' }),
          el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; state.watchlist = false; writeHash(); render(); } })
        ))
      );
    }
    var max = 0;
    list.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name + (r.watchlist ? ' *' : '') }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtOdds(r.launch_odds) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: (r.per_hour_usd >= 0 ? '+' : '') + '$' + r.per_hour_usd.toFixed(0) + '/h' }),
        el('td', null, verdictBadge(r.verdict))
      );
      tbody.appendChild(tr);
    });
    return el('div', null, shown,
      el('div', { class: 'panel' },
        el('div', { class: 'table-wrap' },
          el('table', null,
            el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. * marks a watchlist protocol. Select a row for its model and farm plan.' }),
            el('thead', null, el('tr', null,
              sortHeader('implied', 'Rank'),
              sortHeader('name', 'Protocol'),
              sortHeader('tvl', 'TVL'),
              sortHeader('growth', '7d'),
              sortHeader('age', 'Age'),
              sortHeader('odds', 'Launch odds'),
              sortHeader('implied', 'Implied value'),
              sortHeader('perhour', '$/h'),
              el('th', { scope: 'col', text: 'Verdict' })
            )),
            tbody
          )
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'status live', text: 'already trades' })),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) })
      ));
    });
    return el('div', null,
      el('p', { class: 'count', text: 'Top ' + DATA.live.length + ' of ' + DATA.live_size + ' live-token protocols, by market cap' }),
      el('div', { class: 'panel' },
        el('div', { class: 'table-wrap' },
          el('table', null,
            el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
            el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Token' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }))),
            tbody
          )
        )
      )
    );
  }

  function excludedTable() {
    var tbody = el('tbody');
    DATA.excluded.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', null, el('span', { class: 'sub', text: r.reason }))
      ));
    });
    return el('div', null,
      el('p', { class: 'count', text: DATA.excluded_size + ' pre-token protocols set aside, each with its reason' }),
      el('div', { class: 'panel' },
        el('div', { class: 'table-wrap' },
          el('table', null,
            el('caption', { class: 'sub', text: 'These record no token, but they are a wrapped, staked or bridged product of a token that already trades, a versioned pool, or an exchange product, so they are not a launch still to come.' }),
            el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Why it is set aside' }))),
            tbody
          )
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var v = DATA.validation;
    var odds = DATA.rows.map(function (r) { return r.launch_odds; }).sort(function (a, b) { return a - b; });
    var medOdds = odds[Math.floor(odds.length / 2)];
    var top = DATA.rows[0];
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'One function scores every row, fitted from the snapshot itself. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'FDV     = exp(' + v.loglog_intercept + ' + ' + v.loglog_slope + ' x ln(TVL) + category shift)\n' +
        'growth  = 1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + '\n' +
        'odds    = P(launch) from the snapshot\u2019s own launch record, by category and age\n' +
        'implied = round(FDV x growth x odds)'
      ),
      el('h3', { text: 'The fit' }),
      el('div', { class: 'kv' },
        el('div', null, el('span', { text: 'Live protocols fitted' }), el('b', { text: String(v.live_fit_n) })),
        el('div', null, el('span', { text: 'Log-log slope' }), el('b', { text: String(v.loglog_slope) })),
        el('div', null, el('span', { text: 'Log-log intercept' }), el('b', { text: String(v.loglog_intercept) })),
        el('div', null, el('span', { text: 'R-squared' }), el('b', { text: String(v.loglog_r2) })),
        el('div', null, el('span', { text: 'Median launch odds' }), el('b', { text: fmtOdds(medOdds) })),
        el('div', null, el('span', { text: 'Top implied value' }), el('b', { text: fmtUsd(top.implied_value_usd) + ' (' + top.name + ')' }))
      ),
      el('p', { text: 'TVL alone explains about a fifth of the variation in token values (R\u00b2 ' + v.loglog_r2 + '), which is why the board is a ranking, not a price target. The slope is below 1, so larger protocols carry a smaller market-cap multiple: the fit, not a flat multiple, captures that. The category shift is each category\u2019s median residual from the fit, shrunk toward zero.' }),
      el('h3', { text: 'Leave-one-out validation' }),
      el('p', { text: 'The fit, the category shifts and the odds were re-derived leaving one live protocol out at a time, and the predicted market cap was scored against the real one, over all ' + v.live_fit_n + ' live protocols that record a market cap.' }),
      el('div', { class: 'kv' },
        el('div', null, el('span', { text: 'Median error, full model' }), el('b', { text: v.median_abs_err_pct + '%' })),
        el('div', null, el('span', { text: 'Within 2x of actual' }), el('b', { text: v.within2_pct + '%' })),
        el('div', null, el('span', { text: 'Within 5x of actual' }), el('b', { text: v.within5_pct + '%' })),
        el('div', null, el('span', { text: 'Within 10x of actual' }), el('b', { text: v.within10_pct + '%' })),
        el('div', null, el('span', { text: 'FDV-only median error' }), el('b', { text: v.fdv_median_abs_err_pct + '%' })),
        el('div', null, el('span', { text: 'Flat 0.25x TVL baseline' }), el('b', { text: v.baseline_median_abs_err_pct + '% median, ' + v.baseline_within2_pct + '% within 2x' }))
      ),
      el('p', { text: 'The odds multiply the value down, so the full model\u2019s error against a realised market cap is expected to run high: it predicts an expected value, not the value conditional on a launch. The FDV-only line is the like-for-like comparison with the baseline.' }),
      el('h3', { text: 'Launch odds, from the snapshot\u2019s own record' }),
      el('ul', null,
        el('li', null, 'Odds are the share of protocols that record a token, by category and age bucket, shrunk up the ladder cell, then category, then age, then the whole snapshot.'),
        el('li', null, 'Older protocols launch more often: under 6 months about a quarter record a token, over 2 years about two thirds do.'),
        el('li', null, 'Categories differ widely: Lending and Dexs launch most often, Risk Curators and Onchain Capital Allocators least.'),
        el('li', null, 'A protocol is said to record no token, never to have none: the snapshot is DefiLlama\u2019s record, not proof.')
      ),
      el('h3', { text: 'Farm economics' }),
      el('ul', null,
        el('li', null, 'A launch is assumed to airdrop ' + Math.round(m.airdrop_frac * 100) + '% of its value to farmers, and the farmer base is assumed to grow with TVL at about $' + m.farmer_tvl_usd.toLocaleString('en-US') + ' of TVL per farmer.'),
        el('li', null, 'Expected value for one farmer = implied value x ' + m.airdrop_frac + ' x $' + m.farmer_tvl_usd.toLocaleString('en-US') + ' / TVL. Net = expected value minus gas. $/h = net / hours.'),
        el('li', null, 'Verdict: FARM at $' + m.farm_threshold_usd_h + '/h or more, THIN at $' + m.thin_threshold_usd_h + '/h or more, otherwise SKIP.'),
        el('li', null, 'A large protocol can rank high on implied value and still be SKIP: its farmer base is large, so one farmer\u2019s share is small and the gas eats it. That is the model working, not a bug.')
      ),
      el('h3', { text: 'Coverage' }),
      el('p', { text: 'All ' + DATA.total_protocols + ' protocols in the snapshot are accounted for: ' + DATA.board_size + ' ranked (' + DATA.watchlist_size + ' watchlist, ' + DATA.early_size + ' early), ' + DATA.live_size + ' live-token set aside, and ' + DATA.excluded_size + ' pre-token excluded with reasons. ' + DATA.board_size + ' + ' + DATA.live_size + ' + ' + DATA.excluded_size + ' = ' + DATA.total_protocols + '.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = row.farm_steps || [];
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? '  ·  watchlist' : '  ·  early') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Launch odds' }), el('b', { class: 'num', text: fmtOdds(row.launch_odds) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Implied FDV if it launched' }), el('b', { class: 'num', text: fmtUsd(row.fdv_usd) })),
        el('div', null, el('span', { text: 'Implied value (expected)' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': FDV from the log-log fit on the snapshot\u2019s live protocols, times growth, times launch odds. This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm economics' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Capital deployed' }), el('b', { class: 'num', text: fmtUsd(row.capital_usd) })),
        el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: row.hold_days + ' days' })),
        el('div', null, el('span', { text: 'Gas' }), el('b', { class: 'num', text: fmtUsd2(row.gas_usd) })),
        el('div', null, el('span', { text: 'Hours' }), el('b', { class: 'num', text: row.hours + ' h' })),
        el('div', null, el('span', { text: 'Expected airdrop value' }), el('b', { class: 'num', text: fmtUsd2(row.ev_usd) })),
        el('div', null, el('span', { text: 'Net' }), el('b', { class: 'num', text: fmtUsd2(row.ev_usd - row.gas_usd) })),
        el('div', null, el('span', { text: 'Net per hour' }), el('b', { class: 'num', text: (row.per_hour_usd >= 0 ? '+' : '') + '$' + row.per_hour_usd.toFixed(2) + '/h' })),
        el('div', null, el('span', { text: 'Verdict' }), verdictBadge(row.verdict))
      ),
      el('p', { class: 'sub', text: 'Assumes a launch airdrops 5% of its value to farmers and the farmer base grows with TVL at about $10,000 per farmer. Capital is deployed, not spent; gas is the cost.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(tabs());
    if (state.tab === 'pre-token') shell.appendChild(boardTable());
    else if (state.tab === 'live') shell.appendChild(liveTable());
    else if (state.tab === 'excluded') shell.appendChild(excludedTable());
    else shell.appendChild(modelPanel());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
