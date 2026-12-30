import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Coins, Heart, Maximize2, Minimize2, Settings, Square, ZoomIn, ZoomOut } from 'lucide-react';
import { BossStartModal } from './components/BossStartModal';
import { LiveBridgeStatus, LiveRaidDrawer } from './components/LiveRaidDrawer';
import { bossVoice } from './game/bossVoice';
import { preloadAllBuiltinHero3D } from './game/hero3dRuntime';
import {
  LiveRaidContext,
  RaidSkillKind,
  SavedBattleState,
  createLiveRaidContext,
  enqueueGiftRaid,
  getBossPreset,
  getTopCoins,
  getTopLikes,
  loadSavedBattle,
  registerRaidLike,
  resetRankings,
  resumeSavedBattle,
  saveBattleState,
  saveRaidSettings,
  selectBoss,
  setBaselineRatio,
  setBossMaxHp,
  setLikeDamageRule,
  setLikeRegenInterval,
  setSavedLiveHandle,
  syncRaidDimensions,
  updateLiveRaid,
} from './game/liveRaidEngine';
import { drawLiveRaidScene } from './game/liveRaidRenderer';
import { SoundEngine } from './game/sound';
import { HeroId } from './game/types';

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoBlurRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<LiveRaidContext>(createLiveRaidContext(430, 760));

  const [, setTick] = useState(0);
  const [showStartModal, setShowStartModal] = useState(true);
  const [savedBattle, setSavedBattle] = useState<SavedBattleState | null>(() => loadSavedBattle());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoSimRunning, setAutoSimRunning] = useState(false);

  // Câmera aberta sem zoom no rosto (salva preferência de zoom e ajuste no navegador)
  const [cameraBgOn, setCameraBgOn] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [cameraMirror, setCameraMirror] = useState(true);
  const [cameraFit, setCameraFit] = useState<'contain' | 'cover'>(() => {
    try {
      return localStorage.getItem('b36_cam_fit_v2') === 'contain' ? 'contain' : 'cover';
    } catch {
      return 'cover';
    }
  });
  const [cameraZoom, setCameraZoom] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('b36_cam_zoom'));
      if (Number.isFinite(saved) && saved >= 0.4 && saved <= 1.8) return saved;
    } catch {
      // Ignore
    }
    return 1.0;
  });
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('b36_cam_fit_v2', cameraFit);
    } catch {
      // Ignore
    }
  }, [cameraFit]);

  useEffect(() => {
    try {
      localStorage.setItem('b36_cam_zoom', String(cameraZoom));
    } catch {
      // Ignore
    }
  }, [cameraZoom]);

  // Voz do Chefão IA LIGADA por padrão para ler e responder comentários da live automaticamente
  const [bossVoiceEnabled, setBossVoiceEnabled] = useState(true);
  const bossVoiceEnabledRef = useRef(true);
  bossVoiceEnabledRef.current = bossVoiceEnabled;
  const [bossVoiceVolume, setBossVoiceVolume] = useState(0.92);
  const [bossVoiceBusy, setBossVoiceBusy] = useState(false);
  const [bossVoiceError, setBossVoiceError] = useState<string | null>(null);
  const [bossVoiceAudioBlocked, setBossVoiceAudioBlocked] = useState(false);
  const [bossVoiceLastReply, setBossVoiceLastReply] = useState<string | null>(null);
  const [lastChatText, setLastChatText] = useState<string | null>(null);
  const lastChatActivityAtRef = useRef(Date.now());
  const idleTauntIndexRef = useRef(0);
  const lastEventVoiceAtRef = useRef(0);
  const [cameraErrorKind, setCameraErrorKind] = useState<'denied' | 'busy' | 'missing' | 'other' | null>(null);

  const unlockAudio = () => {
    SoundEngine.unlock();
    bossVoice.unlock();
  };

  // Garante desbloqueio da voz do Chefão já no primeiro toque/tecla em qualquer lugar da tela
  useEffect(() => {
    const onFirstGesture = () => {
      SoundEngine.unlock();
      bossVoice.unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  // Ponte TikTok Live
  const [liveStatus, setLiveStatus] = useState<LiveBridgeStatus>({
    state: 'disconnected',
    username: engineRef.current.lastLiveHandle,
    roomId: null,
    viewerCount: 0,
    likesReceived: 0,
    giftsReceived: 0,
    lastEventText: null,
    error: null,
    connectedAt: null,
  });

  const forceRender = () => setTick((t) => (t + 1) % 100000);

  const stopCamera = () => {
    const prev = streamRef.current;
    streamRef.current = null;
    if (prev) {
      for (const track of prev.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (videoBlurRef.current) {
      videoBlurRef.current.srcObject = null;
    }
    setCameraBgOn(false);
  };

  const startCamera = async (facing: 'user' | 'environment'): Promise<boolean> => {
    setCameraError(null);
    setCameraErrorKind(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Este navegador não suporta câmera.');
      setCameraErrorKind('missing');
      stopCamera();
      return false;
    }
    try {
      const prev = streamRef.current;
      if (prev) {
        for (const track of prev.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore
          }
        }
      }
      // Pede proporção de VÍDEO (16:9 / 9:16) igual à tela em vez de modo foto 4:3,
      // com fallback progressivo seguro para câmeras que não aceitam essas restrições.
      const vw = Math.max(1, window.innerWidth || 1280);
      const vh = Math.max(1, window.innerHeight || 720);
      const isPortrait = vh >= vw;
      const targetAspect = isPortrait ? 9 / 16 : 16 / 9;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: facing,
            width: { ideal: isPortrait ? 720 : 1280 },
            height: { ideal: isPortrait ? 1280 : 720 },
            aspectRatio: { ideal: targetAspect },
          },
          audio: false,
        });
      } catch (firstErr: unknown) {
        const firstName = firstErr instanceof Error ? firstErr.name : '';
        if (firstName === 'NotAllowedError' || firstName === 'PermissionDeniedError' || firstName === 'NotReadableError') {
          throw firstErr;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: facing },
            audio: false,
          });
        } catch (secondErr: unknown) {
          const secondName = secondErr instanceof Error ? secondErr.name : '';
          if (secondName === 'NotAllowedError' || secondName === 'PermissionDeniedError' || secondName === 'NotReadableError') {
            throw secondErr;
          }
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }

      // Se a lente suportar zoom por hardware ou resizeMode, abre o máximo campo de visão real!
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        const caps = videoTrack.getCapabilities?.() as
          | { zoom?: { min?: number; max?: number }; resizeMode?: string[] }
          | undefined;
        if (caps?.zoom && typeof caps.zoom.min === 'number') {
          try {
            await videoTrack.applyConstraints({
              advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet],
            });
          } catch {
            // Ignora se a câmera bloquear ajuste de zoom
          }
        }
        if (caps?.resizeMode?.includes('none')) {
          try {
            await videoTrack.applyConstraints({
              advanced: [{ resizeMode: 'none' } as MediaTrackConstraintSet],
            });
          } catch {
            // Ignora se o navegador não aceitar resizeMode: none
          }
        }
      }
      streamRef.current = stream;
      setCameraFacing(facing);
      setCameraMirror(facing === 'user');
      setCameraBgOn(true);
      setCameraError(null);
      setCameraErrorKind(null);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }
      if (videoBlurRef.current) {
        videoBlurRef.current.srcObject = stream;
        void videoBlurRef.current.play().catch(() => {});
      }
      return true;
    } catch (err: unknown) {
      stopCamera();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        setCameraErrorKind('denied');
        setCameraError('Câmera bloqueada. Toque no cadeado do navegador e mude Câmera para Permitir.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setCameraErrorKind('busy');
        setCameraError('A câmera está em uso por outro app (ex: OBS ou TikTok).');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraErrorKind('missing');
        setCameraError('Nenhuma câmera foi encontrada neste aparelho.');
      } else {
        setCameraErrorKind('other');
        setCameraError('Não foi possível abrir a câmera agora.');
      }
      return false;
    }
  };

  const toggleCamera = () => {
    unlockAudio();
    if (cameraBgOn) {
      stopCamera();
      setCameraError(null);
      setCameraErrorKind(null);
    } else {
      void startCamera(cameraFacing);
    }
  };

  const switchCameraFacing = () => {
    unlockAudio();
    const next: 'user' | 'environment' = cameraFacing === 'user' ? 'environment' : 'user';
    if (cameraBgOn) {
      void startCamera(next);
    } else {
      setCameraFacing(next);
      setCameraMirror(next === 'user');
    }
  };

  // Religa a câmera automaticamente se já permitida (o carregamento 3D só inicia ao entrar na batalha!)
  useEffect(() => {
    let permStatus: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (permStatus?.state === 'granted' && !streamRef.current) {
        void startCamera('user');
      }
    };
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((status) => {
          permStatus = status;
          if (status.state === 'granted') {
            void startCamera('user');
          }
          status.addEventListener?.('change', handlePermChange);
        })
        .catch(() => {
          // Navegador não expõe permissions.query para câmera
        });
    }
    return () => {
      if (permStatus) {
        permStatus.removeEventListener?.('change', handlePermChange);
      }
      const prev = streamRef.current;
      streamRef.current = null;
      if (prev) {
        for (const track of prev.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore
          }
        }
      }
    };
  }, []);

  // Carrega os modelos 3D somente depois que o usuário abre a batalha (deixa a abertura instantânea!)
  useEffect(() => {
    if (showStartModal) return;
    const preloadTimer = window.setTimeout(() => {
      try {
        preloadAllBuiltinHero3D();
      } catch {
        // Ignora erro de init WebGL em ambientes sem suporte
      }
    }, 350);
    return () => {
      window.clearTimeout(preloadTimer);
    };
  }, [showStartModal]);

  // Salva automaticamente o HP exato da batalha ao sair/minimizar a aba ou fechar o app
  useEffect(() => {
    const persist = () => saveBattleState(engineRef.current, true);
    const onVisibility = () => {
      if (document.hidden) persist();
    };
    window.addEventListener('pagehide', persist);
    window.addEventListener('beforeunload', persist);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', persist);
      window.removeEventListener('beforeunload', persist);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const showBlurBackdrop = cameraBgOn && (cameraFit === 'contain' || cameraZoom < 0.99);

  // Só liga o vídeo desfocado de fundo se ele realmente for usado (economiza GPU e bateria!)
  useEffect(() => {
    if (!showBlurBackdrop) return;
    const el = videoBlurRef.current;
    if (el && streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      void el.play().catch(() => {});
    }
  }, [showBlurBackdrop, cameraBgOn]);

  // Controle de tela cheia nativo (funciona em celular e desktop)
  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const enterFullscreen = async () => {
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (document.fullscreenElement) return;
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      }
    } catch {
      // Silencia caso o iframe/navegador bloqueie tela cheia
    }
  };

  const toggleFullscreen = async () => {
    unlockAudio();
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else {
        await enterFullscreen();
      }
    } catch {
      // Ignora erro de permissão
    }
  };

  // Modo Teste / Simulação automática de presentes e likes para testar a live inteira
  useEffect(() => {
    if (!autoSimRunning) return;
    const names = ['@AnaLive', '@PedroBR', '@GabiTop', '@Rafael36', '@JulianaS', '@LucasVIP'];
    const coinPool = [1, 1, 5, 10, 10, 25, 50, 150];
    let step = 0;

    const fireRandom = () => {
      const user = names[Math.floor(Math.random() * names.length)];
      if (step % 3 === 2) {
        registerRaidLike(engineRef.current, user, engineRef.current.likesPerPack);
      } else {
        const coins = coinPool[Math.floor(Math.random() * coinPool.length)];
        enqueueGiftRaid(engineRef.current, user, coins, `${coins}m`);
      }
      step += 1;
      forceRender();
    };

    fireRandom();
    const timer = window.setInterval(fireRandom, 3400);
    return () => window.clearInterval(timer);
  }, [autoSimRunning]);

  // Sincroniza fala da IA com o balão e a boca do chefão 2D
  useEffect(() => {
    return bossVoice.subscribe((snap) => {
      const boss = engineRef.current.boss;
      setBossVoiceBusy(snap.busy);
      setBossVoiceError(snap.lastError);
      setBossVoiceAudioBlocked(snap.audioBlocked);
      if (snap.activeSpeech) {
        boss.speaking = snap.activeSpeech.speaking;
        boss.speechText = snap.activeSpeech.reply;
        boss.speechUser = snap.activeSpeech.username;
        boss.speechTimer = snap.activeSpeech.loading
          ? 16
          : snap.activeSpeech.speaking
            ? 14
            : 3.2;
        if (!snap.activeSpeech.loading && !snap.activeSpeech.error && snap.activeSpeech.reply) {
          setBossVoiceLastReply(snap.activeSpeech.reply);
        }
      } else {
        boss.speaking = false;
      }
    });
  }, []);

  // Provocação automática quando o chat fica quieto por ~28s (sem microfone, zero risco de eco!)
  useEffect(() => {
    if (showStartModal) return;
    const IDLE_PROMPTS = [
      'A galera da live ficou quieta! Desafie alguém a escrever no chat agora.',
      'Ninguém comenta? Provoque o chat para mandar likes e entrar na luta!',
      'Diga que estão com medo de você e chame o chat para o ataque!',
      'Pergunte cadê os bravos da live para derrubar você com presentes!',
      'Zoe o silêncio da live e desafie o primeiro corajoso a comentar!',
    ];
    const timer = window.setInterval(() => {
      if (!bossVoiceEnabledRef.current) return;
      const b = engineRef.current.boss;
      if (b.hp <= 0) return;
      if (bossVoice.getSnapshot().busy) return;
      const now = Date.now();
      if (now - bossVoice.getLastActivityAt() < 28000) return;
      if (now - lastChatActivityAtRef.current < 28000) return;
      const prompt = IDLE_PROMPTS[idleTauntIndexRef.current % IDLE_PROMPTS.length];
      idleTauntIndexRef.current += 1;
      const preset = getBossPreset(b.id);
      bossVoice.enqueue('Live', prompt, {
        context: `Chefão ${b.name} está com ${Math.round(b.hp)} de ${Math.round(b.maxHp)} de vida.`,
        bossName: b.name,
        bossPersona: preset.persona,
        priority: 'idle',
        source: 'idle',
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [showStartModal]);

  // Loop leve 60 FPS (só roda ativamente quando a batalha está aberta para abrir o preview na hora!)
  useEffect(() => {
    if (showStartModal) return;
    const syncSize = () => {
      const wrap = containerRef.current;
      const canvas = canvasRef.current;
      if (!wrap || !canvas) return;
      const w = Math.max(240, wrap.clientWidth);
      const h = Math.max(320, wrap.clientHeight);
      const dpr = Math.min(1.25, window.devicePixelRatio || 1);
      const pxW = Math.floor(w * dpr);
      const pxH = Math.floor(h * dpr);
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
      if (engineRef.current.width !== w || engineRef.current.height !== h) {
        syncRaidDimensions(engineRef.current, w, h);
      }
    };

    syncSize();
    window.addEventListener('resize', syncSize);
    window.addEventListener('orientationchange', syncSize);

    let rafId = 0;
    let lastTime = performance.now();
    let uiAcc = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      try {
        syncSize();
        updateLiveRaid(engineRef.current, dt);
        if (canvasRef.current && !document.hidden) {
          const dpr = Math.min(1.25, window.devicePixelRatio || 1);
          drawLiveRaidScene(canvasRef.current, engineRef.current, dpr);
        }
        uiAcc += dt;
        if (uiAcc >= 0.6) {
          uiAcc = 0;
          const evs = engineRef.current.pendingBossVoiceEvents;
          if (evs && evs.length > 0) {
            const ev = evs.shift();
            if (ev && bossVoiceEnabledRef.current && Date.now() - lastEventVoiceAtRef.current >= 8000) {
              const b = engineRef.current.boss;
              const preset = getBossPreset(b.id);
              lastEventVoiceAtRef.current = Date.now();
              bossVoice.enqueue(ev.username, ev.message, {
                context: `Chefão ${b.name} está com ${Math.round(b.hp)} de ${Math.round(b.maxHp)} de vida.`,
                bossName: b.name,
                bossPersona: preset.persona,
                priority: 'event',
                source: 'event',
              });
            }
          }
          forceRender();
        }
      } catch {
        // Mantém a live rodando sem interromper a tela
      }
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('orientationchange', syncSize);
    };
  }, [showStartModal]);

  const handleConnectLive = async (rawUser: string) => {
    const cleaned = rawUser.trim().replace(/^@+/, '');
    if (!cleaned) return;
    setSavedLiveHandle(engineRef.current, cleaned);
    setLiveStatus((prev) => ({ ...prev, state: 'connecting', username: cleaned, error: null }));
    try {
      const res = await fetch('/api/live/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleaned }),
      });
      const data = (await res.json()) as LiveBridgeStatus;
      setLiveStatus(data);
    } catch {
      setLiveStatus((prev) => ({
        ...prev,
        state: 'error',
        error: 'Não foi possível conectar ao servidor da live.',
      }));
    }
  };

  const handleDisconnectLive = async () => {
    try {
      const res = await fetch('/api/live/disconnect', { method: 'POST' });
      const data = (await res.json()) as LiveBridgeStatus;
      setLiveStatus(data);
    } catch {
      setLiveStatus((prev) => ({ ...prev, state: 'disconnected', error: null }));
    }
  };

  // Ponte TikTok Live (WebSocket + fallback HTTP silencioso) e window.B36Live
  useEffect(() => {
    const sendChatToBoss = (username: string, text: string, force = false) => {
      const cleanUser = (username || 'Espectador').replace(/^@+/, '').trim() || 'Espectador';
      const cleanText = (text || '').trim();
      if (!cleanText) return;
      lastChatActivityAtRef.current = Date.now();
      setLastChatText(`@${cleanUser}: ${cleanText}`);
      if (!force && !bossVoiceEnabledRef.current) return;
      const b = engineRef.current.boss;
      const preset = getBossPreset(b.id);
      bossVoice.enqueue(cleanUser, cleanText, {
        context: `Chefão ${b.name} está com ${Math.round(b.hp)} de ${Math.round(b.maxHp)} de vida.`,
        bossName: b.name,
        bossPersona: preset.persona,
        force,
        priority: force ? 'manual' : 'chat',
      });
    };

    const api = {
      addLikes: (username: string, count = 1) => {
        SoundEngine.unlock();
        registerRaidLike(engineRef.current, username, count);
        forceRender();
      },
      sendRose: (username: string, count = 1) => {
        SoundEngine.unlock();
        const safeCount = Math.max(1, Math.round(count || 1));
        enqueueGiftRaid(engineRef.current, username, safeCount, 'Rosa');
        forceRender();
      },
      sendGift: (username: string, coins: number, giftName = 'Presente') => {
        SoundEngine.unlock();
        const safeCoins = Math.max(1, Math.round(coins || 1));
        enqueueGiftRaid(engineRef.current, username, safeCoins, giftName);
        if (
          bossVoiceEnabledRef.current &&
          safeCoins >= 20 &&
          Date.now() - lastEventVoiceAtRef.current >= 18000
        ) {
          const b = engineRef.current.boss;
          const preset = getBossPreset(b.id);
          lastEventVoiceAtRef.current = Date.now();
          bossVoice.enqueue(username, `Mandou ${giftName} (${safeCoins} moedas) para te atacar!`, {
            context: `Chefão ${b.name} está com ${Math.round(b.hp)} de ${Math.round(b.maxHp)} de vida.`,
            bossName: b.name,
            bossPersona: preset.persona,
            priority: 'event',
            source: 'event',
          });
        }
        forceRender();
      },
      sendChat: (username: string, text: string) => {
        SoundEngine.unlock();
        bossVoice.unlock();
        sendChatToBoss(username, text, false);
      },
      setBossHp: (hp: number) => {
        setBossMaxHp(engineRef.current, hp, true);
        forceRender();
      },
    };

    (window as unknown as { B36Live?: typeof api }).B36Live = api;

    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== 'object' || !data.type) return;
      if (data.type === 'B36_LIVE_LIKE') {
        api.addLikes(String(data.username || 'Espectador'), Number(data.count || 1));
      } else if (data.type === 'B36_LIVE_ROSE') {
        api.sendRose(String(data.username || 'Espectador'), Number(data.count || 1));
      } else if (data.type === 'B36_LIVE_GIFT') {
        api.sendGift(String(data.username || 'Espectador'), Number(data.coins || 1));
      } else if (data.type === 'B36_LIVE_CHAT') {
        api.sendChat(String(data.username || 'Espectador'), String(data.text || ''));
      }
    };
    window.addEventListener('message', onMessage);

    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let lastEventSeq = 0;
    let wsFailures = 0;

    const dispatchEvent = (msg: {
      seq?: number;
      type?: string;
      status?: LiveBridgeStatus;
      latestSeq?: number;
      username?: string;
      count?: number;
      coins?: number;
      giftName?: string;
      text?: string;
    }) => {
      if (msg.type === 'status' && msg.status) {
        if (typeof msg.latestSeq === 'number' && msg.latestSeq > lastEventSeq && msg.status.state !== 'connected') {
          lastEventSeq = msg.latestSeq;
        }
        setLiveStatus(msg.status);
        return;
      }
      if (typeof msg.seq === 'number') {
        if (msg.seq <= lastEventSeq) return;
        lastEventSeq = msg.seq;
      }
      if (msg.type === 'like') {
        api.addLikes(String(msg.username || 'Espectador'), Number(msg.count || 1));
      } else if (msg.type === 'rose') {
        api.sendRose(String(msg.username || 'Espectador'), Number(msg.count || 1));
      } else if (msg.type === 'gift') {
        api.sendGift(
          String(msg.username || 'Espectador'),
          Number(msg.coins || 1),
          String(msg.giftName || 'Presente')
        );
      } else if (msg.type === 'chat' && msg.text) {
        api.sendChat(String(msg.username || 'Espectador'), String(msg.text));
      }
    };

    const connectWs = () => {
      if (closed || wsFailures >= 3) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
        ws.onopen = () => {
          wsFailures = 0;
        };
        ws.onmessage = (ev) => {
          try {
            dispatchEvent(JSON.parse(String(ev.data || '{}')));
          } catch {
            // Ignore malformed socket message
          }
        };
        ws.onerror = () => {
          try {
            ws?.close();
          } catch {
            // Ignore
          }
        };
        ws.onclose = () => {
          if (!closed) {
            wsFailures += 1;
            if (wsFailures < 3) {
              retryTimer = window.setTimeout(connectWs, wsFailures === 1 ? 3500 : 10000);
            }
          }
        };
      } catch {
        if (!closed) {
          wsFailures += 1;
          if (wsFailures < 3) {
            retryTimer = window.setTimeout(connectWs, 5000);
          }
        }
      }
    };
    connectWs();

    const pollTimer = window.setInterval(async () => {
      if (closed) return;
      try {
        const res = await fetch(`/api/live/events?since=${lastEventSeq}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          latestSeq?: number;
          events?: Array<{
            seq: number;
            type: 'like' | 'rose' | 'gift' | 'chat';
            username: string;
            count?: number;
            coins?: number;
            giftName?: string;
            text?: string;
          }>;
          status?: LiveBridgeStatus;
        };
        if (data.status) setLiveStatus(data.status);
        if (Array.isArray(data.events) && data.events.length > 0) {
          for (const ev of data.events) {
            dispatchEvent(ev);
          }
        } else if (typeof data.latestSeq === 'number' && data.latestSeq < lastEventSeq) {
          lastEventSeq = data.latestSeq;
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1500);

    return () => {
      closed = true;
      window.clearInterval(pollTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (ws) ws.close();
      window.removeEventListener('message', onMessage);
      delete (window as unknown as { B36Live?: typeof api }).B36Live;
    };
  }, []);

  const engine = engineRef.current;
  const topCoins = getTopCoins(engine, 3);
  const topLikes = getTopLikes(engine, 3);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 overflow-hidden bg-slate-950 select-none"
    >
      {/* Fundo desfocado só é montado quando o usuário escolhe "Inteira" ou zoom < 100% */}
      {showBlurBackdrop && (
        <video
          ref={videoBlurRef}
          autoPlay
          playsInline
          muted
          aria-hidden="true"
          style={{
            transform: `scaleX(${cameraMirror ? -1 : 1}) scale(1.12)`,
          }}
          className="pointer-events-none absolute inset-0 h-full w-full origin-center object-cover blur-2xl opacity-45"
        />
      )}

      {/* Câmera principal ocupando a tela inteira de fora a fora (cover por padrão, modo vídeo) */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          transform: `scaleX(${cameraMirror ? -1 : 1}) scale(${cameraZoom})`,
        }}
        className={`pointer-events-none absolute inset-0 h-full w-full origin-center transition-opacity duration-200 ${
          cameraFit === 'contain' ? 'object-contain' : 'object-cover'
        } ${cameraBgOn ? 'opacity-100' : 'opacity-0'}`}
      />

      {/* Canvas transparente: linha de base + Chefão 2D + Campeões 3D e habilidades */}
      <canvas
        ref={canvasRef}
        onClick={unlockAudio}
        className="relative z-[1] block h-full w-full bg-transparent"
      />

      {/* Aviso discreto só quando o navegador bloqueia a câmera ou o áudio da voz */}
      {!showStartModal && (cameraError || bossVoiceAudioBlocked) && (
        <div className="absolute bottom-14 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-slate-950/90 px-3 py-2 text-xs text-slate-100 shadow-xl sm:right-auto sm:max-w-sm">
          <span className="leading-snug">
            {cameraError
              ? cameraError
              : 'Toque para liberar a voz do Chefão.'}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {cameraError && (
              <button
                type="button"
                onClick={() => void startCamera(cameraFacing)}
                className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
              >
                {cameraErrorKind === 'denied' ? 'Permitir' : 'Tentar'}
              </button>
            )}
            {bossVoiceAudioBlocked && (
              <button
                type="button"
                onClick={unlockAudio}
                className="rounded-lg bg-purple-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-purple-400"
              >
                Liberar voz
              </button>
            )}
          </div>
        </div>
      )}

      {/* Controle rápido de zoom e preenchimento da câmera (discreto, só com a câmera ligada) */}
      {cameraBgOn && !showStartModal && (
        <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-full bg-slate-950/75 px-2 py-1 text-slate-100 shadow-lg">
          <button
            type="button"
            aria-label="Diminuir zoom da câmera"
            onClick={() => setCameraZoom((z) => Math.max(0.4, Math.round((z - 0.1) * 100) / 100))}
            className="rounded-full p-1 hover:bg-slate-800"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono tabular-nums w-9 text-center text-[10.5px] font-bold">
            {Math.round(cameraZoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Aumentar zoom da câmera"
            onClick={() => setCameraZoom((z) => Math.min(1.8, Math.round((z + 0.1) * 100) / 100))}
            className="rounded-full p-1 hover:bg-slate-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <span className="mx-0.5 h-3.5 w-px bg-slate-700" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setCameraFit((f) => (f === 'cover' ? 'contain' : 'cover'))}
            aria-label={cameraFit === 'cover' ? 'Mostrar sensor inteiro' : 'Preencher tela inteira'}
            className="rounded-full px-2 py-0.5 text-[10.5px] font-bold text-sky-200 hover:bg-slate-800"
          >
            {cameraFit === 'cover' ? 'Cheia' : 'Inteira'}
          </button>
        </div>
      )}

      {/* Top Moedas — canto superior esquerdo com moldura discreta */}
      {engine.showTop3 && topCoins.length > 0 && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 w-[148px] rounded-xl border border-amber-400/50 bg-slate-950/60 px-2.5 py-1.5 text-left shadow-[0_6px_18px_rgba(0,0,0,0.5)] backdrop-blur-sm">
          <div className="mb-1 flex items-center gap-1 border-b border-amber-300/25 pb-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
            <Coins className="h-3 w-3 shrink-0" />
            <span>Top Moedas</span>
          </div>
          <div className="space-y-0.5">
            {topCoins.map((entry, idx) => (
              <div
                key={entry.displayName}
                className="flex items-center justify-between gap-1.5 text-[11.5px] font-extrabold leading-tight text-white"
              >
                <span className={`truncate ${idx === 0 ? 'text-amber-300' : 'text-slate-100'}`}>
                  {idx + 1}. {entry.displayName}
                </span>
                <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-amber-200">
                  {entry.total.toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Likes — canto superior direito (logo abaixo dos ícones discretos) */}
      {engine.showTop3 && topLikes.length > 0 && (
        <div className="pointer-events-none absolute right-3 top-14 z-10 w-[148px] rounded-xl border border-rose-400/50 bg-slate-950/60 px-2.5 py-1.5 text-left shadow-[0_6px_18px_rgba(0,0,0,0.5)] backdrop-blur-sm">
          <div className="mb-1 flex items-center gap-1 border-b border-rose-300/25 pb-0.5 text-[10px] font-black uppercase tracking-wider text-rose-300">
            <Heart className="h-3 w-3 shrink-0 fill-rose-400/80" />
            <span>Top Likes</span>
          </div>
          <div className="space-y-0.5">
            {topLikes.map((entry, idx) => (
              <div
                key={entry.displayName}
                className="flex items-center justify-between gap-1.5 text-[11.5px] font-extrabold leading-tight text-white"
              >
                <span className={`truncate ${idx === 0 ? 'text-rose-300' : 'text-slate-100'}`}>
                  {idx + 1}. {entry.displayName}
                </span>
                <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-rose-200">
                  {entry.total.toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ícones discretos no canto superior direito — resto da tela 100% limpa para a live */}
      <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
        {autoSimRunning && (
          <button
            type="button"
            onClick={() => setAutoSimRunning(false)}
            aria-label="Parar simulação"
            className="flex h-9 items-center gap-1 rounded-full bg-rose-600/90 px-3 text-[11px] font-bold text-white shadow-lg hover:bg-rose-500"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Parar</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          className={`flex h-9 w-9 items-center justify-center rounded-full shadow-lg transition-colors ${
            isFullscreen
              ? 'bg-sky-500/85 text-slate-950 hover:bg-sky-400'
              : 'bg-slate-900/75 text-slate-100 hover:bg-slate-800'
          }`}
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={toggleCamera}
          aria-label={cameraBgOn ? 'Desligar câmera' : 'Ligar câmera'}
          className={`flex h-9 w-9 items-center justify-center rounded-full shadow-lg transition-colors ${
            cameraBgOn
              ? 'bg-emerald-500/85 text-slate-950 hover:bg-emerald-400'
              : 'bg-slate-900/75 text-slate-100 hover:bg-slate-800'
          }`}
        >
          {cameraBgOn ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => {
            unlockAudio();
            setDrawerOpen(true);
          }}
          aria-label="Abrir controles da live"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-slate-100 shadow-lg transition-colors hover:bg-slate-800"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>

      {/* Tela inicial compacta: escolher 1 de 3 chefões, continuar batalha salva, editar HP e @ da live */}
      <BossStartModal
        open={showStartModal}
        initialBossId={engine.boss.id}
        bossHpById={engine.bossHpById}
        initialLikesPerPack={engine.likesPerPack}
        initialLikePackDamage={engine.likePackDamage}
        initialLiveHandle={engine.lastLiveHandle}
        cameraBgOn={cameraBgOn}
        savedBattle={savedBattle}
        onResume={async ({
          saved,
          likesPerPack,
          likePackDamage,
          liveHandle,
          startCamera: shouldStartCam,
          enterFullscreen: shouldFs,
        }) => {
          unlockAudio();
          resumeSavedBattle(engine, saved);
          setLikeDamageRule(engine, likesPerPack, likePackDamage);
          if (liveHandle) {
            void handleConnectLive(liveHandle);
          }
          setSavedBattle(null);
          setAutoSimRunning(false);
          setShowStartModal(false);
          forceRender();
          if (shouldStartCam) {
            await startCamera(cameraFacing);
          }
          if (shouldFs) {
            void enterFullscreen();
          }
        }}
        onStart={async ({
          bossId,
          bossHp,
          likesPerPack,
          likePackDamage,
          liveHandle,
          startCamera: shouldStartCam,
          enterFullscreen: shouldFs,
          startAutoSim,
        }) => {
          unlockAudio();
          selectBoss(engine, bossId, bossHp);
          setLikeDamageRule(engine, likesPerPack, likePackDamage);
          if (liveHandle) {
            void handleConnectLive(liveHandle);
          }
          setSavedBattle(null);
          setAutoSimRunning(startAutoSim);
          setShowStartModal(false);
          forceRender();
          // Abre a câmera ANTES da tela cheia para o navegador não esconder o aviso de "Permitir"!
          if (shouldStartCam) {
            await startCamera(cameraFacing);
          }
          if (shouldFs) {
            void enterFullscreen();
          }
        }}
      />

      {/* Painel lateral discreto apenas para o streamer editar chefão, HP, likes, câmera, live e testar */}
      <LiveRaidDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        bossId={engine.boss.id}
        bossHp={engine.boss.hp}
        bossMaxHp={engine.boss.maxHp}
        bossHpById={engine.bossHpById}
        baselineRatio={engine.baselineRatio}
        queueLength={engine.queue.length}
        showTop3={engine.showTop3}
        likesToDamage={engine.likesToDamage}
        likesPerPack={engine.likesPerPack}
        likePackDamage={engine.likePackDamage}
        likeRegenIntervalSec={engine.likeRegenIntervalSec}
        likeDamagePendingHeal={engine.boss.likeDamagePendingHeal}
        isFullscreen={isFullscreen}
        autoSimRunning={autoSimRunning}
        topCoins={topCoins}
        topLikes={topLikes}
        onSelectBoss={(bossId) => {
          selectBoss(engine, bossId);
          forceRender();
        }}
        onOpenStartModal={() => {
          saveBattleState(engine, true);
          setSavedBattle(loadSavedBattle());
          setDrawerOpen(false);
          setShowStartModal(true);
        }}
        onApplyBossHp={(hp) => {
          setBossMaxHp(engine, hp, true);
          forceRender();
        }}
        onSetBaselineRatio={(ratio) => {
          setBaselineRatio(engine, ratio);
          forceRender();
        }}
        onToggleTop3={() => {
          engine.showTop3 = !engine.showTop3;
          saveRaidSettings(engine);
          forceRender();
        }}
        onToggleLikesToDamage={() => {
          engine.likesToDamage = !engine.likesToDamage;
          saveRaidSettings(engine);
          forceRender();
        }}
        onSetLikeDamageRule={(likes, dmg) => {
          setLikeDamageRule(engine, likes, dmg);
          forceRender();
        }}
        onSetLikeRegenInterval={(seconds) => {
          setLikeRegenInterval(engine, seconds);
          forceRender();
        }}
        onToggleFullscreen={() => void toggleFullscreen()}
        onToggleAutoSim={() => {
          unlockAudio();
          setAutoSimRunning((v) => !v);
          setDrawerOpen(false);
        }}
        onResetRankings={() => {
          resetRankings(engine);
          forceRender();
        }}
        cameraBgOn={cameraBgOn}
        cameraFit={cameraFit}
        cameraZoom={cameraZoom}
        cameraMirror={cameraMirror}
        cameraError={cameraError}
        onToggleCamera={toggleCamera}
        onToggleCameraFit={() => setCameraFit((f) => (f === 'contain' ? 'cover' : 'contain'))}
        onSetCameraZoom={setCameraZoom}
        onToggleCameraMirror={() => setCameraMirror((m) => !m)}
        onSwitchCameraFacing={switchCameraFacing}
        liveStatus={liveStatus}
        onConnectLive={handleConnectLive}
        onDisconnectLive={handleDisconnectLive}
        bossVoiceEnabled={bossVoiceEnabled}
        bossVoiceBusy={bossVoiceBusy}
        bossVoiceVolume={bossVoiceVolume}
        bossVoiceLastReply={bossVoiceLastReply}
        bossVoiceLastChat={lastChatText}
        bossVoiceError={bossVoiceError}
        bossVoiceAudioBlocked={bossVoiceAudioBlocked}
        onUnlockBossVoice={unlockAudio}
        onToggleBossVoice={() => {
          unlockAudio();
          setBossVoiceEnabled((prev) => {
            const next = !prev;
            if (!next) bossVoice.clearQueue();
            return next;
          });
        }}
        onSetBossVoiceVolume={(vol) => {
          setBossVoiceVolume(vol);
          bossVoice.setVolume(vol);
        }}
        onTestBossVoice={(username, message) => {
          unlockAudio();
          const preset = getBossPreset(engine.boss.id);
          bossVoice.enqueue(username, message, {
            context: `Chefão ${engine.boss.name} está com ${Math.round(engine.boss.hp)} de ${Math.round(engine.boss.maxHp)} de vida.`,
            bossName: engine.boss.name,
            bossPersona: preset.persona,
            force: true,
          });
        }}
        onSimulateGift={(username: string, coins: number, heroId?: HeroId, skill?: RaidSkillKind) => {
          unlockAudio();
          enqueueGiftRaid(engine, username, coins, `${coins}m`, { heroId, skill });
          setDrawerOpen(false);
          forceRender();
        }}
        onSimulateLikes={(username: string, count: number) => {
          unlockAudio();
          registerRaidLike(engine, username, count);
          setDrawerOpen(false);
          forceRender();
        }}
        onSimulateChat={(username, message) => {
          unlockAudio();
          const cleanUser = (username || 'Espectador').replace(/^@+/, '').trim() || 'Espectador';
          setLastChatText(`@${cleanUser}: ${message}`);
          const preset = getBossPreset(engine.boss.id);
          bossVoice.enqueue(cleanUser, message, {
            context: `Chefão ${engine.boss.name} está com ${Math.round(engine.boss.hp)} de ${Math.round(engine.boss.maxHp)} de vida.`,
            bossName: engine.boss.name,
            bossPersona: preset.persona,
            force: true,
            priority: 'manual',
          });
          setDrawerOpen(false);
          forceRender();
        }}
      />
    </div>
  );
}
