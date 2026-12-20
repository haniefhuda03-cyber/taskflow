# TaskFlow

TaskFlow menggabungkan daftar tugas pribadi, catatan harian, dan papan Scrum untuk tim. Data pribadi tetap terpisah dari workspace. Setiap workspace memiliki identitas, anggota, undangan, dan pengaturan sendiri.

**Status rilis** — Kandidat rilis untuk pengujian. Pengiriman email publik memerlukan domain terverifikasi. Lihat [panduan deployment](DEPLOY.md) sebelum mengaktifkan pendaftaran umum.

## Menjalankan Live di komputer sendiri

Pasang Node.js 22 dan Docker Desktop dengan Linux containers. Dari folder proyek jalankan perintah berikut.

```sh
git clone https://github.com/haniefhuda03-cyber/taskflow.git
cd taskflow
node taskflow-live.mjs start
```

Buka [TaskFlow lokal](http://localhost:3100) dan [status layanan](http://localhost:3100/health/ready). Perintah awal menyiapkan konfigurasi lokal di `.env.live`, membangun aplikasi dan menjalankan migrasi. Database baru dimulai kosong. Instalasi lama mempertahankan datanya. Jangan memasukkan file environment, kredensial, atau cadangan ke repositori.

Gunakan Personal untuk tugas pribadi, Owner untuk membuat workspace, Member untuk menerima undangan, atau Viewer untuk masuk lewat kode. Owner dapat menonaktifkan kode dan mengubah peran anggota. [Panduan Live](LIVE.md) menjelaskan pengaturan email, foto, notifikasi, dan operasi lokal.

## Fitur

- Tugas pribadi dengan tenggat, prioritas, kategori, kalender, serta sampah.
- Workspace terpisah dengan sprint, backlog, label, subtask, aktivitas, dan izin berbasis peran.
- Logbook pribadi dan tim, pengingat, preferensi notifikasi, serta Web Push.
- Profil, pemulihan akun, laporan bug dengan lampiran, dan [dukungan pengembangan](https://sociabuzz.com/haniefufuda/tribe).
- Tema terang dan gelap, navigasi keyboard, ukuran teks, dan panduan API serta ERD.

## Teknologi

| Bagian | Teknologi |
| --- | --- |
| Antarmuka | Next.js App Router, React, TypeScript, Tailwind CSS, Radix UI, TanStack Query dan Table |
| API | NestJS, Better Auth, CASL, Zod, OpenAPI |
| Data | PostgreSQL 17, Prisma, Redis, BullMQ |
| Layanan | Resend, Web Push, penyimpanan S3 opsional |
| Pengujian | Playwright, Testcontainers, Node test runner, MSW untuk sandbox |
| Infrastruktur | Docker Compose, npm workspaces |

## Pemeriksaan pengembangan

Untuk pengembangan di luar Docker, salin `.env.example` ke `.env` lokal dan ganti nilai contoh dengan konfigurasi pengembangan terpisah. File contoh memilih sandbox web. Gunakan prosedur Live di atas untuk menjalankan aplikasi dengan data nyata.

```sh
npm ci
npm --workspace @taskflow/api run prisma:generate
npm run typecheck
npm --workspace @taskflow/web run lint
npm --workspace @taskflow/api run lint
npm --workspace @taskflow/api run test:unit
npm --workspace @taskflow/api run test:int
```

Pengujian integrasi membutuhkan Docker. [Laporan QA](QA.md) merangkum hasil pengujian, pengukuran kontras, dan verifikasi reset. [Panduan QA](e2e/README.md) menjelaskan cara menguji browser dan menangkap email secara lokal tanpa menghubungi pengguna. [Aset dan lisensi](apps/web/ASSETS.md) mencantumkan asal media dan font.

## Jika aplikasi gagal terhubung

Pastikan Docker aktif. Jalankan `docker compose -f compose.live.yaml -p taskflow-live --env-file .env.live ps`. Periksa status API, PostgreSQL dan Redis. Gunakan alamat `localhost:3100` secara konsisten agar cookie sesi tetap berada pada origin yang sama. Setelah API pulih, tekan **Try again**. Hindari menghapus volume saat mendiagnosis gangguan.
