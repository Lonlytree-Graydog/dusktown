/**
 * Pointer-lock mouse input is not always clean. Chromium on Windows can emit a
 * huge movementX/Y spike from high-polling mice, and a large delta often arrives
 * immediately after re-locking the pointer. Raw, accelerated deltas also
 * over-rotate fast turns. The browser should be asked for unadjusted movement;
 * this guard is the second line of defence.
 *
 * The filter is intentionally conservative: a genuine fast flick consists of a
 * sequence of large deltas and quickly raises the rolling average, while a
 * single hot-plug spike is discarded. Once input has been idle, the first
 * sample is dropped because that is where the re-acquire jump normally lives.
 */
export class LookGuard {
  constructor(options = {}) {
    this.config = {
      recoveryMs: 120,
      stallMs: 260,
      maxStep: 180,
      spikeFloor: 240,
      spikeRatio: 5.0,
      spikeMaxGapMs: 80,
      historySize: 8,
      ...options,
    };
    this.recoveryUntil = 0;
    this.lastTime = 0;
    this.history = [];
    this.stats = {
      accepted: 0,
      recovered: 0,
      stalled: 0,
      spikes: 0,
      clamped: 0,
    };
  }

  _now(now) {
    return typeof now === 'number' ? now : performance.now();
  }

  /** Prime a new input stream without hiding the first legitimate drag. */
  prime(now = performance.now()) {
    this.recoveryUntil = now;
    this.lastTime = now;
    this.history.length = 0;
  }

  /** Start a stream after re-acquiring pointer lock or browser focus. */
  arm(now = performance.now()) {
    this.recoveryUntil = now + this.config.recoveryMs;
    this.lastTime = now;
    this.history.length = 0;
  }

  reset(now = performance.now()) {
    this.recoveryUntil = 0;
    this.lastTime = now;
    this.history.length = 0;
  }

  _average() {
    if (this.history.length === 0) return 0;
    let sum = 0;
    for (const value of this.history) sum += value;
    return sum / this.history.length;
  }

  /**
   * @returns {{x: number, y: number}}
   */
  apply(dx, dy, now = performance.now()) {
    const cfg = this.config;
    const time = this._now(now);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      return { x: 0, y: 0 };
    }

    if (time < this.recoveryUntil) {
      this.lastTime = time;
      this.history.length = 0;
      this.stats.recovered++;
      return { x: 0, y: 0 };
    }

    const gap = this.lastTime > 0 ? time - this.lastTime : 0;
    this.lastTime = time;
    const magnitude = Math.hypot(dx, dy);
    if (magnitude < 1e-6) return { x: 0, y: 0 };

    // A resume / relock frequently produces one giant delta after a quiet gap.
    // Drop exactly that first suspicious sample rather than the whole gesture.
    if (gap > cfg.stallMs) {
      this.history.length = 0;
      this.stats.stalled++;
      return { x: 0, y: 0 };
    }

    const average = this._average();
    if (
      this.history.length >= 3
      && magnitude > cfg.spikeFloor
      && average > 0
      && magnitude > average * cfg.spikeRatio
      && gap < cfg.spikeMaxGapMs
    ) {
      // Keep the rolling history untouched so the next real sample is not
      // judged against the spike itself.
      this.stats.spikes++;
      return { x: 0, y: 0 };
    }

    let x = dx;
    let y = dy;
    let safeMagnitude = magnitude;
    if (safeMagnitude > cfg.maxStep) {
      const scale = cfg.maxStep / safeMagnitude;
      x *= scale;
      y *= scale;
      safeMagnitude = cfg.maxStep;
      this.stats.clamped++;
    }

    this.history.push(safeMagnitude);
    if (this.history.length > cfg.historySize) this.history.shift();
    this.stats.accepted++;
    return { x, y };
  }
}
