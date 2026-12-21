import type { PhaseType } from './pomodoro';

const VIEW_SIZE = 360;
const CX = 180;
const CY = 180;
const BASE_RADIUS = 132;
const ACTIVE_AMPLITUDE = 7.8;
const ALARM_AMPLITUDE = 9.0;
const BREATH_AMPLITUDE = 2.2;
const ALARM_BREATH_AMPLITUDE = 3.2;
const LOBE_COUNT = 12;
const WAVE_SPEED = 1.9; // rad/s
const ALARM_WAVE_SPEED = 1.45; // rad/s
const BREATH_SPEED = 1.25; // rad/s
const SAMPLE_STEPS = 144;
const COLOR_TRANSITION_SEC = 0.36;

type RGB = readonly [number, number, number];

const PHASE_PALETTES: Record<PhaseType, { track: RGB; active: RGB }> = {
  focus: {
    track: [27, 59, 45],
    active: [124, 232, 181],
  },
  shortBreak: {
    track: [78, 35, 27],
    active: [255, 112, 88],
  },
  longBreak: {
    track: [49, 39, 88],
    active: [200, 182, 255],
  },
};

function lerpRgb(from: RGB, to: RGB, t: number): [number, number, number] {
  return [
    Math.round(from[0] + (to[0] - from[0]) * t),
    Math.round(from[1] + (to[1] - from[1]) * t),
    Math.round(from[2] + (to[2] - from[2]) * t),
  ];
}

function rgbString(c: RGB): string {
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export class FluidOrbController {
  private readonly stage: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly scale: number;
  private readonly reducedMotionQuery: MediaQueryList;

  private progress = 0;
  private holdProgress: number | null = null;
  private isRunning = false;
  private isAlarmActive = false;
  private alarmGlow = 0;
  private wavePhase = 0;
  private breathPhase = 0;
  private currentAmplitude = 0;
  private impulseBoost = 0;
  private rafId: number | null = null;
  private pulseRafId: number | null = null;
  private lastFrameTime: number | null = null;
  private suspended = false;
  private lastAriaPct: number | null = null;
  private lastRunningClass: boolean | null = null;

  private targetPhase: PhaseType = 'focus';
  private fromTrack: RGB = PHASE_PALETTES.focus.track;
  private fromActive: RGB = PHASE_PALETTES.focus.active;
  private toTrack: RGB = PHASE_PALETTES.focus.track;
  private toActive: RGB = PHASE_PALETTES.focus.active;
  private currentTrack: [number, number, number] = [...PHASE_PALETTES.focus.track];
  private currentActive: [number, number, number] = [...PHASE_PALETTES.focus.active];
  private colorTransitionT = 1;

  private onFrameCallback: (() => void) | null = null;

  constructor(stage: HTMLElement, canvas: HTMLCanvasElement) {
    this.stage = stage;
    this.canvas = canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(VIEW_SIZE * dpr);
    this.canvas.height = Math.round(VIEW_SIZE * dpr);
    this.scale = this.canvas.width / VIEW_SIZE;
    this.ctx = this.canvas.getContext('2d');
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotionQuery.addEventListener('change', this.handleMotionChange);
    this.draw();
  }

  public setFrameCallback(cb: () => void): void {
    this.onFrameCallback = cb;
  }

  public setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) {
      return;
    }
    this.suspended = suspended;
    if (suspended) {
      this.stopLoop();
      return;
    }
    this.draw();
    if (this.shouldKeepAnimating() && this.rafId === null) {
      this.startLoop();
    }
  }

  public setPhase(phase: PhaseType): void {
    if (phase === this.targetPhase) {
      return;
    }
    this.targetPhase = phase;
    const palette = PHASE_PALETTES[phase];
    if (this.reducedMotionQuery.matches) {
      this.fromTrack = palette.track;
      this.fromActive = palette.active;
      this.toTrack = palette.track;
      this.toActive = palette.active;
      this.currentTrack = [...palette.track];
      this.currentActive = [...palette.active];
      this.colorTransitionT = 1;
      if (!this.suspended) {
        this.draw();
      }
      return;
    }
    this.fromTrack = [...this.currentTrack];
    this.fromActive = [...this.currentActive];
    this.toTrack = palette.track;
    this.toActive = palette.active;
    this.colorTransitionT = 0;
    this.ensureLoop();
  }

  public setState(progress: number, isRunning: boolean): void {
    this.progress = Math.max(0, Math.min(1, progress));
    this.isRunning = isRunning;

    const pct = Math.round(this.progress * 100);
    if (this.lastAriaPct !== pct) {
      this.lastAriaPct = pct;
      this.stage.setAttribute('aria-valuenow', String(pct));
    }
    if (this.lastRunningClass !== isRunning) {
      this.lastRunningClass = isRunning;
      this.stage.classList.toggle('is-running', isRunning);
    }

    if (this.suspended) {
      return;
    }

    this.draw();

    if (this.shouldKeepAnimating() && this.rafId === null) {
      this.startLoop();
    }
  }

  public setHoldProgress(progress: number | null): void {
    const next = progress === null ? null : Math.max(0, Math.min(1, progress));
    if (this.holdProgress === next) {
      return;
    }
    this.holdProgress = next;
    if (!this.suspended) {
      this.draw();
    }
  }

  public setAlarmActive(active: boolean): void {
    if (this.isAlarmActive === active) {
      return;
    }
    this.isAlarmActive = active;
    if (this.reducedMotionQuery.matches) {
      this.alarmGlow = active ? 1 : 0;
      if (!this.suspended) {
        this.draw();
      }
      return;
    }
    if (active) {
      this.impulseBoost = Math.max(this.impulseBoost, 4.6);
    }
    this.ensureLoop();
  }

  public triggerAlarmPulse(): void {
    if (!this.reducedMotionQuery.matches && !this.suspended) {
      this.impulseBoost = 4.6;
      this.ensureLoop();
    }
    this.restartPulseClass('pulse-start');
  }

  public triggerStartPulse(): void {
    if (!this.reducedMotionQuery.matches && !this.suspended) {
      this.impulseBoost = 5.2;
      this.ensureLoop();
    }
    this.restartPulseClass('pulse-start');
  }

  public triggerPausePulse(): void {
    if (!this.reducedMotionQuery.matches && !this.suspended) {
      this.impulseBoost = -3.8;
      this.ensureLoop();
    }
    this.restartPulseClass('pulse-pause');
  }

  public destroy(): void {
    this.stopLoop();
    if (this.pulseRafId !== null) {
      cancelAnimationFrame(this.pulseRafId);
      this.pulseRafId = null;
    }
    this.reducedMotionQuery.removeEventListener('change', this.handleMotionChange);
  }

  private restartPulseClass(className: 'pulse-start' | 'pulse-pause'): void {
    if (this.pulseRafId !== null) {
      cancelAnimationFrame(this.pulseRafId);
      this.pulseRafId = null;
    }
    this.stage.classList.remove('pulse-start', 'pulse-pause');
    this.pulseRafId = requestAnimationFrame(() => {
      this.pulseRafId = null;
      this.stage.classList.add(className);
    });
  }

  private shouldKeepAnimating(): boolean {
    if (this.suspended) {
      return false;
    }
    if (this.colorTransitionT < 1) {
      return true;
    }
    if (this.isRunning) {
      return true;
    }
    if (this.reducedMotionQuery.matches) {
      return false;
    }
    if (this.isAlarmActive || this.alarmGlow > 0.01) {
      return true;
    }
    return this.currentAmplitude > 0.08 || Math.abs(this.impulseBoost) > 0.08;
  }

  private ensureLoop(): void {
    if (this.suspended) {
      return;
    }
    if (this.rafId === null) {
      this.startLoop();
    }
  }

  private handleMotionChange = (): void => {
    if (this.reducedMotionQuery.matches) {
      this.currentAmplitude = 0;
      this.impulseBoost = 0;
      this.alarmGlow = this.isAlarmActive ? 1 : 0;
      this.currentTrack = [...this.toTrack];
      this.currentActive = [...this.toActive];
      this.colorTransitionT = 1;
    }
    this.draw();
    if (this.shouldKeepAnimating() && this.rafId === null) {
      this.startLoop();
    }
  };

  private traceArc(
    ctx: CanvasRenderingContext2D,
    startAngle: number,
    sweepAngle: number,
    closed: boolean,
    amplitude: number,
    breathOffset: number,
  ): void {
    const steps = Math.max(2, Math.round((Math.abs(sweepAngle) / (Math.PI * 2)) * SAMPLE_STEPS));
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const theta = startAngle + (sweepAngle * i) / steps;
      const r =
        BASE_RADIUS +
        breathOffset +
        amplitude * Math.sin(theta * LOBE_COUNT + this.wavePhase);
      const x = CX + Math.cos(theta) * r;
      const y = CY + Math.sin(theta) * r;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    if (closed) {
      ctx.closePath();
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    const reduced = this.reducedMotionQuery.matches;
    const rawAmplitude = reduced ? 0 : Math.max(0, this.currentAmplitude + this.impulseBoost);
    const breathOffset =
      !reduced && this.isAlarmActive
        ? Math.sin(this.breathPhase) * ALARM_BREATH_AMPLITUDE * Math.min(1, this.currentAmplitude / ALARM_AMPLITUDE)
        : !reduced && this.isRunning
          ? Math.sin(this.breathPhase) * BREATH_AMPLITUDE * (this.currentAmplitude / ACTIVE_AMPLITUDE)
          : !reduced && this.impulseBoost < 0
            ? this.impulseBoost * 1.15
            : 0;

    if (this.colorTransitionT < 1) {
      const eased = 1 - Math.pow(1 - this.colorTransitionT, 3);
      this.currentTrack = lerpRgb(this.fromTrack, this.toTrack, eased);
      this.currentActive = lerpRgb(this.fromActive, this.toActive, eased);
    }

    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.clearRect(0, 0, VIEW_SIZE, VIEW_SIZE);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Track completo (aro lobulado de fondo)
    this.traceArc(ctx, -Math.PI / 2, Math.PI * 2, true, rawAmplitude, breathOffset);
    ctx.lineWidth = 9;
    ctx.strokeStyle = rgbString(this.currentTrack);
    ctx.stroke();

    // Arco activo: progreso de retención, anillo completo en alarma o tiempo restante en sentido horario
    const activeRatio =
      this.holdProgress !== null
        ? this.holdProgress
        : this.isAlarmActive
          ? 1
          : Math.max(0, Math.min(1, 1 - this.progress));
    if (activeRatio <= 0.002) {
      return;
    }

    const activeColor = this.currentActive;
    if (activeRatio >= 0.999) {
      if (this.alarmGlow > 0.01) {
        ctx.lineWidth = 26;
        ctx.strokeStyle = `rgba(${activeColor[0]},${activeColor[1]},${activeColor[2]},${(0.08 * this.alarmGlow).toFixed(3)})`;
        ctx.stroke();
        ctx.lineWidth = 16;
        ctx.strokeStyle = `rgba(${activeColor[0]},${activeColor[1]},${activeColor[2]},${(0.18 * this.alarmGlow).toFixed(3)})`;
        ctx.stroke();
      }
      ctx.lineWidth = this.holdProgress !== null ? 11 : 9;
      ctx.strokeStyle = rgbString(activeColor);
      ctx.stroke();
      return;
    }

    ctx.lineWidth = this.holdProgress !== null ? 11 : 9;
    ctx.strokeStyle = rgbString(activeColor);
    this.traceArc(ctx, -Math.PI / 2, activeRatio * Math.PI * 2, false, rawAmplitude, breathOffset);
    ctx.stroke();
  }

  private startLoop(): void {
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      const prev = this.lastFrameTime ?? now;
      const dt = Math.min(0.08, Math.max(0, (now - prev) / 1000));
      this.lastFrameTime = now;

      if (this.colorTransitionT < 1) {
        this.colorTransitionT = Math.min(1, this.colorTransitionT + dt / COLOR_TRANSITION_SEC);
      }

      if (!this.reducedMotionQuery.matches) {
        const targetAmp = this.isAlarmActive ? ALARM_AMPLITUDE : this.isRunning ? ACTIVE_AMPLITUDE : 0;
        const smooth = 1 - Math.exp(-dt * 5.5);
        this.currentAmplitude += (targetAmp - this.currentAmplitude) * smooth;
        if (Math.abs(targetAmp - this.currentAmplitude) < 0.02) {
          this.currentAmplitude = targetAmp;
        }

        const targetGlow = this.isAlarmActive ? 1 : 0;
        const glowSmooth = 1 - Math.exp(-dt * (this.isAlarmActive ? 4.2 : 5.2));
        this.alarmGlow += (targetGlow - this.alarmGlow) * glowSmooth;
        if (Math.abs(targetGlow - this.alarmGlow) < 0.01) {
          this.alarmGlow = targetGlow;
        }

        // Decaimiento elástico del impulso táctil de gota de agua
        const impulseDecay = Math.exp(-dt * 4.4);
        this.impulseBoost *= impulseDecay;
        if (Math.abs(this.impulseBoost) < 0.03) {
          this.impulseBoost = 0;
        }

        if (this.isRunning || this.isAlarmActive || this.currentAmplitude > 0.08) {
          const speedBoost = 1 + Math.max(0, this.impulseBoost) * 0.16;
          const baseWaveSpeed = this.isAlarmActive ? ALARM_WAVE_SPEED : WAVE_SPEED;
          this.wavePhase += dt * baseWaveSpeed * speedBoost;
          this.breathPhase += dt * BREATH_SPEED;
        }
      } else {
        this.currentAmplitude = 0;
        this.impulseBoost = 0;
        this.alarmGlow = this.isAlarmActive ? 1 : 0;
      }

      if (this.isRunning && this.onFrameCallback) {
        this.onFrameCallback();
      } else {
        this.draw();
      }

      if (this.shouldKeepAnimating()) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
        this.lastFrameTime = null;
        this.draw();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastFrameTime = null;
  }
}
