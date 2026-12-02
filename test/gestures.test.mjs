/**
 * Unit test matematika gestur (node --test).
 * Memakai pose sintetis dari gestures.js — pose yang sama dipakai Mode
 * Simulasi di app, jadi test ini sekaligus memverifikasi mode simulasi.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  fingersUp,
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

test("telapak terbuka: 5 jari tegak, tanpa gestur", () => {
  const lm = makePose("open", 0.5, 0.6, S);
  assert.deepEqual(fingersUp(lm), [true, true, true, true, true]);
  assert.equal(classifyHand(lm).gesture, "");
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
