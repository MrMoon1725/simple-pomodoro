const CX = 180;
const CY = 180;
const BASE_RADIUS = 132;
const ACTIVE_AMPLITUDE = 7.8;
const BREATH_AMPLITUDE = 2.2;
const LOBE_COUNT = 12;
const WAVE_SPEED = 1.9; // rad/s
const BREATH_SPEED = 1.25; // rad/s
const SAMPLE_STEPS = 144;

export class FluidOrbController {
  private readonly stage: HTMLElement;
  private readonly trackPath: SVGPathElement;
  private readonly activePath: SVGPathElement;
  private readonly reducedMotionQuery: MediaQueryList;

  private progress = 0;
  private holdProgress: number | null = null;
  private isRunning = false;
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
  private onFrameCallback: (() => void) | null = null;

  constructor(
    stage: HTMLElement,
    trackPath: SVGPathElement,
    activePath: SVGPathElement,
  ) {
    this.stage = stage;
    this.trackPath = trackPath;
    this.activePath = activePath;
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
    if (this.isRunning) {
      return true;
    }
    if (this.reducedMotionQuery.matches) {
      return false;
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
    }
    this.draw();
    if (this.shouldKeepAnimating() && this.rafId === null) {
      this.startLoop();
    }
  };

  private pointAt(theta: number, amplitude: number, breathOffset: number): [number, number] {
    const r =
      BASE_RADIUS +
      breathOffset +
      amplitude * Math.sin(theta * LOBE_COUNT + this.wavePhase);
    return [CX + Math.cos(theta) * r, CY + Math.sin(theta) * r];
  }

  private buildPath(
    startAngle: number,
    sweepAngle: number,
    closed: boolean,
    amplitude: number,
    breathOffset: number,
  ): string {
    const steps = Math.max(2, Math.round((Math.abs(sweepAngle) / (Math.PI * 2)) * SAMPLE_STEPS));
    const commands: string[] = [];

    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const theta = startAngle + sweepAngle * t;
      const [x, y] = this.pointAt(theta, amplitude, breathOffset);
      commands.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }

    if (closed) {
      commands.push('Z');
    }
    return commands.join(' ');
  }

  private draw(): void {
    const reduced = this.reducedMotionQuery.matches;
    const rawAmplitude = reduced ? 0 : Math.max(0, this.currentAmplitude + this.impulseBoost);
    const breathOffset =
      !reduced && this.isRunning
        ? Math.sin(this.breathPhase) * BREATH_AMPLITUDE * (this.currentAmplitude / ACTIVE_AMPLITUDE)
        : !reduced && this.impulseBoost < 0
          ? this.impulseBoost * 1.15
          : 0;

    // Track completo (aro lobulado de fondo)
    const trackD = this.buildPath(-Math.PI / 2, Math.PI * 2, true, rawAmplitude, breathOffset);
    this.trackPath.setAttribute('d', trackD);

    // Arco activo: progreso de retención (si está activo) o tiempo restante en sentido horario
    const activeRatio =
      this.holdProgress !== null
        ? this.holdProgress
        : Math.max(0, Math.min(1, 1 - this.progress));
    if (activeRatio <= 0.002) {
      this.activePath.setAttribute('d', '');
      this.activePath.style.opacity = '0';
      return;
    }

    this.activePath.style.opacity = '1';
    if (activeRatio >= 0.999) {
      this.activePath.setAttribute('d', trackD);
      return;
    }

    const sweep = activeRatio * Math.PI * 2;
    this.activePath.setAttribute(
      'd',
      this.buildPath(-Math.PI / 2, sweep, false, rawAmplitude, breathOffset),
    );
  }

  private startLoop(): void {
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      const prev = this.lastFrameTime ?? now;
      const dt = Math.min(0.08, Math.max(0, (now - prev) / 1000));
      this.lastFrameTime = now;

      if (!this.reducedMotionQuery.matches) {
        const targetAmp = this.isRunning ? ACTIVE_AMPLITUDE : 0;
        const smooth = 1 - Math.exp(-dt * 5.5);
        this.currentAmplitude += (targetAmp - this.currentAmplitude) * smooth;
        if (Math.abs(targetAmp - this.currentAmplitude) < 0.02) {
          this.currentAmplitude = targetAmp;
        }

        // Decaimiento elástico del impulso táctil de gota de agua
        const impulseDecay = Math.exp(-dt * 4.4);
        this.impulseBoost *= impulseDecay;
        if (Math.abs(this.impulseBoost) < 0.03) {
          this.impulseBoost = 0;
        }

        if (this.isRunning || this.currentAmplitude > 0.08) {
          const speedBoost = 1 + Math.max(0, this.impulseBoost) * 0.16;
          this.wavePhase += dt * WAVE_SPEED * speedBoost;
          this.breathPhase += dt * BREATH_SPEED;
        }
      } else {
        this.currentAmplitude = 0;
        this.impulseBoost = 0;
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
