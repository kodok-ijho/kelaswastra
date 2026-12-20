# Menyiapkan dan mengelola kelas

1. Pengajar tim masuk menggunakan Google. Admin memberikan peran pada dashboard akun.
2. Admin membuat draf, menetapkan pengajar, harga dan durasi melalui editor kelas. Harga nol berarti gratis; masa akses kosong berarti tanpa batas waktu.
3. Pengajar melengkapi judul, pengantar, kategori, tingkat, deskripsi, tujuan belajar satu per baris, dan persiapan.
4. Unggah sampul, MP4 siap tayang, dan PDF. Periksa keberhasilan unggahan, lalu pilih berkas pada pelajaran. Lampiran tidak otomatis terhubung ke semua pelajaran.
5. Susun modul dan pelajaran dengan tombol naik/turun. Bacaan memakai teks biasa; HTML tidak dieksekusi.
6. Simpan draf, buka pratinjau pelajaran, periksa audio, durasi, seek, dan keterbacaan unduhan pada ponsel.
7. Simpan dan ajukan. Admin dapat menerbitkan atau mengembalikan dengan catatan. Draf submitted tidak dapat diedit sampai dikembalikan.
8. Untuk perbaikan berikutnya, buat revisi. Versi yang sudah dibeli peserta tidak ditimpa. Jangan menghapus object key lama dari R2.

Konten asli disediakan tim. Jangan menyatakan kursus contoh, profil fiktif, testimoni, angka peserta, akreditasi, atau lisensi yang tidak dapat dibuktikan. Gambar alat tenun pada halaman publik adalah foto ilustrasi, bukan klaim foto pengajar/kelas tertentu.

## Sertifikat

Peserta menyelesaikan seluruh video (90% cakupan unik) dan bacaan, kemudian mengajukan sertifikat dengan catatan opsional. Pengajar meninjau identitas, progres, dan catatan pada Studio. Penolakan wajib disertai alasan yang membantu peserta memperbaiki pengajuan. Persetujuan menerbitkan sertifikat penyelesaian; tidak menyatakan kelulusan ujian atau kompetensi profesi.

## Akses dan transaksi

Mengarsipkan kelas menghentikan pendaftaran baru tanpa menghapus akses peserta lama. Perubahan durasi berlaku untuk pendaftaran berikutnya. Masa akses dapat berakhir tanpa menghapus riwayat belajar atau sertifikat.

Gunakan halaman pesanan untuk menelusuri QRIS. Pemeriksaan status admin tidak memaksa pembayaran menjadi sukses; tetap mengambil status aktual dari DOKU. Pencabutan akses manual membutuhkan alasan dan tercatat pada audit.

## SOP Verifikasi Transfer Bank Manual (Admin)

1. Buka `/admin#transfer-manual` (antrean default menampilkan pesanan berstatus **Menunggu verifikasi**).
2. Klik **Lihat bukti** untuk memeriksa gambar/PDF bukti transfer melalui tautan aman sementara.
3. Cocokkan langsung dengan **mutasi rekening bank sebenarnya**:
   - Nominal transfer cocok dengan tagihan (perhatikan peringatan bila nominal klaim berbeda).
   - Tanggal transfer dan nama pengirim sesuai mutasi masuk.
   - Pastikan bukti transfer tidak duplikat dengan pesanan lain.
4. Jika valid, klik **Setujui** lalu **Konfirmasi setujui & aktifkan akses**. Akses kelas langsung terbuka otomatis dan email konfirmasi dikirim ke peserta.
5. Jika bukti buram, nominal kurang, atau mutasi tidak ditemukan, klik **Tolak** dan tuliskan **alasan penolakan yang jelas** agar peserta bisa mengunggah ulang bukti yang benar selama batas waktu belum habis.
6. Jika indikator email menunjukkan **Email gagal terkirim**, klik **Kirim ulang email** setelah memeriksa konfigurasi Resend. Akses peserta tetap aktif meskipun email gagal.

## Aset visual

- `public/images/loom.jpg`: Tatiana Tochilova, foto alat tenun dari [Unsplash](https://unsplash.com/photos/a-close-up-of-an-old-weaving-machine-4s4C2SWk5HE). Gunakan sebagai ilustrasi editorial; tidak mengesankan dukungan fotografer.
- Pola kain di antarmuka adalah ilustrasi SVG yang dibuat untuk aplikasi, bukan klaim motif warisan dari daerah tertentu.
- Font PDF DejaVu Sans disertakan bersama lisensinya di `public/fonts/LICENSE.txt`.
