# KelasWastra

Platform pembelajaran kain, tekstil, batik, dan wastra. Dibangun dengan Next.js/TypeScript untuk Vercel, Supabase PostgreSQL + Google Auth, Cloudflare R2, dan DOKU QRIS SNAP.

## Menjalankan aplikasi

Gunakan Node.js 22 dan npm.

```sh
npm ci
npm run dev
```

Buka `http://localhost:3000`. Tanpa environment Supabase, aplikasi berjalan sebagai **pratinjau publik hanya baca**: katalog contoh diberi label demonstrasi, tombol masuk/pendaftaran dinonaktifkan, dan tidak ada pembayaran atau akun palsu. Katalog demonstrasi tidak pernah ditulis ke database produksi.

Untuk layanan nyata:

```sh
cp .env.example .env.local
```

Isi environment sesuai [panduan setup](docs/setup.md). Jangan membagikan kredensial di chat atau memasukkannya ke Git. Jalankan migrasi sebelum menghubungkan aplikasi ke Supabase:

```sh
npm run db:migrate
npm run dev
```

Setelah pengelola masuk menggunakan Google, berikan peran admin awal:

```sh
npm run admin:grant -- alamat-google-pengelola
```

## Perintah pengujian

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

`npm test` menjalankan pengujian aturan domain, protokol DOKU dengan respons tiruan, dan migrasi/RLS/prosedur transaksi pada PostgreSQL tertanam PGlite. Tidak membutuhkan Docker atau menyentuh produksi. `test:e2e` menjalankan browser Chromium pada aplikasi produksi lokal di port 3100; build dahulu. Install browser jika belum tersedia: `npx playwright install chromium`.

## Fitur

- Katalog dengan pencarian/filter, detail kelas, dan antarmuka responsif bergaya editorial wastra.
- Login Google, kelas gratis/berbayar, dashboard peserta dan penyimpanan progres lintas perangkat.
- Video MP4 privat dengan URL sementara, unggahan multipart/retry, bacaan, serta lampiran PDF.
- Penghitungan cakupan video unik 90%, pengajuan sertifikat, peninjauan pengajar, PDF, dan verifikasi publik.
- Draf/revisi kursus, penugasan pengajar, peninjauan dan penerbitan admin.
- QRIS DOKU dari server, verifikasi signature dan status gateway, pemrosesan transaksi atomik/idempoten.
- Pembayaran Transfer Bank Manual dengan unggah bukti privat (Cloudflare R2 + verifikasi magic bytes), antrean review admin atomik/idempoten, dan notifikasi email via Resend.
- Pengelolaan kategori/peran, pencabutan akses beralasan, dan audit administratif.

## Dokumentasi

- [Setup layanan dan deployment Vercel](docs/setup.md)
- [Arsitektur, otorisasi, dan API](docs/architecture.md)
- [Panduan konten dan operasi](docs/content-guide.md)
- [Validasi dan batas pengujian](docs/acceptance.md)

Akun layanan, kredensial, domain, materi asli, dan ketentuan komersial final belum disediakan. Karena itu, deployment produksi dan pengujian pembayaran/Google/R2 nyata harus dilakukan setelah setup; build lokal bukan bukti bahwa integrasi produksi sudah aktif.

## Preview privat dari luar Wi-Fi

Alamat LAN seperti `192.168.1.41:3000` tidak otomatis dapat diakses lewat 4G. Preview privat melalui Tailscale memakai helper tsnet khusus mesin pengembangan, yang disimpan di luar repository agar tidak terdeteksi sebagai aplikasi Go saat import Vercel. Helper tersebut meneruskan satu listener ke localhost dan memerlukan persetujuan perangkat pada akun Tailscale pengguna. Deployment Vercel memakai satu aplikasi Next.js dari root repository.

Pada mesin pengembangan ini, aplikasi berjalan dalam sesi tmux `kelaswastra-preview`, sedangkan penghubung privat dalam `kelaswastra-tailnet`. Kredensial perangkat berada di direktori privat di luar repository. URL aplikasi Tailscale baru tersedia setelah persetujuan akun selesai; URL login perangkat bukan URL aplikasi.
