import type { PhaseType } from './pomodoro';

let audioCtx: AudioContext | null = null;
let inputBus: GainNode | null = null;
let alarmBus: GainNode | null = null;
let masterGain: GainNode | null = null;
let currentVolumePercent = 85;
let cachedNoiseBuffer: AudioBuffer | null = null;

function volumeToGain(percent: number): number {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 85));
  return (clamped / 100) * 1.9;
}

function createVelvetChamberIR(ctx: AudioContext, seconds = 0.58): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * seconds);
  const preDelay = Math.floor(sr * 0.012);
  const impulse = ctx.createBuffer(2, length, sr);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    let lp2 = 0;
    const damp = ch === 0 ? 0.14 : 0.125;
    for (let i = 0; i < length; i++) {
      if (i < preDelay) {
        data[i] = 0;
        continue;
      }
      const progress = (i - preDelay) / Math.max(1, length - preDelay);
      const env = Math.pow(1 - progress, 2.35) * Math.min(1, (i - preDelay) / (sr * 0.018));
      const white = Math.random() * 2 - 1;
      // Suavizado de dos polos para cola aterciopelada sin brillo metálico
      lp += damp * (white - lp);
      lp2 += 0.22 * (lp - lp2);
      data[i] = lp2 * env;
    }
  }
  return impulse;
}

function makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.3);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buf;
  return buf;
}

function ensureAudio(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    audioCtx = new AudioCtx();

    inputBus = audioCtx.createGain();
    inputBus.gain.value = 1.0;

    alarmBus = audioCtx.createGain();
    alarmBus.gain.value = 1.0;
    alarmBus.connect(inputBus);

    const dryGain = audioCtx.createGain();
    dryGain.gain.value = 0.85;

    const wetGain = audioCtx.createGain();
    wetGain.gain.value = 0.32;

    const convolver = audioCtx.createConvolver();
    convolver.buffer = createVelvetChamberIR(audioCtx, 0.58);

    const reverbLP = audioCtx.createBiquadFilter();
    reverbLP.type = 'lowpass';
    reverbLP.frequency.value = 1650;
    reverbLP.Q.value = 0.6;

    // Cadena maestra cálida: conserva armónicos ricos sin picos punzantes
    const warmthLP = audioCtx.createBiquadFilter();
    warmthLP.type = 'lowpass';
    warmthLP.frequency.value = 2400;
    warmthLP.Q.value = 0.6;

    const harshCut = audioCtx.createBiquadFilter();
    harshCut.type = 'peaking';
    harshCut.frequency.value = 3100;
    harshCut.Q.value = 1.1;
    harshCut.gain.value = -4.5;

    const glueComp = audioCtx.createDynamicsCompressor();
    glueComp.threshold.value = -14;
    glueComp.knee.value = 18;
    glueComp.ratio.value = 3;
    glueComp.attack.value = 0.008;
    glueComp.release.value = 0.18;

    masterGain = audioCtx.createGain();
    masterGain.gain.value = volumeToGain(currentVolumePercent);

    // Limitador suave de salida para mantener buen volumen sin distorsión
    const limiter = audioCtx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;

    inputBus.connect(dryGain);
    dryGain.connect(warmthLP);

    inputBus.connect(convolver);
    convolver.connect(reverbLP);
    reverbLP.connect(wetGain);
    wetGain.connect(warmthLP);

    warmthLP.connect(harshCut);
    harshCut.connect(glueComp);
    glueComp.connect(masterGain);
    masterGain.connect(limiter);
    limiter.connect(audioCtx.destination);
  }
  return audioCtx;
}

export function setSoundVolume(percent: number): void {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? Math.round(percent) : 85));
  currentVolumePercent = clamped;
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(volumeToGain(clamped), audioCtx.currentTime, 0.02);
  }
}

function getReadyAudio(): { ctx: AudioContext; bus: GainNode } | null {
  const ctx = ensureAudio();
  if (!ctx || !inputBus) {
    return null;
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignorar si el navegador bloquea la reanudación automática
    });
  }
  return { ctx, bus: inputBus };
}

function connectWithPan(
  ctx: AudioContext,
  node: AudioNode,
  bus: GainNode,
  panValue: number,
): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, panValue)), ctx.currentTime);
    node.connect(panner);
    panner.connect(bus);
    return panner;
  }
  node.connect(bus);
  return node;
}

function playNoiseLayer(
  ctx: AudioContext,
  bus: GainNode,
  t: number,
  filterType: BiquadFilterType,
  freq: number,
  q: number,
  dur: number,
  peak: number,
  pan = 0,
): void {
  const src = ctx.createBufferSource();
  src.buffer = makeNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, t);
  filter.Q.setValueAtTime(q, t);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + Math.min(0.005, dur * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  src.connect(filter);
  filter.connect(gain);
  connectWithPan(ctx, gain, bus, pan);

  src.start(t);
  src.stop(t + dur + 0.03);
}

// Familia Pixel Rhodes: piano eléctrico FM suave con par estéreo desafinado y fieltro sutil
function playRhodesNote(
  ctx: AudioContext,
  bus: GainNode,
  t: number,
  freq: number,
  dur: number,
  peak: number,
  pan = 0,
  dark = false,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(dark ? 1420 : 1850, t);
  lp.frequency.exponentialRampToValueAtTime(480, t + dur * 0.85);
  lp.Q.setValueAtTime(0.65, t);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + 0.011);
  gain.gain.exponentialRampToValueAtTime(peak * 0.42, t + dur * 0.28);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  lp.connect(gain);
  gain.connect(bus);

  [-4, 4].forEach((cents, idx) => {
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, t);
    carrier.detune.setValueAtTime(cents, t);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 2, t);
    mod.detune.setValueAtTime(cents, t);

    const modGain = ctx.createGain();
    const startIdx = dark ? 0.28 : 0.42;
    modGain.gain.setValueAtTime(freq * startIdx, t);
    modGain.gain.exponentialRampToValueAtTime(
      Math.max(1, freq * 0.03),
      t + Math.min(0.16, dur * 0.45),
    );

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0.55, t);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(voiceGain);

    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      const side = idx === 0 ? -0.24 : 0.24;
      p.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, pan + side)), t);
      voiceGain.connect(p);
      p.connect(lp);
    } else {
      voiceGain.connect(lp);
    }

    carrier.start(t);
    mod.start(t);
    carrier.stop(t + dur + 0.06);
    mod.stop(t + dur + 0.06);
  });

  // Golpe sutil de fieltro de la tecla
  playNoiseLayer(ctx, bus, t, 'bandpass', 320, 1.4, 0.018, peak * 0.16, pan);
}

export function unlockAudio(): void {
  const ready = getReadyAudio();
  if (!ready) return;
}

export function playStartSound(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  // Sub-calidez D3 + nota de gracia D4 -> díada cálida F#4 + A4
  playRhodesNote(ctx, bus, t, 146.83, 0.58, 0.16, -0.05, true);
  playRhodesNote(ctx, bus, t, 293.66, 0.42, 0.28, -0.18, false);
  playRhodesNote(ctx, bus, t + 0.028, 369.99, 0.62, 0.25, 0.05, false);
  playRhodesNote(ctx, bus, t + 0.028, 440.0, 0.66, 0.23, 0.24, false);
}

export function playPauseSound(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  // Espejo exacto de inicio: A4 + F#4 -> reposo en D4 + D3 más oscuro
  playRhodesNote(ctx, bus, t, 440.0, 0.36, 0.21, 0.22, true);
  playRhodesNote(ctx, bus, t, 369.99, 0.38, 0.22, 0.04, true);
  playRhodesNote(ctx, bus, t + 0.038, 293.66, 0.62, 0.29, -0.14, true);
  playRhodesNote(ctx, bus, t + 0.038, 146.83, 0.56, 0.14, -0.05, true);
}

export function playResetSound(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  // Doble asentamiento suave E3 -> D3 con toque de fieltro
  playRhodesNote(ctx, bus, t, 164.81, 0.3, 0.27, -0.12, true);
  playNoiseLayer(ctx, bus, t, 'bandpass', 280, 1.2, 0.022, 0.08, -0.1);
  playRhodesNote(ctx, bus, t + 0.11, 146.83, 0.48, 0.29, 0.08, true);
  playNoiseLayer(ctx, bus, t + 0.11, 'bandpass', 240, 1.2, 0.024, 0.09, 0.08);
}

export function playPhaseTransitionSound(targetPhase: PhaseType): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  if (targetPhase === 'focus') {
    // Rasgueo add9 ascendente D3 + D4 -> A4 -> E5 (izquierda a derecha)
    playRhodesNote(ctx, bus, t, 146.83, 0.78, 0.2, -0.25, true);
    playRhodesNote(ctx, bus, t + 0.03, 293.66, 0.66, 0.26, -0.3, false);
    playRhodesNote(ctx, bus, t + 0.12, 440.0, 0.68, 0.25, 0.1, false);
    playRhodesNote(ctx, bus, t + 0.22, 659.25, 0.64, 0.12, 0.42, true);
  } else if (targetPhase === 'shortBreak') {
    // Suspiro maj7 descendente: F#4+A4 -> E4+C#4 -> B3
    playRhodesNote(ctx, bus, t, 369.99, 0.44, 0.2, 0.28, true);
    playRhodesNote(ctx, bus, t, 440.0, 0.42, 0.18, 0.12, true);
    playRhodesNote(ctx, bus, t + 0.15, 329.63, 0.48, 0.2, 0.0, true);
    playRhodesNote(ctx, bus, t + 0.15, 277.18, 0.48, 0.19, -0.12, true);
    playRhodesNote(ctx, bus, t + 0.3, 246.94, 0.72, 0.26, -0.22, true);
  } else {
    // Acorde Dmaj9 de 5 notas desplegado en estéreo
    const chord = [
      { f: 146.83, pan: -0.58, g: 0.24, d: 1.15, dark: true },
      { f: 220.0, pan: -0.28, g: 0.21, d: 1.08, dark: true },
      { f: 329.63, pan: 0.0, g: 0.2, d: 1.02, dark: false },
      { f: 369.99, pan: 0.3, g: 0.19, d: 0.98, dark: false },
      { f: 554.37, pan: 0.6, g: 0.13, d: 0.96, dark: true },
    ];
    chord.forEach((n, i) => {
      playRhodesNote(ctx, bus, t + i * 0.085, n.f, n.d, n.g, n.pan, n.dark);
    });
  }
}

function playWarmPad(
  ctx: AudioContext,
  bus: GainNode,
  t: number,
  freqs: number[],
  dur: number,
  peak: number,
  cutoff = 740,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(cutoff * 0.55, t);
  lp.frequency.exponentialRampToValueAtTime(cutoff, t + dur * 0.32);
  lp.frequency.exponentialRampToValueAtTime(cutoff * 0.42, t + dur);
  lp.Q.setValueAtTime(0.55, t);

  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.linearRampToValueAtTime(peak, t + Math.min(0.32, dur * 0.22));
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(out);
  out.connect(bus);

  freqs.forEach((f, idx) => {
    [-5, 5].forEach((cents, sIdx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.detune.setValueAtTime(cents, t);
      g.gain.setValueAtTime(1 / (freqs.length * 2), t);
      osc.connect(g);
      if (typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        const basePan = freqs.length > 1 ? (idx / (freqs.length - 1) - 0.5) * 0.65 : 0;
        p.pan.setValueAtTime(
          Math.max(-0.85, Math.min(0.85, basePan + (sIdx === 0 ? -0.22 : 0.22))),
          t,
        );
        g.connect(p);
        p.connect(lp);
      } else {
        g.connect(lp);
      }
      osc.start(t);
      osc.stop(t + dur + 0.08);
    });
  });
}

// Alarma relajante #4: Horizonte — olas en espejo sobre pad cálido D3 + A3 (~3.6s)
export function playAlarmHorizonte(): void {
  const ready = getReadyAudio();
  if (!ready || !alarmBus) return;
  const { ctx } = ready;
  const bus = alarmBus;
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(1.0, now);
  const t = now + 0.015;

  playWarmPad(ctx, bus, t, [146.83, 220.0], 3.5, 0.22, 740);

  const wave1 = [
    { f: 293.66, dt: 0.15, g: 0.2, p: -0.45 },
    { f: 369.99, dt: 0.42, g: 0.19, p: -0.15 },
    { f: 440.0, dt: 0.7, g: 0.19, p: 0.22 },
    { f: 369.99, dt: 1.02, g: 0.16, p: 0.0 },
    { f: 293.66, dt: 1.32, g: 0.16, p: -0.3 },
  ];
  wave1.forEach((n) => playRhodesNote(ctx, bus, t + n.dt, n.f, 1.15, n.g, n.p, false));

  const wave2 = [
    { f: 440.0, dt: 1.85, g: 0.14, p: 0.38 },
    { f: 329.63, dt: 2.16, g: 0.14, p: 0.08 },
    { f: 293.66, dt: 2.48, g: 0.16, p: -0.22 },
  ];
  wave2.forEach((n) => playRhodesNote(ctx, bus, t + n.dt, n.f, 1.25, n.g, n.p, true));
}

export function stopAlarmAudio(): void {
  if (!alarmBus || !audioCtx) return;
  const now = audioCtx.currentTime;
  alarmBus.gain.cancelScheduledValues(now);
  alarmBus.gain.setTargetAtTime(0.0001, now, 0.05);
}

export function playPhaseComplete(_completedPhase: PhaseType, _nextPhase?: PhaseType): void {
  playAlarmHorizonte();
}
