# RUMAHKU
Prototipe estimasi harga penawaran rumah di Kota Padang. Halaman lokasi menampilkan zona, kelurahan dan tempat penting. Ketuk lokasi rumah pada peta, isi detail rumah, lalu lihat kisaran harga, anggaran dan pembanding kecamatan. Pilih rumah kedua dari halaman hasil untuk membandingkan dua estimasi dalam tab yang sama. Halaman Tentang menjelaskan data dan metode.

## Menjalankan
Pada Windows buka Jalankan_RUMAHKU.bat atau jalankan python PROTOTYPE/run.py dari root proyek. Untuk demo HP pada Wi-Fi yang sama, jalankan perintah berikut dari root proyek.

    python -m http.server 8088 --bind 0.0.0.0 --directory PROTOTYPE

Buka http://ALAMAT-IP-LAN-PC:8088 pada HP. Alamat IPv4 PC dapat diperiksa dengan ipconfig. Gunakan jaringan pribadi yang mengizinkan koneksi antarperangkat. Leaflet dan peta dasar membutuhkan internet. Jika peta gagal dimuat, gunakan formulir koordinat. Batas wilayah dibaca dari server proyek.

## Model
Prediksi Harga Rumah Kota Padang dengan Metode Regresi Linear Berganda. Koefisien diestimasi dengan ordinary least squares (OLS) pada log harga penawaran.
Jalankan python MODEL/train_spec_model.py dengan pandas, numpy dan scikit-learn untuk mengekspor spec-model.json dan tabel terisi. Pelatihan menggunakan 233 iklan. Evaluasi memakai fold yang sudah ditentukan dan set uji terpisah. Median kecamatan untuk pembanding dihitung dalam fold pelatihan, dengan median keseluruhan fold untuk kecamatan yang belum dikenal. Galat kelompok bawah dan atas dihitung dari prediksi validasi silang, dipisah pada median harga data pengembangan. Jika melatih ulang dengan dataset baru, periksa kembali angka di halaman Tentang.
