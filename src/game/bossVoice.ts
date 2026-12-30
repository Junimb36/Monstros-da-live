export interface BossVoiceSpeech {
  id: number;
  username: string;
  message: string;
  reply: string;
  loading?: boolean;
  speaking: boolean;
  error?: string | null;
}

export interface BossVoiceRequestResult {
  ok?: boolean;
  reply?: string;
  audioBase64?: string | null;
  mimeType?: string;
  ttsError?: string | null;
  error?: string;
}

type Listener = (state: {
  activeSpeech: BossVoiceSpeech | null;
  busy: boolean;
  lastError: string | null;
  audioBlocked: boolean;
}) => void;

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

class BossVoiceController {
  private audioCtx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private persistentAudioEl: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private queue: Array<{
    username: string;
    message: string;
    context?: string;
    bossName?: string;
    bossPersona?: string;
    force?: boolean;
  }> = [];
  private processing = false;
  private activeSpeech: BossVoiceSpeech | null = null;
  private lastError: string | null = null;
  private audioBlocked = false;
  private lastSpokenAt = 0;
  private nextId = 1;
  private volume = 0.92;
  private hideTimer: number | null = null;
  private retryTimer: number | null = null;
  private listeners = new Set<Listener>();

  /** Desbloqueia AudioContext + HTMLAudioElement persistente dentro do toque/clique do usuário. */
  unlock() {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!this.audioCtx) {
          this.audioCtx = new AudioCtx();
        }
        if (this.audioCtx.state === 'suspended') {
          void this.audioCtx.resume().catch(() => {});
        }
      }
      if (!this.persistentAudioEl) {
        const el = new Audio();
        el.preload = 'auto';
        this.persistentAudioEl = el;
      }
      if (this.audioBlocked) {
        this.audioBlocked = false;
        this.lastError = null;
        this.emit();
      }
    } catch {
      // Ignore unlock errors
    }
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }

  getSnapshot() {
    return {
      activeSpeech: this.activeSpeech,
      busy: this.processing || this.queue.length > 0,
      lastError: this.lastError,
      audioBlocked: this.audioBlocked,
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  setVolume(vol: number) {
    this.volume = Math.max(0.05, Math.min(1, vol));
    if (this.activeGain && this.audioCtx) {
      this.activeGain.gain.setValueAtTime(this.volume, this.audioCtx.currentTime);
    }
    if (this.persistentAudioEl) {
      this.persistentAudioEl.volume = this.volume;
    }
  }

  private stopCurrentPlayback() {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore
      }
      this.activeSource = null;
    }
    if (this.persistentAudioEl) {
      try {
        this.persistentAudioEl.pause();
      } catch {
        // Ignore
      }
    }
    if (this.activeBlobUrl) {
      try {
        URL.revokeObjectURL(this.activeBlobUrl);
      } catch {
        // Ignore
      }
      this.activeBlobUrl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  clearQueue() {
    this.queue = [];
    this.stopCurrentPlayback();
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.activeSpeech = null;
    this.emit();
  }

  enqueue(
    username: string,
    message: string,
    opts?: { context?: string; bossName?: string; bossPersona?: string; force?: boolean }
  ) {
    const cleanUser = (username || 'Espectador').trim().slice(0, 24) || 'Espectador';
    const cleanMsg = (message || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!cleanMsg) return;

    const now = Date.now();
    if (!opts?.force) {
      if (this.processing && now - this.lastSpokenAt < 1800) {
        // Atualiza a fila com o comentário mais recente em vez de ignorar tudo
        this.queue = [
          {
            username: cleanUser,
            message: cleanMsg,
            context: opts?.context,
            bossName: opts?.bossName,
            bossPersona: opts?.bossPersona,
            force: false,
          },
        ];
        return;
      }
      if (this.queue.length >= 2) {
        this.queue.shift();
      }
    } else {
      // Teste manual fura a fila para resposta imediata
      this.queue = [];
    }

    this.queue.push({
      username: cleanUser,
      message: cleanMsg,
      context: opts?.context,
      bossName: opts?.bossName,
      bossPersona: opts?.bossPersona,
      force: opts?.force,
    });
    void this.drain();
  }

  private async drain() {
    if (this.processing) return;
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const item = this.queue.shift();
    if (!item) {
      this.emit();
      return;
    }

    this.processing = true;
    this.lastError = null;
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    // Mostra imediatamente o comentário recebido no balão enquanto o Chefão prepara a resposta
    this.activeSpeech = {
      id: this.nextId++,
      username: item.username,
      message: item.message,
      reply: `“${item.message}”`,
      loading: true,
      speaking: false,
      error: null,
    };
    this.emit();

    let scheduledRetry = false;
    try {
      const res = await fetch('/api/boss-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: item.username,
          message: item.message,
          context: item.context || '',
          bossName: item.bossName || '',
          bossPersona: item.bossPersona || '',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as BossVoiceRequestResult;

      if (res.status === 429) {
        scheduledRetry = true;
        this.queue.unshift(item);
        this.retryTimer = window.setTimeout(() => {
          this.retryTimer = null;
          void this.drain();
        }, 1800);
        return;
      }

      if (!res.ok || !data.reply) {
        const msg =
          data.error || `Erro ao gerar resposta do Chefão IA (HTTP ${res.status}).`;
        this.lastError = msg;
        this.activeSpeech = {
          id: this.nextId++,
          username: item.username,
          message: item.message,
          reply: msg,
          loading: false,
          speaking: false,
          error: msg,
        };
        this.emit();
        this.scheduleHide(5500);
        return;
      }

      this.lastSpokenAt = Date.now();
      const speechId = this.nextId++;
      this.activeSpeech = {
        id: speechId,
        username: item.username,
        message: item.message,
        reply: data.reply,
        loading: false,
        speaking: true,
        error: data.ttsError || null,
      };
      if (data.ttsError) {
        this.lastError = data.ttsError;
      }
      this.emit();

      if (data.audioBase64) {
        const played = await this.playAudioRobust(data.audioBase64, data.mimeType || 'audio/wav');
        if (!played && !this.audioBlocked) {
          await this.speakBrowserFallback(data.reply);
        }
      } else {
        await this.speakBrowserFallback(data.reply);
      }

      if (this.activeSpeech && this.activeSpeech.id === speechId) {
        this.activeSpeech = { ...this.activeSpeech, speaking: false };
        this.emit();
      }
      this.scheduleHide(2600);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Falha de conexão com o servidor do Chefão IA.';
      this.lastError = msg;
      this.emit();
      this.scheduleHide(4000);
    } finally {
      this.processing = false;
      if (!scheduledRetry && this.queue.length > 0) {
        this.retryTimer = window.setTimeout(() => {
          this.retryTimer = null;
          void this.drain();
        }, 350);
      } else if (!scheduledRetry) {
        this.emit();
      }
    }
  }

  private scheduleHide(delayMs: number) {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
    }
    this.hideTimer = window.setTimeout(() => {
      this.activeSpeech = null;
      this.hideTimer = null;
      this.emit();
    }, delayMs);
  }

  /**
   * Reprodução robusta que funciona em Chrome desktop, Android e iframe mesmo após fetch assíncrono:
   * 1) Web Audio API (AudioContext já desbloqueado no toque)
   * 2) Fallback Blob URL no HTMLAudioElement persistente
   */
  private async playAudioRobust(base64: string, mimeType: string): Promise<boolean> {
    this.stopCurrentPlayback();

    let buf: ArrayBuffer;
    try {
      buf = base64ToArrayBuffer(base64);
    } catch {
      this.lastError = 'Áudio do Chefão inválido.';
      return false;
    }

    // Tentativa 1: Web Audio API (imune a limites de data URI e mais confiável em mobile/iframe)
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!this.audioCtx) {
          this.audioCtx = new AudioCtx();
        }
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume().catch(() => {});
        }
        if (this.audioCtx.state === 'running') {
          const decoded = await this.audioCtx.decodeAudioData(buf.slice(0));
          await new Promise<void>((resolve) => {
            if (!this.audioCtx) {
              resolve();
              return;
            }
            const src = this.audioCtx.createBufferSource();
            src.buffer = decoded;
            const gain = this.audioCtx.createGain();
            gain.gain.setValueAtTime(this.volume, this.audioCtx.currentTime);
            src.connect(gain);
            gain.connect(this.audioCtx.destination);
            this.activeSource = src;
            this.activeGain = gain;
            this.audioBlocked = false;

            let settled = false;
            const done = () => {
              if (settled) return;
              settled = true;
              if (this.activeSource === src) this.activeSource = null;
              if (this.activeGain === gain) this.activeGain = null;
              resolve();
            };
            src.onended = done;
            src.start(0);
            window.setTimeout(done, Math.min(20000, Math.max(2000, Math.ceil(decoded.duration * 1000) + 1200)));
          });
          return true;
        }
      }
    } catch {
      // Cai para fallback HTMLAudioElement com Blob URL
    }

    // Tentativa 2: Blob URL em HTMLAudioElement persistente
    return new Promise<boolean>((resolve) => {
      try {
        const blob = new Blob([buf], { type: mimeType || 'audio/wav' });
        const url = URL.createObjectURL(blob);
        this.activeBlobUrl = url;
        const el = this.persistentAudioEl || new Audio();
        this.persistentAudioEl = el;
        el.src = url;
        el.volume = this.volume;

        let settled = false;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (this.activeBlobUrl === url) {
            try {
              URL.revokeObjectURL(url);
            } catch {
              // Ignore
            }
            this.activeBlobUrl = null;
          }
          resolve(ok);
        };

        el.onended = () => done(true);
        el.onerror = () => {
          this.lastError = 'Não foi possível reproduzir o áudio da voz do Chefão.';
          done(false);
        };

        void el.play()
          .then(() => {
            this.audioBlocked = false;
          })
          .catch(() => {
            this.audioBlocked = true;
            this.lastError = 'Toque na tela para liberar a voz do Chefão.';
            this.emit();
            done(false);
          });

        window.setTimeout(() => done(true), 18000);
      } catch {
        this.lastError = 'Erro ao iniciar reprodução de voz.';
        resolve(false);
      }
    });
  }

  /** Fallback instantâneo em PT-BR nativo caso a síntese Gemini TTS falhe/demore */
  private speakBrowserFallback(text: string): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.replace(/@/g, ''));
        utter.lang = 'pt-BR';
        utter.rate = 0.96;
        utter.pitch = 0.72;
        utter.volume = this.volume;
        const ptVoice = window.speechSynthesis
          .getVoices()
          .find((v) => /pt[-_]br/i.test(v.lang));
        if (ptVoice) utter.voice = ptVoice;

        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        utter.onend = done;
        utter.onerror = done;
        window.speechSynthesis.speak(utter);
        window.setTimeout(done, 8000);
      } catch {
        resolve();
      }
    });
  }
}

export const bossVoice = new BossVoiceController();
