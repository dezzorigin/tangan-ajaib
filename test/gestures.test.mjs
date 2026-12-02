/**
 * Unit test matematika gestur (node --test).
 * Memakai pose sintetis dari gestures.js — pose yang sama dipakai Mode
 * Simulasi di app, jadi test ini sekaligus memverifikasi mode simulasi.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  fingersUp,
  fingerAngle,
  isThumbDown,
  isFingerHeart,
  isRock,
  twoHandHeart,
  classifyHand,
  makePose,
  makeTwoHandHeart,
  handSize,
} from "../gestures.js";

const S = 1; // skala pose sintetis

test("telapak terbuka: 5 jari tegak, memicu kembang api", () => {
  const lm = makePose("open", 0.5, 0.6, S);
  assert.deepEqual(fingersUp(lm), [true, true, true, true, true]);
  assert.equal(classifyHand(lm).gesture, "fireworks");
});

test("peace: telunjuk + tengah tegak, memicu gelembung", () => {
  const lm = makePose("peace", 0.5, 0.6, S);
  const up = fingersUp(lm);
  assert.deepEqual(up, [true, true, true, false, false]);
  assert.equal(isRock(lm, up), false);
  assert.equal(isFingerHeart(lm, up), false);
  assert.equal(classifyHand(lm).gesture, "bubbles");
});

test("OK: jempol + telunjuk bersentuhan, 3 jari lain tegak, memicu cincin", () => {
  const lm = makePose("ok", 0.5, 0.6, S);
  const up = fingersUp(lm);
  assert.deepEqual(up, [true, true, true, true, true]);
  assert.equal(isFingerHeart(lm, up), false);
  assert.equal(classifyHand(lm).gesture, "sparkle");
});

test("love: jempol+telunjuk bersentuhan, 3 jari lain menekuk", () => {
  const lm = makePose("love", 0.5, 0.6, S);
  const up = fingersUp(lm);
  assert.equal(isFingerHeart(lm, up), true);
  assert.equal(isThumbDown(lm, up), false);
  assert.equal(isRock(lm, up), false);
  assert.equal(classifyHand(lm).gesture, "love");
});

test("jempol bawah: memicu hujan+petir, bukan love/metal", () => {
  const lm = makePose("thumbdown", 0.5, 0.6, S);
  const up = fingersUp(lm);
  assert.equal(isThumbDown(lm, up), true);
  assert.equal(isFingerHeart(lm, up), false);
  assert.equal(isRock(lm, up), false);
  assert.equal(classifyHand(lm).gesture, "rain");
});

test("metal: telunjuk+kelingking tegak, tengah+manis menekuk", () => {
  const lm = makePose("rock", 0.5, 0.6, S);
  const up = fingersUp(lm);
  assert.deepEqual(up, [true, true, false, false, true]);
  assert.equal(isRock(lm, up), true);
  assert.equal(isFingerHeart(lm, up), false);
  assert.equal(isThumbDown(lm, up), false);
  assert.equal(classifyHand(lm).gesture, "disco");
});

test("hati 2 tangan: ujung jempol & telunjuk bertemu di tengah", () => {
  const [a, b] = makeTwoHandHeart(0.5, 0.6, S);
  const center = twoHandHeart([a, b]);
  assert.ok(center, "dua tangan harus terdeteksi membentuk hati");
  assert.ok(Math.abs(center.x - 0.5) < 0.05, `center.x=${center.x}`);
  assert.ok(center.y < 0.6, `center.y=${center.y} (hati di atas tangan)`);
  // satu tangan saja tidak cukup
  assert.equal(twoHandHeart([a]), null);
});

test("dua tangan berjauhan: bukan hati", () => {
  const a = makePose("love", 0.25, 0.6, S);
  const b = makePose("love", 0.75, 0.6, S);
  assert.equal(twoHandHeart([a, b]), null);
});

test("ukuran tangan konsisten antar pose (skala sama)", () => {
  for (const kind of ["open", "love", "thumbdown", "rock"]) {
    const size = handSize(makePose(kind, 0.5, 0.6, S));
    assert.ok(size > 0.09 && size < 0.12, `${kind}: size=${size}`);
  }
});

test("pose miring (tilt) tetap terdeteksi", () => {
  for (const tilt of [-20, 20]) {
    assert.equal(classifyHand(makePose("love", 0.5, 0.6, S, tilt)).gesture, "love");
    assert.equal(classifyHand(makePose("rock", 0.5, 0.6, S, tilt)).gesture, "disco");
    assert.equal(classifyHand(makePose("thumbdown", 0.5, 0.6, S, tilt)).gesture, "rain");
  }
});

// ------------------------------------------------------- perbaikan metal ----
// Penyebab metal tidak kebaca: uji lama membandingkan jarak ujung jari ke
// pergelangan dengan jarak ruas tengah ke pergelangan. Jari tengah + manis
// yang hanya setengah menekuk (posisi metal yang umum) ujungnya masih lebih
// jauh dari pergelangan, jadi terbaca tegak dan metal gagal. Uji baru
// memakai sudut sendi: jari tegak kalau sudut ruas tengah di atas 140
// derajat. Test di bawah membuktikan pose setengah menekuk kini lolos,
// sementara uji lama akan gagal pada pose yang sama.

test("metal setengah menekuk: tengah + manis tidak penuh menekuk tetap disco", () => {
  const lm = makePose("rockloose", 0.5, 0.6, S);
  // Bukti bug lama: dengan uji jarak, ujung tengah + manis lebih jauh
  // dari pergelangan daripada ruas tengahnya, jadi terbaca tegak.
  const { dist } = { dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y) };
  assert.ok(dist(lm[12], lm[0]) > dist(lm[10], lm[0]), "ujung tengah lebih jauh (uji lama gagal)");
  assert.ok(dist(lm[16], lm[0]) > dist(lm[14], lm[0]), "ujung manis lebih jauh (uji lama gagal)");
  // Uji sudut membaca keduanya menekuk.
  const up = fingersUp(lm);
  assert.deepEqual(up, [true, true, false, false, true]);
  assert.equal(isRock(lm, up), true);
  assert.equal(classifyHand(lm).gesture, "disco");
});

test("metal kelingking kurang tegak tetap disco", () => {
  const lm = makePose("rockweakpinky", 0.5, 0.6, S);
  assert.equal(classifyHand(lm).gesture, "disco");
});

test("metal miring jauh, cermin, dan tangan kecil/besar tetap disco", () => {
  for (const tilt of [-40, 40]) {
    assert.equal(classifyHand(makePose("rock", 0.5, 0.6, S, tilt)).gesture, "disco");
    assert.equal(classifyHand(makePose("rockloose", 0.5, 0.6, S, tilt)).gesture, "disco");
  }
  // Tangan kedua (cermin kiri-kanan).
  assert.equal(classifyHand(makePose("rock", 0.5, 0.6, S, 0, true)).gesture, "disco");
  assert.equal(classifyHand(makePose("rockloose", 0.5, 0.6, S, 0, true)).gesture, "disco");
  // Tangan kecil (0,6) dan besar (1,3): sudut tidak berubah dengan skala.
  for (const s of [0.6, 0.8, 1.3]) {
    assert.equal(classifyHand(makePose("rock", 0.5, 0.6, s)).gesture, "disco");
    assert.equal(classifyHand(makePose("rockloose", 0.5, 0.6, s)).gesture, "disco");
    assert.equal(classifyHand(makePose("peace", 0.5, 0.6, s)).gesture, "bubbles");
    assert.equal(classifyHand(makePose("ok", 0.5, 0.6, s)).gesture, "sparkle");
    assert.equal(classifyHand(makePose("open", 0.5, 0.6, s)).gesture, "fireworks");
  }
});

test("sudut sendi: jari lurus dekat 180 derajat, jari menekuk dekat 0", () => {
  const open = makePose("open", 0.5, 0.6, S);
  const folded = makePose("thumbdown", 0.5, 0.6, S);
  for (let i = 1; i < 5; i++) {
    assert.ok(fingerAngle(open, i) > 170, `jari ${i} terbuka: ${fingerAngle(open, i)}`);
    assert.ok(fingerAngle(folded, i) < 30, `jari ${i} menekuk: ${fingerAngle(folded, i)}`);
  }
  // Jari tengah setengah menekuk di pose rockloose: sekitar 100 derajat.
  const loose = makePose("rockloose", 0.5, 0.6, S);
  const mid = fingerAngle(loose, 2);
  assert.ok(mid > 80 && mid < 140, `tengah setengah menekuk: ${mid}`);
});

test("gestur baru tidak bentrok dengan gestur lama", () => {
  // Peace bukan metal (kelingking menekuk) dan bukan love (jempol jauh).
  const peace = makePose("peace", 0.5, 0.6, S);
  assert.equal(classifyHand(peace).gesture, "bubbles");
  // OK bukan love (3 jari lain tegak) dan bukan metal.
  const ok = makePose("ok", 0.5, 0.6, S);
  assert.equal(classifyHand(ok).gesture, "sparkle");
  // Telapak bukan peace (manis + kelingking tegak) dan bukan metal.
  const open = makePose("open", 0.5, 0.6, S);
  assert.equal(classifyHand(open).gesture, "fireworks");
});
