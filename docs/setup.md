# Setup layanan KelasWastra

## 1. Pisahkan staging dan produksi

Buat proyek Vercel dan Supabase serta bucket R2 khusus KelasWastra. Gunakan kredensial DOKU sandbox di staging dan kredensial produksi hanya di production. Jangan memakai database/bucket/workflow PortalWarga. Aplikasi ini tidak membutuhkan n8n.

Environment lokal disimpan di `.env.local` (diabaikan Git). Environment hosting diatur di Vercel. `NEXT_PUBLIC_*` terlihat di browser; semua service role, private key, dan secret harus tetap tanpa awalan tersebut. `DATABASE_URL` hanya diperlukan mesin operator untuk migrasi, bukan runtime aplikasi.

## 2. Supabase dan Google

Status per 5 Desember 2026: proyek Supabase `kelaswastra` (`zfdivzudjcdoembpobnv`, region `ap-southeast-1`) sudah diperiksa melalui MCP dan berstatus `ACTIVE_HEALTHY`. Empat migrasi repository sudah diterapkan serta dicatat dengan checksum pada `public.kw_schema_migrations`. Jangan menerapkan ulang SQL inisialisasi secara manual; skrip migrasi akan melewati berkas yang checksum-nya cocok.

Database sudah siap, tetapi penghubungan environment Vercel, provider Google, pengujian login nyata, dan admin pertama masih menunggu konfigurasi akun. Pemeriksaan endpoint Auth menunjukkan Google belum aktif. URL callback untuk OAuth Client Google pada proyek ini adalah `https://zfdivzudjcdoembpobnv.supabase.co/auth/v1/callback`; ini berbeda dari callback aplikasi `/auth/callback`.

1. Buat proyek Supabase. Salin Project URL, publishable key, serta service role key ke environment contoh.
2. Ambil connection string PostgreSQL dari panel Connect untuk `DATABASE_URL`; gunakan SSL dan session pooler jika koneksi IPv6 langsung tidak tersedia.
3. Jalankan `npm run db:migrate` terhadap staging. Migrasi dicatat dengan checksum dan dijalankan atomik; jangan mengubah file migrasi yang sudah diterapkan.
4. Pada Google Cloud, siapkan OAuth consent screen dan OAuth Client tipe Web. Tambahkan callback Supabase: `https://<project-ref>.supabase.co/auth/v1/callback`. Tambahkan pengguna uji selama consent screen masih testing.
5. Aktifkan provider Google di Supabase Auth dengan client ID/secret Google. Nonaktifkan pendaftaran provider email dan anonymous.
6. Set Supabase Site URL sesuai domain aplikasi. Allowlist redirect `http://localhost:3000/auth/callback`, domain staging yang tepat, dan domain produksi `/auth/callback`. Hindari wildcard produksi.
7. Isi `NEXT_PUBLIC_APP_URL` dengan origin aplikasi, tanpa path. Nilai harus sama dengan URL yang dipakai browser untuk POST dan OAuth.
8. Masuk menggunakan Google, lalu jalankan `npm run admin:grant -- email-google-pengelola`. Pengajar masuk dahulu, kemudian admin memberikan peran melalui `/admin` dan penugasan melalui editor kelas.

Untuk preview Vercel yang membutuhkan login, gunakan domain staging tetap dan environment Supabase staging. Jangan izinkan setiap domain preview mengakses kredensial produksi.

## 3. Cloudflare R2

Buat dua bucket per lingkungan:

- **Privat:** video MP4 dan lampiran PDF. Public access dan r2.dev dimatikan.
- **Publik:** gambar sampul saja, hubungkan custom domain HTTPS. Isi `R2_PUBLIC_URL` dengan origin/domain tersebut sebelum build; Next Image mengambil host yang diizinkan dari nilai ini.

Buat S3 API token dengan akses Object Read/Write hanya ke bucket KelasWastra. Isi account ID, key ID, secret, serta nama kedua bucket.

Pasang CORS pada kedua bucket, ganti origin sesuai lingkungan:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://staging.domain-anda.id"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": [
      "Content-Type",
      "Range",
      "x-amz-checksum-crc32",
      "x-amz-sdk-checksum-algorithm"
    ],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```

Produksi hanya mengizinkan origin produksi yang tepat. Tambahkan lifecycle untuk membatalkan incomplete multipart setelah satu hari. Periksa upload/GET/Range dari browser, termasuk pada URL bertanda tangan. Byte video tidak melewati Vercel Functions.

Batas aplikasi: MP4 2 GB, PDF 20 MB, JPG/PNG/WebP 10 MB; satu video maksimal 8 jam. Tim menyiapkan MP4 H.264/AAC dengan metadata fast-start. Tidak ada transcoding, HLS adaptif, DRM, atau janji mencegah rekam layar.

## 4. DOKU QRIS SNAP

1. Daftarkan aplikasi/merchant QRIS SNAP dan gunakan sandbox terlebih dahulu.
2. Isi client ID, client secret, private key RSA, merchant ID, terminal ID, postal code, dan channel H2H. Private key multiline di Vercel dapat menggunakan baris asli atau literal `\n`.
3. Pastikan public key pasangan private key terdaftar pada DOKU untuk token B2B.
4. Daftarkan Notification URL: `https://domain-aplikasi/api/payments/doku/webhook`. Perhitungan signature harus memakai relative path yang sama persis; jangan mengubah path melalui rewrite/proxy.
5. Handler memverifikasi X-SIGNATURE HMAC-SHA512, X-PARTNER-ID, serta timestamp, kemudian memeriksa ulang referensi, nominal IDR, dan status lewat Query QRIS DOKU. Notifikasi tanpa signature yang sesuai tidak memberikan akses.
6. Pastikan profil notifikasi merchant menggunakan signature SNAP bertoken sebagaimana kontrak DOKU. Verifikasi payload QRIS sebenarnya di sandbox; jangan menebak kredensial atau menganggap respons mock sebagai verifikasi merchant.
7. Uji Generate QRIS, pembayaran pada simulator DOKU, webhook duplikat, nominal salah, keterlambatan konfirmasi, expiry, dan pengembalian dana melalui operasional DOKU. Rekonsiliasi dapat dijalankan admin dan checkout dapat memeriksa ulang status.
8. Beralih ke produksi hanya setelah aktivasi merchant dan semua UAT berhasil. `DOKU_ENV=production` mengubah host gateway; sandbox adalah default.

QR berlaku 30 menit. Harga dan durasi disimpan saat order dibuat. Tidak ada tambahan biaya QRIS kepada peserta. Refund otomatis dari aplikasi tidak termasuk; refund yang terverifikasi lewat gateway mencabut akses terkait.

Dokumentasi primer: [QRIS](https://developers.doku.com/accept-payments/direct-api/snap/integration-guide/qris), [SNAP signature](https://developers.doku.com/get-started-with-doku-api/signature-component/snap), [R2 signed URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [Supabase SSR](https://supabase.com/docs/guides/auth/server-side).

## 4B. Transfer Bank Manual & Notifikasi Email (Gmail SMTP / Resend)

Metode **Transfer Bank Manual** bekerja berdampingan dengan DOKU QRIS SNAP. Peserta memilih metode transfer manual, mengunggah bukti transfer (JPG/PNG/WebP/PDF, maks. 5 MB) ke bucket **R2 privat** (`payment-proofs/{userId}/{orderId}/{attempt}-{uuid}.{ext}`), lalu admin memverifikasi manual melalui `/admin#transfer-manual`.

Environment variable yang diperlukan di `.env.local` dan Vercel:

- `MANUAL_TRANSFER_ENABLED=true`
- `MANUAL_TRANSFER_BANK_NAME=` (mis. `BCA`)
- `MANUAL_TRANSFER_ACCOUNT_NUMBER=` (nomor rekening tujuan)
- `MANUAL_TRANSFER_ACCOUNT_HOLDER=` (nama pemilik rekening)
- `MANUAL_TRANSFER_EXPIRY_HOURS=24` (masa berlaku order sebelum kedaluwarsa)
- `MANUAL_TRANSFER_MAX_PROOF_MB=5` (batas ukuran bukti transfer dalam MB)
- **Opsi 1 - Gmail SMTP (tanpa custom domain):**
  - `EMAIL_PROVIDER=gmail`
  - `SMTP_USER=` (alamat Gmail pengirim)
  - `SMTP_PASS=` (16 karakter Google App Password)
  - `EMAIL_FROM=` (opsional, default `KelasWastra <SMTP_USER>`)
- **Opsi 2 - Resend (dengan custom domain terverifikasi):**
  - `EMAIL_PROVIDER=resend`
  - `RESEND_API_KEY=` (API key dari dashboard [Resend](https://resend.com))
  - `EMAIL_FROM=` (mis. `KelasWastra <no-reply@domain-terverifikasi.id>`)
- `ADMIN_NOTIFICATION_EMAIL=` (opsional; email admin penerima notifikasi saat bukti transfer masuk, bisa dipisah koma; jika kosong otomatis mengambil email akun berperan `admin`)
- `APP_BASE_URL=` (origin produksi, mis. `https://kelaswastra.vercel.app`)

Jika kredensial email belum diisi, persetujuan dan penolakan admin tetap berjalan normal dan status email dicatat sebagai `skipped` tanpa membatalkan akses peserta.

## 5. Deploy Vercel

KelasWastra dideploy sebagai **satu proyek Next.js**, mencakup halaman, autentikasi, API, pembayaran, dan generator PDF sertifikat. Tidak membutuhkan Vercel Services atau binding antarlayanan. Supabase dan R2 tetap layanan eksternal sesuai konfigurasi di atas. Helper Tailscale hanya untuk mesin pengembangan dan disimpan di luar repository.

1. Import repository `kodok-ijho/kelaswastra`, branch `main`. Pilih preset **Next.js** dengan **Root Directory `.`** dan Node 22. Jika halaman import masih menampilkan preset Services, pilih **Import single project** pada baris **Next.js /**. File `vercel.json` mengatur framework `nextjs`, install `npm ci`, dan build `npm run build`.
2. Isi environment staging terlebih dahulu. Redeploy setelah perubahan environment, terutama public URL R2/Next public variables.
3. Aplikasikan migrasi secara eksplisit sebelum deployment; deployment tidak menjalankan migrasi otomatis.
4. Tambahkan domain HTTPS, cocokkan app URL, OAuth allowlist, CORS R2, dan Notification URL DOKU.
5. Isi materi asli melalui dashboard dan uji semua alur sebelum menerbitkan kelas.
6. Lengkapi identitas pengelola, kontak bantuan, ketentuan refund/pembelian, dan kebijakan operasional sebelum penjualan produksi. Informasi transaksi/progres dalam aplikasi sudah tersedia; naskah kebijakan bisnis final harus disetujui pengelola.

Untuk preview awal, environment dapat dibiarkan kosong: deployment menampilkan katalog demonstrasi hanya baca. Login, kelas nyata, storage, serta pembayaran baru aktif setelah environment dan layanan terkait dikonfigurasi. Integrasi opsional Amazon S3 pada halaman import tidak dibutuhkan; aplikasi memakai Cloudflare R2.

Seluruh route memakai path asli Next.js; jangan menambahkan rewrite catch-all ke halaman beranda karena akan mengganggu API/OAuth/webhook. Callback Google tetap `/auth/callback`, dan notifikasi DOKU tetap `/api/payments/doku/webhook`.

Referensi: [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).

## Pemantauan dan pemulihan

Gunakan Vercel runtime logs, Supabase logs, panel DOKU, serta audit `/admin`. Pantau kegagalan request, notifikasi yang ditolak, order pending melewati expiry, dan unggahan yang tidak selesai. Log aplikasi tidak menampilkan kredensial atau QR content.

Admin dapat memeriksa ulang transaksi. Jangan menandai order paid langsung melalui browser/database. Cocokkan dengan Query DOKU. Jika Generate QRIS terputus sebelum referensi tersimpan, jangan menerima bukti manual sebagai konfirmasi; telusuri melalui panel merchant atau tunggu expiry dan buat order baru.

Sebelum migrasi produksi, pastikan backup tersedia pada paket Supabase yang digunakan. Rollback aplikasi melalui deployment Vercel sebelumnya. Jangan rollback database dengan menghapus tabel; gunakan migrasi perbaikan additive. Bersihkan playback sessions lebih dari 8 jam, rate-limit rows lebih dari 2 hari, dan aset uploading/aborted yang sudah tidak digunakan lewat pekerjaan pemeliharaan operator. Pertahankan transaksi, audit, progres, serta sertifikat.
