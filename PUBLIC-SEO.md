# Rilis publik TaskFlow

## Aplikasi Live di Netlify

Pada `https://taskflow-id.netlify.app/`, metadata beranda menyertakan tag verifikasi Google Search Console khusus alamat produksi tersebut. Pertahankan tag setelah verifikasi. Perubahan domain memerlukan verifikasi properti baru.

1. Buka properti awalan URL di [Google Search Console](https://search.google.com/search-console/) dan verifikasi melalui Tag HTML setelah deploy selesai.
2. Di Peta Situs, kirim `sitemap.xml`. Di Inspeksi URL, uji beranda dan minta pengindeksan. Pantau status indeks serta laporan performa untuk melihat kueri, tayangan dan klik.
3. Sitemap Live memuat beranda dan 11 panduan di `/guides/`. Panduan berisi teks publik yang bisa dibaca tanpa JavaScript. Halaman aplikasi seperti `/profile` dan `/board` memakai `noindex`. Akses ke data tetap dikendalikan oleh sesi dan izin API.

Untuk menguji hasil build Live, jalankan `node e2e/check-seo.mjs http://127.0.0.1:3130 https://taskflow-id.netlify.app live` dengan server lokal yang memakai origin canonical tersebut dan API lokal aktif. Tetapkan `SEO_SCREENSHOTS=1` bila membutuhkan tangkapan layar.

## Situs panduan statis terpisah

Gunakan paket statis untuk memperkenalkan TaskFlow tanpa biaya menjalankan API, database atau worker. Pengunjung dapat membaca 12 halaman panduan fitur. Aplikasi yang mengelola akun dan data pengguna tetap dijalankan terpisah. Paket statis tidak menyediakan pendaftaran, login, formulir bug atau penyimpanan tugas.

## Publikasi gratis melalui Netlify

1. Buat paket baru sesuai bagian Pengembangan di bawah. Buat repositori GitHub kosong khusus situs, misalnya `taskflow-site`. Repositori kode dapat tetap privat.
2. Unggah isi folder hasil `reports/public-release` ke root repositori baru. Pastikan `build.mjs`, `site/`, `netlify.toml` dan `vercel.json` berada di root. Jangan unggah folder proyek utama, file .env, backup atau laporan. Jangan unggah ZIP saja.
3. Gunakan paket Free di https://app.netlify.com/ dan impor repositori situs. Biarkan base directory kosong. Netlify membaca perintah `node build.mjs` dan direktori publikasi `dist` dari netlify.toml. Gunakan Node 22. Tidak ada npm install yang diperlukan.
4. Gunakan alamat utama HTTPS yang diberikan Netlify. Saat build, URL di canonical, Open Graph, JSON-LD, robots, sitemap dan llms diisi otomatis dari variabel URL milik Netlify. Jika nama situs berubah, jalankan deploy ulang. Preview disetel noindex.
5. Buka /robots.txt, /sitemap.xml, /llms.txt dan /site.webmanifest pada alamat produksi. Pastikan sitemap berisi 12 URL HTTPS yang benar. Periksa bahwa halaman utama dapat dibuka tanpa login dari jendela privat.
6. Verifikasi kepemilikan situs di https://search.google.com/search-console dan https://www.bing.com/webmasters/ lalu kirim /sitemap.xml. Untuk verifikasi dengan file HTML, tempatkan hanya file verifikasi yang diberikan penyedia di dalam site/ dan deploy ulang. Gunakan inspeksi URL untuk memeriksa halaman beranda. Pengindeksan dan peringkat ditentukan mesin pencari.

Penting untuk membangun situs melalui Git. Fitur drag-and-drop untuk folder statis tidak menjalankan build.mjs. File dalam site/ adalah templat URL. Jangan mengunggahnya langsung ke hosting statis sebelum build. Tetap gunakan paket gratis dan pantau penggunaan kredit. Jika kredit habis, layanan dapat berhenti sementara.

## Alternatif Vercel

Untuk proyek pribadi nonkomersial, impor repositori situs ke Vercel Hobby. Pilih preset Other dan root repositori. vercel.json menetapkan build command dan output directory. Aktifkan system environment variables agar VERCEL_PROJECT_PRODUCTION_URL tersedia. Pakai satu hosting utama agar tidak menerbitkan dua situs identik. TASKFLOW_SITE_URL dapat dipakai untuk mengganti alamat utama secara eksplisit jika domain berubah.

## Pengembangan

Sumber utama ada di apps/web/src/config/guides.ts dan seo.ts. Next.js menghasilkan metadata, struktur HTML dan file untuk crawler. Logo sumber ada di apps/web/public/icon.svg. Foto dan font lokal dijelaskan di apps/web/ASSETS.md. Setiap penambahan rute publik perlu panduan dan metadata, kemudian uji ulang cakupan sitemap. Jangan menambahkan data pengguna, URL undangan, token atau parameter pencarian ke panduan.

Untuk menguji aplikasi Docker lokal gunakan `node e2e/check-seo.mjs http://localhost:3100 http://localhost:3100 live` dari root proyek setelah web berjalan.

Untuk membuat ulang paket situs dari build Next.js, gunakan shell terpisah dengan TASKFLOW_PUBLIC_ONLY=true dan TASKFLOW_SITE_URL disetel ke origin HTTPS untuk build. Jalankan `npm.cmd --workspace @taskflow/web run build` dan `npm.cmd --workspace @taskflow/web run start -- --hostname 127.0.0.1 --port 3130`. Di Windows yang memblokir SWC native, gunakan jalur WASM dan perintah eksplisit next build --webpack yang tercatat di laporan pengujian. Dari terminal kedua, jalankan `node e2e/check-seo.mjs http://127.0.0.1:3130 ORIGIN_HTTPS` dengan origin yang sama. Simpan salinan rilis lama dan pastikan folder reports/public-release belum ada sebelum menjalankan `node scripts/package-site.mjs http://127.0.0.1:3130`. Skrip memerlukan Chrome dan Playwright. Gunakan isi folder hasil untuk memperbarui repositori situs. Buat ZIP baru jika diperlukan. Hentikan server pengujian setelah selesai.

Untuk aplikasi lengkap ikuti [panduan deployment](DEPLOY.md). Ulangi audit dependensi, verifikasi HTTPS, autentikasi, pengiriman email dan backup sebelum membuka akses.
