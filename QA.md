# Laporan QA TaskFlow

**Periode 19–21 Desember 2026 · Live lokal lulus · Rilis publik masih ditahan**

Aplikasi berjalan dengan data nyata di lingkungan lokal saat pengujian. Pengiriman ke pengguna umum memerlukan domain pengirim terverifikasi, uji penerimaan email sungguhan, dan verifikasi konfigurasi hosting. Status ini merujuk pada pengujian yang dicatat di bawah.

## 1. Cakupan dan riwayat

### Pengujian ulang 20–21 Desember 2026 setelah optimasi Netlify

Build produksi Next.js dan NestJS dijalankan di Docker dengan Node 22, database QA yang awalnya kosong dan email nonaktif. Lima migrasi Prisma selesai. Endpoint `/health/ready` melaporkan PostgreSQL dan Redis aktif. Redis menjawab `PONG`. Tidak ada pengujian tulis ke Neon, Upstash, atau basis data Live.

- 13 dari 13 tes integrasi API lulus di Testcontainers PostgreSQL 17 dan Redis 7. Cakupannya mencakup transaksi, kontrol akses, audit, autentikasi dan respons saat Redis terputus.
- 12 dari 12 tes Playwright utama lulus secara berurutan. Delapan tes menggunakan API lokal dengan data QA. Empat tes interval dan sinkronisasi memakai respons API terkontrol. Beberapa percobaan sebelumnya terkena HTTP 429 saat pendaftaran beruntun. Pembatasan permintaan tetap aktif.
- Saat layanan QA diaktifkan kembali, pemeriksaan SQL pada 18 tugas pribadi, 9 entri logbook dan 25 keanggotaan menemukan nol tugas atau logbook tanpa pemilik serta nol keanggotaan dengan pengguna atau workspace yang tidak ditemukan.
- 36 pemeriksaan kontras token dan formulir login lulus di Chrome. Pemeriksaan autentikasi, formulir, dan kartu gagal koneksi lulus pada 297 kombinasi tampilan, ukuran, dan mesin browser.
- 792 kombinasi tata letak workspace lulus. Chrome, Firefox dan WebKit masing-masing mencakup 12 rute × 11 ukuran layar × 2 tema. Tidak terdeteksi overflow horizontal halaman, pemotongan pada kontrol yang diukur, atau kartu kegagalan saat memuat data normal. WebKit lambat saat mengubah ukuran halaman profil berulang kali. Pengujian ulang dengan halaman baru untuk setiap tema selesai tanpa temuan tata letak.
- Enam skenario interaksi tema lulus, masing-masing dua di Chrome, Firefox, dan WebKit. Setiap skenario memeriksa 25 keadaan warna, membuat akun dan tugas pribadi, membatalkan penghapusan, menguji keyboard, serta membuka ulang data setelah reload.
- Aturan hover umum semula mengganti warna latar tombol utama dan tombol hapus. Pengujian menemukan rasio 1,04:1 untuk tombol utama Dark, serta 1,30:1 untuk tombol utama dan konfirmasi hapus Light. Setelah perbaikan, tombol utama dan konfirmasi hapus menggunakan latar khusus saat hover.

### Uji ulang efek tombol pada 21 Desember 2026

Empat skenario Chrome lulus di lingkungan QA lokal terpisah. Pengujian mencakup formulir, dropdown, navigasi, fokus keyboard, dialog konfirmasi, serta penyimpanan dan pemuatan ulang tugas pribadi. Pada setiap tema, 13 kontrol memiliki warna latar berbeda saat normal, disorot, dan ditekan tanpa perubahan ukuran. Pengujian sentuh di Chrome pada lebar 375 dan 768 piksel memeriksa tombol Sign in di kedua tema dengan pengurangan gerakan aktif. Warna kembali normal setelah sentuhan dibatalkan atau dilepas.

Tombol aksesibilitas, tema dan notifikasi diperiksa pada lebar 320, 360, 375, 382, 390, 768, 941 dan 1366 piksel di kedua tema. Setiap ikon memiliki latar tersendiri dengan sisi 34, 36 atau 40 piksel sesuai lebar layar. Logo navigasi serta tautan foto profil mempertahankan tampilan normal saat disorot dan ditekan.

Bagian penghapusan akun diuji saat tertutup, disorot, terbuka dan menerima fokus keyboard pada lebar 320, 375 dan 1366 piksel. Klik membuka panel tanpa garis hitam di sekeliling judul. Tab menampilkan penanda fokus melingkar di sekitar panah dengan kontras minimal 3:1. Enter dan Spasi mengubah status `aria-expanded` dan visibilitas formulir. Tombol pengalih workspace mengembalikan fokus saat Escape ditekan. Bagian penghapusan workspace dan riwayat versi logbook juga berhasil dibuka dan ditutup di kedua tema. Uji ini tidak mengirim permintaan penghapusan akun atau workspace.

| Rasio kontras setelah perbaikan | Dark | Light |
|---|---:|---:|
| Tombol utama normal | 5,83:1 | 5,48:1 |
| Tombol utama saat hover | 9,18:1 | 8,12:1 |
| Tombol utama saat ditekan | 4,73:1 | 12,09:1 |
| Konfirmasi hapus saat hover | 8,52:1 | 8,52:1 |
| Konfirmasi hapus saat ditekan | 11,80:1 | 11,80:1 |
| Aksesibilitas, tema, notifikasi saat hover | 9,18:1 | 8,12:1 |
| Aksesibilitas, tema, notifikasi saat ditekan | 4,73:1 | 12,09:1 |
| Sign out dan ikon hapus saat hover | 8,97:1 | 7,28:1 |
| Sign out dan ikon hapus saat ditekan | 7,01:1 | 5,56:1 |
| Judul Delete my account saat hover | 5,82:1 | 5,77:1 |
| Tautan tugas pada baris tabel saat hover | 10,06:1 | 8,80:1 |
| Tautan tugas pada baris tabel saat ditekan | 7,20:1 | 7,28:1 |
| Opsi dropdown terpilih dengan fokus | 10,06:1 | 8,80:1 |
| Fokus keyboard pada dropdown | 6,58:1 | 6,44:1 |

Rasio tabel berasal dari pengukuran Chrome. Angka ini hanya mewakili keadaan yang diuji. Hasil tidak mencakup latensi atau kuota Netlify, pengiriman email nyata, maupun perangkat fisik. Bagian berikut mencatat riwayat pengujian sebelumnya.

### Riwayat awal

- Pada 19 Desember, build Linux Node.js 22 untuk frontend Next.js dan backend NestJS berhasil dari salinan Git bersih. Lint dan TypeScript kedua workspace lulus. Audit npm dependensi produksi saat itu melaporkan nol temuan. Hasil tersebut terbatas pada versi dan advisori yang tersedia waktu itu.
- Versi dasar lokal `658b0fc` setara dengan [commit GitHub 400877ae](https://github.com/haniefhuda03-cyber/taskflow/commit/400877ae094b974f9c2804d75f7686cbeb5e0a6dc54546a9fde81a8d3685b24a). Ekspor empat commit lama beserta satu commit rilis dan clone ulang menghasilkan isi yang identik. ID berbeda karena format objek Git lokal dan GitHub berbeda.
- Pada 20 Desember, bagian panduan di bawah login dan tautan Explore TaskFlow dihapus dari layar autentikasi dan pemuatan awal. Build web, lint, typecheck, pemeriksaan SEO Live dan pengujian empat formulir pada Chrome lulus. Mode situs panduan mandiri tetap tersedia.
- Saat konsolidasi laporan, lint dan typecheck web, validasi sintaks skrip SEO dan tujuh unit test API dijalankan ulang dan lulus. Angka regresi lengkap di bawah berasal dari pengujian 19 Desember. Laporan ini tidak menyertakan data akun, salinan basis data, kunci, atau lampiran eksternal.

## 2. Pengujian fungsional

| Kelompok | Hasil | Perilaku yang diperiksa |
| --- | --- | --- |
| Unit API | 7/7 | Hak Owner, Member dan Viewer, pembatasan sprint selesai, identitas pelapor, zona waktu, batas waktu pengingat |
| Integrasi API | 13/13 | Testcontainers dengan PostgreSQL dan Redis terisolasi |
| E2E utama | 6/6 | Chrome dan API lokal pada basis data QA terpisah |
| Email simulasi | Lulus | Kotak surat lokal, verifikasi, undangan, pemulihan, lampiran dan percobaan ulang |
| SEO Live | 12/12 halaman | Metadata tanpa JavaScript, navigasi, ikon, sitemap, robots, llms, dan halaman 404 |

### Integrasi backend

| No. | Skenario yang lulus |
| --- | --- |
| 1 | Rute terlindungi menolak pengguna tanpa sesi dengan HTTP 401 |
| 2 | Server mengabaikan permintaan role Owner saat pendaftaran dalam mode demo maupun Live |
| 3 | Kredensial salah dan permintaan dengan origin tepercaya, kosong, atau tidak diizinkan |
| 4 | Akses Member ke data orang lain serta penghapusan permanen ditolak sesuai izin |
| 5 | Sprint selesai mengunci perubahan sprint, tugas, subtugas, dan label termasuk bagi Owner |
| 6 | Perubahan status ilegal dan pembuatan tugas langsung selesai ditolak dengan HTTP 422 |
| 7 | Perubahan metadata menolak field kepemilikan, status, posisi, dan sprint |
| 8 | Pembatasan permintaan mengembalikan HTTP 429 beserta header terkait |
| 9 | Kegagalan menulis aktivitas membatalkan perubahan tugas dalam transaksi |
| 10 | Pindah ke sampah, hapus permanen, pemulihan, dan retensi snapshot audit |
| 11 | Pembatasan reset demo dan urutan nomor tugas |
| 12 | Pemasangan label berulang serta keunikan nama tanpa membedakan kapitalisasi |
| 13 | CORS dan penyamaran header autentikasi di log. Saat Redis dihentikan, permintaan tugas tetap menghasilkan HTTP 200 dan log peringatan fail-open tercatat |

### Enam skenario E2E

1. Tugas pribadi, kontrol keyboard, pengaitan tugas dengan logbook, persistensi sesudah reload, dan tampilan mobile.
2. Dropdown, nilai formulir, filter, baris interaktif dan konsistensi font.
3. Isolasi data pribadi dan workspace, pembatasan Scrum, serta pencabutan akses.
4. Penghapusan akun, privasi logbook, sampah dan penanganan layanan pengiriman nonaktif.
5. Logo untuk membuka dan menutup navigasi, pergantian workspace dan menu pada layar sempit.
6. Detail tugas, indikator aktivitas, tombol konfirmasi, unggahan, judul panjang, dan pembukaan ulang setelah penyimpanan.

### Email, pengingat, dan laporan bug

Simulasi lokal menguji pendaftaran, verifikasi, sinkronisasi sesi, undangan, perubahan password melalui tautan dan penolakan password sebelumnya. Laporan bug dicoba dengan lampiran 5 MiB, validasi gambar dan konversi WebP. Identitas berasal dari akun, Reply-To hanya untuk email terverifikasi. Pengujian mencakup penyamaran data sensitif, deduplikasi, perlindungan tanda terima dari akun lain, percobaan ulang melalui BullMQ, dan notifikasi. Keberhasilan simulasi tidak menjamin pesan nyata masuk ke kotak surat pengguna.

## 3. Hasil responsivitas dan tampilan

Chrome memakai mesin Chromium. Firefox dan WebKit dijalankan melalui Playwright. Seluruh angka dimensi berikut adalah lebar × tinggi dalam piksel CSS.

**11 ukuran simulasi** — 320×568, 375×667, 390×844, 412×915, 430×932, 768×1024, 1024×768, 1280×720, 1440×900, 1920×1080, 844×390.

### Formulir dan kondisi offline

Setiap angka menyatakan jumlah ukuran yang lulus. Pemeriksaan meliputi satu bingkai per input, keselarasan ikon, lebar halaman, kemampuan menggulir, dan posisi kartu kegagalan koneksi. Baris tema alternatif menguji login setelah pergantian tema.

| Kondisi | Chrome | Firefox | WebKit | Total |
| --- | ---: | ---: | ---: | ---: |
| Koneksi terputus | 11 | 11 | 11 | 33 |
| Login | 11 | 11 | 11 | 33 |
| Tema alternatif | 11 | 11 | 11 | 33 |
| Pendaftaran Owner | 11 | 11 | 11 | 33 |
| Pendaftaran Member | 11 | 11 | 11 | 33 |
| Pendaftaran Viewer | 11 | 11 | 11 | 33 |
| Pendaftaran Personal | 11 | 11 | 11 | 33 |
| Lupa kata sandi | 11 | 11 | 11 | 33 |
| Reset kata sandi | 11 | 11 | 11 | 33 |
| **Total** | **99** | **99** | **99** | **297** |

### Workspace setelah login

Setiap kombinasi di bawah memiliki kelebihan lebar halaman 0 px, tidak ada elemen terpotong yang terdeteksi pada selector uji, dan tidak ada kartu kegagalan tak terduga. Pemeriksaan simulasi HTTP 503 berlangsung terpisah untuk setiap ukuran dan browser. Pada 844 × 390 kartu awalnya bergeser sekitar 23 px. Sesudah perbaikan, 33 posisi memenuhi toleransi 2 px. Tombol Try again memuat kembali data ketika layanan pulih.

| Rute | Chrome | Firefox | WebKit | Total |
| --- | ---: | ---: | ---: | ---: |
| / | 11 | 11 | 11 | 33 |
| /personal | 11 | 11 | 11 | 33 |
| /journal | 11 | 11 | 11 | 33 |
| /team-logbook | 11 | 11 | 11 | 33 |
| /profile | 11 | 11 | 11 | 33 |
| /members | 11 | 11 | 11 | 33 |
| /inbox | 11 | 11 | 11 | 33 |
| /support | 11 | 11 | 11 | 33 |
| /board | 11 | 11 | 11 | 33 |
| /backlog | 11 | 11 | 11 | 33 |
| /auth | 11 | 11 | 11 | 33 |
| /docs | 11 | 11 | 11 | 33 |
| **Total** | **132** | **132** | **132** | **396** |

Uji tambahan di Chrome pada 12 rute yang sama menggunakan lebar 320, 375, 768, 1024, 1440 dan 1920 px dengan tinggi 900 px. Semua 72 kombinasi lulus. Selisih titik tengah teks dan tombol unggah 0 px. Tidak ada kesalahan halaman yang tercatat.

### Posisi dropdown

Semua 24 pengukuran lulus dengan batas 1 px untuk tiap sisi. Dua kolom rute menunjukkan jumlah menu yang diukur. Dua kolom terakhir menunjukkan selisih absolut terbesar terhadap tombol pemicu.

| Lebar layar | /board | /backlog | Kiri maksimum (px) | Kanan maksimum (px) |
| ---: | ---: | ---: | ---: | ---: |
| 1440 | 1 | 3 | 0.171875 | 0.171875 |
| 1024 | 1 | 3 | 0.296875 | 0.296875 |
| 768 | 1 | 3 | 0.046875 | 0.046875 |
| 390 | 1 | 3 | 0 | 0 |
| 375 | 1 | 3 | 0 | 0 |
| 320 | 1 | 3 | 0 | 0 |

### Penyesuaian terakhir pada 20 Desember

Chrome menguji login, daftar, lupa kata sandi dan reset pada lebar 375 dan 1440 px. Tidak ada header kedua, tombol menuju panduan atau blok tambahan setelah formulir. Masing-masing layar memiliki satu header dan satu footer. Pemeriksaan tidak mengirim formulir. Saat JavaScript dimatikan, versi Live menampilkan identitas TaskFlow dan petunjuk mengaktifkan JavaScript.

## 4. Kontras warna

Rasio dihitung dari luminans relatif warna yang dirender. Ambang teks normal 4,5 banding 1 dan indikator antarmuka 3 banding 1. Peralihan tema sempat menghasilkan kontras rendah pada tombol utama. Warna teks dan latar kemudian diubah serentak. Semua 36 pasangan berikut lulus pada tampilan stabil.

| Tema | Pasangan | Warna depan | Latar | Rasio | Ambang | AA |
| --- | --- | --- | --- | ---: | ---: | --- |
| dark | text on canvas | #e2e8f0 | #0f1218 | 15.21:1 | 4.5:1 | Lulus |
| dark | text-secondary on canvas | #b5c1d4 | #0f1218 | 10.31:1 | 4.5:1 | Lulus |
| dark | text-muted on canvas | #9caac0 | #0f1218 | 7.97:1 | 4.5:1 | Lulus |
| dark | text on surface | #e2e8f0 | #141821 | 14.41:1 | 4.5:1 | Lulus |
| dark | text-secondary on surface | #b5c1d4 | #141821 | 9.76:1 | 4.5:1 | Lulus |
| dark | text-muted on surface | #9caac0 | #141821 | 7.55:1 | 4.5:1 | Lulus |
| dark | text on card | #e2e8f0 | #191e28 | 13.54:1 | 4.5:1 | Lulus |
| dark | text-secondary on card | #b5c1d4 | #191e28 | 9.18:1 | 4.5:1 | Lulus |
| dark | text-muted on card | #9caac0 | #191e28 | 7.10:1 | 4.5:1 | Lulus |
| dark | text on elevated | #e2e8f0 | #212836 | 11.98:1 | 4.5:1 | Lulus |
| dark | text-secondary on elevated | #b5c1d4 | #212836 | 8.12:1 | 4.5:1 | Lulus |
| dark | text-muted on elevated | #9caac0 | #212836 | 6.28:1 | 4.5:1 | Lulus |
| dark | placeholder | #9caac0 | #161b24 | 7.34:1 | 4.5:1 | Lulus |
| dark | input | #e2e8f0 | #161b24 | 14.00:1 | 4.5:1 | Lulus |
| dark | icon | #9caac0 | #161b24 | 7.34:1 | 3:1 | Lulus |
| dark | field border | #828ea2 | #161b24 | 5.21:1 | 3:1 | Lulus |
| dark | primary action | #052e22 | #10b981 | 5.83:1 | 4.5:1 | Lulus |
| dark | focus | #10b981 | #161b24 | 6.81:1 | 3:1 | Lulus |
| light | text on canvas | #182337 | #f5f7fa | 14.66:1 | 4.5:1 | Lulus |
| light | text-secondary on canvas | #44536a | #f5f7fa | 7.27:1 | 4.5:1 | Lulus |
| light | text-muted on canvas | #56667c | #f5f7fa | 5.45:1 | 4.5:1 | Lulus |
| light | text on surface | #182337 | #eaeff4 | 13.60:1 | 4.5:1 | Lulus |
| light | text-secondary on surface | #44536a | #eaeff4 | 6.74:1 | 4.5:1 | Lulus |
| light | text-muted on surface | #56667c | #eaeff4 | 5.06:1 | 4.5:1 | Lulus |
| light | text on card | #182337 | #ffffff | 15.74:1 | 4.5:1 | Lulus |
| light | text-secondary on card | #44536a | #ffffff | 7.80:1 | 4.5:1 | Lulus |
| light | text-muted on card | #56667c | #ffffff | 5.85:1 | 4.5:1 | Lulus |
| light | text on elevated | #182337 | #ffffff | 15.74:1 | 4.5:1 | Lulus |
| light | text-secondary on elevated | #44536a | #ffffff | 7.80:1 | 4.5:1 | Lulus |
| light | text-muted on elevated | #56667c | #ffffff | 5.85:1 | 4.5:1 | Lulus |
| light | placeholder | #56667c | #f3f6f9 | 5.40:1 | 4.5:1 | Lulus |
| light | input | #182337 | #f3f6f9 | 14.51:1 | 4.5:1 | Lulus |
| light | icon | #56667c | #f3f6f9 | 5.40:1 | 3:1 | Lulus |
| light | field border | #788596 | #f3f6f9 | 3.46:1 | 3:1 | Lulus |
| light | primary action | #ffffff | #047857 | 5.48:1 | 4.5:1 | Lulus |
| light | focus | #036c4e | #f3f6f9 | 5.94:1 | 3:1 | Lulus |

## 5. Integritas data dan reset uji

Pada 19 Desember cadangan PostgreSQL diverifikasi dengan checksum SHA-256 dan dipulihkan pada server terisolasi. Jumlah baris di seluruh tabel dan checksum migrasi cocok. Saat reset, antrean Redis Live dibersihkan, urutan kode tugas kembali ke 101 dan lima migrasi tetap tercatat. Angka ini merekam kondisi saat reset, bukan jumlah data saat ini.

| Tabel | Sebelum | Setelah |
| --- | ---: | ---: |
| `accounts` | 1 | 0 |
| `audit_events` | 1 | 0 |
| `bug_reports` | 0 | 0 |
| `invitations` | 0 | 0 |
| `labels` | 1 | 0 |
| `logbooks` | 2 | 0 |
| `memberships` | 1 | 0 |
| `notifications` | 0 | 0 |
| `personal_tasks` | 1 | 0 |
| `preferences` | 1 | 0 |
| `push_devices` | 0 | 0 |
| `sessions` | 0 | 0 |
| `sprints` | 1 | 0 |
| `subtasks` | 0 | 0 |
| `task_activity_logs` | 22 | 0 |
| `task_labels` | 1 | 0 |
| `tasks` | 2 | 0 |
| `users` | 1 | 0 |
| `verifications` | 0 | 0 |
| `workspaces` | 1 | 0 |

Setelah reset, endpoint kesehatan melaporkan PostgreSQL dan Redis aktif. Login memberikan HTTP 200 dan pendaftaran dapat dibuka tanpa menambahkan akun. Cadangan uji tidak menjadi bagian dari distribusi. Siapkan kebijakan pencadangan baru sebelum menampung data pengguna.

## 6. Batas pengujian dan tindak lanjut

- Cakupan browser memakai simulasi ukuran layar. Perangkat fisik, keyboard virtual, zoom asli 200% dan seluruh kombinasi pembaca layar belum diverifikasi. Tabel kontras terbatas pada pasangan yang diukur.
- Sebelum membuka pendaftaran umum, verifikasi domain email dan uji pengiriman nyata ke penerima yang diizinkan. Periksa verifikasi akun, reset, penggantian email, undangan, dan laporan bug.
- Pada staging HTTPS, periksa cookie sesi, origin, proxy API, pembatasan akses, restart worker dan pemulihan database.
- [Panduan pengujian](e2e/README.md) memuat prosedur reproduksi. [Panduan deployment](DEPLOY.md) memuat persyaratan hosting. Data mentah dan tangkapan layar dapat dibuat ulang dengan menjalankan tes pada lingkungan QA terpisah.
