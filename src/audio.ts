import type { PhaseType } from './pomodoro';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    audioCtx = new AudioCtx();
  }
  return audioCtx;
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignorar si el navegador bloquea la reanudación automática
    });
  }
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number,
): void {
  const start = ctx.currentTime + startOffset;
  const attack = 0.015;
  const stop = start + duration;

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, start);
  masterGain.gain.linearRampToValueAtTime(peakGain, start + attack);
  masterGain.gain.exponentialRampToValueAtTime(0.0001, stop);
  masterGain.connect(ctx.destination);

  // Fundamental sinusoidal limpia
  const fundamental = ctx.createOscillator();
  fundamental.type = 'sine';
  fundamental.frequency.setValueAtTime(frequency, start);
  fundamental.connect(masterGain);
  fundamental.start(start);
  fundamental.stop(stop + 0.02);

  // Segundo armónico sutil para timbre armónico cálido
  const harmonicGain = ctx.createGain();
  harmonicGain.gain.setValueAtTime(0.18, start);
  harmonicGain.connect(masterGain);

  const harmonic = ctx.createOscillator();
  harmonic.type = 'sine';
  harmonic.frequency.setValueAtTime(frequency * 2, start);
  harmonic.connect(harmonicGain);
  harmonic.start(start);
  harmonic.stop(stop + 0.02);
}

export function playPhaseComplete(completedPhase: PhaseType): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }

  if (completedPhase === 'focus') {
    // Dos notas resolutivas suaves (C5 -> E5)
    scheduleTone(ctx, 523.25, 0, 0.55, 0.16);
    scheduleTone(ctx, 659.25, 0.2, 0.85, 0.14);
  } else if (completedPhase === 'shortBreak') {
    // Dos notas ascendentes claras (D5 -> A5)
    scheduleTone(ctx, 587.33, 0, 0.45, 0.15);
    scheduleTone(ctx, 880.0, 0.18, 0.75, 0.13);
  } else {
    // Arpegio de cierre de ciclo (C5 -> E5 -> G5)
    scheduleTone(ctx, 523.25, 0, 0.65, 0.15);
    scheduleTone(ctx, 659.25, 0.18, 0.75, 0.14);
    scheduleTone(ctx, 783.99, 0.36, 1.05, 0.14);
  }
}
