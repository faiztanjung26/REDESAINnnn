/*
  Detail logsheet (templates/dashboard/logsheet_detail.html).
  - Tab Bootstrap (role=tablist): tab dibuka sesuai hash URL (#general, #checklist, #signature, #log), sehingga redirect
    server ".../detail#signature" setelah simpan tanda tangan mendarat di tab Signature.
  - Approve: konfirmasi "Approve logsheet ini?" (sama seperti versi lama). Print: window.print().
  - Pad tanda tangan (SignaturePad): dibuat saat kanvas terlihat, diukur ulang saat tab dibuka/resize; saat kirim,
    pad yang terisi ditulis ke input tersembunyi *_signature_input sebagai data URL PNG. Logika sama seperti versi lama.
*/
(function () {
  'use strict';
  var pads = {};

  function resizePad(canvas, pad) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var ratio = Math.max(window.devicePixelRatio || 1, 1);
    var w = Math.round(rect.width * ratio), h = Math.round(rect.height * ratio);
    if (canvas.width === w && canvas.height === h) return;
    var data = pad && !pad.isEmpty() ? pad.toData() : null;
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').scale(ratio, ratio);
    if (pad) {
      pad.clear();
      if (data && data.length) pad.fromData(data);
    }
  }

  function initPads() {
    if (typeof SignaturePad === 'undefined') return;
    ['operator', 'supervisor'].forEach(function (key) {
      var canvas = document.getElementById(key + 'SignaturePad');
      if (!canvas || canvas.offsetParent === null) return;
      if (!pads[key]) pads[key] = new SignaturePad(canvas, { backgroundColor: 'rgba(255, 255, 255, 0)', penColor: 'rgb(0, 0, 0)' });
      resizePad(canvas, pads[key]);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var hash = window.location.hash;
    if (hash && /^#(general|checklist|signature|log)$/.test(hash) && window.bootstrap) {
      var tabBtn = document.querySelector('.ls-tab[data-bs-target="' + hash + '"]');
      if (tabBtn) window.bootstrap.Tab.getOrCreateInstance(tabBtn).show();
    }

    document.querySelectorAll('.ls-tab').forEach(function (btn) {
      btn.addEventListener('shown.bs.tab', function (e) {
        if (e.target.id === 'signature-tab') window.setTimeout(initPads, 50);
      });
    });
    initPads();
    window.addEventListener('resize', initPads);
    var sigPane = document.getElementById('signature');
    if (sigPane && window.ResizeObserver) new ResizeObserver(initPads).observe(sigPane);

    document.querySelectorAll('[data-ls-clear]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pad = pads[btn.getAttribute('data-ls-clear')];
        if (pad) pad.clear();
      });
    });

    var sForm = document.getElementById('signatureForm');
    if (sForm) {
      sForm.addEventListener('submit', function () {
        Object.keys(pads).forEach(function (key) {
          if (pads[key] && !pads[key].isEmpty()) document.getElementById(key + '_signature_input').value = pads[key].toDataURL('image/png');
        });
      });
    }

    var approve = document.getElementById('lsApproveForm');
    if (approve) {
      approve.addEventListener('submit', function (e) {
        if (!window.confirm('Approve logsheet ini?')) e.preventDefault();
      });
    }

    var print = document.getElementById('lsPrint');
    if (print) print.addEventListener('click', function () { window.print(); });
  });
})();
