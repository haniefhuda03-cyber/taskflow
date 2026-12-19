# TaskFlow Live di komputer lokal

Jalankan `node taskflow-live.mjs start` dari folder proyek. Buka http://localhost:3100. Proses ini memakai Docker Desktop dengan container Linux, menyiapkan kunci VAPID lokal jika belum ada, menjalankan migrasi Prisma dan membuat build produksi tanpa seed. Hanya web yang terikat ke 127.0.0.1. PostgreSQL, Redis, dan API berada di jaringan privat Compose. Data PostgreSQL tersimpan di volume taskflow-live_data.

## Akun dan workspace

Pilih Personal saat pendaftaran untuk memakai tugas dan logbook privat. Pilih Owner untuk membuat workspace. Satu akun bisa bergabung ke beberapa workspace dengan peran berbeda. Tidak ada perintah promosi Owner global.

- Owner mengatur identitas, keanggotaan, kode, undangan dan sprint. Owner bisa membaca catatan tim yang sudah dikirim. Draf dan data pribadi tetap privat.
- Member mengerjakan tugas sesuai kepemilikan atau penugasan dan mengisi logbook tim.
- Viewer membaca papan dan mengisi logbook tim miliknya.
- Kode bersama memberikan akses Viewer. Kode hanya ditampilkan saat dibuat. Simpan di tempat aman atau buat ulang. Menonaktifkan kode menghentikan penerimaan anggota baru lewat kode itu. Mengeluarkan anggota juga membatalkan kode. Gunakan Suspend untuk memblokir akun tersebut.
- Untuk memberi akses Member, owner dapat mengubah peran setelah orang tersebut bergabung atau mengirim undangan email yang berlaku tujuh hari. Penerima harus memverifikasi alamat yang diundang. Transfer kepemilikan membutuhkan konfirmasi kata sandi kedua pihak dan verifikasi email penerima.
- Hapus atau transfer workspace sendiri sebelum menghapus akun. Mengarsipkan sprint memindahkan pekerjaan yang belum selesai ke backlog.

## Konfigurasi lokal

Rahasia disimpan pada `.env.live` yang diabaikan Git. Jangan menyalin rahasia ke kode, log, atau variabel NEXT_PUBLIC. Jalankan ulang perintah start setelah perubahan. Hindari mengganti kredensial database, BETTER_AUTH_SECRET dan kunci VAPID pada instalasi yang sudah berjalan.

| Variabel | Kegunaan |
| --- | --- |
| SERVER_TIME_ZONE | Zona IANA, nilai awal Asia/Jakarta. Tanggal dan jam disimpan dalam UTC. Pengguna dan workspace dapat memilih zona sendiri. |
| RESEND_API_KEY dan MAIL_FROM | Kunci Resend dan pengirim terverifikasi untuk email. Tanpa keduanya undangan email, verifikasi dan pemulihan email tidak tersedia. Laporan bug tersimpan sebagai pending dan akan dikirim setelah email diaktifkan. |
| NEXT_PUBLIC_DONATE_URL | URL HTTPS tombol Donate pada Help & Support. Nilai awal https://sociabuzz.com/haniefufuda/tribe. |
| S3_BUCKET, S3_ENDPOINT, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY | Penyimpanan avatar privat opsional. Tanpa bucket, avatar WebP disimpan di PostgreSQL. |
| VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY | Identitas Web Push. Pengguna perlu memberi izin di browser. |

BullMQ memeriksa tenggat setiap menit. Pengingat tugas dibuat 24 jam dan 1 jam sebelum tenggat, sprint 24 jam sebelum berakhir dan logbook mulai pukul 17 waktu setempat. Jam tenang mengikuti zona pengguna. Push hanya memuat pemberitahuan umum. Laporan bug ditujukan ke haniefhuda03@gmail.com. Hapus informasi sensitif dari laporan dan gambar sebelum mengirimnya.

## Menghubungkan Resend

Di Windows, pastikan Docker Desktop dan TaskFlow Live sudah berjalan. Klik dua kali **Hubungkan Resend.cmd** di folder proyek. Periksa alamat akun Resend, lalu tempel kunci lengkap dari [API Keys](https://resend.com/api-keys) di kolom API key. Gunakan izin Sending access. Pilih **Kirim satu email uji dan aktifkan**. Setelah Resend menerima permintaan, aplikasi menyimpan pengaturan ke `.env.live` dan memuat ulang API Live. Periksa kotak masuk dan spam. Status diterima oleh Resend belum memastikan pesan tiba di kotak masuk.

Pengirim gratis `onboarding@resend.dev` hanya boleh mengirim ke alamat akun Resend sendiri. TaskFlow membatasi penerima melalui `RESEND_TEST_RECIPIENT`. Laporan bug hanya bisa keluar dalam mode uji bila alamat akun tersebut sama dengan alamat tujuan laporan. Undangan ke pengguna lain, verifikasi email mereka, dan pemulihan kata sandi mereka memerlukan domain pengirim terverifikasi.

Untuk memakai domain terverifikasi, jalankan `node scripts/resend-setup.mjs` dan isi alamat pengirim pada domain itu. Masukkan kunci di prompt tersembunyi. Jika memilih pengirim uji, kosongkan alamat pengirim. Alternatif uji melalui browser adalah `node scripts/resend-setup.mjs --web`. Buka URL lengkap yang tercetak di terminal pada komputer yang sama dalam waktu 20 menit. Setelah menggunakan terminal atau formulir browser, jalankan `node taskflow-live.mjs apply-mail` untuk menerapkan pengaturan. Jangan memasukkan kunci ke argumen perintah, tangkapan layar, atau chat.

## Email laporan bug

TaskFlow mengambil nama, email, dan status verifikasi dari akun yang masuk saat laporan dibuat. Penerima laporan adalah haniefhuda03@gmail.com. Pengirim tetap memakai alamat layanan di `MAIL_FROM`. Resend menerima `Reply-To` berisi alamat pelapor hanya jika email itu sudah terverifikasi. Untuk akun lain, isi pesan menandai alamat sebagai belum terverifikasi. Periksa kepemilikan alamat sebelum membagikan informasi akun. Setelah Resend menerima laporan, aplikasi menghapus salinan identitas dan gambar dari detail antrean. Salinan yang dikirim tetap ada di kotak surat dukungan.

## Operasional dan migrasi

Periksa `docker compose -f compose.live.yaml -p taskflow-live --env-file .env.live ps` dan http://localhost:3100/health/ready. Untuk menghentikan layanan tanpa menghapus data jalankan `docker compose -f compose.live.yaml -p taskflow-live --env-file .env.live stop`.

Sebelum migrasi instalasi lama, buat cadangan PostgreSQL dan uji pemulihannya ke database terpisah. Jika ada data papan lama, migrasi membutuhkan satu Owner yang sah. Akun lama yang sebelumnya berbagi papan tersebut memperoleh keanggotaan pada Original workspace. Instalasi kosong tidak mendapat data contoh. Pengguna PostgreSQL untuk migrasi perlu izin membuat role taskflow_tenant. Koneksi aplikasi menggunakan SET LOCAL ROLE saat mengakses data pribadi dan papan. Jangan memberi akses Docker atau file konfigurasi kepada pengguna aplikasi.

Pengujian `npx playwright test e2e/isolation.spec.ts` menggunakan stack QA khusus localhost:3120. Jalankan hanya dengan database uji terpisah tanpa kredensial email eksternal. Pengujian membuat akun dan workspace sementara.

Instalasi ini hanya untuk akses lokal. Sebelum publikasi ke internet, konfigurasikan domain HTTPS, origin, URL autentikasi, pengiriman email terverifikasi, pengelolaan rahasia, backup berkala, pemantauan worker dan kebijakan retensi data. Jalankan pengujian pada domain tujuan.
