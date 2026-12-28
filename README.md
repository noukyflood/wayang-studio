# Wayang Studio

Software animasi 2D untuk Windows. Jalan tanpa internet, semua file tersimpan di laptop.

**Buka aplikasi:** `release\Wayang Studio-win32-x64\Wayang Studio.exe`
Kalau mau dipindah, pindahkan satu folder `Wayang Studio-win32-x64` utuh. Windows mungkin menampilkan peringatan saat pertama dibuka di laptop lain, karena aplikasinya belum ditandatangani.

**Lokasi project:** `Documents\Wayang Studio\<judul>`. Untuk backup, salin folder itu. Project tersimpan otomatis.

## Alur kerja

1. **Buat project.** Isi judul, bentuk (16:9, 9:16, 1:1), dan fps.
2. **Audio.** Klik `+ MP3 / WAV`. Panjang adegan mengikuti audio.
3. **Background.** Klik `+ Gambar`.
4. **Tokoh.** Klik `+ Tokoh`: pakai tokoh bawaan, atau buat wayang dari gambar sendiri.
5. **Lipsync.** Klik audio di timeline, pilih tokohnya, tempel naskahnya, lalu `Buat lipsync`. Tulis naskah persis seperti yang diucapkan. Tanpa naskah juga bisa, tapi bentuk bibirnya kurang tepat.
   Kalau satu audio berisi beberapa tokoh, tulis namanya di awal baris (lihat Dialog beberapa tokoh).
6. **Gerakkan.** Pasang gerakan siap pakai dari panel `Gerakan`, lalu rapikan dengan menarik titik di badan tokoh. Keyframe dibuat otomatis.
7. **Potong jadi adegan.** Taruh playhead di titik pergantian shot, lalu tekan `S`.
8. **Suasana dan subtitle.** Klik `Suasana` atau `Subtitle` di timeline.
9. **Export MP4.** Semua adegan jadi satu video.

## Adegan

Deretan adegan ada di atas timeline. Klik untuk membuka, geser untuk mengubah urutan.

- **Potong di sini (S)** membagi adegan jadi dua. Gerakan, suara, dan naskahnya ikut terbagi dan tetap bersambung.
- **+ Adegan > Lanjutan** membuat adegan baru dengan latar, tokoh, dan posisi terakhir yang sama. **Salinan** membawa semua gerakannya juga. **Kosong** mulai dari awal.
- **Adegan / Semua** menentukan pemutaran berhenti di akhir adegan atau lanjut ke adegan berikutnya.
- Nama dan panjang adegan diatur di panel kanan saat tidak ada yang dipilih.
- Tarik ujung rekaman di timeline untuk memangkasnya.

Cara tercepat untuk rekaman panjang: masukkan audionya, buat lipsync, potong per shot, baru atur kamera dan gerakan tiap adegan. Batas lipsync dengan naskah sekitar 5 menit sekali proses. Untuk rekaman yang lebih panjang, potong dulu, lalu tempel naskah per adegan.

## Dialog beberapa tokoh

Masukkan semua tokohnya ke adegan, lalu tulis naskah seperti ini:

```
Bima: Kamu dengar itu?
Sari: Jangan dibuka pintunya.
Narator: Malam itu, tidak ada yang tidur.
```

Tiap tokoh hanya bicara di barisnya sendiri. Nama harus sama dengan nama tokoh di adegan. Nama lain, misalnya Narator, dianggap suara luar.

## Gerakan siap pakai

Pilih tokohnya, taruh playhead di titik mulai, lalu klik gerakannya di panel `Gerakan`. Playhead pindah ke akhir gerakan, jadi gerakan berikutnya bisa langsung disambung: jalan, duduk, bicara.

- **Pindah:** jalan, mengendap, lari. Pilih arahnya. Mendekat dan menjauh mengubah ukuran tokoh, dan memakai sudut depan atau belakang.
- **Badan, Tangan, Kepala, Reaksi:** duduk, jongkok, menunjuk, menelepon, mengangguk, terlonjak, gemetar, jatuh, dan lainnya. Gerakan tangan dan kepala bisa dipasang sambil duduk.
- Tandai Awal dan Akhir (`I` dan `O`) kalau gerakan yang berulang harus mengisi bagian tertentu.
- `Berdiri biasa` di bagian Badan mengembalikan tokoh yang duduk atau jatuh.
- **Buatan sendiri:** tandai bagian yang gerakannya sudah bagus, beri nama, lalu simpan. Bisa dipakai tokoh lain dan project lain.

Hasilnya keyframe biasa, jadi tetap bisa diubah satu per satu. Gerakan baru mengganti keyframe pose yang sudah ada di bagian itu.

## Suasana

Klik `Suasana` di timeline. Ada enam paket siap pakai, atau tambah satu per satu: malam, senter, lampu, lampu berkedip, petir, hujan, kabut, debu, tepi gelap, dan butiran film.

- **Senter** mengikuti arah tangan yang memegangnya. Klik `Angkat lengannya` supaya lengan terangkat selama senter menyala, juga sambil jalan.
- **Lampu** bisa ditarik di panggung ke posisi lampu, bulan, atau lilin.
- Tiap efek punya balok di timeline. Geser untuk memindah waktunya, tarik ujungnya untuk mengubah lamanya.
- `Pasang di semua adegan` menyebarkan satu efek ke seluruh film.
- Kalau panggung terlalu gelap untuk mengatur pose, klik `Suasana tampil` di kanan atas panggung untuk menyembunyikannya sebentar. Hasil export tetap memakai efeknya.

Efeknya gambar saja. Suara hujan dan petir dimasukkan sendiri sebagai audio.

## Subtitle

1. Klik rekaman di timeline dan isi teks dialognya.
2. Klik `Buat subtitle`. Waktunya mengikuti suara, ejaannya mengikuti naskah, dan nama tokoh tidak ikut tampil.
3. Betulkan teks atau waktunya dengan mengklik baloknya di timeline.

Untuk film dengan banyak adegan, buka panel `Subtitle` lalu klik `Semua adegan`. Ukuran, posisi, huruf, dan warna berlaku untuk seluruh film. `Buat dari naskah` mengganti subtitle di bagian rekaman itu, jadi koreksi manual dikerjakan paling akhir.

Saat export, subtitle bisa ditempel di gambar, disimpan sebagai file `.srt` untuk YouTube, atau dua-duanya.

## Emosi

Pilih tokohnya, lalu klik wajahnya atau tekan `1` sampai `9` dan `0`. Tombol angka juga bisa ditekan sambil suara diputar, jadi emosi bisa dipasang sambil mendengarkan.

## Kamera

Pilih `Kamera` di timeline.

- **Bidikan:** seluruh latar, semua tokoh, seluruh badan, setengah badan, atau close-up. `Langsung pindah` untuk ganti bidikan seketika, `Bergerak halus` untuk bergerak dari keyframe sebelumnya.
- **Gerak kamera:** mendekat, menjauh, geser, atau hentakan. Dipasang dari playhead sampai akhir adegan, atau di bagian yang ditandai.
- **Manual:** geser panggung untuk memindah, scroll untuk zoom.

## Membuat wayang dari gambar AI

Di layar pembuat wayang ada tombol `Prompt untuk AI generator`. Salin prompt itu dan ganti ciri tokohnya. Paling enak satu gambar berisi 4 sudut sekaligus: depan, 3/4, samping, belakang.

Supaya potongannya rapi:

- latar polos, garis tepi tebal dan tertutup
- lengan terbuka menjauhi badan, kaki sedikit renggang
- sudut 3/4 dan samping menghadap ke kanan (kalau terbalik, klik `Balik kiri-kanan`)

Langkahnya untuk tiap sudut:

1. **Gambar.** Latar dihapus otomatis. Kalau ada yang tertinggal, misalnya di antara kaki, klik `Buang sisa latar` lalu klik areanya.
2. **Sendi.** Titik ditebak otomatis. Geser yang kurang pas.
3. **Potongan.** Rapikan dengan kuas kalau perlu.
4. **Wajah.** Mata dan mulut di gambar ditutup, lalu diganti wajah yang bisa berekspresi.
5. **Tes gerak**, lalu `Simpan sudut`.

## Titik kendali di panggung

| Titik | Fungsi |
| --- | --- |
| Oranye | Tarik tangan atau kaki, siku dan lutut ikut menekuk |
| Biru | Pinggul: jongkok atau condong, kaki tetap menapak (tahan Shift supaya kaki ikut) |
| Putih | Putar satu bagian |

## Pintasan

| Tombol | Fungsi |
| --- | --- |
| Spasi | Putar atau berhenti |
| ← → | Pindah 1 frame (Shift: 10 frame) |
| Page Up / Page Down | Keyframe sebelumnya / berikutnya |
| S | Potong adegan di playhead |
| 1–9, 0 | Emosi tokoh terpilih |
| K | Tambah keyframe di frame ini |
| I / O | Tandai awal / akhir bagian |
| Ctrl+C / Ctrl+V | Salin / tempel keyframe atau tokoh, juga ke adegan lain |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Delete | Hapus yang dipilih |
| Ctrl+scroll di timeline | Perbesar atau perkecil timeline |

## Untuk pengembangan

Kebutuhan: Windows, Node.js, dan FFmpeg yang bisa dipanggil dari terminal (`ffmpeg -version`). FFmpeg tidak disertakan di repo karena ukurannya, dan disalin otomatis ke `vendor` saat `npm run package`. File `.exe` juga tidak ada di repo, jadi dibuat sendiri dengan perintah di bawah.

- `npm install` sekali di awal
- `npm start` menjalankan dari kode
- `npm test` dan `npm run typecheck` untuk pemeriksaan cepat
- `npm run package` membuat ulang folder `release`

Alat bawaan: FFmpeg (GPL) dan Rhubarb Lip Sync (MIT). Lisensinya ada di `vendor`.
