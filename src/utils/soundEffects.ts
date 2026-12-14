let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

// Continuous ambient core hum nodes
let ambientGain: GainNode | null = null;
let ambientFilter: BiquadFilterNode | null = null;
let ambientOsc1: OscillatorNode | null = null;
let ambientOsc2: OscillatorNode | null = null;
let ambientLfo: OscillatorNode | null = null;
let rainNoiseGain: GainNode | null = null;
let rainNoiseSource: AudioBufferSourceNode | null = null;
let birdTimerId: number | null = null;

// Cooldowns so simultaneous agents do not distort or flood audio
let lastTypingAt = 0;
let lastDataFlowAt = 0;
let lastSpeechAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const len = Math.floor(ctx.sampleRate * 0.25);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return buf;
}

export function unlockAudioContext(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state !== 'running') {
      void ctx
        .resume()
        .then(() => flushPendingRetry(ctx))
        .catch(() => {});
    }
  } catch {
    // Ignore browser autoplay restrictions until next interaction
  }
}

export function computeChannelVolume(
  masterEnabled: boolean,
  masterVol: number,
  channelEnabled: boolean,
  channelVol: number
): number {
  if (!masterEnabled || !channelEnabled) return 0;
  return Math.max(0, Math.min(1, (masterVol / 100) * (channelVol / 100)));
}

// One-shot SFX go through a boosted bus with a limiter, so the maximum
// channel volume is actually audible without clipping when notes overlap.
const SFX_BOOST = 3.2;
let outputBus: GainNode | null = null;

// A sound requested while the AudioContext is still suspended (WebView2
// autoplay gate) is retried once resume() lands, instead of being dropped
// silently — otherwise the app goes mute with no visible reason.
let pendingRetry: (() => void) | null = null;

function flushPendingRetry(ctx: AudioContext): void {
  if (ctx.state !== 'running') return;
  const play = pendingRetry;
  pendingRetry = null;
  if (!play) return;
  try {
    play();
  } catch {
    // Ignore a single failed replay
  }
}

function isRunning(ctx: AudioContext, retry: () => void): boolean {
  if (ctx.state === 'running') return true;
  // Only the freshest request is worth replaying — a burst of stale typing
  // clicks fired minutes apart must not all land at once on unlock.
  pendingRetry = retry;
  void ctx
    .resume()
    .then(() => flushPendingRetry(ctx))
    .catch(() => {});
  return false;
}

function getOutputBus(ctx: AudioContext): AudioNode {
  if (outputBus) return outputBus;
  outputBus = ctx.createGain();
  outputBus.gain.setValueAtTime(SFX_BOOST, ctx.currentTime);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-3, ctx.currentTime);
  limiter.knee.setValueAtTime(6, ctx.currentTime);
  limiter.ratio.setValueAtTime(20, ctx.currentTime);
  limiter.attack.setValueAtTime(0.003, ctx.currentTime);
  limiter.release.setValueAtTime(0.25, ctx.currentTime);

  outputBus.connect(limiter);
  limiter.connect(ctx.destination);
  return outputBus;
}

/**
 * Tactile mechanical keyboard switch sound (tactile transient + low keycap thock).
 */
export function playTypingBurst(volume: number, keystrokes = 1): void {
  if (volume <= 0.005) return;

  const ctx = getAudioContext();
  if (!ctx) return;
  if (!isRunning(ctx, () => playTypingBurst(volume, keystrokes))) return;

  const nowMs = performance.now();
  if (nowMs - lastTypingAt < 55) return;
  lastTypingAt = nowMs;

  try {
    const out = getOutputBus(ctx);

    const count = Math.max(1, Math.min(4, keystrokes));
    for (let i = 0; i < count; i++) {
      const start = ctx.currentTime + i * (0.045 + Math.random() * 0.035);
      const jitter = 0.88 + Math.random() * 0.26;

      // Short crisp switch click from filtered noise
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400 * jitter, start);
      filter.Q.setValueAtTime(2.6, start);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, start);
      nGain.gain.linearRampToValueAtTime(0.1 * volume, start + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.032);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(start);
      noise.stop(start + 0.038);

      // Subtle low PBT keycap bottom-out thock
      const thock = ctx.createOscillator();
      const tGain = ctx.createGain();
      thock.type = 'triangle';
      thock.frequency.setValueAtTime(215 * jitter, start);
      thock.frequency.exponentialRampToValueAtTime(88, start + 0.028);

      tGain.gain.setValueAtTime(0.0001, start);
      tGain.gain.linearRampToValueAtTime(0.07 * volume, start + 0.002);
      tGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.034);

      thock.connect(tGain);
      tGain.connect(out);
      thock.start(start);
      thock.stop(start + 0.04);
    }
  } catch {
    // Ignore audio context issues
  }
}

/**
 * Futuristic data transmission packet chirp for Gateway Core -> Agent telemetry beams.
 */
export function playDataTransmission(volume: number): void {
  if (volume <= 0.005) return;

  const ctx = getAudioContext();
  if (!ctx) return;
  if (!isRunning(ctx, () => playDataTransmission(volume))) return;

  const nowMs = performance.now();
  if (nowMs - lastDataFlowAt < 650) return;
  lastDataFlowAt = nowMs;

  try {
    const out = getOutputBus(ctx);

    const now = ctx.currentTime;
    const baseFreq = 920 + Math.random() * 280;
    const notes = [baseFreq, baseFreq * 1.33, baseFreq * 1.66];

    notes.forEach((f, idx) => {
      const t0 = now + idx * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 1.08, t0 + 0.045);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.045 * volume, t0 + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);

      osc.connect(gain);
      gain.connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.075);
    });
  } catch {
    // Ignore
  }
}

export function playNotificationChime(
  kind: 'success' | 'error' | 'start' | 'tool',
  volume = 0.7
): void {
  if (volume <= 0.005) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (!isRunning(ctx, () => playNotificationChime(kind, volume))) return;
  try {
    const out = getOutputBus(ctx);

    const now = ctx.currentTime;
    if (kind === 'success') {
      const notes = [587.33, 739.99, 880, 1174.66];
      notes.forEach((freq, idx) => {
        const t0 = now + idx * 0.075;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.09 * volume, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);

        osc.connect(gain);
        gain.connect(out);
        osc.start(t0);
        osc.stop(t0 + 0.36);
      });
    } else if (kind === 'error') {
      const pulses = [
        { freq: 392, delay: 0 },
        { freq: 277.18, delay: 0.14 },
        { freq: 246.94, delay: 0.28 },
      ];
      pulses.forEach(({ freq, delay }) => {
        const t0 = now + delay;
        const osc = ctx.createOscillator();
        const oscSub = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t0);
        oscSub.type = 'triangle';
        oscSub.frequency.setValueAtTime(freq * 0.5, t0);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, t0);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.095 * volume, t0 + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);

        osc.connect(filter);
        oscSub.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(t0);
        oscSub.start(t0);
        osc.stop(t0 + 0.24);
        oscSub.stop(t0 + 0.24);
      });
    } else if (kind === 'start') {
      const notes = [440, 659.25, 880];
      notes.forEach((freq, idx) => {
        const t0 = now + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.07 * volume, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      });
    } else {
      // 'tool' subtle confirm pip
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, now);
      osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.06);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.05 * volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

export function playCelebrationFanfare(volume = 0.7): void {
  if (volume <= 0.005) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (!isRunning(ctx, () => playCelebrationFanfare(volume))) return;
  try {
    const out = getOutputBus(ctx);
    const now = ctx.currentTime;
    // Rising major-arpeggio fanfare (C5 E5 G5 C6) + shimmer octave
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx >= 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.085 * volume, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.52);
    });
    // Mini party-popper noise bursts at start + mid
    [0, 0.18, 0.36].forEach((offset) => {
      const t0 = now + offset;
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const filt = ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.setValueAtTime(2800, t0);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.05 * volume, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      noise.connect(filt);
      filt.connect(gain);
      gain.connect(out);
      noise.start(t0);
      noise.stop(t0 + 0.1);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

export function playInteractionSfx(
  kind: 'click' | 'coffee' | 'restroom' | 'cat' | 'dog' | 'core',
  volume = 0.65
): void {
  if (volume <= 0.005) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (!isRunning(ctx, () => playInteractionSfx(kind, volume))) return;
  try {
    const now = ctx.currentTime;

    if (kind === 'click') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.045);
      gain.gain.setValueAtTime(0.04 * volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } else if (kind === 'cat') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.linearRampToValueAtTime(790, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(490, now + 0.34);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.085 * volume, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } else if (kind === 'dog') {
      [0, 0.15].forEach((offset) => {
        const t0 = now + offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, t0);
        osc.frequency.exponentialRampToValueAtTime(125, t0 + 0.09);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(850, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.075 * volume, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
        osc.connect(filt);
        filt.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.12);
      });
    } else if (kind === 'coffee') {
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(3200, now);
      filt.Q.setValueAtTime(1.5, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055 * volume, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      noise.connect(filt);
      filt.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.26);
    } else if (kind === 'restroom') {
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1100, now);
      filt.frequency.exponentialRampToValueAtTime(420, now + 0.25);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.05 * volume, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      noise.connect(filt);
      filt.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.26);
    } else if (kind === 'core') {
      [220, 329.63, 440, 659.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.04 * volume, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.58);
      });
    }
  } catch {
    // Ignore
  }
}

function playGardenBirdChirp(volume: number): void {
  if (volume <= 0.01) return;
  const ctx = getAudioContext();
  if (!ctx || !isRunning(ctx, () => playGardenBirdChirp(volume))) return;
  try {
    const now = ctx.currentTime;
    const chirps = Math.random() > 0.45 ? [0, 0.14] : [0];
    chirps.forEach((offset) => {
      const t0 = now + offset;
      const fStart = 2100 + Math.random() * 900;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fStart * 1.38, t0 + 0.045);
      osc.frequency.exponentialRampToValueAtTime(fStart * 0.92, t0 + 0.095);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.018 * volume, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    });
  } catch {
    // Ignore
  }
}

/**
 * Smooth Day/Night Lab Ambience:
 * - Night ('dark'): warm sci-fi Gateway Core reactor & server room hum.
 * - Day ('light'): softer bright harmonic bed + occasional garden bird chirps.
 */
export function updateAmbientHum(
  enabled: boolean,
  volume: number,
  theme: 'dark' | 'light' = 'dark',
  weather: 'clear' | 'rain' = 'clear'
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (!enabled || volume <= 0.005) {
      if (ambientGain) {
        ambientGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
      }
      if (rainNoiseGain) {
        rainNoiseGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
      }
      if (birdTimerId !== null) {
        window.clearInterval(birdTimerId);
        birdTimerId = null;
      }
      return;
    }

    if (!ambientGain) {
      ambientGain = ctx.createGain();
      ambientGain.gain.setValueAtTime(0.0001, ctx.currentTime);

      ambientFilter = ctx.createBiquadFilter();
      ambientFilter.type = 'lowpass';
      ambientFilter.frequency.setValueAtTime(240, ctx.currentTime);

      ambientOsc1 = ctx.createOscillator();
      ambientOsc1.type = 'sine';
      ambientOsc1.frequency.setValueAtTime(65.41, ctx.currentTime);

      ambientOsc2 = ctx.createOscillator();
      ambientOsc2.type = 'triangle';
      ambientOsc2.frequency.setValueAtTime(98.0, ctx.currentTime);

      ambientLfo = ctx.createOscillator();
      ambientLfo.type = 'sine';
      ambientLfo.frequency.setValueAtTime(0.28, ctx.currentTime);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(28, ctx.currentTime);
      ambientLfo.connect(lfoDepth);
      lfoDepth.connect(ambientFilter.frequency);

      ambientOsc1.connect(ambientFilter);
      ambientOsc2.connect(ambientFilter);
      ambientFilter.connect(ambientGain);
      ambientGain.connect(ctx.destination);

      ambientOsc1.start();
      ambientOsc2.start();
      ambientLfo.start();
    }

    if (ambientFilter && ambientOsc1 && ambientOsc2) {
      if (theme === 'light') {
        ambientOsc1.frequency.setTargetAtTime(110.0, ctx.currentTime, 0.4);
        ambientOsc2.frequency.setTargetAtTime(164.81, ctx.currentTime, 0.4);
        ambientFilter.frequency.setTargetAtTime(360, ctx.currentTime, 0.4);
      } else {
        ambientOsc1.frequency.setTargetAtTime(65.41, ctx.currentTime, 0.4);
        ambientOsc2.frequency.setTargetAtTime(98.0, ctx.currentTime, 0.4);
        ambientFilter.frequency.setTargetAtTime(220, ctx.currentTime, 0.4);
      }
    }

    const targetGain =
      theme === 'light'
        ? Math.min(0.028, 0.022 * volume)
        : Math.min(0.045, 0.038 * volume);
    ambientGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.25);

    // Gentle filtered rain patter loop when outdoor rain is active
    if (weather === 'rain') {
      if (!rainNoiseGain) {
        rainNoiseGain = ctx.createGain();
        rainNoiseGain.gain.setValueAtTime(0.0001, ctx.currentTime);
        const rainFilter = ctx.createBiquadFilter();
        rainFilter.type = 'bandpass';
        rainFilter.frequency.setValueAtTime(1350, ctx.currentTime);
        rainFilter.Q.setValueAtTime(0.7, ctx.currentTime);

        // Build a 1.5s seamless noise loop for rain
        const rainLen = Math.floor(ctx.sampleRate * 1.5);
        const rainBuf = ctx.createBuffer(1, rainLen, ctx.sampleRate);
        const data = rainBuf.getChannelData(0);
        for (let i = 0; i < rainLen; i++) {
          data[i] = (Math.random() * 2 - 1) * 0.65;
        }
        rainNoiseSource = ctx.createBufferSource();
        rainNoiseSource.buffer = rainBuf;
        rainNoiseSource.loop = true;
        rainNoiseSource.connect(rainFilter);
        rainFilter.connect(rainNoiseGain);
        rainNoiseGain.connect(ctx.destination);
        rainNoiseSource.start();
      }
      rainNoiseGain.gain.setTargetAtTime(Math.min(0.035, 0.03 * volume), ctx.currentTime, 0.35);
    } else if (rainNoiseGain) {
      rainNoiseGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3);
    }

    // Periodic gentle garden bird chirps in Light/Clear Day mode
    if (theme === 'light' && weather === 'clear') {
      if (birdTimerId === null) {
        birdTimerId = window.setInterval(() => {
          if (Math.random() < 0.72) {
            playGardenBirdChirp(volume);
          }
        }, 6500);
      }
    } else if (birdTimerId !== null) {
      window.clearInterval(birdTimerId);
      birdTimerId = null;
    }
  } catch {
    // Ignore
  }
}

export interface EnglishVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
}

/** BCP-47 tag used for the utterance language per UI language. */
export function voiceLangTag(language: 'en' | 'vi'): string {
  return language === 'vi' ? 'vi-VN' : 'en-US';
}

/**
 * Lists installed OS voices whose language matches the UI language.
 * `vi` matches `vi-VN`; `en` matches `en-US`/`en-GB`/...
 */
export function getAvailableVoices(language: 'en' | 'vi'): EnglishVoiceOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const prefix = language === 'vi' ? 'vi' : 'en';
    return window.speechSynthesis
      .getVoices()
      .filter((v) => v.lang.toLowerCase().startsWith(prefix))
      .map((v) => ({
        voiceURI: v.voiceURI,
        name: v.name,
        lang: v.lang,
      }));
  } catch {
    return [];
  }
}

export function getAvailableEnglishVoices(): EnglishVoiceOption[] {
  return getAvailableVoices('en');
}

/**
 * Synthesized employee voice announcement via Web Speech API (`speechSynthesis`).
 * Speaks in the UI language (`en-US` or `vi-VN`); the caller supplies the line.
 */
export function speakAgentAnnouncement(
  message: string,
  volume: number,
  agentSeed = 0,
  options: {
    urgent?: boolean;
    minIntervalMs?: number;
    voiceURI?: string;
    voiceRate?: number;
    language?: 'en' | 'vi';
  } = {}
): void {
  if (volume <= 0.01 || !message.trim()) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  const {
    urgent = false,
    minIntervalMs = 2600,
    voiceURI = '',
    voiceRate = 1.0,
    language = 'en',
  } = options;
  const nowMs = performance.now();
  if (!urgent && nowMs - lastSpeechAt < minIntervalMs) return;
  if (!urgent && window.speechSynthesis.speaking) return;
  lastSpeechAt = nowMs;

  try {
    const synth = window.speechSynthesis;
    if (urgent) {
      synth.cancel();
    }

    const utter = new SpeechSynthesisUtterance(message);
    const voices = synth.getVoices();
    const langVoices = voices.filter((v) =>
      v.lang.toLowerCase().startsWith(language === 'vi' ? 'vi' : 'en')
    );
    const explicitVoice = voiceURI ? langVoices.find((v) => v.voiceURI === voiceURI) : undefined;
    const preferredVoice =
      explicitVoice ||
      langVoices.find((v) =>
        language === 'vi'
          ? /natural|neural|vietnam|việt|an\b|linh|hoa|mai|thao/i.test(v.name)
          : /natural|neural|google us|aria|guy|jenny|samantha/i.test(v.name)
      ) ||
      langVoices[Math.abs(agentSeed) % Math.max(1, langVoices.length)] ||
      // Never force a foreign voice onto Vietnamese text: leave unset so the
      // platform can still pick its own fallback for the requested lang.
      (language === 'en' ? voices.find((v) => v.default) : undefined);
    if (preferredVoice) {
      utter.voice = preferredVoice;
    }
    utter.lang = voiceLangTag(language);
    utter.volume = Math.max(0, Math.min(1, volume));
    const seedOffset = ((Math.abs(agentSeed) % 5) - 2) * 0.02;
    utter.rate = Math.max(0.7, Math.min(1.5, voiceRate + seedOffset));
    const pitchOffset = ((Math.abs(agentSeed) % 7) - 3) * 0.045;
    utter.pitch = Math.max(0.86, Math.min(1.22, 1.0 + pitchOffset));

    synth.speak(utter);
  } catch {
    // Ignore platforms without speech synthesis support
  }
}
