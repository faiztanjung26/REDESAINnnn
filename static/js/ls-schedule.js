/*
  Form jadwal logsheet (buat dan ubah): templates/dashboard/logsheet_schedule_form.html.
  Kiriman sama seperti versi lama: parameters_json = [{name, entry_type, unit, min, max}], technicians = id dipisah koma.
  Baris parameter dan teknisi digandakan dari <template>; nilainya diisi lewat .value. Versi lama menyisipkan
  value="${name}" ke HTML tanpa escaping, sehingga tanda kutip di nama parameter merusak baris dan membuka celah XSS.
*/
(function () {
  'use strict';
  var form = document.getElementById('scheduleForm');
  if (!form) return;

  var cfg = JSON.parse(document.getElementById('lsSchedData').textContent);
  var site = document.getElementById('siteSelect');
  var asset = document.getElementById('assetSelect');
  var techList = document.getElementById('techniciansContainer');
  var techTpl = document.getElementById('lsTechTpl');
  var paramList = document.getElementById('parametersContainer');
  var paramTpl = document.getElementById('lsParamTpl');
  var empty = document.getElementById('emptyParams');
  var count = document.getElementById('lsParamCount');
  var tplSelect = document.getElementById('logsheetTemplateSelect');
  var meterBtn = document.getElementById('btnLoadMeters');
  var addParamBtn = document.getElementById('lsAddParam');
  var addTechBtn = document.getElementById('lsAddTech');
  var saveBtn = document.getElementById('lsSave');
  var uid = 0;

  /* ---------- parameter checklist ---------- */
  function paramRows() { return paramList.querySelectorAll('.lss-param'); }

  function refreshParams() {
    var rows = paramRows();
    rows.forEach(function (row, i) {
      var n = i + 1;
      row.querySelector('.lss-param-num').textContent = n;
      row.querySelector('.lss-param-name').setAttribute('aria-label', 'Nama parameter ' + n);
      row.querySelector('.lss-param-del').setAttribute('aria-label', 'Hapus parameter ' + n);
    });
    count.textContent = rows.length;
    count.setAttribute('aria-label', rows.length + ' parameter');
    empty.hidden = rows.length > 0;
  }

  function text(v) { return v === null || v === undefined ? '' : String(v); }

  function addParameter(p, focus) {
    p = p || {};
    var row = paramTpl.content.firstElementChild.cloneNode(true);
    row.dataset.entryType = p.entry_type || 'reading';
    row.querySelector('.lss-param-name').value = text(p.name);
    ['unit', 'min', 'max'].forEach(function (k) {
      var input = row.querySelector('input[data-k="' + k + '"]');
      input.id = 'lssParam' + (++uid);
      row.querySelector('label[data-k="' + k + '"]').htmlFor = input.id;
      // String(): batas 0 dari server tetap terkirim sebagai "0"; angka 0 dibaca server sebagai kosong
      input.value = text(p[k]);
    });
    paramList.appendChild(row);
    refreshParams();
    if (focus) row.querySelector('.lss-param-name').focus();
  }

  function clearParams() {
    paramList.textContent = '';
    refreshParams();
  }

  function readParams() {
    return Array.prototype.map.call(paramRows(), function (row) {
      var v = function (k) { return row.querySelector('input[data-k="' + k + '"]').value; };
      return { name: row.querySelector('.lss-param-name').value, entry_type: row.dataset.entryType, unit: v('unit'), min: v('min'), max: v('max') };
    });
  }

  paramList.addEventListener('click', function (e) {
    var del = e.target.closest('.lss-param-del');
    if (!del) return;
    var row = del.closest('.lss-param');
    var next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    refreshParams();
    (next ? next.querySelector('.lss-param-del') : addParamBtn).focus();
  });
  addParamBtn.addEventListener('click', function () { addParameter(null, true); });
  empty.addEventListener('click', function () { addParameter(null, true); });

  /* ---------- teknisi ---------- */
  function techSelects() { return techList.querySelectorAll('select'); }

  function syncTech() {
    var ids = [];
    techSelects().forEach(function (sel, i) {
      sel.setAttribute('aria-label', 'Teknisi ' + (i + 1));
      sel.parentNode.querySelector('.lss-tech-del').setAttribute('aria-label', 'Hapus teknisi ' + (i + 1));
      if (sel.value) ids.push(sel.value);
    });
    document.getElementById('techniciansInput').value = ids.join(',');
  }

  // Sembunyikan opsi dari site lain; keep=false mengosongkan pilihan (dipakai saat site diganti)
  function filterOptions(sel, siteId, keep) {
    if (!keep) sel.value = '';
    sel.querySelectorAll('option:not([value=""])').forEach(function (opt) {
      opt.hidden = !!siteId && opt.getAttribute('data-site-id') !== siteId;
    });
  }

  function addTechnicianRow(selectedId, focus) {
    var row = techTpl.content.firstElementChild.cloneNode(true);
    var sel = row.querySelector('select');
    if (selectedId) sel.value = selectedId;
    filterOptions(sel, site.value, true);
    techList.appendChild(row);
    syncTech();
    if (focus) sel.focus();
  }

  techList.addEventListener('change', syncTech);
  techList.addEventListener('click', function (e) {
    var del = e.target.closest('.lss-tech-del');
    if (!del) return;
    var row = del.closest('.lss-tech');
    var next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    syncTech();
    (next ? next.querySelector('select') : addTechBtn).focus();
  });
  addTechBtn.addEventListener('click', function () { addTechnicianRow('', true); });

  function filterBySite(siteId, keep) {
    filterOptions(asset, siteId, keep);
    techSelects().forEach(function (sel) { filterOptions(sel, siteId, keep); });
    syncTech();
  }
  site.addEventListener('change', function () { filterBySite(site.value, false); });

  /* ---------- muat dari template checklist dan metering aset ---------- */
  tplSelect.addEventListener('change', function () {
    var id = tplSelect.value;
    if (!id) return;
    if (paramRows().length && !confirm('Ini akan mengganti semua parameter yang sudah ada. Lanjutkan?')) {
      tplSelect.value = '';
      return;
    }
    var opt = tplSelect.options[tplSelect.selectedIndex];
    var label = opt.text;
    opt.text = 'Memuat...';
    fetch('/work-orders/api/checklist/' + id)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        clearParams();
        data.forEach(function (p) {
          addParameter({ name: p.standard ? p.parameter + ' (Std: ' + p.standard + ')' : p.parameter });
        });
      })
      .catch(function (err) { alert('Gagal memuat template: ' + err); })
      .then(function () {
        opt.text = label;
        tplSelect.value = '';
      });
  });

  function loadAssetMeters(silentEmpty) {
    var id = asset.value;
    if (!id) {
      if (!silentEmpty) alert('Silakan pilih Target Asset terlebih dahulu!');
      return;
    }
    if (paramRows().length && !confirm('Ini akan mengganti semua parameter yang sudah ada dengan parameter metering dari aset. Lanjutkan?')) return;
    var html = meterBtn.innerHTML;
    meterBtn.innerHTML = '<span class="cwf-spin" aria-hidden="true"></span>Memuat...';
    meterBtn.disabled = true;
    fetch('/dashboard/logsheet/api/asset/' + id + '/meters')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        clearParams();
        if (!data.length) {
          if (!silentEmpty) alert('Aset ini tidak memiliki parameter master metering.');
        } else {
          data.forEach(function (p) { addParameter(p); });
        }
      })
      .catch(function (err) { alert('Gagal memuat metering aset: ' + err); })
      .then(function () {
        meterBtn.innerHTML = html;
        meterBtn.disabled = false;
      });
  }
  meterBtn.addEventListener('click', function () { loadAssetMeters(false); });

  // Halaman buat: metering aset dimuat otomatis bila belum ada parameter (perilaku lama)
  asset.addEventListener('change', function () {
    if (cfg.auto_meters && asset.value && !paramRows().length) loadAssetMeters(true);
  });

  /* ---------- simpan ---------- */
  saveBtn.addEventListener('click', function () {
    document.getElementById('parametersJson').value = JSON.stringify(readParams());
    syncTech();
    if (!form.reportValidity()) return;
    saveBtn.disabled = true; // cegah jadwal ganda karena klik dua kali
    form.submit();
  });
  // Kembali lewat tombol Back browser (bfcache): tombol simpan aktif lagi
  window.addEventListener('pageshow', function () { saveBtn.disabled = false; });

  /* ---------- isi awal ---------- */
  JSON.parse(document.getElementById('lsSchedParams').textContent).forEach(function (p) { addParameter(p); });
  if (cfg.techs.length) {
    cfg.techs.forEach(function (id) { addTechnicianRow(id); });
  } else {
    addTechnicianRow('');
  }
  if (site.value) filterBySite(site.value, true);
  refreshParams();
})();
