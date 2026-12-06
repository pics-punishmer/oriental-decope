/* Oriental Decope - core logic (no DOM). Exact decimal math, backup format, merge, search. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var AREA_SCALE = 5;

  /* ---------- exact decimals: value = v / 10^s (only non-negative numbers are used) ---------- */
  function pow10(n) { return 10n ** BigInt(n); }

  function Dec(v, s) { this.v = v; this.s = s; }

  Dec.int = function (n) { return new Dec(BigInt(n), 0); };

  /** Lenient parse of what the user types (accepts comma, Arabic digits...). */
  Dec.parse = function (text) {
    var t = sanitize(String(text == null ? '' : text));
    if (t === '' || t === '.') return null;
    var parts = t.split('.');
    var ip = parts[0] === '' ? '0' : parts[0];
    var fp = parts.length > 1 ? parts[1] : '';
    return new Dec(BigInt(ip + fp), fp.length);
  };

  /** Strict parse for imported files: digits with an optional dot only. */
  Dec.parseStrict = function (text) {
    var t = String(text);
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
    return Dec.parse(t);
  };

  Dec.prototype.mul = function (o) { return new Dec(this.v * o.v, this.s + o.s); };
  Dec.prototype.add = function (o) {
    var s = Math.max(this.s, o.s);
    return new Dec(this.v * pow10(s - this.s) + o.v * pow10(s - o.s), s);
  };
  Dec.prototype.isZero = function () { return this.v === 0n; };
  /** Round half up to n decimals. */
  Dec.prototype.setScale = function (n) {
    if (n === this.s) return this;
    if (n > this.s) return new Dec(this.v * pow10(n - this.s), n);
    var d = pow10(this.s - n);
    var q = this.v / d;
    var r = this.v % d;
    if (r * 2n >= d) q += 1n;
    return new Dec(q, n);
  };
  /** Multiply by 10^p (p may be negative). Exact. */
  Dec.prototype.mulPow10 = function (p) {
    var s = this.s - p;
    var v = this.v;
    if (s < 0) { v = v * pow10(-s); s = 0; }
    return new Dec(v, s);
  };
  /** Exactly n decimals, e.g. "5.11". */
  Dec.prototype.toFixed = function (n) {
    var d = this.setScale(n);
    var str = d.v.toString();
    if (n === 0) return str;
    str = str.padStart(n + 1, '0');
    return str.slice(0, str.length - n) + '.' + str.slice(str.length - n);
  };
  /** Exact value without useless zeros (1.850 -> "1.85", 100 -> "100"). */
  Dec.prototype.toPlain = function () {
    var str = this.v.toString();
    var s = this.s;
    if (s === 0) return str;
    str = str.padStart(s + 1, '0');
    var out = str.slice(0, str.length - s) + '.' + str.slice(str.length - s);
    return out.replace(/0+$/, '').replace(/\.$/, '');
  };

  /* ---------- typing helpers ---------- */
  function sanitize(input) {
    var out = '';
    var dot = false;
    var chars = Array.from(String(input));
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      var code = ch.charCodeAt(0);
      var c = ch;
      if (code >= 0x0660 && code <= 0x0669) c = String(code - 0x0660);
      else if (code >= 0x06F0 && code <= 0x06F9) c = String(code - 0x06F0);
      else if (ch === ',' || ch === '\u060C' || ch === '\u066B') c = '.';
      if (c.length === 1 && c >= '0' && c <= '9') out += c;
      else if (c === '.' && !dot) { dot = true; out += c; }
    }
    return out;
  }

  function sanitizeInt(input) {
    return sanitize(input).replace('.', '').slice(0, 5);
  }

  function numericQuery(query) {
    var q = String(query).trim();
    if (!q) return '';
    return /^[0-9.,\u060C\u066B\u0660-\u0669\u06F0-\u06F9]+$/.test(q) ? sanitize(q) : '';
  }

  /* ---------- units (lengths are ALWAYS stored in meters) ---------- */
  var UNIT_POW = { MM: 3, CM: 2, M: 0 };
  var UNIT_LABEL = { MM: 'mm', CM: 'cm', M: 'm' };
  function toUnit(meters, unit) { return meters.mulPow10(UNIT_POW[unit]).setScale(6); }
  function fromUnit(value, unit) { return value.mulPow10(-UNIT_POW[unit]); }

  /* ---------- calculations (5 decimals inside, 2 decimals shown) ---------- */
  function pieceArea(line) {
    return Dec.parse(line.lengthM).mul(Dec.parse(line.widthM)).setScale(AREA_SCALE);
  }
  function lineTotal(line) { return pieceArea(line).mul(Dec.int(line.qty)); }
  function entryTotalArea(entry) {
    return entry.lines.reduce(function (acc, l) { return acc.add(lineTotal(l)); }, Dec.int(0));
  }
  function entryTotalPrice(entry) {
    return entryTotalArea(entry).mul(Dec.parse(entry.pricePerM2)).setScale(AREA_SCALE);
  }
  function fmt2(dec) { return dec.toFixed(2); }

  /* ---------- text helpers ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /** Escapes [text] and wraps every occurrence of [query] in <mark>. */
  function highlight(text, query) {
    var q = String(query || '');
    var t = String(text);
    if (!q) return esc(t);
    var lt = t.toLowerCase();
    var lq = q.toLowerCase();
    if (lt.length !== t.length) return esc(t);
    var out = '';
    var start = 0;
    for (;;) {
      var idx = lt.indexOf(lq, start);
      if (idx < 0) { out += esc(t.slice(start)); break; }
      out += esc(t.slice(start, idx)) + '<mark>' + esc(t.slice(idx, idx + q.length)) + '</mark>';
      start = idx + q.length;
    }
    return out;
  }

  /** Does this entry match the search text? (client name, or any length/width of its lines) */
  function entryMatches(entry, query, unit) {
    var q = String(query).trim();
    if (!q) return true;
    if (entry.name.toLowerCase().indexOf(q.toLowerCase()) >= 0) return true;
    var nq = numericQuery(q);
    if (!nq) return false;
    return entry.lines.some(function (l) {
      return toUnit(Dec.parse(l.lengthM), unit).toPlain().indexOf(nq) >= 0 ||
        toUnit(Dec.parse(l.widthM), unit).toPlain().indexOf(nq) >= 0;
    });
  }

  /* ---------- dates ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(ms) {
    var d = new Date(ms);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function fileStamp(ms) {
    var d = new Date(ms);
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
  }

  function newId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    var h = '';
    for (var i = 0; i < 32; i++) h += Math.floor(Math.random() * 16).toString(16);
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
  }

  /* ---------- backup format (same JSON as the Android app, files are interchangeable) ---------- */
  function encodeBackup(entries) {
    return JSON.stringify({
      app: 'OrientalDecope',
      version: 1,
      exportedAt: Date.now(),
      entries: entries.map(function (e) {
        var o = { id: e.id, name: e.name, type: e.type, createdAt: e.createdAt, updatedAt: e.updatedAt };
        if (e.deletedAt !== null && e.deletedAt !== undefined) o.deletedAt = e.deletedAt;
        o.pricePerM2 = e.pricePerM2;
        o.lines = e.lines.map(function (l) {
          return { id: l.id, qty: l.qty, lengthM: l.lengthM, widthM: l.widthM };
        });
        return o;
      })
    }, null, 2);
  }

  /** Returns normalized entries, or throws if the text is not a valid backup. */
  function decodeBackup(text) {
    var root = JSON.parse(text);
    if (!root || root.app !== 'OrientalDecope' || !Array.isArray(root.entries)) throw new Error('bad backup');
    return root.entries.map(function (o) {
      if (!o || typeof o.id !== 'string' || !o.id) throw new Error('bad id');
      if (o.type !== 'SINGLE' && o.type !== 'FULL') throw new Error('bad type');
      var created = Number(o.createdAt);
      var updated = Number(o.updatedAt);
      if (!isFinite(created) || !isFinite(updated)) throw new Error('bad date');
      var price = Dec.parseStrict(o.pricePerM2);
      if (!price || !Array.isArray(o.lines)) throw new Error('bad price');
      var lines = o.lines.map(function (l) {
        var q = Number(l && l.qty);
        var L = l && Dec.parseStrict(l.lengthM);
        var W = l && Dec.parseStrict(l.widthM);
        if (!l || typeof l.id !== 'string' || !Number.isInteger(q) || q <= 0 || !L || !W) throw new Error('bad line');
        return { id: l.id, qty: q, lengthM: L.toPlain(), widthM: W.toPlain() };
      });
      var del = (o.deletedAt === undefined || o.deletedAt === null) ? null : Number(o.deletedAt);
      if (del !== null && !isFinite(del)) throw new Error('bad deletedAt');
      return {
        id: o.id,
        name: typeof o.name === 'string' ? o.name : '',
        type: o.type,
        createdAt: created,
        updatedAt: updated,
        deletedAt: del,
        pricePerM2: price.toPlain(),
        lines: lines
      };
    });
  }

  /**
   * Restore = MERGE: nothing is erased. Entries are matched by id; when both sides have the same
   * entry, the one edited / deleted / restored most recently wins.
   */
  function mergeEntries(local, incoming) {
    var map = new Map();
    local.forEach(function (e) { map.set(e.id, e); });
    var added = 0;
    var updated = 0;
    incoming.forEach(function (inc) {
      var cur = map.get(inc.id);
      if (!cur) { map.set(inc.id, inc); added++; }
      else if (inc.updatedAt > cur.updatedAt) { map.set(inc.id, inc); updated++; }
    });
    return { merged: Array.from(map.values()), added: added, updated: updated };
  }

  return {
    AREA_SCALE: AREA_SCALE, Dec: Dec, sanitize: sanitize, sanitizeInt: sanitizeInt,
    numericQuery: numericQuery, UNIT_POW: UNIT_POW, UNIT_LABEL: UNIT_LABEL,
    toUnit: toUnit, fromUnit: fromUnit, pieceArea: pieceArea, lineTotal: lineTotal,
    entryTotalArea: entryTotalArea, entryTotalPrice: entryTotalPrice, fmt2: fmt2,
    esc: esc, highlight: highlight, entryMatches: entryMatches, dateKey: dateKey,
    fileStamp: fileStamp, newId: newId, encodeBackup: encodeBackup, decodeBackup: decodeBackup,
    mergeEntries: mergeEntries
  };
});
