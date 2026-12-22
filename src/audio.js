// iOS Safari silences Web Audio while the hardware ring/silent switch is on.
// Playing a looping, silent HTMLAudioElement moves the page into the media
// "playback" session, which keeps the game audible in silent mode. Other
// platforms do not need this and would only get a needless media session.
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const SILENT_WAV = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

// Recorded sound samples bundled from public/sounds (all CC0; sources and
// licences: THIRD_PARTY_NOTICES.md). Every sound in the game plays one of
// these recordings; `volume` mixes the clips to target levels (the files are
// normalised by the build step, `volume` sets each sound's place in the mix).
// The container-opening one-shots are keyed by container kind. The synthesised
// methods further down remain only as an offline fallback when a sample has
// not loaded yet or cannot be fetched/decoded.
const SOUND_FILES = {
  // container opening one-shots (keyed by container kind)
  safe: { file: 'sounds/safe-open.wav', volume: 0.39 },
  manhole: { file: 'sounds/manhole-open.wav', volume: 0.36 },
  package: { file: 'sounds/package-open.wav', volume: 0.45 },
  'trash-can': { file: 'sounds/trash-open.wav', volume: 0.4 },
  // looping work sounds while a container is being opened
  'safe-work': { file: 'sounds/safe-work.wav', volume: 0.46 },
  'package-work': { file: 'sounds/package-work.wav', volume: 0.66 },
  'manhole-work': { file: 'sounds/manhole-work.wav', volume: 0.5, rate: 0.85 },
  'trash-can-work': { file: 'sounds/trash-work.wav', volume: 0.58 },
  // evening outdoor ambience loop
  ambience: { file: 'sounds/ambience.wav', volume: 0.26 },
  // Running breath loop layered over footsteps while sprinting near top
  // speed. The Freesound preview is much quieter than the normalised WAVs
  // (peak ~0.115), so its mix gain lifts it to a soft under-layer behind the
  // footsteps without clipping (peak ~0.32 before the 0.85 master bus).
  'sprint-breath': { file: 'sounds/sprint-breath.mp3', volume: 2.8 },
  // footsteps: stone (pavement / road) and sand (park), per-file levels matched
  'step-stone-1': { file: 'sounds/step-stone-1.wav', volume: 0.52 },
  'step-stone-2': { file: 'sounds/step-stone-2.wav', volume: 0.47 },
  'step-stone-3': { file: 'sounds/step-stone-3.wav', volume: 0.38 },
  'step-stone-4': { file: 'sounds/step-stone-4.wav', volume: 0.52 },
  'step-sand-1': { file: 'sounds/step-sand-1.wav', volume: 0.67 },
  'step-sand-2': { file: 'sounds/step-sand-2.wav', volume: 0.6 },
  'step-sand-3': { file: 'sounds/step-sand-3.wav', volume: 0.77 },
  'step-sand-4': { file: 'sounds/step-sand-4.wav', volume: 0.77 },
  // landing thuds and body hits
  'land-1': { file: 'sounds/land-1.wav', volume: 0.42 },
  'land-2': { file: 'sounds/land-2.wav', volume: 0.45 },
  'hit-1': { file: 'sounds/hit-1.wav', volume: 0.4 },
  'hit-2': { file: 'sounds/hit-2.wav', volume: 0.58 },
  // pickup / UI / interaction feedback
  'pickup-1': { file: 'sounds/pickup-1.wav', volume: 0.86 },
  'pickup-2': { file: 'sounds/pickup-2.wav', volume: 1.05 },
  'ui-click': { file: 'sounds/ui-click.wav', volume: 0.24 },
  talk: { file: 'sounds/talk.wav', volume: 0.55 },
  vending: { file: 'sounds/vending.wav', volume: 0.4 },
  trade: { file: 'sounds/trade.wav', volume: 0.95 },
  'wish-success': { file: 'sounds/wish-success.wav', volume: 0.44 },
  'wish-fail': { file: 'sounds/wish-fail.wav', volume: 0.33 },
  'round-end': { file: 'sounds/round-end.wav', volume: 0.58 },
};

// Fire-and-forget handle for a voice playing in the Android app's native
// AudioTrack mixer (window.DuskTownAudio, LowLatencyAudio.java). Mirrors the
// small part of the Web Audio AudioBufferSourceNode API CityAudio uses:
// `stop(fadeMs)` fades the voice out in the native mixer.
class NativeVoice {
  constructor(bridge, handle) {
    this.nativeVoice = true;
    this._bridge = bridge;
    this.handle = handle;
    this._timer = 0;
    this._stopped = false;
  }

  stop(fadeMs = 20) {
    if (this._stopped) return;
    this._stopped = true;
    if (this._timer) {
      window.clearTimeout(this._timer);
      this._timer = 0;
    }
    try {
      this._bridge.stop(this.handle, Math.max(0, Math.round(Number(fadeMs) || 0)));
    } catch { /* ignore */ }
  }
}

/**
 * Sound world built from short recorded CC0 samples in public/sounds: steps,
 * landings, hits, pickups, container work/open sounds, barter, fountain,
 * UI and the evening ambience loop are all recordings. Synth routines are
 * kept only as a graceful fallback if a sample is not loaded yet or fails to
 * download.
 *
 * Mobile browsers suspend or interrupt an AudioContext whenever the page goes
 * to the background, the screen locks, another app takes audio, or a
 * fullscreen/orientation transition occurs. Some engines also refuse to
 * create a running context from a delayed synthetic `click`. The context is
 * therefore created lazily, resumed from every real user gesture (see
 * `unlock()` and the global gesture listeners in main.js), and every sound is
 * skipped while the context is not running so notes never pile up at a frozen
 * clock and burst all at once on resume.
 */
export class CityAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.brown = null;
    this.started = false;
    this.ambienceStarted = false;
    this.muted = false;
    this.volume = 1;
    this.fallbackLatency = 0;
    this.stepSources = new Set();
    this.iosSessionEl = null;
    this.iosSessionPlaying = false;
    this.samples = new Map();
    this.sampleLoads = new Map();
    this.decoder = null;
    this.workKind = null;
    this.workNextAt = 0;
    this.workStep = 0;
    this.workNodes = new Set();
    this.workLoopSource = null;
    this.ambienceSampleSrc = null;
    this.ambienceSampleGain = null;
    this.ambienceNativeHandle = 0;
    this.synthAmbienceGain = null;
    this.synthAmbienceSources = [];
    this.sprintBreathSource = null;
    this.sprintBreathGain = null;
    // The Android app injects a native low-latency mixer (MainActivity ->
    // LowLatencyAudio) that plays the bundled WAV samples through AudioTrack
    // instead of the WebView's slow Web Audio output. Keep Web Audio alive for
    // the loops it still handles (sprint-breath mp3), the synth fallbacks and
    // browsers/desktop.
    this.native = typeof window !== 'undefined' && window.DuskTownAudio ? window.DuskTownAudio : null;
    if (this.native) {
      try {
        this.native.stopAll();
        for (const [name, def] of Object.entries(SOUND_FILES)) {
          if (def.file.endsWith('.wav')) this.native.load(name, def.file);
        }
        this.native.setMaster(0.85 * this.volume);
        window.addEventListener('pagehide', () => {
          try { this.native?.stopAll(); } catch { /* ignore */ }
        });
      } catch {
        this.native = null;
      }
    }
    // Decode every bundled sample while the loading screen is up, through an
    // OfflineAudioContext (not gated by autoplay). The first tap after entering
    // the city then plays immediately instead of waiting on fetch + decode.
    this._preloadSamples();
  }

  // Create the graph on first use. Never leaves a half-built context behind so
  // a failed attempt (resource limit, autoplay block, WebView quirk) can be
  // retried on the next gesture.
  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state !== 'closed') return this.ctx;
      // The browser closed the context (memory pressure, long background,
      // audio hardware change). Drop the stale graph; ambience is rebuilt by
      // the caller because `started` stays set. Decoded AudioBuffers stay
      // cached so sounds remain instant after the rebuild.
      this.ctx = null;
      this.master = null;
      this.noise = null;
      this.brown = null;
      this.ambienceStarted = false;
      this.workLoopSource = null;
      this.ambienceSampleSrc = null;
      this.ambienceSampleGain = null;
      this.synthAmbienceGain = null;
      this.synthAmbienceSources = [];
      this.sprintBreathSource = null;
      this.sprintBreathGain = null;
      this.stepSources.clear();
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    let ctx;
    // 'interactive' asks the platform for the smallest output buffer, which is
    // what keeps touch-triggered effects in step with the finger on phones.
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      try {
        ctx = new AudioContext();
      } catch {
        return null;
      }
    }
    try {
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85 * this.volume;
      this.master.connect(ctx.destination);
      this.ctx = ctx;
    } catch {
      this.ctx = null;
      this.master = null;
      this.noise = null;
      this.brown = null;
      try { ctx.close(); } catch { /* ignore */ }
      return null;
    }
    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', () => this._handleStateChange());
    }
    this._preloadSamples();
    return ctx;
  }

  // Offline context used only to decode samples, so decoding does not depend
  // on the live context's autoplay state (or on it being alive at all).
  _ensureDecoder() {
    if (this.decoder) return this.decoder;
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Offline) return null;
    try {
      // 48 kHz matches the output rate of most Android audio hardware, so the
      // decoded buffers need no resampling on phones.
      this.decoder = new Offline(1, 1, 48000);
    } catch {
      this.decoder = null;
    }
    return this.decoder;
  }

  // ------------------------------------------------- recorded container sounds

  _sampleUrl(file) {
    try {
      return new URL(file, document.baseURI).href;
    } catch {
      return file;
    }
  }

  // Fetch + decode one sample once and cache the AudioBuffer. Any failure
  // resolves to null so callers keep using the synthesised fallback, and a
  // failed load is retried the next time the sample is requested.
  _loadSample(kind) {
    const def = SOUND_FILES[kind];
    if (!def) return Promise.resolve(null);
    if (this.samples.has(kind)) return Promise.resolve(this.samples.get(kind));
    if (this.sampleLoads.has(kind)) return this.sampleLoads.get(kind);
    const decoder = this._ensureDecoder() || (this.ctx && this.ctx.state !== 'closed' ? this.ctx : null);
    if (!decoder || typeof fetch !== 'function') {
      return Promise.resolve(null);
    }
    const job = (async () => {
      try {
        const response = await fetch(this._sampleUrl(def.file));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        const buffer = await new Promise((resolve, reject) => {
          // Older Safari only supports the callback form of decodeAudioData.
          const maybe = decoder.decodeAudioData(data, resolve, reject);
          if (maybe && typeof maybe.then === 'function') maybe.then(resolve, reject);
        });
        if (!buffer || !buffer.length) return null;
        this.samples.set(kind, buffer);
        return buffer;
      } catch {
        return null;
      } finally {
        this.sampleLoads.delete(kind);
      }
    })();
    this.sampleLoads.set(kind, job);
    return job;
  }

  _preloadSamples() {
    for (const kind of Object.keys(SOUND_FILES)) this._loadSample(kind);
  }

  // Resolve once the named samples have been decoded (or failed to load).
  // Used by the menu's sound audition buttons so the very first tap still
  // plays the recording instead of the synth fallback while files arrive.
  async waitForSamples(names = []) {
    try { this.unlock(); } catch { /* ignore */ }
    await this._resume();
    const loaded = await Promise.all(names.map((name) => this._loadSample(name)));
    if (this.native) {
      const wavs = names.filter((name) => SOUND_FILES[name]?.file.endsWith('.wav'));
      if (wavs.length) await this._waitForNativeSamples(wavs);
    }
    return loaded;
  }

  async _waitForNativeSamples(names, timeoutMs = 1500) {
    const startedAt = performance.now();
    while (performance.now() - startedAt < timeoutMs) {
      let allReady = true;
      for (const name of names) {
        try {
          if (!this.native.has(name)) { allReady = false; break; }
        } catch {
          return;
        }
      }
      if (allReady) return;
      await new Promise((resolve) => { window.setTimeout(resolve, 25); });
    }
  }

  // Play a recorded sample by name outside the game flow (menu auditioning).
  // `seconds > 0` loops the sample and stops it again after that long.
  preview(name, seconds = 0) {
    if (!this._canOutput()) return null;
    const src = this._playSample(name, { loop: seconds > 0 });
    if (src && seconds > 0) {
      if (src.nativeVoice) {
        src._timer = window.setTimeout(() => {
          src._timer = 0;
          src.stop(40);
        }, seconds * 1000);
      } else {
        try { src.stop(this.ctx.currentTime + seconds); } catch { /* ignore */ }
      }
    }
    return src;
  }

  // Schedule a recorded sample on the master bus. Returns the source node (or
  // native voice handle) so looping callers can stop it later, or null when
  // the buffer is not ready (or unknown) so the caller can fall back to synth.
  _playSample(name, { volume = 1, rate = 1, pan = 0, loop = false, lowpass = 0, when = 0, fadeIn = 0 } = {}) {
    const def = SOUND_FILES[name];
    if (!def || this.muted) return null;
    if (this.native && def.file.endsWith('.wav')) {
      const gain = Math.max(0, volume * def.volume);
      const playbackRate = rate * (def.rate || 1);
      let handle = 0;
      try {
        handle = this.native.play(
          name, gain, playbackRate, pan, Boolean(loop),
          Math.max(0, Math.round(fadeIn * 1000)), lowpass,
        );
      } catch { handle = 0; }
      if (handle > 0) return new NativeVoice(this.native, handle);
    }
    if (!this._canPlay()) return null;
    const buffer = this.samples.get(name);
    if (!buffer) {
      this._loadSample(name);
      return null;
    }
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = Boolean(loop);
    const playbackRate = rate * (def.rate || 1);
    if (playbackRate !== 1) src.playbackRate.value = playbackRate;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, volume * def.volume);
    let node = src;
    if (lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      filter.Q.value = 0.707;
      node.connect(filter);
      node = filter;
    }
    if (pan && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(panner);
      node = panner;
    }
    node.connect(gain).connect(this.master);
    src._volumeGain = gain;
    src.start(ctx.currentTime + Math.max(0, when));
    return src;
  }

  // Sprint breathing: a recorded breath loop layered over the footsteps once
  // the player has held near-top speed for three full seconds (the hold timer lives
  // in main.js). It fades in when the hold completes and fades out when they
  // slow down, pause or open a panel. Called every frame; cheap when steady.
  setSprintBreathing(active) {
    const want = Boolean(active) && this._canPlay();
    if (want) {
      if (this.sprintBreathSource) return;
      const def = SOUND_FILES['sprint-breath'];
      if (!def) return;
      const buffer = this.samples.get('sprint-breath');
      if (!buffer) {
        this._loadSample('sprint-breath');
        return;
      }
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      if (def.rate && def.rate !== 1) src.playbackRate.value = def.rate;
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const target = Math.max(0.0001, def.volume);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(target, now + 0.35);
      src.connect(gain).connect(this.master);
      src.start(now);
      this.sprintBreathSource = src;
      this.sprintBreathGain = gain;
      return;
    }
    this._stopSprintBreathing();
  }

  _stopSprintBreathing() {
    const src = this.sprintBreathSource;
    if (!src) return;
    const gain = this.sprintBreathGain;
    this.sprintBreathSource = null;
    this.sprintBreathGain = null;
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed' || !gain) {
      try { src.stop(); } catch { /* already finished */ }
      return;
    }
    const now = ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.1);
      src.stop(now + 0.5);
    } catch {
      try { src.stop(); } catch { /* already finished */ }
    }
  }

  _handleStateChange() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'running') {
      if (this.started && !this.ambienceStarted) this._startAmbience();
      return;
    }
    if (ctx.state === 'closed') return;
    // 'suspended' / 'interrupted'. Chrome (Android) and desktop engines often
    // allow a resume once the page has been activated; iOS needs a fresh
    // gesture, which the global listeners in main.js provide.
    if (document.visibilityState === 'visible') this._resume();
  }

  // Best-effort resume for every non-running state, including iOS's
  // 'interrupted' (phone call, Siri, another app playing audio), which the
  // old `state === 'suspended'` check missed. Never rejects.
  _resume() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return Promise.resolve();
    try {
      const result = ctx.resume();
      if (result && typeof result.then === 'function') {
        return result.then(() => {}, () => {});
      }
    } catch { /* ignore */ }
    return Promise.resolve();
  }

  // Call from a user gesture (pointer/touch/click/key). Cheap when already
  // running; creates the context or resumes a suspended/interrupted one when
  // not, and restarts the ambience if the context had been rebuilt.
  unlock() {
    try {
      const ctx = this._ensureContext();
      if (!ctx) return;
      this._ensureIOSSession();
      if (this.started && !this.ambienceStarted) this._startAmbience();
      this._resume();
    } catch { /* audio is best-effort; the next gesture retries */ }
  }

  // Resume an existing context without creating one. Used for lifecycle events
  // (page shown, window focused) that are not themselves user gestures.
  resume() {
    try {
      const ctx = this.ctx;
      if (!ctx || ctx.state === 'closed' || ctx.state === 'running') return;
      if (this.started && !this.ambienceStarted) this._startAmbience();
      this._resume();
    } catch { /* audio is best-effort; the next gesture retries */ }
  }

  async start() {
    try {
      const ctx = this._ensureContext();
      if (!ctx) return;
      this.started = true;
      this._ensureIOSSession();
      if (!this.ambienceStarted) this._startAmbience();
      await this._resume();
    } catch { /* audio is best-effort; the next gesture retries */ }
  }

  // iOS silent-switch workaround; must run inside a user gesture the first
  // time. Retried on later gestures if the browser rejected autoplay.
  _ensureIOSSession() {
    if (!IS_IOS) return;
    if (!this.iosSessionEl) {
      const el = document.createElement('audio');
      el.src = SILENT_WAV;
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.setAttribute('aria-hidden', 'true');
      el.style.display = 'none';
      document.body?.appendChild(el);
      this.iosSessionEl = el;
    }
    const el = this.iosSessionEl;
    if (this.iosSessionPlaying && !el.paused) return;
    try {
      const result = el.play();
      if (result && typeof result.then === 'function') {
        result.then(() => { this.iosSessionPlaying = true; }, () => {});
      } else {
        this.iosSessionPlaying = true;
      }
    } catch { /* retry on the next gesture */ }
  }

  // True only while the context can actually make sound. Triggered from a
  // gesture this also kicks off a resume; outside a gesture the resume is a
  // no-op the browser will refuse, and the next gesture retries.
  _canPlay() {
    if (this.muted) return false;
    const ctx = this.ctx;
    if (!ctx || !this.master) return false;
    if (ctx.state === 'running') return true;
    if (ctx.state !== 'closed') this._resume();
    return false;
  }

  // A sound can be produced either by the native low-latency mixer (Android
  // app) or by Web Audio (browsers, desktop, or if the native track failed).
  _canOutput() {
    if (this.muted) return false;
    if (this._nativeReady()) return true;
    return this._canPlay();
  }

  _nativeReady() {
    if (!this.native) return false;
    try { return Boolean(this.native.ready()); } catch { return false; }
  }

  _syncNativeMaster() {
    if (!this.native) return;
    try { this.native.setMaster(this.muted ? 0 : 0.85 * this.volume); } catch { /* ignore */ }
  }

  // Estimated delay between scheduling a sound and it leaving the speaker.
  // The native mixer reports its AudioTrack output latency; on Web Audio,
  // Chrome exposes outputLatency (and baseLatency), and when those are zero the
  // audio output timestamp still shows how far currentTime leads the frame
  // being heard. The platform fallback is only used if nothing is reported.
  outputLatency() {
    if (this.native && this._nativeReady()) {
      let nativeSeconds = 0;
      try { nativeSeconds = Number(this.native.latencySeconds()) || 0; } catch { nativeSeconds = 0; }
      if (nativeSeconds > 0.001) return Math.max(0, Math.min(0.22, nativeSeconds));
      if (this.fallbackLatency > 0) return Math.min(0.22, this.fallbackLatency);
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return 0;
    let seconds = Number(ctx.outputLatency);
    if (!(seconds > 0.001)) seconds = Number(ctx.baseLatency);
    if (!(seconds > 0.001) && typeof ctx.getOutputTimestamp === 'function') {
      try {
        const stamp = ctx.getOutputTimestamp();
        if (stamp && stamp.contextTime > 0 && stamp.performanceTime > 0) {
          const contextNow = stamp.contextTime + Math.max(0, performance.now() - stamp.performanceTime) / 1000;
          const derived = ctx.currentTime - contextNow;
          if (derived > 0.001) seconds = derived;
        }
      } catch { /* ignore */ }
    }
    if (!(seconds > 0.001)) seconds = this.fallbackLatency;
    return Math.max(0, Math.min(0.22, Number(seconds) || 0));
  }

  // How far ahead of the visual foot plant to fire a footstep (seconds).
  // A short display cushion is kept back so the sound is not heard before
  // the frame carrying the dip actually reaches the screen.
  stepLeadTime() {
    const latency = this.outputLatency();
    return latency > 0 ? Math.max(0, latency - 0.016) : 0;
  }

  _makeNoise(seconds, kind = 'white') {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.018 * white) / 1.018;
        data[i] = last * 3.2;
      } else {
        data[i] = white;
      }
    }
    return buffer;
  }

  // Noise buffers only feed the synth fallback (used until a recording has
  // decoded, or when it cannot be decoded). Build them on first demand rather
  // than inside the first user gesture, where the loops would add a hitch.
  _ensureNoise() {
    if (!this.ctx) return;
    if (!this.noise) this.noise = this._makeNoise(2.7, 'white');
    if (!this.brown) this.brown = this._makeNoise(4.0, 'brown');
  }

  _startAmbience() {
    if (this.ambienceStarted) return;
    const hasWebAudio = Boolean(this.ctx && this.master);
    if (!hasWebAudio && !this._nativeReady()) return;
    this.ambienceStarted = true;
    if (this._startSampleAmbience()) return;
    if (!hasWebAudio) return;
    // Recorded loop not decoded yet: start the synthesised bed for now and
    // swap in the real loop as soon as it arrives.
    this._ensureNoise();
    if (this.brown) this._startSynthAmbience();
    this._loadSample('ambience').then((buffer) => {
      if (!buffer || !this.started || !this.ambienceStarted) return;
      if (!this.ctx || this.ctx.state === 'closed') return;
      if (this._startSampleAmbience()) this._stopSynthAmbience();
    });
  }

  _startSampleAmbience() {
    if (this.ambienceSampleSrc || this.ambienceNativeHandle) return true;
    const def = SOUND_FILES.ambience;
    if (!def) return false;
    if (this.native && def.file.endsWith('.wav')) {
      let handle = 0;
      try { handle = this.native.play('ambience', def.volume, 1, 0, true, 2200, 0); } catch { handle = 0; }
      if (handle > 0) {
        this.ambienceNativeHandle = handle;
        return true;
      }
    }
    const buffer = this.samples.get('ambience');
    if (!buffer || !this.ctx || !this.master) return false;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    const target = Math.max(0.0001, def.volume);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(target, ctx.currentTime + 2.2);
    src.connect(gain).connect(this.master);
    src.start();
    this.ambienceSampleSrc = src;
    this.ambienceSampleGain = gain;
    return true;
  }

  _stopSynthAmbience(stopAfter = 1.4) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const fade = Math.max(0.02, Math.min(0.5, stopAfter));
    if (this.synthAmbienceGain) {
      try {
        const g = this.synthAmbienceGain;
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g.gain.value, now);
        g.gain.linearRampToValueAtTime(0, now + fade);
      } catch { /* ignore */ }
      this.synthAmbienceGain = null;
    }
    const sources = this.synthAmbienceSources || [];
    this.synthAmbienceSources = [];
    for (const src of sources) {
      try { src.stop(now + Math.max(fade, stopAfter)); } catch { /* ignore */ }
    }
  }

  // Stop the evening ambience (leaving the round for the main menu). Clears
  // `started` as well so gesture/lifecycle resume paths do not bring the bed
  // back; the next audio.start() when a round begins starts it again.
  stopAmbience(fadeSec = 0.3) {
    this.started = false;
    this.ambienceStarted = false;
    const fade = Math.max(0, Number(fadeSec) || 0);
    const fadeMs = Math.round(fade * 1000);
    if (this.ambienceNativeHandle) {
      const handle = this.ambienceNativeHandle;
      this.ambienceNativeHandle = 0;
      try { this.native?.stop(handle, fadeMs); } catch { /* ignore */ }
    }
    const ctx = this.ctx;
    const src = this.ambienceSampleSrc;
    const gain = this.ambienceSampleGain;
    this.ambienceSampleSrc = null;
    this.ambienceSampleGain = null;
    if (src) {
      try {
        if (ctx && ctx.state !== 'closed' && gain) {
          const now = ctx.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0, now + fade);
          src.stop(now + fade + 0.02);
        } else {
          src.stop();
        }
      } catch { /* already finished */ }
    }
    this._stopSynthAmbience(fade + 0.05);
  }

  _startSynthAmbience() {
    this._ensureNoise();
    if (!this.brown) return;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(this.master);
    this.synthAmbienceGain = bus;
    const sources = [];

    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    src.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 420;
    low.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 2.2);
    src.connect(low).connect(gain).connect(bus);
    src.start();
    sources.push(src);

    const air = ctx.createBufferSource();
    air.buffer = this.brown;
    air.loop = true;
    air.playbackRate.value = 1.37;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 920;
    band.Q.value = 0.35;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.0001;
    airGain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 3.0);
    air.connect(band).connect(airGain).connect(bus);
    air.start();
    sources.push(air);

    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 54;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.0001;
    humGain.gain.linearRampToValueAtTime(0.008, ctx.currentTime + 3.4);
    hum.connect(humGain).connect(bus);
    hum.start();
    sources.push(hum);

    this.synthAmbienceSources = sources;
  }

  // `at` schedules the burst in the future (used by the unlock work loop to
  // stay ahead of the audio clock); `toFrequency` sweeps the filter for
  // scrapes; `hold` keeps the burst at level before releasing; `track` adds
  // the source to the work set so `stopUnlockWork()` can silence it.
  _noiseBurst({
    duration = 0.12, volume = 0.08, pan = 0, filter = 'bandpass', frequency = 900,
    toFrequency = null, q = 0.8, rate = 1, at = null, hold = 0, track = false,
  } = {}) {
    if (!this._canPlay()) return;
    this._ensureNoise();
    if (!this.noise) return;
    const now = at ?? this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    const biquad = this.ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(frequency, now);
    if (toFrequency) {
      biquad.frequency.exponentialRampToValueAtTime(Math.max(20, toFrequency), now + duration);
    }
    biquad.Q.value = q;
    const gain = this.ctx.createGain();
    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = Math.max(-1, Math.min(1, pan));
    const attack = Math.min(0.008, duration * 0.3);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + attack);
    if (hold > 0 && hold + attack < duration) {
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * 0.75), now + hold);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(biquad).connect(gain);
    if (panner) {
      gain.connect(panner).connect(this.master);
    } else {
      gain.connect(this.master);
    }
    const offset = Math.random() * Math.max(0, this.noise.duration - duration - 0.02);
    src.start(now, offset, duration + 0.02);
    src.stop(now + duration + 0.03);
    if (track) this._trackWork(src);
  }

  _thump({ volume = 0.06, frequency = 72, duration = 0.16, at = null, track = false } = {}) {
    if (!this._canPlay()) return;
    const now = at ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(36, frequency * 0.55), now + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + Math.min(0.006, duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
    if (track) this._trackWork(osc);
  }

  // Short pitched ping/clink/squeak used by the unlocking work sounds.
  _tone({ frequency, toFrequency = null, duration = 0.1, volume = 0.03, type = 'triangle', at = null, track = false } = {}) {
    if (!this._canPlay()) return;
    const now = at ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    if (toFrequency) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFrequency), now + duration);
    }
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + Math.min(0.008, duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
    if (track) this._trackWork(osc);
  }

  // ------------------------------------------------- unlocking work sounds

  _trackWork(node) {
    this.workNodes.add(node);
    node.addEventListener('ended', () => this.workNodes.delete(node));
  }

  // Start opening a container: a short accent matched to the container kind,
  // then `updateUnlockWork()` keeps the working sound going until it opens or
  // is cancelled. This is strictly local: remote/partner unlocks never call
  // it.
  safeStart(kind = 'safe') {
    if (!this._canOutput()) return;
    this.stopUnlockWork();
    this.workKind = kind;
    this.workStep = 0;
    this.workNextAt = (this.ctx ? this.ctx.currentTime : 0) + 0.2;
    // Prefer the recorded work loop for this container kind.
    const loop = this._playSample(`${kind}-work`, { loop: true });
    if (loop) {
      this.workLoopSource = loop;
      return;
    }
    if (!this._canPlay()) return;
    if (kind === 'manhole') {
      // Crowbar wedged under the cover.
      this._noiseBurst({ track: true, duration: 0.12, volume: 0.16, filter: 'bandpass', frequency: 720, q: 1.8, hold: 0.05 });
      this._thump({ track: true, volume: 0.12, frequency: 66, duration: 0.18 });
      this._tone({ track: true, frequency: 540, toFrequency: 380, duration: 0.1, volume: 0.06 });
    } else if (kind === 'package') {
      // Fingers on the wrapping and the little lock.
      this._noiseBurst({ track: true, duration: 0.16, volume: 0.12, filter: 'bandpass', frequency: 1700, q: 0.8, rate: 1.1, hold: 0.06 });
      this._noiseBurst({ track: true, duration: 0.06, volume: 0.11, filter: 'bandpass', frequency: 2400, q: 1.5 });
    } else if (kind === 'trash-can') {
      // Pushing the lid aside.
      this._noiseBurst({ track: true, duration: 0.16, volume: 0.15, filter: 'bandpass', frequency: 1100, q: 0.6, hold: 0.06 });
      this._thump({ track: true, volume: 0.09, frequency: 92, duration: 0.14 });
    } else {
      // Key/pick into the lock.
      this._noiseBurst({ track: true, duration: 0.09, volume: 0.13, filter: 'bandpass', frequency: 2400, q: 1.2 });
      this._thump({ track: true, volume: 0.085, frequency: 132, duration: 0.08 });
    }
  }

  // Called every frame while the local player is unlocking a container. `progress`
  // is 0..1; events are scheduled slightly ahead on the audio clock and get a
  // little quicker towards the end.
  updateUnlockWork(kind, progress = 0) {
    if (!this._canOutput()) return;
    // The recorded work loop plays on its own; nothing to schedule. (If the
    // loop was never started because its sample was still loading, fall
    // through and try to start it now, or use the synth fallback below.)
    if (this.workLoopSource) return;
    const loop = this._playSample(`${kind}-work`, { loop: true });
    if (loop) {
      this.stopUnlockWork();
      this.workKind = kind;
      this.workLoopSource = loop;
      return;
    }
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    if (this.workKind !== kind) {
      this.stopUnlockWork();
      this.workKind = kind;
      this.workStep = 0;
      this.workNextAt = now + 0.08;
    }
    if (this.workNextAt < now - 0.4) {
      // The frame loop stalled (GC, tab switch); don't replay the backlog.
      this.workNextAt = now + 0.05;
    }
    const p = Math.max(0, Math.min(1, progress));
    while (this.workNextAt < now + 0.22) {
      const at = this.workNextAt;
      const gap = this._scheduleWorkEvent(kind, at, p);
      this.workNextAt = at + Math.max(0.18, gap);
    }
  }

  // Stop the working sound immediately (container opened, unlock cancelled,
  // round paused/ended, bag/dialogue/map opened).
  stopUnlockWork() {
    if (this.workLoopSource) {
      const loop = this.workLoopSource;
      this.workLoopSource = null;
      try { loop.stop(); } catch { /* already finished */ }
    }
    if (this.workKind == null && this.workNodes.size === 0) return;
    this.workKind = null;
    this.workNextAt = 0;
    for (const node of this.workNodes) {
      try { node.stop(); } catch { /* already finished */ }
    }
    this.workNodes.clear();
  }

  // Schedule one working-sound event at `at` and return the gap (seconds)
  // until the next one.
  _scheduleWorkEvent(kind, at, progress) {
    const step = this.workStep++;
    const pick = (a, b) => a + Math.random() * (b - a);
    if (kind === 'manhole') {
      // Slow, heavy leverage: the crowbar bites under the rim, the cover
      // groans and scrapes, then a pause before the next pry.
      if (step % 2 === 0) {
        // Metal grinding slowly against the stone rim.
        this._noiseBurst({
          at, track: true, duration: pick(0.34, 0.46), volume: 0.14,
          filter: 'bandpass', frequency: pick(250, 320), toFrequency: pick(360, 460), q: 3.0,
          rate: pick(0.68, 0.92), hold: 0.2,
        });
        this._thump({ at, track: true, volume: 0.10, frequency: 58, duration: 0.22 });
      } else {
        // The heavy cover creaks as it lifts a little.
        this._noiseBurst({
          at, track: true, duration: pick(0.38, 0.5), volume: 0.11,
          filter: 'bandpass', frequency: pick(420, 520), toFrequency: pick(260, 330), q: 5.5,
          rate: pick(0.72, 0.92), hold: 0.22,
        });
        this._tone({
          at: at + 0.04, track: true, frequency: pick(300, 360), toFrequency: pick(190, 230),
          duration: pick(0.3, 0.42), volume: 0.055,
        });
        if (step % 3 === 1) {
          this._tone({
            at: at + pick(0.3, 0.4), track: true, frequency: pick(620, 760),
            toFrequency: pick(520, 600), duration: 0.14, volume: 0.05,
          });
        }
      }
      return pick(1.15, 1.65) * (1 - 0.18 * progress);
    }
    if (kind === 'package') {
      // Slow unwrapping: a soft fold of paper, now and then the little lock
      // gives a quiet click.
      if (step % 3 === 2) {
        this._noiseBurst({ at, track: true, duration: 0.045, volume: 0.11, filter: 'bandpass', frequency: pick(1900, 2500), q: 1.8 });
        this._tone({ at, track: true, type: 'square', frequency: pick(1300, 1600), toFrequency: pick(900, 1050), duration: 0.03, volume: 0.022 });
      } else {
        this._noiseBurst({
          at, track: true, duration: pick(0.24, 0.34), volume: 0.12, filter: 'bandpass',
          frequency: pick(1100, 1600), q: 0.7, rate: pick(0.68, 0.98), hold: 0.14,
        });
        if (step % 3 === 1) {
          this._noiseBurst({
            at: at + pick(0.16, 0.24), track: true, duration: pick(0.1, 0.16), volume: 0.085,
            filter: 'bandpass', frequency: pick(1400, 2000), q: 0.8, rate: pick(0.75, 1.0), hold: 0.05,
          });
        }
      }
      return pick(0.75, 1.1) * (1 - 0.15 * progress);
    }
    if (kind === 'trash-can') {
      // Rummaging: soft rustle, with the odd tin lid or can clink.
      this._noiseBurst({
        at, track: true, duration: pick(0.12, 0.2), volume: 0.15, filter: 'bandpass',
        frequency: pick(900, 1400), q: 0.55, rate: pick(0.7, 1.2), hold: 0.06,
      });
      if (step % 2 === 1) {
        this._tone({
          at: at + pick(0.02, 0.08), track: true, frequency: pick(900, 1500),
          toFrequency: pick(650, 950), duration: pick(0.06, 0.11), volume: 0.09,
        });
        this._noiseBurst({
          at: at + 0.01, track: true, duration: 0.05, volume: 0.075,
          filter: 'bandpass', frequency: pick(1900, 2800), q: 1.4,
        });
      }
      if (step % 5 === 3) this._thump({ at, track: true, volume: 0.085, frequency: 88, duration: 0.12 });
      return pick(0.28, 0.46) * (1 - 0.15 * progress);
    }
    // safe (default): picking a lock — tiny tumbler ticks, an occasional
    // scratch of the pick and a ratchet double-click.
    if (step % 4 === 2) {
      this._noiseBurst({
        at, track: true, duration: 0.13, volume: 0.09, filter: 'bandpass',
        frequency: pick(1600, 2000), toFrequency: pick(2300, 2900), q: 2.6, hold: 0.06,
      });
      this._thump({ at, track: true, volume: 0.05, frequency: 150, duration: 0.06 });
    } else {
      this._noiseBurst({ at, track: true, duration: 0.03, volume: 0.12, filter: 'bandpass', frequency: pick(2400, 3300), q: 1.5 });
      this._tone({ at, track: true, frequency: pick(1700, 2300), toFrequency: pick(1200, 1500), duration: 0.03, volume: 0.045 });
      if (step % 4 === 3) {
        this._noiseBurst({ at: at + 0.075, track: true, duration: 0.03, volume: 0.095, filter: 'bandpass', frequency: pick(2500, 3100), q: 1.5 });
        this._tone({ at: at + 0.075, track: true, frequency: pick(1900, 2400), toFrequency: pick(1300, 1600), duration: 0.03, volume: 0.035 });
      }
    }
    return pick(0.26, 0.44) * (1 - 0.2 * progress);
  }

  step({ pan = 0, surface = 'pavement', speed = 4 } = {}) {
    if (!this._canOutput()) return;
    const intensity = Math.min(1.5, Math.max(0.35, speed / 4.2));
    const road = surface === 'road';
    const park = surface === 'park';
    // Recorded footsteps: stone on pavement/road (road damped and pitched
    // down a little), sand on the park lawn.
    const bank = park ? 'step-sand' : 'step-stone';
    const variant = 1 + Math.floor(Math.random() * 4);
    const sample = this._playSample(`${bank}-${variant}`, {
      volume: intensity * (road ? 0.72 : 1),
      rate: (road ? 0.9 : 1) + (Math.random() - 0.5) * 0.08,
      pan,
      lowpass: road ? 950 : 0,
    });
    if (sample) {
      this._trackStep(sample);
      return;
    }
    const volume = (road ? 0.038 : park ? 0.048 : 0.055) * intensity;
    this._noiseBurst({
      duration: road ? 0.085 : 0.105,
      volume,
      pan,
      filter: road ? 'lowpass' : 'bandpass',
      frequency: road ? 640 : park ? 1180 : 880,
      q: road ? 0.35 : park ? 0.9 : 0.72,
      rate: 0.82 + Math.random() * 0.34,
    });
    this._thump({
      volume: (road ? 0.026 : park ? 0.018 : 0.03) * intensity,
      frequency: road ? 68 : 84,
      duration: 0.12,
    });
    if (road) {
      this._noiseBurst({ duration: 0.06, volume: 0.012, pan: -pan, filter: 'highpass', frequency: 2800, q: 0.3 });
    }
  }

  _trackStep(source) {
    this.stepSources.add(source);
    // Native voices have no `ended` event; drop the oldest handles once a
    // long walk has piled up more than a few seconds of finished steps.
    if (this.stepSources.size > 12) {
      this.stepSources.delete(this.stepSources.values().next().value);
    }
    if (typeof source.addEventListener === 'function') {
      source.addEventListener('ended', () => this.stepSources.delete(source));
    }
  }

  // Called the moment the player stops walking or leaves the ground. The last
  // step was triggered early (to offset audio output latency), so without this
  // it would still be travelling down the output pipeline and ring out after
  // movement has already stopped. Fade whatever is still sounding and stop it.
  stopFootsteps() {
    if (!this.stepSources.size) return;
    const ctx = this.ctx;
    const now = ctx && ctx.state !== 'closed' ? ctx.currentTime : 0;
    for (const src of this.stepSources) {
      try {
        if (src.nativeVoice) {
          src.stop(45);
          continue;
        }
        const gain = src._volumeGain;
        if (gain && ctx && ctx.state !== 'closed') {
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0, now + 0.045);
          src.stop(now + 0.055);
        } else {
          src.stop();
        }
      } catch { /* already finished */ }
    }
    this.stepSources.clear();
  }

  land(impact = 1) {
    if (!this._canOutput()) return;
    const amount = Math.min(1, Math.max(0.18, impact / 10));
    const sample = this._playSample(Math.random() < 0.5 ? 'land-1' : 'land-2', {
      volume: 0.55 + amount * 0.85,
      rate: 0.94 + amount * 0.12,
    });
    if (sample) return;
    this._noiseBurst({ duration: 0.15, volume: 0.045 + amount * 0.05, filter: 'lowpass', frequency: 520, q: 0.3 });
    this._thump({ volume: 0.045 + amount * 0.08, frequency: 54, duration: 0.22 });
  }


  impact(severity = 1) {
    if (!this._canOutput()) return;
    const amount = Math.min(1, Math.max(0.2, severity));
    const sample = this._playSample(Math.random() < 0.5 ? 'hit-1' : 'hit-2', {
      volume: 0.7 + amount * 0.65,
      rate: 0.94 + amount * 0.1,
    });
    if (sample) return;
    this._noiseBurst({
      duration: 0.2,
      volume: 0.055 + amount * 0.055,
      filter: 'lowpass',
      frequency: 460 - amount * 150,
      q: 0.35,
    });
    this._thump({ volume: 0.065 + amount * 0.075, frequency: 58 - amount * 10, duration: 0.26 });
  }

  pickup(points = 1) {
    if (!this._canOutput()) return;
    const sample = this._playSample(Math.random() < 0.5 ? 'pickup-1' : 'pickup-2', {
      rate: 0.96 + Math.min(5, Math.max(0, points)) * 0.03,
    });
    if (sample) return;
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const base = 520 + points * 90;
    const notes = [base, base * 1.25, base * 1.5];
    notes.forEach((frequency, index) => {
      const osc = this.ctx.createOscillator();
      osc.type = index === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(frequency, now + index * 0.035);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + index * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.05 / (index + 1), now + index * 0.035 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.035 + 0.28);
      osc.connect(gain).connect(this.master);
      osc.start(now + index * 0.035);
      osc.stop(now + index * 0.035 + 0.32);
    });
    this._noiseBurst({ duration: 0.05, volume: 0.02, filter: 'highpass', frequency: 2900, q: 0.4 });
  }

  // A container has been opened. `kind` is the container kind ('safe',
  // 'package', 'manhole', 'trash-can'); plays the recorded sample for that
  // kind, keeping the old synthesised sweep + chord only as an offline
  // fallback while the sample loads or if it cannot be fetched/decoded.
  safeOpen(kind = 'safe') {
    if (!this._canOutput()) return;
    if (this._playSample(kind)) return;
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._noiseBurst({
      duration: 0.24,
      volume: 0.12,
      filter: 'lowpass',
      frequency: 680,
      q: 0.5,
    });
    this._thump({ volume: 0.13, frequency: 62, duration: 0.3 });
    [392, 523.25, 659.25].forEach((frequency, index) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(frequency, now + index * 0.055);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + index * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.075 / (index + 1), now + index * 0.055 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.055 + 0.5);
      osc.connect(gain).connect(this.master);
      osc.start(now + index * 0.055);
      osc.stop(now + index * 0.055 + 0.54);
    });
  }

  // A small, dry two-note greeting when a marked pedestrian starts talking.
  talk() {
    if (!this._canOutput()) return;
    if (this._playSample('talk', { rate: 0.96 + Math.random() * 0.08 })) return;
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._noiseBurst({
      duration: 0.07,
      volume: 0.018,
      filter: 'bandpass',
      frequency: 980,
      q: 1.1,
    });
    [392, 523.25].forEach((frequency, index) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(frequency, now + index * 0.055);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + index * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.028 / (index + 1), now + index * 0.055 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.055 + 0.24);
      osc.connect(gain).connect(this.master);
      osc.start(now + index * 0.055);
      osc.stop(now + index * 0.055 + 0.28);
    });
  }

  // A mechanical relay click, a low thump and two dry beeps for the barter
  // vending machines. No melody: the machine should feel like a box, not a
  // person.
  vending() {
    if (!this._canOutput()) return;
    if (this._playSample('vending')) return;
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._noiseBurst({
      duration: 0.05,
      volume: 0.022,
      filter: 'bandpass',
      frequency: 320,
      q: 1.4,
    });
    this._thump({ volume: 0.024, frequency: 92, duration: 0.14 });
    [784, 587.33].forEach((frequency, index) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(frequency, now + 0.03 + index * 0.1);
      const gain = this.ctx.createGain();
      const delay = 0.03 + index * 0.1;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.012 / (index + 1), now + delay + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.09);
      osc.connect(gain).connect(this.master);
      osc.start(now + delay);
      osc.stop(now + delay + 0.11);
    });
  }

  // Paper, a small thump and a warm rising chord when a barter closes.
  trade() {
    if (!this._canOutput()) return;
    if (this._playSample('trade')) return;
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._noiseBurst({
      duration: 0.28,
      volume: 0.045,
      filter: 'lowpass',
      frequency: 1400,
      q: 0.55,
    });
    this._thump({ volume: 0.04, frequency: 96, duration: 0.16 });
    [523.25, 659.25, 880].forEach((frequency, index) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, now + index * 0.06);
      const gain = this.ctx.createGain();
      const delay = index * 0.06;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.04 / (index + 1), now + delay + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.48);
      osc.connect(gain).connect(this.master);
      osc.start(now + delay);
      osc.stop(now + delay + 0.52);
    });
  }

  // A soft water-bell for the central fountain. Success chords rise and
  // shimmer; a failed wish only disturbs the water with a low, brief ripple.
  wish(success = true) {
    if (!this._canOutput()) return;
    if (this._playSample(success ? 'wish-success' : 'wish-fail')) return;
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._noiseBurst({
      duration: success ? 0.46 : 0.3,
      volume: success ? 0.052 : 0.032,
      filter: 'lowpass',
      frequency: success ? 1500 : 520,
      q: 0.6,
    });
    const notes = success ? [523.25, 659.25, 783.99, 1046.5] : [196, 174.61];
    notes.forEach((frequency, index) => {
      const osc = this.ctx.createOscillator();
      osc.type = success ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(frequency, now + index * 0.075);
      const gain = this.ctx.createGain();
      const delay = index * 0.075;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.045 / (index + 1), now + delay + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + (success ? 0.7 : 0.32));
      osc.connect(gain).connect(this.master);
      osc.start(now + delay);
      osc.stop(now + delay + (success ? 0.74 : 0.36));
    });
    if (success) this._thump({ volume: 0.028, frequency: 118, duration: 0.2 });
  }

  roundEnd() {
    if (!this._canOutput()) return;
    if (this._playSample('round-end')) return;
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = i === 0 ? 146.8 : i === 1 ? 196 : 261.6;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.03, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.7 + i * 0.15);
      osc.connect(gain).connect(this.master);
      osc.start(now + i * 0.1);
      osc.stop(now + 2.1);
    }
  }

  uiClick() {
    if (!this._canOutput()) return;
    if (this._playSample('ui-click', { rate: 0.96 + Math.random() * 0.08 })) return;
    if (!this._canPlay()) return;
    this._noiseBurst({ duration: 0.035, volume: 0.018, filter: 'highpass', frequency: 1600, q: 0.5 });
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85 * this.volume, now, 0.05);
    }
    this._syncNativeMaster();
    // Turning sound back on is a user gesture: use it to wake the context if
    // it was suspended or interrupted while muted.
    if (!muted) this.unlock();
  }

  // Overall sound-effect volume, 0..1. Scales the master bus together with the
  // mute switch; persisted by main.js from the intro's sound settings panel.
  setVolume(volume) {
    const v = Math.max(0, Math.min(1, Number(volume)));
    this.volume = Number.isFinite(v) ? v : 1;
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85 * this.volume, now, 0.03);
    }
    this._syncNativeMaster();
  }
}
