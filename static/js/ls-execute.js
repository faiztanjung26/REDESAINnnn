/*
  Eksekusi jadwal logsheet (templates/dashboard/logsheet_schedule_execute.html).
  - Kirim #executeForm: entries_json dibangun dari baris .ls-param, bentuk sama seperti versi lama:
      reading -> {entry_type, param_id, parameter_name, unit, value, min, max, description, position}
      lainnya -> {entry_type, param_id, parameter_name, value: '', is_completed, description, position}
    Versi lama memasang handler ke document.querySelector('form'), yaitu form pencarian di top bar,
    sehingga entries_json selalu "[]". Di sini handler diikat langsung ke #executeForm.
  - "Tarik dari API Metering": konfirmasi lalu kirim #pullMetersForm (sama seperti versi lama).
  - Isi otomatis IoT (bila ada iot_url): ambil lewat assets.api_proxy, cocokkan nama metrik (huruf besar) dengan
    nama parameter, isi nilainya dan tandai "Terisi dari IoT". Logika pencocokan sama seperti versi lama.
*/
(function () {
  'use strict';
  var form = document.getElementById('executeForm');
  if (!form) return;

  var pull = document.getElementById('lsPullMeters');
  if (pull) {
    pull.addEventListener('click', function () {
      if (window.confirm('Tarik parameter dari Master Metering aset ini?')) document.getElementById('pullMetersForm').submit();
    });
  }

  form.addEventListener('submit', function () {
    var entries = [];
    form.querySelectorAll('.ls-param').forEach(function (li, index) {
      var d = li.dataset;
      var desc = li.querySelector('.ls-desc');
      desc = desc ? desc.value : '';
      if (d.entryType === 'reading') {
        var val = li.querySelector('.ls-val');
        entries.push({ entry_type: d.entryType, param_id: d.paramId, parameter_name: d.name, unit: d.unit,
          value: val ? val.value : '', min: d.min, max: d.max, description: desc, position: index });
      } else {
        var cb = li.querySelector('.ls-check-input');
        entries.push({ entry_type: d.entryType, param_id: d.paramId, parameter_name: d.name, value: '',
          is_completed: !!(cb && cb.checked), description: desc, position: index });
      }
    });
    document.getElementById('entriesJson').value = JSON.stringify(entries);
    var btn = document.getElementById('lsSave');
    if (btn) { btn.setAttribute('aria-busy', 'true'); window.setTimeout(function () { btn.disabled = true; }, 0); }
  });

  var cfg = {};
  try { cfg = JSON.parse(document.getElementById('lsExecData').textContent) || {}; } catch (e) { cfg = {}; }
  if (!cfg.iot_url || !cfg.proxy) return;

  function extractMetrics(d, prefix) {
    var m = {};
    prefix = prefix || '';
    if (typeof d === 'object' && d !== null && !Array.isArray(d)) {
      Object.keys(d).forEach(function (k) {
        var v = d[k];
        if (Array.isArray(v)) return;
        var p = prefix ? prefix + '.' + k : k;
        if (typeof v === 'number') m[p] = v;
        else if (typeof v === 'object') Object.assign(m, extractMetrics(v, p));
      });
    }
    return m;
  }

  fetch(cfg.proxy + '?url=' + encodeURIComponent(cfg.iot_url))
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var latest = data;
      if (Array.isArray(data) && data.length > 0) {
        latest = data[0];
      } else if (data && typeof data === 'object') {
        var vals = Object.keys(data).map(function (k) { return data[k]; });
        for (var i = 0; i < vals.length; i++) {
          if (Array.isArray(vals[i]) && vals[i].length > 0 && typeof vals[i][0] === 'object') { latest = vals[i][0]; break; }
        }
      }
      var metrics = extractMetrics(latest);
      Object.keys(metrics).forEach(function (key) {
        var name = key.replace(/_/g, ' ').toUpperCase().replace('PARSED DATA.', '');
        form.querySelectorAll('.ls-param[data-entry-type="reading"]').forEach(function (li) {
          if ((li.dataset.name || '').toUpperCase() !== name) return;
          var input = li.querySelector('.ls-val');
          if (!input) return;
          input.value = metrics[key];
          input.classList.add('is-iot');
          var tag = li.querySelector('.ls-iot');
          if (tag) tag.hidden = false;
        });
      });
    })
    .catch(function (err) { console.error('Auto-fill IoT fetch error:', err); });
})();
