# Deployment TaskFlow dengan data nyata

Untuk satu situs, gunakan Netlify untuk web dan API, Neon untuk PostgreSQL, Upstash untuk Redis, serta Resend untuk email. Opsi Docker dengan API terpisah ada di bagian 1–3. Situs statis pada [panduan SEO](PUBLIC-SEO.md) hanya memuat panduan fitur.

**Tahan rilis publik sampai email terverifikasi.** Lakukan uji di staging dengan akses terbatas dan database terpisah. Jangan mengaktifkan data produksi pada URL preview atau pull request.

## Netlify Free dengan API satu domain

1. Impor repo dari GitHub. Pilih aplikasi `web` di branch `main`. Di konfigurasi manual, kosongkan Base directory, isi Package directory dengan `apps/web`, Build command dengan `node scripts/build-netlify.mjs`, Publish directory dengan `apps/web/.next`, dan Functions directory dengan `apps/api/dist/functions`. Biarkan Netlify memakai integrasi Next.js dan Node 22 dari `netlify.toml`.
2. Untuk mengecek halaman publik saja, biarkan `TASKFLOW_NETLIFY_API` kosong dan gunakan `TASKFLOW_PUBLIC_ONLY=true`. Jangan unggah file `.env` atau `.env.live`. Pastikan alamat HTTPS yang diberikan Netlify sudah benar. Batasi akses ke kode dan rahasia produksi untuk build dari repo publik. Nonaktifkan deploy pratinjau dan branch lain jika kredensial tidak dapat dibatasi ke produksi.
3. Untuk mengaktifkan fungsi, hapus `TASKFLOW_PUBLIC_ONLY` dan `TASKFLOW_API_INTERNAL`. Tambahkan nilai berikut di pengaturan environment Netlify untuk konteks Production. Gunakan URL utama situs yang disetujui Netlify, tanpa garis miring akhir. Build dan Functions membutuhkan akses ke pengaturan backend. Jangan gunakan nilai contoh sebagai kredensial.

| Nama | Isi |
| --- | --- |
| `TASKFLOW_NETLIFY_API` | `true` |
| `BETTER_AUTH_URL` | URL utama situs, misalnya `https://taskflow.netlify.app` jika nama tersebut sudah dimiliki |
| `BETTER_AUTH_SECRET` | Rahasia acak unik minimal 32 karakter |
| `DATABASE_URL` | URL Neon dengan pooling untuk aplikasi, gunakan `sslmode=verify-full` dengan driver `pg` |
| `DIRECT_URL` | URL Neon tanpa pooling untuk migrasi Prisma, gunakan `sslmode=require` dan pertahankan parameter Neon lainnya |
| `REDIS_URL` | URL TCP Upstash dengan akses tulis, diawali `rediss://`, Eviction dimatikan |
| `RESEND_API_KEY` | Kunci pengiriman dari Resend |
| `MAIL_FROM` | Alamat pada domain terverifikasi, misalnya `TaskFlow <noreply@mail.haniefufuda.tech>` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Pasangan kunci khusus produksi untuk Web Push |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | `https://github.com/haniefhuda03-cyber/taskflow` |
| `NEXT_PUBLIC_DONATE_URL` | `https://sociabuzz.com/haniefufuda/tribe` |

4. Biarkan `RESEND_TEST_RECIPIENT` kosong untuk pengiriman umum. Build mengaktifkan Live, meneruskan API melalui `/api/v1`, dan menjalankan `prisma migrate deploy` setelah build web selesai. Gunakan database baru tanpa seed. Migrasi mengubah database sebelum publikasi sehingga rollback situs tidak membatalkan migrasi. Pastikan role migrasi boleh membuat `taskflow_tenant`. CORS mengikuti origin `BETTER_AUTH_URL`. Preview dan build selain produksi dari main melewatkan pembuatan fungsi dan migrasi.
5. Periksa log Netlify untuk fungsi `taskflow-api` dan `taskflow-reminders`. Pastikan `/health/ready` menampilkan PostgreSQL dan Redis aktif. Uji alur di bagian 4 sebelum rilis. Jika respons API berupa HTML, periksa build command dan Functions directory. Perubahan pengaturan membutuhkan deploy ulang.

Netlify memeriksa pengingat dan antrean laporan bug setiap 30 menit, pada menit 00 dan 30. Tugas yang dibuat menjelang tenggat bisa terlewat jika sudah jatuh tempo sebelum pemeriksaan berikutnya. Pengiriman bisa lebih lama jika terjadi kegagalan atau layanan mencapai kuota. Docker lokal tetap memakai BullMQ tiap menit. Pantau kuota [Netlify](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [Neon](https://neon.com/docs/introduction/plans), [Upstash](https://upstash.com/docs/redis/help/faq) dan [Resend](https://resend.com/pricing). Upstash dapat menghapus database gratis setelah sekitar 30 hari tanpa permintaan.

## Alternatif dengan API Docker terpisah

Bagian 1–3 hanya diperlukan bila memilih backend Docker. Kosongkan `TASKFLOW_NETLIFY_API` pada jalur tersebut.

## 1. Siapkan penyimpanan dan alamat

1. Buat proyek PostgreSQL di [Neon](https://neon.com/pricing). Pilih lokasi dekat API. Salin URL koneksi langsung dengan TLS ke pengaturan privat backend. Gunakan database baru dan kredensial dengan izin membuat role dan menjalankan migrasi. Jangan menyalin database Live lokal ke hosting.
2. Buat [Render Key Value](https://render.com/docs/key-value) di region yang sama dengan API. Pilih kebijakan `noeviction`, matikan akses publik dan gunakan internal URL. Sediakan instance tersendiri untuk TaskFlow.
3. Impor repo GitHub ke Netlify atau Vercel dan catat URL HTTPS utama. Gunakan `TASKFLOW_PUBLIC_ONLY=true` dahulu saat API belum siap. Jangan menautkan data produksi pada tahap ini. Catat origin tanpa garis miring di belakang, misalnya `https://nama-situs.netlify.app`.

## 2. Backend di Render

Di [Render](https://render.com/docs/docker), pilih **New → Web Service**, hubungkan repo dan branch `main`. Pilih runtime Docker, root repositori, Dockerfile `./Dockerfile.live`, build context `.`, tanpa override start command. Stage default membangun API. Tetapkan health check `/health/ready`. API memakai PORT yang disediakan host. Gunakan satu instance dahulu karena worker BullMQ ikut dijalankan.

Masukkan variabel berikut langsung di pengaturan backend. Nilai dengan tanda kurung sudut harus diganti.

```dotenv
NODE_ENV=production
DEMO_MODE=false
SERVER_TIME_ZONE=Asia/Jakarta
DATABASE_URL=<URL PostgreSQL langsung dengan TLS>
REDIS_URL=<URL internal Redis>
BETTER_AUTH_SECRET=<rahasia acak unik minimal 32 karakter>
BETTER_AUTH_URL=https://nama-situs.netlify.app
CORS_ORIGINS=https://nama-situs.netlify.app
VAPID_PUBLIC_KEY=<kunci publik Web Push produksi>
VAPID_PRIVATE_KEY=<kunci privat pasangannya>
RESEND_API_KEY=<kunci Resend dengan izin pengiriman>
MAIL_FROM=TaskFlow <noreply@domain-anda.com>
RESEND_TEST_RECIPIENT=
```

Gunakan pengelola kata sandi untuk membuat secret. Untuk Web Push buat pasangan sekali dengan `npx web-push generate-vapid-keys` di terminal privat. Simpan kunci per lingkungan. Jangan menaruh secret di Git atau di variabel dengan awalan NEXT_PUBLIC. Jangan mengaktifkan wildcard CORS. Aktifkan TRUST_PROXY hanya setelah memeriksa jalur proxy dan batas kepercayaan hosting.

Saat container dimulai, Prisma menjalankan `migrate deploy`. Periksa log migrasi, termasuk pembuatan role `taskflow_tenant` dan kebijakan isolasi baris. Jika provider menolak izin tersebut, hentikan rilis dan selesaikan izin database. Pertahankan kebijakan RLS. Pastikan `/health/ready` mengembalikan HTTP 200 dengan PostgreSQL dan Redis aktif.

## 3. Frontend

### Netlify

Pilih **Import from Git → GitHub**. Gunakan branch `main`, kosongkan base directory agar tetap di root, lalu isi package directory `apps/web`. Konfigurasi `netlify.toml` menggunakan Node 22, build `node scripts/build-netlify.mjs` dan publish directory `apps/web/.next`. Gunakan integrasi [Next.js](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) dan [pengaturan monorepo](https://docs.netlify.com/build/configure-builds/monorepos/). Build dari Git diperlukan untuk menjalankan rewrite API.

### Vercel sebagai alternatif

Impor repo dengan preset Next.js, Root Directory `apps/web`. Aktifkan penyertaan file sumber dari luar root untuk npm workspace dan dokumen OpenAPI. Gunakan Node 22, instalasi otomatis, build `npm run build` dan output default. Aktifkan system environment variables. Periksa [ketentuan Hobby](https://vercel.com/docs/plans/hobby) untuk penggunaan pribadi nonkomersial. Sesuaikan BETTER_AUTH_URL dan CORS_ORIGINS pada backend dengan origin Vercel.

### Environment frontend

Isi nilai berikut hanya di konteks produksi setelah staging dan email berhasil diuji. Untuk preview gunakan `TASKFLOW_PUBLIC_ONLY=true` dan hilangkan TASKFLOW_API_INTERNAL. Rebuild setelah mengubah variabel.

```dotenv
NEXT_PUBLIC_API_MODE=live
NEXT_PUBLIC_API_BASE_URL=/api/v1
NEXT_PUBLIC_DEMO_MODE=false
TASKFLOW_PUBLIC_ONLY=false
TASKFLOW_API_INTERNAL=https://nama-api.onrender.com
NEXT_PUBLIC_GITHUB_REPO_URL=https://github.com/haniefhuda03-cyber/taskflow
NEXT_PUBLIC_DONATE_URL=https://sociabuzz.com/haniefufuda/tribe
```

TASKFLOW_API_INTERNAL hanya berisi origin API HTTPS, tanpa /api/v1. Next.js meneruskan /api/v1 dan /health ke API. Alamat browser tetap pada domain frontend. Kosongkan TASKFLOW_SITE_URL agar canonical dan sitemap mengikuti URL utama otomatis. Jangan isi NEXT_PUBLIC_DEMO_PASSWORD.

## 4. Email, data dan verifikasi akhir

1. Tambahkan domain di [Resend](https://resend.com/domains), pasang record DNS yang diberikan, tunggu status Verified dan gunakan alamat pada domain itu. Pengirim [resend.dev](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) terbatas untuk pengujian ke akun sendiri. Subdomain hosting gratis biasanya tidak memberi akses DNS yang dibutuhkan. Tanpa domain, kosongkan ketiga variabel email bersama-sama dan tetap gunakan mode pengujian tertutup.
2. Uji verifikasi, undangan, penggantian email, dan reset kata sandi dengan alamat penerima uji yang disetujui di luar akun Resend. Periksa pesan tiba, origin tautan, penolakan token bekas dan sesi lama. Periksa laporan bug, identitas pelapor terverifikasi, lampiran dan antrean retry. Jangan membuka pendaftaran umum jika salah satu alur ini gagal.
3. Dari domain web pastikan /health/ready, /api/v1/auth/get-session, login, reload sesi, logout, dua workspace, privasi, notifikasi, dan unggahan berfungsi. Pastikan data privat tidak di-cache lintas pengguna. Periksa atribut Secure dan HttpOnly pada cookie sesi. Uji RLS dengan akun dari workspace berbeda. Periksa /robots.txt, /sitemap.xml dan /llms.txt lalu kirim sitemap ke Search Console.
4. Siapkan backup dan uji restore sebelum migrasi lanjutan. Pantau kuota, error API, antrean, log pengiriman dan health check. Untuk rollback, hentikan trafik, kembalikan build terakhir yang kompatibel dan pulihkan cadangan hanya bila diperlukan.

[Render Free](https://render.com/docs/free) dapat tidur setelah 15 menit tanpa trafik. Pengingat bisa terlambat. Key Value gratis dapat kehilangan antrean saat restart. Periksa worker setelah restart. Paket gratis cocok untuk evaluasi awal dengan batasan ini. Periksa ulang kuota dan biaya domain sebelum mengaktifkan layanan.

## Git untuk salinan lama

Repo GitHub ini mengiklankan format objek SHA-256. Gunakan Git terbaru dan clone dari GitHub untuk pengembangan biasa. Cek format dengan `git rev-parse --show-object-format`. Pada clone SHA-256, gunakan `git push origin main` setelah commit dan audit.

Khusus salinan lokal lama SHA-1, Git tidak dapat langsung melakukan push ke remote SHA-256. Setelah commit, jalankan `node scripts/export-git.mjs` untuk menyiapkan salinan bare SHA-256 baru di folder lokal yang diabaikan Git. Skrip hanya mengambil riwayat main yang sudah di-commit dan membandingkan ulang isi ekspor. ID commit berubah karena format objek berbeda. Tidak ada push otomatis. Ganti FOLDER_HASIL dengan nama direktori yang tercetak.

```sh
git -C FOLDER_HASIL push https://github.com/haniefhuda03-cyber/taskflow.git main:main
```

Jika ditolak karena riwayat remote sudah berkembang, gunakan clone baru dan integrasikan perubahan terlebih dahulu. Hindari force push. Untuk rilis selanjutnya, gunakan clone GitHub SHA-256 agar pull dan push berjalan langsung.
