# ✋ TanganAjaib

**Efek tangan viral ala TikTok — langsung di browser, tanpa install.**

Gerakkan tangan di depan kamera dan picu efeknya secara real-time:

| Gestur | Efek |
|---|---|
| 👎 Jempol bawah | 🌧 Hujan + Petir |
| 🫰 Love (jempol & telunjuk bersentuhan) | 💗 Spam hati imut |
| 🫶 Love 2 tangan (dua tangan membentuk hati) | 💗 Hujan hati raksasa |
| 🤟 Metal (telunjuk + kelingking) | 🪩 Disko + Laser |

## Coba langsung

Buka **https://tangan-ajaib.pages.dev** → klik **Nyalakan Kamera** → buat gestur di atas.

Tidak ada kamera? Klik **Coba tanpa kamera** (Mode Simulasi): gerakkan mouse di atas video dan pilih gestur — efeknya tetap jalan.

## Fitur

- **Deteksi tangan real-time** (MediaPipe Tasks Vision, max 2 tangan) — berjalan 100% di browser, video tidak pernah diunggah.
- **3 efek** yang di-port setia dari aslinya: hujan + petir (kilatan, langit menggelap), hati imut berwajah (pastel, berdenyut, sparkle), disko + laser (lampu sorot warna-warni, laser, strobo, badan tetap di depan via segmentasi).
- **Dua tangan = efek lebih heboh** (power ganda: laser lebih banyak, hujan lebih deras).
- **Rekam video (WebM)** dan **foto (PNG)** langsung dari canvas — siap posting ke TikTok.
- **Mode Simulasi** — coba tanpa kamera, cocok untuk testing & demo.
- **Pintasan keyboard**: `1` hujan · `2` love · `3` disko · `F` layar penuh · `M` cermin · `S` foto.
- **Ganti kamera**, mode cermin (selfie), tampil/sembunyi kerangka tangan & label gestur.

## Jalankan lokal

Tidak butuh build — ini situs statis. Tapi kamera butuh konteks aman (HTTPS/localhost), jadi jalankan lewat server lokal, bukan `file://`:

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

Test memakai pose sintetis yang sama dengan Mode Simulasi, jadi test ini sekaligus memverifikasi mode simulasi.

## Teknologi

- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) — Hand Landmarker + Image Segmenter (model selfie), dimuat dari CDN (jsdelivr & Google storage).
- Canvas 2D untuk semua efek. Tanpa framework, tanpa build step, tanpa server.

## Kredit

Diadaptasi dari [`hand_effects.py`](https://gavin-ui.github.io/trend-tiktok/hand_effects.py) oleh **gavin-ui** (Python + OpenCV + MediaPipe, desktop). Versi ini adalah porting ke web agar bisa dicoba siapa saja tanpa install. Detail perbedaan ada di [ORIGINAL.md](ORIGINAL.md).

## Lisensi

MIT — lihat [LICENSE](LICENSE).
