type VoiceEvent = 'select' | 'intro' | 'ult' | 'skill1' | 'skill2';

// Mapa de falas reais (MP3 em /public/assets/voices/).
// Quando há mais de 1 arquivo na lista, o sistema faz rodízio aleatório sem repetição imediata.
const VOICE_FILES: Record<string, string[]> = {
  henrique_select: ['/assets/voices/henrique_select.mp3?v=3'],
  henrique_intro: ['/assets/voices/henrique_intro.mp3?v=3'],
  henrique_ult: [
    '/assets/voices/henrique_ult_1.mp3?v=3',
    '/assets/voices/henrique_ult_2.mp3?v=3',
    '/assets/voices/henrique_ult_3.mp3?v=3',
  ],
};

// Opcional: substituições diretas de SFX por MP3 em /public/assets/sfx/<nome>.mp3
const AVAILABLE_CUSTOM_SFX = new Set<string>([]);

class SoundController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private whiteNoise: AudioBuffer | null = null;
  private pinkNoise: AudioBuffer | null = null;
  private muted = false;

  private lastPlayed = new Map<string, number>();
  private audioBuffers = new Map<string, AudioBuffer>();
  private loadingBuffers = new Map<string, Promise<AudioBuffer | null>>();
  private lastVoiceUrl = new Map<string, string>();
  private voiceElements = new Map<string, HTMLAudioElement>();
  private activeVoiceEl: HTMLAudioElement | null = null;
  private voiceRequestId = 0;
  private activeVoice: AudioBufferSourceNode | null = null;
  private duckTimeout: number | null = null;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx) {
        const ctx = new AudioCtx();
        this.ctx = ctx;

        // Compressor de masterização: deixa os graves encorpados e evita estourar em combates rápidos
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, ctx.currentTime);
        comp.knee.setValueAtTime(12, ctx.currentTime);
        comp.ratio.setValueAtTime(4, ctx.currentTime);
        comp.attack.setValueAtTime(0.004, ctx.currentTime);
        comp.release.setValueAtTime(0.14, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(0.9, ctx.currentTime);

        const sfx = ctx.createGain();
        sfx.gain.setValueAtTime(1.0, ctx.currentTime);

        const voice = ctx.createGain();
        voice.gain.setValueAtTime(1.05, ctx.currentTime);

        // Bus de ambiência curta (slapback estéreo filtrado) para tirar o som "seco/velho"
        const reverbSend = ctx.createGain();
        reverbSend.gain.setValueAtTime(0.2, ctx.currentTime);
        const delayL = ctx.createDelay(0.5);
        delayL.delayTime.setValueAtTime(0.075, ctx.currentTime);
        const delayR = ctx.createDelay(0.5);
        delayR.delayTime.setValueAtTime(0.115, ctx.currentTime);
        const fbFilter = ctx.createBiquadFilter();
        fbFilter.type = 'lowpass';
        fbFilter.frequency.setValueAtTime(2400, ctx.currentTime);
        const fbGain = ctx.createGain();
        fbGain.gain.setValueAtTime(0.18, ctx.currentTime);
        const merger = ctx.createGain();
        merger.gain.setValueAtTime(0.45, ctx.currentTime);

        reverbSend.connect(delayL);
        reverbSend.connect(delayR);
        delayL.connect(fbFilter);
        delayR.connect(fbFilter);
        fbFilter.connect(fbGain);
        fbGain.connect(delayL);
        delayL.connect(merger);
        delayR.connect(merger);
        merger.connect(sfx);

        sfx.connect(comp);
        voice.connect(comp);
        comp.connect(master);
        master.connect(ctx.destination);

        this.masterGain = master;
        this.sfxGain = sfx;
        this.voiceGain = voice;
        this.reverbSend = reverbSend;
        this.buildNoiseBuffers(ctx);
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private buildNoiseBuffers(ctx: AudioContext) {
    const len = Math.floor(ctx.sampleRate * 1.5);
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const wData = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoise = white;

    // Ruído rosa suave (mais natural para vento, impacto, explosões e passos)
    const pink = ctx.createBuffer(1, len, ctx.sampleRate);
    const pData = pink.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < len; i++) {
      const wn = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + wn * 0.0555179;
      b1 = 0.99332 * b1 + wn * 0.0750759;
      b2 = 0.96900 * b2 + wn * 0.1538520;
      b3 = 0.86650 * b3 + wn * 0.3104856;
      b4 = 0.55000 * b4 + wn * 0.5329522;
      b5 = -0.7616 * b5 - wn * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.11;
      b6 = wn * 0.115926;
    }
    this.pinkNoise = pink;
  }

  private canPlay(key: string, minGapMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayed.get(key) || 0;
    if (now - prev < minGapMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private jitter(min = 0.93, max = 1.07): number {
    return min + Math.random() * (max - min);
  }

  private connectOut(node: AudioNode, wet = 0.15) {
    if (!this.sfxGain) return;
    node.connect(this.sfxGain);
    if (wet > 0 && this.reverbSend) {
      const c = this.ctx;
      if (c) {
        const s = c.createGain();
        s.gain.setValueAtTime(wet, c.currentTime);
        node.connect(s);
        s.connect(this.reverbSend);
      }
    }
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.08,
    delay = 0,
    opts?: { attack?: number; filterFreq?: number; filterType?: BiquadFilterType; wet?: number; q?: number }
  ) {
    const c = this.ensureCtx();
    if (!c || !this.sfxGain) return;
    try {
      const now = c.currentTime + delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }

      const atk = Math.min(duration * 0.45, opts?.attack ?? 0.008);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      if (opts?.filterFreq) {
        const flt = c.createBiquadFilter();
        flt.type = opts.filterType ?? 'lowpass';
        flt.frequency.setValueAtTime(opts.filterFreq, now);
        if (opts.q) flt.Q.setValueAtTime(opts.q, now);
        osc.connect(flt);
        flt.connect(gain);
      } else {
        osc.connect(gain);
      }

      this.connectOut(gain, opts?.wet ?? 0.14);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    } catch {
      // ignore audio context errors
    }
  }

  private noise(
    duration: number,
    gainVal: number,
    freqStart: number,
    freqEnd: number,
    opts?: {
      type?: BiquadFilterType;
      q?: number;
      delay?: number;
      attack?: number;
      pink?: boolean;
      wet?: number;
    }
  ) {
    const c = this.ensureCtx();
    if (!c || !this.sfxGain) return;
    const buf = opts?.pink ? this.pinkNoise : this.whiteNoise;
    if (!buf) return;
    try {
      const now = c.currentTime + (opts?.delay ?? 0);
      const src = c.createBufferSource();
      src.buffer = buf;
      const offset = Math.random() * Math.max(0.01, buf.duration - duration - 0.05);

      const flt = c.createBiquadFilter();
      flt.type = opts?.type ?? 'bandpass';
      flt.frequency.setValueAtTime(Math.max(40, freqStart), now);
      if (freqEnd !== freqStart) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      }
      flt.Q.setValueAtTime(opts?.q ?? 1.2, now);

      const gain = c.createGain();
      const atk = Math.min(duration * 0.4, opts?.attack ?? 0.004);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(flt);
      flt.connect(gain);
      this.connectOut(gain, opts?.wet ?? 0.16);
      src.start(now, offset, duration + 0.04);
      src.stop(now + duration + 0.05);
    } catch {
      // ignore
    }
  }

  private async loadBuffer(key: string, url: string): Promise<AudioBuffer | null> {
    const cached = this.audioBuffers.get(key);
    if (cached) return cached;
    const inflight = this.loadingBuffers.get(key);
    if (inflight) return inflight;
    const c = this.ensureCtx();
    if (!c) return null;

    const promise = (async () => {
      try {
        const res = await fetch(encodeURI(url));
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const decoded = await c.decodeAudioData(arr);
        this.audioBuffers.set(key, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingBuffers.delete(key);
      }
    })();

    this.loadingBuffers.set(key, promise);
    return promise;
  }

  private tryCustomSfx(name: string, gainVal = 0.85, playbackRate = 1): boolean {
    if (!AVAILABLE_CUSTOM_SFX.has(name)) return false;
    const c = this.ensureCtx();
    if (!c || !this.sfxGain) return false;
    const cached = this.audioBuffers.get(`sfx_${name}`);
    if (cached) {
      const src = c.createBufferSource();
      src.buffer = cached;
      src.playbackRate.setValueAtTime(playbackRate * this.jitter(0.95, 1.05), c.currentTime);
      const g = c.createGain();
      g.gain.setValueAtTime(gainVal, c.currentTime);
      src.connect(g);
      this.connectOut(g, 0.12);
      src.start(c.currentTime);
      return true;
    }
    this.loadBuffer(`sfx_${name}`, `/assets/sfx/${name}.mp3`).catch(() => {});
    return false;
  }

  private duckSfx(durationSec: number) {
    const c = this.ctx;
    if (!c || !this.sfxGain) return;
    const now = c.currentTime;
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(0.55, now, 0.04);
    if (this.duckTimeout) window.clearTimeout(this.duckTimeout);
    this.duckTimeout = window.setTimeout(() => {
      if (!this.ctx || !this.sfxGain) return;
      this.sfxGain.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.14);
    }, Math.max(250, durationSec * 1000));
  }

  private pickVoiceUrl(key: string): string | null {
    const list = VOICE_FILES[key];
    if (!list || list.length === 0) return null;
    if (list.length === 1) return list[0];
    const last = this.lastVoiceUrl.get(key);
    const pool = last ? list.filter((u) => u !== last) : list;
    const chosen = pool[Math.floor(Math.random() * pool.length)] || list[0];
    this.lastVoiceUrl.set(key, chosen);
    return chosen;
  }

  private getVoiceElement(url: string): HTMLAudioElement {
    let el = this.voiceElements.get(url);
    if (!el) {
      el = new Audio(url);
      el.preload = 'auto';
      this.voiceElements.set(url, el);
    }
    return el;
  }

  private stopActiveVoice() {
    if (this.activeVoiceEl) {
      try {
        this.activeVoiceEl.pause();
        this.activeVoiceEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeVoiceEl = null;
    }
    if (this.activeVoice) {
      try {
        this.activeVoice.stop();
        this.activeVoice.disconnect();
      } catch {
        // ignore
      }
      this.activeVoice = null;
    }
  }

  /** Pré-carrega em segundo plano todas as falas registradas para um herói. */
  preloadVoices(heroId: string) {
    if (this.muted) return;
    const prefix = `${heroId}_`;
    for (const [key, urls] of Object.entries(VOICE_FILES)) {
      if (!key.startsWith(prefix)) continue;
      for (const url of urls) {
        try {
          const el = this.getVoiceElement(url);
          el.load();
        } catch {
          // ignore
        }
        this.loadBuffer(`voice_${url}`, url).catch(() => {});
      }
    }
  }

  private playVoiceWebAudioFallback(url: string, volume: number, reqId: number) {
    const c = this.ensureCtx();
    if (!c || !this.voiceGain) return;
    this.loadBuffer(`voice_${url}`, url).then((buf) => {
      if (!buf || !this.ctx || !this.voiceGain || this.muted || reqId !== this.voiceRequestId) {
        return;
      }
      try {
        this.stopActiveVoice();
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(volume, this.ctx.currentTime);
        src.connect(g);
        g.connect(this.voiceGain);
        src.onended = () => {
          if (this.activeVoice === src) this.activeVoice = null;
        };
        this.activeVoice = src;
        this.duckSfx(Math.min(4.8, buf.duration));
        src.start(this.ctx.currentTime);
      } catch {
        // ignore
      }
    });
  }

  /**
   * Reproduz uma fala real (MP3) registrada em VOICE_FILES.
   * Usa HTMLAudioElement síncrono para tocar instantaneamente no primeiro toque (celular/iOS/iframe),
   * com fallback para Web Audio caso necessário.
   */
  playVoice(
    heroId: string,
    event: VoiceEvent,
    volume = 1.0,
    opts?: { force?: boolean; minGapMs?: number }
  ) {
    if (this.muted) return;
    const key = `${heroId}_${event}`;
    const url = this.pickVoiceUrl(key);
    if (!url) return;
    if (!opts?.force && !this.canPlay(`voice_${heroId}`, opts?.minGapMs ?? 2000)) return;

    const reqId = ++this.voiceRequestId;
    this.stopActiveVoice();

    try {
      const el = this.getVoiceElement(url);
      el.volume = Math.max(0, Math.min(1, volume));
      el.currentTime = 0;
      this.activeVoiceEl = el;
      el.onended = () => {
        if (this.activeVoiceEl === el) this.activeVoiceEl = null;
      };
      this.duckSfx(3.2);
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (reqId === this.voiceRequestId && !this.muted) {
            this.playVoiceWebAudioFallback(url, volume, reqId);
          }
        });
      }
    } catch {
      this.playVoiceWebAudioFallback(url, volume, reqId);
    }
  }

  /** Permite registrar vozes dinamicamente se carregadas em runtime. */
  registerVoice(heroId: string, event: VoiceEvent, urls?: string[]) {
    const key = `${heroId}_${event}`;
    VOICE_FILES[key] = urls && urls.length > 0 ? urls : [`/assets/voices/${key}.mp3`];
  }

  unlock() {
    this.ensureCtx();
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted) {
      this.ensureCtx();
    } else {
      this.stopActiveVoice();
    }
    return this.muted;
  }

  runSilently<T>(fn: () => T): T {
    const prev = this.muted;
    this.muted = true;
    try {
      return fn();
    } finally {
      this.muted = prev;
    }
  }

  // ==================== COMBATE & AÇÕES MODERNAS ====================

  hit() {
    if (!this.canPlay('hit', 42)) return;
    if (this.tryCustomSfx('hit', 0.65)) return;
    const j = this.jitter(0.9, 1.12);
    // Punch seco no peito + estalo médio de impacto
    this.tone(175 * j, 52 * j, 0.085, 'sine', 0.11, 0, { attack: 0.002, wet: 0.06 });
    this.tone(280 * j, 95 * j, 0.05, 'triangle', 0.05, 0, { attack: 0.002, filterFreq: 950, wet: 0.05 });
    this.noise(0.055, 0.075, 1600 * j, 620 * j, { type: 'bandpass', q: 1.4, wet: 0.08 });
  }

  arrow() {
    if (!this.canPlay('arrow', 55)) return;
    if (this.tryCustomSfx('arrow', 0.6)) return;
    const j = this.jitter(0.92, 1.1);
    // Vento da flecha + leve estalo de corda (sem som de "biu")
    this.noise(0.11, 0.065, 2900 * j, 950 * j, { type: 'bandpass', q: 1.6, wet: 0.1 });
    this.tone(320 * j, 165 * j, 0.06, 'triangle', 0.04, 0, { filterFreq: 1200, attack: 0.003, wet: 0.08 });
  }

  /** Disparo tático real da pistola rosa da Mih */
  pistolShot() {
    if (!this.canPlay('pistolShot', 65)) return;
    if (this.tryCustomSfx('pistol', 0.85)) return;
    const j = this.jitter(0.94, 1.06);
    // Transiente agudo explosivo + punch grave + estalo metálico do ferrolho
    this.noise(0.045, 0.22, 3400 * j, 1100 * j, { type: 'highpass', q: 0.8, attack: 0.001, wet: 0.22 });
    this.noise(0.13, 0.17, 1300 * j, 280 * j, { type: 'bandpass', q: 0.75, pink: true, attack: 0.002, wet: 0.32 });
    this.tone(240 * j, 46 * j, 0.095, 'sine', 0.2, 0, { attack: 0.001, wet: 0.12 });
    this.tone(1850 * j, 740 * j, 0.032, 'triangle', 0.045, 0.022, { filterFreq: 2600, attack: 0.001, wet: 0.08 });
  }

  /** Estalo supersônico do chicote 3D da Mih */
  whipCrack() {
    if (!this.canPlay('whipCrack', 95)) return;
    if (this.tryCustomSfx('whip', 0.85)) return;
    const j = this.jitter(0.94, 1.08);
    // Arrasto veloz pelo ar -> estalo seco supersônico!
    this.noise(0.075, 0.09, 520 * j, 3400 * j, { type: 'bandpass', q: 2.0, attack: 0.035, wet: 0.14 });
    this.noise(0.042, 0.26, 4800 * j, 1700 * j, {
      type: 'highpass',
      q: 1.1,
      delay: 0.058,
      attack: 0.001,
      wet: 0.34,
    });
    this.tone(920 * j, 160 * j, 0.038, 'sawtooth', 0.055, 0.058, {
      filterFreq: 2200,
      attack: 0.001,
      wet: 0.18,
    });
  }

  /** Lançamento da granada criogênica */
  cryoGrenadeThrow() {
    if (!this.canPlay('cryoThrow', 150)) return;
    const j = this.jitter(0.95, 1.05);
    this.tone(1650 * j, 2200 * j, 0.04, 'triangle', 0.045, 0, { attack: 0.002, wet: 0.12 });
    this.noise(0.18, 0.075, 650 * j, 1950 * j, { type: 'bandpass', q: 1.5, delay: 0.025, attack: 0.03, wet: 0.16 });
  }

  /** Detonação da granada de gelo com estilhaços cristalinos */
  cryoExplosion() {
    if (!this.canPlay('cryoBoom', 120)) return;
    if (this.tryCustomSfx('cryo', 0.9)) return;
    const j = this.jitter(0.95, 1.06);
    // Impacto grave abafado
    this.tone(128 * j, 34 * j, 0.34, 'sine', 0.24, 0, { attack: 0.003, wet: 0.28 });
    this.noise(0.28, 0.18, 950 * j, 210 * j, { type: 'lowpass', pink: true, attack: 0.004, wet: 0.38 });
    // Estilhaço de cristal de gelo
    this.noise(0.32, 0.14, 5200 * j, 2100 * j, { type: 'highpass', q: 1.2, delay: 0.015, attack: 0.003, wet: 0.44 });
    [2480, 3120, 3890, 4620].forEach((f, idx) => {
      this.tone(f * j, f * 0.86 * j, 0.19, 'sine', 0.038, 0.02 + idx * 0.028, { attack: 0.002, wet: 0.45 });
    });
  }

  /** Gancho metálico disparado pela Mih */
  grappleShot() {
    if (!this.canPlay('grapple', 150)) return;
    const j = this.jitter(0.95, 1.05);
    this.noise(0.14, 0.11, 2100 * j, 4200 * j, { type: 'bandpass', q: 2.8, attack: 0.006, wet: 0.2 });
    this.tone(1200 * j, 340 * j, 0.09, 'triangle', 0.075, 0.01, { filterFreq: 2400, attack: 0.002, wet: 0.18 });
    this.tone(680 * j, 920 * j, 0.045, 'square', 0.03, 0.11, { filterFreq: 1800, attack: 0.002, wet: 0.1 });
  }

  /** Impacto pesado da Meia-Lua de Compasso */
  heavyKick() {
    if (!this.canPlay('heavyKick', 120)) return;
    if (this.tryCustomSfx('kick', 0.9)) return;
    const j = this.jitter(0.94, 1.06);
    this.noise(0.14, 0.13, 380 * j, 1500 * j, { type: 'bandpass', q: 1.4, attack: 0.025, wet: 0.16 });
    this.tone(190 * j, 38 * j, 0.24, 'sine', 0.28, 0.03, { attack: 0.002, wet: 0.26 });
    this.noise(0.12, 0.18, 1200 * j, 360 * j, { type: 'bandpass', q: 0.9, delay: 0.03, attack: 0.001, wet: 0.22 });
  }

  /** Sirene curta e realista da viatura policial */
  siren() {
    if (!this.canPlay('siren', 650)) return;
    if (this.tryCustomSfx('siren', 0.85)) return;
    const c = this.ensureCtx();
    if (!c || !this.sfxGain) return;
    try {
      const now = c.currentTime;
      const osc = c.createOscillator();
      const flt = c.createBiquadFilter();
      const g = c.createGain();
      osc.type = 'sawtooth';
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1050, now);
      flt.Q.setValueAtTime(2.0, now);

      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.24);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.52);
      osc.frequency.exponentialRampToValueAtTime(990, now + 0.78);
      osc.frequency.exponentialRampToValueAtTime(620, now + 1.05);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.072, now + 0.06);
      g.gain.setValueAtTime(0.068, now + 0.82);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.12);

      osc.connect(flt);
      flt.connect(g);
      this.connectOut(g, 0.35);
      osc.start(now);
      osc.stop(now + 1.15);
    } catch {
      // ignore
    }
  }

  /** Freada curta de pneu quando a viatura para pra Mih saltar */
  tireBrake() {
    if (!this.canPlay('tireBrake', 600)) return;
    this.noise(0.28, 0.065, 2100, 1650, { type: 'bandpass', q: 5.5, attack: 0.02, wet: 0.2 });
    this.tone(100, 42, 0.22, 'sine', 0.08, 0, { attack: 0.01, wet: 0.1 });
  }

  frostWave() {
    if (!this.canPlay('frostWave', 90)) return;
    this.cryoExplosion();
  }

  blessing() {
    if (!this.canPlay('blessing', 140)) return;
    // Acorde quente e etéreo (bem mais refinado que senoide simples)
    [329.63, 440, 554.37, 659.25].forEach((freq, i) => {
      this.tone(freq, freq * 1.008, 0.52, 'triangle', 0.036, i * 0.045, {
        attack: 0.04,
        filterFreq: 1900,
        wet: 0.42,
      });
    });
    this.tone(1318.5, 1318.5, 0.45, 'sine', 0.022, 0.14, { attack: 0.05, wet: 0.5 });
  }

  revive() {
    if (!this.canPlay('revive', 160)) return;
    this.tone(220, 440, 0.35, 'sawtooth', 0.04, 0, { filterFreq: 950, attack: 0.05, wet: 0.35 });
    [329.63, 493.88, 659.25, 987.77].forEach((f, i) => {
      this.tone(f, f, 0.44, 'triangle', 0.042, 0.06 + i * 0.06, {
        attack: 0.02,
        filterFreq: 2600,
        wet: 0.42,
      });
    });
  }

  taunt() {
    if (!this.canPlay('taunt', 140)) return;
    const j = this.jitter(0.95, 1.05);
    this.tone(155 * j, 58 * j, 0.28, 'sawtooth', 0.075, 0, {
      filterFreq: 520,
      q: 1.8,
      attack: 0.015,
      wet: 0.28,
    });
    this.noise(0.24, 0.075, 420 * j, 180 * j, { type: 'bandpass', pink: true, q: 1.2, wet: 0.2 });
  }

  bulwark() {
    if (!this.canPlay('bulwark', 140)) return;
    const j = this.jitter(0.95, 1.05);
    // Impacto metálico de escudo pesado
    this.tone(125 * j, 48 * j, 0.22, 'sine', 0.16, 0, { attack: 0.002, wet: 0.2 });
    this.tone(415 * j, 360 * j, 0.26, 'triangle', 0.06, 0, { filterFreq: 1800, attack: 0.002, wet: 0.36 });
    this.tone(742 * j, 690 * j, 0.22, 'sine', 0.036, 0.004, { attack: 0.002, wet: 0.4 });
    this.noise(0.08, 0.09, 2100 * j, 800 * j, { type: 'bandpass', q: 2.2, wet: 0.24 });
  }

  spin() {
    if (!this.canPlay('spin', 75)) return;
    const j = this.jitter(0.92, 1.1);
    this.noise(0.17, 0.11, 520 * j, 2400 * j, { type: 'bandpass', q: 1.8, attack: 0.03, wet: 0.18 });
    this.tone(240 * j, 420 * j, 0.11, 'triangle', 0.035, 0, { filterFreq: 1400, attack: 0.02, wet: 0.12 });
  }

  stunArrow() {
    if (!this.canPlay('stunArrow', 95)) return;
    const j = this.jitter(0.94, 1.08);
    this.noise(0.09, 0.14, 4200 * j, 1100 * j, { type: 'bandpass', q: 1.8, attack: 0.002, wet: 0.26 });
    this.tone(920 * j, 175 * j, 0.14, 'sawtooth', 0.055, 0, {
      filterFreq: 2100,
      attack: 0.002,
      wet: 0.22,
    });
    this.tone(160 * j, 48 * j, 0.14, 'sine', 0.12, 0.01, { attack: 0.002, wet: 0.12 });
  }

  drop() {
    if (!this.canPlay('drop', 80)) return;
    const j = this.jitter(0.97, 1.04);
    this.tone(880 * j, 880 * j, 0.14, 'sine', 0.05, 0, { attack: 0.004, wet: 0.32 });
    this.tone(1318.5 * j, 1318.5 * j, 0.24, 'triangle', 0.045, 0.055, {
      filterFreq: 3200,
      attack: 0.004,
      wet: 0.38,
    });
  }

  upgrade() {
    if (!this.canPlay('upgrade', 100)) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.tone(f, f * 1.004, 0.26, 'triangle', 0.05, idx * 0.045, {
        filterFreq: 2800,
        attack: 0.008,
        wet: 0.32,
      });
    });
  }

  castleHit() {
    if (!this.canPlay('castleHit', 110)) return;
    const j = this.jitter(0.94, 1.05);
    this.tone(98 * j, 30 * j, 0.34, 'sine', 0.24, 0, { attack: 0.003, wet: 0.3 });
    this.noise(0.28, 0.16, 480 * j, 140 * j, { type: 'lowpass', pink: true, attack: 0.005, wet: 0.32 });
  }

  ultimate() {
    if (!this.canPlay('ultimate', 220)) return;
    if (this.tryCustomSfx('ultimate', 0.9)) return;
    // Impacto cinematográfico de Ultimate: riser sub + acorde épico + brilho agudo
    this.tone(72, 165, 0.22, 'sawtooth', 0.085, 0, { filterFreq: 480, attack: 0.04, wet: 0.32 });
    this.tone(110, 38, 0.42, 'sine', 0.24, 0.14, { attack: 0.004, wet: 0.28 });
    this.noise(0.32, 0.14, 1400, 4200, { type: 'bandpass', q: 1.4, delay: 0.06, attack: 0.05, wet: 0.4 });
    [261.63, 392.0, 523.25, 659.25].forEach((f, idx) => {
      this.tone(f, f, 0.52, 'triangle', 0.052, 0.12 + idx * 0.025, {
        filterFreq: 2400,
        attack: 0.015,
        wet: 0.42,
      });
    });
  }
}

export const SoundEngine = new SoundController();
