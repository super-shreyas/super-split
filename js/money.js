/* super.split: money math. Pure functions, no DOM. All amounts are integer paise. */
var SS = SS || {};
SS.money = (function () {
  var MAX_PAISE = 10000000; // demo cap: ₹1,00,000

  // Indian digit grouping: 100000 -> "1,00,000"
  function groupIndian(intStr) {
    if (intStr.length <= 3) return intStr;
    var last3 = intStr.slice(-3);
    var rest = intStr.slice(0, -3);
    return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
  }

  // 60000 -> "₹600", 33334 -> "₹333.34", 216250 -> "₹2,162.50"
  function fmt(paise, o) {
    o = o || {};
    var neg = paise < 0;
    var p = Math.abs(paise);
    var r = Math.floor(p / 100);
    var c = p % 100;
    var s = groupIndian(String(r));
    if (c !== 0 || o.forceDecimals) s += '.' + (c < 10 ? '0' : '') + c;
    return (neg ? '\u2212' : '') + (o.noSymbol ? '' : '\u20B9') + s;
  }

  // "2400" / "2400.5" / "2400." -> paise
  function parseAmount(str) {
    if (!str) return 0;
    var parts = String(str).split('.');
    var whole = parseInt(parts[0] || '0', 10) || 0;
    var frac = (parts[1] || '').slice(0, 2);
    while (frac.length < 2) frac += '0';
    return whole * 100 + parseInt(frac, 10);
  }

  // Keypad entry. Returns the new string (unchanged if the key is not allowed).
  function pushKey(str, key) {
    str = str || '';
    if (key === 'back') return str.slice(0, -1);
    if (key === '.') {
      if (str.indexOf('.') !== -1) return str;
      return (str === '' ? '0' : str) + '.';
    }
    if (!/^\d$/.test(key)) return str;
    var next = str;
    if (next === '0') next = '';
    next += key;
    var dot = next.indexOf('.');
    if (dot !== -1 && next.length - dot - 1 > 2) return str;
    if (parseAmount(next) > MAX_PAISE) return str;
    return next;
  }

  // Native-keyboard entry: rebuild a clean amount string from whatever the field now holds.
  function sanitizeAmount(v) {
    var s = '';
    String(v || '').split('').forEach(function (ch) { if (/[\d.]/.test(ch)) s = pushKey(s, ch); });
    return s;
  }

  // Largest-remainder allocation. weights: array of non-negative numbers.
  // order: array of indexes, earlier index wins ties (payer first).
  function allocate(total, weights, order) {
    var n = weights.length;
    var W = 0, i;
    for (i = 0; i < n; i++) W += weights[i];
    var out = new Array(n);
    if (W === 0) {
      for (i = 0; i < n; i++) weights[i] = 1;
      W = n;
    }
    var rem = [];
    var used = 0;
    for (i = 0; i < n; i++) {
      var num = total * weights[i];
      out[i] = Math.floor(num / W);
      used += out[i];
      rem.push({ i: i, r: num - out[i] * W });
    }
    var left = total - used;
    var rank = {};
    (order || []).forEach(function (idx, k) { rank[idx] = k; });
    rem.sort(function (a, b) {
      if (b.r !== a.r) return b.r - a.r;
      var ra = rank[a.i] === undefined ? 999 : rank[a.i];
      var rb = rank[b.i] === undefined ? 999 : rank[b.i];
      if (ra !== rb) return ra - rb;
      return a.i - b.i;
    });
    for (var k = 0; k < left; k++) out[rem[k % n].i] += 1;
    return out;
  }

  function orderPayerFirst(ids, payerId) {
    var order = [];
    var pi = ids.indexOf(payerId);
    if (pi !== -1) order.push(pi);
    ids.forEach(function (id, i) { if (i !== pi) order.push(i); });
    return order;
  }

  // Equal split. Spare paise go to the payer first, then in list order.
  function splitEqual(total, ids, payerId) {
    var w = ids.map(function () { return 1; });
    var parts = allocate(total, w, orderPayerFirst(ids, payerId));
    var map = {};
    ids.forEach(function (id, i) { map[id] = parts[i]; });
    return map;
  }

  // Percent split (whole percents). Result sums exactly to total.
  function splitPercent(total, pcts, ids, payerId) {
    var w = ids.map(function (id) { return pcts[id] || 0; });
    var parts = allocate(total, w, orderPayerFirst(ids, payerId));
    var map = {};
    ids.forEach(function (id, i) { map[id] = parts[i]; });
    return map;
  }

  function defaultPercents(ids, payerId) {
    var w = ids.map(function () { return 1; });
    var parts = allocate(100, w, orderPayerFirst(ids, payerId));
    var map = {};
    ids.forEach(function (id, i) { map[id] = parts[i]; });
    return map;
  }

  // Drag one percent slider; the other unlocked rows rescale in proportion. Sum stays 100.
  function rebalancePercent(pcts, ids, changedId, newPct, locked, payerId) {
    locked = locked || {};
    var lockedSum = 0;
    var others = [];
    ids.forEach(function (id) {
      if (id === changedId) return;
      if (locked[id]) lockedSum += pcts[id];
      else others.push(id);
    });
    var max = 100 - lockedSum;
    var v = Math.max(0, Math.min(max, Math.round(newPct)));
    var out = {};
    ids.forEach(function (id) { out[id] = pcts[id]; });
    if (others.length === 0) {
      out[changedId] = max;
      return out;
    }
    out[changedId] = v;
    var remaining = max - v;
    var weights = others.map(function (id) { return pcts[id]; });
    var order = orderPayerFirst(others, payerId);
    var parts = allocate(remaining, weights, order);
    others.forEach(function (id, i) { out[id] = parts[i]; });
    return out;
  }

  function sum(map, ids) {
    var s = 0;
    ids.forEach(function (id) { s += map[id] || 0; });
    return s;
  }

  // Auto-balance for exact mode.
  // shares: {id: paise}. edited: {id: true}. focusId: row in focus.
  // Returns null when balanced, or {remaining, targets:[ids], next:{id:paise}, ok, label}.
  function autoBalance(shares, ids, edited, focusId, total, payerId, nameOf) {
    var remaining = total - sum(shares, ids);
    if (remaining === 0) return null;
    nameOf = nameOf || function (id) { return id; };
    var targets = ids.filter(function (id) { return !edited[id]; });
    var next = {};
    ids.forEach(function (id) { next[id] = shares[id]; });
    var ok = true;
    if (targets.length > 0) {
      var absR = Math.abs(remaining);
      var parts = allocate(absR, targets.map(function () { return 1; }), orderPayerFirst(targets, payerId));
      targets.forEach(function (id, i) {
        next[id] = shares[id] + (remaining > 0 ? parts[i] : -parts[i]);
        if (next[id] < 0) ok = false;
      });
      if (!ok) targets = [];
    }
    if (targets.length === 0) {
      var t = (focusId && ids.indexOf(focusId) !== -1) ? focusId : ids[ids.length - 1];
      targets = [t];
      ids.forEach(function (id) { next[id] = shares[id]; });
      next[t] = shares[t] + remaining;
      ok = next[t] >= 0;
    }
    var label;
    var abs = fmt(Math.abs(remaining));
    if (targets.length === 1) {
      var id1 = targets[0];
      label = (remaining > 0 ? 'Add ' + abs + ' to ' : 'Take ' + abs + ' off ') +
        nameOf(id1) + ' \u2192 ' + fmt(next[id1]);
    } else {
      label = (remaining > 0 ? 'Spread ' : 'Take back ') + abs + ' across ' + targets.length + ' people';
    }
    return { remaining: remaining, targets: targets, next: next, ok: ok, label: label };
  }

  // ---- tab statistics ----
  var PAID = { paid: 1, marked_cash: 1, marked_upi: 1 };
  var CLOSED = { paid: 1, marked_cash: 1, marked_upi: 1, waived: 1 };

  function friendIds(tab) {
    return Object.keys(tab.shares).filter(function (id) { return id !== tab.payerId; });
  }

  function tabTotals(tab) {
    var receivable = 0, collected = 0, waived = 0, paidCount = 0, friends = 0;
    friendIds(tab).forEach(function (id) {
      var st = tab.status[id];
      var sh = tab.shares[id];
      friends++;
      if (st === 'waived') { waived += sh; return; }
      receivable += sh;
      if (PAID[st]) { collected += sh; paidCount++; }
    });
    var counted = friends - friendIds(tab).filter(function (id) { return tab.status[id] === 'waived'; }).length;
    return {
      receivable: receivable,
      collected: collected,
      pending: receivable - collected,
      waived: waived,
      paidCount: paidCount,
      counted: counted,
      friends: friends,
      pct: receivable === 0 ? 100 : (collected * 100) / receivable
    };
  }

  function isSettled(tab) {
    var f = friendIds(tab);
    if (f.length === 0) return false;
    return f.every(function (id) { return CLOSED[tab.status[id]]; });
  }

  // Locked once any share is confirmed paid.
  function isLocked(tab) {
    return friendIds(tab).some(function (id) { return PAID[tab.status[id]]; });
  }

  // Debt simplification. balances: { id: netPaise } (positive = is owed), must sum to 0.
  // Greedy: largest creditor pays-off against largest debtor. Returns [{ from, to, paise }].
  function simplify(balances) {
    var ids = Object.keys(balances), total = 0, cred = [], debt = [];
    ids.forEach(function (id) {
      var v = balances[id];
      if (!isFinite(v) || Math.floor(v) !== v) throw new Error('simplify: balances must be integers');
      total += v;
      if (v > 0) cred.push({ id: id, v: v }); else if (v < 0) debt.push({ id: id, v: -v });
    });
    if (total !== 0) throw new Error('simplify: balances must sum to 0');
    var byAmt = function (a, b) { return b.v - a.v || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); };
    var out = [];
    while (cred.length && debt.length) {
      cred.sort(byAmt); debt.sort(byAmt);
      var c = cred[0], d = debt[0], x = Math.min(c.v, d.v);
      out.push({ from: d.id, to: c.id, paise: x });
      c.v -= x; d.v -= x;
      if (!c.v) cred.shift();
      if (!d.v) debt.shift();
    }
    return out;
  }

  return {
    simplify: simplify,
    MAX_PAISE: MAX_PAISE,
    fmt: fmt,
    groupIndian: groupIndian,
    parseAmount: parseAmount,
    pushKey: pushKey,
    sanitizeAmount: sanitizeAmount,
    allocate: allocate,
    splitEqual: splitEqual,
    splitPercent: splitPercent,
    defaultPercents: defaultPercents,
    rebalancePercent: rebalancePercent,
    autoBalance: autoBalance,
    sum: sum,
    friendIds: friendIds,
    tabTotals: tabTotals,
    isSettled: isSettled,
    isLocked: isLocked,
    PAID: PAID,
    CLOSED: CLOSED
  };
})();
