/*
  Perilaku kecil halaman Ubah tiket Helpdesk (templates/helpdesk/edit.html), dipakai semua peran dan status:
  gambar QR yang baru diminta saat dialog dibuka, konfirmasi sebelum aksi yang membatalkan (data-confirm),
  penahan kirim ganda untuk form kecil (data-once), dan kompresi foto bukti (data-compress).
  Form detail tiket (#hdForm) ada di hd-form.js.
*/
(function () {
  'use strict';

  // Gambar QR dibuat oleh layanan pihak ketiga (api.qrserver.com) dari alamat tiket: baru diminta saat dialog dibuka.
  // Pendengar dipasang di document (acara Bootstrap menggelembung), jadi tidak bergantung pada letak tag skrip terhadap dialog.
  document.addEventListener('show.bs.modal', function (e) {
    if (!e.target || e.target.id !== 'hdQrModal') { return; }
    var img = document.getElementById('hdQrImg');
    var src = img && img.getAttribute('data-src');
    if (img && src && !img.getAttribute('src')) { img.setAttribute('src', src); }
  });

  // Satu pendengar untuk semua form kecil. Berjalan setelah validasi bawaan peramban (required) dan setelah pendengar
  // milik form itu sendiri, jadi kiriman yang sudah dibatalkan (defaultPrevented) tidak menandai form sebagai terkirim.
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (e.defaultPrevented || !f || f.tagName !== 'FORM') { return; }
    var msg = f.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) { e.preventDefault(); return; }
    if (f.hasAttribute('data-once')) {
      if (f.getAttribute('data-sent') === '1') { e.preventDefault(); return; }
      f.setAttribute('data-sent', '1');
      // Tombol tidak dinonaktifkan: tombol nonaktif tidak ikut terkirim, padahal name dan value-nya (status baru) dibutuhkan server.
      if (e.submitter) { e.submitter.setAttribute('aria-busy', 'true'); }
    }
  });

  // Kembali lewat tombol Back dari cache peramban: form kecil bisa dikirim lagi.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) { return; }
    Array.prototype.forEach.call(document.querySelectorAll('form[data-sent]'), function (f) { f.removeAttribute('data-sent'); });
    Array.prototype.forEach.call(document.querySelectorAll('form[data-once] [aria-busy="true"]'), function (b) { b.removeAttribute('aria-busy'); });
  });

  // Foto bukti tugas dikompres di peramban bila pustakanya ada (sama seperti Ubah tiket lama).
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input[type="file"][data-compress]') && typeof window.autoCompressFileInput === 'function') {
      window.autoCompressFileInput(t);
    }
  });
})();
