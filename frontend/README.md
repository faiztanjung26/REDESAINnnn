# Frontend Portal Engineer (Tailwind v4 + Bootstrap berkulit baru)

Folder ini berisi sumber CSS desain baru. Hasil build-nya sudah ada di `static/css/` dan ikut di-commit,
jadi app **tidak butuh Node** untuk berjalan. Backend Flask (model, rute, logika WO, izin per peran, login, CSRF) tidak disentuh.

## Isi

| Berkas | Fungsi |
|---|---|
| `src/tokens.css` | Token desain: warna kobalt dan abu-abu grafit, radius, bayangan, font |
| `src/shell.css` | Kerangka halaman: sidebar, top bar, bilah halaman `.page-bar`, navigasi bawah HP, chatbot |
| `src/patterns.css` | Pola bersama (versi 4): `tone-*`, `.jt-panel`, `.jt-badge`, `.jt-tabs`, `.jt-search`, `.jt-chips`, `.jt-list`, `.seg`, `.field-group`, `.icon-btn`, `.jt-empty` |
| `src/surface-dashboard.css` | CSS khusus halaman Dashboard: kepala, jalur perhatian, kisi widget, mode atur tampilan, mode TV |
| `src/surface-wo.css` | CSS khusus halaman daftar Work Order (`wol-`): tab status, saringan aktif, kartu di HP, kanban, kalender, grafik, pivot |
| `src/surface-wo-form.css` | CSS khusus halaman Buat Work Order (`cwf-`): kartu per bagian, pilihan segmen, daftar tugas dan checklist, bilah simpan yang menempel |
| `src/surface-wo-edit.css` | CSS khusus halaman Isi/Edit Work Order (`woe-`): bar aksi dan tombol alur kerja, kartu aset ringkas, bilah tab yang bisa digulir, satu kartu per tugas prosedur, sasaran ketuk 44px di layar sentuh |
| `src/legacy-skin.css` | Kulit untuk halaman Bootstrap lama: tombol, kartu, tabel, form, modal |
| `src/legacy-override.css` | Aturan `!important` yang harus menang atas Bootstrap dan CSS di dalam template |
| `src/app.css` | Titik masuk Tailwind (tema dan utilitas) |
| `vendor/` | Salinan Bootstrap 5.3.0 dan Bootstrap Icons 1.10.5, diwarnai ulang saat build |
| `build.mjs` | Skrip build |

## Berkas pendukung di luar folder ini

- `templates/_ui/macros.html`: makro Jinja bersama (lencana status dan prioritas, lencana tenggat, keadaan kosong, inisial orang).
- `static/js/wo-create.js`: perilaku form Buat WO (galat per kolom, Project Code mengikuti aset, template tugas dan checklist, draf otomatis di peramban). Datanya lewat `#woCreateData` di `templates/work_orders/create.html`; isian wajib dan isi kiriman ke server sama seperti form lama.
- `ui_extras.py`: pembantu baca-saja untuk dashboard dan daftar WO (sapaan, Tugas Saya, tren WO 6 bulan, hitungan tab status). Tidak menulis ke database.
- `templates/base.html`, tema grafik: `window.jtChartTheme()` mengisi `Chart.defaults` dengan warna token dan sudah terdaftar sebelum skrip halaman, jadi grafik pertama langsung memakai warna tema. Saat tema diganti, warna sumbu dan garis yang masih sama dengan warna dasar lama diganti di tempat (warna yang diatur halaman sendiri tidak disentuh). Halaman yang menggambar ulang sendiri menandai `<body data-theme-live>` dan mendengarkan event `jt-theme`. Wadah grafik harus memakai token warna (`var(--color-surface)` dan sejenisnya), bukan putih tetap, supaya teks grafik tetap terbaca di mode gelap.
- `templates/base.html`, lencana koneksi `#jtNetBadge` di top bar: menampilkan Offline, Belum terkirim (dengan hitungan), atau Tersambung kembali. Hanya membaca `navigator.onLine` dan antrean IndexedDB `cmmsDB`; logika sinkron tetap di `static/js/offline-sync.js`. Hitungan antrean ada di fungsi `countPending` dan bisa dihapus tanpa memengaruhi bagian lain.

## Hasil build (jangan diedit tangan)

- `static/css/app.css`: dimuat semua halaman.
- `static/css/preflight.css`: reset Tailwind, hanya untuk halaman asli Tailwind (login).
- `static/css/legacy.css`: Bootstrap, ikon, dan kulit, untuk halaman lama.

## Membangun ulang (hanya jika mengubah sumber)

Butuh Node 20 atau lebih baru.

```
cd frontend
npm install
npm run build
```

Sesudah itu naikkan angka `v=` pada tautan CSS di `templates/base.html` dan `templates/auth/login.html`,
serta angka versi `CACHE_NAME` di `static/sw.js`, supaya browser dan service worker memuat CSS yang baru.

## Urutan lapisan CSS

```
@layer properties, override, bootstrap, theme, base, skin, components, utilities;
```

- `!important` di lapisan `override` menang atas `!important` Bootstrap dan atas CSS tanpa lapisan.
- CSS biasa di dalam `<style>` template (tanpa lapisan) menang atas semua lapisan.
- Halaman baru: pakai kelas dari `patterns.css` dan token dari `tokens.css`, jangan menulis warna heksadesimal langsung.

## Baris daftar yang sempit

Baris `a.jt-item` yang punya lencana sisi (`.jt-item-side`) boleh diberi kelas `jt-item--stack`. Bila lebar barisnya (bukan lebar layar) di bawah 27rem, lencana turun ke baris sendiri di bawah isi utama, jadi kode WO dan nama aset tidak terpotong. Ini memakai container query pada `li` induknya (`.jt-list > li:has(> .jt-item--stack)`), sehingga widget sempit di layar lebar ikut tertangani. Makro `wo_item` dan widget PR menunggu serta aset kedaluwarsa sudah memakainya. Lencana prioritas memakai `jt-badge--outline` (garis, tanpa isi) supaya tidak tertukar dengan lencana status yang berisi.

## Browser

Tailwind v4 butuh Chrome 111+, Safari 16.4+, atau Firefox 128+. Browser yang lebih lama tidak menampilkan tata letak dengan benar.

## Font

Inter dimuat dari Google Fonts (400, 500, 600 di halaman dalam aplikasi; halaman Login juga 700). Inter satu-satunya keluarga font yang dipakai, sesuai `DESIGN.md`. Tanpa internet, browser memakai font sistem.
