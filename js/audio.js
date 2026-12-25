/**
 * audio.js
 * 使用 Web Audio API 即時合成所有遊戲音效，無需外部音檔。
 * 所有音軌均限制最大增益並加設淡入淡出包絡線，保護聽覺與相容性。
 */

import { loadMutePref, saveMutePref } from "./storage.js";

let audioCtx = null;
let muted = loadMutePref();

function getContext() {
  if (muted) return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function initAudio() {
  getContext();
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  saveMutePref(muted);
  if (!muted) {
    getContext();
    playClick();
  }
  return muted;
}

function playTone({
  freq = 440,
  endFreq = null,
  duration = 0.14,
  type = "sine",
  gain = 0.12,
  delay = 0,
}) {
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  const safeGain = Math.min(0.22, Math.max(0.005, gain));
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(safeGain, now + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playClick() {
  playTone({ freq: 560, endFreq: 720, duration: 0.07, type: "triangle", gain: 0.09 });
}

export function playSlotPlace() {
  playTone({ freq: 480, endFreq: 760, duration: 0.09, type: "sine", gain: 0.11 });
}

export function playSlotRemove() {
  playTone({ freq: 520, endFreq: 340, duration: 0.08, type: "sine", gain: 0.09 });
}

export function playMicrowaveCountdown() {
  // 微波爐低頻運轉嗡嗡聲（約 1.4 秒）
  playTone({ freq: 112, endFreq: 108, duration: 1.35, type: "sawtooth", gain: 0.05 });
  playTone({ freq: 224, endFreq: 220, duration: 1.35, type: "sine", gain: 0.04 });
}

export function playMicrowaveDing() {
  // 清脆微波「叮！」
  playTone({ freq: 1760, endFreq: 1750, duration: 0.52, type: "sine", gain: 0.14 });
  playTone({ freq: 3520, endFreq: 3500, duration: 0.28, type: "triangle", gain: 0.06 });
}

export function playBlackout() {
  // 斷電啪一聲＋低頻下滑
  playTone({ freq: 300, endFreq: 65, duration: 0.36, type: "sawtooth", gain: 0.1 });
  playTone({ freq: 180, endFreq: 52, duration: 0.22, type: "square", gain: 0.05, delay: 0.14 });
}

export function playPowerRestore() {
  // 復電明亮上升和弦
  playTone({ freq: 440, duration: 0.14, type: "sine", gain: 0.1, delay: 0 });
  playTone({ freq: 554.37, duration: 0.14, type: "sine", gain: 0.1, delay: 0.08 });
  playTone({ freq: 659.25, duration: 0.25, type: "triangle", gain: 0.12, delay: 0.16 });
}

export function playFlashlightScan() {
  // 開關喀嚓＋掃描神秘氣流音
  playTone({ freq: 920, endFreq: 420, duration: 0.05, type: "square", gain: 0.08 });
  playTone({ freq: 260, endFreq: 420, duration: 0.65, type: "sine", gain: 0.05, delay: 0.12 });
  playTone({ freq: 420, endFreq: 240, duration: 0.65, type: "sine", gain: 0.05, delay: 0.78 });
}

export function playWashBubbles() {
  // 搓泡泡水珠啵啵聲
  const notes = [420, 580, 500, 680, 620, 820];
  notes.forEach((n, idx) => {
    playTone({
      freq: n,
      endFreq: n * 1.35,
      duration: 0.09,
      type: "sine",
      gain: 0.08,
      delay: idx * 0.22,
    });
  });
}

export function playPowerCheck() {
  // 開關喀嚓＋低頻通電測試脈衝
  playTone({ freq: 880, endFreq: 380, duration: 0.05, type: "square", gain: 0.08 });
  playTone({ freq: 145, endFreq: 165, duration: 0.32, type: "sawtooth", gain: 0.05, delay: 0.14 });
  playTone({ freq: 145, endFreq: 175, duration: 0.32, type: "sawtooth", gain: 0.05, delay: 0.56 });
  playTone({ freq: 145, endFreq: 195, duration: 0.32, type: "sawtooth", gain: 0.05, delay: 0.98 });
}

export function playTimePass() {
  // 柔和時鐘滴答聲
  [0, 0.38, 0.76, 1.14].forEach((d, idx) => {
    playTone({
      freq: idx % 2 === 0 ? 660 : 520,
      duration: 0.06,
      type: "triangle",
      gain: 0.08,
      delay: d,
    });
  });
}

export function playTigerGrowl() {
  // 小老虎抓包低吼＋驚呼音
  playTone({ freq: 165, endFreq: 95, duration: 0.34, type: "sawtooth", gain: 0.14 });
  playTone({ freq: 132, endFreq: 78, duration: 0.38, type: "square", gain: 0.08, delay: 0.06 });
  playTone({ freq: 640, endFreq: 460, duration: 0.16, type: "triangle", gain: 0.09, delay: 0.34 });
}

export function playResultSfx(level, fx, hasCameo) {
  if (hasCameo) {
    playTigerGrowl();
    return;
  }

  if (level === "perfect") {
    // 撒花慶祝大三和弦
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      playTone({ freq, duration: 0.26, type: "triangle", gain: 0.12, delay: i * 0.08 });
    });
    return;
  }

  if (level === "partial") {
    // 微妙過關（上揚又微降）
    playTone({ freq: 440, endFreq: 523.25, duration: 0.16, type: "sine", gain: 0.11, delay: 0 });
    playTone({ freq: 493.88, endFreq: 440, duration: 0.24, type: "triangle", gain: 0.1, delay: 0.17 });
    return;
  }

  // fail 音效（依粒子風格微調）
  if (fx === "frost") {
    playTone({ freq: 1180, endFreq: 720, duration: 0.18, type: "sine", gain: 0.1, delay: 0 });
    playTone({ freq: 880, endFreq: 380, duration: 0.32, type: "triangle", gain: 0.1, delay: 0.15 });
  } else {
    // 滑稽翻車下墜音
    playTone({ freq: 410, endFreq: 310, duration: 0.18, type: "sawtooth", gain: 0.09, delay: 0 });
    playTone({ freq: 290, endFreq: 155, duration: 0.34, type: "sawtooth", gain: 0.1, delay: 0.17 });
  }
}
