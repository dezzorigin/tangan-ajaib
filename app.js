/**
 * app.js — TanganAjaib (web)
 * Port web dari hand_effects.py (gavin-ui): deteksi tangan di browser +
 * efek hujan, hati, disko, kembang api, gelembung, dan cincin.
 *
 * Arsitektur: tidak ada build step. Model deteksi tangan dimuat dari CDN
 * secara lazy saat kamera dinyalakan; latihan jalan tanpa CDN/kamera
 * karena memakai pose sintetis dari gestures.js.
 */
import {
  dist,
  handSize,
  fingersUp,
  isThumbDown,
  isFingerHeart,
  isRock,
  twoHandHeart,
  classifyHand,
  makePose,
  makeTwoHandHeart,
  HAND_CONNECTIONS,
  FINGER_NAMES,
} from "./gestures.js";

const TASKS_VISION_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
const WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const SELFIE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite";

const HOLD_TIME = 0.10; // efek bertahan sebentar setelah gestur hilang (s)
const HEART_SPAWN_EVERY = 2;
const HEART_MAX_PARTICLES = 70;

// Kunci efek di state (counts/lastSeen/power/manualUntil).
const EFFECT_KEYS = ["rain", "heart", "disco", "fireworks", "bubbles", "sparkle"];
// Nama efek yang tampil di layar, dari nama gestur classifyHand.
const GESTURE_LABELS = {
  rain: "Hujan + petir",
  love: "Spam love",
  disco: "Disko + laser",
  fireworks: "Kembang api",
  bubbles: "Gelembung",
  sparkle: "Cincin",
};
// Nama yang sama, dari kunci hitungan efek (love dihitung sebagai heart).
const COUNT_LABELS = {
  rain: "Hujan + petir",
  heart: "Spam love",
  disco: "Disko + laser",
  fireworks: "Kembang api",
  bubbles: "Gelembung",
  sparkle: "Cincin",
};
const GESTURE_COUNT_KEY = {
  rain: "rain",
  love: "heart",
  disco: "disco",
  fireworks: "fireworks",
  bubbles: "bubbles",
  sparkle: "sparkle",
};

// Palet hati pastel (dikonversi BGR -> RGB dari aslinya).
const PALETTE = [
  { fill: "#ffb6cb", outline: "#e6648c" },
  { fill: "#ff8cb4", outline: "#dc4678" },
  { fill: "#ffbee6", outline: "#e66eaa" },
  { fill: "#ffcdbe", outline: "#eb8778" },
  { fill: "#ffaad2", outline: "#e15a96" },
];
const HEART_DARK = "#321e3c";
const LASER_COLORS = ["#00ff00", "#ff0000", "#ffff00", "#ff00ff", "#00ffff"];

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");
const video = $("video");
const statusbar = $("statusbar");

const state = {
  mode: "idle", // idle | camera | sim
  mirror: true,
  showSkeleton: true,
  showLabels: true,
  simPose: "love",
  pointer: { x: 0.5, y: 0.55 },
  pointerActive: false,
  stream: null,
  handLandmarker: null,
  segmenter: null,
  segmenterFailed: false,
  modelsLoading: false,
  lastVideoTime: -1,
  lastDetectTs: 0,
  hands: [], // [{lm, up, gesture, side}]
  centerHeart: null,
  counts: Object.fromEntries(EFFECT_KEYS.map((k) => [k, 0])),
  lastSeen: Object.fromEntries(EFFECT_KEYS.map((k) => [k, 0])),
  power: Object.fromEntries(EFFECT_KEYS.map((k) => [k, 1])),
  manualUntil: Object.fromEntries(EFFECT_KEYS.map((k) => [k, 0])),
  spawnTick: 0,
  fps: 0,
  recording: null,
  recordChunks: [],
  lastFrameAt: 0,
  sound: true,
  lastAnnounced: "",
};

// ------------------------------------------------------------ util gambar ---
function rand(min, max) {
  return min + Math.random() * (max - min);
}
function choice(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function hueColor(hue180, lightness = 55) {
  return `hsl(${(((hue180 % 180) + 180) % 180) * 2} 100% ${lightness}%)`;
}
function heartPath(c, cx, cy, size) {
  c.beginPath();
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const x = (16 * Math.sin(t) ** 3 * size) / 16 + cx;
    const y =
      (-(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * size) / 16 + cy;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}
function drawCuteHeart(c, cx, cy, size, fill, outline, face = true) {
  if (size < 2) return;
  heartPath(c, cx, cy, size);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = Math.max(1, size / 9);
  c.strokeStyle = outline;
  c.stroke();
  // kilau di kiri atas
  c.beginPath();
  c.ellipse(cx - size * 0.5, cy - size * 0.35, Math.max(1, size * 0.2), Math.max(1, size * 0.11), -0.6, 0, Math.PI * 2);
  c.fillStyle = "rgba(255,255,255,0.9)";
  c.fill();
  if (face && size >= 15) {
    const eyeR = Math.max(1, size * 0.09);
    const ey = cy + size * 0.08;
    for (const sx of [-1, 1]) {
      c.beginPath();
      c.arc(cx + sx * size * 0.55, cy + size * 0.3, Math.max(1, size * 0.11), 0, Math.PI * 2);
      c.fillStyle = "rgba(255,150,150,0.85)";
      c.fill();
      const ex = cx + sx * size * 0.32;
      c.beginPath();
      c.arc(ex, ey, eyeR, 0, Math.PI * 2);
      c.fillStyle = HEART_DARK;
      c.fill();
      if (size >= 24) {
        c.beginPath();
        c.arc(ex - eyeR / 3, ey - eyeR / 3, Math.max(1, eyeR / 3), 0, Math.PI * 2);
        c.fillStyle = "#ffffff";
        c.fill();
      }
    }
    c.beginPath();
    c.ellipse(cx, cy + size * 0.28, Math.max(1, size * 0.1), Math.max(1, size * 0.07), 0, 0, Math.PI);
    c.lineWidth = Math.max(1, size / 18);
    c.strokeStyle = HEART_DARK;
    c.stroke();
  }
}
function drawSparkle(c, cx, cy, s, color) {
  const k = 0.28;
  c.beginPath();
  const pts = [
    [cx, cy - s], [cx + s * k, cy - s * k], [cx + s, cy],
    [cx + s * k, cy + s * k], [cx, cy + s], [cx - s * k, cy + s * k],
    [cx - s, cy], [cx - s * k, cy - s * k],
  ];
  pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

// ------------------------------------------------------------- efek: love ---
class Hearts {
  constructor() {
    this.particles = [];
  }
  spawn(cx, cy, count, scale) {
    for (let i = 0; i < count; i++) {
      const pal = choice(PALETTE);
      this.particles.push({
        kind: Math.random() < 0.7 ? "heart" : "spark",
        x: cx + rand(-60, 60) * scale,
        y: cy + rand(-60, 60) * scale,
        vx: rand(-1.2, 1.2) * scale,
        vy: rand(-4, -2) * scale,
        size: rand(8, 20) * scale,
        life: Math.floor(rand(30, 60)),
        phase: rand(0, 6.28),
        fill: pal.fill,
        outline: pal.outline,
      });
    }
  }
  updateDraw(c, bigPoints, scale, now) {
    const alive = [];
    for (const p of this.particles) {
      p.x += p.vx + Math.sin(p.phase) * 1.2 * scale;
      p.y += p.vy;
      p.phase += 0.2;
      p.life -= 1;
      if (p.life > 0) {
        const s = p.size * Math.min(1, p.life / 20);
        if (p.kind === "heart") drawCuteHeart(c, p.x, p.y, s, p.fill, p.outline);
        else {
          const twinkle = 0.6 + 0.4 * Math.sin(p.phase * 2);
          drawSparkle(c, p.x, p.y, s * 0.9 * twinkle, Math.floor(p.phase) % 2 === 0 ? "#ffffff" : "#fff096");
        }
        alive.push(p);
      }
    }
    this.particles = alive;
    for (const [bx, by] of bigPoints) {
      const pulse = 1 + 0.12 * Math.sin(now * 9);
      const size = 28 * scale * pulse;
      const cy = by - 65 * scale;
      drawCuteHeart(c, bx, cy, size, PALETTE[0].fill, PALETTE[0].outline);
      for (let k = 0; k < 2; k++) {
        const a = now * 3 + k * Math.PI;
        drawSparkle(c, bx + Math.cos(a) * 55 * scale, cy + Math.sin(a) * 45 * scale, 7 * scale, "#ffffff");
      }
    }
  }
}

// ------------------------------------------------------- efek: hujan+petir ---
class Rain {
  constructor() {
    this.drops = [];
    this.intensity = 0;
    this.nextBolt = 0;
    this.bolt = null;
    this.boltTime = -10;
    this.wasActive = false;
  }
  static jagged(x, y, steps, stepH, spread, drift = 0) {
    const pts = [[Math.round(x), Math.round(y)]];
    for (let i = 0; i < steps; i++) {
      x += Math.floor(rand(-spread, spread)) + drift;
      y += Math.floor(rand(stepH * 0.6, stepH * 1.2));
      pts.push([Math.round(x), Math.round(y)]);
    }
    return pts;
  }
  makeBolt(w, h) {
    const main = Rain.jagged(rand(w * 0.1, w * 0.9), 0, Math.floor(rand(6, 9)), h / 8, Math.max(2, w * 0.05));
    const paths = [main];
    for (let i = 0; i < 2; i++) {
      const j = Math.floor(rand(2, main.length - 2));
      const [bx, by] = main[j];
      paths.push(Rain.jagged(bx, by, Math.floor(rand(2, 4)), h / 12, Math.max(2, w * 0.04), (Math.random() < 0.5 ? -1 : 1) * Math.floor(w * 0.03)));
    }
    return paths;
  }
  updateDraw(c, w, h, active, power, now) {
    const S = w / 640;
    this.intensity += ((active ? 1 : 0) - this.intensity) * 0.12;
    if (active) {
      if (!this.wasActive) this.nextBolt = now + rand(0.3, 0.8);
      for (let i = 0; i < 12 * power; i++) {
        this.drops.push([Math.floor(rand(0, w)), -20, rand(18, 32) * S, rand(15, 35) * S]);
      }
      if (now >= this.nextBolt) {
        this.bolt = this.makeBolt(w, h);
        this.boltTime = now;
        this.nextBolt = now + rand(0.7, 2.0) / power;
      }
    }
    this.wasActive = active;
    if (this.intensity > 0.02) {
      c.fillStyle = `rgba(15,35,60,${0.45 * this.intensity})`;
      c.fillRect(0, 0, w, h);
    }
    const alive = [];
    c.strokeStyle = "rgb(160,210,255)";
    c.lineWidth = Math.max(1, 2 * S);
    c.beginPath();
    for (const d of this.drops) {
      const [x, y, speed, len] = d;
      c.moveTo(x, y);
      c.lineTo(x - 3 * S, y + len);
      d[0] -= 2 * S;
      d[1] += speed;
      if (d[1] < h + 40) alive.push(d);
    }
    c.stroke();
    this.drops = alive;
    const age = now - this.boltTime;
    if (this.bolt && age < 0.35) {
      if (age < 0.2 && !(age > 0.09 && age < 0.12)) {
        const layers = [
          { color: "rgb(40,120,200)", width: 11 },
          { color: "rgb(130,200,255)", width: 5 },
          { color: "#ffffff", width: 2 },
        ];
        for (const layer of layers) {
          for (let idx = 0; idx < this.bolt.length; idx++) {
            const k = idx === 0 ? 1 : 0.6;
            c.beginPath();
            this.bolt[idx].forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
            c.strokeStyle = layer.color;
            c.lineWidth = Math.max(1, layer.width * S * k);
            c.lineJoin = "round";
            c.stroke();
          }
        }
      }
      const flash =
        0.55 * Math.max(0, 1 - age / 0.35) + 0.25 * Math.max(0, 1 - Math.abs(age - 0.13) / 0.06);
      if (flash > 0.01) {
        c.fillStyle = `rgba(255,245,235,${flash})`;
        c.fillRect(0, 0, w, h);
      }
    }
    return this.intensity;
  }
}

// ------------------------------------------- efek: disko + laser di belakang ---
class Disco {
  constructor() {
    this.intensity = 0;
  }
  drawLasers(c, w, h, t, power, S) {
    const emitters = [[0, 0], [1, 0], [0.5, 0]];
    if (power >= 2) emitters.push([0.25, 0], [0.75, 0]);
    const cx = w / 2;
    const cy = h * 0.6;
    const len = 2 * Math.hypot(w, h);
    emitters.forEach(([ex, ey], ei) => {
      const ox = ex * w;
      const oy = ey * h;
      const color = LASER_COLORS[ei % LASER_COLORS.length];
      const base = Math.atan2(cy - oy, cx - ox);
      for (let k = 0; k < 5; k++) {
        const ang = base + (55 * Math.PI / 180) * Math.sin(t * 1.7 + k * 0.9 + ei * 1.3);
        const p1x = ox + Math.cos(ang) * len;
        const p1y = oy + Math.sin(ang) * len;
        c.beginPath();
        c.moveTo(ox, oy);
        c.lineTo(p1x, p1y);
        c.strokeStyle = color + "59"; // ~35% alpha
        c.lineWidth = Math.max(1, 7 * S);
        c.stroke();
        c.beginPath();
        c.moveTo(ox, oy);
        c.lineTo(p1x, p1y);
        c.strokeStyle = color;
        c.lineWidth = Math.max(1, 2 * S);
        c.stroke();
      }
    });
  }
  /**
   * Gambar frame disko ke `out` (canvas seukuran frame).
   * @param {HTMLCanvasElement} frameCanvas frame video (sudah mirror)
   * @param {HTMLCanvasElement|null} personCanvas badan saja (mask), atau null
   * @returns intensitas saat ini
   */
  updateDraw(out, frameCanvas, personCanvas, active, power, now) {
    const w = out.width;
    const h = out.height;
    const S = w / 640;
    this.intensity += ((active ? 1 : 0) - this.intensity) * 0.15;
    const I = this.intensity;
    if (I < 0.02) return I;
    const c = out.getContext("2d");
    const t = now;
    // latar: video digelapkan ala klub
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.drawImage(frameCanvas, 0, 0);
    c.fillStyle = "rgba(0,0,0,0.62)";
    c.fillRect(0, 0, w, h);
    // sorot lampu warna-warni
    c.globalCompositeOperation = "lighter";
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x0 = ((i + 0.5) * w) / n;
      const angle = Math.sin(t * 2.2 + i * 1.3) * 0.7;
      const x1 = x0 + Math.tan(angle) * h;
      c.beginPath();
      c.moveTo(x0 - 8 * S, 0);
      c.lineTo(x0 + 8 * S, 0);
      c.lineTo(x1 + 110 * S, h);
      c.lineTo(x1 - 110 * S, h);
      c.closePath();
      c.fillStyle = hueColor(t * 80 + i * 25, 60);
      c.globalAlpha = 0.55;
      c.fill();
    }
    for (let i = 0; i < 6; i++) {
      const gx = rand(0, w);
      const gy = rand(0, h);
      const gr = rand(25, 70) * S;
      const grad = c.createRadialGradient(gx, gy, 0, gx, gy, gr);
      grad.addColorStop(0, hueColor(rand(0, 179), 65));
      grad.addColorStop(1, "transparent");
      c.globalAlpha = 0.5;
      c.fillStyle = grad;
      c.beginPath();
      c.arc(gx, gy, gr, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    this.drawLasers(c, w, h, t, power, S);
    // strobo mengikuti ketukan
    if ((t * 3) % 1.0 < 0.1) {
      c.globalCompositeOperation = "source-over";
      c.fillStyle = "rgba(255,255,255,0.2)";
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = "lighter";
    }
    // kilauan
    c.fillStyle = "#ffffff";
    for (let i = 0; i < 20; i++) {
      c.globalAlpha = rand(0.3, 1);
      c.beginPath();
      c.arc(rand(0, w), rand(0, h), rand(1, 3), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    // badan di depan, kena cahaya warna-warni
    if (personCanvas) {
      c.drawImage(personCanvas, 0, 0);
    } else {
      c.globalAlpha = 0.18;
      c.fillStyle = hueColor(t * 60, 60);
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    return I;
  }
}

// ------------------------------------------------- efek: kembang api ------
class Fireworks {
  constructor() {
    this.rockets = [];
    this.sparks = [];
    this.nextLaunch = 0;
  }
  launch(x, y, w, h) {
    this.rockets.push({
      x: rand(w * 0.1, w * 0.9),
      y: h + 10,
      tx: x ?? rand(w * 0.2, w * 0.8),
      ty: y ?? rand(h * 0.15, h * 0.45),
      speed: rand(9, 13),
      hue: Math.floor(rand(0, 360)),
    });
  }
  explode(x, y, hue) {
    for (let i = 0; i < 28; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(1.5, 6.5);
      this.sparks.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: Math.floor(rand(35, 65)),
        hue,
        size: rand(1.5, 3.5),
      });
    }
  }
  updateDraw(c, w, h, active, points, now) {
    if (active && now >= this.nextLaunch) {
      const p = points.length ? choice(points) : null;
      this.launch(p ? p[0] : null, p ? p[1] : null, w, h);
      this.nextLaunch = now + rand(0.35, 0.8);
    }
    const aliveRockets = [];
    for (const r of this.rockets) {
      const dx = r.tx - r.x;
      const dy = r.ty - r.y;
      const d = Math.hypot(dx, dy);
      const step = Math.min(d, r.speed);
      r.x += (dx / (d || 1)) * step;
      r.y += (dy / (d || 1)) * step;
      c.beginPath();
      c.arc(r.x, r.y, 3, 0, Math.PI * 2);
      c.fillStyle = `hsl(${r.hue} 100% 70%)`;
      c.fill();
      if (d <= r.speed + 1) this.explode(r.x, r.y, r.hue);
      else aliveRockets.push(r);
    }
    this.rockets = aliveRockets;
    const aliveSparks = [];
    for (const s of this.sparks) {
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.07;
      s.vx *= 0.985;
      s.life -= 1;
      if (s.life > 0) {
        c.globalAlpha = Math.min(1, s.life / 25);
        c.beginPath();
        c.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        c.fillStyle = `hsl(${s.hue} 100% 65%)`;
        c.fill();
        aliveSparks.push(s);
      }
    }
    c.globalAlpha = 1;
    this.sparks = aliveSparks;
  }
}

// --------------------------------------------------- efek: gelembung -------
class Bubbles {
  constructor() {
    this.bubbles = [];
  }
  spawn(x, y, count) {
    for (let i = 0; i < count; i++) {
      this.bubbles.push({
        x: x + rand(-25, 25),
        y: y + rand(-10, 10),
        r: rand(8, 26),
        vy: rand(0.7, 1.8),
        wob: rand(0, Math.PI * 2),
        life: Math.floor(rand(120, 220)),
      });
    }
  }
  updateDraw(c, w, h, active, points) {
    if (active && this.bubbles.length < 60) {
      const p = points.length ? choice(points) : [rand(w * 0.2, w * 0.8), h * 0.8];
      this.spawn(p[0], p[1], 1);
    }
    const alive = [];
    for (const b of this.bubbles) {
      b.y -= b.vy;
      b.x += Math.sin(b.wob) * 0.7;
      b.wob += 0.05;
      b.life -= 1;
      if (b.life > 0 && b.y > -40) {
        c.globalAlpha = Math.min(0.75, b.life / 60);
        c.beginPath();
        c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.fillStyle = "rgba(180,230,255,0.18)";
        c.fill();
        c.strokeStyle = "rgba(255,255,255,0.8)";
        c.lineWidth = 1.5;
        c.stroke();
        c.beginPath();
        c.arc(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.25, Math.PI, Math.PI * 1.6);
        c.strokeStyle = "rgba(255,255,255,0.9)";
        c.stroke();
        alive.push(b);
      }
    }
    c.globalAlpha = 1;
    this.bubbles = alive;
  }
}

// ------------------------------------------------------ efek: cincin -------
class SparkleRing {
  constructor() {
    this.rings = [];
    this.next = 0;
  }
  updateDraw(c, active, points, now) {
    if (active && now >= this.next) {
      for (const [x, y] of points.length ? points : []) {
        this.rings.push({ x, y, r: 8, alpha: 1 });
      }
      this.next = now + 0.45;
    }
    const alive = [];
    for (const ring of this.rings) {
      ring.r += 3.4;
      ring.alpha -= 0.022;
      if (ring.alpha > 0) {
        c.globalAlpha = ring.alpha;
        c.beginPath();
        c.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        c.strokeStyle = "#ffd94d";
        c.lineWidth = 3;
        c.stroke();
        c.beginPath();
        c.arc(ring.x, ring.y, ring.r * 0.7, 0, Math.PI * 2);
        c.strokeStyle = "#ffffff";
        c.lineWidth = 1.5;
        c.stroke();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + ring.r * 0.05;
          drawSparkle(c, ring.x + Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, 5, "#fff3b0");
        }
        alive.push(ring);
      }
    }
    c.globalAlpha = 1;
    this.rings = alive;
  }
}

const hearts = new Hearts();
const rain = new Rain();
const disco = new Disco();
const fireworks = new Fireworks();
const bubbles = new Bubbles();
const sparkleRing = new SparkleRing();

// Canvases bantu (dibuat sekali, ukuran mengikuti canvas utama).
const frameCanvas = document.createElement("canvas");
const discoCanvas = document.createElement("canvas");
const personCanvas = document.createElement("canvas");
const maskCanvas = document.createElement("canvas");
const maskSmall = document.createElement("canvas");
function syncHelperSizes() {
  for (const cv of [frameCanvas, discoCanvas, personCanvas]) {
    cv.width = canvas.width;
    cv.height = canvas.height;
  }
  maskCanvas.width = canvas.width;
  maskCanvas.height = canvas.height;
  maskSmall.width = 256;
  maskSmall.height = 256;
}
syncHelperSizes();

function setStatus(msg, isError = false) {
  statusbar.textContent = msg;
  statusbar.classList.toggle("error", isError);
}

/** Efek yang paling banyak tangannya saat ini, atau "" bila tidak ada. */
function dominantGesture() {
  let best = "";
  let bestN = 0;
  for (const k of EFFECT_KEYS) {
    if (state.counts[k] > bestN) {
      best = k;
      bestN = state.counts[k];
    }
  }
  return best;
}

/** Tampilkan nama efek besar-besar di tengah layar, lalu hilangkan. */
function showBigLabel(text) {
  const el = $("bigLabel");
  el.textContent = text;
  el.classList.remove("show");
  void el.offsetWidth; // mulai ulang animasi
  el.classList.add("show");
}

// ------------------------------------------------------------- bunyi --------
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      audioCtx = null;
    }
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}

/** Bunyi pendek saat efek dikenali. Nada beda per efek. */
function chime(kind) {
  if (!state.sound || !audioCtx) return;
  const freqs = { rain: 220, heart: 523, disco: 330, fireworks: 660, bubbles: 440, sparkle: 784 };
  const f = freqs[kind] || 440;
  try {
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + 0.4);
  } catch {
    // bunyi gagal: efek visual tetap jalan
  }
}

/**
 * Gambar diagram pose tangan (kerangka) ke setiap elemen
 * [data-pose-diagram]. Diagram memakai pose sintetis yang sama dengan
 * deteksi, jadi gambarnya sama persis dengan yang dikenali.
 */
function renderHandDiagrams() {
  document.querySelectorAll("[data-pose-diagram]").forEach((el) => {
    const kind = el.dataset.poseDiagram;
    const hands = kind === "twoheart"
      ? makeTwoHandHeart(0.5, 0.55, 0.85)
      : [makePose(kind, 0.5, 0.55, 0.85)];
    const parts = [];
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const lm of hands) {
      for (const p of lm) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      for (const [a, b] of HAND_CONNECTIONS) {
        parts.push(`<line x1="${lm[a].x.toFixed(3)}" y1="${lm[a].y.toFixed(3)}" x2="${lm[b].x.toFixed(3)}" y2="${lm[b].y.toFixed(3)}"/>`);
      }
      for (const p of lm) {
        parts.push(`<circle cx="${p.x.toFixed(3)}" cy="${p.y.toFixed(3)}" r="0.012"/>`);
      }
    }
    const pad = 0.06;
    const vx = Math.max(0, minX - pad);
    const vy = Math.max(0, minY - pad);
    const vw = Math.min(1 - vx, maxX - minX + pad * 2);
    const vh = Math.min(1 - vy, maxY - minY + pad * 2);
    el.innerHTML = `<svg viewBox="${vx.toFixed(3)} ${vy.toFixed(3)} ${vw.toFixed(3)} ${vh.toFixed(3)}" role="img" aria-label="Diagram pose tangan">${parts.join("")}</svg>`;
  });
}

// ------------------------------------------------------------- model AI -----
async function ensureHandLandmarker() {
  if (state.handLandmarker) return state.handLandmarker;
  if (state.modelsLoading) return null;
  state.modelsLoading = true;
  setStatus("Menyiapkan deteksi tangan.");
  try {
    const vision = await import(TASKS_VISION_URL);
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
    // Coba GPU dulu; kalau tidak tersedia (mis. headless / perangkat
    // lama), jatuh ke CPU supaya tetap jalan.
    for (const delegate of ["GPU", "CPU"]) {
      try {
        state.handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        setStatus("Deteksi tangan siap.");
        return state.handLandmarker;
      } catch (err) {
        console.warn(`HandLandmarker delegate ${delegate} gagal:`, err.message || err);
      }
    }
    throw new Error("GPU dan CPU gagal");
  } catch (err) {
    console.error("Gagal memuat HandLandmarker:", err);
    setStatus("Deteksi tangan gagal dimuat. Periksa internet, lalu coba lagi. Latihan tanpa kamera tetap bisa dipakai.", true);
    return null;
  } finally {
    state.modelsLoading = false;
  }
}

async function ensureSegmenter(visionModule) {
  if (state.segmenter || state.segmenterFailed) return state.segmenter;
  try {
    const fileset = await visionModule.FilesetResolver.forVisionTasks(WASM_URL);
    for (const delegate of ["GPU", "CPU"]) {
      try {
        state.segmenter = await visionModule.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: SELFIE_MODEL_URL, delegate },
          runningMode: "VIDEO",
          outputCategoryMask: true,
        });
        return state.segmenter;
      } catch (err) {
        console.warn(`ImageSegmenter delegate ${delegate} gagal:`, err.message || err);
      }
    }
    throw new Error("GPU dan CPU gagal");
  } catch (err) {
    console.warn("Segmentasi badan tidak tersedia, disko pakai fallback:", err);
    state.segmenterFailed = true;
    return null;
  }
}

/** Ambil mask badan (1 = badan) ke maskCanvas, atau null bila tak tersedia. */
async function computePersonMask(visionModule, ts) {
  const seg = await ensureSegmenter(visionModule);
  if (!seg) return null;
  try {
    const res = seg.segmentForVideo(video, ts);
    const mask = res.categoryMask;
    if (!mask) return null;
    const arr = mask.getAsFloat32Array();
    const mw = mask.width;
    const mh = mask.height;
    const smallCtx = maskSmall.getContext("2d");
    const img = smallCtx.createImageData(mw, mh);
    let ones = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i] > 0.5 ? 255 : 0;
      if (v) ones++;
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    // Badan normalnya minoritas frame; kalau >50% putih, artinya mask terbalik.
    const invert = ones / arr.length > 0.5;
    if (invert) {
      for (let i = 0; i < arr.length; i++) {
        const v = img.data[i * 4] ? 0 : 255;
        img.data[i * 4] = v;
        img.data[i * 4 + 1] = v;
        img.data[i * 4 + 2] = v;
      }
    }
    smallCtx.putImageData(img, 0, 0);
    const mc = maskCanvas.getContext("2d");
    mc.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    mc.filter = "blur(3px)";
    mc.drawImage(maskSmall, 0, 0, maskCanvas.width, maskCanvas.height);
    mc.filter = "none";
    return maskCanvas;
  } catch (err) {
    console.warn("segmentForVideo gagal:", err);
    return null;
  }
}

// ----------------------------------------------------------------- kamera ---
async function listCameras() {
  const sel = $("cameraSelect");
  sel.innerHTML = "";
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter((d) => d.kind === "videoinput");
    if (!cams.length) {
      sel.innerHTML = "<option>Tidak ada kamera</option>";
      return;
    }
    cams.forEach((cam, i) => {
      const opt = document.createElement("option");
      opt.value = cam.deviceId;
      opt.textContent = cam.label || `Kamera ${i + 1}`;
      sel.appendChild(opt);
    });
  } catch {
    sel.innerHTML = "<option>Tidak bisa membaca kamera</option>";
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("Browser ini tidak mendukung kamera. Pakai latihan tanpa kamera.", true);
    return;
  }
  setStatus("Meminta izin kamera.");
  try {
    const deviceId = $("cameraSelect").value;
    const constraints = {
      video: deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    };
    stopStream();
    state.stream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = state.stream;
    await video.play();
    await listCameras();
    state.mode = "camera";
    $("startOverlay").hidden = true;
    $("hud").hidden = false;
    $("btnStopCam").disabled = false;
    setStatus("Kamera aktif. Tunjukkan tanganmu.");
    ensureAudio();
    ensureHandLandmarker();
  } catch (err) {
    console.error("getUserMedia gagal:", err);
    setStatus("Kamera tidak bisa dibuka. Periksa izin kamera atau pakai latihan tanpa kamera.", true);
  }
}

function stopStream() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  video.srcObject = null;
}

function stopCamera() {
  stopStream();
  state.mode = "idle";
  state.hands = [];
  $("startOverlay").hidden = false;
  $("hud").hidden = true;
  $("btnStopCam").disabled = true;
  setStatus("Kamera berhenti.");
}

// -------------------------------------------------------------- simulasi ----
function startSim() {
  stopStream();
  state.mode = "sim";
  state.pointerActive = true;
  $("startOverlay").hidden = true;
  $("hud").hidden = false;
  $("btnStopCam").disabled = true;
  ensureAudio();
  setStatus("Latihan tanpa kamera. Gerakkan mouse di atas layar dan pilih gestur.");
}

function simHands(now) {
  const { x, y } = state.pointer;
  if (state.simPose === "twoheart") {
    const [a, b] = makeTwoHandHeart(x, y, 0.55);
    return [
      { lm: a, up: fingersUp(a), gesture: "love", side: "Kiri" },
      { lm: b, up: fingersUp(b), gesture: "love", side: "Kanan" },
    ];
  }
  const lm = makePose(state.simPose, x, y, 0.55);
  const { up, gesture } = classifyHand(lm);
  return [{ lm, up, gesture, side: x < 0.5 ? "Kiri" : "Kanan" }];
}

// -------------------------------------------------------------- loop utama --
function drawVideoTo(c, mirror) {
  const w = canvas.width;
  const h = canvas.height;
  c.save();
  if (mirror) {
    c.translate(w, 0);
    c.scale(-1, 1);
  }
  c.drawImage(video, 0, 0, w, h);
  c.restore();
}

function drawSimBackground(c, w, h, now) {
  const grad = c.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, "#1b1035");
  grad.addColorStop(0.55, "#0b0b14");
  grad.addColorStop(1, "#0b2b3a");
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = "rgba(255,255,255,0.05)";
  c.lineWidth = 1;
  for (let x = 0; x < w; x += 60) {
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
  }
  for (let y = 0; y < h; y += 60) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
  }
  c.fillStyle = "rgba(255,255,255,0.55)";
  c.font = "600 15px system-ui, sans-serif";
  c.textAlign = "center";
  c.fillText("Latihan tanpa kamera. Gerakkan mouse untuk menggerakkan tangan.", w / 2, 28);
  c.textAlign = "left";
}

function drawSkeleton(c, hands) {
  const w = canvas.width;
  const h = canvas.height;
  for (const hand of hands) {
    const pts = hand.lm.map((p) => ({ x: p.x * w, y: p.y * h }));
    c.strokeStyle = "rgba(0,255,120,0.9)";
    c.lineWidth = Math.max(1.5, w / 640);
    for (const [a, b] of HAND_CONNECTIONS) {
      c.beginPath();
      c.moveTo(pts[a].x, pts[a].y);
      c.lineTo(pts[b].x, pts[b].y);
      c.stroke();
    }
    for (const p of pts) {
      c.beginPath();
      c.arc(p.x, p.y, Math.max(2, w / 320), 0, Math.PI * 2);
      c.fillStyle = "#00ff78";
      c.fill();
    }
    if (state.showLabels) {
      const wrist = pts[0];
      const gestureName = { love: "Love", rain: "Jempol bawah", disco: "Metal", fireworks: "Telapak", bubbles: "Peace", sparkle: "OK", "": "" }[hand.gesture];
      const names = FINGER_NAMES.filter((_, i) => hand.up[i]).join(", ");
      const S = w / 640;
      c.font = `600 ${Math.round(13 * S + 4)}px system-ui, sans-serif`;
      c.fillStyle = "#00ff78";
      let text = `${hand.side}: ${hand.up.filter(Boolean).length} jari`;
      if (gestureName) text += ` | ${gestureName}`;
      c.fillText(text, Math.max(4, wrist.x - 60 * S), wrist.y + 40 * S);
      if (names) {
        c.font = `${Math.round(11 * S + 3)}px system-ui, sans-serif`;
        c.fillStyle = "#ffff66";
        c.fillText(names, Math.max(4, wrist.x - 60 * S), wrist.y + 65 * S);
      }
    }
  }
}

function updateHud() {
  $("pillHands").textContent = `${state.hands.length} tangan`;
  const now = performance.now() / 1000;
  for (const k of EFFECT_KEYS) {
    const pill = $(`pill-${k}`);
    if (pill) pill.hidden = !(state.counts[k] > 0 || now < state.manualUntil[k]);
  }
}

async function frame(nowMs) {
  requestAnimationFrame(frame);
  // Jangan tumpuk eksekusi: segmentasi disko bisa await lama; lewati tick ini
  // kalau frame sebelumnya belum selesai (loop tetap jalan via rAF di atas).
  if (state.frameBusy) return;
  state.frameBusy = true;
  try {
  const now = nowMs / 1000;
  const dt = state.lastFrameAt ? now - state.lastFrameAt : 0.016;
  state.lastFrameAt = now;
  if (dt > 0) state.fps = state.fps * 0.9 + (1 / dt) * 0.1;

  const w = canvas.width;
  const h = canvas.height;
  const S = w / 640;

  // --- 1. ambil frame + deteksi tangan
  let hands = [];
  let center = null;
  if (state.mode === "camera" && video.readyState >= 2) {
    if (video.currentTime !== state.lastVideoTime) {
      state.lastVideoTime = video.currentTime;
      const lm = state.handLandmarker;
      if (lm) {
        try {
          const res = lm.detectForVideo(video, nowMs);
          const list = (res.landmarks || []).map((landmarks) => {
            const mirrored = landmarks.map((p) => ({ x: state.mirror ? 1 - p.x : p.x, y: p.y }));
            const { up, gesture } = classifyHand(mirrored);
            return { lm: mirrored, up, gesture, side: mirrored[0].x < 0.5 ? "Kiri" : "Kanan" };
          });
          hands = list;
          state.hands = list;
        } catch (err) {
          console.warn("detectForVideo gagal:", err);
        }
      }
    } else {
      hands = state.hands;
    }
  } else if (state.mode === "sim") {
    hands = simHands(now);
    state.hands = hands;
  }

  // --- 2. hitung gestur & efek aktif
  const counts = Object.fromEntries(EFFECT_KEYS.map((k) => [k, 0]));
  const heartPts = [];
  const bigPts = [];
  const spawn = { fireworks: [], bubbles: [], sparkle: [] };
  if (hands.length) {
    const lmList = hands.map((hd) => hd.lm);
    center = twoHandHeart(lmList);
    for (const hand of hands) {
      const lm = hand.lm;
      if (center) {
        counts.heart += 1;
        hand.gesture = "love";
      } else if (hand.gesture === "love") {
        counts.heart += 1;
        const px = ((lm[4].x + lm[8].x) / 2) * w;
        const py = ((lm[4].y + lm[8].y) / 2) * h;
        heartPts.push([px, py, 2]);
        bigPts.push([px, py]);
      } else if (hand.gesture) {
        const key = GESTURE_COUNT_KEY[hand.gesture];
        if (key) {
          counts[key] += 1;
          if (key === "fireworks") {
            spawn.fireworks.push([((lm[0].x + lm[9].x) / 2) * w, ((lm[0].y + lm[9].y) / 2) * h]);
          } else if (key === "bubbles") {
            spawn.bubbles.push([lm[8].x * w, lm[8].y * h], [lm[12].x * w, lm[12].y * h]);
          } else if (key === "sparkle") {
            spawn.sparkle.push([((lm[4].x + lm[8].x) / 2) * w, ((lm[4].y + lm[8].y) / 2) * h]);
          }
        }
      }
    }
    if (center) {
      const cxp = center.x * w;
      const cyp = center.y * h;
      heartPts.push([cxp, cyp, 4]);
      bigPts.push([cxp, cyp]);
    }
  }
  state.counts = counts;
  for (const k of EFFECT_KEYS) {
    if (counts[k] > 0) state.lastSeen[k] = now;
    state.power[k] = Math.min(2, counts[k] || 1);
  }
  const active = {};
  for (const k of EFFECT_KEYS) {
    active[k] = now - state.lastSeen[k] < HOLD_TIME || now < state.manualUntil[k];
  }
  // Label besar + bunyi saat gestur baru dikenali.
  const dom = dominantGesture();
  if (dom && dom !== state.lastAnnounced) {
    state.lastAnnounced = dom;
    showBigLabel(COUNT_LABELS[dom]);
    chime(dom);
  } else if (!dom) {
    state.lastAnnounced = "";
  }

  // --- 3. gambar frame dasar
  if (state.mode === "camera" && video.readyState >= 2) {
    drawVideoTo(ctx, state.mirror);
  } else {
    drawSimBackground(ctx, w, h, now);
  }

  // --- 4. efek hujan (di atas frame)
  rain.updateDraw(ctx, w, h, active.rain, state.power.rain, now);

  // --- 5. efek disko (butuh frame + mask badan)
  if (active.disco || disco.intensity > 0.05) {
    const fc = frameCanvas.getContext("2d");
    fc.save();
    if (state.mode === "camera" && video.readyState >= 2) {
      if (state.mirror) {
        fc.translate(w, 0);
        fc.scale(-1, 1);
      }
      fc.drawImage(video, 0, 0, w, h);
    } else {
      fc.drawImage(canvas, 0, 0);
    }
    fc.restore();
    let person = null;
    if (state.mode === "camera" && state.handLandmarker) {
      try {
        const vision = await import(TASKS_VISION_URL);
        const mask = await computePersonMask(vision, nowMs);
        if (mask) {
          const pc = personCanvas.getContext("2d");
          pc.clearRect(0, 0, w, h);
          pc.drawImage(frameCanvas, 0, 0);
          pc.globalCompositeOperation = "destination-in";
          pc.drawImage(mask, 0, 0);
          pc.globalCompositeOperation = "source-over";
          // cuci warna-warni di badan
          pc.globalCompositeOperation = "source-atop";
          pc.globalAlpha = 0.18;
          pc.fillStyle = hueColor(now * 60, 60);
          pc.fillRect(0, 0, w, h);
          pc.globalAlpha = 1;
          pc.globalCompositeOperation = "source-over";
          person = personCanvas;
        }
      } catch (err) {
        console.warn("mask disko gagal:", err);
      }
    }
    const I = disco.updateDraw(discoCanvas, frameCanvas, person, active.disco, state.power.disco, now);
    if (I > 0.02) {
      ctx.globalAlpha = Math.min(1, I);
      ctx.drawImage(discoCanvas, 0, 0);
      ctx.globalAlpha = 1;
    }
  }

  // --- 6. efek love (partikel + hati besar)
  state.spawnTick += 1;
  if (state.spawnTick % HEART_SPAWN_EVERY === 0 && hearts.particles.length < HEART_MAX_PARTICLES) {
    for (const [hx, hy, cnt] of heartPts) hearts.spawn(hx, hy, cnt, S);
  }
  hearts.updateDraw(ctx, bigPts, S, now);

  // --- 6b. efek baru: kembang api, gelembung, cincin
  fireworks.updateDraw(ctx, w, h, active.fireworks, spawn.fireworks, now);
  bubbles.updateDraw(ctx, w, h, active.bubbles, spawn.bubbles);
  sparkleRing.updateDraw(ctx, active.sparkle, spawn.sparkle, now);

  // --- 7. kerangka tangan + label
  if (state.showSkeleton && hands.length) drawSkeleton(ctx, hands);

  // --- 8. teks bantuan (di canvas, mengikuti aslinya)
  ctx.font = `600 ${Math.round(12 * S + 3)}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillText("Jempol bawah = hujan · Love = hati · Metal = disko · Telapak = kembang api", 10, h - 26 * S);
  ctx.font = `${Math.round(10 * S + 3)}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(200,200,200,0.9)";
  ctx.fillText("Peace = gelembung · OK = cincin · 1 hujan, 2 love, 3 disko, 4 kembang api, 5 gelembung, 6 cincin", 10, h - 10 * S);

  updateHud();
  } finally {
    state.frameBusy = false;
  }
}

// ------------------------------------------------------------ rekam & foto --
function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function snapshot() {
  canvas.toBlob((blob) => {
    if (blob) {
      downloadBlob(blob, `tangan-ajaib-${Date.now()}.png`);
      setStatus("Foto tersimpan.");
    }
  }, "image/png");
}

function toggleRecording() {
  const btn = $("btnRec");
  if (state.recording) {
    state.recording.stop();
    return;
  }
  try {
    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    state.recordChunks = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) state.recordChunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(state.recordChunks, { type: "video/webm" });
      downloadBlob(blob, `tangan-ajaib-${Date.now()}.webm`);
      setStatus("Video tersimpan.");
      state.recording = null;
      btn.textContent = "Rekam video";
      btn.classList.remove("recording");
    };
    rec.start(250);
    state.recording = rec;
    btn.textContent = "Berhenti rekam";
    btn.classList.add("recording");
    setStatus("Merekam. Tekan lagi untuk berhenti dan mengunduh.");
  } catch (err) {
    console.error("MediaRecorder gagal:", err);
    setStatus("Perekaman tidak didukung browser ini.", true);
  }
}

function triggerEffect(kind, seconds = 3) {
  state.manualUntil[kind] = performance.now() / 1000 + seconds;
  state.lastSeen[kind] = performance.now() / 1000;
  ensureAudio();
  showBigLabel(COUNT_LABELS[kind]);
  chime(kind);
}

// ------------------------------------------------------------------- UI -----
function wireUI() {
  $("btnStartCam").addEventListener("click", startCamera);
  $("btnSim").addEventListener("click", startSim);
  $("btnStopCam").addEventListener("click", stopCamera);
  $("cameraSelect").addEventListener("change", () => {
    if (state.mode === "camera") startCamera();
  });
  document.querySelectorAll(".btn.pose").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".btn.pose").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.simPose = btn.dataset.pose;
      if (state.mode !== "sim") startSim();
    });
  });
  $("btnFxRain").addEventListener("click", () => triggerEffect("rain"));
  $("btnFxLove").addEventListener("click", () => triggerEffect("heart"));
  $("btnFxDisco").addEventListener("click", () => triggerEffect("disco"));
  $("btnFxFireworks").addEventListener("click", () => triggerEffect("fireworks"));
  $("btnFxBubbles").addEventListener("click", () => triggerEffect("bubbles"));
  $("btnFxSparkle").addEventListener("click", () => triggerEffect("sparkle"));
  $("btnShot").addEventListener("click", snapshot);
  $("btnRec").addEventListener("click", toggleRecording);
  $("btnFull").addEventListener("click", () => {
    const stage = $("stage");
    if (document.fullscreenElement) document.exitFullscreen();
    else stage.requestFullscreen?.();
  });
  $("chkMirror").addEventListener("change", (e) => {
    state.mirror = e.target.checked;
  });
  $("chkSkeleton").addEventListener("change", (e) => {
    state.showSkeleton = e.target.checked;
  });
  $("chkLabels").addEventListener("change", (e) => {
    state.showLabels = e.target.checked;
  });
  $("chkSound").addEventListener("change", (e) => {
    state.sound = e.target.checked;
    if (state.sound) ensureAudio();
  });
  const updatePointer = (e) => {
    const rect = canvas.getBoundingClientRect();
    const cx = (e.clientX - rect.left) / rect.width;
    const cy = (e.clientY - rect.top) / rect.height;
    if (cx >= 0 && cx <= 1 && cy >= 0 && cy <= 1) {
      state.pointer = { x: cx, y: cy };
      state.pointerActive = true;
    }
  };
  canvas.addEventListener("pointermove", updatePointer);
  canvas.addEventListener("pointerdown", updatePointer);
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea")) return;
    const k = e.key.toLowerCase();
    if (k === "1") triggerEffect("rain");
    else if (k === "2") triggerEffect("heart");
    else if (k === "3") triggerEffect("disco");
    else if (k === "4") triggerEffect("fireworks");
    else if (k === "5") triggerEffect("bubbles");
    else if (k === "6") triggerEffect("sparkle");
    else if (k === "f") $("btnFull").click();
    else if (k === "m") {
      state.mirror = !state.mirror;
      $("chkMirror").checked = state.mirror;
    } else if (k === "s") snapshot();
  });
  window.addEventListener("beforeunload", stopStream);
}

// ------------------------------------------------------------------ mulai ---
function fitCanvasToVideo() {
  if (state.mode === "camera" && video.videoWidth) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    syncHelperSizes();
  }
}
video.addEventListener("loadedmetadata", fitCanvasToVideo);

wireUI();
listCameras();
renderHandDiagrams();
// Tautan langsung ke latihan: ?pose=rock (atau love, peace, ok, open,
// thumbdown, twoheart) langsung membuka latihan dengan pose itu.
const poseParam = new URLSearchParams(location.search).get("pose");
if (poseParam && ["open", "love", "thumbdown", "rock", "twoheart", "peace", "ok"].includes(poseParam)) {
  state.simPose = poseParam;
  document.querySelectorAll(".btn.pose").forEach((b) => b.classList.toggle("active", b.dataset.pose === poseParam));
  startSim();
}
requestAnimationFrame(frame);
