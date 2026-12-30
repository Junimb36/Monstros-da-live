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

app.post('/api/boss-voice', async (req, res) => {
  const now = Date.now();
  if (now - lastBossVoiceAt < 1400) {
    res.status(429).json({ error: 'O Chefão está respirando! Aguarde 1 segundo.' });
    return;
  }

  const rawUser = typeof req.body?.username === 'string' ? req.body.username : 'Espectador';
  const rawMessage = typeof req.body?.message === 'string' ? req.body.message : '';
  const rawContext = typeof req.body?.context === 'string' ? req.body.context : '';
  const rawBossName = typeof req.body?.bossName === 'string' ? req.body.bossName : 'SENHOR B36';
  const rawBossPersona = typeof req.body?.bossPersona === 'string' ? req.body.bossPersona : 'vilão sarcástico, engraçado e desafiador';
  const username = rawUser.replace(/\s+/g, ' ').trim().slice(0, 24) || 'Espectador';
  const message = rawMessage.replace(/\s+/g, ' ').trim().slice(0, 120);
  const context = rawContext.replace(/\s+/g, ' ').trim().slice(0, 160);
  const bossName = rawBossName.replace(/\s+/g, ' ').trim().slice(0, 32) || 'SENHOR B36';
  const bossPersona = rawBossPersona.replace(/\s+/g, ' ').trim().slice(0, 80) || 'vilão sarcástico e desafiador';

  if (!message) {
    res.status(400).json({ error: 'Mensagem vazia para o Chefão IA.' });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'Chave Gemini não configurada em Settings > Secrets.',
    });
    return;
  }

  lastBossVoiceAt = now;

  try {
    const prompt = context
      ? `Contexto: ${context}\nComentário de @${username}: "${message}"`
      : `Comentário de @${username} no chat da live: "${message}"`;

    const textInteraction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      system_instruction:
        `Você é ${bossName}, o CHEFÃO VILÃO (${bossPersona}) em uma live brasileira do TikTok. Fale sempre em português do Brasil, teatral, engraçado e desafiador (sem palavrões). Cite @${username} e responda ao comentário dele em APENAS 1 frase curta (máximo de 18 palavras), pronta para falar em voz alta.`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const reply = (textInteraction.output_text || '').replace(/\s+/g, ' ').trim();
    if (!reply) {
      res.status(502).json({ error: 'O Chefão IA ficou sem resposta desta vez.' });
      return;
    }

    let audioBase64: string | null = null;
    let mimeType = 'audio/wav';
    let ttsError: string | null = null;

    try {
      const ttsPromise = audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: reply.replace(/@/g, ''),
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Deep, theatrical, sarcastic Brazilian Portuguese final boss villain',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'pt-BR',
              voice: 'Fenrir',
            },
          ],
        },
        store: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('TTS_TIMEOUT')), 12000)
      );

      const ttsInteraction = await Promise.race([ttsPromise, timeoutPromise]);
      if (ttsInteraction.output_audio?.data) {
        audioBase64 = ttsInteraction.output_audio.data;
        mimeType = ttsInteraction.output_audio.mime_type || 'audio/wav';
      } else {
        ttsError = 'Resposta gerada sem áudio.';
      }
    } catch (ttsErr: unknown) {
      const raw = ttsErr instanceof Error ? ttsErr.message : String(ttsErr || '');
      ttsError = raw === 'TTS_TIMEOUT'
        ? 'Voz IA demorou demais nesta frase.'
        : `Falha na síntese de voz: ${raw.slice(0, 110)}`;
    }

    res.json({ reply, audioBase64, mimeType, ttsError });
  } catch (err: unknown) {
    const raw = err instanceof Error ? err.message : String(err || '');
    const status = /RESOURCE_EXHAUSTED|429/i.test(raw)
      ? 429
      : /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)
        ? 403
        : 502;
    const messageOut =
      status === 429
        ? 'Limite de uso atingido. Aguarde um instante ou confira sua cota em Settings > Secrets.'
        : status === 403
          ? 'Verifique a chave Gemini em Settings > Secrets.'
          : `Erro do Chefão IA: ${raw.slice(0, 140)}`;
    res.status(status).json({ error: messageOut });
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
