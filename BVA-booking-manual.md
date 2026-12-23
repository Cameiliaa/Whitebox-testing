# BVA — Nomor HP Pemesanan

## Modul yang dipilih

Field **Nomor WhatsApp / HP** pada form checkout pelanggan dan booking manual admin cocok untuk Boundary Value Analysis (BVA), karena pengguna mengetik nilainya sendiri dan panjang input dapat dibatasi serta diuji secara langsung. BVA tidak hanya berlaku untuk input angka bertipe number; panjang teks yang wajib terdiri dari digit juga memiliki batas bawah dan batas atas yang dapat diuji.

## Aturan batas dari aplikasi

- Nomor harus memakai format lokal Indonesia, **tanpa `+62`**, dan hanya berisi digit `0–9`.
- **Batas bawah:** 9 digit.
- **Batas atas:** 14 digit.
- Nomor HP diperlakukan sebagai teks agar angka `0` di awal tidak hilang. Batas 15 digit E.164 menghitung format internasional/kode negara, jadi tidak dipakai untuk aturan format lokal tanpa `+62` ini.

## Tabel kasus uji BVA

| ID | Input yang diuji | Nilai uji | Hasil yang diharapkan |
|---|---|---|---|
| HP-01 | Panjang satu digit di bawah batas minimum | `08123456` (8 digit) | Ditolak; field diberi tanda merah |
| HP-02 | Tepat pada batas minimum | `081234567` (9 digit) | Diterima |
| HP-03 | Satu digit di atas batas minimum | `0812345678` (10 digit) | Diterima |
| HP-04 | Satu digit di bawah batas maksimum | `0812345678901` (13 digit) | Diterima |
| HP-05 | Tepat pada batas maksimum | `08123456789012` (14 digit) | Diterima |
| HP-06 | Panjang satu digit di atas batas maksimum | `081234567890123` (15 digit) | Ditolak; field diberi tanda merah |
| HP-07 | Mengandung huruf | `08123456AB` | Ditolak |
| HP-08 | Menggunakan prefiks internasional | `+6281234567890` | Ditolak; isi nomor lokal tanpa `+62` |
| HP-09 | Mengandung spasi atau pemisah | `08123 456789` | Ditolak; masukkan digit saja |

## Status cakupan

Kasus BVA panjang nomor sudah ditambahkan ke `server/manual-booking.test.mjs`. Aturan yang sama diterapkan pada kedua form booking dan divalidasi kembali oleh API server. Saat pengguna mengetik nomor yang tidak valid, kolom langsung ditandai merah dan menampilkan pesan; kolom kembali normal setelah input valid.
