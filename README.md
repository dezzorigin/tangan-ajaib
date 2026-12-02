# TanganAjaib

**Buat efek video dengan tangan, langsung di browser, tanpa install.**

Gerakkan tangan di depan kamera dan picu efeknya:

| Gestur | Efek |
|---|---|
| Jempol bawah | Hujan + petir |
| Love (jempol dan telunjuk bersentuhan) | Spam hati |
| Hati 2 tangan (dua tangan membentuk hati) | Hujan hati raksasa |
| Metal (telunjuk dan kelingking tegak) | Disko + laser |
| Telapak (lima jari terbuka) | Kembang api |
| Peace (telunjuk dan tengah membentuk V) | Gelembung |
| OK (jempol dan telunjuk membentuk lingkaran) | Cincin |

## Coba langsung

Buka **https://tangan-ajaib.pages.dev**, klik **Nyalakan kamera**, lalu buat salah satu gestur di atas.

Tidak ada kamera? Klik **Latihan tanpa kamera**: gerakkan mouse di atas layar dan pilih gestur. Efeknya tetap jalan.

Tautan langsung ke satu gestur juga bisa: `https://tangan-ajaib.pages.dev/?pose=rock` membuka latihan dengan pose metal. Ganti `rock` dengan `open`, `love`, `thumbdown`, `twoheart`, `peace`, atau `ok`.

## Fitur

- **Deteksi tangan** (MediaPipe Tasks Vision, max 2 tangan). Berjalan 100% di browser. Video tidak pernah diunggah.
- **6 efek**: hujan + petir, spam hati, disko + laser, kembang api, gelembung, cincin. Tiga yang pertama di-port dari aslinya. Tiga sisanya tambahan versi web.
- **Dua tangan = efek lebih besar** (laser lebih banyak, hujan lebih deras).
- **Nama efek tampil besar** di layar saat gestur dikenali, plus bunyi pendek. Bunyi bisa dimatikan.
- **Rekam video (WebM)** dan **foto (PNG)** langsung dari layar. Siap posting ke TikTok.
- **Latihan tanpa kamera**. Cocok untuk mencoba dan demo.
- **Pintasan keyboard**: `1` hujan · `2` love · `3` disko · `4` kembang api · `5` gelembung · `6` cincin · `F` layar penuh · `M` cermin · `S` foto.
- **Ganti kamera**, cermin, tampil/sembunyi kerangka tangan dan label gestur.

## Jalankan lokal

Tidak butuh build. Ini situs statis. Kamera butuh konteks aman (HTTPS/localhost), jadi jalankan lewat server lokal, bukan `file://`:

```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

atau:

```bash
npx serve .
```

## Tes

Matematika deteksi gestur punya unit test (Node, tanpa browser):

```bash
node --test test/gestures.test.mjs
```

Test memakai pose sintetis yang sama dengan latihan, jadi test ini sekaligus memverifikasi mode latihan. Test mencakup perbaikan metal: jari tengah dan manis yang hanya setengah menekuk kini tetap terbaca sebagai metal.

## Teknologi

- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) — Hand Landmarker + Image Segmenter (model selfie), dimuat dari CDN (jsdelivr dan Google storage).
- Canvas 2D untuk semua efek. Tanpa framework, tanpa build step, tanpa server.

## Kredit

Diadaptasi dari [`hand_effects.py`](https://gavin-ui.github.io/trend-tiktok/hand_effects.py) oleh **gavin-ui** (Python + OpenCV + MediaPipe, desktop). Versi ini adalah porting ke web agar bisa dicoba siapa saja tanpa install. Detail perbedaan ada di [ORIGINAL.md](ORIGINAL.md).

## Lisensi

MIT — lihat [LICENSE](LICENSE).
