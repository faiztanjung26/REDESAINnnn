/*
  Isi logsheet (templates/dashboard/logsheet_fill.html).
  Saat form dikirim: konfirmasi, lalu entries_json dibangun dari baris .ls-entry.
  Bacaan  -> {id, value, description}; centang -> {id, is_completed, description}.
  description adalah catatan entri yang sudah tersimpan (data-desc), dikirim ulang supaya tidak terhapus,
  karena server menimpa description dengan isi kiriman.
  Versi lama memanggil form.submit() dari tombol toolbar; itu melewati event submit, jadi entries_json selalu "[]".
*/
(function () {
  'use strict';
  var form = document.getElementById('fillForm');
  if (!form) return;

  // centang tugas: kotak centang bawaan menyalin keadaannya ke input tersembunyi entry_checked_<id> (paritas versi lama)
  form.addEventListener('change', function (e) {
    var cb = e.target.closest('.ls-check-input');
    if (!cb) return;
    var hidden = form.querySelector('input[name="entry_checked_' + cb.dataset.entryId + '"]');
    if (hidden) hidden.value = cb.checked ? '1' : '0';
  });

  form.addEventListener('submit', function (e) {
    var btn = document.getElementById('lsSubmit');
    if (!btn) { e.preventDefault(); return; } // hanya Draft yang punya tombol kirim
    if (!window.confirm('Submit logsheet ini untuk approval?')) { e.preventDefault(); return; }

    var entries = [];
    form.querySelectorAll('.ls-entry').forEach(function (li) {
      var id = parseInt(li.dataset.entryId, 10);
      var desc = li.dataset.desc || '';
      var val = li.querySelector('input[name^="entry_value_"]');
      if (val) {
        entries.push({ id: id, value: val.value, description: desc });
      } else {
        var cb = li.querySelector('.ls-check-input');
        entries.push({ id: id, is_completed: !!(cb && cb.checked), description: desc });
      }
    });
    document.getElementById('entriesJson').value = JSON.stringify(entries);

    // cegah kirim ganda
    btn.setAttribute('aria-busy', 'true');
    window.setTimeout(function () { btn.disabled = true; }, 0);
  });
})();
