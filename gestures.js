/**
 * gestures.js — Matematika deteksi gestur TanganAjaib.
 *
 * Murni (tanpa DOM) — dipakai app.js di browser DAN test node.
 * Port langsung dari hand_effects.py (gavin-ui):
 * https://gavin-ui.github.io/trend-tiktok/hand_effects.py
 *
 * Koordinat: landmark ternormalisasi {x, y}, y membesar ke bawah,
 * dalam ruang CERMIN (x sudah dibalik supaya cocok dengan video mirror).
 */

export const TIPS = [4, 8, 12, 16, 20];
export const PIPS = [2, 6, 10, 14, 18];
export const FINGER_NAMES = ["Jempol", "Telunjuk", "Tengah", "Manis", "Kelingking"];

/** Koneksi kerangka tangan MediaPipe (21 landmark). */
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function handSize(lm) {
  return dist(lm[0], lm[9]) + 1e-6;
}

// Sendi tiap jari (selain jempol): [pangkal, ruas tengah, ujung].
const FINGER_JOINTS = [null, [5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];
// Jari terhitung tegak kalau sudut di ruas tengah di atas nilai ini.
// Jari lurus penuh sekitar 180 derajat. Jari setengah menekuk sekitar
// 90-130 derajat. Ambang 140 membedakan keduanya.
export const EXTENDED_ANGLE_DEG = 140;

/** Sudut di ruas tengah jari (derajat). 180 = lurus, kecil = menekuk. */
export function fingerAngle(lm, i) {
  const [mcp, pip, tip] = FINGER_JOINTS[i];
  const v1x = lm[mcp].x - lm[pip].x;
  const v1y = lm[mcp].y - lm[pip].y;
  const v2x = lm[tip].x - lm[pip].x;
  const v2y = lm[tip].y - lm[pip].y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 < 1e-9 || n2 < 1e-9) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * List 5 boolean: [jempol, telunjuk, tengah, manis, kelingking].
 * Jari 1-4 diuji dari sudut sendi, bukan jarak ke pergelangan: uji jarak
 * gagal pada jari yang hanya setengah menekuk (ujungnya masih lebih jauh
 * dari pergelangan daripada ruas tengahnya), dan itu posisi metal yang
 * paling umum. Jempol tetap diuji dari jarak ke pangkal kelingking
 * karena anatominya beda.
 */
export function fingersUp(lm) {
  const up = [dist(lm[4], lm[17]) > dist(lm[3], lm[17])];
  for (let i = 1; i < 5; i++) {
    up.push(fingerAngle(lm, i) > EXTENDED_ANGLE_DEG);
  }
  return up;
}

/** Jempol ke bawah, 4 jari lain menekuk, jempol tidak menempel telunjuk. */
export function isThumbDown(lm, up) {
  const size = handSize(lm);
  const othersFolded = !up.slice(1).some(Boolean);
  const pointingDown = lm[4].y > lm[3].y && lm[3].y > lm[2].y;
  const belowKnuckle = lm[4].y > lm[5].y + 0.35 * size;
  const vertical = Math.abs(lm[4].y - lm[2].y) > 1.0 * Math.abs(lm[4].x - lm[2].x);
  const notTouchingIndex = dist(lm[4], lm[8]) > 0.5 * size;
  return othersFolded && pointingDown && belowKnuckle && vertical && notTouchingIndex;
}

/** Jempol & telunjuk saling menyentuh, 3 jari lain menekuk. */
export function isFingerHeart(lm, up) {
  const close = dist(lm[4], lm[8]) < 0.45 * handSize(lm);
  return close && !(up[2] || up[3] || up[4]);
}

/** Metal/rock: telunjuk + kelingking tegak, tengah + manis menekuk. */
export function isRock(lm, up) {
  return up[1] && up[4] && !up[2] && !up[3];
}

/** Peace: telunjuk + tengah tegak, manis + kelingking menekuk. */
export function isPeace(lm, up) {
  return up[1] && up[2] && !up[3] && !up[4];
}

/** OK: jempol & telunjuk bersentuhan membentuk lingkaran, 3 jari lain tegak. */
export function isOk(lm, up) {
  const close = dist(lm[4], lm[8]) < 0.45 * handSize(lm);
  return close && up[1] && up[2] && up[3] && up[4];
}

/** Telapak terbuka: kelima jari tegak. */
export function isOpenPalm(lm, up) {
  return up.every(Boolean);
}

/**
 * Klasifikasi satu tangan → nama efek:
 * 'sparkle' | 'love' | 'rain' | 'disco' | 'bubbles' | 'fireworks' | ''.
 * Urutan prioritas: OK > love > jempol bawah > metal > peace > telapak.
 * OK dicek sebelum love karena keduanya sama-sama menyentuhkan jempol
 * dan telunjuk; yang membedakan adalah 3 jari lainnya.
 */
export function classifyHand(lm) {
  const up = fingersUp(lm);
  if (isOk(lm, up)) return { up, gesture: "sparkle" };
  if (isFingerHeart(lm, up)) return { up, gesture: "love" };
  if (isThumbDown(lm, up)) return { up, gesture: "rain" };
  if (isRock(lm, up)) return { up, gesture: "disco" };
  if (isPeace(lm, up)) return { up, gesture: "bubbles" };
  if (isOpenPalm(lm, up)) return { up, gesture: "fireworks" };
  return { up, gesture: "" };
}

/**
 * Dua tangan membentuk hati: ujung jempol & telunjuk saling bertemu.
 * @param {Array<Array<{x:number,y:number}>>} hands - daftar landmark tangan.
 * @returns {{x:number,y:number}|null} titik tengah hati, atau null.
 */
export function twoHandHeart(hands) {
  if (hands.length < 2) return null;
  const a = hands[0];
  const b = hands[1];
  const ref = (handSize(a) + handSize(b)) / 2;
  if (dist(a[4], b[4]) < 0.8 * ref && dist(a[8], b[8]) < 0.8 * ref) {
    return {
      x: (a[4].x + b[4].x + a[8].x + b[8].x) / 4,
      y: (a[4].y + b[4].y + a[8].y + b[8].y) / 4,
    };
  }
  return null;
}

// ---------------------------------------------------------- pose sintetis ---
// Dipakai Mode Simulasi (tanpa kamera) dan unit test. Pose dibangun dalam
// frame lokal (a = sepanjang jari, b = menyamping), lalu diputar (tilt) dan
// diskalakan ke koordinat ternormalisasi. a>0 = ke arah ujung jari.

function localPose(kind) {
  // [a, b] untuk 21 landmark: 0 pergelangan, 1-4 jempol, 5-8 telunjuk,
  // 9-12 tengah, 13-16 manis, 17-20 kelingking.
  const open = [
    [0, 0],
    [0.05, -0.035], [0.10, -0.06], [0.14, -0.085], [0.18, -0.105],
    [0.10, -0.02], [0.16, -0.02], [0.215, -0.02], [0.27, -0.02],
    [0.105, 0], [0.175, 0], [0.235, 0], [0.295, 0],
    [0.10, 0.02], [0.165, 0.02], [0.22, 0.02], [0.275, 0.02],
    [0.095, 0.045], [0.15, 0.045], [0.20, 0.045], [0.245, 0.045],
  ];
  // Jari menekuk: ujung lebih dekat ke pergelangan daripada ruas tengah.
  // Ruas tengah diletakkan sedikit di luar pangkal supaya sudut sendinya
  // terhitung (bukan nol): jari menekuk penuh bersudut dekat 0 derajat.
  const folded = {
    6: [0.12, -0.02], 7: [0.09, -0.02], 8: [0.05, -0.02],
    10: [0.125, 0], 11: [0.095, 0], 12: [0.05, 0],
    14: [0.12, 0.02], 15: [0.09, 0.02], 16: [0.045, 0.02],
    18: [0.115, 0.045], 19: [0.085, 0.045], 20: [0.04, 0.045],
  };
  const pose = open.map((p) => [...p]);
  if (kind === "open") return pose;
  if (kind === "love") {
    Object.assign(pose, folded, {
      // jempol & telunjuk saling menyentuh
      2: [0.13, -0.06], 3: [0.19, -0.045], 4: [0.24, -0.03],
    });
    // telunjuk tetap tegak (ujung dekat jempol), tengah/manis/kelingking menekuk
    pose[6] = [0.16, -0.02]; pose[7] = [0.215, -0.02]; pose[8] = [0.27, -0.02];
    return pose;
  }
  if (kind === "thumbdown") {
    Object.assign(pose, folded, {
      // jempol mengarah ke bawah (-a)
      2: [0.02, -0.05], 3: [-0.04, -0.05], 4: [-0.10, -0.05],
    });
    return pose;
  }
  if (kind === "rock") {
    Object.assign(pose, folded, {
      // jempol diselipkan, telunjuk + kelingking tegak
      2: [0.07, -0.07], 3: [0.09, -0.085], 4: [0.10, -0.09],
    });
    pose[6] = [0.16, -0.02]; pose[7] = [0.215, -0.02]; pose[8] = [0.27, -0.02];
    pose[18] = [0.15, 0.045]; pose[19] = [0.20, 0.045]; pose[20] = [0.245, 0.045];
    return pose;
  }
  if (kind === "rockloose") {
    // Metal yang biasa gagal: tengah + manis hanya setengah menekuk
    // (ujungnya masih lebih jauh dari pergelangan daripada ruas tengahnya,
    // jadi uji jarak lama membacanya tegak). Sudut sendinya ~100 derajat.
    Object.assign(pose, folded, {
      2: [0.07, -0.07], 3: [0.09, -0.085], 4: [0.10, -0.09],
    });
    pose[6] = [0.16, -0.02]; pose[7] = [0.215, -0.02]; pose[8] = [0.27, -0.02];
    pose[10] = [0.175, 0]; pose[11] = [0.19, 0.03]; pose[12] = [0.185, 0.06];
    pose[14] = [0.165, 0.02]; pose[15] = [0.18, 0.05]; pose[16] = [0.175, 0.08];
    pose[18] = [0.15, 0.045]; pose[19] = [0.20, 0.045]; pose[20] = [0.245, 0.045];
    return pose;
  }
  if (kind === "rockweakpinky") {
    // Metal dengan kelingking yang kurang tegak (sudut sendi ~167 derajat).
    Object.assign(pose, folded, {
      2: [0.07, -0.07], 3: [0.09, -0.085], 4: [0.10, -0.09],
    });
    pose[6] = [0.16, -0.02]; pose[7] = [0.215, -0.02]; pose[8] = [0.27, -0.02];
    pose[18] = [0.15, 0.045]; pose[19] = [0.195, 0.05]; pose[20] = [0.235, 0.065];
    return pose;
  }
  if (kind === "peace") {
    // Telunjuk + tengah tegak, manis + kelingking menekuk, jempol diselipkan.
    Object.assign(pose, folded, {
      2: [0.07, -0.06], 3: [0.10, -0.075], 4: [0.12, -0.085],
    });
    pose[6] = [0.16, -0.02]; pose[7] = [0.215, -0.02]; pose[8] = [0.27, -0.02];
    pose[10] = [0.175, 0]; pose[11] = [0.235, 0]; pose[12] = [0.295, 0];
    return pose;
  }
  if (kind === "ok") {
    // Jempol & telunjuk bersentuhan, 3 jari lain tegak.
    Object.assign(pose, folded, {
      2: [0.13, -0.06], 3: [0.19, -0.045], 4: [0.24, -0.03],
    });
    pose[6] = [0.16, -0.02]; pose[7] = [0.215, -0.02]; pose[8] = [0.27, -0.02];
    pose[10] = [0.175, 0]; pose[11] = [0.235, 0]; pose[12] = [0.295, 0];
    pose[14] = [0.165, 0.02]; pose[15] = [0.22, 0.02]; pose[16] = [0.275, 0.02];
    pose[18] = [0.15, 0.045]; pose[19] = [0.20, 0.045]; pose[20] = [0.245, 0.045];
    return pose;
  }
  throw new Error(`pose tidak dikenal: ${kind}`);
}

/**
 * Bangun 21 landmark sintetis.
 * @param {string} kind 'open' | 'love' | 'thumbdown' | 'rock' | 'rockloose' | 'rockweakpinky' | 'peace' | 'ok'
 * @param {number} cx, cy posisi pergelangan (ternormalisasi 0..1)
 * @param {number} s skala (1 ≈ tangan setinggi ~30% layar)
 * @param {number} tiltDeg putaran jari dari vertikal (positif = condong kanan)
 * @param {boolean} mirror cerminkan kiri-kanan (untuk tangan kedua)
 */
export function makePose(kind, cx, cy, s = 1, tiltDeg = 0, mirror = false) {
  const phi = (tiltDeg * Math.PI) / 180;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  return localPose(kind).map(([a, b]) => {
    const bb = mirror ? -b : b;
    return {
      x: cx + s * (a * sin + bb * cos),
      y: cy + s * (-a * cos + bb * sin),
    };
  });
}

/**
 * Dua tangan membentuk hati di sekitar titik (cx, cy).
 * @returns {[Array, Array]} dua set landmark.
 */
export function makeTwoHandHeart(cx, cy, s = 1) {
  const a = makePose("love", cx - 0.14 * s, cy + 0.10 * s, s, 35, false);
  const b = makePose("love", cx + 0.14 * s, cy + 0.10 * s, s, -35, true);
  return [a, b];
}
