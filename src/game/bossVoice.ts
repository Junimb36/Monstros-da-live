export interface BossVoiceSpeech {
  id: number;
  username: string;
  message: string;
  reply: string;
  loading?: boolean;
  speaking: boolean;
  error?: string | null;
}

type Listener = (state: {
  activeSpeech: BossVoiceSpeech | null;
  busy: boolean;
  lastError: string | null;
  audioBlocked: boolean;
}) => void;

type BossVoiceSource = 'chat' | 'event' | 'idle';
type BossVoicePriority = 'chat' | 'event' | 'idle' | 'manual';

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

function sanitizeBase64(input: string): string {
  const stripped = input.replace(/^data:[^;]+;base64,/i, '');
  return stripped.replace(/\s+/g, '');
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = window.atob(sanitizeBase64(base64));
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  return base64ToUint8Array(base64).buffer as ArrayBuffer;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return window.btoa(binary);
}

function wrapPcmBytesAsWav(chunks: Uint8Array[], sampleRate = 24000): Uint8Array {
  const totalPcmLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const out = new Uint8Array(44 + totalPcmLen);
  const view = new DataView(out.buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[offset + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalPcmLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalPcmLen, true);
  let pos = 44;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallbackError = 'TIMEOUT'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(fallbackError)), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function decodePcmL16(ctx: AudioContext, buf: ArrayBuffer, mimeType: string): AudioBuffer {
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, Number(rateMatch[1]) || 24000)) : 24000;
  const samples = Math.floor(buf.byteLength / 2);
  const view = new DataView(buf);
  const audioBuffer = ctx.createBuffer(1, Math.max(1, samples), sampleRate);
  const channel = audioBuffer.getChannelData(0);
  for (let i = 0; i < samples; i++) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }
  return audioBuffer;
}

class BossVoiceController {
  private audioCtx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeStreamSources = new Set<AudioBufferSourceNode>();
  private activeGain: GainNode | null = null;
  private persistentAudioEl: HTMLAudioElement | null = null;
  private elPrimed = false;
  private ctxPrimed = false;
  private activeBlobUrl: string | null = null;
  private resolveActivePlayback: (() => void) | null = null;
  private pendingBlockedAudio: {
    base64: string;
    mimeType: string;
    reply: string;
    username: string;
    message: string;
  } | null = null;
  private queue: Array<{
    username: string;
    message: string;
    context?: string;
    bossName?: string;
    bossPersona?: string;
    force?: boolean;
    priority: BossVoicePriority;
    source: BossVoiceSource;
  }> = [];
  private processing = false;
  private activeSpeech: BossVoiceSpeech | null = null;
  private lastError: string | null = null;
  private audioBlocked = false;
  private lastSpokenAt = Date.now();
  private nextId = 1;
  private volume = 0.92;
  private hideTimer: number | null = null;
  private retryTimer: number | null = null;
  private abortController: AbortController | null = null;
  private listeners = new Set<Listener>();

  getLastActivityAt(): number {
    return this.lastSpokenAt;
  }

  /** Desbloqueia AudioContext + HTMLAudioElement com áudio silencioso dentro do toque do usuário. */
  unlock() {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!this.audioCtx || this.audioCtx.state === 'closed') {
          this.audioCtx = new AudioCtx();
          this.ctxPrimed = false;
        }
        if (this.audioCtx.state === 'suspended') {
          void this.audioCtx.resume().catch(() => {});
        }
        if (!this.ctxPrimed) {
          try {
            const silent = this.audioCtx.createBuffer(1, 1, this.audioCtx.sampleRate || 24000);
            const src = this.audioCtx.createBufferSource();
            src.buffer = silent;
            src.connect(this.audioCtx.destination);
            src.start(0);
            this.ctxPrimed = true;
          } catch {
            // Ignore primer errors
          }
        }
      }

      if (!this.persistentAudioEl) {
        const el = new Audio();
        el.preload = 'auto';
        el.setAttribute('playsinline', 'true');
        this.persistentAudioEl = el;
      }

      if (!this.elPrimed && this.persistentAudioEl && !this.activeBlobUrl) {
        const el = this.persistentAudioEl;
        el.src = SILENT_WAV_DATA_URI;
        el.volume = 0.01;
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            el.pause();
            el.currentTime = 0;
            el.volume = this.volume;
            this.elPrimed = true;
          }).catch(() => {
            el.volume = this.volume;
          });
        }
      }

      const wasBlocked = this.audioBlocked;
      if (wasBlocked) {
        this.audioBlocked = false;
        this.lastError = null;
        this.emit();
      }

      if (this.pendingBlockedAudio && !this.processing) {
        const pending = this.pendingBlockedAudio;
        this.pendingBlockedAudio = null;
        void this.replayBlocked(pending);
      }
    } catch {
      // Ignore unlock errors
    }
  }

  private async replayBlocked(pending: {
    base64: string;
    mimeType: string;
    reply: string;
    username: string;
    message: string;
  }) {
    const speechId = this.nextId++;
    this.activeSpeech = {
      id: speechId,
      username: pending.username,
      message: pending.message,
      reply: pending.reply,
      loading: false,
      speaking: true,
      error: null,
    };
    this.emit();
    const played = await this.playAudioRobust(pending.base64, pending.mimeType);
    if (!played && !this.audioBlocked && !this.lastError) {
      this.lastError = 'Não foi possível reproduzir a voz do Chefão.';
    }
    this.lastSpokenAt = Date.now();
    if (this.activeSpeech && this.activeSpeech.id === speechId) {
      this.activeSpeech = { ...this.activeSpeech, speaking: false };
      this.emit();
    }
    this.scheduleHide(2600);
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

  private ensureAudioContext(): AudioContext | null {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioCtx();
      this.ctxPrimed = false;
    }
    return this.audioCtx;
  }

  private stopCurrentPlayback() {
    if (this.resolveActivePlayback) {
      const done = this.resolveActivePlayback;
      this.resolveActivePlayback = null;
      done();
    }
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore
      }
      this.activeSource = null;
    }
    for (const src of this.activeStreamSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore
      }
    }
    this.activeStreamSources.clear();
    this.activeGain = null;
    if (this.persistentAudioEl) {
      try {
        this.persistentAudioEl.onended = null;
        this.persistentAudioEl.onerror = null;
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
  }

  clearQueue() {
    this.queue = [];
    this.pendingBlockedAudio = null;
    if (this.abortController) {
      try {
        this.abortController.abort();
      } catch {
        // Ignore
      }
      this.abortController = null;
    }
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
    opts?: {
      context?: string;
      bossName?: string;
      bossPersona?: string;
      force?: boolean;
      priority?: BossVoicePriority;
      source?: BossVoiceSource;
    }
  ) {
    const cleanUser =
      (username || 'Espectador')
        .replace(/^@+/, '')
        .trim()
        .slice(0, 24) || 'Espectador';
    const cleanMsg = (message || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!cleanMsg) return;

    const priority: BossVoicePriority = opts?.priority
      ? opts.priority
      : opts?.force
        ? 'manual'
        : 'chat';
    const source: BossVoiceSource = opts?.source
      ? opts.source
      : priority === 'event'
        ? 'event'
        : priority === 'idle'
          ? 'idle'
          : 'chat';
    const now = Date.now();

    if (priority === 'manual' || opts?.force) {
      this.queue = [];
    } else if (priority === 'idle') {
      // Provocação de silêncio só entra se não houver nada acontecendo
      if (this.processing || this.queue.length > 0 || now - this.lastSpokenAt < 22000) {
        return;
      }
    } else if (priority === 'event') {
      // Eventos automáticos da batalha nunca atrapalham o chat real nem spammam a voz
      if (this.processing || this.queue.length > 0 || now - this.lastSpokenAt < 9000) {
        return;
      }
    } else {
      // Mantém só o comentário mais recente do chat para respostas sempre rápidas e atuais
      this.queue = this.queue.filter((q) => q.priority === 'manual');
    }

    if (priority === 'chat' || priority === 'manual') {
      this.lastSpokenAt = now;
    }

    this.queue.push({
      username: cleanUser,
      message: cleanMsg,
      context: opts?.context,
      bossName: opts?.bossName,
      bossPersona: opts?.bossPersona,
      force: opts?.force,
      priority,
      source,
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

    const loadingSpeechId = this.nextId++;
    this.activeSpeech = {
      id: loadingSpeechId,
      username: item.username,
      message: item.message,
      reply: item.source === 'idle' ? '...' : `“${item.message}”`,
      loading: true,
      speaking: false,
      error: null,
    };
    this.emit();

    let scheduledRetry = false;
    const controller = new AbortController();
    this.abortController = controller;
    const fetchTimeout = window.setTimeout(() => controller.abort(), 30000);

    // Estado de streaming de áudio progressivo (24kHz mono 16-bit LE PCM)
    let streamSpeechId = loadingSpeechId;
    let receivedReply = '';
    let streamSampleRate = 24000;
    let leftoverByte: number | null = null;
    let nextStartTime = 0;
    let lastChunkEndedAt = 0;
    let streamedChunks = 0;
    let streamPlaybackStarted = false;
    let streamGainNode: GainNode | null = null;
    let streamBassNode: BiquadFilterNode | null = null;
    let blockedPcmChunks: Uint8Array[] = [];
    let audioBlockedDuringStream = false;
    let streamErrorMsg: string | null = null;

    const schedulePcmChunk = async (rawBytes: Uint8Array, sampleRate: number) => {
      if (rawBytes.byteLength === 0) return;
      streamSampleRate = sampleRate || 24000;

      // Guarda sempre para fallback de desbloqueio caso autoplay esteja suspenso
      const ctx = this.ensureAudioContext();
      if (ctx && ctx.state === 'suspended') {
        await withTimeout(ctx.resume(), 250, 'RESUME_TIMEOUT').catch(() => {});
      }

      if (!ctx || ctx.state !== 'running') {
        audioBlockedDuringStream = true;
        blockedPcmChunks.push(rawBytes);
        return;
      }

      if (!streamPlaybackStarted) {
        this.stopCurrentPlayback();
        streamPlaybackStarted = true;
        this.audioBlocked = false;
        this.pendingBlockedAudio = null;
        streamBassNode = ctx.createBiquadFilter();
        streamBassNode.type = 'lowshelf';
        streamBassNode.frequency.setValueAtTime(145, ctx.currentTime);
        streamBassNode.gain.setValueAtTime(3.5, ctx.currentTime);
        streamGainNode = ctx.createGain();
        streamGainNode.gain.setValueAtTime(this.volume, ctx.currentTime);
        streamBassNode.connect(streamGainNode);
        streamGainNode.connect(ctx.destination);
        this.activeGain = streamGainNode;
        nextStartTime = ctx.currentTime + 0.04;
      }

      // Alinha fronteiras de byte ímpar entre chunks PCM 16-bit LE
      let combined: Uint8Array;
      if (leftoverByte !== null) {
        combined = new Uint8Array(1 + rawBytes.byteLength);
        combined[0] = leftoverByte;
        combined.set(rawBytes, 1);
        leftoverByte = null;
      } else {
        combined = rawBytes;
      }
      if (combined.byteLength % 2 === 1) {
        leftoverByte = combined[combined.byteLength - 1];
        combined = combined.subarray(0, combined.byteLength - 1);
      }
      const samples = Math.floor(combined.byteLength / 2);
      if (samples <= 0) return;

      const audioBuffer = ctx.createBuffer(1, samples, streamSampleRate);
      const ch = audioBuffer.getChannelData(0);
      const view = new DataView(combined.buffer, combined.byteOffset, samples * 2);
      for (let i = 0; i < samples; i++) {
        ch[i] = view.getInt16(i * 2, true) / 32768;
      }

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      if (streamBassNode) {
        src.connect(streamBassNode);
      } else {
        src.connect(ctx.destination);
      }

      const startAt = Math.max(ctx.currentTime + 0.025, nextStartTime);
      nextStartTime = startAt + audioBuffer.duration;
      lastChunkEndedAt = Math.max(lastChunkEndedAt, nextStartTime);
      streamedChunks++;
      this.activeStreamSources.add(src);
      src.onended = () => {
        this.activeStreamSources.delete(src);
      };
      src.start(startAt);
    };

    try {
      const res = await fetch('/api/boss-voice-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          username: item.username,
          message: item.message,
          context: item.context || '',
          bossName: item.bossName || '',
          bossPersona: item.bossPersona || '',
          source: item.source,
        }),
      });

      if (res.status === 429) {
        scheduledRetry = true;
        this.queue.unshift(item);
        this.activeSpeech = {
          id: this.nextId++,
          username: item.username,
          message: item.message,
          reply: 'Respirando... já vou responder!',
          loading: true,
          speaking: false,
          error: null,
        };
        this.emit();
        this.retryTimer = window.setTimeout(() => {
          this.retryTimer = null;
          void this.drain();
        }, 1400);
        return;
      }

      if (!res.ok || !res.body) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        const msg = errData.error || `Erro ao gerar resposta do Chefão IA (HTTP ${res.status}).`;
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
        this.scheduleHide(5000);
        return;
      }

      // Lê eventos SSE progressivamente: `meta` abre o balão já em ~1s; `audio` começa a tocar já no 1º chunk
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      const handleSseBlock = async (block: string) => {
        const lines = block.split('\n');
        let eventName = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLine += line.slice(5).trim();
          }
        }
        if (!dataLine) return;
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === 'meta' && typeof payload.reply === 'string') {
          receivedReply = payload.reply;
          this.lastSpokenAt = Date.now();
          streamSpeechId = this.nextId++;
          this.activeSpeech = {
            id: streamSpeechId,
            username: item.username,
            message: item.message,
            reply: receivedReply,
            loading: false,
            speaking: true,
            error: null,
          };
          this.emit();
        } else if (eventName === 'audio' && typeof payload.data === 'string') {
          const sr = typeof payload.sampleRate === 'number' ? payload.sampleRate : 24000;
          try {
            const bytes = base64ToUint8Array(payload.data);
            await schedulePcmChunk(bytes, sr);
          } catch {
            // Ignora chunk corrompido isolado
          }
        } else if (eventName === 'error' && typeof payload.error === 'string') {
          streamErrorMsg = payload.error;
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        sseBuffer = sseBuffer.replace(/\r\n/g, '\n');
        let sepIdx = sseBuffer.indexOf('\n\n');
        while (sepIdx !== -1) {
          const block = sseBuffer.slice(0, sepIdx).trim();
          sseBuffer = sseBuffer.slice(sepIdx + 2);
          if (block) await handleSseBlock(block);
          sepIdx = sseBuffer.indexOf('\n\n');
        }
      }
      if (sseBuffer.trim()) {
        await handleSseBlock(sseBuffer.trim());
      }

      if (!receivedReply) {
        const msg = streamErrorMsg || 'O Chefão IA ficou sem resposta desta vez.';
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
        this.scheduleHide(4800);
        return;
      }

      if (streamPlaybackStarted && streamedChunks > 0 && this.audioCtx) {
        this.lastError = null;
        const remainingMs = Math.max(0, Math.ceil((lastChunkEndedAt - this.audioCtx.currentTime) * 1000));
        if (remainingMs > 0) {
          await new Promise<void>((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              if (this.resolveActivePlayback === finish) this.resolveActivePlayback = null;
              resolve();
            };
            const timer = window.setTimeout(finish, Math.min(20000, remainingMs + 140));
            this.resolveActivePlayback = finish;
          });
        }
      } else if (audioBlockedDuringStream && blockedPcmChunks.length > 0) {
        const wavBytes = wrapPcmBytesAsWav(blockedPcmChunks, streamSampleRate);
        const wavBase64 = uint8ArrayToBase64(wavBytes);
        const played = await this.playAudioRobust(wavBase64, 'audio/wav');
        if (!played && this.audioBlocked) {
          this.pendingBlockedAudio = {
            base64: wavBase64,
            mimeType: 'audio/wav',
            reply: receivedReply,
            username: item.username,
            message: item.message,
          };
        } else if (played) {
          this.lastError = null;
        }
      } else {
        this.lastError = streamErrorMsg || 'Voz IA indisponível neste momento.';
        if (this.activeSpeech && this.activeSpeech.id === streamSpeechId) {
          this.activeSpeech = {
            ...this.activeSpeech,
            speaking: false,
            error: this.lastError,
          };
          this.emit();
        }
      }

      this.lastSpokenAt = Date.now();
      if (this.activeSpeech && this.activeSpeech.id === streamSpeechId) {
        this.activeSpeech = { ...this.activeSpeech, speaking: false };
        this.emit();
      }
      this.scheduleHide(2600);
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (!isAbort) {
        const msg = err instanceof Error
          ? err.message
          : 'Falha de conexão com o servidor do Chefão IA.';
        this.lastError = msg;
        this.emit();
        this.scheduleHide(3600);
      }
    } finally {
      window.clearTimeout(fetchTimeout);
      if (this.abortController === controller) {
        this.abortController = null;
      }
      if (this.activeGain === streamGainNode) {
        this.activeGain = null;
      }
      this.processing = false;
      if (!scheduledRetry && this.queue.length > 0) {
        this.retryTimer = window.setTimeout(() => {
          this.retryTimer = null;
          void this.drain();
        }, 80);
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
   * Reprodução robusta para replay de áudio desbloqueado (WAV/PCM):
   * 1) Web Audio API com reforço grave
   * 2) Fallback Blob URL no HTMLAudioElement persistente
   */
  private async playAudioRobust(base64: string, mimeType: string): Promise<boolean> {
    this.stopCurrentPlayback();

    let buf: ArrayBuffer;
    try {
      buf = base64ToArrayBuffer(base64);
      if (buf.byteLength === 0) {
        throw new Error('EMPTY_AUDIO');
      }
    } catch {
      this.lastError = 'Áudio do Chefão inválido.';
      return false;
    }

    try {
      const ctx = this.ensureAudioContext();
      if (ctx) {
        if (ctx.state === 'suspended') {
          await withTimeout(ctx.resume(), 600, 'RESUME_TIMEOUT').catch(() => {});
        }
        if (ctx.state === 'running') {
          const lowerMime = (mimeType || '').toLowerCase();
          const decoded =
            /audio\/(l16|pcm)/i.test(lowerMime)
              ? decodePcmL16(ctx, buf, lowerMime)
              : await withTimeout(
                  ctx.decodeAudioData(buf.slice(0)),
                  4500,
                  'DECODE_TIMEOUT'
                );

          await new Promise<void>((resolve) => {
            const src = ctx.createBufferSource();
            src.buffer = decoded;
            const bass = ctx.createBiquadFilter();
            bass.type = 'lowshelf';
            bass.frequency.setValueAtTime(145, ctx.currentTime);
            bass.gain.setValueAtTime(3.5, ctx.currentTime);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(this.volume, ctx.currentTime);
            src.connect(bass);
            bass.connect(gain);
            gain.connect(ctx.destination);
            this.activeSource = src;
            this.activeGain = gain;
            this.audioBlocked = false;
            this.pendingBlockedAudio = null;

            let settled = false;
            const done = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              if (this.resolveActivePlayback === done) this.resolveActivePlayback = null;
              if (this.activeSource === src) this.activeSource = null;
              if (this.activeGain === gain) this.activeGain = null;
              resolve();
            };
            const timer = window.setTimeout(
              done,
              Math.min(22000, Math.max(2000, Math.ceil(decoded.duration * 1000) + 1200))
            );
            this.resolveActivePlayback = done;
            src.onended = done;
            src.start(0);
          });
          return true;
        }
      }
    } catch {
      // Cai para fallback HTMLAudioElement com Blob URL
    }

    return new Promise<boolean>((resolve) => {
      try {
        const blob = new Blob([buf], { type: mimeType || 'audio/wav' });
        const url = URL.createObjectURL(blob);
        this.activeBlobUrl = url;
        const el = this.persistentAudioEl || new Audio();
        el.setAttribute('playsinline', 'true');
        this.persistentAudioEl = el;
        el.onended = null;
        el.onerror = null;
        el.src = url;
        el.volume = this.volume;

        let settled = false;
        let safetyTimer = 0;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(safetyTimer);
          if (this.resolveActivePlayback === cancelWait) this.resolveActivePlayback = null;
          el.onended = null;
          el.onerror = null;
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
        const cancelWait = () => done(true);
        this.resolveActivePlayback = cancelWait;

        el.onended = () => done(true);
        el.onerror = () => {
          this.lastError = 'Não foi possível reproduzir o áudio da voz do Chefão.';
          done(false);
        };

        const playPromise = el.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              this.audioBlocked = false;
              this.elPrimed = true;
              this.pendingBlockedAudio = null;
            })
            .catch((playErr: unknown) => {
              const name = playErr instanceof Error ? playErr.name : '';
              if (name === 'NotAllowedError') {
                this.audioBlocked = true;
                this.lastError = 'Toque na tela para liberar a voz do Chefão.';
                this.emit();
              } else {
                this.lastError = 'Erro ao reproduzir áudio da voz do Chefão.';
              }
              done(false);
            });
        }

        safetyTimer = window.setTimeout(() => done(true), 22000);
      } catch {
        this.lastError = 'Erro ao iniciar reprodução de voz.';
        resolve(false);
      }
    });
  }
}

export const bossVoice = new BossVoiceController();
