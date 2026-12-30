import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { ControlEvent, TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

let lastBossVoiceAt = 0;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const USERNAME_RE = /^[a-zA-Z0-9._]{1,32}$/;

type LiveStatusState = 'disconnected' | 'connecting' | 'connected' | 'error';

interface LiveBridgeStatus {
  state: LiveStatusState;
  username: string;
  roomId: string | null;
  viewerCount: number;
  likesReceived: number;
  giftsReceived: number;
  lastEventText: string | null;
  error: string | null;
  connectedAt: number | null;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/live' });

interface LiveBufferedEvent {
  seq: number;
  type: 'like' | 'rose' | 'gift' | 'chat';
  username: string;
  count?: number;
  coins?: number;
  giftName?: string;
  text?: string;
  at: number;
}

let activeConn: TikTokLiveConnection | null = null;
let lastConnectAttemptAt = 0;
let liveEventSeq = 0;
const recentLiveEvents: LiveBufferedEvent[] = [];
const MAX_RECENT_LIVE_EVENTS = 160;

let bridgeStatus: LiveBridgeStatus = {
  state: 'disconnected',
  username: '',
  roomId: null,
  viewerCount: 0,
  likesReceived: 0,
  giftsReceived: 0,
  lastEventText: null,
  error: null,
  connectedAt: null,
};

function sanitizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^@+/, '');
  if (!USERNAME_RE.test(cleaned)) return null;
  return cleaned;
}

function sanitizeDisplayName(user: unknown, fallback = 'Espectador'): string {
  const u = user as Record<string, unknown> | undefined;
  const nick = typeof u?.nickname === 'string' ? u.nickname.trim() : '';
  const uniq = typeof u?.uniqueId === 'string' ? u.uniqueId.trim() : '';
  const chosen = nick || uniq || fallback;
  return chosen.slice(0, 24);
}

function broadcast(payload: Record<string, unknown>): void {
  const msg = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

function pushAndBroadcastLiveEvent(
  event: Omit<LiveBufferedEvent, 'seq' | 'at'>
): LiveBufferedEvent {
  const entry: LiveBufferedEvent = {
    ...event,
    seq: ++liveEventSeq,
    at: Date.now(),
  };
  recentLiveEvents.push(entry);
  if (recentLiveEvents.length > MAX_RECENT_LIVE_EVENTS) {
    recentLiveEvents.splice(0, recentLiveEvents.length - MAX_RECENT_LIVE_EVENTS);
  }
  broadcast({ ...entry });
  return entry;
}

function setStatus(patch: Partial<LiveBridgeStatus>): void {
  bridgeStatus = { ...bridgeStatus, ...patch };
  broadcast({ type: 'status', status: bridgeStatus });
}

async function disconnectActive(): Promise<void> {
  const prev = activeConn;
  activeConn = null;
  if (prev) {
    try {
      prev.removeAllListeners();
      await prev.disconnect();
    } catch {
      // Ignore disconnect errors from already-closed sockets
    }
  }
  setStatus({
    state: 'disconnected',
    roomId: null,
    viewerCount: 0,
    error: null,
    connectedAt: null,
  });
}

wss.on('error', () => {
  // Ignore transient socket server errors in preview proxy
});

wss.on('connection', (ws) => {
  ws.on('error', () => {
    // Ignore client disconnect/reset errors
  });
  try {
    ws.send(JSON.stringify({ type: 'status', status: bridgeStatus, latestSeq: liveEventSeq }));
  } catch {
    // Ignore send errors on closing sockets
  }
});

app.get('/api/live/status', (_req, res) => {
  res.json({ ...bridgeStatus, latestSeq: liveEventSeq });
});

app.get('/api/live/events', (req, res) => {
  const since = Number(req.query.since ?? 0);
  const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0;
  const events = recentLiveEvents.filter((e) => e.seq > safeSince);
  res.json({ latestSeq: liveEventSeq, events, status: bridgeStatus });
});

app.post('/api/live/disconnect', async (_req, res) => {
  await disconnectActive();
  res.json({ ...bridgeStatus, latestSeq: liveEventSeq });
});

type BossVoiceSource = 'chat' | 'event' | 'idle';

interface PreparedBossVoice {
  username: string;
  message: string;
  context: string;
  bossName: string;
  bossPersona: string;
  source: BossVoiceSource;
  isFireDragon: boolean;
  isGorilla: boolean;
  voiceName: 'Charon' | 'Fenrir';
  voiceStyle: string;
  prompt: string;
  systemInstruction: string;
}

const withBossTimeout = <T,>(promise: Promise<T>, ms: number, code: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(code)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
};

const wrapPcmAsWav = (pcm: Buffer, sampleRate = 24000): Buffer => {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
};

function prepareBossVoiceRequest(body: unknown): { ok: true; data: PreparedBossVoice } | { ok: false; status: number; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const rawUser = typeof b.username === 'string' ? b.username : 'Espectador';
  const rawMessage = typeof b.message === 'string' ? b.message : '';
  const rawContext = typeof b.context === 'string' ? b.context : '';
  const rawBossName = typeof b.bossName === 'string' ? b.bossName : 'DRAGÃO RUBRO';
  const rawBossPersona =
    typeof b.bossPersona === 'string'
      ? b.bossPersona
      : 'dragão de fogo zoeiro, feroz e debochado; gelo só o refresca';
  const source: BossVoiceSource =
    b.source === 'event' ? 'event' : b.source === 'idle' ? 'idle' : 'chat';

  const username =
    rawUser
      .replace(/^@+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24) || 'Espectador';
  const message = rawMessage.replace(/\s+/g, ' ').trim().slice(0, 140);
  const context = rawContext.replace(/\s+/g, ' ').trim().slice(0, 160);
  const bossName = rawBossName.replace(/\s+/g, ' ').trim().slice(0, 32) || 'DRAGÃO RUBRO';
  const bossPersona =
    rawBossPersona.replace(/\s+/g, ' ').trim().slice(0, 100) ||
    'dragão de fogo zoeiro e debochado';

  if (!message) {
    return { ok: false, status: 400, error: 'Mensagem vazia para o Chefão IA.' };
  }
  if (!process.env.GEMINI_API_KEY) {
    return { ok: false, status: 500, error: 'Chave Gemini não configurada em Settings > Secrets.' };
  }

  const isFireDragon = /drag[aã]o|rubro/i.test(bossName);
  const isGorilla = /kong|gorila/i.test(bossName);
  const mentionsIce = /gelo|frio|congel|neve|gelad|ice/i.test(`${message} ${context}`);
  const loreRule = isFireDragon
    ? mentionsIce
      ? ' Você é um DRAGÃO DE FOGO: ria dizendo que gelo só refresca e não funciona em fogo.'
      : ' Você é um DRAGÃO DE FOGO zoeiro e poderoso: fale de fogo, brasas e desafio (só fale de gelo se alguém citar gelo).'
    : isGorilla
      ? ' Você é um GORILA GIGANTE rei da selva: se gabe dos seus músculos, soco gigante e que ninguém derruba você.'
      : '';

  const prompt =
    source === 'idle'
      ? `${context ? `Contexto: ${context}\n` : ''}O chat ficou quieto na live. ${message} Provoque a galera da live para comentar, curtir ou mandar presente!`
      : source === 'event'
        ? `${context ? `Contexto: ${context}\n` : ''}Aconteceu na batalha agora (${username}): "${message}". Reaja rápido zoando isso!`
        : context
          ? `Contexto: ${context}\nComentário de @${username}: "${message}"`
          : `Comentário de @${username} no chat da live: "${message}"`;

  const addressRule =
    source === 'idle'
      ? 'Fale direto com a galera da live (sem @) em APENAS 1 frase bem curta.'
      : `Cite @${username} (apenas um @) e responda em APENAS 1 frase bem curta.`;

  const voiceName: 'Charon' | 'Fenrir' = isGorilla ? 'Fenrir' : 'Charon';
  const voiceStyle = isGorilla
    ? 'Deep, booming, loud, fierce Brazilian Portuguese giant gorilla king villain, roaring energy, funny and arrogant'
    : isFireDragon
      ? 'Deep, gravelly, theatrical, menacing Brazilian Portuguese fire dragon boss villain, energetic and sarcastic with dramatic swagger'
      : 'Deep, commanding, theatrical, sarcastic Brazilian Portuguese cybernetic villain boss, energetic and dramatic';

  const systemInstruction = `Você é ${bossName}, o CHEFÃO VILÃO (${bossPersona}) em uma live brasileira do TikTok para todas as idades. Fale em português do Brasil, rápido, teatral, engraçado e provocador.${loreRule} PROIBIDO usar palavrões, xingamentos pesados ou ofensas. ${addressRule} Máximo de 8 palavras, pronto para falar em voz alta.`;

  return {
    ok: true,
    data: {
      username,
      message,
      context,
      bossName,
      bossPersona,
      source,
      isFireDragon,
      isGorilla,
      voiceName,
      voiceStyle,
      prompt,
      systemInstruction,
    },
  };
}

async function generateBossReplyText(params: PreparedBossVoice): Promise<string> {
  const textInteraction = await withBossTimeout(
    ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: params.prompt,
      system_instruction: params.systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    }),
    8500,
    'TEXT_TIMEOUT'
  );
  return (textInteraction.output_text || '')
    .replace(/@@+/g, '@')
    .replace(/\s+/g, ' ')
    .trim();
}

async function openBossTtsStream(
  modelId: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts',
  reply: string,
  voiceName: 'Charon' | 'Fenrir',
  voiceStyle: string
) {
  const cleanText = reply.replace(/@/g, '');
  return withBossTimeout(
    audioAi.interactions.create({
      model: modelId,
      input: [
        {
          type: 'text',
          text: cleanText,
          annotations: [
            {
              type: 'speech_metadata',
              style: voiceStyle,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'pt-BR',
            voice: voiceName,
          },
        ],
      },
      stream: true,
      store: false,
    }),
    12000,
    'TTS_TIMEOUT'
  );
}

function mapBossVoiceError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || '');
  const status = /RESOURCE_EXHAUSTED|429/i.test(raw)
    ? 429
    : /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)
      ? 403
      : 502;
  const message =
    status === 429
      ? 'Limite de uso atingido. Aguarde um instante ou confira sua cota em Settings > Secrets.'
      : status === 403
        ? 'Verifique a chave Gemini em Settings > Secrets.'
        : raw === 'TEXT_TIMEOUT'
          ? 'O Chefão IA demorou para responder. Tente novamente.'
          : `Erro do Chefão IA: ${raw.slice(0, 140)}`;
  return { status, message };
}

function formatTtsErrorMessage(primaryRaw: string, fallbackRaw = ''): string {
  const combined = `${primaryRaw} ${fallbackRaw}`;
  return /429|RESOURCE_EXHAUSTED|rate limit/i.test(combined)
    ? 'Limite diário da voz IA atingido. Confira o plano da chave em Settings > Secrets.'
    : /TTS_TIMEOUT/.test(primaryRaw)
      ? 'Voz IA demorou demais nesta frase.'
      : `Falha na voz IA: ${primaryRaw.slice(0, 100)}`;
}

// Endpoint SSE de baixa latência: envia o texto na hora (~1s) e transmite chunks PCM 24kHz em tempo real
app.post('/api/boss-voice-stream', async (req, res) => {
  const now = Date.now();
  if (now - lastBossVoiceAt < 400) {
    res.status(429).json({ error: 'O Chefão está respirando! Aguarde um instante.' });
    return;
  }

  const prepared = prepareBossVoiceRequest(req.body);
  if (prepared.ok === false) {
    res.status(prepared.status).json({ error: prepared.error });
    return;
  }
  const params = prepared.data;
  lastBossVoiceAt = now;

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, payload: Record<string, unknown>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const reply = await generateBossReplyText(params);
    if (!reply) {
      sendEvent('error', { error: 'O Chefão IA ficou sem resposta desta vez.' });
      res.end();
      return;
    }

    // Mostra o balão do chefão imediatamente antes mesmo do áudio terminar de sintetizar
    sendEvent('meta', { reply, voice: params.voiceName });
    if (clientClosed) {
      res.end();
      return;
    }

    const streamModel = async (modelId: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts') => {
      let chunkCount = 0;
      const stream = await openBossTtsStream(modelId, reply, params.voiceName, params.voiceStyle);
      for await (const ev of stream) {
        if (clientClosed) break;
        if (ev.event_type === 'step.delta' && ev.delta?.type === 'audio' && ev.delta?.data) {
          chunkCount++;
          sendEvent('audio', { data: ev.delta.data, sampleRate: 24000 });
        }
      }
      return chunkCount;
    };

    let chunksSent = 0;
    try {
      chunksSent = await streamModel('gemini-3.8-flash-tts');
    } catch (ttsErr: unknown) {
      const raw = ttsErr instanceof Error ? ttsErr.message : String(ttsErr || '');
      console.warn('[BOSS VOICE STREAM FLASH-TTS ERROR]', raw);
      if (!clientClosed && chunksSent === 0) {
        try {
          chunksSent = await streamModel('gemini-3.8-flash-lite-tts');
        } catch (liteErr: unknown) {
          const liteRaw = liteErr instanceof Error ? liteErr.message : String(liteErr || '');
          console.warn('[BOSS VOICE STREAM LITE-TTS ERROR]', liteRaw);
          sendEvent('error', { error: formatTtsErrorMessage(raw, liteRaw) });
          res.end();
          return;
        }
      }
    }

    if (!clientClosed && chunksSent === 0) {
      sendEvent('error', { error: 'Voz IA não retornou áudio desta vez.' });
    } else {
      sendEvent('done', { chunks: chunksSent });
    }
    res.end();
  } catch (err: unknown) {
    const mapped = mapBossVoiceError(err);
    console.warn('[BOSS VOICE STREAM ERROR]', err instanceof Error ? err.message : String(err || ''));
    sendEvent('error', { error: mapped.message });
    res.end();
  }
});

// Endpoint JSON completo mantido como fallback
app.post('/api/boss-voice', async (req, res) => {
  const now = Date.now();
  if (now - lastBossVoiceAt < 400) {
    res.status(429).json({ error: 'O Chefão está respirando! Aguarde um instante.' });
    return;
  }

  const prepared = prepareBossVoiceRequest(req.body);
  if (prepared.ok === false) {
    res.status(prepared.status).json({ error: prepared.error });
    return;
  }
  const params = prepared.data;
  lastBossVoiceAt = now;

  try {
    const reply = await generateBossReplyText(params);
    if (!reply) {
      res.status(502).json({ error: 'O Chefão IA ficou sem resposta desta vez.' });
      return;
    }

    let audioBase64: string | null = null;
    const mimeType = 'audio/wav';
    let ttsError: string | null = null;

    const synthAll = async (modelId: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts') => {
      const stream = await openBossTtsStream(modelId, reply, params.voiceName, params.voiceStyle);
      const chunks: Buffer[] = [];
      for await (const ev of stream) {
        if (ev.event_type === 'step.delta' && ev.delta?.type === 'audio' && ev.delta?.data) {
          chunks.push(Buffer.from(ev.delta.data, 'base64'));
        }
      }
      if (chunks.length === 0) return null;
      return wrapPcmAsWav(Buffer.concat(chunks), 24000).toString('base64');
    };

    try {
      audioBase64 = await synthAll('gemini-3.8-flash-tts');
      if (!audioBase64) {
        console.warn('[BOSS VOICE] flash-tts returned empty stream');
        ttsError = 'Voz IA não retornou áudio desta vez.';
      }
    } catch (ttsErr: unknown) {
      const raw = ttsErr instanceof Error ? ttsErr.message : String(ttsErr || '');
      console.warn('[BOSS VOICE FLASH-TTS ERROR]', raw);
      try {
        audioBase64 = await synthAll('gemini-3.8-flash-lite-tts');
      } catch (liteErr: unknown) {
        const liteRaw = liteErr instanceof Error ? liteErr.message : String(liteErr || '');
        console.warn('[BOSS VOICE LITE-TTS ERROR]', liteRaw);
        ttsError = formatTtsErrorMessage(raw, liteRaw);
      }
    }

    res.json({ reply, audioBase64, mimeType, ttsError });
  } catch (err: unknown) {
    const mapped = mapBossVoiceError(err);
    console.warn('[BOSS VOICE ERROR]', err instanceof Error ? err.message : String(err || ''));
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/live/connect', async (req, res) => {
  const now = Date.now();
  if (now - lastConnectAttemptAt < 1800) {
    res.status(429).json({
      ...bridgeStatus,
      error: 'Aguarde 2 segundos antes de tentar conectar novamente.',
    });
    return;
  }
  lastConnectAttemptAt = now;

  const username = sanitizeUsername(req.body?.username);
  if (!username) {
    res.status(400).json({
      state: 'error',
      username: '',
      roomId: null,
      viewerCount: 0,
      likesReceived: 0,
      giftsReceived: 0,
      lastEventText: null,
      error: 'Informe um @usuario válido (apenas letras, números, ponto ou underline).',
      connectedAt: null,
    });
    return;
  }

  await disconnectActive();
  recentLiveEvents.length = 0;
  setStatus({
    state: 'connecting',
    username,
    roomId: null,
    viewerCount: 0,
    likesReceived: 0,
    giftsReceived: 0,
    lastEventText: null,
    error: null,
    connectedAt: null,
  });

  const conn = new TikTokLiveConnection(username, {
    enableExtendedGiftInfo: true,
    processInitialData: false,
  });
  activeConn = conn;

  // Rastreia streaks por delta (evita perder presentes se repeatEnd não chegar e evita duplicar)
  const seenGiftIds = new Set<string>();
  const streakCounts = new Map<string, number>();

  conn.on(ControlEvent.CONNECTED, (state: unknown) => {
    if (activeConn !== conn) return;
    const st = state as Record<string, unknown> | undefined;
    const roomId = st?.roomId ? String(st.roomId) : null;
    setStatus({
      state: 'connected',
      username,
      roomId,
      error: null,
      connectedAt: Date.now(),
    });
  });

  conn.on(ControlEvent.DISCONNECTED, () => {
    if (activeConn !== conn) return;
    activeConn = null;
    setStatus({
      state: 'disconnected',
      roomId: null,
      viewerCount: 0,
      connectedAt: null,
    });
  });

  conn.on(ControlEvent.ERROR, (err: unknown) => {
    if (activeConn !== conn) return;
    const info =
      typeof err === 'object' && err !== null && 'info' in err
        ? String((err as { info?: unknown }).info || '')
        : '';
    const innerErr =
      typeof err === 'object' && err !== null && 'exception' in err
        ? (err as { exception?: unknown }).exception
        : err;
    const msg =
      innerErr instanceof Error
        ? innerErr.message
        : typeof innerErr === 'string'
          ? innerErr
          : info || 'Aviso na conexão com a live.';
    console.warn(`[LIVE WARN] ${info ? `${info}: ` : ''}${msg}`);
    // Não derruba o status "connected" em falhas não-fatais (ex: lista estendida de presentes)
    if (bridgeStatus.state === 'connected') {
      return;
    }
    setStatus({
      state: 'error',
      error: msg.slice(0, 180),
    });
  });

  conn.on(WebcastEvent.ROOM_USER, (data: unknown) => {
    if (activeConn !== conn) return;
    const d = data as Record<string, unknown> | undefined;
    const vc = Number(d?.viewerCount ?? 0);
    if (Number.isFinite(vc) && vc >= 0) {
      setStatus({ viewerCount: Math.floor(vc) });
    }
  });

  conn.on(WebcastEvent.LIKE, (data: unknown) => {
    if (activeConn !== conn) return;
    const d = data as Record<string, unknown> | undefined;
    const fallbackUser = { nickname: d?.nickname, uniqueId: d?.uniqueId };
    const displayName = sanitizeDisplayName(d?.user ?? fallbackUser);
    const rawCount = d?.likeCount ?? d?.count ?? 1;
    const count = Math.max(1, Math.min(500, Math.floor(Number(rawCount) || 1)));
    console.log(`[LIVE LIKE] ${displayName}: +${count} (clients=${wss.clients.size})`);
    setStatus({
      likesReceived: bridgeStatus.likesReceived + count,
      lastEventText: `👍 ${displayName} (+${count} likes)`,
    });
    pushAndBroadcastLiveEvent({
      type: 'like',
      username: displayName,
      count,
    });
  });

  conn.on(WebcastEvent.CHAT, (data: unknown) => {
    if (activeConn !== conn) return;
    const d = data as Record<string, unknown> | undefined;
    const fallbackUser = { nickname: d?.nickname, uniqueId: d?.uniqueId };
    const displayName = sanitizeDisplayName(d?.user ?? fallbackUser);
    const rawComment = typeof d?.comment === 'string' ? d.comment : typeof d?.text === 'string' ? d.text : '';
    const text = rawComment.replace(/\s+/g, ' ').trim().slice(0, 90);
    if (!text) return;
    console.log(`[LIVE CHAT] ${displayName}: ${text}`);
    setStatus({
      lastEventText: `💬 ${displayName}: ${text}`,
    });
    pushAndBroadcastLiveEvent({
      type: 'chat',
      username: displayName,
      text,
    });
  });

  conn.on(WebcastEvent.GIFT, (data: unknown) => {
    if (activeConn !== conn) return;
    const d = data as Record<string, unknown> | undefined;
    const gift = (d?.giftDetails || d?.gift || d?.extendedGiftInfo || d?.giftInfo || {}) as Record<string, unknown>;
    const extGift = (d?.extendedGiftInfo || {}) as Record<string, unknown>;
    const userObj = (d?.user || { nickname: d?.nickname, uniqueId: d?.uniqueId }) as Record<string, unknown>;
    const displayName = sanitizeDisplayName(userObj);
    const giftType = Number(d?.giftType ?? gift?.giftType ?? gift?.type ?? extGift?.type ?? 0);
    const repeatEnd = Boolean(Number(d?.repeatEnd ?? 0) || d?.repeatEnd === true);
    const rawRepeat = d?.repeatCount ?? d?.comboCount ?? 1;
    const repeatCount = Math.max(1, Math.min(200, Math.floor(Number(rawRepeat) || 1)));
    const diamondCount = Math.max(
      0,
      Math.floor(
        Number(gift?.diamondCount ?? d?.diamondCount ?? extGift?.diamond_count ?? extGift?.diamondCount ?? 0) || 0
      )
    );
    const giftId = Number(d?.giftId ?? gift?.id ?? extGift?.id ?? 0);
    const commonObj = (d?.common || {}) as Record<string, unknown>;
    const describeText = typeof d?.describe === 'string' ? d.describe : typeof commonObj.describe === 'string' ? commonObj.describe : '';
    const giftName = String(
      d?.giftName ??
        gift?.giftName ??
        gift?.name ??
        extGift?.name ??
        (describeText ? describeText.replace(/^sent\s+/i, '') : '') ??
        'Presente'
    ).slice(0, 40) || 'Presente';

    const msgId = String(commonObj.msgId ?? d?.msgId ?? '');
    if (msgId && giftType !== 1) {
      if (seenGiftIds.has(msgId)) return;
      seenGiftIds.add(msgId);
      if (seenGiftIds.size > 500) {
        const first = seenGiftIds.values().next().value;
        if (first) seenGiftIds.delete(first);
      }
    }

    // Para presentes com streak (ex: Rosa), envia o delta em tempo real para nunca travar nem duplicar
    let deltaCount = repeatCount;
    if (giftType === 1) {
      const userKey = String(userObj?.userId ?? userObj?.id ?? userObj?.uniqueId ?? displayName);
      const rawGroupId = d?.groupId !== undefined && d?.groupId !== null ? String(d.groupId).trim() : '';
      // groupId "0" ou vazio é comum no protobuf — nunca pode colidir entre usuários diferentes!
      const groupKey =
        rawGroupId && rawGroupId !== '0' ? `${userKey}:${rawGroupId}:${giftId}` : `${userKey}:${giftId}`;
      const prevCount = streakCounts.get(groupKey) || 0;
      if (repeatCount < prevCount) {
        // Novo combo começou antes do repeatEnd anterior
        deltaCount = repeatCount;
      } else {
        deltaCount = repeatCount - prevCount;
      }
      if (repeatEnd) {
        streakCounts.delete(groupKey);
      } else {
        streakCounts.set(groupKey, repeatCount);
        if (streakCounts.size > 300) {
          const first = streakCounts.keys().next().value;
          if (first) streakCounts.delete(first);
        }
      }
      if (deltaCount <= 0) return;
    }

    const isRose =
      giftId === 5655 ||
      /\b(rose|rosa|rosinha)\b/i.test(giftName) ||
      /\b(rose|rosa)\b/i.test(describeText);
    if (isRose) {
      console.log(`[LIVE ROSE] ${displayName}: x${deltaCount} (${giftName}, id=${giftId}, clients=${wss.clients.size})`);
      setStatus({
        giftsReceived: bridgeStatus.giftsReceived + deltaCount,
        lastEventText: `🌹 ${displayName} enviou ${deltaCount}x ${giftName}`,
      });
      pushAndBroadcastLiveEvent({
        type: 'rose',
        username: displayName,
        count: deltaCount,
        giftName,
      });
    } else {
      const totalCoins = Math.max(1, diamondCount) * deltaCount;
      console.log(`[LIVE GIFT] ${displayName}: ${giftName} x${deltaCount} (${totalCoins}m, id=${giftId}, clients=${wss.clients.size})`);
      setStatus({
        giftsReceived: bridgeStatus.giftsReceived + deltaCount,
        lastEventText: `🎁 ${displayName}: ${giftName} (${totalCoins}m)`,
      });
      pushAndBroadcastLiveEvent({
        type: 'gift',
        username: displayName,
        coins: totalCoins,
        giftName,
      });
    }
  });

  try {
    const roomState = await conn.connect();
    if (activeConn !== conn) {
      try {
        await conn.disconnect();
      } catch {
        // Already superseded
      }
      res.json(bridgeStatus);
      return;
    }
    setStatus({
      state: 'connected',
      username,
      roomId: roomState?.roomId ? String(roomState.roomId) : null,
      error: null,
      connectedAt: Date.now(),
    });
    res.json(bridgeStatus);
  } catch (err: unknown) {
    if (activeConn === conn) activeConn = null;
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    const friendly = /not found|offline|isn't online|live has ended/i.test(rawMsg)
      ? `A live de @${username} não está ativa agora.`
      : `Não foi possível conectar em @${username}: ${rawMsg.slice(0, 140) || 'verifique se a live está aberta'}`;
    setStatus({
      state: 'error',
      username,
      roomId: null,
      viewerCount: 0,
      error: friendly,
      connectedAt: null,
    });
    res.status(502).json(bridgeStatus);
  }
});

async function startServer(): Promise<void> {
  // Garante que qualquer Service Worker antigo travado no navegador se desinstale sozinho
  app.get('/sw.js', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.send(
      "self.addEventListener('install',()=>self.skipWaiting());" +
      "self.addEventListener('activate',e=>e.waitUntil(" +
      "caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k))))" +
      ".then(()=>self.registration.unregister())" +
      ".then(()=>self.clients.matchAll({type:'window'}))" +
      ".then(cs=>cs.forEach(c=>c.navigate(c.url)))));"
    );
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`B36 Defense server listening on http://localhost:${PORT}`);
  });
}

const shutdown = async () => {
  await disconnectActive();
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

void startServer();
