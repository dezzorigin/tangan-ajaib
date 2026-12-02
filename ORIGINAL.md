# Asal-usul & catatan porting

## Asli

- **Sumber:** [`hand_effects.py`](https://gavin-ui.github.io/trend-tiktok/hand_effects.py) oleh **gavin-ui**
- **Stack asli:** Python + OpenCV + MediaPipe (desktop, webcam laptop/Windows)
- **Lisensi asli:** tidak dinyatakan di file sumber — porting ini mencantumkan kredit eksplisit di README & halaman web, dan tidak mengklaim karya aslinya.

## Yang dipertahankan (setia ke aslinya)

- **Pemetaan gestur → efek**: jempol bawah = Hujan + Petir, love (jempol+telunjuk) = spam love, metal = Disko + Laser, hati 2 tangan = love raksasa.
- **Rumus deteksi gestur** (jarak antar-landmark relatif terhadap ukuran tangan): `fingers_up`, `is_thumb_down`, `is_finger_heart`, `is_rock`, `two_hand_heart` — di-port 1:1 ke `gestures.js`, lengkap dengan unit test.
- **Parameter efek**: `HOLD_TIME` 0,10 dtk, hati spawn tiap 2 frame, maks 70 partikel, power 2 tangan = efek lebih heboh, palet hati pastel, kurva hati parametrik, petir jagged + kilatan, laser dari pemancar atas, strobo, kilau.
- **Mode cermin** dan teks bantuan yang sama.

## Yang berubah (karena web)

- **MediaPipe klasik → MediaPipe Tasks Vision**: `HandLandmarker` + `ImageSegmenter` (model selfie) via CDN, bukan `mp.solutions` Python. Hasilnya setara; segmentasi badan hanya dihitung saat disko aktif (sama seperti aslinya).
- **Kamera**: `getUserMedia` + pilih kamera (bukan menu pilih kamera OpenCV + backend MSMF/DSHOW). Resolusi mengikuti kamera.
- **Tanpa OpenCV**: semua efek digambar ulang dengan Canvas 2D (path hati, garis petir, sorot lampu, laser, komposit mask).
- **Baru di web**: Mode Simulasi (tangan sintetis ikut mouse, tanpa kamera), tombol coba efek, foto PNG, rekam video WebM, layar penuh, HUD (FPS/jumlah tangan/efek aktif), pintasan keyboard.
- **Struktur file**: `index.html` + `styles.css` + `app.js` + `gestures.js` (matematika murni, bisa di-test Node) — tanpa build step, deploy sebagai situs statis.

## Verifikasi porting

- `node --test test/gestures.test.mjs` — 8 tes: semua gestur terdeteksi dari pose sintetis, hati 2 tangan, negatif (tangan berjauhan bukan hati), dan ketahanan terhadap tangan miring.
- Live: https://tangan-ajaib.pages.dev
