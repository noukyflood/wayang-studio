# Wayang Studio

Software animasi 2D untuk Windows. Masukkan rekaman dialog dan gambar, gerakkan tokohnya seperti wayang, lalu export jadi MP4. Aplikasinya jalan tanpa internet dan semua file tersimpan di laptop.

![Cuplikan film yang dibuat dan diexport dengan Wayang Studio](docs/gambar/cuplikan.gif)

![Layar utama: bahan di kiri, panggung di tengah, pengaturan di kanan, timeline di bawah](docs/gambar/editor.png)

**Isi halaman ini:** [Install](#install) · [Pakai di laptop lain](#pakai-di-laptop-lain) · [Mulai cepat](#mulai-cepat) · [Alur kerja](#alur-kerja) · [Emosi](#emosi) · [Membuat wayang](#membuat-wayang-dari-gambar-ai) · [Ekspresi dari gambar](#ekspresi-dari-gambar-sendiri) · [Pintasan](#pintasan) · [Kalau ada masalah](#kalau-ada-masalah)

## Install

Repo ini berisi kode sumbernya, jadi file `.exe` dibuat sendiri satu kali. Internet hanya dibutuhkan saat install.

**Kebutuhan:** Windows 10 atau 11 64-bit, dan ruang kosong sekitar 2 GB.

**1. Pasang tiga alat ini.** Buka PowerShell, lalu jalankan satu per satu. Lewati yang sudah ada.

```powershell
winget install --id Git.Git -e
```

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

```powershell
winget install --id Gyan.FFmpeg -e
```

Tutup PowerShell, lalu buka lagi supaya alat yang baru dipasang terbaca. Node.js minimal versi 22.12.

**2. Ambil kodenya dan buat aplikasinya.**

```powershell
git clone https://github.com/noukyflood/wayang-studio.git
cd wayang-studio
npm.cmd install
npm.cmd run package
```

**3. Buka aplikasinya** di folder `release\Wayang Studio-win32-x64`, file `Wayang Studio.exe`. Klik kanan file itu untuk membuat shortcut ke desktop.

**Memperbarui ke versi terbaru:** tutup aplikasinya, lalu jalankan ini di folder `wayang-studio`. Project yang sudah dibuat tidak ikut berubah.

```powershell
git pull
npm.cmd install
npm.cmd run package
```

## Pakai di laptop lain

Laptop kedua **tidak perlu** Git, Node.js, FFmpeg, atau internet. Semuanya sudah ada di dalam folder aplikasi.

### Memindahkan aplikasinya

1. Di laptop pertama, klik kanan folder `Wayang Studio-win32-x64`, lalu buat ZIP. Ukurannya sekitar 320 MB, dan 660 MB setelah diekstrak.
2. Pindahkan lewat flashdisk, hard disk, atau Google Drive.
3. Di laptop kedua, **ekstrak dulu** ke folder biasa, misalnya `D:\Wayang Studio`. Jangan dibuka langsung dari dalam ZIP.
4. Buka `Wayang Studio.exe`.

Pindahkan foldernya utuh. File `.exe` tidak bisa jalan sendirian. Saat pertama dibuka, Windows mungkin menampilkan "Windows protected your PC" karena aplikasinya belum ditandatangani. Kalau foldernya memang dari laptop lu sendiri, klik `More info`, lalu `Run anyway`.

### Memindahkan project

Tiap project adalah satu folder di `Documents\Wayang Studio\<judul>`, lengkap dengan audio, gambar, dan tokohnya.

1. Tutup project di laptop pertama, lalu salin foldernya.
2. Taruh di laptop kedua, paling rapi di `Documents\Wayang Studio`.
3. Di layar awal, klik `Buka folder lain`, lalu pilih folder project itu.

Jangan mengedit project yang sama di dua laptop bersamaan, karena perubahannya tidak digabung. Untuk backup, cukup salin folder project.

Gerakan buatan sendiri disimpan terpisah. Kalau mau ikut dibawa, tutup aplikasinya, lalu salin `%APPDATA%\Wayang Studio\gerakan.json` ke lokasi yang sama di laptop kedua. File ini menggantikan gerakan buatan sendiri yang sudah ada di sana.

## Mulai cepat

![Layar awal untuk membuat atau membuka project](docs/gambar/beranda.png)

Coba ini dulu untuk mengenal aplikasinya, sekitar 5 menit:

1. Isi judul, lalu klik `Buat project`.
2. Klik `+ MP3 / WAV` dan pilih rekaman suara pendek.
3. Klik `+ Gambar` di Background dan pilih gambar latar.
4. Klik `+ Tokoh`, lalu pilih `Bima`. Tarik tokohnya ke posisi yang pas.
5. Klik rekaman di timeline, tempel naskahnya, lalu klik `Buat lipsync`.
6. Klik Bima, lalu pilih gerakan di panel `Gerakan` dan wajah di panel `Emosi`.
7. Tekan Spasi untuk melihat hasilnya, lalu klik `Export MP4`.

Project tersimpan otomatis selama dikerjakan.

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

![Lipsync dua tokoh dari satu rekaman](docs/gambar/lipsync.png)

Tiap tokoh hanya bicara di barisnya sendiri. Nama harus sama dengan nama tokoh di adegan. Nama lain, misalnya Narator, dianggap suara luar.

## Gerakan siap pakai

![Memasang gerakan bicara dari panel Gerakan](docs/gambar/gerakan.png)

Pilih tokohnya, taruh playhead di titik mulai, lalu klik gerakannya di panel `Gerakan`. Playhead pindah ke akhir gerakan, jadi gerakan berikutnya bisa langsung disambung: jalan, duduk, bicara.

- **Pindah:** jalan, mengendap, lari, merangkak. Pilih arahnya. Mendekat dan menjauh mengubah ukuran tokoh, dan memakai sudut depan atau belakang.
- **Duduk:** di kursi, bersila, cangkruk, selonjor, peluk lutut, bersimpuh, jongkok.
- **Tidur:** telentang, miring, tengkurap, ketiduran sambil duduk, lalu bangun lagi. Matanya terpejam sendiri dan terbuka lagi waktu bangun.
- **Kendaraan:** naik motor dan dibonceng.
- **Kegiatan:** ngopi, makan, main HP, berdoa, tepuk tangan, menguap, ngulet. Bisa dipasang sambil duduk, misalnya cangkruk dulu lalu ngopi.
- **Badan, Tangan, Kepala, Reaksi:** bersandar, joget, menunjuk, menelepon, bersedekap, mengangguk, tertawa, menangis, terlonjak, gemetar, jatuh, dan lainnya. Gerakan tangan dan kepala juga bisa dipasang sambil duduk.
- Tandai Awal dan Akhir (`I` dan `O`) kalau gerakan yang berulang harus mengisi bagian tertentu.
- `Berdiri biasa` mengembalikan tokoh yang duduk, tidur, atau jatuh.
- Centang `Langsung di posisinya` kalau adegannya dimulai saat tokoh sudah duduk, tidur, atau di atas motor.
- **Buatan sendiri:** tandai bagian yang gerakannya sudah bagus, beri nama, lalu simpan. Bisa dipakai tokoh lain dan project lain.

Hasilnya keyframe biasa, jadi tetap bisa diubah satu per satu. Gerakan baru mengganti keyframe pose yang sudah ada di bagian itu.

### Motor, kursi, dan benda lain

![Bima cangkruk sambil ngopi, Sari duduk di kursi](docs/gambar/gerakan-duduk.png)

Kursi, bangku, kasur, motor, gelas, HP, dan piring ikut terpasang bersama gerakannya. Kalau tidak perlu, matikan centangnya di panel `Gerakan`.

**Pakai gambar sendiri.** Klik bendanya di timeline, lalu klik `Ganti gambar`. Letak dan gerakannya tetap, dan gerakan berikutnya memakai gambar itu juga. Gambar motor harus tampak samping. Kalau hadapnya terbalik, centang `Balik kiri-kanan`. Roda yang berputar hanya ada di motor bawaan.

**Naik motor**

![Boncengan naik motor](docs/gambar/gerakan-motor.png)

1. Taruh tokohnya di sisi layar tempat motornya datang.
2. Pilih `Kendaraan`, tentukan arah dan lamanya, lalu klik `Naik motor`.
3. Untuk boncengan, kembalikan playhead ke awal, klik tokoh kedua, lalu klik `Dibonceng`.

Dengan arah `Di tempat`, rodanya berputar tapi motornya diam. Geser background-nya ke arah sebaliknya supaya terlihat jalan.

**Tempelkan gambar apa saja ke tokoh.** Klik gambarnya, lalu pilih tokohnya di `Menempel ke tokoh`: ikut badan, tangan kanan, atau tangan kiri. Atur juga mulai dan sampai frame berapa. Contohnya payung atau tas.

![Tidur telentang di kasur](docs/gambar/gerakan-tidur.png)

## Suasana

![Berjalan dengan senter di malam hari](docs/gambar/senter.png)

![Paket suasana hujan badai](docs/gambar/badai.png)

Klik `Suasana` di timeline. Ada enam paket siap pakai, atau tambah satu per satu: malam, senter, lampu, lampu berkedip, petir, hujan, kabut, debu, tepi gelap, dan butiran film.

- **Senter** mengikuti arah tangan yang memegangnya. Klik `Angkat lengannya` supaya lengan terangkat selama senter menyala, juga sambil jalan.
- **Lampu** bisa ditarik di panggung ke posisi lampu, bulan, atau lilin.
- Tiap efek punya balok di timeline. Geser untuk memindah waktunya, tarik ujungnya untuk mengubah lamanya.
- `Pasang di semua adegan` menyebarkan satu efek ke seluruh film.
- Kalau panggung terlalu gelap untuk mengatur pose, klik `Suasana tampil` di kanan atas panggung untuk menyembunyikannya sebentar. Hasil export tetap memakai efeknya.

Efeknya gambar saja. Suara hujan dan petir dimasukkan sendiri sebagai audio.

## Subtitle

![Subtitle dengan kata yang sedang diucapkan diberi warna](docs/gambar/subtitle.png)

1. Klik rekaman di timeline dan isi teks dialognya.
2. Klik `Buat subtitle`. Waktunya mengikuti suara, ejaannya mengikuti naskah, dan nama tokoh tidak ikut tampil.
3. Betulkan teks atau waktunya dengan mengklik baloknya di timeline.

Untuk film dengan banyak adegan, buka panel `Subtitle` lalu klik `Semua adegan`. Ukuran, posisi, huruf, dan warna berlaku untuk seluruh film. `Buat dari naskah` mengganti subtitle di bagian rekaman itu, jadi koreksi manual dikerjakan paling akhir.

Saat export, subtitle bisa ditempel di gambar, disimpan sebagai file `.srt` untuk YouTube, atau dua-duanya.

![Pilihan export MP4](docs/gambar/export.png)

Untuk Shorts, Reels, dan TikTok, pilih bentuk 9:16 saat membuat project.

![Project tegak 9:16 dengan subtitle huruf besar](docs/gambar/tegak.png)

## Emosi

![Delapan belas emosi di panel Emosi](docs/gambar/emosi.png)

Pilih tokohnya, lalu klik wajahnya atau tekan `1` sampai `9` dan `0`. Tombol angka juga bisa ditekan sambil suara diputar, jadi emosi bisa dipasang sambil mendengarkan.

Mata dan mulut bisa diganti sendiri tanpa mengubah emosinya. Buka tab `Mata` atau `Mulut`, misalnya untuk wajah takut dengan gigi rapat, atau senyum dengan mata sedih. `Ikut ekspresi` mengembalikannya. Waktu tokoh bicara, bentuk mulutnya tetap mengikuti suara.

![Mengganti mulut saja, matanya tetap takut](docs/gambar/emosi-mulut.png)

## Kamera

![Bidikan setengah badan yang pelan-pelan mendekat](docs/gambar/kamera.png)

Pilih `Kamera` di timeline.

- **Bidikan:** seluruh latar, semua tokoh, seluruh badan, setengah badan, atau close-up. `Langsung pindah` untuk ganti bidikan seketika, `Bergerak halus` untuk bergerak dari keyframe sebelumnya.
- **Gerak kamera:** mendekat, menjauh, geser, atau hentakan. Dipasang dari playhead sampai akhir adegan, atau di bagian yang ditandai.
- **Manual:** geser panggung untuk memindah, scroll untuk zoom.

## Membuat wayang dari gambar AI

Klik `+ Tokoh`, isi namanya, lalu klik `Buat wayang`.

![Menambah tokoh dari gambar sendiri atau tokoh bawaan](docs/gambar/tokoh.png)

Di layar pembuat wayang ada tombol `Prompt untuk AI generator`. Salin prompt itu dan ganti ciri tokohnya. Paling enak satu gambar berisi 4 sudut sekaligus: depan, 3/4, samping, belakang.

Supaya potongannya rapi:

- latar polos, garis tepi tebal dan tertutup
- lengan terbuka menjauhi badan, kaki sedikit renggang
- sudut 3/4 dan samping menghadap ke kanan (kalau terbalik, klik `Balik kiri-kanan`)

Langkahnya untuk tiap sudut:

1. **Gambar.** Latar dihapus otomatis. Kalau ada yang tertinggal, misalnya di antara kaki, klik `Buang sisa latar` lalu klik areanya.

   ![Satu gambar berisi empat sudut tokoh](docs/gambar/wayang-1-gambar.png)

2. **Sendi.** Titik ditebak otomatis. Geser yang kurang pas.

   ![Titik sendi yang ditebak otomatis](docs/gambar/wayang-2-sendi.png)

3. **Potongan.** Rapikan dengan kuas kalau perlu.

   ![Potongan lengan atas yang terpilih](docs/gambar/wayang-3-potongan.png)

4. **Wajah.** Ada dua pilihan:
   - `Digambar aplikasi`: mata dan mulut di gambar dihapus, lalu diganti wajah yang bisa berekspresi. Gaya mata, alis, mulut, dan warnanya bisa dipilih.
   - `Dari gambar`: ekspresinya memakai gambar buatan sendiri. Lihat [Ekspresi dari gambar sendiri](#ekspresi-dari-gambar-sendiri).

   ![Memilih gaya mata, alis, dan mulut](docs/gambar/wayang-4-wajah.png)

5. **Tes gerak**, lalu `Simpan sudut`.

   ![Mencoba gerakan wayang sebelum disimpan](docs/gambar/wayang-5-tes.png)

Setelah semua sudut disimpan, tokohnya bisa dipakai seperti tokoh bawaan.

![Tokoh buatan sendiri di panggung](docs/gambar/wayang-6-panggung.png)

## Ekspresi dari gambar sendiri

Kalau punya lembar ekspresi, misalnya dari AI image generator, wajah tokohnya bisa memakai gambar itu. Satu lembar boleh berisi semuanya: badan 4 sudut, deretan kepala tiap sudut, dan kotak mulut A I U E O.

1. Buat wayang seperti di atas, lalu masukkan lembarnya di langkah **Gambar**.
2. Klik `Pasang ekspresi dari lembar ini`. Kepala dan kotak mulut dicari otomatis, dikelompokkan per sudut, lalu diberi nama sesuai urutannya.

   ![Kepala dan kotak mulut yang ditemukan di lembar](docs/gambar/wajah-1-lembar.png)

3. Cek namanya. Yang salah bisa diganti, dan yang terlewat bisa ditambah dengan menyeret kotak baru di gambarnya. Nama boleh bebas, misalnya `Kesurupan`.
4. Klik `Pasang`. Sudut lain di lembar yang sama ikut dibuat.

   ![Ekspresi dari gambar di sudut 3/4](docs/gambar/wajah-2-gambar.png)

Ukuran, letak, dan warna kulit tiap kepala disamakan dengan badannya. Mata terpejam untuk kedip dibuat otomatis. Kotak mulut dipakai untuk lipsync di sudut depan dan 3/4. Sudut samping meminjam mulut dari ekspresi yang ada.

Supaya hasilnya bagus:

- Tombol `Prompt lembar ekspresi` berisi prompt yang urutannya cocok dengan nama otomatisnya: netral, senang, tertawa, sedih, marah, kaget, takut, jijik, malu, berpikir.
- Latar polos, dan antar gambar tidak bersentuhan.
- Pakai badan yang besar. Kalau badannya kecil di lembar, hasilnya lebih buram dari wajahnya. Gambar badan boleh dari file lain, lalu ekspresinya ditambah lewat `Tambah gambar` di langkah **Wajah**.
- Pakai nama ekspresi yang sama di semua sudut, supaya emosinya tetap waktu sudutnya diganti. Kalau satu ekspresi tidak ada di sudut itu, dipakai yang paling mirip.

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

## Kalau ada masalah

| Masalah | Solusi |
| --- | --- |
| `git`, `npm`, atau `ffmpeg` tidak dikenali | Tutup PowerShell dan buka lagi. Kalau masih sama, ulangi pemasangan alatnya. |
| `npm run package` berhenti di bagian `where ffmpeg` | FFmpeg belum terpasang. Cek dengan `ffmpeg -version`. |
| `running scripts is disabled on this system` | Pakai `npm.cmd`, bukan `npm`, seperti di contoh atas. |
| `npm run package` gagal karena file sedang dipakai | Tutup Wayang Studio dulu, lalu ulangi. Atau simpan ke folder lain: `npm run package -- release/baru`. |
| Aplikasi tidak terbuka di laptop lain | Pastikan ZIP sudah diekstrak dan foldernya disalin utuh. |
| Project tidak muncul di layar awal | Klik `Buka folder lain`, lalu pilih folder yang berisi `project.json`. |
| Pesan `Mulut ... tidak terbaca` | Buka lembarnya lagi, lalu seret kotak yang lebih longgar di sekitar mulut itu. |
| Bibir kurang pas dengan suara | Tulis naskah persis seperti yang diucapkan, lalu klik `Buat lipsync` lagi. |

## Untuk pengembangan

FFmpeg tidak ada di repo karena ukurannya melewati batas GitHub. `npm run package` menyalinnya dari FFmpeg yang terpasang di laptop ke `vendor\ffmpeg`.

- `npm start` menjalankan dari kode
- `npm test` dan `npm run typecheck` untuk pemeriksaan cepat
- `npm run package` membuat ulang folder `release`

Alat bawaan: FFmpeg (GPL) dan Rhubarb Lip Sync (MIT). Lisensinya ada di `vendor`. Tokoh, latar, dan suara di gambar contoh dibuat khusus untuk halaman ini.
