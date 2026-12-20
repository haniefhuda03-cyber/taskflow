# Pengujian TaskFlow

Gunakan Node.js 22, Docker dengan Linux containers dan Chrome. Jalankan dari root proyek di terminal terpisah dari Live. Skrip mengasumsikan port 3120 khusus QA, port 3121 untuk penampung email, dan Docker Compose project taskflow-release-qa. Jangan arahkan pengujian ke data nyata. Gunakan terminal tanpa variabel kredensial atau konfigurasi produksi yang diwariskan.

## Lingkungan terisolasi

```sh
npm ci
npx playwright install firefox webkit
node -e "const r=()=>require('crypto').randomBytes(32).toString('hex');require('fs').writeFileSync('.env.release-qa','LIVE_PORT=3120\nLIVE_DB_PASSWORD='+r()+'\nLIVE_AUTH_SECRET='+r()+'\nRESEND_API_KEY=\nMAIL_FROM=\nRESEND_TEST_RECIPIENT=\n',{flag:'wx'})"
docker compose -f compose.live.yaml -p taskflow-release-qa --env-file .env.release-qa up -d --build --wait
```

Pastikan http://localhost:3120/health/ready siap. Bila kredensial QA sudah ada, gunakan kembali hanya setelah memastikan berkas itu memang milik QA. Jangan menimpa berkas Live.

## Browser dan API

```sh
node e2e/auth-contrast.mjs
node e2e/auth-layout.mjs
node e2e/check-seo.mjs http://localhost:3120 http://localhost:3120 live
npx playwright test e2e --workers=1
node -e "setTimeout(() => {}, 65000)"
node e2e/workspace-layout.mjs
```

Tes membuat akun sementara. Jalankan sesi pengujian bergiliran. Jeda 65 detik setelah Playwright memberi waktu agar kuota pendaftaran pulih sebelum pengujian tata letak. Terapkan jeda serupa sebelum mengulang bila mendapat HTTP 429. Laporan lokal muncul di `reports/live-ui`. Uji tampilan memakai viewport simulasi dan menguji keyboard, perubahan tema, kontrol formulir, posisi kartu kegagalan, dan pemulihan koneksi. Jalankan uji pada perangkat fisik bila tersedia untuk memeriksa keyboard layar dan gestur.

### Warna dan interaksi

Jalankan perintah berikut pada stack QA lokal untuk mengukur kedua tema di Chrome, Firefox, dan WebKit. Setiap skenario membuat akun dan tugas uji baru. Warna, rasio kontras, serta perubahan saat hover dicetak ke terminal. Untuk mengulang tata letak satu mesin saja, gunakan `node e2e/workspace-layout.mjs --engine=webkit`, ganti nama mesin sesuai kebutuhan dengan `chromium` atau `firefox`.

```sh
npx playwright test e2e/theme-states.spec.ts --browser=all --workers=1
```

Tes mengukur warna CSS setelah transisi pada permukaan datar. Ambang yang digunakan adalah 4,5:1 untuk teks serta 3:1 untuk ikon dan indikator fokus. Tes ini tidak mengukur teks di atas video. Empat skenario di `live-polling.spec.ts` memakai respons API terkendali dan jam simulasi agar interval dan pencabutan akses dapat diuji secara deterministik.

## Simulasi email

Gunakan override berikut agar API mengirim ke mailbox lokal dengan kunci fiktif. Pastikan hanya layanan lokal yang mendengarkan di port QA. Tes sengaja menyimulasikan kegagalan pengiriman lalu menunggu antrean mencoba lagi selama beberapa menit.

```sh
docker compose -f compose.live.yaml -f e2e/resend/compose.yaml -p taskflow-release-qa --env-file .env.release-qa up -d --wait
node e2e/resend/check.mjs
```

Keberhasilan simulasi tidak membuktikan pengiriman publik. Uji domain terverifikasi secara terpisah di staging.

## Bersihkan lingkungan QA

Perintah ini menghapus volume QA termasuk akun uji. Pastikan nama project tetap taskflow-release-qa.

```sh
docker compose -f compose.live.yaml -f e2e/resend/compose.yaml -p taskflow-release-qa --env-file .env.release-qa down --volumes --remove-orphans --rmi local
```

Hapus berkas sementara `.env.release-qa` setelah layanan uji dihentikan.
