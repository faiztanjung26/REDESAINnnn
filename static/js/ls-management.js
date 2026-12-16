/*
  Logsheet Management (templates/dashboard/logsheet_management.html), tanpa jQuery/Select2.
  - Pengalih Grid/List: switchLogsheetView(mode), simpan ke localStorage 'logsheet_view_mode' dan #viewModeInput.
  - Modal #addAssetModal: rentang tanggal + hari (checkbox repeat_days), daftar equipment terpilih; tiap equipment
    mengirim asset_ids, times_<aid> (minimal 1 jam), tech_ids_<aid> (maks. 2 teknisi lewat pemilih + label).
  - Modal #scheduleModal: openScheduleModal(assetId, assetName, siteId); teknisi (user_id, maks. 2) disaring per site.
  Teks dari data (nama aset/teknisi) selalu lewat textContent, tidak lewat HTML.
*/
(function () {
  'use strict';

  var DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var MAX_TECH = 2;

  function $id(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function icon(name) { var i = el('i', 'bi bi-' + name); i.setAttribute('aria-hidden', 'true'); return i; }
  function clone(tplId) { return $id(tplId).content.firstElementChild.cloneNode(true); }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  var users = [];
  try { users = JSON.parse(($id('lsmUsers') || {}).textContent || '[]'); } catch (e) { users = []; }

  /* ---------- Grid / List ---------- */
  function switchLogsheetView(mode) {
    var list = mode === 'list';
    var grid = $id('gridViewContainer'), rows = $id('listViewContainer'), input = $id('viewModeInput');
    if (grid) { grid.hidden = list; }
    if (rows) { rows.hidden = !list; }
    var bg = $id('btnViewGrid'), bl = $id('btnViewList');
    if (bg) { bg.setAttribute('aria-pressed', String(!list)); }
    if (bl) { bl.setAttribute('aria-pressed', String(list)); }
    if (input) { input.value = list ? 'list' : 'grid'; }
    try { localStorage.setItem('logsheet_view_mode', list ? 'list' : 'grid'); } catch (e) { /* penyimpanan diblokir */ }
  }
  window.switchLogsheetView = switchLogsheetView;
  each(document.querySelectorAll('[data-view]'), function (b) {
    b.addEventListener('click', function () { switchLogsheetView(b.getAttribute('data-view')); });
  });
  (function () {
    var urlView = new URLSearchParams(window.location.search).get('view_mode');
    var saved = null;
    try { saved = localStorage.getItem('logsheet_view_mode'); } catch (e) { saved = null; }
    if (urlView) { switchLogsheetView(urlView); } else if (saved) { switchLogsheetView(saved); }
  })();

  /* ---------- Pemilih teknisi (pilih dari daftar, tampil sebagai label, maks. 2) ---------- */
  // sel: <select> tanpa name; chips: <ul>; field: nama input tersembunyi tiap teknisi terpilih.
  function TechPicker(sel, chips, field, who) {
    this.sel = sel; this.chips = chips; this.field = field; this.who = who || '';
    this.allowed = users;
    var self = this;
    sel.addEventListener('change', function () {
      var u = self.find(sel.value);
      if (!u) { return; }
      self.add(u);
      self.render();
      if (sel.disabled) {
        var xs = chips.querySelectorAll('.cwf-chip-x');
        if (xs.length) { xs[xs.length - 1].focus(); }
      } else { sel.focus(); }
    });
    chips.addEventListener('click', function (e) {
      var x = e.target.closest('.cwf-chip-x');
      if (!x) { return; }
      x.closest('.cwf-chip').remove();
      self.render();
      sel.focus();
    });
    this.render();
  }
  TechPicker.prototype.find = function (id) {
    for (var i = 0; i < users.length; i++) { if (users[i].id === id) { return users[i]; } }
    return null;
  };
  TechPicker.prototype.chosen = function () {
    var ids = [];
    each(this.chips.querySelectorAll('input[type="hidden"]'), function (h) { ids.push(h.value); });
    return ids;
  };
  TechPicker.prototype.add = function (u) {
    var li = clone('lsmChipTpl');
    li.querySelector('.cwf-chip-name').textContent = u.name;
    var h = li.querySelector('input');
    h.name = this.field;
    h.value = u.id;
    li.querySelector('.cwf-chip-x').setAttribute('aria-label', 'Hapus ' + u.name + (this.who ? ' dari ' + this.who : ''));
    this.chips.appendChild(li);
  };
  TechPicker.prototype.render = function () {
    var ids = this.chosen(), full = ids.length >= MAX_TECH, sel = this.sel;
    sel.textContent = '';
    sel.appendChild(new Option(full ? 'Sudah 2 teknisi (maksimal)' : 'Pilih teknisi (maks. 2, opsional)', ''));
    this.allowed.forEach(function (u) {
      if (ids.indexOf(u.id) === -1) { sel.appendChild(new Option(u.name, u.id)); }
    });
    sel.value = '';
    sel.disabled = full;
    this.chips.hidden = ids.length === 0;
  };
  TechPicker.prototype.reset = function (allowed) {
    this.chips.textContent = '';
    this.allowed = allowed || users;
    this.render();
  };

  /* ---------- Modal tambah & jadwalkan aset ---------- */
  var addForm = $id('formAddAsset');
  if (addForm) {
    var pick = $id('bulkAssetSelect'), box = $id('selectedEquipmentsContainer');
    var emptyNote = $id('noEquipmentsPlaceholder'), badge = $id('selectedCountBadge');
    var multi = $id('toggleMultiDay'), startIn = $id('bulkStartDate'), endIn = $id('bulkEndDate');
    var endCol = $id('endDateCol'), daysCol = $id('daysFilterCol'), preview = $id('schedulePreviewAlert');
    var dayBoxes = addForm.querySelectorAll('input[name="repeat_days"]');
    var seq = 0;

    var refreshAssets = function () {
      var rows = box.querySelectorAll('.lsm-eq'), have = {};
      each(rows, function (r) { have[r.getAttribute('data-asset-id')] = true; });
      badge.textContent = rows.length + ' Equipment Terpilih';
      emptyNote.hidden = rows.length > 0;
      pick.required = rows.length === 0;
      each(pick.options, function (o) { if (o.value) { o.hidden = o.disabled = !!have[o.value]; } });
      pick.value = '';
    };

    var renumberTimes = function (row) {
      var name = row.getAttribute('data-name');
      var items = row.querySelectorAll('.lsm-time');
      each(items, function (li, i) {
        li.querySelector('input').setAttribute('aria-label', 'Jam pemeriksaan ' + (i + 1) + ', ' + name);
        li.querySelector('.lsm-time-del').setAttribute('aria-label', 'Hapus jam pemeriksaan ' + (i + 1) + ', ' + name);
      });
    };

    var addTime = function (row, value, focus) {
      var aid = row.getAttribute('data-asset-id'), list = row.querySelector('.lsm-times');
      if (!value) {
        var inputs = list.querySelectorAll('input'), last = inputs.length ? inputs[inputs.length - 1].value : '';
        value = '08:00';
        if (last) {
          // jam terakhir + 4 jam, berputar setelah 24
          var p = last.split(':');
          var h = (parseInt(p[0], 10) + 4) % 24;
          value = isNaN(h) ? '12:00' : String(h).padStart(2, '0') + ':' + (p[1] || '00');
        }
      }
      var li = clone('lsmTimeTpl'), input = li.querySelector('input');
      input.name = 'times_' + aid;
      input.value = value;
      list.appendChild(li);
      renumberTimes(row);
      if (focus) { input.focus(); }
    };

    var addAsset = function (opt) {
      var aid = opt.value;
      if (!aid || box.querySelector('.lsm-eq[data-asset-id="' + aid + '"]')) { return; }
      var name = opt.getAttribute('data-name') || opt.textContent.trim();
      var code = opt.getAttribute('data-code') || '', site = opt.getAttribute('data-site') || '';
      var row = clone('lsmEqTpl');
      seq += 1;
      row.setAttribute('data-asset-id', aid);
      row.setAttribute('data-name', name);
      row.querySelector('input[name="asset_ids"]').value = aid;
      row.querySelector('.lsm-eq-name').textContent = name;
      var codeEl = row.querySelector('.lsm-eq-code');
      if (code) { codeEl.textContent = code; } else { codeEl.remove(); }
      var siteEl = row.querySelector('.lsm-eq-site');
      if (site) { siteEl.appendChild(icon('geo-alt')); siteEl.appendChild(document.createTextNode(site)); } else { siteEl.remove(); }
      row.querySelector('.lsm-eq-del').setAttribute('aria-label', 'Hapus ' + name + ' dari daftar');
      var tl = row.querySelector('.lsm-time-label');
      tl.id = 'lsmTimeLbl' + seq;
      row.querySelector('.lsm-eq-times').setAttribute('aria-labelledby', tl.id);
      row.querySelector('.lsm-time-add').setAttribute('aria-label', 'Tambah jam pemeriksaan, ' + name);
      var sel = row.querySelector('.lsm-tech-pick');
      sel.id = 'lsmTech' + seq;
      row.querySelector('.lsm-tech-label').setAttribute('for', sel.id);
      var chips = row.querySelector('.lsm-chips');
      chips.setAttribute('aria-label', 'Teknisi terpilih untuk ' + name);
      box.appendChild(row);
      new TechPicker(sel, chips, 'tech_ids_' + aid, name);
      addTime(row, '08:00');
    };

    pick.addEventListener('change', function () {
      var opt = pick.options[pick.selectedIndex];
      if (opt && opt.value) { addAsset(opt); refreshAssets(); pick.focus(); }
    });
    $id('lsmAllAssets').addEventListener('click', function () {
      each(pick.options, function (o) { if (o.value) { addAsset(o); } });
      refreshAssets();
    });

    box.addEventListener('click', function (e) {
      var row = e.target.closest('.lsm-eq');
      if (!row) { return; }
      if (e.target.closest('.lsm-eq-del')) {
        row.remove();
        refreshAssets();
        pick.focus();
      } else if (e.target.closest('.lsm-time-add')) {
        addTime(row, '', true);
      } else if (e.target.closest('.lsm-time-del')) {
        var items = row.querySelectorAll('.lsm-time');
        if (items.length <= 1) { alert('Minimal harus ada 1 jam pemeriksaan.'); return; }
        var li = e.target.closest('.lsm-time'), next = li.nextElementSibling || li.previousElementSibling;
        li.remove();
        renumberTimes(row);
        if (next) { next.querySelector('.lsm-time-del').focus(); }
      }
    });

    /* rentang tanggal + hari */
    var ymd = function (d) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    };
    var parse = function (s) { return new Date(s + 'T00:00:00'); };
    var short = function (d) { return d.getDate() + ' ' + BULAN[d.getMonth()]; };
    var pickedDays = function () {
      var s = {};
      each(dayBoxes, function (c) { if (c.checked) { s[c.value] = true; } });
      return s;
    };

    var updatePreview = function () {
      if (!multi.checked || !startIn.value) { preview.hidden = true; return; }
      var start = parse(startIn.value), end = start;
      if (endIn.value) { end = parse(endIn.value); if (end < start) { end = start; } }
      var days = pickedDays(), any = Object.keys(days).length > 0, hits = [];
      for (var cur = new Date(start.getTime()); cur <= end; cur.setDate(cur.getDate() + 1)) {
        var w = cur.getDay() === 0 ? 6 : cur.getDay() - 1; // 0 = Senin, sama dengan server
        if (!any || days[String(w)]) { hits.push(new Date(cur.getTime())); }
      }
      preview.textContent = '';
      preview.hidden = false;
      preview.classList.toggle('is-warn', hits.length === 0);
      if (hits.length === 0) {
        preview.appendChild(icon('exclamation-triangle-fill'));
        var t = el('span');
        t.appendChild(el('strong', null, 'Tidak ada hari yang cocok'));
        t.appendChild(document.createTextNode(' pada rentang ' + short(start) + ' s/d ' + short(end) +
          '. Ubah Sampai Tanggal agar mencakup hari yang dipilih.'));
        preview.appendChild(t);
        return;
      }
      preview.appendChild(icon('calendar-check-fill'));
      var body = el('span');
      body.appendChild(document.createTextNode('Jadwal akan dibuat untuk '));
      body.appendChild(el('strong', null, hits.length + ' hari'));
      if (!any) { body.appendChild(el('span', 'lsm-preview-note', ' (Setiap Hari)')); }
      body.appendChild(document.createTextNode(': '));
      var sample = hits.slice(0, 4).map(function (d) {
        return DAYS[d.getDay() === 0 ? 6 : d.getDay() - 1] + ' (' + short(d) + ')';
      }).join(', ');
      body.appendChild(el('span', 'lsm-preview-list', sample + (hits.length > 4 ? ', dan +' + (hits.length - 4) + ' hari lainnya' : '')));
      preview.appendChild(body);
    };

    multi.addEventListener('change', function () {
      var on = multi.checked;
      endCol.hidden = !on;
      daysCol.hidden = !on;
      endIn.required = on;
      if (on) {
        // default sampai tanggal = mulai + 7 hari bila kosong atau tidak setelah tanggal mulai
        if (startIn.value) {
          var s = parse(startIn.value);
          if (!endIn.value || parse(endIn.value) <= s) {
            var n = new Date(s.getTime());
            n.setDate(n.getDate() + 7);
            endIn.value = ymd(n);
          }
        }
      } else {
        endIn.value = '';
      }
      updatePreview();
    });
    startIn.addEventListener('change', updatePreview);
    endIn.addEventListener('change', updatePreview);
    each(dayBoxes, function (c) { c.addEventListener('change', updatePreview); });
    each(addForm.querySelectorAll('[data-days]'), function (b) {
      b.addEventListener('click', function () {
        var want = b.getAttribute('data-days').split(',');
        each(dayBoxes, function (c) { c.checked = want.indexOf(c.value) !== -1; });
        updatePreview();
      });
    });

    refreshAssets();
  }

  /* ---------- Modal jadwalkan cepat ---------- */
  var quickSel = $id('modalScheduleTech');
  var quick = quickSel ? new TechPicker(quickSel, $id('modalScheduleChips'), 'user_id', '') : null;

  function openScheduleModal(assetId, assetName, siteId) {
    $id('modalScheduleAssetId').value = assetId;
    $id('modalScheduleAssetName').textContent = assetName;
    var site = siteId == null ? '' : String(siteId);
    if (quick) {
      quick.reset(users.filter(function (u) { return !site || !u.site_id || u.site_id === 'None' || u.site_id === site; }));
    }
    bootstrap.Modal.getOrCreateInstance($id('scheduleModal')).show();
  }
  window.openScheduleModal = openScheduleModal;
  each(document.querySelectorAll('[data-schedule-asset]'), function (b) {
    b.addEventListener('click', function () {
      openScheduleModal(b.getAttribute('data-schedule-asset'), b.getAttribute('data-schedule-name'), b.getAttribute('data-schedule-site'));
    });
  });

  /* ---------- cegah kirim ganda ---------- */
  each(document.querySelectorAll('#formAddAsset, #formQuickSchedule'), function (f) {
    f.addEventListener('submit', function () {
      var b = f.querySelector('button[type="submit"]');
      if (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }
    });
  });
  window.addEventListener('pageshow', function () {
    each(document.querySelectorAll('#formAddAsset button[type="submit"], #formQuickSchedule button[type="submit"]'), function (b) {
      b.disabled = false; b.removeAttribute('aria-busy');
    });
  });
})();
