import { HERO_TEMPLATES } from './constants';
import { isHero3DLoaded } from './hero3dRuntime';
import { SoundEngine } from './sound';
import { Hero, HeroId, HeroTemplate } from './types';

export type RaidSkillKind = 'basic' | 'skill1' | 'skill2' | 'ult';

export interface RaidAttackStep {
  kind: RaidSkillKind;
  skillName: string;
  dmg: number;
  isCrit: boolean;
  duration: number;
  triggered: boolean;
  impactDone: boolean;
  elapsed: number;
}

export type BossEliminationKind = 'claw_slash' | 'meteor_slam' | 'eye_beam';

export type BossId = 'senhor_b36' | 'glacius_rex' | 'mecha_vortex';

export interface BossPreset {
  id: BossId;
  name: string;
  title: string;
  defaultHp: number;
  accent: string;
  hpBarStart: string;
  hpBarEnd: string;
  persona: string;
}

export const BOSS_PRESETS: readonly BossPreset[] = [
  {
    id: 'senhor_b36',
    name: 'DRAGÃO RUBRO',
    title: 'Guardião das Chamas',
    defaultHp: 3000,
    accent: '#ef4444',
    hpBarStart: '#dc2626',
    hpBarEnd: '#f97316',
    persona: 'dragão de fogo ancião zoeiro, feroz e debochado; gelo só o refresca',
  },
  {
    id: 'glacius_rex',
    name: 'KONG FURIOSO',
    title: 'Colosso da Selva',
    defaultHp: 8000,
    accent: '#f97316',
    hpBarStart: '#b91c1c',
    hpBarEnd: '#f97316',
    persona: 'gorila gigante alpha feroz, zoeiro e convencido que bate no peito e esmaga tudo com o punho',
  },
  {
    id: 'mecha_vortex',
    name: 'MECHA VORTEX',
    title: 'Colosso Cibernético',
    defaultHp: 20000,
    accent: '#4ade80',
    hpBarStart: '#16a34a',
    hpBarEnd: '#4ade80',
    persona: 'colosso cibernético intimidador e calculista',
  },
];

export function getBossPreset(bossId: BossId): BossPreset {
  return BOSS_PRESETS.find((b) => b.id === bossId) || BOSS_PRESETS[0];
}

export interface QueuedGift {
  id: number;
  username: string;
  coins: number;
  giftLabel: string;
  source?: 'gift' | 'like';
  preferredHeroId?: HeroId;
  preferredSkill?: RaidSkillKind;
}

export type RaidEnterStyle = 'run' | 'jump' | 'dive' | 'sparkle';

export interface ActiveRaider {
  id: number;
  heroId: HeroId;
  heroName: string;
  username: string;
  giftLabel: string;
  source: 'gift' | 'like';
  totalCoins: number;
  dealtDamage: number;
  isBigCrit: boolean;
  x: number;
  y: number;
  homeX: number;
  facingSign: 1 | -1;
  phase: 'enter' | 'attack' | 'counter_wait' | 'die' | 'done';
  phaseTimer: number;
  alpha: number;
  hitFlash: number;
  plan: RaidAttackStep[];
  stepIndex: number;
  /** Compat object passed directly to drawHero3DIfEquipped so all real 3D GLBs & animations play! */
  heroRig: Hero;
  /** Custom visual helpers for hero-specific animations */
  jumpHeight: number;
  enterStyle: RaidEnterStyle;
  enterDuration: number;
  enterRotation: number;
  whipActive: boolean;
  whipProgress: number;
  /** Slot horizontal (0, 1 ou 2) para até 3 campeões lutando juntos sem sobreposição */
  laneSlot: number;
  /** Controla golpes extras dentro de combos realistas (ex: sequência de capoeira / soco+chute) */
  comboTicksDone: number;
}

export type BossAnimState =
  | 'idle'
  | 'hurt'
  | 'pulled'
  | 'knockback'
  | 'stunned'
  | 'frozen'
  | 'counter_attack'
  | 'taunt'
  | 'defeated';

export interface RaidBoss {
  id: BossId;
  name: string;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  homeX: number;
  animState: BossAnimState;
  stateTimer: number;
  hitFlash: number;
  stunTimer: number;
  freezeTimer: number;
  poisonTimer: number;
  shakeTimer: number;
  scaleX: number;
  scaleY: number;
  lastFinisher: string | null;
  respawnTimer: number;
  defeatsCount: number;
  likeDamagePendingHeal: number;
  likeRegenTimer: number;
  activeElimination: BossEliminationKind;
  mouthOpen: number;
  speaking: boolean;
  speechText: string | null;
  speechUser: string | null;
  speechTimer: number;
  counterTargetX?: number;
  counterTargetY?: number;
  counterDuration?: number;
}

export interface RaidProjectile {
  id: number;
  kind:
    | 'arrow'
    | 'stun_arrow'
    | 'dagger'
    | 'bullet'
    | 'plasma'
    | 'grenade'
    | 'bear'
    | 'water_blob'
    | 'water_balloon'
    | 'laser'
    | 'ice_boulder'
    | 'meteor_arrow';
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  elapsed: number;
  duration: number;
  arcHeight: number;
  color: string;
  size: number;
  rotation: number;
}

export interface RaidVfx {
  id: number;
  kind:
    | 'ring'
    | 'beam'
    | 'slash'
    | 'ice_burst'
    | 'poison_puddle'
    | 'solar_seal'
    | 'tidal_wave'
    | 'viatura'
    | 'drone_yellow'
    | 'drone_blue'
    | 'acid_jet'
    | 'taunt_wave'
    | 'pushup_aura'
    | 'explosion'
    | 'counter_claw'
    | 'counter_slam'
    | 'counter_beam'
    | 'sword_slash'
    | 'sword_slam'
    | 'capoeira_arc'
    | 'punch_impact'
    | 'heal_aura'
    | 'water_splash'
    | 'sparkle_burst'
    | 'death_puff';
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  color: string;
  life: number;
  maxLife: number;
  radius: number;
  scale?: number;
}

export interface FloatingDamage {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  subText?: string;
  color: string;
  fontSize: number;
  life: number;
  maxLife: number;
  isCrit?: boolean;
}

export interface RankEntry {
  displayName: string;
  total: number;
}

export interface RaidSettings {
  bossId: BossId;
  bossMaxHp: number;
  bossHpById: Record<BossId, number>;
  baselineRatio: number;
  showTop3: boolean;
  likesToDamage: boolean;
  likesPerPack: number;
  likePackDamage: number;
  likeRegenIntervalSec: number;
  lastLiveHandle: string;
}

export interface LiveRaidContext {
  width: number;
  height: number;
  time: number;
  baselineRatio: number;
  boss: RaidBoss;
  bossHpById: Record<BossId, number>;
  raiders: ActiveRaider[];
  spawnCooldown: number;
  queue: QueuedGift[];
  projectiles: RaidProjectile[];
  vfx: RaidVfx[];
  floatingTexts: FloatingDamage[];
  coinsBoard: Record<string, RankEntry>;
  likesBoard: Record<string, RankEntry>;
  likeRemainders: Record<string, number>;
  nextId: number;
  lastEliminationIdx: number;
  screenShakeTimer: number;
  screenShakeMag: number;
  defeatBanner: { finisher: string; bossName: string; timer: number } | null;
  pendingBossVoiceEvents?: Array<{ username: string; message: string; priority: 'event' }>;
  recentHeroIds: HeroId[];
  lastEnterStyle?: RaidEnterStyle;
  showTop3: boolean;
  likesToDamage: boolean;
  likesPerPack: number;
  likePackDamage: number;
  likeRegenIntervalSec: number;
  lastLiveHandle: string;
}

export interface SavedBattleState {
  bossId: BossId;
  bossHp: number;
  bossMaxHp: number;
  likeDamagePendingHeal: number;
  likeRegenTimer: number;
  defeatsCount: number;
  coinsBoard: Record<string, RankEntry>;
  likesBoard: Record<string, RankEntry>;
  likeRemainders: Record<string, number>;
  savedAt: number;
}

const STORAGE_KEY = 'b36_live_raid_v1';
const BATTLE_STORAGE_KEY = 'b36_live_raid_battle_v1';
const MAX_QUEUE_LENGTH = 80;
export const DEFAULT_BOSS_ID: BossId = 'senhor_b36';
export const DEFAULT_BOSS_HP = 3000;
export const LIKES_PER_DAMAGE_PACK = 50;
export const LIKE_PACK_DAMAGE = 5;
export const DEFAULT_LIKE_REGEN_SEC = 120;

export const ALL_RAID_HEROES: readonly HeroTemplate[] = HERO_TEMPLATES;

export function getHeroTemplate(heroId: HeroId): HeroTemplate {
  return HERO_TEMPLATES.find((h) => h.id === heroId) || HERO_TEMPLATES[0];
}

function defaultBossHpMap(): Record<BossId, number> {
  return {
    senhor_b36: 3000,
    glacius_rex: 8000,
    mecha_vortex: 20000,
  };
}

function sanitizeBossId(raw: unknown): BossId {
  if (raw === 'glacius_rex' || raw === 'mecha_vortex' || raw === 'senhor_b36') return raw;
  return DEFAULT_BOSS_ID;
}

export function loadRaidSettings(): RaidSettings {
  const defaults = defaultBossHpMap();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        bossId: DEFAULT_BOSS_ID,
        bossMaxHp: DEFAULT_BOSS_HP,
        bossHpById: defaults,
        baselineRatio: 0.58,
        showTop3: true,
        likesToDamage: true,
        likesPerPack: LIKES_PER_DAMAGE_PACK,
        likePackDamage: LIKE_PACK_DAMAGE,
        likeRegenIntervalSec: DEFAULT_LIKE_REGEN_SEC,
        lastLiveHandle: '',
      };
    }
    const parsed = JSON.parse(raw) as Partial<RaidSettings>;
    const bossId = sanitizeBossId(parsed.bossId);
    const savedMap: Partial<Record<BossId, number>> = parsed.bossHpById || {};
    const bossHpById: Record<BossId, number> = {
      senhor_b36: Math.max(1, Math.min(9_999_999, Math.round(Number(savedMap.senhor_b36) || defaults.senhor_b36))),
      glacius_rex: Math.max(1, Math.min(9_999_999, Math.round(Number(savedMap.glacius_rex) || defaults.glacius_rex))),
      mecha_vortex: Math.max(1, Math.min(9_999_999, Math.round(Number(savedMap.mecha_vortex) || defaults.mecha_vortex))),
    };
    const bossMaxHp = Math.max(
      1,
      Math.min(9_999_999, Math.round(Number(parsed.bossMaxHp) || bossHpById[bossId]))
    );
    bossHpById[bossId] = bossMaxHp;
    const baselineRatio = Math.max(0.36, Math.min(0.78, Number(parsed.baselineRatio) || 0.58));
    const likesPerPack = Math.max(1, Math.min(10000, Math.round(Number(parsed.likesPerPack) || LIKES_PER_DAMAGE_PACK)));
    const likePackDamage = Math.max(1, Math.min(10000, Math.round(Number(parsed.likePackDamage) || LIKE_PACK_DAMAGE)));
    const rawRegen = Number(parsed.likeRegenIntervalSec);
    const likeRegenIntervalSec = Number.isFinite(rawRegen) && rawRegen >= 0 ? Math.round(rawRegen) : DEFAULT_LIKE_REGEN_SEC;
    return {
      bossId,
      bossMaxHp,
      bossHpById,
      baselineRatio,
      showTop3: parsed.showTop3 !== false,
      likesToDamage: parsed.likesToDamage !== false,
      likesPerPack,
      likePackDamage,
      likeRegenIntervalSec,
      lastLiveHandle: typeof parsed.lastLiveHandle === 'string' ? parsed.lastLiveHandle.slice(0, 48) : '',
    };
  } catch {
    return {
      bossId: DEFAULT_BOSS_ID,
      bossMaxHp: DEFAULT_BOSS_HP,
      bossHpById: defaults,
      baselineRatio: 0.58,
      showTop3: true,
      likesToDamage: true,
      likesPerPack: LIKES_PER_DAMAGE_PACK,
      likePackDamage: LIKE_PACK_DAMAGE,
      likeRegenIntervalSec: DEFAULT_LIKE_REGEN_SEC,
      lastLiveHandle: '',
    };
  }
}

export function saveRaidSettings(ctx: LiveRaidContext): void {
  try {
    const data: RaidSettings = {
      bossId: ctx.boss.id,
      bossMaxHp: ctx.boss.maxHp,
      bossHpById: { ...ctx.bossHpById, [ctx.boss.id]: ctx.boss.maxHp },
      baselineRatio: ctx.baselineRatio,
      showTop3: ctx.showTop3,
      likesToDamage: ctx.likesToDamage,
      likesPerPack: ctx.likesPerPack,
      likePackDamage: ctx.likePackDamage,
      likeRegenIntervalSec: ctx.likeRegenIntervalSec,
      lastLiveHandle: ctx.lastLiveHandle,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedBattle(): SavedBattleState | null {
  try {
    const raw = localStorage.getItem(BATTLE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedBattleState>;
    const bossId = sanitizeBossId(parsed.bossId);
    const bossMaxHp = Math.max(1, Math.min(9_999_999, Math.round(Number(parsed.bossMaxHp) || 0)));
    const bossHp = Math.max(0, Math.min(bossMaxHp, Math.round(Number(parsed.bossHp) || 0)));
    if (bossMaxHp <= 0 || bossHp <= 0 || bossHp >= bossMaxHp) return null;
    const parseBoard = (rawBoard: unknown): Record<string, RankEntry> => {
      const out: Record<string, RankEntry> = {};
      if (rawBoard && typeof rawBoard === 'object') {
        for (const [k, v] of Object.entries(rawBoard)) {
          if (v && typeof v === 'object') {
            const entry = v as Partial<RankEntry>;
            const total = Math.max(0, Math.round(Number(entry.total) || 0));
            if (total > 0) {
              out[k] = {
                displayName: typeof entry.displayName === 'string' ? entry.displayName.slice(0, 24) : k,
                total,
              };
            }
          }
        }
      }
      return out;
    };
    const coinsBoard = parseBoard(parsed.coinsBoard);
    const likesBoard = parseBoard(parsed.likesBoard);
    const likeRemainders: Record<string, number> = {};
    if (parsed.likeRemainders && typeof parsed.likeRemainders === 'object') {
      for (const [k, v] of Object.entries(parsed.likeRemainders)) {
        likeRemainders[k] = Math.max(0, Math.floor(Number(v) || 0));
      }
    }
    return {
      bossId,
      bossHp,
      bossMaxHp,
      likeDamagePendingHeal: Math.max(0, Math.min(bossMaxHp, Math.round(Number(parsed.likeDamagePendingHeal) || 0))),
      likeRegenTimer: Math.max(0, Number(parsed.likeRegenTimer) || DEFAULT_LIKE_REGEN_SEC),
      defeatsCount: Math.max(0, Math.floor(Number(parsed.defeatsCount) || 0)),
      coinsBoard,
      likesBoard,
      likeRemainders,
      savedAt: Number(parsed.savedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

let lastBattleSaveAt = 0;

export function saveBattleState(ctx: LiveRaidContext, force = false): void {
  try {
    const b = ctx.boss;
    // Só mantém batalha salva quando o chefão está no meio da luta (dano aplicado e ainda vivo)
    if (b.hp <= 0 || b.hp >= b.maxHp) {
      localStorage.removeItem(BATTLE_STORAGE_KEY);
      lastBattleSaveAt = 0;
      return;
    }
    const now = Date.now();
    if (!force && now - lastBattleSaveAt < 1500) {
      return;
    }
    lastBattleSaveAt = now;
    const payload: SavedBattleState = {
      bossId: b.id,
      bossHp: Math.round(b.hp),
      bossMaxHp: Math.round(b.maxHp),
      likeDamagePendingHeal: Math.round(b.likeDamagePendingHeal),
      likeRegenTimer: b.likeRegenTimer,
      defeatsCount: b.defeatsCount,
      coinsBoard: ctx.coinsBoard,
      likesBoard: ctx.likesBoard,
      likeRemainders: ctx.likeRemainders,
      savedAt: Date.now(),
    };
    localStorage.setItem(BATTLE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedBattle(): void {
  try {
    localStorage.removeItem(BATTLE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function resumeSavedBattle(ctx: LiveRaidContext, saved: SavedBattleState): void {
  const preset = getBossPreset(saved.bossId);
  ctx.boss.id = preset.id;
  ctx.boss.name = preset.name;
  ctx.boss.maxHp = saved.bossMaxHp;
  ctx.boss.hp = Math.max(1, Math.min(saved.bossMaxHp, saved.bossHp));
  ctx.bossHpById[preset.id] = saved.bossMaxHp;
  ctx.boss.animState = 'idle';
  ctx.boss.respawnTimer = 0;
  ctx.boss.stunTimer = 0;
  ctx.boss.freezeTimer = 0;
  ctx.boss.poisonTimer = 0;
  ctx.boss.likeDamagePendingHeal = Math.max(0, Math.min(saved.bossMaxHp - ctx.boss.hp, saved.likeDamagePendingHeal));
  ctx.boss.likeRegenTimer =
    ctx.likeRegenIntervalSec > 0
      ? Math.max(1, Math.min(ctx.likeRegenIntervalSec, saved.likeRegenTimer || ctx.likeRegenIntervalSec))
      : 0;
  ctx.boss.defeatsCount = saved.defeatsCount;
  ctx.boss.x = ctx.boss.homeX;
  ctx.coinsBoard = { ...saved.coinsBoard };
  ctx.likesBoard = { ...saved.likesBoard };
  ctx.likeRemainders = { ...saved.likeRemainders };
  ctx.raiders = [];
  ctx.queue = [];
  ctx.projectiles = [];
  ctx.defeatBanner = null;
  saveRaidSettings(ctx);
  saveBattleState(ctx);
}

export function createHeroRigProxy(tpl: HeroTemplate, x: number, y: number): Hero {
  const emptySlot = (slotKey: 'weapon' | 'armor' | 'shield' | 'relic' | 'boots') => ({
    key: slotKey,
    level: 1,
    item: null,
  });
  return {
    id: tpl.id,
    name: tpl.name,
    role: tpl.role,
    lane: 1,
    unlocked: true,
    level: 50,
    x,
    y,
    homeX: x,
    hp: 100,
    maxHp: 100,
    atk: 10,
    armor: 0,
    mr: 0,
    moveSpeed: tpl.baseSpeed,
    attackRange: tpl.attackRange,
    attackInterval: tpl.attackInterval,
    attackRate: 1 / Math.max(0.2, tpl.attackInterval),
    atkSpeedMult: 1,
    critChance: 0,
    critDmg: 2,
    attackTimer: 0,
    mana: 0,
    maxMana: tpl.maxMana,
    manaRegen: 0,
    dead: false,
    deathOrder: null,
    hpRegenPerSec: 0,
    passiveLevel: 3,
    skill1Level: 3,
    skill2Level: 3,
    ultimateLevel: 3,
    skill1Cd: 0,
    skill1MaxCd: tpl.skill1Cooldown,
    skill2Cd: 0,
    skill2MaxCd: tpl.skill2Cooldown,
    ultimateCd: 0,
    ultimateMaxCd: tpl.ultimateCooldown,
    fortressTimer: 0,
    fortressDrPct: 0,
    basicStrikeTimer: 0,
    staffGestureTimer: 0,
    slamTimer: 0,
    invulnTimer: 0,
    chillTimer: 0,
    isMoving: false,
    facingSign: 1,
    slots: {
      weapon: emptySlot('weapon'),
      armor: emptySlot('armor'),
      shield: emptySlot('shield'),
      relic: emptySlot('relic'),
      boots: emptySlot('boots'),
    },
    bag: [],
    autoSoldCount: 0,
    hitFlash: 0,
    animPhase: 0,
    lastTargetX: x + 220,
    lastTargetY: y,
    aimAngle: 0,
  } as unknown as Hero;
}

export function createLiveRaidContext(width = 430, height = 760): LiveRaidContext {
  const settings = loadRaidSettings();
  const preset = getBossPreset(settings.bossId);
  const baseY = Math.round(height * settings.baselineRatio);
  const bossHomeX = Math.round(width * 0.85);
  return {
    width,
    height,
    time: 0,
    baselineRatio: settings.baselineRatio,
    boss: {
      id: preset.id,
      name: preset.name,
      hp: settings.bossMaxHp,
      maxHp: settings.bossMaxHp,
      x: bossHomeX,
      y: baseY,
      homeX: bossHomeX,
      animState: 'idle',
      stateTimer: 0,
      hitFlash: 0,
      stunTimer: 0,
      freezeTimer: 0,
      poisonTimer: 0,
      shakeTimer: 0,
      scaleX: 1,
      scaleY: 1,
      lastFinisher: null,
      respawnTimer: 0,
      defeatsCount: 0,
      likeDamagePendingHeal: 0,
      likeRegenTimer: settings.likeRegenIntervalSec || DEFAULT_LIKE_REGEN_SEC,
      activeElimination: 'claw_slash',
      mouthOpen: 0,
      speaking: false,
      speechText: null,
      speechUser: null,
      speechTimer: 0,
    },
    bossHpById: { ...settings.bossHpById },
    raiders: [],
    spawnCooldown: 0,
    queue: [],
    projectiles: [],
    vfx: [],
    floatingTexts: [],
    coinsBoard: {},
    likesBoard: {},
    likeRemainders: {},
    nextId: 1,
    lastEliminationIdx: -1,
    screenShakeTimer: 0,
    screenShakeMag: 0,
    defeatBanner: null,
    pendingBossVoiceEvents: [],
    recentHeroIds: [],
    showTop3: settings.showTop3,
    likesToDamage: settings.likesToDamage,
    likesPerPack: settings.likesPerPack,
    likePackDamage: settings.likePackDamage,
    likeRegenIntervalSec: settings.likeRegenIntervalSec,
    lastLiveHandle: settings.lastLiveHandle,
  };
}

export function syncRaidDimensions(ctx: LiveRaidContext, width: number, height: number): void {
  ctx.width = Math.max(240, width);
  ctx.height = Math.max(320, height);
  const baseY = ctx.height * ctx.baselineRatio;
  ctx.boss.homeX = ctx.width * 0.85;
  ctx.boss.y = baseY;
  if (ctx.boss.animState === 'idle' || ctx.boss.animState === 'taunt' || ctx.boss.animState === 'defeated') {
    ctx.boss.x = ctx.boss.homeX;
  }
  const laneRatios = [0.22, 0.34, 0.14];
  for (const r of ctx.raiders) {
    r.homeX = ctx.width * (laneRatios[r.laneSlot % laneRatios.length] ?? 0.22);
    r.y = baseY;
    r.heroRig.y = baseY;
  }
}

export function setBossMaxHp(ctx: LiveRaidContext, newMaxHp: number, resetCurrent = true): void {
  const safeHp = Math.max(1, Math.min(9_999_999, Math.round(Number(newMaxHp) || DEFAULT_BOSS_HP)));
  ctx.boss.maxHp = safeHp;
  ctx.bossHpById[ctx.boss.id] = safeHp;
  if (resetCurrent || ctx.boss.hp > safeHp || ctx.boss.hp <= 0) {
    ctx.boss.hp = safeHp;
    ctx.boss.animState = 'idle';
    ctx.boss.respawnTimer = 0;
    ctx.boss.stunTimer = 0;
    ctx.boss.freezeTimer = 0;
    ctx.boss.poisonTimer = 0;
    ctx.boss.likeDamagePendingHeal = 0;
    ctx.boss.likeRegenTimer = ctx.likeRegenIntervalSec || DEFAULT_LIKE_REGEN_SEC;
    ctx.boss.x = ctx.boss.homeX;
    ctx.defeatBanner = null;
  }
  saveRaidSettings(ctx);
  saveBattleState(ctx);
}

export function selectBoss(ctx: LiveRaidContext, bossId: BossId, customHp?: number): void {
  const preset = getBossPreset(bossId);
  const nextHp =
    customHp !== undefined
      ? Math.max(1, Math.min(9_999_999, Math.round(Number(customHp) || preset.defaultHp)))
      : ctx.bossHpById[bossId] || preset.defaultHp;
  ctx.boss.id = preset.id;
  ctx.boss.name = preset.name;
  ctx.bossHpById[preset.id] = nextHp;
  ctx.boss.maxHp = nextHp;
  ctx.boss.hp = nextHp;
  ctx.boss.animState = 'idle';
  ctx.boss.respawnTimer = 0;
  ctx.boss.stunTimer = 0;
  ctx.boss.freezeTimer = 0;
  ctx.boss.poisonTimer = 0;
  ctx.boss.likeDamagePendingHeal = 0;
  ctx.boss.likeRegenTimer = ctx.likeRegenIntervalSec || DEFAULT_LIKE_REGEN_SEC;
  ctx.boss.x = ctx.boss.homeX;
  ctx.defeatBanner = null;
  saveRaidSettings(ctx);
  clearSavedBattle();
}

export function setLikeDamageRule(ctx: LiveRaidContext, likesPerPack: number, likePackDamage: number): void {
  ctx.likesPerPack = Math.max(1, Math.min(10000, Math.round(Number(likesPerPack) || LIKES_PER_DAMAGE_PACK)));
  ctx.likePackDamage = Math.max(1, Math.min(10000, Math.round(Number(likePackDamage) || LIKE_PACK_DAMAGE)));
  saveRaidSettings(ctx);
}

export function setSavedLiveHandle(ctx: LiveRaidContext, handle: string): void {
  ctx.lastLiveHandle = handle.trim().replace(/^@+/, '').slice(0, 48);
  saveRaidSettings(ctx);
}

export function setLikeRegenInterval(ctx: LiveRaidContext, seconds: number): void {
  ctx.likeRegenIntervalSec = Math.max(0, Math.round(seconds));
  ctx.boss.likeRegenTimer = ctx.likeRegenIntervalSec;
  saveRaidSettings(ctx);
}

export function setBaselineRatio(ctx: LiveRaidContext, ratio: number): void {
  ctx.baselineRatio = Math.max(0.36, Math.min(0.78, ratio));
  syncRaidDimensions(ctx, ctx.width, ctx.height);
  saveRaidSettings(ctx);
}

export function resetRankings(ctx: LiveRaidContext): void {
  ctx.coinsBoard = {};
  ctx.likesBoard = {};
  saveBattleState(ctx);
}

export function getTopCoins(ctx: LiveRaidContext, limit = 3): RankEntry[] {
  return Object.values(ctx.coinsBoard)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

export function getTopLikes(ctx: LiveRaidContext, limit = 3): RankEntry[] {
  return Object.values(ctx.likesBoard)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

function getSkillTitle(tpl: HeroTemplate, kind: RaidSkillKind): string {
  // Junim ofensivo no modo Live Raid: Soco & Chute, Espadada Pesada e Lâmina da B36!
  if (tpl.id === 'henrique') {
    if (kind === 'skill1') return 'Soco & Chute';
    if (kind === 'skill2') return 'Espadada Pesada';
    if (kind === 'ult') return 'Lâmina da B36';
    return 'Soco Direto';
  }
  // Claudim (Capoeirista!): golpes de capoeira reais e fluidos
  if (tpl.id === 'thiago') {
    if (kind === 'skill1') return 'Sequência de Capoeira';
    if (kind === 'skill2') return 'Salto de Capoeira';
    if (kind === 'ult') return 'Chute Furacão B36';
    return 'Meia-Lua';
  }
  if (kind === 'skill1') return tpl.skill1Title;
  if (kind === 'skill2') return tpl.skill2Title;
  if (kind === 'ult') return tpl.ultimateTitle;
  return 'Ataque Básico';
}

function getStepDuration(heroId: HeroId, kind: RaidSkillKind, fast: boolean): number {
  const speedMult = fast ? 0.78 : 1;
  if (kind === 'basic') return Math.max(0.55, 0.78 * speedMult);
  if (heroId === 'thiago' && kind === 'skill1') return Math.max(1.25, 1.85 * speedMult);
  if (heroId === 'thiago' && kind === 'skill2') return Math.max(1.2, 1.75 * speedMult);
  if (heroId === 'thiago' && kind === 'ult') return Math.max(1.5, 2.25 * speedMult);
  if (heroId === 'henrique' && kind === 'skill1') return Math.max(1.15, 1.65 * speedMult);
  if (heroId === 'henrique' && kind === 'skill2') return Math.max(1.25, 1.8 * speedMult);
  if (heroId === 'henrique' && kind === 'ult') return Math.max(1.45, 2.15 * speedMult);
  if (heroId === 'mih' && kind === 'skill2') return Math.max(1.3, 1.9 * speedMult);
  if (heroId === 'mih' && kind === 'ult') return Math.max(1.45, 2.15 * speedMult);
  if (heroId === 'helena' && kind === 'ult') return Math.max(1.35, 2.0 * speedMult);
  if (kind === 'ult') return Math.max(1.35, 1.95 * speedMult);
  return Math.max(1.05, 1.55 * speedMult);
}

/**
 * Constroi um plano de ataque cuja SOMA DE DANO é matematicamente GARANTIDA === coins!
 * - 1 moeda: 1 habilidade aleatória (ou ataque básico) causando exatamente 1 de dano.
 * - 2–20 moedas: 1 a 3 habilidades combinadas (ou básico + habilidade) somando exatamente coins.
 * - 21–100 moedas: combo com básico + Habilidade 1 + Habilidade 2 + Ultimate.
 * - 101+ moedas: ativa CRÍTICO para terminar rápido mantendo a soma EXATA === coins!
 */
export function buildExactCoinAttackPlan(
  tpl: HeroTemplate,
  coins: number,
  preferredSkill?: RaidSkillKind,
  fastMode = false
): { plan: RaidAttackStep[]; isBigCrit: boolean } {
  const total = Math.max(1, Math.round(coins));
  const allSkills: RaidSkillKind[] = ['skill1', 'skill2', 'ult'];
  const shuffleSkills = (): RaidSkillKind[] => {
    const arr = [...allSkills];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const makeStep = (kind: RaidSkillKind, dmg: number, isCrit = false): RaidAttackStep => ({
    kind,
    skillName: getSkillTitle(tpl, kind),
    dmg,
    isCrit,
    duration: getStepDuration(tpl.id, kind, fastMode),
    triggered: false,
    impactDone: false,
    elapsed: 0,
  });

  // 1 moeda (ex: Rosa): 1 único golpe ou habilidade aleatória causando 1 de dano exato
  if (total === 1) {
    const pool: RaidSkillKind[] = ['skill1', 'skill2', 'ult', 'basic'];
    const picked = preferredSkill || pool[Math.floor(Math.random() * pool.length)];
    return { plan: [makeStep(picked, 1, false)], isBigCrit: false };
  }

  // 2–5 moedas: 1 habilidade aleatória ou 2 golpes curtos
  if (total <= 5) {
    const skills = shuffleSkills();
    if (preferredSkill || total === 2 || Math.random() < 0.45) {
      const chosen = preferredSkill || skills[0];
      return { plan: [makeStep(chosen, total, false)], isBigCrit: false };
    }
    const first = Math.max(1, Math.floor(total * 0.4));
    const second = total - first;
    return {
      plan: [makeStep(skills[0], first, false), makeStep(skills[1], second, false)],
      isBigCrit: false,
    };
  }

  // 6–20 moedas: 2 habilidades (ex: Helena joga Flecha de Stun + Julgamento Celestial = 10!)
  if (total <= 20) {
    const skills = shuffleSkills();
    const sA = preferredSkill || skills[0];
    const sB = skills.find((s) => s !== sA) || 'ult';
    const dA = Math.max(1, Math.floor(total * 0.4));
    const dB = total - dA;
    if (total >= 12 && Math.random() < 0.5) {
      const basicDmg = 1;
      const midDmg = Math.max(1, Math.floor((total - basicDmg) * 0.42));
      const finDmg = total - basicDmg - midDmg;
      return {
        plan: [makeStep('basic', basicDmg), makeStep(sA, midDmg), makeStep(sB, finDmg)],
        isBigCrit: false,
      };
    }
    return {
      plan: [makeStep(sA, dA), makeStep(sB, dB)],
      isBigCrit: false,
    };
  }

  // 21–100 moedas: distribui entre ataque básico + 3 habilidades + ultimate
  if (total <= 100) {
    const isBig = total >= 60;
    const sequence: RaidSkillKind[] = ['basic', 'basic', 'skill1', 'skill2', 'ult'];
    const weights = [0.06, 0.06, 0.2, 0.26, 0.42];
    const plan: RaidAttackStep[] = [];
    let remaining = total;
    for (let i = 0; i < sequence.length; i++) {
      const isLast = i === sequence.length - 1;
      const raw = isLast ? remaining : Math.max(1, Math.round(total * weights[i]));
      const dmg = Math.min(remaining - (sequence.length - 1 - i), raw);
      remaining -= dmg;
      plan.push(makeStep(sequence[i], dmg, isBig && sequence[i] === 'ult'));
    }
    return { plan, isBigCrit: isBig };
  }

  // 101+ moedas (presente gigante!): ativa CRÍTICO para ser rápido e épico, mantendo soma EXATA === total!
  const sequence: RaidSkillKind[] = [
    'basic',
    'basic',
    'basic',
    'skill1',
    'basic',
    'basic',
    'skill2',
    'ult',
  ];
  const weights = [0.04, 0.05, 0.06, 0.16, 0.05, 0.06, 0.22, 0.36];
  const plan: RaidAttackStep[] = [];
  let remaining = total;
  for (let i = 0; i < sequence.length; i++) {
    const isLast = i === sequence.length - 1;
    const raw = isLast ? remaining : Math.max(1, Math.round(total * weights[i]));
    const minReserve = sequence.length - 1 - i;
    const dmg = Math.max(1, Math.min(remaining - minReserve, raw));
    remaining -= dmg;
    const isCrit = sequence[i] !== 'basic' || i % 2 === 1;
    plan.push(makeStep(sequence[i], dmg, isCrit));
  }
  return { plan, isBigCrit: true };
}

export function enqueueGiftRaid(
  ctx: LiveRaidContext,
  username: string,
  coins: number,
  giftLabel = 'Presente',
  opts?: { heroId?: HeroId; skill?: RaidSkillKind; source?: 'gift' | 'like' }
): void {
  const safeCoins = Math.max(1, Math.round(Number(coins) || 1));
  const cleanUser = (username || 'Espectador').replace(/\s+/g, ' ').trim().slice(0, 22) || 'Espectador';
  const source = opts?.source || 'gift';
  if (source === 'gift') {
    const key = cleanUser.toLowerCase();
    const prev = ctx.coinsBoard[key] || { displayName: cleanUser, total: 0 };
    prev.displayName = cleanUser;
    prev.total += safeCoins;
    ctx.coinsBoard[key] = prev;
  }
  if (ctx.queue.length >= MAX_QUEUE_LENGTH) {
    const tail = ctx.queue[ctx.queue.length - 1];
    if (tail && tail.source === source && tail.username.toLowerCase() === cleanUser.toLowerCase()) {
      tail.coins += safeCoins;
      return;
    }
    ctx.queue.shift();
  }
  ctx.queue.push({
    id: ctx.nextId++,
    username: cleanUser,
    coins: safeCoins,
    giftLabel,
    source,
    preferredHeroId: opts?.heroId,
    preferredSkill: opts?.skill,
  });
}

export function registerRaidLike(ctx: LiveRaidContext, username: string, count = 1): void {
  const cleanUser = (username || 'Espectador').replace(/\s+/g, ' ').trim().slice(0, 22) || 'Espectador';
  const key = cleanUser.toLowerCase();
  const safeCount = Math.max(1, Math.min(500, Math.floor(count || 1)));
  // Sempre contabiliza no ranking de likes
  const prevRank = ctx.likesBoard[key] || { displayName: cleanUser, total: 0 };
  prevRank.displayName = cleanUser;
  prevRank.total += safeCount;
  ctx.likesBoard[key] = prevRank;

  if (!ctx.likesToDamage) return;
  const threshold = Math.max(1, ctx.likesPerPack);
  const dmgPerPack = Math.max(1, ctx.likePackDamage);
  const prev = ctx.likeRemainders[key] || 0;
  const total = prev + safeCount;
  const packs = Math.floor(total / threshold);
  ctx.likeRemainders[key] = total % threshold;
  if (packs > 0) {
    enqueueGiftRaid(ctx, cleanUser, packs * dmgPerPack, `${packs * threshold} likes`, {
      source: 'like',
    });
  }
}

function addDamageText(
  ctx: LiveRaidContext,
  x: number,
  y: number,
  dmg: number,
  opts?: { isCrit?: boolean; skillName?: string; color?: string }
): void {
  const isCrit = Boolean(opts?.isCrit);
  ctx.floatingTexts.push({
    id: ctx.nextId++,
    x: x + (Math.random() - 0.5) * 44,
    y,
    vx: (Math.random() - 0.5) * 34,
    vy: isCrit ? -88 : -62,
    text: isCrit ? `-${dmg.toLocaleString('pt-BR')}!` : `-${dmg.toLocaleString('pt-BR')}`,
    subText: isCrit ? 'CRÍTICO' : opts?.skillName,
    color: isCrit ? '#fde047' : opts?.color || '#ffffff',
    fontSize: isCrit ? 34 : dmg >= 10 ? 28 : 24,
    life: isCrit ? 1.25 : 0.95,
    maxLife: isCrit ? 1.25 : 0.95,
    isCrit,
  });
}

function applyDamageToBoss(
  ctx: LiveRaidContext,
  dmg: number,
  raider: ActiveRaider,
  step: RaidAttackStep
): void {
  const boss = ctx.boss;
  const safeDmg = Math.max(1, Math.round(dmg));
  raider.dealtDamage += safeDmg;

  if (boss.hp > 0) {
    const actualLoss = Math.min(boss.hp, safeDmg);
    boss.hp = Math.max(0, boss.hp - safeDmg);
    if (raider.source === 'like') {
      boss.likeDamagePendingHeal += actualLoss;
    }
  }

  boss.hitFlash = 0.22;
  boss.shakeTimer = step.isCrit ? 0.28 : 0.16;
  if (step.isCrit) {
    ctx.screenShakeTimer = Math.max(ctx.screenShakeTimer, 0.22);
    ctx.screenShakeMag = Math.max(ctx.screenShakeMag, 7.5);
  } else {
    ctx.screenShakeTimer = Math.max(ctx.screenShakeTimer, 0.1);
    ctx.screenShakeMag = Math.max(ctx.screenShakeMag, 3.2);
  }

  addDamageText(ctx, boss.x, boss.y - 118, safeDmg, {
    isCrit: step.isCrit,
    skillName: step.kind === 'basic' ? undefined : step.skillName,
    color: step.kind === 'ult' ? '#fb923c' : '#f8fafc',
  });

  if (step.isCrit) {
    SoundEngine.heavyKick();
  } else {
    SoundEngine.hit();
  }

  if (boss.hp <= 0 && boss.animState !== 'defeated') {
    boss.animState = 'defeated';
    boss.respawnTimer = 4.2;
    boss.lastFinisher = raider.username;
    boss.defeatsCount += 1;
    ctx.defeatBanner = {
      finisher: raider.username,
      bossName: boss.name,
      timer: 4.0,
    };
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'explosion',
      x: boss.x,
      y: boss.y - 68,
      color: '#facc15',
      life: 0.9,
      maxLife: 0.9,
      radius: 135,
    });
    ctx.screenShakeTimer = 0.48;
    ctx.screenShakeMag = 11;
    SoundEngine.upgrade();
    ctx.pendingBossVoiceEvents = ctx.pendingBossVoiceEvents || [];
    ctx.pendingBossVoiceEvents.push({
      username: raider.username,
      message: `Me derrotou com um golpe final épico!`,
      priority: 'event',
    });
    saveBattleState(ctx, true);
    return;
  }
  saveBattleState(ctx, false);
}

const RANDOM_3D_HERO_IDS: readonly HeroId[] = [
  'mih',
  'platini',
  'bruna',
  'thiago',
  'henrique',
  'helena',
  'wilhinha',
];

function pickRandom3DHeroTemplate(ctx: LiveRaidContext): HeroTemplate {
  const ready = RANDOM_3D_HERO_IDS.filter((id) => isHero3DLoaded(id));
  const basePool = ready.length > 0 ? ready : RANDOM_3D_HERO_IDS;
  // Evita repetir os 2 últimos personagens sorteados (nunca vem 2 ou 3 iguais em sequência!)
  const blocked = new Set<HeroId>(ctx.recentHeroIds.slice(-2));
  const noRecent = basePool.filter((id) => !blocked.has(id));
  const onScreen = new Set<HeroId>(ctx.raiders.map((r) => r.heroId));
  const uniqueOnScreen = noRecent.filter((id) => !onScreen.has(id));
  const pool =
    uniqueOnScreen.length > 0
      ? uniqueOnScreen
      : noRecent.length > 0
        ? noRecent
        : basePool;
  const pickedId = pool[Math.floor(Math.random() * pool.length)];
  return getHeroTemplate(pickedId);
}

function spawnRaiderFromGift(ctx: LiveRaidContext, gift: QueuedGift): void {
  const tpl = gift.preferredHeroId
    ? getHeroTemplate(gift.preferredHeroId)
    : pickRandom3DHeroTemplate(ctx);
  ctx.recentHeroIds = [...ctx.recentHeroIds.slice(-3), tpl.id];
  const baseY = ctx.height * ctx.baselineRatio;
  const usedSlots = new Set(ctx.raiders.map((r) => r.laneSlot));
  const laneSlot = [0, 1, 2].find((s) => !usedSlots.has(s)) ?? 0;
  const laneRatios = [0.22, 0.34, 0.14];
  const homeX = ctx.width * laneRatios[laneSlot];
  const fastMode = ctx.queue.length >= 4;
  const { plan, isBigCrit } = buildExactCoinAttackPlan(tpl, gift.coins, gift.preferredSkill, fastMode);
  const enterStyles: RaidEnterStyle[] = ['run', 'jump', 'dive', 'sparkle'];
  const styleCandidates = enterStyles.filter((s) => s !== ctx.lastEnterStyle);
  const enterStyle = styleCandidates[Math.floor(Math.random() * styleCandidates.length)];
  ctx.lastEnterStyle = enterStyle;

  const enterDuration =
    enterStyle === 'sparkle'
      ? fastMode
        ? 0.62
        : 0.85
      : enterStyle === 'dive'
        ? fastMode
          ? 0.72
          : 0.96
        : enterStyle === 'jump'
          ? fastMode
            ? 0.76
            : 1.02
          : fastMode
            ? 0.78
            : 1.08;

  const startX = enterStyle === 'sparkle' ? homeX : enterStyle === 'dive' ? -84 : -68;
  const startJump = enterStyle === 'dive' ? 148 : 0;
  const rig = createHeroRigProxy(tpl, startX, baseY);
  rig.isMoving = enterStyle === 'run';
  rig.facingSign = 1;
  rig.jumpArc = startJump;

  if (enterStyle === 'dive') {
    if (tpl.id === 'mih') {
      rig.mihAnimOverride = 'mergulhar';
      rig.mihAnimOverrideTimer = enterDuration;
    } else if (tpl.id === 'thiago') {
      rig.claudimAerialKick = true;
    }
  } else if (enterStyle === 'sparkle') {
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'sparkle_burst',
      x: homeX,
      y: baseY - 48,
      color: '#fde047',
      life: 0.78,
      maxLife: 0.78,
      radius: 74,
    });
  }

  ctx.raiders.push({
    id: ctx.nextId++,
    heroId: tpl.id,
    heroName: tpl.name,
    username: gift.username,
    giftLabel: gift.giftLabel,
    source: gift.source || 'gift',
    totalCoins: gift.coins,
    dealtDamage: 0,
    isBigCrit,
    x: startX,
    y: baseY,
    homeX,
    facingSign: 1,
    phase: 'enter',
    phaseTimer: enterDuration,
    alpha: enterStyle === 'sparkle' ? 0.15 : 1,
    hitFlash: 0,
    plan,
    stepIndex: 0,
    heroRig: rig,
    jumpHeight: startJump,
    enterStyle,
    enterDuration,
    enterRotation: enterStyle === 'dive' ? 0.52 : 0,
    whipActive: false,
    whipProgress: 0,
    laneSlot,
    comboTicksDone: 0,
  });
}

function triggerHeroSkillVisuals(ctx: LiveRaidContext, raider: ActiveRaider, step: RaidAttackStep): void {
  const boss = ctx.boss;
  const rig = raider.heroRig;
  const bx = boss.x;
  const by = boss.y;
  const rx = raider.x;
  const ry = raider.y;
  const hid = raider.heroId;
  const k = step.kind;

  // Reset transient timers on rig proxy
  rig.basicStrikeTimer = 0;
  rig.staffGestureTimer = 0;
  rig.slamTimer = 0;
  rig.fortressTimer = 0;

  if (k === 'basic') {
    rig.basicStrikeTimer = 0.28;
    if (hid === 'helena') {
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'arrow',
        x: rx + 26,
        y: ry - 52,
        startX: rx + 26,
        startY: ry - 52,
        targetX: bx - 10,
        targetY: by - 58,
        elapsed: 0,
        duration: Math.max(0.14, step.duration * 0.55),
        arcHeight: 16,
        color: '#fde047',
        size: 16,
        rotation: 0,
      });
      SoundEngine.arrow();
    } else if (hid === 'platini' || hid === 'mih') {
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'bullet',
        x: rx + 26,
        y: ry - 52,
        startX: rx + 26,
        startY: ry - 52,
        targetX: bx - 10,
        targetY: by - 62,
        elapsed: 0,
        duration: Math.max(0.12, step.duration * 0.45),
        arcHeight: 0,
        color: hid === 'platini' ? '#34d399' : '#e879f9',
        size: 9,
        rotation: 0,
      });
      SoundEngine.arrow();
    } else if (hid === 'wilhinha') {
      rig.wilhinhaShotTimer = 0.34;
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'water_blob',
        x: rx + 28,
        y: ry - 52,
        startX: rx + 28,
        startY: ry - 52,
        targetX: bx - 10,
        targetY: by - 58,
        elapsed: 0,
        duration: Math.max(0.18, step.duration * 0.48),
        arcHeight: 10,
        color: '#22d3ee',
        size: 13,
        rotation: 0,
      });
      SoundEngine.arrow();
    } else if (hid === 'clesia') {
      rig.staffGestureTimer = 0.25;
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'laser',
        x: rx + 24,
        y: ry - 58,
        startX: rx + 24,
        startY: ry - 58,
        targetX: bx - 6,
        targetY: by - 64,
        elapsed: 0,
        duration: Math.max(0.15, step.duration * 0.5),
        arcHeight: 0,
        color: '#fde68a',
        size: 10,
        rotation: 0,
      });
    } else {
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'slash',
        x: bx - 18,
        y: by - 62,
        color: hid === 'bruna' ? '#f43f5e' : hid === 'thiago' ? '#fb923c' : '#38bdf8',
        life: 0.26,
        maxLife: 0.26,
        radius: 48,
      });
    }
    return;
  }

  // HABILIDADES ESPECIAIS E ULTIMATES POR CAMPEÃO
  if (hid === 'mih') {
    if (k === 'skill1') {
      // Arremesso de beisebol da Granada Criogênica 3D real!
      rig.mihAnimOverride = 'arremesso_beisebol';
      rig.mihAnimOverrideTimer = step.duration;
      SoundEngine.cryoGrenadeThrow();
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'grenade',
        x: rx + 18,
        y: ry - 56,
        startX: rx + 18,
        startY: ry - 56,
        targetX: bx,
        targetY: by - 46,
        elapsed: 0,
        duration: step.duration * 0.52,
        arcHeight: 104,
        color: '#38bdf8',
        size: 15,
        rotation: 0,
      });
    } else if (k === 'skill2') {
      // Chicote & Chute: puxa o chefão e dá voadora jogando de volta pro canto!
      rig.mihActionState = {
        phase: 'pull',
        timer: step.duration,
        targetEnemyId: -1,
        targetStartX: bx,
        targetStartY: by,
        dmg: step.dmg,
        s2Lvl: 3,
        kickStyle: 'chute_frontal_02',
        whipFired: true,
        whipCcHitDone: false,
      };
      rig.mihAnimOverride = 'whip';
      rig.mihAnimOverrideTimer = step.duration;
      raider.whipActive = true;
      raider.whipProgress = 0;
      boss.animState = 'pulled';
      boss.stateTimer = step.duration * 0.55;
      SoundEngine.whipCrack();
    } else {
      // Código Zero: Viatura com mergulho tático!
      rig.mihAnimOverride = 'mergulhar';
      rig.mihAnimOverrideTimer = step.duration * 0.85;
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'viatura',
        x: -110,
        y: by,
        targetX: ctx.width + 130,
        color: '#38bdf8',
        life: step.duration,
        maxLife: step.duration,
        radius: 72,
      });
      SoundEngine.siren();
    }
    return;
  }

  if (hid === 'helena') {
    rig.channelType = k === 'skill2' ? 'stun' : 'rain';
    if (k === 'skill1') {
      for (let i = 0; i < 4; i++) {
        ctx.projectiles.push({
          id: ctx.nextId++,
          kind: 'arrow',
          x: rx + 26 - i * 16,
          y: ry - 56 + (i - 1.5) * 8,
          startX: rx + 26,
          startY: ry - 56 + (i - 1.5) * 8,
          targetX: bx - 8,
          targetY: by - 58 + (i - 1.5) * 14,
          elapsed: -i * 0.08,
          duration: 0.28,
          arcHeight: 14,
          color: '#fde047',
          size: 18,
          rotation: 0,
        });
      }
      SoundEngine.arrow();
    } else if (k === 'skill2') {
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'stun_arrow',
        x: rx + 28,
        y: ry - 58,
        startX: rx + 28,
        startY: ry - 58,
        targetX: bx - 8,
        targetY: by - 64,
        elapsed: 0,
        duration: step.duration * 0.45,
        arcHeight: 24,
        color: '#fbbf24',
        size: 26,
        rotation: 0,
      });
      SoundEngine.arrow();
    } else {
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'solar_seal',
        x: bx,
        y: Math.max(82, by - 220),
        color: '#fde047',
        life: step.duration,
        maxLife: step.duration,
        radius: 68,
      });
      for (let i = 0; i < 6; i++) {
        ctx.projectiles.push({
          id: ctx.nextId++,
          kind: 'meteor_arrow',
          x: bx + (i - 2.5) * 24,
          y: Math.max(60, by - 260),
          startX: bx + (i - 2.5) * 28,
          startY: Math.max(50, by - 260),
          targetX: bx + (i - 2.5) * 14,
          targetY: by - 20,
          elapsed: -i * 0.09,
          duration: 0.34,
          arcHeight: 0,
          color: '#f97316',
          size: 22,
          rotation: 0,
        });
      }
    }
    return;
  }

  if (hid === 'henrique') {
    rig.slamTimer = step.duration;
    if (k === 'skill1') {
      // Soco & Chute: aproxima do chefão e dá soco forte + chute subindo
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'punch_impact',
        x: bx - 32,
        y: by - 66,
        color: '#38bdf8',
        life: 0.42,
        maxLife: 0.42,
        radius: 56,
      });
      SoundEngine.hit();
    } else if (k === 'skill2') {
      // Espadada Pesada: corte brilhante de espada larga bem colado no chefão
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'sword_slash',
        x: bx - 20,
        y: by - 72,
        color: '#facc15',
        life: step.duration * 0.72,
        maxLife: step.duration * 0.72,
        radius: 96,
      });
      SoundEngine.heavyKick();
    } else {
      // Lâmina da B36: salto alto cravando uma espada dourada gigante no chefão
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'sword_slam',
        x: bx - 10,
        y: by - 12,
        color: '#fde047',
        life: Math.max(1.35, step.duration * 1.15),
        maxLife: Math.max(1.35, step.duration * 1.15),
        radius: 152,
      });
      SoundEngine.ultimate();
    }
    return;
  }

  if (hid === 'bruna') {
    if (k === 'skill1') {
      rig.brunaThrowState = {
        elapsed: 0,
        windupDur: Math.max(0.28, step.duration * 0.48),
        released: false,
        targetEnemyId: null,
        fallbackX: bx - 8,
        fallbackY: by - 64,
        s1Lvl: 3,
      };
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'dagger',
        x: rx + 24,
        y: ry - 52,
        startX: rx + 24,
        startY: ry - 52,
        targetX: bx - 8,
        targetY: by - 64,
        elapsed: 0,
        duration: step.duration * 0.35,
        arcHeight: 10,
        color: '#fb7185',
        size: 18,
        rotation: 0,
      });
    } else {
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: k === 'ult' ? 'explosion' : 'slash',
        x: bx - 14,
        y: by - 62,
        color: k === 'ult' ? '#e11d48' : '#f43f5e',
        life: step.duration * 0.72,
        maxLife: step.duration * 0.72,
        radius: k === 'ult' ? 110 : 72,
      });
    }
    return;
  }

  if (hid === 'thiago') {
    // Claudim (Capoeirista!): aciona animações reais de chute/flip 3D no esqueleto!
    rig.slamTimer = step.duration;
    if (k === 'skill1') {
      rig.claudimCombo = true;
      rig.claudimAerialKick = false;
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'capoeira_arc',
        x: bx - 24,
        y: by - 58,
        color: '#fb923c',
        life: 0.45,
        maxLife: 0.45,
        radius: 66,
      });
      SoundEngine.hit();
    } else if (k === 'skill2') {
      // Salto de Capoeira: mortal real 3D ('flip') caindo em cima do chefão!
      rig.claudimAerialKick = true;
      rig.claudimCombo = false;
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'capoeira_arc',
        x: bx - 12,
        y: by - 88,
        color: '#fde047',
        life: step.duration * 0.65,
        maxLife: step.duration * 0.65,
        radius: 82,
      });
      SoundEngine.heavyKick();
    } else {
      // Chute Furacão B36: sequência de chutes giratórios jogando o chefão longe!
      rig.claudimCombo = true;
      rig.claudimAerialKick = false;
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'capoeira_arc',
        x: bx - 18,
        y: by - 68,
        color: '#f97316',
        life: step.duration * 0.72,
        maxLife: step.duration * 0.72,
        radius: 96,
      });
      SoundEngine.ultimate();
    }
    return;
  }

  if (hid === 'clesia') {
    rig.staffGestureTimer = step.duration;
    if (k === 'skill1') {
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'beam',
        x: bx,
        y: by - 8,
        color: '#fef08a',
        life: step.duration * 0.85,
        maxLife: step.duration * 0.85,
        radius: 42,
      });
    } else if (k === 'skill2') {
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'bear',
        x: rx + 24,
        y: ry - 54,
        startX: rx + 24,
        startY: ry - 54,
        targetX: bx,
        targetY: by - 40,
        elapsed: 0,
        duration: step.duration * 0.45,
        arcHeight: 110,
        color: '#f9a8d4',
        size: 18,
        rotation: 0,
      });
    } else {
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'ice_boulder',
        x: bx,
        y: Math.max(40, by - 250),
        startX: bx,
        startY: Math.max(40, by - 250),
        targetX: bx,
        targetY: by - 30,
        elapsed: 0,
        duration: step.duration * 0.45,
        arcHeight: 0,
        color: '#7dd3fc',
        size: 46,
        rotation: 0,
      });
    }
    return;
  }

  if (hid === 'platini') {
    if (k === 'skill1') {
      // Saque Rápido: troca do rifle para a pistola e dispara 6 tiros mágicos rápidos!
      rig.platiniPose = 'pistol_aim';
      rig.platiniRapidState = {
        phase: 'firing',
        shotsRemaining: 6,
        shotTimer: step.duration,
        targetEnemyId: null,
        dmgPerShot: 0,
        s1Lvl: 3,
      };
      rig.platiniRecoilTimer = 0.25;
      for (let i = 0; i < 6; i++) {
        ctx.projectiles.push({
          id: ctx.nextId++,
          kind: 'plasma',
          x: rx + 26,
          y: ry - 54,
          startX: rx + 26,
          startY: ry - 54,
          targetX: bx - 10,
          targetY: by - 64 + (Math.random() - 0.5) * 38,
          elapsed: -i * 0.08,
          duration: 0.22,
          arcHeight: 0,
          color: '#34d399',
          size: 12,
          rotation: 0,
        });
      }
      SoundEngine.pistolShot();
    } else if (k === 'skill2') {
      // Cruza os braços e invoca o Drone Laser Amarelo oficial (drone_s2.png)!
      const castDur = Math.min(0.95, step.duration * 0.55);
      rig.platiniCastState = {
        which: 1,
        timer: castDur,
        maxTimer: castDur,
      };
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'drone_yellow',
        x: rx + 64,
        y: Math.max(92, ry - 155),
        targetX: bx - 22,
        targetY: by - 88,
        color: '#facc15',
        life: Math.max(2.2, step.duration * 1.45),
        maxLife: Math.max(2.2, step.duration * 1.45),
        radius: 38,
      });
      SoundEngine.upgrade();
    } else {
      // Cruza os braços e invoca o grande Drone Azul de Assalto oficial (drone_ult.png)!
      const castDur = Math.min(1.05, step.duration * 0.5);
      rig.platiniCastState = {
        which: 2,
        timer: castDur,
        maxTimer: castDur,
      };
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'drone_blue',
        x: -70,
        y: Math.max(88, ry - 178),
        targetX: bx - 26,
        targetY: by - 94,
        color: '#38bdf8',
        life: Math.max(2.8, step.duration * 1.55),
        maxLife: Math.max(2.8, step.duration * 1.55),
        radius: 62,
      });
      SoundEngine.ultimate();
    }
    return;
  }

  if (hid === 'wilhinha') {
    if (k === 'skill1') {
      // Pose de arremessador de beisebol lançando a Bexiga d'Água Venenosa!
      rig.wilhinhaCastTimer = Math.max(0.95, step.duration * 0.72);
      ctx.projectiles.push({
        id: ctx.nextId++,
        kind: 'water_balloon',
        x: rx + 24,
        y: ry - 58,
        startX: rx + 24,
        startY: ry - 58,
        targetX: bx - 12,
        targetY: by - 64,
        elapsed: 0,
        duration: step.duration * 0.56,
        arcHeight: 118,
        color: '#22d3ee',
        size: 19,
        rotation: 0,
      });
      SoundEngine.cryoGrenadeThrow();
    } else if (k === 'skill2') {
      // Jato Corrosivo direto da pistola de água 3D!
      rig.wilhinhaShotTimer = step.duration;
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'acid_jet',
        x: rx + 34,
        y: ry - 54,
        targetX: bx - 10,
        targetY: by - 66,
        color: '#84cc16',
        life: step.duration * 0.88,
        maxLife: step.duration * 0.88,
        radius: 26,
      });
      SoundEngine.whipCrack();
    } else {
      // Dilúvio Tóxico: onda gigante varrendo o chefão!
      rig.wilhinhaShotTimer = step.duration * 0.7;
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'tidal_wave',
        x: rx,
        y: by,
        targetX: bx + 20,
        color: '#22c55e',
        life: step.duration * 0.92,
        maxLife: step.duration * 0.92,
        radius: 96,
      });
      SoundEngine.ultimate();
    }
  }
}

function triggerImpactSideEffects(ctx: LiveRaidContext, raider: ActiveRaider, step: RaidAttackStep): void {
  const boss = ctx.boss;
  const bx = boss.x;
  const by = boss.y;

  if (raider.heroId === 'mih' && step.kind === 'skill1') {
    const wasChilled = boss.freezeTimer > 0.05;
    boss.freezeTimer = Math.max(boss.freezeTimer, 1.6);
    if (!wasChilled) {
      ctx.pendingBossVoiceEvents = ctx.pendingBossVoiceEvents || [];
      ctx.pendingBossVoiceEvents.push({
        username: raider.username,
        message: 'A Mih tentou te congelar com gelo, mas você é um dragão de fogo!',
        priority: 'event',
      });
    }
    SoundEngine.cryoExplosion();
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'ice_burst',
      x: bx,
      y: by - 38,
      color: '#e0f2fe',
      life: 0.55,
      maxLife: 0.55,
      radius: 82,
    });
  } else if (raider.heroId === 'mih' && step.kind === 'skill2') {
    boss.animState = 'knockback';
    boss.stateTimer = 0.55;
    raider.whipActive = false;
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'explosion',
      x: bx,
      y: by - 62,
      color: '#e879f9',
      life: 0.4,
      maxLife: 0.4,
      radius: 78,
    });
  } else if (raider.heroId === 'mih' && step.kind === 'ult') {
    const wasChilled = boss.freezeTimer > 0.05;
    boss.animState = 'knockback';
    boss.stateTimer = 0.65;
    boss.freezeTimer = Math.max(boss.freezeTimer, 1.3);
    if (!wasChilled) {
      ctx.pendingBossVoiceEvents = ctx.pendingBossVoiceEvents || [];
      ctx.pendingBossVoiceEvents.push({
        username: raider.username,
        message: 'Jogaram uma viatura e um gelinho em você, mas você é um dragão de fogo!',
        priority: 'event',
      });
    }
  } else if (raider.heroId === 'helena' && step.kind === 'skill2') {
    // Sem stun no dragão — só o impacto elétrico dourado!
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'ring',
      x: bx,
      y: by - 60,
      color: '#fbbf24',
      life: 0.45,
      maxLife: 0.45,
      radius: 85,
    });
  } else if (raider.heroId === 'clesia' && step.kind === 'ult') {
    const wasChilled = boss.freezeTimer > 0.05;
    boss.freezeTimer = Math.max(boss.freezeTimer, 1.8);
    if (!wasChilled) {
      ctx.pendingBossVoiceEvents = ctx.pendingBossVoiceEvents || [];
      ctx.pendingBossVoiceEvents.push({
        username: raider.username,
        message: 'Jogaram gelo em você, mas gelo não funciona em um dragão de fogo!',
        priority: 'event',
      });
    }
    SoundEngine.cryoExplosion();
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'ice_burst',
      x: bx,
      y: by - 38,
      color: '#e0f2fe',
      life: 0.55,
      maxLife: 0.55,
      radius: 88,
    });
  } else if (raider.heroId === 'wilhinha' && step.kind !== 'basic') {
    boss.poisonTimer = Math.max(boss.poisonTimer, 2.6);
    if (step.kind === 'skill1') {
      // Explosão realista de bexiga d'água!
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'water_splash',
        x: bx - 12,
        y: by - 64,
        color: '#22d3ee',
        life: 0.58,
        maxLife: 0.58,
        radius: 82,
      });
      SoundEngine.cryoExplosion();
    }
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'poison_puddle',
      x: bx,
      y: by,
      color: '#84cc16',
      life: 2.2,
      maxLife: 2.2,
      radius: 84,
    });
  } else if (step.kind === 'ult') {
    ctx.vfx.push({
      id: ctx.nextId++,
      kind: 'explosion',
      x: bx,
      y: by - 58,
      color: '#fbbf24',
      life: 0.5,
      maxLife: 0.5,
      radius: 92,
    });
  }
}

export function updateLiveRaid(ctx: LiveRaidContext, rawDt: number): void {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  ctx.time += dt;

  ctx.screenShakeTimer = Math.max(0, ctx.screenShakeTimer - dt);
  if (ctx.defeatBanner) {
    ctx.defeatBanner.timer -= dt;
    if (ctx.defeatBanner.timer <= 0) ctx.defeatBanner = null;
  }

  const boss = ctx.boss;
  boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  boss.shakeTimer = Math.max(0, boss.shakeTimer - dt);
  boss.stunTimer = Math.max(0, boss.stunTimer - dt);
  boss.freezeTimer = Math.max(0, boss.freezeTimer - dt);
  boss.poisonTimer = Math.max(0, boss.poisonTimer - dt);

  if (boss.speechTimer > 0 && !boss.speaking) {
    boss.speechTimer = Math.max(0, boss.speechTimer - dt);
    if (boss.speechTimer <= 0) {
      boss.speechText = null;
      boss.speechUser = null;
    }
  }
  boss.mouthOpen = boss.speaking
    ? 0.35 + Math.abs(Math.sin(ctx.time * 18)) * 0.65
    : Math.max(0, boss.mouthOpen - dt * 5);

  // Respawn automático do chefão após derrota
  if (boss.animState === 'defeated') {
    boss.respawnTimer -= dt;
    if (boss.respawnTimer <= 0) {
      boss.hp = boss.maxHp;
      boss.animState = 'idle';
      boss.x = boss.homeX;
      boss.stunTimer = 0;
      boss.freezeTimer = 0;
      boss.poisonTimer = 0;
      ctx.vfx.push({
        id: ctx.nextId++,
        kind: 'ring',
        x: boss.x,
        y: boss.y - 40,
        color: '#a855f7',
        life: 0.6,
        maxLife: 0.6,
        radius: 115,
      });
      saveBattleState(ctx);
    }
  } else {
    // Regeneração periódica da vida perdida EXCLUSIVAMENTE para likes
    if (ctx.likeRegenIntervalSec > 0 && boss.hp > 0) {
      boss.likeRegenTimer -= dt;
      if (boss.likeRegenTimer <= 0) {
        boss.likeRegenTimer = ctx.likeRegenIntervalSec;
        if (boss.likeDamagePendingHeal > 0 && boss.hp < boss.maxHp) {
          const healAmt = Math.min(boss.maxHp - boss.hp, boss.likeDamagePendingHeal);
          boss.hp += healAmt;
          boss.likeDamagePendingHeal = 0;
          ctx.vfx.push({
            id: ctx.nextId++,
            kind: 'heal_aura',
            x: boss.x,
            y: boss.y - 60,
            color: '#4ade80',
            life: 0.9,
            maxLife: 0.9,
            radius: 112,
          });
          ctx.floatingTexts.push({
            id: ctx.nextId++,
            x: boss.x,
            y: boss.y - 135,
            vx: 0,
            vy: -48,
            text: `+${Math.round(healAmt).toLocaleString('pt-BR')} HP`,
            subText: 'CURA DOS LIKES',
            color: '#4ade80',
            fontSize: 24,
            life: 1.5,
            maxLife: 1.5,
          });
          SoundEngine.blessing();
          saveBattleState(ctx);
        }
      }
    }

    if (boss.stateTimer > 0) {
      boss.stateTimer = Math.max(0, boss.stateTimer - dt);
      if (boss.stateTimer <= 0) {
        boss.animState = 'idle';
      }
    }
    // Movimento físico do chefão (puxão do chicote / chute de volta ao canto)
    const puller = ctx.raiders.find((r) => r.whipActive);
    if (boss.animState === 'pulled' && puller) {
      const targetX = Math.max(ctx.width * 0.42, puller.x + 112);
      boss.x += (targetX - boss.x) * Math.min(1, dt * 6.5);
    } else if (boss.animState === 'knockback') {
      const cornerX = Math.min(ctx.width - 52, boss.homeX + 42);
      boss.x += (cornerX - boss.x) * Math.min(1, dt * 9.5);
    } else {
      boss.x += (boss.homeX - boss.x) * Math.min(1, dt * 4.5);
    }
  }

  // Spawna até 3 campeões simultâneos com espaçamento calmo para dar tempo de ver cada um!
  ctx.spawnCooldown = Math.max(0, ctx.spawnCooldown - dt);
  const maxSimultaneous = 3;
  if (
    ctx.raiders.length < maxSimultaneous &&
    ctx.spawnCooldown <= 0 &&
    ctx.queue.length > 0 &&
    boss.animState !== 'defeated'
  ) {
    const next = ctx.queue.shift()!;
    spawnRaiderFromGift(ctx, next);
    ctx.spawnCooldown = ctx.queue.length >= 4 ? 0.85 : 1.35;
  }

  // Atualiza todos os campeões ativos na tela
  for (let ri = ctx.raiders.length - 1; ri >= 0; ri--) {
    const r = ctx.raiders[ri];
    r.hitFlash = Math.max(0, r.hitFlash - dt);
    const rig = r.heroRig;
    rig.animPhase += dt * 5.2;
    rig.basicStrikeTimer = Math.max(0, rig.basicStrikeTimer - dt);
    rig.staffGestureTimer = Math.max(0, rig.staffGestureTimer - dt);
    rig.slamTimer = Math.max(0, rig.slamTimer - dt);
    rig.fortressTimer = Math.max(0, (rig.fortressTimer || 0) - dt);
    rig.mihAnimOverrideTimer = Math.max(0, (rig.mihAnimOverrideTimer || 0) - dt);
    if (rig.mihAnimOverrideTimer <= 0) rig.mihAnimOverride = null;
    rig.wilhinhaCastTimer = Math.max(0, (rig.wilhinhaCastTimer || 0) - dt);
    rig.wilhinhaShotTimer = Math.max(0, (rig.wilhinhaShotTimer || 0) - dt);
    rig.platiniRecoilTimer = Math.max(0, (rig.platiniRecoilTimer || 0) - dt);
    if (rig.platiniCastState) {
      rig.platiniCastState.timer = Math.max(0, rig.platiniCastState.timer - dt);
      if (rig.platiniCastState.timer <= 0) rig.platiniCastState = null;
    }
    if (rig.platiniRapidState) {
      rig.platiniRapidState.shotTimer = Math.max(0, rig.platiniRapidState.shotTimer - dt);
      if (rig.platiniRapidState.shotTimer <= 0) {
        rig.platiniRapidState = null;
        rig.platiniPose = 'rifle_guard';
      }
    }
    if (rig.brunaThrowState) {
      rig.brunaThrowState.elapsed += dt;
      if (rig.brunaThrowState.elapsed >= rig.brunaThrowState.windupDur * 1.45) {
        rig.brunaThrowState = null;
      }
    }
    if (rig.mihActionState) {
      rig.mihActionState.timer = Math.max(0, rig.mihActionState.timer - dt);
      if (rig.mihActionState.timer <= 0) rig.mihActionState = null;
    }

    if (r.phase === 'enter') {
      r.phaseTimer -= dt;
      const dur = Math.max(0.08, r.enterDuration);
      const prog = Math.max(0, Math.min(1, 1 - r.phaseTimer / dur));
      const easeOut = 1 - Math.pow(1 - prog, 2.4);

      if (r.enterStyle === 'jump') {
        r.x = -68 + (r.homeX + 68) * easeOut;
        r.jumpHeight = Math.sin(prog * Math.PI) * 118;
        r.enterRotation = Math.sin(prog * Math.PI * 2) * 0.16;
        rig.jumpArc = r.jumpHeight;
        rig.isMoving = false;
      } else if (r.enterStyle === 'dive') {
        r.x = -84 + (r.homeX + 84) * Math.pow(prog, 0.85);
        r.jumpHeight = (1 - Math.pow(prog, 1.35)) * 148;
        r.enterRotation = (1 - Math.pow(prog, 1.7)) * 0.54;
        rig.jumpArc = r.jumpHeight;
        rig.isMoving = false;
      } else if (r.enterStyle === 'sparkle') {
        r.x = r.homeX;
        r.jumpHeight = (1 - easeOut) * 28;
        r.alpha = Math.min(1, 0.15 + easeOut * 1.1);
        r.enterRotation = (1 - easeOut) * -0.18;
        rig.jumpArc = 0;
        rig.isMoving = false;
      } else {
        r.x += (r.homeX - r.x) * Math.min(1, dt * 4.2);
        r.jumpHeight = 0;
        r.enterRotation = 0;
        rig.jumpArc = 0;
        rig.isMoving = Math.abs(r.homeX - r.x) > 6;
      }

      rig.x = r.x;
      if (r.phaseTimer <= 0) {
        r.x = r.homeX;
        r.jumpHeight = 0;
        r.enterRotation = 0;
        r.alpha = 1;
        rig.x = r.x;
        rig.jumpArc = 0;
        rig.isMoving = false;
        if (r.enterStyle === 'dive') {
          rig.mihAnimOverride = null;
          rig.mihAnimOverrideTimer = 0;
          rig.claudimAerialKick = false;
          ctx.vfx.push({
            id: ctx.nextId++,
            kind: 'punch_impact',
            x: r.homeX,
            y: r.y - 6,
            color: '#e0f2fe',
            life: 0.42,
            maxLife: 0.42,
            radius: 46,
          });
        } else if (r.enterStyle === 'jump') {
          ctx.vfx.push({
            id: ctx.nextId++,
            kind: 'ring',
            x: r.homeX,
            y: r.y - 4,
            color: '#fef08a',
            life: 0.36,
            maxLife: 0.36,
            radius: 44,
          });
        }
        r.phase = 'attack';
      }
    } else if (r.phase === 'attack') {
      const step = r.plan[r.stepIndex];
      if (!step) {
        r.phase = 'counter_wait';
        r.phaseTimer = boss.animState === 'defeated' ? 0.9 : 0.72;
      } else {
        if (!step.triggered) {
          step.triggered = true;
          r.comboTicksDone = 0;
          triggerHeroSkillVisuals(ctx, r, step);
        }
        step.elapsed += dt;
        const prog = Math.min(1, step.elapsed / Math.max(0.1, step.duration));

        // Movimento físico realista de aproximação para lutadores corpo-a-corpo
        const meleeClose =
          (r.heroId === 'bruna' || r.heroId === 'thiago' || r.heroId === 'henrique') &&
          !(r.heroId === 'bruna' && step.kind === 'skill1');
        if (meleeClose) {
          const strikeDist = r.heroId === 'henrique' ? 68 : r.heroId === 'thiago' ? 62 : 74;
          const targetX = prog < 0.78 ? boss.x - strikeDist : r.homeX;
          r.x += (targetX - r.x) * Math.min(1, dt * 4.8);
          rig.isMoving = Math.abs(targetX - r.x) > 12 && prog < 0.35;

          // Salto acrobático real de capoeira do Claudim (cai EM CIMA do chefão!)
          if (r.heroId === 'thiago' && step.kind === 'skill2') {
            r.jumpHeight = Math.sin(prog * Math.PI) * 135;
            rig.jumpArc = r.jumpHeight;
          } else if (r.heroId === 'henrique' && step.kind === 'ult') {
            r.jumpHeight = Math.sin(prog * Math.PI) * 112;
            rig.jumpArc = r.jumpHeight;
          } else {
            r.jumpHeight = 0;
            rig.jumpArc = 0;
          }

          // Golpes visuais intermediários dentro da sequência de capoeira (Claudim) e soco+chute (Junim)
          if (r.heroId === 'thiago' && (step.kind === 'skill1' || step.kind === 'ult')) {
            if (r.comboTicksDone === 0 && prog >= 0.32) {
              r.comboTicksDone = 1;
              ctx.vfx.push({
                id: ctx.nextId++,
                kind: 'capoeira_arc',
                x: boss.x - 24,
                y: boss.y - 72,
                color: '#fde047',
                life: 0.34,
                maxLife: 0.34,
                radius: 72,
              });
              boss.hitFlash = 0.14;
              boss.shakeTimer = 0.12;
              SoundEngine.hit();
            } else if (r.comboTicksDone === 1 && prog >= 0.56) {
              r.comboTicksDone = 2;
              ctx.vfx.push({
                id: ctx.nextId++,
                kind: 'punch_impact',
                x: boss.x - 18,
                y: boss.y - 60,
                color: '#fb923c',
                life: 0.38,
                maxLife: 0.38,
                radius: 68,
              });
              boss.animState = 'knockback';
              boss.stateTimer = step.kind === 'ult' ? 0.85 : 0.45;
              SoundEngine.heavyKick();
            }
          } else if (r.heroId === 'henrique' && step.kind === 'skill1') {
            if (r.comboTicksDone === 0 && prog >= 0.38) {
              r.comboTicksDone = 1;
              ctx.vfx.push({
                id: ctx.nextId++,
                kind: 'punch_impact',
                x: boss.x - 22,
                y: boss.y - 82,
                color: '#fde047',
                life: 0.4,
                maxLife: 0.4,
                radius: 64,
              });
              boss.animState = 'knockback';
              boss.stateTimer = 0.42;
              SoundEngine.heavyKick();
            }
          }
        } else if (r.heroId === 'mih' && step.kind === 'skill2') {
          r.whipProgress = Math.min(1, prog * 1.65);
          if (prog > 0.55) {
            if (rig.mihActionState && rig.mihActionState.phase !== 'kick') {
              rig.mihActionState.phase = 'kick';
              rig.mihAnimOverride = 'kick';
            }
            r.x += (r.homeX + 68 - r.x) * Math.min(1, dt * 6);
            r.jumpHeight = Math.sin((prog - 0.55) * Math.PI * 2.0) * 52;
          }
        } else {
          r.x += (r.homeX - r.x) * Math.min(1, dt * 4.5);
          r.jumpHeight = 0;
          rig.jumpArc = 0;
          rig.isMoving = false;
        }
        rig.x = r.x;
        rig.y = r.y - r.jumpHeight;

        const impactPoint = step.kind === 'basic' ? 0.54 : 0.66;
        if (!step.impactDone && prog >= impactPoint) {
          step.impactDone = true;
          if (r.heroId === 'thiago' && step.kind !== 'basic') {
            boss.animState = 'knockback';
            boss.stateTimer = step.kind === 'ult' ? 0.9 : 0.55;
          }
          triggerImpactSideEffects(ctx, r, step);
          applyDamageToBoss(ctx, step.dmg, r, step);
        }

        if (step.elapsed >= step.duration) {
          r.whipActive = false;
          r.jumpHeight = 0;
          rig.jumpArc = 0;
          rig.claudimCombo = false;
          rig.claudimAerialKick = false;
          rig.channelType = null;
          r.stepIndex += 1;
          if (r.stepIndex >= r.plan.length) {
            r.phase = 'counter_wait';
            r.phaseTimer = boss.animState === 'defeated' ? 0.95 : 0.76;
            if (boss.animState !== 'defeated') {
              // O dragão usa a garra dianteira com frequência para atacar os heróis!
              const elimOrder: BossEliminationKind[] = ['claw_slash', 'eye_beam', 'claw_slash', 'meteor_slam'];
              ctx.lastEliminationIdx = (ctx.lastEliminationIdx + 1) % elimOrder.length;
              const elim = elimOrder[ctx.lastEliminationIdx];
              boss.activeElimination = elim;
              boss.animState = 'counter_attack';
              boss.stateTimer = elim === 'claw_slash' ? 0.78 : 0.68;
              boss.counterTargetX = r.x + 12;
              boss.counterTargetY = r.y - 48;
              boss.counterDuration = boss.stateTimer;
              if (elim === 'claw_slash') {
                ctx.vfx.push({
                  id: ctx.nextId++,
                  kind: 'counter_claw',
                  x: r.x + 8,
                  y: r.y - 46,
                  color: '#ef4444',
                  life: 0.62,
                  maxLife: 0.62,
                  radius: 86,
                });
                ctx.screenShakeTimer = Math.max(ctx.screenShakeTimer, 0.28);
                ctx.screenShakeMag = Math.max(ctx.screenShakeMag, 8.5);
                SoundEngine.heavyKick();
              } else if (elim === 'meteor_slam') {
                ctx.vfx.push({
                  id: ctx.nextId++,
                  kind: 'counter_slam',
                  x: r.x,
                  y: r.y - 8,
                  color: '#a855f7',
                  life: 0.62,
                  maxLife: 0.62,
                  radius: 90,
                });
                ctx.screenShakeTimer = Math.max(ctx.screenShakeTimer, 0.24);
                ctx.screenShakeMag = Math.max(ctx.screenShakeMag, 7);
                SoundEngine.cryoExplosion();
              } else {
                ctx.vfx.push({
                  id: ctx.nextId++,
                  kind: 'counter_beam',
                  x: boss.x - 14,
                  y: boss.y - 155,
                  targetX: r.x,
                  targetY: r.y - 46,
                  color: '#facc15',
                  life: 0.58,
                  maxLife: 0.58,
                  radius: 26,
                });
                SoundEngine.ultimate();
              }
            }
          }
        }
      }
    } else if (r.phase === 'counter_wait') {
      r.phaseTimer -= dt;
      if (r.phaseTimer <= 0) {
        r.phase = 'die';
        r.phaseTimer = 0.72;
        r.hitFlash = 0.62;
        if (boss.animState !== 'defeated') {
          ctx.vfx.push({
            id: ctx.nextId++,
            kind: 'death_puff',
            x: r.x,
            y: r.y - 40,
            color: '#f87171',
            life: 0.58,
            maxLife: 0.58,
            radius: 54,
          });
        }
      }
    } else if (r.phase === 'die') {
      r.phaseTimer -= dt;
      r.alpha = Math.max(0, r.phaseTimer / 0.72);
      r.x -= dt * 36;
      rig.x = r.x;
      if (r.phaseTimer <= 0) {
        ctx.raiders.splice(ri, 1);
      }
    }
  }

  // Atualiza projéteis
  for (let i = ctx.projectiles.length - 1; i >= 0; i--) {
    const p = ctx.projectiles[i];
    p.elapsed += dt;
    if (p.elapsed < 0) continue;
    const t = Math.min(1, p.elapsed / Math.max(0.05, p.duration));
    p.x = p.startX + (p.targetX - p.startX) * t;
    p.y = p.startY + (p.targetY - p.startY) * t - Math.sin(t * Math.PI) * p.arcHeight;
    p.rotation += dt * 11;
    if (t >= 1) {
      ctx.projectiles.splice(i, 1);
    }
  }

  // Atualiza VFX
  for (let i = ctx.vfx.length - 1; i >= 0; i--) {
    const v = ctx.vfx[i];
    v.life -= dt;
    if (v.life <= 0) ctx.vfx.splice(i, 1);
  }

  // Atualiza textos de dano flutuantes
  for (let i = ctx.floatingTexts.length - 1; i >= 0; i--) {
    const ft = ctx.floatingTexts[i];
    ft.life -= dt;
    ft.x += ft.vx * dt;
    ft.y += ft.vy * dt;
    ft.vy += 120 * dt;
    if (ft.life <= 0) ctx.floatingTexts.splice(i, 1);
  }
}
