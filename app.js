/* Oriental Decope - interface. Works offline, data stays in this device (localStorage). */
(function () {
  'use strict';

  var APP_VERSION = '1.0';
  var OD = window.OD;
  var Dec = OD.Dec;

  /* ================= state & storage ================= */
  var LS_SETTINGS = 'od_settings';
  var LS_ENTRIES = 'od_entries';
  var LS_HINT = 'od_hint_dismissed';
  var DEFAULTS = {
    language: 'ar', unit: 'M', currency: 'MAD', defaultPriceEnabled: false, defaultPrice: '',
    theme: 'system', autoDelete: false, autoDeleteDays: 30, confirmDelete: true
  };

  var state = { settings: loadSettings(), entries: loadEntries(), stack: [{ view: 'home', params: {} }] };

  function loadSettings() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}')); }
    catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function saveSettings() {
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(state.settings)); } catch (e) { /* ignore */ }
  }
  function loadEntries() {
    var raw = null;
    try {
      raw = localStorage.getItem(LS_ENTRIES);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      try { localStorage.setItem('od_entries_corrupt_' + Date.now(), raw || ''); } catch (e2) { /* ignore */ }
      return [];
    }
  }
  function saveEntries() {
    try { localStorage.setItem(LS_ENTRIES, JSON.stringify(state.entries)); }
    catch (e) { toast(T().errorGeneric); }
  }
  function mutate(fn) {
    state.entries = fn(state.entries).slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
    saveEntries();
  }

  function T() { return window.STRINGS[state.settings.language] || window.STRINGS.ar; }
  function symbol() { return state.settings.currency === 'USD' ? '$' : 'DH'; }
  function unitLabel() { return OD.UNIT_LABEL[state.settings.unit]; }
  function findEntry(id) { return state.entries.find(function (e) { return e.id === id; }) || null; }
  function activeEntries() { return state.entries.filter(function (e) { return e.deletedAt === null; }); }
  function trashedEntries() {
    return state.entries.filter(function (e) { return e.deletedAt !== null; })
      .sort(function (a, b) { return b.deletedAt - a.deletedAt; });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  var esc = OD.esc;

  /* ---------- log operations ---------- */
  function addEntry(name, type, lines, price) {
    var now = Date.now();
    var entry = { id: OD.newId(), name: name, type: type, createdAt: now, updatedAt: now, deletedAt: null, pricePerM2: price, lines: lines };
    mutate(function (list) { return list.concat([entry]); });
  }
  function updateEntry(id, name, lines, price) {
    var now = Date.now();
    mutate(function (list) {
      return list.map(function (e) {
        return e.id === id ? Object.assign({}, e, { name: name, lines: lines, pricePerM2: price, updatedAt: now }) : e;
      });
    });
  }
  function duplicateEntry(id) {
    var src = findEntry(id);
    if (!src) return;
    var now = Date.now();
    var copy = Object.assign({}, src, { id: OD.newId(), createdAt: now, updatedAt: now, deletedAt: null });
    mutate(function (list) { return list.concat([copy]); });
  }
  function moveToTrash(id) {
    var now = Date.now();
    mutate(function (list) { return list.map(function (e) { return e.id === id ? Object.assign({}, e, { deletedAt: now, updatedAt: now }) : e; }); });
  }
  function restoreEntry(id) {
    var now = Date.now();
    mutate(function (list) { return list.map(function (e) { return e.id === id ? Object.assign({}, e, { deletedAt: null, updatedAt: now }) : e; }); });
  }
  function deleteForever(id) { mutate(function (list) { return list.filter(function (e) { return e.id !== id; }); }); }
  function emptyTrash() { mutate(function (list) { return list.filter(function (e) { return e.deletedAt === null; }); }); }
  function purgeOld() {
    var s = state.settings;
    if (!s.autoDelete) return;
    var limit = Date.now() - s.autoDeleteDays * 86400000;
    if (state.entries.some(function (e) { return e.deletedAt !== null && e.deletedAt < limit; })) {
      mutate(function (list) { return list.filter(function (e) { return !(e.deletedAt !== null && e.deletedAt < limit); }); });
    }
  }

  /* ================= theme / language / navigation ================= */
  var mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyLangTheme() {
    var s = state.settings;
    var root = document.documentElement;
    root.lang = s.language;
    root.dir = s.language === 'ar' ? 'rtl' : 'ltr';
    var dark = s.theme === 'dark' || (s.theme === 'system' && mqDark && mqDark.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    var meta = $('#meta-theme');
    if (meta) meta.setAttribute('content', dark ? '#16120D' : '#FBF7F0');
  }
  if (mqDark && mqDark.addEventListener) {
    mqDark.addEventListener('change', function () { if (state.settings.theme === 'system') applyLangTheme(); });
  }

  var app = document.getElementById('app');

  function navigate(view, params) {
    state.stack.push({ view: view, params: params || {} });
    history.pushState({ d: state.stack.length }, '');
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener('popstate', function () {
    if (state.stack.length > 1) { state.stack.pop(); render(); }
  });
  function goBack() { if (state.stack.length > 1) history.back(); }

  function render() {
    applyLangTheme();
    var top = state.stack[state.stack.length - 1];
    var views = { home: viewHome, single: viewSingle, full: viewFull, log: viewLog, trash: viewTrash, settings: viewSettings };
    (views[top.view] || viewHome)(top.params || {});
  }

  /* ================= small UI helpers ================= */
  var ICON = {};
  function icon(path) { return '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="' + path + '"/></svg>'; }
  ICON.back = icon('M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z');
  ICON.close = icon('M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z');
  ICON.search = icon('M15.5 14h-.79l-.28-.27A6.471 6.471 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z');
  ICON.edit = icon('M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.996.996 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z');
  ICON.trash = icon('M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z');
  ICON.trashForever = icon('M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zm2.46-7.12l1.41-1.41L12 12.59l2.12-2.12 1.41 1.41L13.41 14l2.12 2.12-1.41 1.41L12 15.41l-2.12 2.12-1.41-1.41L10.59 14l-2.13-2.12zM15.5 4l-1-1h-5l-1 1H5v2h14V4z');
  ICON.share = icon('M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z');
  ICON.download = icon('M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z');
  ICON.upload = icon('M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z');
  ICON.copy = icon('M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z');
  ICON.history = icon('M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z');
  ICON.settings = icon('M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z');
  ICON.layers = icon('M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z');
  ICON.square = icon('M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z');

  var LOGO = '<svg class="logo" viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="54" fill="#3B2A1A"/><path fill="#E0B26A" d="M30 30h48v48H30z"/><path fill="#E0B26A" d="M54 18l36 36-36 36-36-36z"/><path fill="#3B2A1A" d="M54 34l20 20-20 20-20-20z"/><path fill="#E0B26A" d="M54 45l9 9-9 9-9-9z"/></svg>';

  var toastTimer = null;
  function toast(msg, opts) {
    opts = opts || {};
    var el = $('#toast');
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (opts.actionLabel ? '<button class="toast-act">' + esc(opts.actionLabel) + '</button>' : '');
    el.classList.add('show');
    clearTimeout(toastTimer);
    if (opts.actionLabel) {
      $('.toast-act', el).onclick = function () { el.classList.remove('show'); if (opts.onAction) opts.onAction(); };
    }
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, opts.duration || 3500);
  }

  function openModal(contentEl) {
    var ov = document.createElement('div');
    ov.className = 'overlay';
    ov.appendChild(contentEl);
    function close() { ov.remove(); }
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) close(); });
    $('#modal-root').appendChild(ov);
    return close;
  }

  function confirmDialog(title, message, confirmText, onConfirm) {
    var t = T();
    var d = document.createElement('div');
    d.className = 'dialog';
    d.setAttribute('role', 'alertdialog');
    d.innerHTML = '<h2>' + esc(title) + '</h2><p>' + esc(message) + '</p>' +
      '<div class="row-btns"><button class="btn btn-outline" data-x="cancel">' + esc(t.cancel) + '</button>' +
      '<button class="btn btn-danger" data-x="ok">' + esc(confirmText) + '</button></div>';
    var close = openModal(d);
    $('[data-x=cancel]', d).onclick = close;
    $('[data-x=ok]', d).onclick = function () { close(); onConfirm(); };
  }

  function askName(initial, onConfirm) {
    var t = T();
    var names = Array.from(new Set(state.entries.map(function (e) { return e.name; }).filter(function (n) { return n.trim(); })));
    var d = document.createElement('div');
    d.className = 'dialog name-dialog';
    d.setAttribute('role', 'dialog');
    d.innerHTML = '<h2>' + esc(t.clientName) + '</h2>' +
      '<input id="nm-input" type="text" enterkeyhint="done" autocomplete="off" autocapitalize="words" placeholder="' + esc(t.clientNameHint) + '" value="' + esc(initial) + '">' +
      '<div class="chips" id="nm-chips"></div>' +
      '<div class="row-btns"><button class="btn btn-outline" data-x="cancel">' + esc(t.cancel) + '</button>' +
      '<button class="btn" data-x="ok">' + esc(t.confirm) + '</button></div>';
    var close = openModal(d);
    var input = $('#nm-input', d);
    var chips = $('#nm-chips', d);
    function updateChips() {
      var typed = input.value.trim().toLowerCase();
      var shown = names.filter(function (n) { var l = n.toLowerCase(); return l.indexOf(typed) >= 0 && l !== typed; }).slice(0, 5);
      chips.innerHTML = shown.map(function (n) { return '<button class="chip" data-name="' + esc(n) + '">' + esc(n) + '</button>'; }).join('');
    }
    chips.addEventListener('click', function (e) {
      var b = e.target.closest('[data-name]');
      if (b) { input.value = b.dataset.name; updateChips(); input.focus(); }
    });
    input.addEventListener('input', updateChips);
    function ok() { var v = input.value.trim(); close(); onConfirm(v); }
    $('[data-x=ok]', d).onclick = ok;
    $('[data-x=cancel]', d).onclick = close;
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    updateChips();
    input.focus();
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* ignore */ }
  }

  function shell(title, actionHtml) {
    var t = T();
    app.innerHTML =
      '<header class="bar"><div class="bar-slot"><button class="icon-btn back" id="btn-back" aria-label="' + esc(t.back) + '">' + ICON.back + '</button></div>' +
      '<h1 class="bar-title">' + esc(title) + '</h1>' +
      '<div class="bar-slot end">' + (actionHtml || '') + '</div></header>' +
      '<main class="content" id="content"></main>';
    $('#btn-back').onclick = goBack;
    return $('#content');
  }

  function fieldHtml(id, label, unit, value, mode, enter) {
    return '<label class="field"><span class="field-label">' + esc(label) + '</span><span class="field-box">' +
      '<input id="' + id + '" type="text" inputmode="' + (mode || 'decimal') + '" enterkeyhint="' + (enter || 'next') + '" autocomplete="off" autocorrect="off" spellcheck="false" dir="ltr" value="' + esc(value) + '">' +
      '<span class="unit">' + esc(unit) + '</span></span></label>';
  }
  function bindNumber(input, onChange, integer) {
    input.addEventListener('input', function () {
      var clean = integer ? OD.sanitizeInt(input.value) : OD.sanitize(input.value);
      if (clean !== input.value) input.value = clean;
      onChange(clean);
    });
  }
  function resultRow(label, id, value, unit) {
    return '<div class="result"><span>' + esc(label) + '</span><b class="pill-val ltr" id="' + id + '">' + esc(value + ' ' + unit) + '</b></div>';
  }
  function inUnit(metersText) { return OD.toUnit(Dec.parse(metersText), state.settings.unit).toPlain(); }

  function lineHtml(l, type, nq) {
    var unit = state.settings.unit;
    var out = '';
    if (type === 'FULL') out += l.qty + ' - ';
    out += OD.highlight(OD.toUnit(Dec.parse(l.lengthM), unit).toPlain(), nq) + ' × ' +
      OD.highlight(OD.toUnit(Dec.parse(l.widthM), unit).toPlain(), nq) + ' = ' + OD.fmt2(OD.pieceArea(l)) + ' m²';
    if (type === 'FULL') out += ' ⇒ ' + OD.fmt2(OD.lineTotal(l)) + ' m²';
    return out;
  }

  /* ================= home ================= */
  function viewHome() {
    var t = T();
    var trashCount = trashedEntries().length;
    var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var showHint = isIOS && !standalone && !localStorage.getItem(LS_HINT);
    app.innerHTML = '<div class="home">' + LOGO + '<h1 class="brand">Oriental Decope</h1>' +
      (showHint ? '<div class="hint"><span>' + esc(t.installHint) + '</span><button class="btn-text" id="hint-x">' + esc(t.dismiss) + '</button></div>' : '') +
      '<button class="btn big" data-go="full">' + ICON.layers + '<span>' + esc(t.fullService) + '</span></button>' +
      '<button class="btn big" data-go="single">' + ICON.square + '<span>' + esc(t.singlePiece) + '</span></button>' +
      '<button class="btn btn-tonal big" data-go="log">' + ICON.history + '<span>' + esc(t.log) + '</span></button>' +
      '<button class="btn btn-tonal big" data-go="trash">' + ICON.trash + '<span>' + esc(t.trash) + (trashCount ? ' (' + trashCount + ')' : '') + '</span></button>' +
      '<button class="btn btn-tonal big" data-go="settings">' + ICON.settings + '<span>' + esc(t.settings) + '</span></button></div>';
    app.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { navigate(b.dataset.go); }; });
    var hx = $('#hint-x');
    if (hx) hx.onclick = function () { try { localStorage.setItem(LS_HINT, '1'); } catch (e) { /* ignore */ } viewHome(); };
  }

  /* ================= single piece ================= */
  function viewSingle(params) {
    var t = T(), s = state.settings, unit = s.unit, sym = symbol();
    var edit = params.edit ? findEntry(params.edit) : null;
    var L = edit ? inUnit(edit.lines[0].lengthM) : '';
    var W = edit ? inUnit(edit.lines[0].widthM) : '';
    var P = edit ? Dec.parse(edit.pricePerM2).toPlain() : (s.defaultPriceEnabled ? s.defaultPrice : '');

    var c = shell(t.singlePiece);
    c.innerHTML = fieldHtml('f-len', t.length, unitLabel(), L) + fieldHtml('f-wid', t.width, unitLabel(), W) +
      fieldHtml('f-price', t.price, sym + '/m²', P, 'decimal', 'done') +
      '<div class="card results">' + resultRow(t.area, 'r-area', '0.00', 'm²') + resultRow(t.totalPrice, 'r-price', '0.00', sym) + '</div>' +
      '<button class="btn big" id="btn-add" disabled>' + esc(edit ? t.saveChanges : t.addToLog) + '</button>';

    var current = null;
    function calc() {
      var l = Dec.parse(L), w = Dec.parse(W), p = Dec.parse(P);
      var lm = l ? OD.fromUnit(l, unit) : null;
      var wm = w ? OD.fromUnit(w, unit) : null;
      var area = lm && wm ? lm.mul(wm).setScale(OD.AREA_SCALE) : null;
      var total = area && p ? area.mul(p).setScale(OD.AREA_SCALE) : null;
      $('#r-area').textContent = (area ? OD.fmt2(area) : '0.00') + ' m²';
      $('#r-price').textContent = (total ? OD.fmt2(total) : '0.00') + ' ' + sym;
      var valid = !!(lm && wm && p && !lm.isZero() && !wm.isZero() && !p.isZero());
      $('#btn-add').disabled = !valid;
      current = valid ? { lm: lm, wm: wm, p: p } : null;
    }
    bindNumber($('#f-len'), function (v) { L = v; calc(); });
    bindNumber($('#f-wid'), function (v) { W = v; calc(); });
    bindNumber($('#f-price'), function (v) { P = v; calc(); });
    $('#f-price').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.target.blur(); });
    calc();

    $('#btn-add').onclick = function () {
      if (!current) return;
      var snap = current;
      askName(edit ? edit.name : '', function (name) {
        var line = { id: edit ? edit.lines[0].id : OD.newId(), qty: 1, lengthM: snap.lm.toPlain(), widthM: snap.wm.toPlain() };
        if (edit) {
          updateEntry(edit.id, name, [line], snap.p.toPlain());
          goBack();
        } else {
          addEntry(name, 'SINGLE', [line], snap.p.toPlain());
          L = ''; W = '';
          $('#f-len').value = ''; $('#f-wid').value = '';
          calc();
          toast(t.addedToLog);
        }
      });
    };
  }

  /* ================= full service ================= */
  function viewFull(params) {
    var t = T(), s = state.settings, unit = s.unit, sym = symbol();
    var edit = params.edit ? findEntry(params.edit) : null;
    var lines = edit ? edit.lines.map(function (l) { return Object.assign({}, l); }) : [];
    var L = '', W = '', Q = '1';
    var P = edit ? Dec.parse(edit.pricePerM2).toPlain() : (s.defaultPriceEnabled ? s.defaultPrice : '');

    var c = shell(t.fullService);
    c.innerHTML = fieldHtml('f-len', t.length, unitLabel(), '') + fieldHtml('f-wid', t.width, unitLabel(), '') +
      fieldHtml('f-qty', t.quantity, t.pcs, '1', 'numeric', 'done') +
      '<button class="btn btn-tonal" id="btn-line" disabled>' + esc(t.add) + '</button>' +
      '<div class="card lines" id="lines"></div>' +
      '<div class="card results">' + resultRow(t.totalArea, 'r-area', '0.00', 'm²') +
      fieldHtml('f-price', t.price, sym + '/m²', P, 'decimal', 'done') +
      resultRow(t.totalPrice, 'r-price', '0.00', sym) + '</div>' +
      '<button class="btn big" id="btn-add" disabled>' + esc(edit ? t.saveChanges : t.addToLog) + '</button>';

    function lineValid() {
      var l = Dec.parse(L), w = Dec.parse(W), q = parseInt(Q, 10);
      if (l && w && q > 0 && !l.isZero() && !w.isZero()) return { l: l, w: w, q: q };
      return null;
    }
    function refreshAddLine() { $('#btn-line').disabled = !lineValid(); }

    function refreshTotals() {
      var tmp = { lines: lines };
      var area = OD.entryTotalArea(tmp);
      var p = Dec.parse(P);
      var total = p ? area.mul(p).setScale(OD.AREA_SCALE) : null;
      $('#r-area').textContent = OD.fmt2(area) + ' m²';
      $('#r-price').textContent = (total ? OD.fmt2(total) : '0.00') + ' ' + sym;
      $('#btn-add').disabled = !(lines.length > 0 && p && !p.isZero());
    }

    function renderLines() {
      var box = $('#lines');
      if (!lines.length) {
        box.innerHTML = '<div class="empty-note">' + esc(t.noLinesYet) + '</div>';
      } else {
        box.innerHTML = '<div class="lines-scroll">' + lines.map(function (l) {
          return '<div class="line-row ltr"><span class="line-text">' + lineHtml(l, 'FULL', '') + '</span>' +
            '<button class="icon-btn small" data-act="edit" data-id="' + esc(l.id) + '" aria-label="' + esc(t.editLine) + '">' + ICON.edit + '</button>' +
            '<button class="icon-btn small danger" data-act="remove" data-id="' + esc(l.id) + '" aria-label="' + esc(t.removeLine) + '">' + ICON.close + '</button></div>';
        }).join('') + '</div>';
      }
      refreshTotals();
    }

    function addLine() {
      var v = lineValid();
      if (!v) return;
      lines.push({ id: OD.newId(), qty: v.q, lengthM: OD.fromUnit(v.l, unit).toPlain(), widthM: OD.fromUnit(v.w, unit).toPlain() });
      L = ''; W = ''; Q = '1';
      $('#f-len').value = ''; $('#f-wid').value = ''; $('#f-qty').value = '1';
      refreshAddLine();
      renderLines();
      $('#f-len').focus();
    }

    $('#lines').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var id = b.dataset.id;
      var line = lines.find(function (l) { return l.id === id; });
      if (!line) return;
      if (b.dataset.act === 'remove') {
        lines = lines.filter(function (l) { return l.id !== id; });
      } else {
        L = OD.toUnit(Dec.parse(line.lengthM), unit).toPlain();
        W = OD.toUnit(Dec.parse(line.widthM), unit).toPlain();
        Q = String(line.qty);
        $('#f-len').value = L; $('#f-wid').value = W; $('#f-qty').value = Q;
        lines = lines.filter(function (l) { return l.id !== id; });
        refreshAddLine();
        $('#f-len').focus();
      }
      renderLines();
    });

    bindNumber($('#f-len'), function (v) { L = v; refreshAddLine(); });
    bindNumber($('#f-wid'), function (v) { W = v; refreshAddLine(); });
    bindNumber($('#f-qty'), function (v) { Q = v; refreshAddLine(); }, true);
    bindNumber($('#f-price'), function (v) { P = v; refreshTotals(); });
    $('#f-qty').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addLine(); } });
    $('#f-price').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.target.blur(); });
    $('#btn-line').onclick = addLine;

    $('#btn-add').onclick = function () {
      var p = Dec.parse(P);
      if (!lines.length || !p || p.isZero()) return;
      var snapLines = lines.map(function (l) { return Object.assign({}, l); });
      var price = p.toPlain();
      askName(edit ? edit.name : '', function (name) {
        if (edit) {
          updateEntry(edit.id, name, snapLines, price);
          goBack();
        } else {
          addEntry(name, 'FULL', snapLines, price);
          lines = [];
          renderLines();
          toast(t.addedToLog);
        }
      });
    };
    renderLines();
  }

  /* ================= entry card (log + trash) ================= */
  function cardHtml(e, query, actionsHtml) {
    var t = T();
    var nq = OD.numericQuery(query);
    var name = e.name.trim() ? OD.highlight(e.name, query.trim()) : esc(t.noName);
    var lines = e.lines.map(function (l) { return '<div class="line">' + lineHtml(l, e.type, nq) + '</div>'; }).join('');
    return '<article class="entry"><div class="entry-main ltr"><div class="entry-left"><div class="entry-name">' + name + '</div>' + lines + '</div>' +
      '<div class="entry-sep"></div><div class="entry-right"><span class="muted">' + esc(t.totalArea) + '</span>' +
      '<b>' + OD.fmt2(OD.entryTotalArea(e)) + ' m²</b><b class="accent">' + OD.fmt2(OD.entryTotalPrice(e)) + ' ' + symbol() + '</b></div></div>' +
      '<div class="entry-actions">' + actionsHtml + '</div></article>';
  }

  /* ================= log ================= */
  function viewLog() {
    var t = T(), s = state.settings;
    var query = '';
    var focused = false;
    var c = shell(t.log);
    c.innerHTML = '<div class="search-wrap"><span class="search-icon">' + ICON.search + '</span>' +
      '<input id="q" type="text" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="' + esc(t.searchHint) + '">' +
      '<button class="icon-btn clear" id="q-clear" hidden aria-label="' + esc(t.clearSearch) + '">' + ICON.close + '</button></div>' +
      '<div class="sugs" id="sugs" hidden></div><div id="list"></div>';
    var input = $('#q'), clear = $('#q-clear'), sugs = $('#sugs'), list = $('#list');

    function renderList() {
      var q = query.trim();
      var active = activeEntries();
      var filtered = active.filter(function (e) { return OD.entryMatches(e, q, s.unit); });
      if (!filtered.length) {
        list.innerHTML = '<div class="empty-note big">' + esc(active.length ? t.noResults : t.emptyLog) + '</div>';
        return;
      }
      var html = '';
      var lastDate = '';
      filtered.forEach(function (e) {
        var d = OD.dateKey(e.createdAt);
        if (d !== lastDate) { html += '<div class="date-wrap"><span class="date-pill">' + d + '</span></div>'; lastDate = d; }
        html += cardHtml(e, q,
          '<button class="act" data-act="edit" data-id="' + esc(e.id) + '">' + esc(t.edit) + '</button><span class="sep"></span>' +
          '<button class="act danger" data-act="delete" data-id="' + esc(e.id) + '">' + esc(t.delete) + '</button><span class="sep"></span>' +
          '<button class="act" data-act="dup" data-id="' + esc(e.id) + '">' + esc(t.duplicate) + '</button>');
      });
      list.innerHTML = html;
    }

    function updateSugs() {
      var q = query.trim().toLowerCase();
      var names = [];
      if (focused && q) {
        activeEntries().forEach(function (e) {
          var l = e.name.toLowerCase();
          if (e.name.trim() && l.indexOf(q) >= 0 && l !== q && names.indexOf(e.name) < 0) names.push(e.name);
        });
        names = names.slice(0, 5);
      }
      sugs.hidden = names.length === 0;
      sugs.innerHTML = names.map(function (n) { return '<button class="sug" data-name="' + esc(n) + '">' + esc(n) + '</button>'; }).join('');
    }

    input.addEventListener('input', function () {
      query = input.value;
      clear.hidden = !query;
      renderList(); updateSugs();
    });
    input.addEventListener('focus', function () { focused = true; updateSugs(); });
    input.addEventListener('blur', function () { setTimeout(function () { focused = false; updateSugs(); }, 200); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') input.blur(); });
    clear.onclick = function () { query = ''; input.value = ''; clear.hidden = true; renderList(); updateSugs(); };
    sugs.addEventListener('click', function (e) {
      var b = e.target.closest('[data-name]');
      if (!b) return;
      query = b.dataset.name; input.value = query; clear.hidden = false;
      input.blur(); renderList();
    });

    list.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var id = b.dataset.id;
      var entry = findEntry(id);
      if (!entry) return;
      if (b.dataset.act === 'edit') {
        navigate(entry.type === 'SINGLE' ? 'single' : 'full', { edit: id });
      } else if (b.dataset.act === 'dup') {
        duplicateEntry(id); renderList(); toast(t.duplicated);
      } else {
        var doTrash = function () {
          moveToTrash(id); renderList();
          toast(t.movedToTrash, { actionLabel: t.undo, onAction: function () { restoreEntry(id); renderList(); } });
        };
        if (s.confirmDelete) confirmDialog(t.moveToTrashTitle, t.moveToTrashMessage, t.delete, doTrash); else doTrash();
      }
    });
    renderList();
  }

  /* ================= trash ================= */
  function viewTrash() {
    var t = T();
    var action = trashedEntries().length
      ? '<button class="icon-btn danger" id="btn-empty" aria-label="' + esc(t.emptyTrashAction) + '">' + ICON.trashForever + '</button>' : '';
    var c = shell(t.trash, action);
    function renderList() {
      var items = trashedEntries();
      if (!items.length) { c.innerHTML = '<div class="empty-note big">' + esc(t.trashEmpty) + '</div>'; var b = $('#btn-empty'); if (b) b.remove(); return; }
      c.innerHTML = items.map(function (e) {
        return '<div class="trash-item"><div class="muted small">' + esc(t.deletedOn(OD.dateKey(e.deletedAt))) + '</div>' +
          cardHtml(e, '',
            '<button class="act" data-act="restore" data-id="' + esc(e.id) + '">' + esc(t.restore) + '</button><span class="sep"></span>' +
            '<button class="act danger" data-act="forever" data-id="' + esc(e.id) + '">' + esc(t.deleteForever) + '</button>') + '</div>';
      }).join('');
    }
    c.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var id = b.dataset.id;
      if (b.dataset.act === 'restore') { restoreEntry(id); renderList(); toast(t.restored); }
      else confirmDialog(t.deleteForeverTitle, t.deleteForeverMessage, t.deleteForever, function () { deleteForever(id); renderList(); });
    });
    var be = $('#btn-empty');
    if (be) be.onclick = function () {
      confirmDialog(t.emptyTrashTitle, t.emptyTrashMessage, t.emptyTrashAction, function () { emptyTrash(); renderList(); });
    };
    renderList();
  }

  /* ================= settings & backup ================= */
  function radioRow(name, value, label, checked) {
    return '<label class="opt"><input type="radio" name="' + name + '" value="' + value + '"' + (checked ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  }
  function switchRow(key, label, checked) {
    return '<label class="opt switch"><span>' + esc(label) + '</span><input type="checkbox" data-key="' + key + '"' + (checked ? ' checked' : '') + '></label>';
  }
  function section(title, body) { return '<section class="card sect"><h2>' + esc(title) + '</h2>' + body + '</section>'; }

  function viewSettings() {
    var t = T(), s = state.settings;
    var c = shell(t.settings);
    c.innerHTML =
      section(t.language, radioRow('language', 'ar', 'العربية', s.language === 'ar') + radioRow('language', 'fr', 'Français', s.language === 'fr') + radioRow('language', 'en', 'English', s.language === 'en')) +
      section(t.unit, '<div class="opts-row ltr">' + radioRow('unit', 'MM', 'mm', s.unit === 'MM') + radioRow('unit', 'CM', 'cm', s.unit === 'CM') + radioRow('unit', 'M', 'm', s.unit === 'M') + '</div>') +
      section(t.currency, radioRow('currency', 'MAD', t.currencyMad, s.currency === 'MAD') + radioRow('currency', 'USD', t.currencyUsd, s.currency === 'USD')) +
      section(t.defaultPriceTitle, switchRow('defaultPriceEnabled', t.defaultPriceSwitch, s.defaultPriceEnabled) +
        (s.defaultPriceEnabled ? fieldHtml('f-defprice', t.price, symbol() + '/m²', s.defaultPrice, 'decimal', 'done') : '')) +
      section(t.theme, radioRow('theme', 'system', t.themeSystem, s.theme === 'system') + radioRow('theme', 'light', t.themeLight, s.theme === 'light') + radioRow('theme', 'dark', t.themeDark, s.theme === 'dark')) +
      section(t.trashSection, switchRow('autoDelete', t.autoDelete, s.autoDelete) +
        (s.autoDelete ? radioRow('autoDeleteDays', '30', t.daysAfter(30), s.autoDeleteDays === 30) + radioRow('autoDeleteDays', '90', t.daysAfter(90), s.autoDeleteDays === 90) : '') +
        switchRow('confirmDelete', t.confirmDelete, s.confirmDelete)) +
      section(t.backupSection, '<p class="muted small">' + esc(t.backupHint) + '</p>' +
        '<button class="btn btn-outline" data-bk="save">' + ICON.download + '<span>' + esc(t.exportFile) + '</span></button>' +
        '<button class="btn btn-outline" data-bk="share">' + ICON.share + '<span>' + esc(t.shareBackup) + '</span></button>' +
        '<button class="btn btn-outline" data-bk="copy">' + ICON.copy + '<span>' + esc(t.copyBackup) + '</span></button>' +
        '<button class="btn btn-outline" data-bk="file">' + ICON.upload + '<span>' + esc(t.importBackup) + '</span></button>' +
        '<button class="btn btn-outline" data-bk="text">' + ICON.upload + '<span>' + esc(t.restoreFromText) + '</span></button>') +
      section(t.aboutSection, '<p class="about"><b>' + esc(t.madeBy) + '</b></p><p class="muted">' + esc(t.versionLabel(APP_VERSION)) + '</p>');

    function rerender() { var y = window.scrollY; render(); window.scrollTo(0, y); }
    c.addEventListener('change', function (e) {
      var el = e.target;
      if (el.type === 'radio') {
        var v = el.value;
        state.settings[el.name] = el.name === 'autoDeleteDays' ? Number(v) : v;
        saveSettings();
        if (el.name === 'autoDeleteDays') purgeOld();
        rerender();
      } else if (el.type === 'checkbox' && el.dataset.key) {
        state.settings[el.dataset.key] = el.checked;
        saveSettings();
        if (el.dataset.key === 'autoDelete') purgeOld();
        rerender();
      }
    });
    var dp = $('#f-defprice');
    if (dp) bindNumber(dp, function (v) { state.settings.defaultPrice = v; saveSettings(); });
    c.addEventListener('click', function (e) {
      var b = e.target.closest('[data-bk]');
      if (!b) return;
      var a = b.dataset.bk;
      if (a === 'save') downloadBackup();
      else if (a === 'share') shareBackup();
      else if (a === 'copy') copyBackup();
      else if (a === 'file') pickBackupFile();
      else if (a === 'text') pasteBackupDialog();
    });
  }

  function backupName() { return 'oriental-decope-' + OD.fileStamp(Date.now()) + '.json'; }

  function downloadBackup() {
    var t = T();
    try {
      var blob = new Blob([OD.encodeBackup(state.entries)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = backupName();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      toast(t.exported(state.entries.length));
    } catch (e) { toast(t.errorGeneric); }
  }

  function shareBackup() {
    var t = T();
    var json = OD.encodeBackup(state.entries);
    var name = backupName();
    function tryShare(type) {
      var file = new File([json], name, { type: type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: name }).then(function () { return true; });
      return Promise.resolve(false);
    }
    if (!navigator.share) { downloadBackup(); return; }
    tryShare('application/json')
      .then(function (ok) { return ok ? true : tryShare('text/plain'); })
      .then(function (ok) { if (!ok) downloadBackup(); })
      .catch(function (e) { if (!(e && e.name === 'AbortError')) { downloadBackup(); } });
  }

  function copyBackup() {
    var t = T();
    var json = OD.encodeBackup(state.entries);
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = json; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      toast(ok ? t.copied : t.errorGeneric);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(json).then(function () { toast(t.copied); }, fallback);
    } else { fallback(); }
  }

  function importText(text) {
    var t = T();
    var incoming;
    try { incoming = OD.decodeBackup(text); } catch (e) { toast(t.importFailed, { duration: 5000 }); return; }
    var r = OD.mergeEntries(state.entries, incoming);
    mutate(function () { return r.merged; });
    toast(t.importDone(r.added, r.updated), { duration: 5000 });
  }

  function pickBackupFile() {
    var input = document.createElement('input');
    input.type = 'file';
    input.style.display = 'none';
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      input.remove();
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () { importText(String(reader.result)); };
      reader.onerror = function () { toast(T().errorGeneric); };
      reader.readAsText(f);
    });
    document.body.appendChild(input);
    input.click();
  }

  function pasteBackupDialog() {
    var t = T();
    var d = document.createElement('div');
    d.className = 'dialog';
    d.innerHTML = '<h2>' + esc(t.restoreFromText) + '</h2><textarea id="paste-box" rows="6" dir="ltr" placeholder="' + esc(t.pasteHere) + '"></textarea>' +
      '<div class="row-btns"><button class="btn btn-outline" data-x="cancel">' + esc(t.cancel) + '</button><button class="btn" data-x="ok">' + esc(t.confirm) + '</button></div>';
    var close = openModal(d);
    $('[data-x=cancel]', d).onclick = close;
    $('[data-x=ok]', d).onclick = function () { var v = $('#paste-box', d).value; close(); importText(v); };
    $('#paste-box', d).focus();
  }

  /* ================= start ================= */
  purgeOld();
  applyLangTheme();
  history.replaceState({ d: 1 }, '');
  render();
  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () { /* ignore */ }); }
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () { /* ignore */ }); });
  }
})();
