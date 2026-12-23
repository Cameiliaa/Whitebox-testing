

## Struktur file

- `index.html`: kerangka utama, metadata, urutan CSS/JavaScript, dan penanda include HTML.
- `src/templates/layout/`: header, footer, navigasi mobile.
- `src/templates/customer/`: halaman pengunjung, keranjang, checkout, dan tiket.
- `src/templates/admin/`: form login dan modal pengelolaan admin.
- `public/css/site.css`: styling tambahan dan animasi.
- `public/js/state.js`: data demo dan state aplikasi.
- `public/js/utils.js`: format rupiah dan toast.
- `public/js/navigation.js`: navigasi dan pergantian tampilan setelah login.
- `public/js/schedule.js`, `store.js`, `cart.js`, `checkout.js`, `tickets.js`, `facilities.js`: perilaku masing-masing fitur.
- `public/js/admin/`: autentikasi di browser, dashboard, jadwal, booking manual, reschedule, pembatalan, lapangan, jam, produk, dan verifikasi pembayaran.
- `public/js/customer-account.js`: akun peserta, verifikasi email, lupa password, dan riwayat.
- `public/js/tournaments.js` dan `public/js/admin/tournaments.js`: pendaftaran turnamen untuk peserta dan pengelolaan turnamen/peserta untuk admin.
- `public/js/init.js`: inisialisasi halaman.
- `server/admin-auth.mjs`: pemeriksaan login dan sesi di server.
- `server/customer-auth.mjs`: autentikasi peserta, email verifikasi/reset, dan API pemesanan.
- `server/tournaments.mjs`: API turnamen dan skema SQLite, dilindungi sesi admin untuk pengelolaan.
- `server/data/tournaments.sqlite`: basis data SQLite yang dibuat otomatis saat server pertama kali berjalan; folder ini diabaikan Git.
- `server/admin-panel.html`: dashboard yang hanya dikirim setelah login; jangan dipindahkan ke folder publik atau di-include ke halaman pengunjung.
- `tooling/html-partials.mjs`: menyatukan template HTML saat development dan build. Perubahan template memuat ulang halaman di development.

Edit file sesuai fitur di atas. HTML menggunakan event handler seperti `onclick`, sehingga JavaScript masih berupa script klasik dengan fungsi bersama dan `AppState`; urutan tag `defer` di `index.html` harus dipertahankan. Tidak ada fetch template tambahan di browser.

`src/App.tsx`, `src/main.tsx`, dan `src/index.css` merupakan scaffold React lama yang belum digunakan oleh halaman ini. Halaman aktif tetap memakai HTML dan JavaScript di struktur di atas.

Gunakan Node.js 22.13 atau yang lebih baru untuk dukungan `node:sqlite`. Jalankan `npm.cmd run build` kemudian `npm.cmd run test:auth` untuk memeriksa hasil build, API akun/turnamen, dan proteksi admin. Perintah menjalankan web tetap `npm.cmd run dev`.

Untuk produksi: jalankan `npm run build`, lalu `npm start` (server mendengarkan pada `PORT` atau port 3000). Perintah `start` menjalankan Express untuk API dan menyajikan hasil build. Di platform deploy, gunakan Node.js 22.13+ dan disk persisten yang dipasang pada folder `server/data`; tanpa disk persisten, SQLite dapat hilang saat instance diganti. Set environment secrets yang sama seperti `.env.local`, termasuk `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `OWNER_EMAIL`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `APP_PUBLIC_URL`, `ADMIN_COOKIE_SECURE=true`, dan `APP_COOKIE_SECURE=true` untuk HTTPS.

## Menyiapkan akun admin

1. Jalankan `npm.cmd install`.
2. Jalankan `npm.cmd run admin:setup`, lalu isi username owner, email owner (default `badmintonhub01@gmail.com`), dan password (minimal 12 karakter). Input password disembunyikan.
3. Jalankan atau restart `npm.cmd run dev`, lalu buka http://localhost:3000.
4. Klik logo **BadmintonHub di header 5 kali dalam 2,5 detik** untuk membuka login.
5. Gunakan **Keluar Admin** untuk mengakhiri sesi.

Kredensial tersimpan di `.env.local` yang diabaikan Git. Untuk mengganti username/password, ulangi setup dan restart server. Untuk mengganti email owner saja, ubah `OWNER_EMAIL` di `.env.local` tanpa mengubah `ADMIN_USERNAME` atau `ADMIN_PASSWORD_HASH`, lalu restart server. Owner dapat login memakai username atau email owner. Sesi memakai cookie HttpOnly, berlaku 8 jam, dan hilang ketika server restart. Lima percobaan gagal dibatasi selama 15 menit per alamat IP.

Calon admin dapat memilih **Daftar** dari modal login admin (buka dengan klik logo 5 kali). Permintaan harus dikirim ke email owner dan akun baru hanya dapat login setelah disetujui. Email persetujuan memakai tautan satu kali yang berlaku 48 jam; pemilik email harus membuka tautan lalu memilih **Setujui** atau **Tolak**. Atur `OWNER_EMAIL`, `SMTP_USER`, `SMTP_PASS` (Gmail App Password), `SMTP_FROM`, dan `APP_PUBLIC_URL` di `.env.local`. `APP_PUBLIC_URL` harus mengarah ke alamat aplikasi yang dapat dibuka owner; untuk link yang benar-benar dikirim dari Gmail owner, SMTP harus dikonfigurasi dengan akun Gmail owner itu. Jangan bagikan atau commit rahasia SMTP.

Admin yang sudah disetujui dapat memilih **Lupa password?** pada modal login dan meminta tautan reset ke email yang terdaftar. Tautan hanya berlaku 15 menit dan hanya dapat dipakai sekali; setelah password diubah, semua sesi admin akun tersebut dicabut. Email reset menggunakan konfigurasi SMTP dan `APP_PUBLIC_URL` yang sama dengan email lainnya. Untuk pengujian lokal, `APP_PUBLIC_URL` boleh memakai localhost atau IP privat dengan HTTP; di produksi wajib HTTPS. Form reset selalu memberi jawaban umum agar keberadaan alamat email tidak dapat ditebak. Fitur ini hanya untuk admin terdaftar: password Owner berasal dari `.env.local` dan dapat diganti melalui `npm.cmd run admin:setup`, lalu server harus dijalankan ulang.

Panel admin diberikan oleh server hanya setelah login. Data lapangan, jam operasional, produk, fasilitas, pemesanan, akun, turnamen, dan pendaftar disimpan persisten di `server/data/tournaments.sqlite`; perubahan konfigurasi venue dilakukan melalui API yang memerlukan sesi admin. Pengunjung membaca konfigurasi serta ketersediaan slot dari API server. Ketersediaan slot berasal dari pemesanan yang tersimpan; perubahan status ditolak/dibatalkan membebaskan slot. Pendaftar turnamen menerima kode untuk memeriksa status pendaftaran dan pembayaran. Unggah poster dan bukti pembayaran turnamen menerima JPG, PNG, atau WebP hingga 5 MB. Cadangkan file SQLite bersama prosedur backup server yang berlaku.

Data sementara seperti isi keranjang dan formulir yang belum dikirim tidak disimpan. Pada versi ini bukti pembayaran booking lapangan berupa nama file, bukan berkas gambar yang diarsipkan; bukti pembayaran turnamen disimpan sebagai data gambar di SQLite.

## Akun peserta dan email

Peserta dapat mendaftar/login melalui tombol **Masuk / Daftar**. Verifikasi email wajib dilakukan sebelum login; akun yang login dapat mendaftar turnamen dan melihat riwayat turnamen serta pemesanan. Pemesanan lapangan tetap dapat dilakukan sebagai tamu, tetapi hanya pesanan yang dibuat saat login yang otomatis terhubung ke riwayat akun; tamu menggunakan e-tiket/kode pesanan.

Untuk mengaktifkan email verifikasi dan reset password, siapkan Gmail khusus operasional, aktifkan Verifikasi 2 Langkah, lalu buat App Password. Atur rahasia berikut di `.env.local` (jangan commit atau kirim melalui chat):

```dotenv
SMTP_USER=akun-admin@gmail.com
SMTP_PASS=app-password-gmail
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_FROM=Badminton Hub <akun-admin@gmail.com>
APP_PUBLIC_URL=https://alamat-situs-anda
```

`APP_PUBLIC_URL` harus URL HTTPS publik yang benar saat produksi. Jangan mengaktifkan fitur akun di hosting publik tanpa konfigurasi SMTP dan HTTPS. Permintaan lupa password selalu dikirim ke email akun yang terverifikasi; respons publik tidak mengungkap apakah alamat terdaftar. Tautan reset berlaku 15 menit, satu kali pakai, dan menggugurkan sesi akun yang lama. Akun, sesi, pendaftaran, dan pesanan tersimpan di SQLite yang sama pada `server/data/tournaments.sqlite`. Pesanan tamu/akun kini dicatat di server; data demo yang hanya pernah berada di memori browser sebelum perubahan ini tidak dapat dipulihkan sebagai riwayat.

Login membutuhkan server Node yang menjalankan plugin autentikasi; mengunggah folder `dist` saja ke hosting statis tidak cukup. Untuk mencoba hasil build secara lokal: `npm.cmd run build`, lalu `npm.cmd run preview`. Pada hosting HTTPS melalui reverse proxy, set `ADMIN_COOKIE_SECURE=true` dan `APP_COOKIE_SECURE=true`. Jangan menaruh `.env.local` atau folder `server` pada direktori publik.

Setelah SMTP aktif, admin yang mengubah status pendaftaran menjadi **Diterima** atau **Ditolak** memicu email kepada peserta berisi nama turnamen, jadwal, lokasi, kategori, kode pendaftaran, dan status pembayaran. Saat admin mengonfirmasi pesanan lapangan menjadi **LUNAS/Disetujui**, atau menolak/membatalkannya, pelanggan menerima email berisi kode pesanan, slot jadwal, rincian, total, status, dan catatan admin. Email hanya dikirim saat status benar-benar berubah; kegagalan email tidak membatalkan perubahan status yang sudah tersimpan dan akan ditampilkan di dashboard admin.

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
