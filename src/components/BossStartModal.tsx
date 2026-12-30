import React, { useState } from 'react';
import { Play, Camera, Maximize2, Radio, RotateCcw, Sparkles } from 'lucide-react';
import { BOSS_PRESETS, BossId, SavedBattleState } from '../game/liveRaidEngine';

interface BossStartModalProps {
  open: boolean;
  initialBossId: BossId;
  bossHpById: Record<BossId, number>;
  initialLikesPerPack: number;
  initialLikePackDamage: number;
  initialLiveHandle: string;
  cameraBgOn: boolean;
  savedBattle: SavedBattleState | null;
  onResume: (opts: {
    saved: SavedBattleState;
    likesPerPack: number;
    likePackDamage: number;
    liveHandle: string;
    startCamera: boolean;
    enterFullscreen: boolean;
  }) => void;
  onStart: (opts: {
    bossId: BossId;
    bossHp: number;
    likesPerPack: number;
    likePackDamage: number;
    liveHandle: string;
    startCamera: boolean;
    enterFullscreen: boolean;
    startAutoSim: boolean;
  }) => void;
}

function BossEmblem({ bossId, accent }: { bossId: BossId; accent: string }) {
  if (bossId === 'glacius_rex') {
    return (
      <svg viewBox="0 0 48 48" className="h-10 w-10 shrink-0" aria-hidden="true">
        <path
          d="M10 24L14 9L20 18L24 5L28 18L34 9L38 24V34C38 38.4 34.4 42 30 42H18C13.6 42 10 38.4 10 34V24Z"
          fill="#0c4a6e"
          stroke={accent}
          strokeWidth="2.5"
        />
        <polygon points="16,27 22,30 16,33" fill="#bae6fd" />
        <polygon points="32,27 26,30 32,33" fill="#bae6fd" />
      </svg>
    );
  }
  if (bossId === 'mecha_vortex') {
    return (
      <svg viewBox="0 0 48 48" className="h-10 w-10 shrink-0" aria-hidden="true">
        <rect x="12" y="6" width="4" height="10" fill={accent} />
        <rect x="32" y="6" width="4" height="10" fill={accent} />
        <circle cx="14" cy="6" r="3" fill="#fef08a" />
        <circle cx="34" cy="6" r="3" fill="#fef08a" />
        <rect
          x="10"
          y="16"
          width="28"
          height="24"
          rx="5"
          fill="#1f2937"
          stroke={accent}
          strokeWidth="2.5"
        />
        <rect x="14" y="23" width="20" height="6" rx="2" fill={accent} />
        <rect x="20" y="24" width="6" height="4" rx="1" fill="#fef9c3" />
      </svg>
    );
  }
  return (
    <img
      src="/assets/dragon_open.webp"
      alt="Dragão Rubro"
      className="h-10 w-10 shrink-0 rounded-lg bg-slate-950/60 object-cover object-left"
    />
  );
}

export const BossStartModal: React.FC<BossStartModalProps> = ({
  open,
  initialBossId,
  bossHpById,
  initialLikesPerPack,
  initialLikePackDamage,
  initialLiveHandle,
  cameraBgOn,
  savedBattle,
  onResume,
  onStart,
}) => {
  const [bossId, setBossId] = useState<BossId>(initialBossId);
  const [hpInput, setHpInput] = useState(String(bossHpById[initialBossId] || 3000));
  const [likesPerPackInput, setLikesPerPackInput] = useState(String(initialLikesPerPack));
  const [likeDmgInput, setLikeDmgInput] = useState(String(initialLikePackDamage));
  const [liveHandle, setLiveHandle] = useState(initialLiveHandle);
  const [useCamera, setUseCamera] = useState(true);
  const [useFullscreen, setUseFullscreen] = useState(true);

  if (!open) return null;

  const savedPreset = savedBattle
    ? BOSS_PRESETS.find((b) => b.id === savedBattle.bossId) || BOSS_PRESETS[0]
    : null;
  const savedPct = savedBattle
    ? Math.max(1, Math.min(99, Math.round((savedBattle.bossHp / Math.max(1, savedBattle.bossMaxHp)) * 100)))
    : 0;

  const pickBoss = (nextId: BossId) => {
    setBossId(nextId);
    const preset = BOSS_PRESETS.find((b) => b.id === nextId);
    setHpInput(String(bossHpById[nextId] || preset?.defaultHp || 3000));
  };

  const launch = (startAutoSim: boolean) => {
    const preset = BOSS_PRESETS.find((b) => b.id === bossId) || BOSS_PRESETS[0];
    const parsedHp = Math.max(1, Math.min(9_999_999, Math.round(Number(hpInput) || preset.defaultHp)));
    const parsedLikes = Math.max(1, Math.min(10000, Math.round(Number(likesPerPackInput) || 50)));
    const parsedDmg = Math.max(1, Math.min(10000, Math.round(Number(likeDmgInput) || 5)));
    onStart({
      bossId,
      bossHp: parsedHp,
      likesPerPack: parsedLikes,
      likePackDamage: parsedDmg,
      liveHandle: liveHandle.trim().replace(/^@+/, ''),
      startCamera: useCamera && !cameraBgOn,
      enterFullscreen: useFullscreen,
      startAutoSim,
    });
  };

  const resume = () => {
    if (!savedBattle) return;
    const parsedLikes = Math.max(1, Math.min(10000, Math.round(Number(likesPerPackInput) || 50)));
    const parsedDmg = Math.max(1, Math.min(10000, Math.round(Number(likeDmgInput) || 5)));
    onResume({
      saved: savedBattle,
      likesPerPack: parsedLikes,
      likePackDamage: parsedDmg,
      liveHandle: liveHandle.trim().replace(/^@+/, ''),
      startCamera: useCamera && !cameraBgOn,
      enterFullscreen: useFullscreen,
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92dvh] w-full max-w-[390px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/96 text-slate-100 shadow-2xl">
        <div className="border-b border-slate-800/90 px-5 py-4">
          <h1 className="text-lg font-black tracking-tight text-white">
            Escolha o Chefão
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Ajuste a vida, os likes e o @ da live antes de começar.
          </p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Continuar batalha de onde parou */}
          {savedBattle && savedPreset && (
            <button
              type="button"
              onClick={resume}
              className="flex w-full items-center gap-3 rounded-xl border border-emerald-400/70 bg-emerald-950/45 px-3 py-2.5 text-left transition-colors hover:bg-emerald-900/45"
            >
              <BossEmblem bossId={savedPreset.id} accent={savedPreset.accent} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-black text-emerald-200">
                    Continuar {savedPreset.name}
                  </span>
                  <span className="font-mono tabular-nums text-[10.5px] font-bold text-emerald-300">
                    {savedPct}%
                  </span>
                </div>
                <p className="font-mono tabular-nums text-[11px] font-bold text-white">
                  {savedBattle.bossHp.toLocaleString('pt-BR')} / {savedBattle.bossMaxHp.toLocaleString('pt-BR')} HP
                </p>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                  <div
                    className="h-full rounded-full bg-emerald-400"
                    style={{ width: `${savedPct}%` }}
                  />
                </div>
              </div>
              <RotateCcw className="h-4 w-4 shrink-0 text-emerald-300" />
            </button>
          )}

          {/* 3 Chefões */}
          <div className="space-y-2">
            {BOSS_PRESETS.map((boss) => {
              const selected = boss.id === bossId;
              return (
                <button
                  key={boss.id}
                  type="button"
                  onClick={() => pickBoss(boss.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    selected
                      ? 'border-amber-400/80 bg-slate-900'
                      : 'border-slate-800 bg-slate-900/50 hover:bg-slate-900'
                  }`}
                >
                  <BossEmblem bossId={boss.id} accent={boss.accent} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-black text-white">
                        {boss.name}
                      </span>
                      <span
                        className="font-mono tabular-nums text-[11px] font-bold"
                        style={{ color: boss.accent }}
                      >
                        {(selected
                          ? Number(hpInput) || boss.defaultHp
                          : bossHpById[boss.id] || boss.defaultHp
                        ).toLocaleString('pt-BR')}{' '}
                        HP
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{boss.title}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Vida editável do chefão selecionado */}
          <div className="space-y-2">
            <label
              htmlFor="start-boss-hp"
              className="block text-xs font-bold text-slate-200"
            >
              Vida (HP) do chefão
            </label>
            <input
              id="start-boss-hp"
              type="number"
              min={1}
              max={9999999}
              value={hpInput}
              onChange={(e) => setHpInput(e.target.value)}
              className="font-mono tabular-nums w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-base font-black text-white focus:border-amber-400 focus:outline-none"
            />
            <div className="grid grid-cols-5 gap-1.5">
              {[1000, 3000, 8000, 20000, 50000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setHpInput(String(val))}
                  className={`rounded-md py-1.5 text-[11px] font-bold tabular-nums ${
                    Number(hpInput) === val
                      ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/60'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {val / 1000}k
                </button>
              ))}
            </div>
          </div>

          {/* Regra editável de Likes */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-slate-200">
              Regra dos likes
            </span>
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="shrink-0">A cada</span>
              <input
                type="number"
                min={1}
                max={10000}
                value={likesPerPackInput}
                onChange={(e) => setLikesPerPackInput(e.target.value)}
                aria-label="Quantidade de likes"
                className="font-mono tabular-nums w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center font-bold text-white focus:border-emerald-400 focus:outline-none"
              />
              <span className="shrink-0">likes =</span>
              <input
                type="number"
                min={1}
                max={10000}
                value={likeDmgInput}
                onChange={(e) => setLikeDmgInput(e.target.value)}
                aria-label="Dano por pacote de likes"
                className="font-mono tabular-nums w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center font-bold text-white focus:border-emerald-400 focus:outline-none"
              />
              <span className="shrink-0">dano</span>
            </div>
          </div>

          {/* @usuario TikTok Live */}
          <div className="space-y-1.5">
            <label
              htmlFor="start-live-handle"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-200"
            >
              <Radio className="h-3.5 w-3.5 text-sky-400" />
              <span>@ da live no TikTok (opcional)</span>
            </label>
            <input
              id="start-live-handle"
              type="text"
              value={liveHandle}
              onChange={(e) => setLiveHandle(e.target.value)}
              placeholder="@usuario (sua live ou de alguém p/ testar)"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          {/* Opções rápidas ao iniciar */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setUseCamera((v) => !v)}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-bold ${
                useCamera
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50'
                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Câmera aberta</span>
            </button>
            <button
              type="button"
              onClick={() => setUseFullscreen((v) => !v)}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-bold ${
                useFullscreen
                  ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50'
                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Tela cheia</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-800/90 px-5 py-3.5">
          <button
            type="button"
            onClick={() => launch(false)}
            className="flex items-center justify-center gap-2 rounded-xl bg-amber-400 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-300"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{savedBattle ? 'Nova batalha' : 'Jogar'}</span>
          </button>
          <button
            type="button"
            onClick={() => launch(true)}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2.5 text-xs font-bold text-emerald-200 hover:bg-slate-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Simular</span>
          </button>
        </div>
      </div>
    </div>
  );
};
