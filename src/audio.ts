import type { PhaseType, SoundProfileId } from './pomodoro';

interface FxBus {
  input: GainNode;
  alarm: GainNode;
}

interface BusConfig {
  dry: number;
  wet: number;
  irSec: number;
  dampL: number;
  dampR: number;
  power: number;
  revLP: number;
  lp: number;
  notchDb: number;
}

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
let currentVolumePercent = 85;
let currentProfile: SoundProfileId = 'rhodes';

const buses: Partial<Record<'dry' | 'velvet' | 'hall', FxBus>> = {};

function volumeToGain(percent: number): number {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 85));
  return (clamped / 100) * 1.9;
}

function createRoomIR(
  ctx: AudioContext,
  seconds: number,
  dampL: number,
  dampR: number,
  power: number,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * seconds);
  const preDelay = Math.floor(sr * (seconds < 0.3 ? 0.005 : 0.012));
  const impulse = ctx.createBuffer(2, length, sr);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    let lp2 = 0;
    const damp = ch === 0 ? dampL : dampR;
    for (let i = 0; i < length; i += 1) {
      if (i < preDelay) {
        data[i] = 0;
        continue;
      }
      const progress = (i - preDelay) / Math.max(1, length - preDelay);
      const env = Math.pow(1 - progress, power) * Math.min(1, (i - preDelay) / (sr * 0.016));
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
  const length = Math.floor(ctx.sampleRate * 0.35);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buf;
  return buf;
}

function buildBus(ctx: AudioContext, cfg: BusConfig, dest: AudioNode): FxBus {
  const input = ctx.createGain();
  input.gain.value = 1.0;

  const alarm = ctx.createGain();
  alarm.gain.value = 1.0;
  alarm.connect(input);

  const dryGain = ctx.createGain();
  dryGain.gain.value = cfg.dry;

  const wetGain = ctx.createGain();
  wetGain.gain.value = cfg.wet;

  const convolver = ctx.createConvolver();
  convolver.buffer = createRoomIR(ctx, cfg.irSec, cfg.dampL, cfg.dampR, cfg.power);

  const reverbLP = ctx.createBiquadFilter();
  reverbLP.type = 'lowpass';
  reverbLP.frequency.value = cfg.revLP;
  reverbLP.Q.value = 0.6;

  const warmthLP = ctx.createBiquadFilter();
  warmthLP.type = 'lowpass';
  warmthLP.frequency.value = cfg.lp;
  warmthLP.Q.value = 0.6;

  const harshCut = ctx.createBiquadFilter();
  harshCut.type = 'peaking';
  harshCut.frequency.value = 3100;
  harshCut.Q.value = 1.1;
  harshCut.gain.value = cfg.notchDb;

  input.connect(dryGain);
  dryGain.connect(warmthLP);

  input.connect(convolver);
  convolver.connect(reverbLP);
  reverbLP.connect(wetGain);
  wetGain.connect(warmthLP);

  warmthLP.connect(harshCut);
  harshCut.connect(dest);

  return { input, alarm };
}

const BUS_CONFIGS: Record<'dry' | 'velvet' | 'hall', BusConfig> = {
  dry: {
    dry: 0.96,
    wet: 0.14,
    irSec: 0.18,
    dampL: 0.28,
    dampR: 0.25,
    power: 2.9,
    revLP: 3200,
    lp: 4200,
    notchDb: -3.0,
  },
  velvet: {
    dry: 0.85,
    wet: 0.32,
    irSec: 0.58,
    dampL: 0.14,
    dampR: 0.125,
    power: 2.35,
    revLP: 1650,
    lp: 2400,
    notchDb: -4.5,
  },
  hall: {
    dry: 0.72,
    wet: 0.46,
    irSec: 1.25,
    dampL: 0.12,
    dampR: 0.105,
    power: 1.85,
    revLP: 1950,
    lp: 2600,
    notchDb: -4.0,
  },
};

let busDest: AudioNode | null = null;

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

    glueComp.connect(masterGain);
    masterGain.connect(limiter);
    limiter.connect(audioCtx.destination);
    busDest = glueComp;
  }
  return audioCtx;
}

function getOrCreateBus(ctx: AudioContext, key: 'dry' | 'velvet' | 'hall'): FxBus | null {
  const existing = buses[key];
  if (existing) {
    return existing;
  }
  if (!busDest) {
    return null;
  }
  const created = buildBus(ctx, BUS_CONFIGS[key], busDest);
  buses[key] = created;
  return created;
}

function getBusKeyForProfile(profile: SoundProfileId): 'dry' | 'velvet' | 'hall' {
  if (profile === 'bowl') return 'hall';
  if (profile === 'rhodes') return 'velvet';
  return 'dry';
}

function getReadyAudio(
  profile: SoundProfileId = currentProfile,
  forAlarm = false,
): { ctx: AudioContext; bus: GainNode } | null {
  const ctx = ensureAudio();
  if (!ctx) {
    return null;
  }
  const fx = getOrCreateBus(ctx, getBusKeyForProfile(profile));
  if (!fx) {
    return null;
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignorar si el navegador bloquea la reanudación automática
    });
  }
  return { ctx, bus: forAlarm ? fx.alarm : fx.input };
}

export function setSoundVolume(percent: number): void {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? Math.round(percent) : 85));
  currentVolumePercent = clamped;
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(volumeToGain(clamped), audioCtx.currentTime, 0.02);
  }
}

export function setSoundProfile(profile: SoundProfileId): void {
  currentProfile = profile;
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

  playNoiseLayer(ctx, bus, t, 'bandpass', 320, 1.4, 0.018, peak * 0.16, pan);
}

// Familia Cuenco Tibetano: parciales inarmónicos de bronce con batimiento natural ±1.6 Hz
function playBowlVoice(
  ctx: AudioContext,
  bus: GainNode,
  t: number,
  freq: number,
  dur: number,
  peak: number,
  pan = 0,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(2200, freq * 6), t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(1100, freq * 2.5), t + dur);

  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.linearRampToValueAtTime(peak, t + 0.045);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(out);
  connectWithPan(ctx, out, bus, pan);

  const partials = [
    { ratio: 1.0, gain: 0.62, beat: 1.6 },
    { ratio: 2.756, gain: 0.22, beat: 2.2 },
    { ratio: 5.404, gain: 0.06, beat: 1.8 },
  ];

  for (const p of partials) {
    const pf = p.ratio * freq;
    if (pf > 2350) continue;
    for (const offset of [-p.beat, p.beat]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pf + offset, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(p.gain * 0.5, t);
      if (p.ratio > 2) {
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.58);
      }
      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.08);
    }
  }

  playNoiseLayer(ctx, bus, t, 'lowpass', 320, 0.9, 0.04, peak * 0.28, pan);
}

// Familia Marimba Seca: lámina hueca de madera con 4º armónico fugaz y golpe suave de baqueta
function playMarimbaVoice(
  ctx: AudioContext,
  bus: GainNode,
  t: number,
  freq: number,
  dur: number,
  peak: number,
  pan = 0,
): void {
  const f1 = ctx.createOscillator();
  f1.type = 'sine';
  f1.frequency.setValueAtTime(freq, t);
  const g1 = ctx.createGain();
  g1.gain.setValueAtTime(0.0001, t);
  g1.gain.linearRampToValueAtTime(peak, t + 0.005);
  g1.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  const f4 = ctx.createOscillator();
  f4.type = 'sine';
  f4.frequency.setValueAtTime(freq * 4, t);
  const g4 = ctx.createGain();
  g4.gain.setValueAtTime(0.0001, t);
  g4.gain.linearRampToValueAtTime(peak * 0.28, t + 0.003);
  g4.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);

  f1.connect(g1);
  f4.connect(g4);
  connectWithPan(ctx, g1, bus, pan);
  connectWithPan(ctx, g4, bus, pan);

  f1.start(t);
  f4.start(t);
  f1.stop(t + dur + 0.03);
  f4.stop(t + 0.08);

  playNoiseLayer(ctx, bus, t, 'bandpass', Math.min(1400, freq * 2.2), 3.2, 0.012, peak * 0.34, pan);
}

// Familia Pulso Minimal: sub-golpe físico + micro-blip puro (UI táctil moderna)
function playMinimalPulse(
  ctx: AudioContext,
  bus: GainNode,
  t: number,
  subFrom: number,
  subTo: number,
  blipFreq: number,
  dur: number,
  peak: number,
  pan = 0,
): void {
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(subFrom, t);
  sub.frequency.exponentialRampToValueAtTime(subTo, t + 0.042);

  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.0001, t);
  sg.gain.linearRampToValueAtTime(peak * 0.72, t + 0.004);
  sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);
  sub.connect(sg);
  sg.connect(bus);
  sub.start(t);
  sub.stop(t + 0.09);

  if (blipFreq > 0) {
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.setValueAtTime(blipFreq, t);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(peak * 0.42, t + 0.004);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    b.connect(bg);
    connectWithPan(ctx, bg, bus, pan);
    b.start(t);
    b.stop(t + dur + 0.03);
  }
}

// Familia Piedra y Madera: resonadores modales secos (Q alto) sin melodía
function playModalHit(
  ctx: AudioContext,
  bus: GainNode,
  t: number,
  freq: number,
  q: number,
  dur: number,
  peak: number,
  pan = 0,
  bodyMult = 1.62,
): void {
  playNoiseLayer(ctx, bus, t, 'bandpass', freq, q, dur, peak, pan);
  playNoiseLayer(
    ctx,
    bus,
    t,
    'bandpass',
    Math.min(2600, freq * bodyMult),
    q * 0.7,
    dur * 0.55,
    peak * 0.45,
    pan,
  );

  const click = ctx.createOscillator();
  click.type = 'triangle';
  click.frequency.setValueAtTime(freq, t);
  click.frequency.exponentialRampToValueAtTime(freq * 0.88, t + Math.min(0.028, dur));
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(0.0001, t);
  cg.gain.linearRampToValueAtTime(peak * 0.32, t + 0.002);
  cg.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.05, dur * 0.65));
  click.connect(cg);
  connectWithPan(ctx, cg, bus, pan);
  click.start(t);
  click.stop(t + 0.08);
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

export function unlockAudio(): void {
  const ready = getReadyAudio();
  if (!ready) return;
}

export function playStartSound(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  switch (currentProfile) {
    case 'bowl':
      playBowlVoice(ctx, bus, t, 220.0, 1.55, 0.38, 0.0);
      return;
    case 'marimba':
      playMarimbaVoice(ctx, bus, t, 349.23, 0.22, 0.42, -0.14);
      playMarimbaVoice(ctx, bus, t + 0.09, 523.25, 0.28, 0.38, 0.14);
      return;
    case 'minimal':
      playMinimalPulse(ctx, bus, t, 128, 56, 784, 0.11, 0.48, 0);
      return;
    case 'stone':
      playModalHit(ctx, bus, t, 540, 20, 0.085, 0.58, -0.12, 1.55);
      playModalHit(ctx, bus, t + 0.085, 860, 24, 0.07, 0.52, 0.14, 1.48);
      return;
    default:
      playRhodesNote(ctx, bus, t, 146.83, 0.58, 0.16, -0.05, true);
      playRhodesNote(ctx, bus, t, 293.66, 0.42, 0.28, -0.18, false);
      playRhodesNote(ctx, bus, t + 0.028, 369.99, 0.62, 0.25, 0.05, false);
      playRhodesNote(ctx, bus, t + 0.028, 440.0, 0.66, 0.23, 0.24, false);
  }
}

export function playPauseSound(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  switch (currentProfile) {
    case 'bowl':
      playBowlVoice(ctx, bus, t, 261.63, 0.52, 0.32, 0.0);
      return;
    case 'marimba':
      playMarimbaVoice(ctx, bus, t, 440.0, 0.19, 0.36, 0.14);
      playMarimbaVoice(ctx, bus, t + 0.09, 293.66, 0.26, 0.4, -0.14);
      return;
    case 'minimal':
      playMinimalPulse(ctx, bus, t, 102, 48, 523, 0.095, 0.44, 0);
      return;
    case 'stone':
      playModalHit(ctx, bus, t, 820, 22, 0.065, 0.48, 0.14, 1.5);
      playModalHit(ctx, bus, t + 0.085, 470, 18, 0.095, 0.55, -0.12, 1.6);
      return;
    default:
      playRhodesNote(ctx, bus, t, 440.0, 0.36, 0.21, 0.22, true);
      playRhodesNote(ctx, bus, t, 369.99, 0.38, 0.22, 0.04, true);
      playRhodesNote(ctx, bus, t + 0.038, 293.66, 0.62, 0.29, -0.14, true);
      playRhodesNote(ctx, bus, t + 0.038, 146.83, 0.56, 0.14, -0.05, true);
  }
}

export function playResetSound(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  switch (currentProfile) {
    case 'bowl':
      playBowlVoice(ctx, bus, t, 146.83, 1.15, 0.42, -0.08);
      return;
    case 'marimba':
      playMarimbaVoice(ctx, bus, t, 293.66, 0.16, 0.34, -0.2);
      playMarimbaVoice(ctx, bus, t + 0.08, 261.63, 0.16, 0.36, 0.0);
      playMarimbaVoice(ctx, bus, t + 0.16, 220.0, 0.26, 0.42, 0.2);
      return;
    case 'minimal':
      playMinimalPulse(ctx, bus, t, 118, 60, 0, 0.06, 0.44, -0.08);
      playMinimalPulse(ctx, bus, t + 0.085, 96, 50, 392, 0.09, 0.46, 0.08);
      return;
    case 'stone':
      playModalHit(ctx, bus, t, 640, 22, 0.055, 0.42, -0.25, 1.5);
      playModalHit(ctx, bus, t + 0.07, 520, 20, 0.065, 0.46, 0.0, 1.55);
      playModalHit(ctx, bus, t + 0.15, 390, 18, 0.11, 0.55, 0.22, 1.62);
      return;
    default:
      playRhodesNote(ctx, bus, t, 164.81, 0.3, 0.27, -0.12, true);
      playNoiseLayer(ctx, bus, t, 'bandpass', 280, 1.2, 0.022, 0.08, -0.1);
      playRhodesNote(ctx, bus, t + 0.11, 146.83, 0.48, 0.29, 0.08, true);
      playNoiseLayer(ctx, bus, t + 0.11, 'bandpass', 240, 1.2, 0.024, 0.09, 0.08);
  }
}

export function playPhaseTransitionSound(targetPhase: PhaseType): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, bus } = ready;
  const t = ctx.currentTime + 0.01;

  if (currentProfile === 'bowl') {
    if (targetPhase === 'focus') {
      playBowlVoice(ctx, bus, t, 220.0, 1.6, 0.32, -0.25);
      playBowlVoice(ctx, bus, t + 0.18, 329.63, 1.5, 0.26, 0.28);
    } else if (targetPhase === 'shortBreak') {
      playBowlVoice(ctx, bus, t, 196.0, 1.5, 0.36, 0.16);
      playBowlVoice(ctx, bus, t + 0.22, 146.83, 1.65, 0.3, -0.18);
    } else {
      playBowlVoice(ctx, bus, t, 146.83, 2.35, 0.32, -0.42);
      playBowlVoice(ctx, bus, t + 0.28, 220.0, 2.15, 0.26, 0.42);
      playBowlVoice(ctx, bus, t + 0.62, 293.66, 1.85, 0.18, 0.0);
    }
    return;
  }

  if (currentProfile === 'marimba') {
    if (targetPhase === 'focus') {
      const notes = [
        { f: 349.23, dt: 0, p: -0.35 },
        { f: 440.0, dt: 0.08, p: -0.1 },
        { f: 523.25, dt: 0.16, p: 0.15 },
        { f: 659.25, dt: 0.28, p: 0.38 },
      ];
      notes.forEach((m) => playMarimbaVoice(ctx, bus, t + m.dt, m.f, 0.24, 0.36, m.p));
    } else if (targetPhase === 'shortBreak') {
      const notes = [
        { f: 523.25, dt: 0, p: 0.28 },
        { f: 440.0, dt: 0.11, p: 0.0 },
        { f: 349.23, dt: 0.22, p: -0.28 },
      ];
      notes.forEach((m) => playMarimbaVoice(ctx, bus, t + m.dt, m.f, 0.28, 0.36, m.p));
    } else {
      [261.63, 329.63, 349.23, 440.0, 523.25, 659.25].forEach((f, i) => {
        playMarimbaVoice(ctx, bus, t + i * 0.075, f, 0.32, 0.34, -0.5 + i * 0.2);
      });
    }
    return;
  }

  if (currentProfile === 'minimal') {
    if (targetPhase === 'focus') {
      playMinimalPulse(ctx, bus, t, 110, 56, 587, 0.1, 0.4, -0.18);
      playMinimalPulse(ctx, bus, t + 0.1, 134, 64, 880, 0.14, 0.44, 0.18);
    } else if (targetPhase === 'shortBreak') {
      playMinimalPulse(ctx, bus, t, 124, 58, 659, 0.1, 0.38, 0.18);
      playMinimalPulse(ctx, bus, t + 0.12, 98, 48, 440, 0.15, 0.42, -0.18);
    } else {
      playMinimalPulse(ctx, bus, t, 104, 52, 523, 0.16, 0.38, -0.35);
      playMinimalPulse(ctx, bus, t + 0.11, 118, 56, 659, 0.16, 0.38, 0.0);
      playMinimalPulse(ctx, bus, t + 0.22, 132, 62, 784, 0.22, 0.4, 0.35);
    }
    return;
  }

  if (currentProfile === 'stone') {
    if (targetPhase === 'focus') {
      playModalHit(ctx, bus, t, 520, 22, 0.08, 0.52, -0.35, 1.55);
      playModalHit(ctx, bus, t + 0.095, 760, 26, 0.07, 0.5, 0.05, 1.5);
      playModalHit(ctx, bus, t + 0.24, 1020, 28, 0.085, 0.48, 0.38, 1.42);
    } else if (targetPhase === 'shortBreak') {
      playModalHit(ctx, bus, t, 460, 18, 0.11, 0.55, 0.22, 1.68);
      playModalHit(ctx, bus, t + 0.17, 320, 16, 0.15, 0.62, -0.2, 1.72);
    } else {
      const hits = [
        { f: 340, dt: 0, p: -0.6 },
        { f: 480, dt: 0.11, p: -0.3 },
        { f: 620, dt: 0.22, p: 0.0 },
        { f: 780, dt: 0.34, p: 0.3 },
        { f: 520, dt: 0.49, p: 0.55 },
      ];
      hits.forEach((h) => playModalHit(ctx, bus, t + h.dt, h.f, 22, 0.11, 0.54, h.p, 1.55));
    }
    return;
  }

  // Pixel Rhodes
  if (targetPhase === 'focus') {
    playRhodesNote(ctx, bus, t, 146.83, 0.78, 0.2, -0.25, true);
    playRhodesNote(ctx, bus, t + 0.03, 293.66, 0.66, 0.26, -0.3, false);
    playRhodesNote(ctx, bus, t + 0.12, 440.0, 0.68, 0.25, 0.1, false);
    playRhodesNote(ctx, bus, t + 0.22, 659.25, 0.64, 0.12, 0.42, true);
  } else if (targetPhase === 'shortBreak') {
    playRhodesNote(ctx, bus, t, 369.99, 0.44, 0.2, 0.28, true);
    playRhodesNote(ctx, bus, t, 440.0, 0.42, 0.18, 0.12, true);
    playRhodesNote(ctx, bus, t + 0.15, 329.63, 0.48, 0.2, 0.0, true);
    playRhodesNote(ctx, bus, t + 0.15, 277.18, 0.48, 0.19, -0.12, true);
    playRhodesNote(ctx, bus, t + 0.3, 246.94, 0.72, 0.26, -0.22, true);
  } else {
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

// Alarma relajante #4: Horizonte — olas en espejo sobre pad cálido D3 + A3 (~3.6s)
export function playAlarmHorizonte(): void {
  const ready = getReadyAudio('rhodes', true);
  if (!ready) return;
  const { ctx, bus } = ready;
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

function playAlarmBowl(): void {
  const ready = getReadyAudio('bowl', true);
  if (!ready) return;
  const { ctx, bus } = ready;
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(1.0, now);
  const t = now + 0.015;
  playBowlVoice(ctx, bus, t, 174.61, 2.6, 0.38, -0.28);
  playBowlVoice(ctx, bus, t + 1.45, 261.63, 2.3, 0.32, 0.28);
}

function playAlarmMarimba(): void {
  const ready = getReadyAudio('marimba', true);
  if (!ready) return;
  const { ctx, bus } = ready;
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(1.0, now);
  const t = now + 0.015;
  const pat: readonly [number, number][] = [
    [349.23, 0.0], [440.0, 0.16], [523.25, 0.32], [440.0, 0.48],
    [329.63, 0.72], [440.0, 0.88], [523.25, 1.04],
    [293.66, 1.44], [392.0, 1.6], [493.88, 1.76], [392.0, 1.92],
    [349.23, 2.24], [440.0, 2.42], [523.25, 2.6], [349.23, 2.86],
  ];
  pat.forEach(([f, dt], i) => {
    playMarimbaVoice(ctx, bus, t + dt, f, 0.26, i === pat.length - 1 ? 0.38 : 0.3, (i % 3 - 1) * 0.25);
  });
}

function playAlarmMinimal(): void {
  const ready = getReadyAudio('minimal', true);
  if (!ready) return;
  const { ctx, bus } = ready;
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(1.0, now);
  const t = now + 0.015;
  [0.0, 0.18, 1.05, 1.23, 2.1, 2.28].forEach((dt, idx) => {
    const isSecond = idx % 2 === 1;
    playMinimalPulse(
      ctx,
      bus,
      t + dt,
      isSecond ? 128 : 108,
      isSecond ? 58 : 50,
      isSecond ? 659 : 523,
      0.14,
      0.42,
      isSecond ? 0.15 : -0.15,
    );
  });
}

function playAlarmStone(): void {
  const ready = getReadyAudio('stone', true);
  if (!ready) return;
  const { ctx, bus } = ready;
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(1.0, now);
  const t = now + 0.015;
  [0.0, 0.22, 0.95, 1.17, 1.9, 2.12, 2.85].forEach((dt, idx) => {
    const f = idx % 2 === 0 ? 490 : 565;
    playModalHit(
      ctx,
      bus,
      t + dt,
      f,
      20,
      0.12,
      idx % 2 === 0 ? 0.58 : 0.44,
      idx % 2 === 0 ? -0.18 : 0.18,
      1.62,
    );
  });
}

export function stopAlarmAudio(): void {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  for (const fx of Object.values(buses)) {
    if (!fx) continue;
    fx.alarm.gain.cancelScheduledValues(now);
    fx.alarm.gain.setTargetAtTime(0.0001, now, 0.05);
  }
}

export function playPhaseComplete(_completedPhase: PhaseType, _nextPhase?: PhaseType): void {
  switch (currentProfile) {
    case 'bowl':
      playAlarmBowl();
      return;
    case 'marimba':
      playAlarmMarimba();
      return;
    case 'minimal':
      playAlarmMinimal();
      return;
    case 'stone':
      playAlarmStone();
      return;
    default:
      playAlarmHorizonte();
  }
}
