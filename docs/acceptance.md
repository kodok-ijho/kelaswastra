# Hasil validasi implementasi

## Supabase cloud — 5 Desember 2026

Koneksi MCP berhasil membaca proyek `kelaswastra` (`zfdivzudjcdoembpobnv`) di Singapura, status `ACTIVE_HEALTHY`. Sebelum penerapan, schema `public`, riwayat migrasi, dan daftar pengguna Auth masih kosong.

Tiga migrasi awal diterapkan melalui MCP, diikuti migrasi `20261205144004_private_rls_helpers.sql` yang memindahkan fungsi bantu RLS ke schema internal. Checksum keempat berkas dicatat di `kw_schema_migrations`, sehingga skrip operator tetap mengenali migrasi yang sudah diterapkan lewat MCP.

Verifikasi langsung pada cloud:

- Ada 21 tabel publik, seluruhnya mengaktifkan RLS.
- Role `anon`/`authenticated` tidak mendapat hak tulis tabel atau akses eksekusi fungsi bisnis publik berprivilege.
- Empat helper RLS berada di `kw_private`, dengan search path kosong dan referensi schema eksplisit; helper tidak lagi menjadi RPC di `public`.
- Query memakai role `anon` dapat membaca 6 kategori dan 0 kelas terbit, sesuai data awal. Tidak ada kursus atau akun pengguna fiktif yang dibuat.
- Security Advisor: tidak ada WARN/ERROR. Empat INFO `rls_enabled_no_policy` pada tabel migrasi, payment events, playback sessions, dan rate limits disengaja: akses browser ditolak, operasi dilakukan oleh server. Jangan menambahkan policy publik hanya untuk menghilangkan INFO tersebut. [Penjelasan advisor](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).
- Health Advisor: tidak ada temuan.
- Endpoint Auth dapat dijangkau menggunakan publishable key. Google belum aktif, email masih aktif, dan anonymous sign-in tidak aktif. Pengaturan provider tetap perlu disesuaikan sebelum login Google dibuka.

Pengujian database lokal sesudah migrasi internal: 13 skenario lulus, termasuk tidak adanya RPC helper publik dan tetap berfungsinya katalog anonim. Lint tanpa warning, typecheck, dan seluruh 24 pengujian pada 5 berkas juga lulus. Database cloud ini belum dihubungkan ke environment Vercel; login Google dan admin pertama belum diverifikasi. Catatan historis di bawah berlaku untuk tahap implementasi sebelumnya.

## Deployment satu aplikasi — 5 Desember 2026

Repository memakai konfigurasi Vercel Next.js biasa pada root (`framework: nextjs`, `npm ci`, `npm run build`). Pemisahan service PDF yang sempat disiapkan lokal dibatalkan; frontend, API, dan PDF tetap satu aplikasi. Tidak ada binding yang diperlukan.

Helper Tailscale dipindahkan ke direktori lokal di luar repository, beserta source-nya. Binary dan state perangkat yang sudah berada di luar repository tetap dipertahankan. Karena hanya satu `package.json` aplikasi yang tersisa dan tidak ada `go.mod` di repository, helper pengembangan tidak lagi menjadi kandidat aplikasi saat import Vercel.

Verifikasi konfigurasi final: schema resmi Vercel valid; lint tanpa warning, typecheck, 23 pengujian pada 5 berkas, dan build produksi Next.js semuanya exit 0. Implementasi API, PDF, konfigurasi Next.js, serta workflow CI identik dengan versi sebelum percobaan pemisahan service.

Deployment Vercel belum dijalankan pada tahap ini. Di halaman import, pilih Next.js / Import single project dengan root `.`. Tanpa environment layanan, deployment berjalan sebagai pratinjau publik hanya baca.

Tanggal: 3 Desember 2026. Lingkungan: Node.js 22.23.3, npm 10.9.9, Next.js 16.5.0. Seluruh kode aplikasi berada di `/home/dev/project/KelasWastra`.

## Pemeriksaan yang dijalankan

| Pemeriksaan                      | Hasil terakhir                                               |
| -------------------------------- | ------------------------------------------------------------ |
| `npm run typecheck`              | Exit 0                                                       |
| `npm run lint`                   | Exit 0, tanpa warning lint                                   |
| `npm test`                       | Exit 0, 23 pengujian pada 5 berkas                           |
| `npm run build`                  | Exit 0, seluruh route terkompilasi                           |
| Playwright, build produksi lokal | Exit 0, 8 skenario desktop/ponsel                            |
| Pemeriksaan trace server API     | Font `DejaVuSans.ttf` tercakup dalam file tracing deployment |

Perintah browser yang berhasil pada mesin ini:

```sh
LD_LIBRARY_PATH=/tmp/kelaswastra-browser-deps/root/usr/lib/x86_64-linux-gnu npm run test:e2e
```

Chromium sudah tersedia, tetapi mesin awal tidak memiliki pustaka sistemnya. Paket Ubuntu resmi diekstrak ke `/tmp/kelaswastra-browser-deps` untuk pengujian tanpa mengubah konfigurasi sistem atau sudo. Direktori ini bersifat sementara dan bukan dependency deployment aplikasi. Pada mesin pengembangan/CI biasa, pasang browser beserta dependensinya melalui `npx playwright install --with-deps chromium`, kemudian jalankan `npm run test:e2e`.

Workflow `.github/workflows/ci.yml` disiapkan untuk pemeriksaan yang sama di GitHub Actions. Workflow belum dijalankan di GitHub karena proyek belum dipublikasikan ke repository remote.

## Cakupan bukti otomatis

- Migrasi dijalankan pada PostgreSQL tertanam PGlite, termasuk trigger profil, RLS, dan fungsi bisnis.
- Browser role tidak dapat menaikkan peran, memberikan pendaftaran, atau mengeksekusi prosedur service-only.
- Peserta tidak dapat membaca pesanan, pendaftaran, dan materi privat pengguna lain; akses kedaluwarsa/dicabut ditolak.
- Pengajar tidak dapat menerbitkan sendiri atau mengubah materi terbit; admin tidak dapat menerbitkan kelas yang belum lengkap.
- Progres menolak loncatan waktu yang tidak masuk akal, menduplikasi heartbeat secara aman, dan menggabungkan segmen berulang tanpa menambah hitungan.
- Penyelesaian pada batas 90% memenuhi syarat video; seluruh bacaan tetap wajib selesai sebelum pengajuan sertifikat.
- Pengajar yang tidak ditugaskan tidak dapat menyetujui sertifikat. Penolakan membutuhkan alasan. Pengajuan dapat ditinjau setelah expiry, sedangkan akses dicabut tidak boleh mendapat persetujuan baru.
- Antrean sertifikat memiliki paginasi sendiri dan pembatasan pengajar, terpisah dari daftar peserta terbaru.
- Pembayaran bernominal salah tidak memberi akses; notifikasi berulang tidak menggandakan grant; status terlambat tidak menurunkan paid; refund mencabut akses terkait.
- Pembelian ulang mempertahankan versi/progres lama, dan pembayaran lama tidak memperpendek hak akses yang lebih panjang.
- Pengujian DOKU memakai respons tiruan: token RSA, signature transaksi, freshness/signature notifikasi, serta kecocokan referensi.
- Pengujian R2 memeriksa tanda tangan URL lokal, bucket/path privat, batas masa berlaku, dan tidak menyertakan checksum badan kosong pada URL PUT.
- PDF berhasil dibuat dengan nama Unicode dan kode verifikasi.
- Browser menguji foto, overflow horizontal beranda, navigasi, kategori, pencarian, filter harga, detail kelas, halaman login, pengalihan halaman privat, status 404, dan header respons.
- Axe tidak menemukan pelanggaran pada pemeriksaan WCAG A/AA otomatis untuk beranda, katalog, dan login pada kedua viewport. Pemeriksaan otomatis bukan audit aksesibilitas menyeluruh.

Pratinjau hasil browser: [desktop](preview-desktop.png) dan [ponsel](preview-mobile.png).

## Perbaikan selama pengujian

Masalah tipe data/lint diselesaikan sebelum pemeriksaan terakhir. Root loading boundary dipindahkan agar halaman tidak ditemukan benar-benar mengirim HTTP 404. Selector filter harga pada tes diperbaiki agar memakai nama aksesibel combobox. Elemen dekoratif hero dipindahkan di ponsel agar tidak menutupi teks. Pengalamatan S3 R2 ditetapkan memakai path-style dan checksum otomatis PUT yang tidak diperlukan dinonaktifkan.

Tidak ada kegagalan pemeriksaan otomatis yang masih terbuka pada hasil terakhir.

## Batas verifikasi dan pekerjaan yang memerlukan akun layanan

Belum ada kredensial akun atau materi asli yang diberikan. Karena itu **belum dilakukan**:

- pembuatan proyek/deployment Vercel dan pemasangan domain;
- penerapan migrasi pada Supabase cloud;
- login Google melalui provider nyata;
- unggahan/putar/unduh pada bucket R2 nyata;
- transaksi dan notifikasi merchant DOKU sandbox atau produksi;
- alur browser peserta/pengajar/admin dengan akun nyata;
- pengisian video, bacaan, identitas pengajar, dan kebijakan bisnis final.

PGlite memvalidasi PostgreSQL dan kebijakan yang dibuat aplikasi, tetapi bukan seluruh konfigurasi platform Supabase. Respons DOKU tiruan dan URL S3 lokal bukan bukti bahwa merchant/bucket telah aktif. Panduan tindakan berikutnya tersedia di [setup](setup.md).

## UAT setelah setup staging

1. Masuk dengan Google memakai akun admin, pengajar, dan peserta yang berbeda; periksa pembatasan peran dan penugasan.
2. Buat kelas asli gratis dan berbayar, unggah MP4/PDF/sampul, uji unggahan besar dan retry koneksi, lalu ajukan dan terbitkan.
3. Periksa akses video privat, seek, kecepatan, posisi lanjut, pembaruan URL setelah 15 menit, dan unduhan dari ponsel.
4. Daftar kelas gratis dan bayar QRIS melalui simulator DOKU. Uji pending, paid, expiry, mismatch, webhook duplikat, konfirmasi terlambat, dan refund melalui gateway.
5. Selesaikan 90% setiap video dan seluruh bacaan. Uji penolakan, pengajuan ulang, persetujuan pengajar, PDF, serta verifikasi publik.
6. Ubah harga/durasi, terbitkan revisi, arsipkan kelas, dan kedaluwarsakan/cabut akses; pastikan hak peserta lama dan sertifikat tetap mengikuti aturan.
7. Konfirmasi identitas pengelola, kontak dukungan, ketentuan pembelian/refund, backup database, log, dan semua origin/redirect sebelum peluncuran produksi.

## Pembaruan tampilan — 5 Desember 2026

Beranda disederhanakan dengan pembuka singkat, pencarian langsung ke katalog, kategori berbentuk chip, dan kartu kelas yang menampilkan judul, tingkat, durasi, jumlah pelajaran, serta harga. Narasi merek dan ajakan berulang dihapus dari beranda. Footer diringkas; kartu menjadi daftar kompak pada ponsel. Halaman detail mempertahankan informasi belajar dan pembelian, dengan modul pertama dibuka secara default dan modul berikutnya dapat diperluas.

Pola pencarian dan pengelompokan katalog merujuk pada [Udemy](https://www.udemy.com/) dan [Coursera](https://www.coursera.org/), dengan identitas visual KelasWastra tetap digunakan. Tidak ada rating, angka peserta, atau klaim popularitas tambahan.

Pengukuran lokal menggunakan teks di elemen `main`, data demo yang sama, serta viewport 1440×900 dan 390×900:

| Pengukuran                    | Sebelumnya | Sesudah |
| ----------------------------- | ---------- | ------- |
| Kata pada area utama beranda  | 231        | 74      |
| Tinggi area utama, desktop    | 2.577 px   | 887 px  |
| Tinggi area utama, ponsel     | 4.457 px   | 919 px  |
| Posisi kartu pertama, desktop | 1.406 px   | 567 px  |
| Posisi kartu pertama, ponsel  | 2.008 px   | 508 px  |

Hasil terakhir: typecheck, lint, dan build exit 0; 23 pengujian Vitest lulus; 8 skenario Playwright lulus dengan perintah browser pada bagian sebelumnya. Cakupan browser diperbarui untuk memeriksa kartu kelas pada layar awal, pencarian beranda melalui URL, pemuatan ulang hasil pencarian, filter, kestabilan gambar kelas setelah penyaringan, detail kelas, serta aksesibilitas.

Label pencarian dipisahkan dari tombol hapus agar nama aksesibelnya tetap konsisten. Kontras teks pembuka diperbaiki. Indikator pengembangan disembunyikan saat tidak ada diagnostik. Gambar cadangan kelas kini mengikuti kategori, sehingga tidak berubah karena urutan hasil.

Tangkapan layar [desktop](preview-desktop.png) dan [ponsel](preview-mobile.png) telah diperbarui. Verifikasi ini tetap memakai mode demo; batas verifikasi layanan nyata pada bagian sebelumnya tetap berlaku.
