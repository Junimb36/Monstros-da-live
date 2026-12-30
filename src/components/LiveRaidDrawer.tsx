import React, { useEffect, useState } from 'react';
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Square,
  SwitchCamera,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ALL_RAID_HEROES,
  BOSS_PRESETS,
  BossId,
  RankEntry,
  RaidSkillKind,
} from '../game/liveRaidEngine';
import { HeroId } from '../game/types';

export interface LiveBridgeStatus {
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  username: string;
  roomId: string | null;
  viewerCount: number;
  likesReceived?: number;
  giftsReceived?: number;
  lastEventText?: string | null;
  error: string | null;
  connectedAt: number | null;
}

interface LiveRaidDrawerProps {
  open: boolean;
  onClose: () => void;
  bossId: BossId;
  bossHp: number;
  bossMaxHp: number;
  bossHpById: Record<BossId, number>;
  baselineRatio: number;
  queueLength: number;
  showTop3: boolean;
  likesToDamage: boolean;
  likesPerPack: number;
  likePackDamage: number;
  likeRegenIntervalSec: number;
  likeDamagePendingHeal: number;
  isFullscreen: boolean;
  autoSimRunning: boolean;
  topCoins: RankEntry[];
  topLikes: RankEntry[];
  onSelectBoss: (bossId: BossId) => void;
  onOpenStartModal: () => void;
  onApplyBossHp: (hp: number) => void;
  onSetBaselineRatio: (ratio: number) => void;
  onToggleTop3: () => void;
  onToggleLikesToDamage: () => void;
  onSetLikeDamageRule: (likesPerPack: number, likePackDamage: number) => void;
  onSetLikeRegenInterval: (seconds: number) => void;
  onToggleFullscreen: () => void;
  onToggleAutoSim: () => void;
  onResetRankings: () => void;
  cameraBgOn: boolean;
  cameraFit: 'contain' | 'cover';
  cameraZoom: number;
  cameraMirror: boolean;
  cameraError: string | null;
  onToggleCamera: () => void;
  onToggleCameraFit: () => void;
  onSetCameraZoom: (z: number) => void;
  onToggleCameraMirror: () => void;
  onSwitchCameraFacing: () => void;
  liveStatus: LiveBridgeStatus;
  onConnectLive: (username: string) => void;
  onDisconnectLive: () => void;
  bossVoiceEnabled: boolean;
  bossVoiceBusy: boolean;
  bossVoiceVolume: number;
  bossVoiceLastReply: string | null;
  bossVoiceLastChat?: string | null;
  bossVoiceError: string | null;
  bossVoiceAudioBlocked?: boolean;
  onUnlockBossVoice?: () => void;
  onToggleBossVoice: () => void;
  onSetBossVoiceVolume: (vol: number) => void;
  onTestBossVoice: (username: string, message: string) => void;
  onSimulateGift: (
    username: string,
    coins: number,
    heroId?: HeroId,
    skill?: RaidSkillKind
  ) => void;
  onSimulateLikes: (username: string, count: number) => void;
  onSimulateChat: (username: string, message: string) => void;
}

export const LiveRaidDrawer: React.FC<LiveRaidDrawerProps> = ({
  open,
  onClose,
  bossId,
  bossHp,
  bossMaxHp,
  bossHpById,
  baselineRatio,
  queueLength,
  showTop3,
  likesToDamage,
  likesPerPack,
  likePackDamage,
  likeRegenIntervalSec,
  likeDamagePendingHeal,
  isFullscreen,
  autoSimRunning,
  topCoins,
  topLikes,
  onSelectBoss,
  onOpenStartModal,
  onApplyBossHp,
  onSetBaselineRatio,
  onToggleTop3,
  onToggleLikesToDamage,
  onSetLikeDamageRule,
  onSetLikeRegenInterval,
  onToggleFullscreen,
  onToggleAutoSim,
  onResetRankings,
  cameraBgOn,
  cameraFit,
  cameraZoom,
  cameraMirror,
  cameraError,
  onToggleCamera,
  onToggleCameraFit,
  onSetCameraZoom,
  onToggleCameraMirror,
  onSwitchCameraFacing,
  liveStatus,
  onConnectLive,
  onDisconnectLive,
  bossVoiceEnabled,
  bossVoiceBusy,
  bossVoiceVolume,
  bossVoiceLastReply,
  bossVoiceLastChat,
  bossVoiceError,
  bossVoiceAudioBlocked,
  onUnlockBossVoice,
  onToggleBossVoice,
  onSetBossVoiceVolume,
  onTestBossVoice,
  onSimulateGift,
  onSimulateLikes,
  onSimulateChat,
}) => {
  const [hpInput, setHpInput] = useState(String(bossMaxHp));
  const [likesInput, setLikesInput] = useState(String(likesPerPack));
  const [likeDmgInput, setLikeDmgInput] = useState(String(likePackDamage));
  const [liveHandle, setLiveHandle] = useState(liveStatus.username || '');
  const [testUser, setTestUser] = useState('@Lucas');
  const [testCoins, setTestCoins] = useState('10');
  const [testChat, setTestChat] = useState('');
  const [selectedHero, setSelectedHero] = useState<HeroId | 'random'>('random');

  useEffect(() => {
    if (!open) return;
    setHpInput(String(bossMaxHp));
    setLikesInput(String(likesPerPack));
    setLikeDmgInput(String(likePackDamage));
    if (liveStatus.username) setLiveHandle(liveStatus.username);
  }, [open, bossMaxHp, likesPerPack, likePackDamage, liveStatus.username]);

  if (!open) return null;

  const isConnected = liveStatus.state === 'connected';
  const isConnecting = liveStatus.state === 'connecting';

  const applyCustomHp = () => {
    const val = Math.max(1, Math.min(9_999_999, Math.round(Number(hpInput) || bossMaxHp)));
    setHpInput(String(val));
    onApplyBossHp(val);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-[340px] flex-col border-l border-slate-800 bg-slate-950/96 text-slate-100 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3">
          <h2 className="text-sm font-bold tracking-wide text-white">
            Controles da Live
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel"
            className="rounded-lg bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-xs">
          {/* Chefão (3 opções) & Vida */}
          <section className="space-y-2.5 border-b border-slate-800/80 pb-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-100">Chefão & Vida</h3>
              <button
                type="button"
                onClick={onOpenStartModal}
                className="text-[11px] font-semibold text-amber-300 hover:text-amber-200"
              >
                Tela inicial
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {BOSS_PRESETS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onSelectBoss(b.id);
                    setHpInput(String(bossHpById[b.id] || b.defaultHp));
                  }}
                  className={`rounded-lg px-1.5 py-2 text-[10.5px] font-black leading-tight ${
                    bossId === b.id
                      ? 'bg-slate-800 text-white ring-2'
                      : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                  style={bossId === b.id ? { boxShadow: `inset 0 0 0 1px ${b.accent}` } : undefined}
                >
                  {b.name.split(' ')[0]}
                </button>
              ))}
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] text-slate-400">HP atual / máximo</span>
              <span className="font-mono tabular-nums text-[11px] text-amber-300">
                {Math.round(bossHp).toLocaleString('pt-BR')} / {Math.round(bossMaxHp).toLocaleString('pt-BR')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={9999999}
                value={hpInput}
                onChange={(e) => setHpInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applyCustomHp();
                }}
                aria-label="Vida máxima do chefão"
                className="font-mono tabular-nums w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={applyCustomHp}
                className="shrink-0 whitespace-nowrap rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                Aplicar
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1000, 3000, 8000, 20000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setHpInput(String(preset));
                    onApplyBossHp(preset);
                  }}
                  className={`rounded-md py-1.5 text-[11px] font-bold tabular-nums ${
                    bossMaxHp === preset
                      ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/60'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {preset >= 1000 ? `${preset / 1000}k` : preset}
                </button>
              ))}
            </div>
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Altura da linha de base</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {Math.round(baselineRatio * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.38}
                max={0.76}
                step={0.01}
                value={baselineRatio}
                onChange={(e) => onSetBaselineRatio(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-amber-400"
              />
            </div>
          </section>

          {/* Câmera de Fundo & Tela Cheia */}
          <section className="space-y-2.5 border-b border-slate-800/80 pb-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-100">Câmera & Tela</h3>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  isFullscreen
                    ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                    : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                <span>{isFullscreen ? 'Sair cheia' : 'Tela cheia'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleCamera}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold ${
                  cameraBgOn
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {cameraBgOn ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
                <span>{cameraBgOn ? 'Desligar' : 'Ligar câmera'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleCameraFit}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700"
              >
                {cameraFit === 'contain' ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>Inteira</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Cheia</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onSwitchCameraFacing}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700"
              >
                <SwitchCamera className="h-3.5 w-3.5" />
                <span>Trocar</span>
              </button>
              <button
                type="button"
                onClick={onToggleCameraMirror}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold ${
                  cameraMirror
                    ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                <span>Espelhar</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Diminuir zoom"
                onClick={() => onSetCameraZoom(Math.max(0.4, Math.round((cameraZoom - 0.1) * 100) / 100))}
                className="rounded-md bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={0.4}
                max={1.8}
                step={0.05}
                value={cameraZoom}
                onChange={(e) => onSetCameraZoom(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer accent-sky-400"
              />
              <span className="font-mono tabular-nums w-10 text-right text-[11px] text-slate-200">
                {Math.round(cameraZoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Aumentar zoom"
                onClick={() => onSetCameraZoom(Math.min(1.8, Math.round((cameraZoom + 0.1) * 100) / 100))}
                className="rounded-md bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
            {cameraError && (
              <p className="text-[11px] text-rose-300">{cameraError}</p>
            )}
          </section>

          {/* Conexão TikTok Live */}
          <section className="space-y-2.5 border-b border-slate-800/80 pb-4">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-bold text-slate-100">TikTok Live</h3>
              <span className="text-[11px] text-slate-400">
                {isConnected ? `Conectado · ${liveStatus.viewerCount}` : isConnecting ? 'Conectando...' : 'Desconectado'}
              </span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = liveHandle.trim().replace(/^@+/, '');
                if (cleaned) onConnectLive(cleaned);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={liveHandle}
                onChange={(e) => setLiveHandle(e.target.value)}
                placeholder="@seuusuario"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
              {isConnected ? (
                <button
                  type="button"
                  onClick={onDisconnectLive}
                  className="shrink-0 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-500"
                >
                  Sair
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isConnecting}
                  className="shrink-0 rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  Conectar
                </button>
              )}
            </form>
            {liveStatus.error && (
              <p className="text-[11px] text-rose-300">{liveStatus.error}</p>
            )}
            {isConnected && (
              <div className="rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-[11px] text-slate-300">
                <div className="flex justify-between font-mono tabular-nums text-[10.5px] text-emerald-300">
                  <span>{liveStatus.giftsReceived || 0} presentes</span>
                  <span>{liveStatus.likesReceived || 0} likes</span>
                </div>
                {liveStatus.lastEventText && (
                  <p className="mt-0.5 truncate text-slate-200">{liveStatus.lastEventText}</p>
                )}
              </div>
            )}
            <div className="flex items-center justify-between pt-1 text-[11px]">
              <button
                type="button"
                onClick={onToggleLikesToDamage}
                className={`rounded-md px-2.5 py-1.5 font-semibold ${
                  likesToDamage
                    ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                }`}
              >
                {likesPerPack} likes = {likePackDamage} dano: {likesToDamage ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={onToggleTop3}
                className={`rounded-md px-2.5 py-1.5 font-semibold ${
                  showTop3
                    ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                }`}
              >
                Rankings: {showTop3 ? 'Visível' : 'Oculto'}
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <span className="shrink-0 text-slate-400">Likes:</span>
              <input
                type="number"
                min={1}
                max={10000}
                value={likesInput}
                onChange={(e) => setLikesInput(e.target.value)}
                aria-label="Quantidade de likes por ataque"
                className="font-mono tabular-nums w-14 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
              />
              <span className="shrink-0 text-slate-400">=</span>
              <input
                type="number"
                min={1}
                max={10000}
                value={likeDmgInput}
                onChange={(e) => setLikeDmgInput(e.target.value)}
                aria-label="Dano do pacote de likes"
                className="font-mono tabular-nums w-12 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
              />
              <span className="shrink-0 text-slate-400">dano</span>
              <button
                type="button"
                onClick={() => {
                  const l = Math.max(1, Math.round(Number(likesInput) || 50));
                  const d = Math.max(1, Math.round(Number(likeDmgInput) || 5));
                  setLikesInput(String(l));
                  setLikeDmgInput(String(d));
                  onSetLikeDamageRule(l, d);
                }}
                className="ml-auto rounded-md bg-emerald-500/85 px-2.5 py-1 text-[10.5px] font-bold text-slate-950 hover:bg-emerald-400"
              >
                OK
              </button>
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Cura dos likes</span>
                {likeDamagePendingHeal > 0 && likeRegenIntervalSec > 0 && (
                  <span className="font-mono tabular-nums text-emerald-300">
                    +{Math.round(likeDamagePendingHeal)} pendente
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '2 min', sec: 120 },
                  { label: '5 min', sec: 300 },
                  { label: 'Off', sec: 0 },
                ].map((opt) => (
                  <button
                    key={opt.sec}
                    type="button"
                    onClick={() => onSetLikeRegenInterval(opt.sec)}
                    className={`rounded-md py-1.5 text-[11px] font-bold ${
                      likeRegenIntervalSec === opt.sec
                        ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Chefão IA com Voz */}
          <section className="space-y-2.5 border-b border-slate-800/80 pb-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-100">Voz do Chefão (IA)</h3>
              <button
                type="button"
                onClick={onToggleBossVoice}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  bossVoiceEnabled
                    ? 'bg-purple-500 text-white hover:bg-purple-400'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {bossVoiceEnabled ? 'Voz ligada' : 'Voz desligada'}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={bossVoiceVolume}
                onChange={(e) => onSetBossVoiceVolume(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer accent-purple-400"
              />
              <button
                type="button"
                disabled={bossVoiceBusy}
                onClick={() =>
                  onTestBossVoice(
                    testUser,
                    testChat.trim() || 'Chefão, hoje você vai cair!'
                  )
                }
                className="shrink-0 rounded-lg bg-purple-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-purple-500 disabled:opacity-50"
              >
                {bossVoiceBusy ? 'Falando...' : 'Testar voz'}
              </button>
            </div>
            {bossVoiceAudioBlocked && onUnlockBossVoice && (
              <button
                type="button"
                onClick={onUnlockBossVoice}
                className="w-full rounded-lg bg-amber-400 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
              >
                Liberar áudio da voz
              </button>
            )}
            {bossVoiceLastChat && (
              <p className="truncate text-[11px] text-slate-400">
                Chat: {bossVoiceLastChat}
              </p>
            )}
            {bossVoiceLastReply && (
              <p className="text-[11px] leading-snug text-purple-200">
                “{bossVoiceLastReply}”
              </p>
            )}
            {bossVoiceError && (
              <p className="text-[11px] text-rose-300">{bossVoiceError}</p>
            )}
          </section>

          {/* Testador Rápido & Simulação Automática */}
          <section className="space-y-2.5 border-b border-slate-800/80 pb-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-100">Modo teste & presentes</h3>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                Fila: {queueLength}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleAutoSim}
              className={`flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold ${
                autoSimRunning
                  ? 'bg-rose-600 text-white hover:bg-rose-500'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {autoSimRunning ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{autoSimRunning ? 'Parar simulação automática' : 'Simular live automática'}</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={testUser}
                onChange={(e) => setTestUser(e.target.value)}
                placeholder="@nome"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
              <select
                value={selectedHero}
                onChange={(e) => setSelectedHero(e.target.value as HeroId | 'random')}
                aria-label="Campeão"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
              >
                <option value="random">Aleatório</option>
                {ALL_RAID_HEROES.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { label: '1m', coins: 1 },
                { label: '10m', coins: 10 },
                { label: '50m', coins: 50 },
                { label: '500m', coins: 500 },
              ].map((g) => (
                <button
                  key={g.coins}
                  type="button"
                  onClick={() =>
                    onSimulateGift(
                      testUser,
                      g.coins,
                      selectedHero === 'random' ? undefined : selectedHero
                    )
                  }
                  className="rounded-lg bg-slate-800 py-2 text-[11px] font-bold text-amber-200 hover:bg-slate-700"
                >
                  {g.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onSimulateLikes(testUser, likesPerPack)}
                className="rounded-lg bg-emerald-600/80 py-2 text-[11px] font-bold text-white hover:bg-emerald-500"
              >
                +{likesPerPack}♡
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                value={testCoins}
                onChange={(e) => setTestCoins(e.target.value)}
                aria-label="Valor em moedas"
                className="font-mono tabular-nums w-24 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onSimulateGift(
                    testUser,
                    Math.max(1, Math.round(Number(testCoins) || 1)),
                    selectedHero === 'random' ? undefined : selectedHero
                  )
                }
                className="flex-1 rounded-lg bg-amber-400 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                Enviar presente
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const msg = testChat.trim();
                if (!msg) return;
                onSimulateChat(testUser, msg);
                setTestChat('');
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={testChat}
                onChange={(e) => setTestChat(e.target.value)}
                placeholder="Testar chat pro Chefão..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none"
              />
              <button
                type="submit"
                className="shrink-0 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-500"
              >
                Falar
              </button>
            </form>
          </section>

          {/* Rankings de Moedas e Likes */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-100">Rankings da live</h3>
              {(topCoins.length > 0 || topLikes.length > 0) && (
                <button
                  type="button"
                  onClick={onResetRankings}
                  className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Zerar</span>
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold text-amber-300">Top Moedas</h4>
              {topCoins.length === 0 ? (
                <p className="text-[11px] text-slate-500">Nenhuma moeda recebida ainda.</p>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {topCoins.map((entry, idx) => (
                    <li
                      key={entry.displayName}
                      className="flex items-center justify-between py-1 text-xs"
                    >
                      <span className="truncate font-semibold text-slate-100">
                        {idx + 1}. {entry.displayName}
                      </span>
                      <span className="font-mono tabular-nums text-amber-300">
                        {entry.total.toLocaleString('pt-BR')}m
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold text-rose-300">Top Likes</h4>
              {topLikes.length === 0 ? (
                <p className="text-[11px] text-slate-500">Nenhum like recebido ainda.</p>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {topLikes.map((entry, idx) => (
                    <li
                      key={entry.displayName}
                      className="flex items-center justify-between py-1 text-xs"
                    >
                      <span className="truncate font-semibold text-slate-100">
                        {idx + 1}. {entry.displayName}
                      </span>
                      <span className="font-mono tabular-nums text-rose-300">
                        {entry.total.toLocaleString('pt-BR')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
