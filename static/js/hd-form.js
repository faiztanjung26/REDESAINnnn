/*
  Form tiket Helpdesk: Buat tiket (templates/helpdesk/create.html) dan Ubah tiket (templates/helpdesk/edit.html).

  Nama kolom dan isi kiriman ke server sama seperti form lama (subject, description, divisi_tujuan, modul,
  location_subject, asset, primary_technician_id, technician_ids, tasklist_id, custom_procedures_json,
  checklist_id, custom_checklists_json, dan seterusnya). Yang baru: galat per kolom (bukan alert), daftar tugas dan
  parameter yang selalu terlihat, pilihan Site -> Kategori, Lokasi, Aset, Teknisi memakai <select> biasa
  (Tom Select dilepas), dan tombol simpan yang tidak bisa terkirim dua kali.
  Data dari server lewat <script type="application/json" id="hdFormData">.
*/
(function () {
  'use strict';

  var cfgEl = document.getElementById('hdFormData');
  var form = document.getElementById('hdForm');
  if (!cfgEl || !form) { return; }
  var D;
  try { D = JSON.parse(cfgEl.textContent); } catch (e) { return; }
  if (!D || typeof D !== 'object') { return; }
  ['tasklists', 'checklists', 'procs', 'chks', 'techs'].forEach(function (k) { if (!Array.isArray(D[k])) { D[k] = []; } });
  D.urls = D.urls || {};
  D.keep = D.keep || {};

  // ---------- pembantu DOM ----------
  function $id(id) { return document.getElementById(id); }
  function str(v) { return v == null ? '' : String(v); }
  function kv(x) { return x == null ? '' : x; }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function icon(name) {
    var i = el('i', 'bi bi-' + name);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }
  function option(value, text) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    return o;
  }
  function hasOpt(sel, v) {
    if (!v) { return false; }
    for (var i = 0; i < sel.options.length; i++) { if (sel.options[i].value === v) { return true; } }
    return false;
  }
  function labelOf(sel, v) {
    for (var i = 0; i < sel.options.length; i++) { if (sel.options[i].value === v) { return sel.options[i].textContent; } }
    return v;
  }
  function byText(a, b) { return a.t.localeCompare(b.t, 'id', { numeric: true, sensitivity: 'base' }); }
  function byLabel(a, b) { return a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' }); }
  function focusCtl(c) { if (c && !c.disabled && typeof c.focus === 'function') { c.focus(); } }
  // Permintaan yang menggantung tidak boleh mengunci tombol simpan selamanya: batas 15 detik.
  function getJSON(url) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : 0;
    return fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { clearTimeout(timer); if (!r.ok) { throw new Error(String(r.status)); } return r.json(); },
        function (err) { clearTimeout(timer); throw err; });
  }

  // ---------- elemen (di Ubah tiket sebagian tidak ada: bagian yang terkunci tidak digambar) ----------
  var siteSel = $id('divisiInput'), modulSel = $id('modulInput'), locSel = $id('locInput'), assetSel = $id('assetInput');
  var primSel = $id('primaryAssigneeSelect'), pickSel = $id('assigneePick'), chipsEl = $id('assigneeChips');
  var siteHint = $id('site_hint'), loadErr = $id('hdLoadErr');
  var tlSel = $id('tasklist_select'), clSel = $id('checklist_select');
  var procsInp = $id('custom_procedures_json'), chksInp = $id('custom_checklists_json');
  var subjectInp = $id('hd_subject'), descInp = $id('hd_description');
  var saveBtn = $id('cwfSave'), summaryEl = $id('cwfSummary'), summaryList = $id('cwfSummaryList'), summaryTitle = $id('cwfSummaryTitle');
  var csrfInp = form.querySelector('input[name="csrf_token"]');

  // ---------- data ----------
  function normProc(p) {
    return {
      name: str(p && p.name).trim(),
      estimated_minutes: Math.max(0, parseInt(p && p.estimated_minutes, 10) || 0),
      requires_attachment: !!(p && p.requires_attachment),
      min_photos: Math.max(0, parseInt(p && p.min_photos, 10) || 0)
    };
  }
  function normChk(c) { return { parameter: str(c && c.parameter).trim(), standard: str(c && c.standard).trim() }; }
  function normTech(t) { return { id: str(t && t.id), label: str(t && t.label) }; }
  function clean(list, norm, key) {
    return (Array.isArray(list) ? list : []).map(norm).filter(function (x) { return x[key]; });
  }
  function findById(list, id) {
    for (var i = 0; i < list.length; i++) { if (str(list[i].id) === str(id)) { return list[i]; } }
    return null;
  }

  var S = {
    procs: clean(D.procs, normProc, 'name'),
    chks: clean(D.chks, normChk, 'parameter'),
    techs: clean(D.techs, normTech, 'id'),   // teknisi lain yang sudah dipilih
    pool: []                                  // teknisi yang bisa dipilih di site ini
  };
  var touched = {};
  var submitting = false;
  var loading = { master: false, assets: false };
  function isLoading() { return loading.master || loading.assets; }

  // Mode ubah (D.mode === 'edit'): server mengganti SELURUH daftar tugas atau checklist tiket bila menerima template atau
  // daftar yang berbeda dari yang tersimpan. Karena itu daftar hanya dikirim bila pengguna mengubahnya (dirty); selain itu
  // kolom tersembunyinya berisi [] dan template tetap yang tersimpan, jadi menyimpan detail lain tidak menyentuh tugas dan
  // checklist yang sudah ada (termasuk yang sudah dikerjakan).
  var EDIT = D.mode === 'edit';
  var dirty = { proc: false, chk: false };
  var orig = { procs: clean(D.procs, normProc, 'name'), chks: clean(D.chks, normChk, 'parameter') };
  function defaultValue(sel) {
    if (!sel) { return ''; }
    for (var i = 0; i < sel.options.length; i++) { if (sel.options[i].defaultSelected) { return sel.options[i].value; } }
    return sel.options.length ? sel.options[0].value : '';
  }
  var tl0 = defaultValue(tlSel), cl0 = defaultValue(clSel);
  // Menambah atau menghapus tugas sendiri melepas pilihan template: server mengabaikan daftar yang dikirim bersama template
  // yang sama dengan yang tersimpan.
  function markCustom(kind) {
    if (!EDIT) { return; }
    if (kind === 'proc') { dirty.proc = true; if (tlSel) { tlSel.value = ''; } } else { dirty.chk = true; if (clSel) { clSel.value = ''; } }
  }

  // ---------- pilihan bertingkat: Site -> Kategori, Lokasi, Aset, Teknisi ----------
  var NOTE_IDLE = siteHint ? siteHint.textContent : '';
  function setNote(text) {
    if (!siteHint) { return; }
    siteHint.textContent = text;
    siteHint.hidden = !text;
  }
  function showLoadError(on) { if (loadErr) { loadErr.hidden = !on; } }

  // Isi ulang satu <select>. keep: nilai yang dipertahankan bila masih ada; keepMissing: nilai lama yang tidak ada di
  // daftar baru tetap dipasang sebagai pilihan supaya tidak hilang diam-diam saat disimpan.
  function setList(sel, items, placeholder, keep, keepMissing) {
    if (!sel) { return; }
    var cur = keep == null ? sel.value : str(keep);
    sel.textContent = '';
    sel.appendChild(option('', placeholder));
    items.slice().sort(byText).forEach(function (it) { sel.appendChild(option(it.v, it.t)); });
    if (cur && keepMissing && !hasOpt(sel, cur)) { sel.appendChild(option(cur, cur)); }
    sel.value = hasOpt(sel, cur) ? cur : '';
  }
  // Pilihan yang masih kosong memakai kata di placeholder untuk menjelaskan keadaannya (Memuat, Gagal memuat).
  function holdAll(text) {
    [modulSel, locSel, assetSel, primSel, pickSel].forEach(function (s) {
      if (s && s.options.length === 1) { s.options[0].textContent = text; }
    });
  }

  function labelForTech(id) {
    var i;
    for (i = 0; i < S.pool.length; i++) { if (S.pool[i].id === id) { return S.pool[i].label; } }
    for (i = 0; i < S.techs.length; i++) { if (S.techs[i].id === id) { return S.techs[i].label; } }
    return 'Pengguna #' + id;
  }
  function emptyPoolText() { return siteSel && !siteSel.value ? 'Pilih site dulu' : 'Tidak ada teknisi'; }

  function renderPrimary(id, label) {
    if (!primSel) { return; }
    var cur = id == null ? primSel.value : str(id);
    var curLabel = label || (cur ? labelOf(primSel, cur) : '');
    primSel.textContent = '';
    primSel.appendChild(option('', S.pool.length ? 'Pilih teknisi utama' : emptyPoolText()));
    S.pool.slice().sort(byLabel).forEach(function (u) { primSel.appendChild(option(u.id, u.label)); });
    // yang sudah terpilih tetap terpilih walau tidak ada di daftar site baru
    if (cur && !hasOpt(primSel, cur)) { primSel.appendChild(option(cur, curLabel || cur)); }
    primSel.value = hasOpt(primSel, cur) ? cur : '';
  }

  function renderPicker() {
    if (!pickSel) { return; }
    var taken = {};
    S.techs.forEach(function (a) { taken[a.id] = true; });
    pickSel.textContent = '';
    pickSel.appendChild(option('', S.pool.length ? 'Tambah teknisi' : emptyPoolText()));
    S.pool.slice().sort(byLabel).forEach(function (u) {
      var o = option(u.id, u.label);
      if (taken[u.id]) { o.disabled = true; }   // yang sudah jadi label tidak dipilih dua kali
      pickSel.appendChild(o);
    });
    pickSel.value = '';
  }

  function setDepsEnabled(on) {
    [modulSel, locSel, primSel, pickSel].forEach(function (s) { if (s) { s.disabled = !on; } });
    var t = $id('modulToggle');
    if (t) { t.disabled = !on; }
  }

  // Kosongkan pilihan bawahan site. Pilihan lama dibuang (bukan hanya dinonaktifkan) supaya yang tampil sama dengan
  // yang terkirim: kolom nonaktif tidak ikut terkirim.
  function clearDeps(text) {
    [modulSel, locSel, assetSel, primSel, pickSel].forEach(function (s) {
      if (!s) { return; }
      s.textContent = '';
      s.appendChild(option('', text));
      s.disabled = true;
    });
    var t = $id('modulToggle');
    if (t) { t.disabled = true; }
    S.pool = [];
  }
  function resetDeps() { clearDeps('Pilih site dulu'); }

  var seq = { site: 0, assets: 0 };
  var lastLoad = null;

  // preset: nilai awal Ubah tiket (dipertahankan walau tidak ada di daftar). Tanpa preset, pilihan lama dilepas dan
  // dipilih ulang, kecuali teknisi utama yang tetap terpilih seperti pada form lama.
  function loadSite(site, preset) {
    lastLoad = { site: site, preset: preset };
    var n = ++seq.site;
    ++seq.assets;   // jawaban daftar aset yang masih di jalan sudah basi
    loading.assets = false;
    showLoadError(false);
    if (!site) { loading.master = false; resetDeps(); setNote(NOTE_IDLE); revalidate('tech'); return; }
    loading.master = true;
    setDepsEnabled(false);
    if (assetSel) { assetSel.disabled = true; }
    holdAll('Memuat…');
    setNote('Memuat kategori, lokasi, aset, dan teknisi…');
    getJSON(D.urls.master + '?site_name=' + encodeURIComponent(site))
      .then(function (data) {
        if (n !== seq.site) { return; }
        loading.master = false;
        data = data || {};
        var keep = preset || {};
        var keepMissing = !!preset;
        var mods = (Array.isArray(data.modules) ? data.modules : []).map(function (m) { return { v: str(m.name), t: str(m.name) }; });
        var locs = (Array.isArray(data.locations) ? data.locations : []).map(function (l) { return { v: str(l.name), t: str(l.name) }; });
        setList(modulSel, mods, mods.length ? 'Pilih kategori' : 'Belum ada kategori', kv(keep.modul), keepMissing);
        setList(locSel, locs, locs.length ? 'Pilih lokasi' : 'Belum ada lokasi', kv(keep.loc), keepMissing);
        S.pool = (Array.isArray(data.technicians) ? data.technicians : []).map(function (u) {
          return { id: str(u.id), label: str(u.name) + (u.role ? ' (' + u.role + ')' : '') };
        });
        if (keep.primary) { renderPrimary(keep.primary.id, keep.primary.label); } else { renderPrimary(null); }
        renderPicker();
        setDepsEnabled(true);
        setNote('Data site sudah dimuat.');
        loadAssets(site, locSel ? locSel.value : '', kv(keep.asset), keepMissing);
        revalidate('tech');
      })
      .catch(function () {
        if (n !== seq.site) { return; }
        loading.master = false;
        if (preset) {
          // Ubah tiket: nilai yang sudah ada tetap terpasang di kolomnya dan tetap ikut terkirim; hanya daftar pilihannya yang kosong.
          setDepsEnabled(true);
          if (assetSel) { assetSel.disabled = false; }
          holdAll('Gagal memuat');
        } else {
          clearDeps('Gagal memuat');
        }
        setNote(NOTE_IDLE);
        showLoadError(true);
      });
  }

  function loadAssets(site, loc, keepAsset, keepMissing) {
    if (!assetSel) { return; }
    var n = ++seq.assets;
    if (!site) { loading.assets = false; setList(assetSel, [], 'Pilih site dulu', ''); assetSel.disabled = true; return; }
    loading.assets = true;
    assetSel.disabled = true;
    assetSel.setAttribute('aria-busy', 'true');
    var url = D.urls.assets + '?site_name=' + encodeURIComponent(site);
    if (loc) { url += '&location_name=' + encodeURIComponent(loc); }
    getJSON(url)
      .then(function (data) {
        if (n !== seq.assets) { return; }
        loading.assets = false;
        assetSel.removeAttribute('aria-busy');
        var items = (data && Array.isArray(data.assets) ? data.assets : []).map(function (a) {
          return { v: str(a.name), t: a.code ? str(a.code) + ' - ' + str(a.name) : str(a.name) };
        });
        setList(assetSel, items, items.length ? 'Pilih aset' : 'Tidak ada aset', kv(keepAsset), !!keepMissing);
        assetSel.disabled = false;
      })
      .catch(function () {
        if (n !== seq.assets) { return; }
        loading.assets = false;
        assetSel.removeAttribute('aria-busy');
        if (keepMissing && keepAsset) {
          // Ubah tiket: aset yang sudah ada tetap terpasang dan ikut terkirim; hanya daftar pilihannya yang tidak termuat.
          setList(assetSel, [], 'Gagal memuat aset', keepAsset, true);
          assetSel.disabled = false;
        } else {
          setList(assetSel, [], 'Gagal memuat aset', '');
        }
        showLoadError(true);
      });
  }

  var retryBtn = $id('hdLoadRetry');
  if (retryBtn) { retryBtn.addEventListener('click', function () { if (lastLoad) { loadSite(lastLoad.site, lastLoad.preset); } }); }
  // Dipasang walau kolomnya sedang nonaktif: Lokasi baru aktif setelah data site dimuat, dan pendengar yang dipasang
  // hanya bila kolom aktif saat halaman dibuka tidak pernah jalan.
  if (siteSel) {
    siteSel.addEventListener('change', function () { loadSite(siteSel.value, null); });
  }
  if (locSel) {
    locSel.addEventListener('change', function () { loadAssets(siteSel ? siteSel.value : '', locSel.value, '', false); });
  }

  // ---------- panel tambah sendiri ----------
  function composer(id, onAdd, firstFocus) {
    var toggle = $id(id + 'Toggle'), panel = $id(id + 'Panel');
    if (!toggle || !panel) { return function () {}; }
    function setOpen(on) {
      panel.hidden = !on;
      toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on) { firstFocus(); } else { toggle.focus(); }
    }
    toggle.addEventListener('click', function () { setOpen(panel.hidden); });
    $id(id + 'Done').addEventListener('click', function () { setOpen(false); });
    $id(id + 'Add').addEventListener('click', function () { if (onAdd()) { firstFocus(); } });
    panel.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); setOpen(false); return; }
      // Enter di kolom isian menambah; di sakelar (checkbox) tidak, sakelar hanya dibalik dengan Spasi.
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); if (onAdd()) { firstFocus(); } }
    });
    return setOpen;
  }
  function composerError(id, msg) {
    var n = $id(id);
    if (!n) { return; }
    n.textContent = msg || '';
    n.hidden = !msg;
  }

  // Kategori aset baru: sama seperti fitur "tambah" pada pilihan lama (POST JSON dengan X-CSRFToken), tapi lewat panel.
  var modName = $id('modulName'), modAdd = $id('modulAdd'), modBusy = false;
  var setModulOpen = composer('modul', function () {
    var name = modName.value.trim(), site = siteSel ? siteSel.value : '';
    if (!site) { composerError('modulErr', 'Pilih site dulu.'); focusCtl(siteSel); return false; }
    if (!name) { composerError('modulErr', 'Nama kategori wajib diisi.'); modName.focus(); return false; }
    if (modBusy) { return false; }
    modBusy = true;
    modAdd.disabled = true;
    composerError('modulErr', '');
    fetch(D.urls.createModule, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRFToken': csrfInp ? csrfInp.value : '' },
      body: JSON.stringify({ name: name, site_name: site })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }, function () { return { ok: false, d: null }; }); })
      .then(function (res) {
        modBusy = false;
        modAdd.disabled = false;
        if (!res.ok || !res.d || !res.d.success) { composerError('modulErr', 'Kategori gagal ditambahkan. Coba lagi.'); return; }
        var nm = str(res.d.name || name);
        if (siteSel.value !== site) { return; }   // site diganti selama menunggu: kategori sudah tersimpan, tapi daftar ini milik site lain
        var items = [];
        for (var i = 0; i < modulSel.options.length; i++) {
          if (modulSel.options[i].value) { items.push({ v: modulSel.options[i].value, t: modulSel.options[i].textContent }); }
        }
        if (!hasOpt(modulSel, nm)) { items.push({ v: nm, t: nm }); }
        setList(modulSel, items, 'Pilih kategori', nm, false);
        modName.value = '';
        setModulOpen(false);
      })
      .catch(function () {
        modBusy = false;
        modAdd.disabled = false;
        composerError('modulErr', 'Kategori gagal ditambahkan. Coba lagi.');
      });
    return false;
  }, function () { if (modName) { modName.focus(); } });

  // ---------- daftar: tugas dan parameter ----------
  function badge(tone, ico, text) {
    var b = el('span', 'jt-badge tone-' + tone);
    b.appendChild(icon(ico));
    b.appendChild(document.createTextNode(text));
    return b;
  }
  function removeBtn(kind, i, label) {
    var b = el('button', 'icon-btn is-danger');
    b.type = 'button';
    b.setAttribute('data-rm', kind);
    b.setAttribute('data-i', String(i));
    b.setAttribute('aria-label', label);
    b.appendChild(icon('trash'));
    return b;
  }

  function renderProcs(newIdx) {
    if (!procsInp) { return; }
    procsInp.value = EDIT && !dirty.proc ? '[]' : JSON.stringify(S.procs);
    var ul = $id('procList');
    ul.textContent = '';
    $id('procCount').textContent = S.procs.length + ' tugas';
    $id('procEmpty').hidden = S.procs.length > 0;
    ul.hidden = S.procs.length === 0;
    S.procs.forEach(function (p, i) {
      var li = el('li', i === newIdx ? 'is-new' : '');
      li.appendChild(el('span', 'cwf-item-n', String(i + 1)));
      var main = el('div', 'cwf-item-main');
      main.appendChild(el('div', 'cwf-item-name', p.name));
      var meta = el('div', 'cwf-item-meta');
      if (p.requires_attachment) { meta.appendChild(badge('info', 'camera', p.min_photos > 1 ? 'Foto wajib (' + p.min_photos + ')' : 'Foto wajib')); }
      if (p.estimated_minutes > 0) { meta.appendChild(badge('mute', 'clock', p.estimated_minutes + ' menit')); }
      main.appendChild(meta);
      li.appendChild(main);
      li.appendChild(removeBtn('proc', i, 'Hapus tugas ' + p.name));
      ul.appendChild(li);
    });
  }

  function renderChks(newIdx) {
    if (!chksInp) { return; }
    chksInp.value = EDIT && !dirty.chk ? '[]' : JSON.stringify(S.chks);
    var ul = $id('chkList');
    ul.textContent = '';
    $id('chkCount').textContent = S.chks.length + ' parameter';
    $id('chkEmpty').hidden = S.chks.length > 0;
    ul.hidden = S.chks.length === 0;
    S.chks.forEach(function (c, i) {
      var li = el('li', i === newIdx ? 'is-new' : '');
      li.appendChild(el('span', 'cwf-item-n', String(i + 1)));
      var main = el('div', 'cwf-item-main');
      main.appendChild(el('div', 'cwf-item-name', c.parameter));
      if (c.standard) { main.appendChild(el('div', 'cwf-item-std', 'Standar: ' + c.standard)); }
      li.appendChild(main);
      li.appendChild(removeBtn('chk', i, 'Hapus parameter ' + c.parameter));
      ul.appendChild(li);
    });
  }

  function removeFrom(kind, i) {
    var list = kind === 'proc' ? S.procs : S.chks;
    list.splice(i, 1);
    markCustom(kind);
    var ul = $id(kind === 'proc' ? 'procList' : 'chkList');
    if (kind === 'proc') { renderProcs(); } else { renderChks(); }
    // fokus pindah ke tombol hapus berikutnya (atau sebelumnya), bila daftar sudah kosong ke tombol tambah
    var btns = ul.querySelectorAll('[data-rm]');
    var next = btns[Math.min(i, btns.length - 1)];
    if (next) { next.focus(); } else { var tg = $id(kind === 'proc' ? 'procToggle' : 'chkToggle'); if (tg) { tg.focus(); } }
    revalidate(kind === 'proc' ? 'tasklist' : 'checklist');
  }
  ['procList', 'chkList'].forEach(function (id) {
    var ul = $id(id);
    if (!ul) { return; }
    ul.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rm]');
      if (b) { removeFrom(b.getAttribute('data-rm'), parseInt(b.getAttribute('data-i'), 10)); }
    });
  });

  // Template: isinya sudah ada di halaman (D.tasklists, D.checklists), jadi memilih template langsung mengisi daftar.
  // Salinan baru dibuat supaya tugas yang ditambah sendiri tidak mengubah data template.
  // Di mode ubah, memilih kembali template semula mengembalikan daftar semula dan tidak ada yang dikirim (batal ganti).
  function applyTasklist() {
    if (EDIT && tlSel.value === tl0) {
      S.procs = JSON.parse(JSON.stringify(orig.procs));
      dirty.proc = false;
    } else {
      if (!tlSel.value) { S.procs = []; } else {
        var t = findById(D.tasklists, tlSel.value);
        if (t) { S.procs = clean(t.procedures, normProc, 'name'); }
      }
      if (EDIT) { dirty.proc = true; }
    }
    renderProcs();
  }
  function applyChecklist() {
    if (EDIT && clSel.value === cl0) {
      S.chks = JSON.parse(JSON.stringify(orig.chks));
      dirty.chk = false;
    } else {
      if (!clSel.value) { S.chks = []; } else {
        var c = findById(D.checklists, clSel.value);
        if (c) { S.chks = clean(c.parameters, normChk, 'parameter'); }
      }
      if (EDIT) { dirty.chk = true; }
    }
    renderChks();
  }
  if (tlSel) {
    tlSel.addEventListener('change', function () { applyTasklist(); touched.tasklist = true; revalidate('tasklist'); });
  }
  if (clSel) {
    clSel.addEventListener('change', function () { applyChecklist(); touched.checklist = true; revalidate('checklist'); });
  }

  var procName = $id('procName'), procMin = $id('procMin'), procPhoto = $id('procPhoto');
  composer('proc', function () {
    var name = procName.value.trim();
    if (!name) { composerError('procErr', 'Nama tugas wajib diisi.'); procName.focus(); return false; }
    composerError('procErr', '');
    S.procs.push({ name: name, estimated_minutes: Math.max(0, parseInt(procMin.value, 10) || 0), requires_attachment: procPhoto.checked, min_photos: procPhoto.checked ? 1 : 0 });
    procName.value = ''; procMin.value = ''; procPhoto.checked = false;
    markCustom('proc');
    renderProcs(S.procs.length - 1);
    revalidate('tasklist');
    return true;
  }, function () { if (procName) { procName.focus(); } });

  var chkParam = $id('chkParam'), chkStd = $id('chkStd');
  composer('chk', function () {
    var p = chkParam.value.trim(), s = chkStd.value.trim();
    if (!p || !s) { composerError('chkErr', 'Parameter dan standar wajib diisi.'); focusCtl(p ? chkStd : chkParam); return false; }
    composerError('chkErr', '');
    S.chks.push({ parameter: p, standard: s });
    chkParam.value = ''; chkStd.value = '';
    markCustom('chk');
    renderChks(S.chks.length - 1);
    revalidate('checklist');
    return true;
  }, function () { if (chkParam) { chkParam.focus(); } });

  // ---------- teknisi lain: label yang bisa dihapus (nama kolom tetap technician_ids) ----------
  function renderAssignees() {
    if (!chipsEl) { return; }
    chipsEl.textContent = '';
    S.techs.forEach(function (a) {
      var li = el('li', 'cwf-chip');
      li.appendChild(el('span', 'cwf-chip-name', a.label));
      var inp = document.createElement('input');
      inp.type = 'hidden'; inp.name = 'technician_ids'; inp.value = a.id;
      li.appendChild(inp);
      var b = el('button', 'cwf-chip-x');
      b.type = 'button';
      b.setAttribute('data-id', a.id);
      b.setAttribute('aria-label', 'Hapus ' + a.label);
      b.appendChild(icon('x-lg'));
      li.appendChild(b);
      chipsEl.appendChild(li);
    });
    chipsEl.hidden = S.techs.length === 0;
    if (pickSel && !isLoading()) { var was = pickSel.disabled; renderPicker(); pickSel.disabled = was; }
  }
  if (chipsEl) {
    chipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('.cwf-chip-x');
      if (!b) { return; }
      var id = b.getAttribute('data-id');
      S.techs = S.techs.filter(function (a) { return a.id !== id; });
      renderAssignees();
      var rest = chipsEl.querySelectorAll('.cwf-chip-x');
      if (rest.length) { rest[0].focus(); } else { focusCtl(pickSel); }
      touched.tech = true;
      revalidate('tech');
    });
  }
  if (pickSel) {
    pickSel.addEventListener('change', function () {
      var id = pickSel.value;
      if (!id) { return; }
      var dup = S.techs.some(function (a) { return a.id === id; });
      if (!dup) { S.techs.push({ id: id, label: labelForTech(id) }); }
      renderAssignees();
      pickSel.value = '';
      touched.tech = true;
      revalidate('tech');
    });
  }
  if (primSel) {
    primSel.addEventListener('change', function () { touched.tech = true; revalidate('tech'); });
  }

  // ---------- pelanggan: isi otomatis dari master (sama seperti form lama, termasuk mengosongkan saat Isi manual) ----------
  var custSel = $id('masterCustomerSelect');
  if (custSel) {
    custSel.addEventListener('change', function () {
      var o = custSel.options[custSel.selectedIndex];
      var on = !!custSel.value;
      [['inputPartnerOrg', 'data-org'], ['inputPartnerContact', 'data-contact'], ['inputPartnerEmail', 'data-email'], ['inputPartnerMobile', 'data-mobile']].forEach(function (p) {
        var t = $id(p[0]);
        if (t) { t.value = on ? (o.getAttribute(p[1]) || '') : ''; }
      });
    });
  }

  // ---------- foto: dikompres di peramban bila pustakanya ada (sama seperti Ubah tiket lama) ----------
  var photo = form.querySelector('input[type="file"][name="damage_photo"]');
  if (photo) {
    photo.addEventListener('change', function () {
      if (typeof window.autoCompressFileInput === 'function') { window.autoCompressFileInput(photo); }
    });
  }

  // ---------- validasi: aturan yang sama dengan server (subjek dan deskripsi wajib di database) ----------
  var F = {};
  function reg(key, cfg) {
    var wrap = document.querySelector('[data-field="' + key + '"]');
    var err = $id('err_' + key);
    if (!wrap || !err) { return; }
    cfg.wrap = wrap;
    cfg.err = err;
    F[key] = cfg;
  }
  function text(v) { return typeof v === 'function' ? v() : v; }
  function target(k) { return F[k].focus ? F[k].focus() : F[k].ctl(); }

  if (subjectInp && !subjectInp.disabled && !subjectInp.readOnly) {
    reg('subject', { msg: 'Subjek wajib diisi.', anchor: 'hd_subject', ok: function () { return !!subjectInp.value.trim(); }, ctl: function () { return subjectInp; } });
  }
  if (descInp && !descInp.disabled && !descInp.readOnly) {
    reg('description', { msg: 'Deskripsi masalah wajib diisi.', anchor: 'hd_description', ok: function () { return !!descInp.value.trim(); }, ctl: function () { return descInp; } });
  }
  if (primSel && pickSel) {
    reg('tech', {
      msg: function () { return siteSel && !siteSel.value ? 'Pilih site dulu, lalu pilih minimal satu teknisi.' : 'Pilih minimal satu teknisi (teknisi utama atau teknisi lain).'; },
      anchor: 'primaryAssigneeSelect',
      ok: function () { return (!primSel.disabled && !!primSel.value) || S.techs.length > 0; },
      ctl: function () { return primSel; },
      focus: function () { return primSel.disabled && siteSel && !siteSel.disabled ? siteSel : primSel; }
    });
  }
  if (tlSel) {
    reg('tasklist', { msg: 'Tasklist wajib diisi (pilih template atau tambah tugas sendiri).', anchor: 'tasklist_select', ok: function () { return !!D.hasProcs || !!tlSel.value || S.procs.length > 0; }, ctl: function () { return tlSel; } });
  }
  if (clSel) {
    reg('checklist', { msg: 'Checklist wajib diisi (pilih template atau tambah parameter sendiri).', anchor: 'checklist_select', ok: function () { return !!D.hasChks || !!clSel.value || S.chks.length > 0; }, ctl: function () { return clSel; } });
  }
  var ORDER = ['subject', 'description', 'tech', 'tasklist', 'checklist'].filter(function (k) { return F[k]; });

  function setError(k, show) {
    var f = F[k];
    if (!f) { return; }
    var c = f.ctl();
    if (show) { f.wrap.setAttribute('data-invalid', ''); f.err.textContent = text(f.msg); f.err.hidden = false; }
    else { f.wrap.removeAttribute('data-invalid'); f.err.textContent = ''; f.err.hidden = true; }
    if (c) { c.setAttribute('aria-invalid', show ? 'true' : 'false'); }
  }
  // Galat baru muncul setelah kolom disentuh atau form dicoba disimpan; hilang seketika begitu terisi.
  function revalidate(k) {
    var f = F[k];
    if (!f) { return; }
    setError(k, !f.ok() && !!touched[k]);
    if (summaryEl && !summaryEl.hidden) { showSummary(invalidKeys()); }
  }
  function invalidKeys() { return ORDER.filter(function (k) { return !F[k].ok() && touched[k]; }); }
  // Daftar tautan hanya digambar ulang bila isinya berubah. Kolom yang kehilangan fokus karena tautan ditekan memanggil
  // revalidate; kalau daftar dibangun ulang di saat itu, tautan yang sedang ditekan lepas dari halaman dan kliknya hilang.
  var summarySig = '';
  function showSummary(keys) {
    if (!summaryEl) { return; }
    var sig = keys.map(function (k) { return k + '\u0001' + text(F[k].msg); }).join('\u0002');
    if (sig !== summarySig) {
      summarySig = sig;
      summaryList.textContent = '';
      keys.forEach(function (k) {
        var li = document.createElement('li');
        var a = el('a', '', text(F[k].msg));
        a.href = '#' + F[k].anchor;
        a.setAttribute('data-go', k);
        li.appendChild(a);
        summaryList.appendChild(li);
      });
    }
    summaryTitle.lastChild.textContent = keys.length === 1 ? '1 isian wajib belum lengkap' : keys.length + ' isian wajib belum lengkap';
    summaryEl.hidden = keys.length === 0;
  }
  if (summaryList) {
    summaryList.addEventListener('click', function (e) {
      var a = e.target.closest('[data-go]');
      if (!a) { return; }
      e.preventDefault();
      var c = target(a.getAttribute('data-go'));
      c.scrollIntoView({ block: 'center', behavior: 'smooth' });
      focusCtl(c);
    });
  }
  [['subject', subjectInp], ['description', descInp]].forEach(function (p) {
    if (!p[1] || !F[p[0]]) { return; }
    p[1].addEventListener('blur', function () { touched[p[0]] = true; revalidate(p[0]); });
    p[1].addEventListener('input', function () { revalidate(p[0]); });
  });

  // ---------- kirim ----------
  var LABEL_SAVE = saveBtn ? (saveBtn.querySelector('.cwf-save-label') || {}).textContent : '';
  function setBusy(on) {
    if (!saveBtn) { return; }
    submitting = on;
    saveBtn.disabled = on;
    saveBtn.setAttribute('aria-busy', on ? 'true' : 'false');
    var lbl = saveBtn.querySelector('.cwf-save-label'), ic = saveBtn.querySelector('.cwf-save-icon');
    if (lbl) { lbl.textContent = on ? 'Menyimpan…' : LABEL_SAVE; }
    if (ic) { ic.className = on ? 'cwf-spin cwf-save-icon' : 'bi bi-check2 cwf-save-icon'; }
  }
  form.addEventListener('submit', function (e) {
    if (submitting) { e.preventDefault(); return; }
    // Pilihan yang sedang dimuat tidak ikut terkirim (select nonaktif): tunggu sampai selesai.
    if (isLoading()) { e.preventDefault(); setNote('Data site masih dimuat. Coba lagi sebentar.'); return; }
    ORDER.forEach(function (k) { touched[k] = true; setError(k, !F[k].ok()); });
    var bad = ORDER.filter(function (k) { return !F[k].ok(); });
    if (bad.length) {
      e.preventDefault();
      showSummary(bad);
      summaryEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      summaryEl.focus();
      return;
    }
    setBusy(true);
  });
  // Enter di kolom isian tidak mengirim form; hanya tombol simpan (form lama juga begitu). Kolom berkas dikecualikan:
  // Enter di sana membuka pemilih berkas lewat papan ketik.
  form.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key === 'Enter' && t.tagName === 'INPUT' && t.type !== 'submit' && t.type !== 'button' && t.type !== 'file') { e.preventDefault(); }
  });

  // ---------- pasang ----------
  // Peramban bisa memulihkan nilai kolom (tombol Back) tanpa memulihkan keadaan skrip: samakan keduanya.
  function restoreSync() {
    if (siteSel && !siteSel.disabled && siteSel.value && (!lastLoad || lastLoad.site !== siteSel.value)) { loadSite(siteSel.value, null); }
    if (EDIT) {
      // Pilihan template yang dipulihkan peramban (tombol Back) berbeda dari daftar di skrip: samakan keduanya.
      if (tlSel && tlSel.value !== tl0) { if (tlSel.value) { applyTasklist(); } else { dirty.proc = true; renderProcs(); } }
      if (clSel && clSel.value !== cl0) { if (clSel.value) { applyChecklist(); } else { dirty.chk = true; renderChks(); } }
      return;
    }
    if (tlSel && tlSel.value && !S.procs.length && !D.hasProcs) { applyTasklist(); }
    if (clSel && clSel.value && !S.chks.length && !D.hasChks) { applyChecklist(); }
  }
  // Kembali dari server lewat tombol Back: tombol simpan hidup lagi. Muat pertama: samakan nilai yang dipulihkan.
  window.addEventListener('pageshow', function (e) { if (e.persisted) { setBusy(false); } else { restoreSync(); } });

  renderProcs();
  renderChks();
  renderAssignees();
  if (siteSel && !siteSel.disabled && siteSel.value && D.mode === 'edit') {
    loadSite(siteSel.value, { modul: D.keep.modul, loc: D.keep.loc, asset: D.keep.asset, primary: D.primary });
  }
  restoreSync();
  window.__hdFormReady = true;
})();
