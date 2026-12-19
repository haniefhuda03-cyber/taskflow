// Run interactively with node scripts/resend-setup.mjs. Never pass credentials as arguments.
import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { z } from "zod";

const file = fileURLToPath(new URL("../.env.live", import.meta.url));
const secretPath = file + ".setup-" + randomUUID();
let muted = false;
const output = new Writable({
  write(chunk, _, done) {
    if (!muted) process.stdout.write(chunk);
    done();
  },
});

async function configure() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !existsSync(file)) {
    throw Error("Jalankan di terminal interaktif proyek dengan .env.live yang sudah disiapkan.");
  }
  const input = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  try {
    console.log("TaskFlow | Pengaturan Resend");
    console.log("Buka https://resend.com/api-keys dan pilih Create API Key > Sending access.");
    const recipient = (await input.question("Alamat email akun Resend Anda: ")).trim().toLowerCase();
    if (!z.email().safeParse(recipient).success) throw Error("Alamat email tidak valid.");
    const from = (await input.question("Alamat pengirim dari domain terverifikasi (tekan Enter untuk uji gratis): ")).trim() || "onboarding@resend.dev";
    if (!z.email().safeParse(from).success) throw Error("Alamat pengirim tidak valid.");

    process.stdout.write("Tempel API key lalu tekan Enter (input disembunyikan): ");
    muted = true;
    const key = (await input.question("")).trim();
    muted = false;
    console.log();
    if (!/^re_[\w-]{12,}$/.test(key)) throw Error("Format API key tidak sesuai.");
    const ok = await input.question("Kirim satu email uji ke " + recipient + " dan simpan jika diterima Resend? Ketik YA: ");
    if (ok.trim().toUpperCase() !== "YA") return console.log("Dibatalkan. Konfigurasi lama tetap berlaku.");
    await sendTest(recipient,from,key);
  } finally {
    muted = false;
    input.close();
    if (existsSync(secretPath)) unlinkSync(secretPath);
  }
}

async function sendTest(recipient, from, key) {
  if (!z.email().safeParse(recipient).success || !z.email().safeParse(from).success)
    throw Error("Alamat email tidak valid.");
  if (!/^re_[\w-]{12,}$/.test(key)) throw Error("Format API key tidak sesuai.");
  const limited = /@resend\.dev$/i.test(from);
  try {
    const client = new Resend(key, {baseUrl:"https://api.resend.com"});
    const response = await client.emails.send({
      from, to:recipient, subject:"TaskFlow – email connection test",
      text:"TaskFlow sent this message to verify your email configuration. No action is required.",
    }, {signal:AbortSignal.timeout(15000)});
    if (response.error || !response.data?.id) {
      const status = response.error?.statusCode;
      if(status === 429) throw Error("Batas Resend tercapai. Coba kembali nanti.");
      if(status === 422) throw Error("Periksa alamat email akun Resend dan pengirim.");
      if(!status) throw Error("Gagal terhubung ke Resend. Periksa jaringan.");
      throw Error(status === 403 ? "Pengiriman ditolak. Gunakan email akun Resend atau domain pengirim terverifikasi." :
        status === 401 ? "Kunci API ditolak. Periksa kembali kuncinya." : "Resend belum menerima email. Periksa koneksi, izin dan batas kirim.");
    }
    const old = readFileSync(file, "utf8");
    const keep = old.split(/\r?\n/).filter(s=>!/^\s*(?:export\s+)?(?:RESEND_API_KEY|MAIL_FROM|RESEND_TEST_RECIPIENT)\s*=/.test(s));
    const fresh = keep.join("\n").trimEnd() + "\nRESEND_API_KEY=" + key + "\nMAIL_FROM=" + from +
      "\nRESEND_TEST_RECIPIENT=" + (limited ? recipient : "") + "\n";
    writeFileSync(secretPath, fresh, {flag:"wx",mode:0o600});
    renameSync(secretPath,file);
    console.log("Resend menerima pesan uji. Periksa kotak masuk dan spam.");
    console.log(limited ? "Mode uji hanya ke alamat akun Anda." : "Pengirim domain sudah disiapkan.");
    console.log("Konfigurasi tersimpan di .env.live. Terapkan dengan node taskflow-live.mjs start.");

  } finally {
    if (existsSync(secretPath)) unlinkSync(secretPath);
  }
}

function message(error) {
  const safe = /^(Alamat|Format|Pengiriman|Kunci API|Resend belum|Jalankan di|Batas Resend|Periksa alamat|Gagal terhubung)/;
  return error instanceof Error && safe.test(error.message) ? error.message : "Konfigurasi tidak tersimpan. Periksa koneksi dan izin .env.live.";
}

function browserSetup() {
  if (!existsSync(file)) throw Error("Jalankan di proyek yang memiliki .env.live.");
  const route = process.argv[3] || randomUUID();
  if (!/^[a-f0-9-]{36}$/.test(route)) throw Error("Invalid setup address");
  const path = "/" + route;
  let origin, busy = false, finished = false;
  const page = (status = "") => `<!doctype html><html lang="id"><head>
  <meta charset="utf-8"><title>Hubungkan Resend | TaskFlow</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
  *{box-sizing:border-box}body{margin:0;padding:5vh 16px;background:#f3f7f7;font:16px/1.55 system-ui;color:#142c34}
  main{max-width:520px;margin:auto;background:white;padding:clamp(20px,5vw,36px);border-radius:22px;box-shadow:0 16px 45px #13463810}
  header{color:#047857;font-weight:700}h1{font-size:26px;line-height:1.2}p{color:#425967}label{display:block;font-weight:600;margin:16px 0 6px}
  input,button{width:100%;padding:13px 14px;border-radius:12px;border:1px solid #819b9b;font:inherit}
  button{cursor:pointer;background:#047857;color:white;margin:22px 0 8px;font-weight:650}
  a{color:#03634c}small{display:block;color:#4b6171;margin-top:8px}
  [role=alert]{background:#fff3ef;color:#872c1b;padding:12px;border-radius:10px}
  </style></head><body><main><header>TaskFlow · Pengaturan lokal</header>
  ${finished ? "<h1>Resend menerima email uji</h1><p>Konfigurasi sudah tersimpan di .env.live. Periksa inbox dan spam, lalu beri tahu hasilnya di chat. Tutup tab ini setelah selesai.</p>" :
    `<h1>Hubungkan Resend</h1><small>Mode lokal · Jaringan aktif</small><p>Mode gratis tanpa domain. Pastikan alamat di bawah sama dengan akun Resend Anda.</p>
    ${status ? '<p role="alert">'+status+'</p>' : ''}
    <form method="post" action="${path}" autocomplete="off">
    <label for="email">Email akun Resend</label><input type="email" name="email" id="email" value="haniefhuda03@gmail.com" required maxlength="254">
    <label for="key">API key Resend</label><input id="key" type="password" name="key" placeholder="re_..." required maxlength="240" autocomplete="new-password">
    <small>Tempel kunci lengkap dengan Ctrl + V. Karakter akan terlihat sebagai titik. <a rel="noreferrer noopener" target="_blank" href="https://resend.com/api-keys">Buka Resend API Keys</a></small>
    <button type="submit">Kirim satu email uji dan simpan</button>
    <small>Kunci digunakan untuk menghubungi Resend. Konfigurasi hanya disimpan di .env.live jika Resend menerima pengiriman. Jangan simpan kata sandi di browser.</small>
    </form>`}
  </main></body></html>`;
  const server = createServer(async (req,res)=>{
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Content-Type-Options","nosniff");
    if ("http://"+req.headers.host !== origin || req.url !== path || finished) {
      res.writeHead(404).end();return;
    }
    if(req.method === "GET"){res.end(page());return;}
    if(req.method!=="POST" || req.headers.origin!==origin || req.headers["content-type"]!=="application/x-www-form-urlencoded" || busy) {
      res.writeHead(403).end();return;
    }
    busy=true;
    try {
      let body="";
      for await (const chunk of req) {
        body+=chunk;
        if(body.length>2048) {res.writeHead(413).end();return;}
      }
      const data=new URLSearchParams(body);
      await sendTest((data.get("email")||"").trim().toLowerCase(),"onboarding@resend.dev",(data.get("key")||"").trim());
      finished=true;
      res.end(page());
      server.close();
    } catch(error) {
      const reason = message(error);
      console.log('Test failed:', reason);
      res.end(page(reason));
    } finally {busy=false;}
  });
  server.listen(Number(process.argv[4] || 0),"127.0.0.1",()=>{
    origin="http://127.0.0.1:"+server.address().port;
    console.log(origin+path);
  });
  setTimeout(()=>server.close(), 20*60*1000).unref();
}

async function windowsSetup() {
  if (process.platform !== "win32" || !existsSync(file)) throw Error("Jalankan di Windows setelah menyiapkan TaskFlow Live.");
  const { credentials, notice } = await import("./resend-windows.mjs");
  const { spawnSync } = await import("node:child_process");
  for (;;) {
    const entry = credentials();
    if (!entry) return console.log("Dibatalkan. Konfigurasi tidak diubah.");
    try {
      await sendTest(entry.email.trim().toLowerCase(), "onboarding@resend.dev", entry.key.trim());
    } catch (error) {
      const reason = message(error);
      console.log(reason);
      if (notice(reason, true)) continue;
      return;
    }
    const apply = spawnSync(process.execPath, [fileURLToPath(new URL("../taskflow-live.mjs", import.meta.url)), "apply-mail"], {windowsHide:true,stdio:"ignore"});
    const status = apply.status === 0
      ? "Resend menerima email uji. API lokal aktif. Periksa kotak masuk dan spam."
      : "Resend menerima email uji. Konfigurasi tersimpan. Pastikan Docker berjalan, lalu jalankan node taskflow-live.mjs start.";
    console.log(status);
    notice(status);
    return;
  }
}

if (process.argv[2] === "--windows") windowsSetup().catch(error=>{console.error(message(error));process.exitCode=1;});
else if (process.argv[2] === "--web") browserSetup();
else configure().catch(error=>{console.error(message(error));process.exitCode=1;});
