# MokaLink-Bisdig_UNNES

Dashboard MokaLink untuk mencari UMKM sekitar, membuat pesanan, dan melihat
riwayat transaksi. Antarmuka dibuat dengan Next.js dan autentikasi serta data
pelanggan memakai Supabase.

## Menjalankan aplikasi

1. Instal dependensi dengan `npm install`.
2. Salin `.env.example` menjadi `.env.local` dan isi `NEXT_PUBLIC_SUPABASE_URL`
   serta `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dari proyek Supabase.
3. Terapkan semua file di `supabase/migrations` secara berurutan berdasarkan
   nama file melalui Supabase CLI atau SQL Editor.
4. Aktifkan konfirmasi email di pengaturan Supabase Auth sesuai kebutuhan.
   Untuk login Google, aktifkan provider Google dan atur kredensial serta URL
   redirect aplikasi pada konfigurasi Supabase.
5. Jalankan `npm run dev`, kemudian buka `http://localhost:3000`.

Gunakan hanya publishable/anon key pada variabel `NEXT_PUBLIC_*`. Jangan
meletakkan `service_role` key di aplikasi browser atau file yang dikomit.

Supabase Auth menyimpan akun dan waktu login; buka **Authentication → Users**
untuk memantau akun pelanggan dan pemilik. `profiles` menyimpan profil,
`businesses` dan `products` menyimpan katalog, `business_owners` menyimpan data
pemilik secara privat, dan `orders`/`order_items` menyimpan pesanan. RLS
membatasi data profil dan pemilik ke akun masing-masing.

## Demo alur pesanan tanpa pembayaran

Untuk presentasi, gunakan akun pelanggan lokal `demo@lokalink.id` dengan kata
sandi `LokaLinkDemo2026!`. Pilih menu dari **Ayam Geprek Arnold**, lalu checkout
dengan **Ambil sendiri** atau **Antar**. Pesanan demo tidak membuat transaksi,
tidak mengunggah bukti QRIS, dan tidak mengubah data Supabase.

Buka dashboard **Pemilik UMKM** dan **Pengantar** dalam tab lain pada browser
yang sama, lalu pilih **Coba dashboard demo**. Pemilik dapat menerima dan
menyiapkan pesanan; pesanan antar muncul di dashboard pengantar untuk diklaim
dan diselesaikan. Pesanan ambil sendiri dapat ditandai selesai oleh pemilik.
Pendapatan simulasi penjual muncul setelah pesanan selesai; pendapatan pengantar
adalah Rp5.000 setelah pengantaran selesai.

Pesanan demo dibagikan antar-tab lewat penyimpanan browser lokal, bukan antar
perangkat atau browser yang berbeda. Gunakan **Reset pesanan demo** di dashboard
demo untuk menghapus simulasi sebelum presentasi.

Pendaftaran dari menu **Daftar UMKM** langsung menampilkan toko di katalog.
Untuk menambah toko melalui Supabase, masukkan baris ke `public.businesses`
(minimal nama dan kategori), lalu tambahkan menu ke `public.products` dengan
`business_id` toko tersebut. Kolom ID dan kolom katalog lain memiliki nilai
default; jika `starting_price` dibiarkan 0, web memakai harga menu termurah.
Perubahan katalog dikirim ke web secara realtime. Toko contoh dan menunya sudah
di-seed ke database. Pembayaran QRIS memakai konfirmasi manual dan belum
terhubung ke payment gateway otomatis.

Checkout pelanggan menggunakan QRIS statis dari `public/qris-pembayaran.jpeg`.
Pelanggan memasukkan nominal sesuai total pesanan dan mengunggah bukti transaksi;
status pesanan tetap menunggu sampai admin memeriksa bukti secara manual. Fitur
ini tidak mengonfirmasi pembayaran secara otomatis. Terapkan
`20261202030000_manual_qris_payments.sql` setelah migrasi pesanan dan storage
lainnya. Bukti tersimpan di bucket privat `lokalink-payment-proofs` (maksimal
5 MB).

Untuk memverifikasi pembayaran, admin memeriksa bukti dari bucket privat di
Supabase Storage dan mencocokkan transaksi masuk serta nominalnya. Setelah
terkonfirmasi, ubah status pesanan lewat SQL Editor menggunakan ID pesanan:

```sql
update public.orders
set payment_status = 'paid',
    payment_verified_at = now()
where id = '<order-uuid>'::uuid
  and payment_method = 'QRIS'
  and payment_status = 'pending_review'
returning order_number, total, payment_status;
```

Jika bukti tidak valid, set `payment_status` ke `rejected` dengan kondisi
`where` yang sama (ganti nilai status di klausa `set`). Pelanggan dapat
mengunggah bukti pengganti. Jangan menandai pembayaran lunas hanya berdasarkan
unggahan bukti; tindakan verifikasi manual ini hanya untuk admin tepercaya.

Dashboard menawarkan satu paket langganan: **Freemium**, gratis tanpa masa
kedaluwarsa. Setelah diaktifkan, paket ini membuka dashboard lengkap, memberi
prioritas rekomendasi pelanggan, dan menampilkan banner berlabel Freemium pada
daftar UMKM. Pada mode demo, aktivasi tersimpan lokal di browser dan dibagikan
antar-tab. Paket promosi berbayar lama tidak lagi ditawarkan di UI; data lama
tetap didukung. Terapkan
`20261130193000_owner_promotion_subscriptions.sql` lalu
`20261203120000_freemium_and_tiered_admin_fees.sql`; aktivasi Freemium dilakukan
melalui RPC yang memeriksa kepemilikan toko.

Biaya admin ditambahkan ke tagihan pelanggan, bukan dipotong dari pendapatan
penjual. Tarif berlaku pada subtotal makanan dan minuman sebelum diskon, tidak
termasuk ongkir:

| Subtotal makanan/minuman | Tarif |
| --- | ---: |
| Sampai dengan Rp50.000 | 8% |
| Rp50.001–Rp100.000 | 6% |
| Rp100.001–Rp200.000 | 4% |
| Di atas Rp200.000 | 3% |

Kategori laundry, bengkel, dan cetak tidak dikenai biaya admin. Total QRIS
menggunakan tarif yang dihitung ulang di database saat pesanan dibuat. Mode
demo menampilkan perhitungan yang sama, tetapi tidak memproses atau menagih
pembayaran sungguhan.

Jangan mengaktifkan Freemium dengan insert langsung; gunakan tombol di dashboard
agar RPC memverifikasi kepemilikan UMKM.
