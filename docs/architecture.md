# Arsitektur dan aturan domain

## Batas layanan

Next.js App Router melayani halaman dan route handlers Node.js di Vercel. Supabase menyediakan PostgreSQL dan Google OAuth dengan sesi cookie. R2 menyimpan file; database hanya menyimpan metadata dan object key. Browser menerima URL R2 bertanda tangan yang berumur pendek, bukan kredensial storage.

Tanpa tiga nilai konfigurasi Supabase, aplikasi hanya menampilkan contoh publik. Contoh tidak dipakai sebagai fallback saat database terkonfigurasi gagal; kegagalan layanan menampilkan error, bukan transaksi/kursus fiktif.

## Otorisasi

Semua akun Google adalah peserta. Peran tambahan disimpan di `user_roles`, tidak pernah dipercayakan pada metadata yang dapat diubah pengguna. Admin awal diberikan melalui skrip operator. Pengajar hanya mengakses kelas yang ditugaskan; admin mengelola seluruh kelas.

Pembacaan database oleh browser dibatasi RLS; browser tidak memperoleh hak tulis pada tabel bisnis. Mutasi route handlers memverifikasi pengguna lewat Supabase, memeriksa origin POST, memvalidasi input Zod, membatasi frekuensi, serta memeriksa kewenangan. Operasi transaksi atomik dijalankan melalui fungsi PostgreSQL yang hanya dapat dieksekusi service_role. Kunci service_role tidak pernah dikirim ke client.

Empat fungsi bantu RLS (`kw_has_role`, `kw_can_edit`, `kw_has_access`, `kw_is_enrolled`) berada di schema `kw_private`, bukan schema Data API publik. Pemindahan mempertahankan dependensi policy yang sudah ada. Fungsi memakai nama tabel/schema yang eksplisit dan search path kosong. Role browser diberi EXECUTE agar policy dapat dievaluasi, tetapi helper tidak menjadi endpoint RPC publik. Jangan menambahkan `kw_private` ke daftar Exposed schemas pada Data API.

Endpoint verifikasi/PDF sertifikat publik hanya mengembalikan satu sertifikat yang kodenya diketahui. Kode UUID acak mengurangi enumerasi; data publik terbatas pada identitas yang tercetak di sertifikat. Nomor pesanan, progres, dan profil lain tidak menjadi publik melalui endpoint ini.

## Materi dan versi

`courses` memegang slug, harga, durasi, status, dan pointer versi terbit. `course_versions` memegang identitas materi; versi memiliki modul dan pelajaran. Konten bacaan, video, serta lampiran dipisahkan dari metadata katalog.

Draf dapat disimpan pengajar. Pengajuan membekukan draf sampai admin menerbitkan atau mengembalikannya dengan catatan. Penerbitan memvalidasi identitas, tujuan belajar, kategori, sampul, penugasan, dan kelengkapan pelajaran. Revisi menyalin versi terbit ke draf baru, termasuk pelajarannya. Peserta lama tetap memakai versi saat pendaftaran.

Berkas siap tayang bersifat immutable: unggahan baru memperoleh key baru. Sampul dibatasi bucket publik; video dan PDF berada di privat. Versi lama dan asetnya tidak dihapus oleh editor.

## Pembelian dan akses

Order menyimpan harga, judul, versi, serta durasi pada saat checkout (snapshot harga efektif dari database termasuk diskon aktif; nominal dari klien selalu diabaikan). Pendaftaran gratis dihitung sejak join; kelas berbayar sejak waktu bayar dari DOKU atau waktu verifikasi admin untuk transfer manual. Perubahan harga/durasi tidak mengubah pendaftaran yang sudah berjalan.

KelasWastra mendukung dua metode pembayaran berbayar:

1. **DOKU QRIS SNAP (`payment_method = 'doku_qris'`):** Webhook harus lolos signature dan pemeriksaan ulang gateway. Grant akses dan perubahan status dilakukan dalam satu transaksi dengan row lock. Status `paid` tidak diturunkan oleh notifikasi `pending`/`expired` yang terlambat. Refund terverifikasi mencabut akses order terkait.
2. **Transfer Bank Manual (`payment_method = 'manual_transfer'`):**
   - State machine: `awaiting_transfer` -> `pending_verification` -> `verified` atau `rejected` (boleh unggah ulang sebelum `expires_at` dan batas percobaan) atau `expired`.
   - **Keputusan arsitektur (tanpa auto-approve kode unik):** Kode referensi `KW-YYYYMMDD-XXXXXX` hanya dipakai untuk pelacakan admin, **bukan** pemicu persetujuan otomatis. KelasWastra sengaja tidak memakai auto-approve kode unik 2 digit maupun polling/scraping email mutasi bank karena rentan tabrakan nominal, perubahan format email bank, dan risiko keamanan akses kotak masuk.
   - Bukti transfer disimpan di bucket **Cloudflare R2 privat** (`payment-proofs/{userId}/{orderId}/{attempt}-{uuid}.{ext}`), divalidasi di server dengan pemeriksaan _magic bytes_ + ukuran aktual, dan hanya dapat dilihat oleh pemilik order atau admin via signed URL pendek (`60–300` detik, `Cache-Control: no-store`).
   - Mutasi status dikunci `FOR UPDATE` melalui RPC `SECURITY DEFINER` (`submit_manual_transfer_proof`, `verify_manual_transfer_order`, `reject_manual_transfer_order`). `verify_manual_transfer_order` bersifat idempoten bila diklik ganda; bila peserta sebelumnya pernah memiliki akses yang dicabut (`revoked_at`), persetujuan admin atas pesanan baru akan mengaktifkan akses baru dan mencatat bendera `prior_enrollment_was_revoked: true` di `audit_logs`.
   - Notifikasi email (Resend) dijalankan **setelah** transaksi DB sukses di-commit; kegagalan email dicatat di `approval_email_status` / `rejection_email_status` tanpa membatalkan status `verified` atau `enrollment`, dan admin dapat mengirim ulang dari dashboard.

Pendaftaran yang kedaluwarsa tetap menyimpan progres dan sertifikat. Pembelian ulang memperpanjang akses versi yang telah diikuti, bukan memindahkan peserta ke kurikulum baru; judul versi tersebut ditampilkan pada checkout. Penerimaan pembayaran lama tidak memperpendek masa akses yang sudah lebih panjang.

## Progres dan sertifikat

Server menyimpan segmen putar yang digabungkan menjadi rentang unik. Heartbeat pemutar memiliki session ID, sequence, posisi, dan rentang; seek hanya memindahkan posisi. Server memeriksa elapsed time, batas kecepatan, durasi, kepemilikan sesi, dan hak akses. Ini adalah pencatatan penyelesaian belajar, bukan sistem ujian proktor atau bukti keahlian.

Bacaan ditandai selesai secara eksplisit. Semua pelajaran harus selesai sebelum pengajuan sertifikat. Pengajar yang ditugaskan atau admin memberikan keputusan. Penolakan membutuhkan alasan. Pengajuan saat akses aktif dapat ditinjau setelah masa akses berakhir. Antrean peninjauan menggunakan paginasi tersendiri sehingga tidak terpotong oleh daftar peserta terbaru. Akses yang dicabut hanya dapat dikembalikan pengajuannya dengan catatan, bukan disetujui. Nama penerima/judul/peninjau disalin ke sertifikat sehingga perubahan profil atau materi tidak mengubah dokumen terbit.

## Route dan API

Halaman utama: `/`, `/kelas`, `/kelas/[slug]`, `/masuk`, `/dashboard`, `/belajar/[courseId]/[lessonId]`, `/checkout/[orderId]`, `/pengajar`, `/pengajar/kelas/[id]`, `/admin`, dan `/sertifikat/[code]`.

Pencarian dari beranda membuka `/kelas?q=<kata-kunci>`. Katalog juga menerima `kategori=<slug>` untuk tautan kategori. Query URL mengisi filter awal dan dipertahankan ketika hasil dimuat ulang. Perubahan filter interaktif setelah halaman terbuka bersifat lokal pada halaman.

Semua API berada di `/api` dan memberi JSON `{error: string}` untuk kegagalan, dengan status 400/401/403/404/409/429/500/502/503 sesuai kasus.

| Antarmuka                                                                                      | Kegunaan                                                                                                         |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| POST `/orders`                                                                                 | `{courseId,paymentMethod?}`; join gratis atau buat order QRIS / Transfer Bank Manual berdasarkan harga server    |
| GET `/orders/:id`, POST `/orders/:id/sync`                                                     | Detail milik peserta dan pemeriksaan ulang gateway DOKU                                                          |
| POST `/orders/:id/proof/start`, POST `/orders/:id/proof`, GET `/orders/:id/proof`              | Siklus unggah bukti transfer manual privat R2 (magic-byte check) & signed URL pendek (owner/admin)               |
| GET `/admin/manual-transfers`, POST `/admin/manual-transfers/:id/{verify,reject,resend-email}` | Antrean verifikasi transfer manual admin, approve/reject atomik, dan kirim ulang email                           |
| POST `/payments/doku/webhook`                                                                  | Notifikasi server DOKU bertanda tangan                                                                           |
| GET `/lessons/:id`                                                                             | Konten terotorisasi, URL video sementara, dan sesi progres                                                       |
| GET `/assets/:id`                                                                              | URL unduh lampiran yang terikat versi kelas peserta                                                              |
| POST `/progress`                                                                               | `{sessionId,seq,from,to,position,seek}`; heartbeat idempoten                                                     |
| POST `/reading`                                                                                | `{lessonId}`; selesaikan bacaan                                                                                  |
| POST `/certificates/request`                                                                   | `{courseId,note}`; ajukan sertifikat                                                                             |
| POST `/certificates/review`                                                                    | `{requestId,approve,note}`; keputusan pengajar/admin                                                             |
| GET `/certificates/:code/pdf`                                                                  | PDF dari sertifikat yang sudah terbit                                                                            |
| POST `/uploads/start`, `/part`, `/complete`, `/abort`                                          | Siklus unggah S3 langsung, termasuk multipart                                                                    |
| GET `/studio/course/:id`                                                                       | Draf dan aset kelas sesuai penugasan                                                                             |
| POST `/studio/action`                                                                          | Operasi terdiskriminasi: create, save, submit, return, publish, revision, settings, category, instructor, revoke |
| POST `/admin/reconcile`                                                                        | Pemeriksaan hingga 10 order pending/expired dengan referensi DOKU                                                |

Semua handler memberi Cache-Control no-store; halaman dengan sesi tidak di-cache bersama. Webhook memakai kontrak respons SNAP, bukan callback browser sebagai bukti pembayaran.
