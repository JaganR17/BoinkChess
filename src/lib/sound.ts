/**
 * Lightweight Web Audio API sound synthesizer inspired by Bencho UI sounds.
 * No external MP3 assets required; fails silently if audio is blocked.
 */

let audioCtx: AudioContext | null = null;
let muted = false;

export function setSoundMuted(value: boolean) {
  muted = value;
}

export function isSoundMuted(): boolean {
  return muted;
}

function getContext(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    audioCtx = new AudioContextCtor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, endFreq: number, duration: number, volume: number, type: OscillatorType = 'triangle') {
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playMoveSound(opts?: { isCapture?: boolean; isCheck?: boolean; isCastle?: boolean }) {
  if (opts?.isCheck) {
    playTone(540, 320, 0.09, 0.08, 'sine');
    setTimeout(() => playTone(760, 560, 0.08, 0.05, 'triangle'), 45);
    return;
  }
  if (opts?.isCapture) {
    playTone(210, 72, 0.085, 0.14, 'triangle');
    playTone(420, 140, 0.045, 0.05, 'square');
    return;
  }
  if (opts?.isCastle) {
    playTone(280, 150, 0.055, 0.09, 'triangle');
    setTimeout(() => playTone(240, 125, 0.06, 0.09, 'triangle'), 70);
    return;
  }
  playTone(300, 130, 0.055, 0.09, 'triangle');
}

export function playUiTick() {
  playTone(620, 480, 0.028, 0.03, 'sine');
}

export function playReviewCompleteSound() {
  playTone(440, 440, 0.12, 0.05, 'sine');
  setTimeout(() => playTone(554.37, 554.37, 0.14, 0.05, 'sine'), 85);
  setTimeout(() => playTone(659.25, 659.25, 0.22, 0.055, 'sine'), 175);
}
