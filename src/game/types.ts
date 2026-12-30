export type HeroId = 'henrique' | 'bruna' | 'thiago' | 'helena' | 'clesia' | 'platini' | 'mih' | 'wilhinha';

export type SlotKey = 'weapon' | 'armor' | 'shield' | 'relic' | 'boots';

export type RarityId = 'comum' | 'incomum' | 'raro' | 'epico' | 'lendario' | 'supremo' | 'deus';

export interface RarityDef {
  id: RarityId;
  name: string;
  weight: number;
  mult: number;
  sell: number;
  color: string;
}

export interface SlotDef {
  key: SlotKey;
  label: string;
  icon: string;
}

export interface SpeciesDef {
  id: string;
  name: string;
  bossName: string;
  killsRequired: number;
  baseHp: number;
  baseAtk: number;
  speed: number;
  gold: number;
  bossMultHp: number;
  bossMultAtk: number;
  color: string;
}

export type ItemBonusKey = 'crit' | 'critDmg' | 'burn' | 'stun' | 'fury' | 'luck';

export interface ItemBonusAffix {
  key: ItemBonusKey;
  label: string;
  value: number;
}

export type WaveFocusType = 'damage' | 'physical_res' | 'magical_res';

export interface EquipmentItem {
  id: number;
  heroId: HeroId;
  slot: SlotKey;
  name: string;
  rarityId: RarityId;
  rarityName: string;
  rarityColor: string;
  sellValue: number;
  atkBonus: number;
  hpBonus: number;
  armorBonus: number;
  speedBonus: number;
  atkSpeedBonus: number;
  critChanceBonus: number;
  critDmgBonus: number;
  regenPerSec: number;
  regenPctPerSec: number;
  lifestealBonus?: number;
  burnPctBonus?: number;
  stunChanceBonus?: number;
  furyBonus?: number;
  luckBonus?: number;
  randomBonuses?: ItemBonusAffix[];
  specialEffectId?:
    | 'adaga_deus'
    | 'arco_deus'
    | 'calcado_deus'
    | 'escudo_deus'
    | 'cajado_deus'
    | 'martelo_deus'
    | 'pistola_deus';
  specialDesc?: string;
  powerScore: number;
}

export interface HeroSlot {
  level: number;
  item: EquipmentItem | null;
}

export interface HeroTemplate {
  id: HeroId;
  name: string;
  role: string;
  lane: number;
  baseX: number;
  baseHp: number;
  baseAtk: number;
  baseArmor: number;
  baseMr: number;
  baseSpeed: number;
  attackRange: number;
  attackInterval: number;
  manaRegen: number;
  maxMana: number;
  recruitCost: number;
  unlockCastleLevel: number;
  starterOption?: boolean;
  passiveTitle: string;
  passiveDesc: string;
  skill1Title: string;
  skill1Desc: string;
  skill1Cooldown: number;
  skill2Title: string;
  skill2Desc: string;
  skill2Cooldown: number;
  ultimateTitle: string;
  ultimateDesc: string;
  ultimateCooldown: number;
  itemNames: Record<SlotKey, string[]>;
}

export interface Hero {
  id: HeroId;
  name: string;
  role: string;
  lane: number;
  unlocked: boolean;
  level: number;
  x: number;
  y: number;
  homeX: number;
  hp: number;
  maxHp: number;
  atk: number;
  armor: number;
  mr: number;
  moveSpeed: number;
  attackRange: number;
  attackInterval: number;
  attackRate: number;
  atkSpeedMult: number;
  setAtkSpeedBonus?: number;
  fullSetTier?: 'lendario' | 'supremo' | 'deus' | null;
  critChance: number;
  critDmg: number;
  attackTimer: number;
  mana: number;
  maxMana: number;
  manaRegen: number;
  dead: boolean;
  deathOrder: number | null;
  hpRegenPerSec: number;

  // Niveis e cooldowns das habilidades
  passiveLevel: number;
  skill1Level: number;
  skill2Level: number;
  ultimateLevel: number;
  skill1Cd: number;
  skill1MaxCd: number;
  skill2Cd: number;
  skill2MaxCd: number;
  ultimateCd: number;
  ultimateMaxCd: number;
  fortressTimer?: number;
  fortressDrPct?: number;
  shieldBarrierHp?: number;
  auroraBuffTimer?: number;
  ultBladesState?: {
    strikesLeft: number;
    tickTimer: number;
    anchorX: number;
    anchorY: number;
    dmgMult: number;
  } | null;
  ultCycloneState?: {
    timer: number;
    tickTimer: number;
    radius: number;
    dmgMult: number;
    dir?: 1 | -1;
    hitCount?: number;
  } | null;

  // Henrique (Junim)
  invulnTimer: number;
  slamTimer: number;
  basicStrikeTimer: number;
  nextHenriqueSkill: 'taunt' | 'bulwark' | 'ult';
  junimFlexaoStacks?: number;
  revivePassive: any;
  junimBikeRushState?: {
    phase: 'to_edge' | 'crossing' | 'return_front';
    dir: 1 | -1;
    targetX: number;
    targetY: number;
    crossingsDone: number;
    totalCrossings: number;
    speed: number;
    dmg: number;
    stunDur: number;
    hitEnemyIds: number[];
    trailTimer: number;
  } | null;
  junimUltState?: {
    phase: 'jump_stun' | 'run_to_sign' | 'climb' | 'spin' | 'leap_slam';
    timer: number;
    duration: number;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    signX: number;
    signY: number;
    signTopHeight?: number;
    heightOffset: number;
    spinAngle: number;
    stunDidLand?: boolean;
  } | null;

  // Claudim
  nextClaudimSkill: 'kick_launch' | 'shield_parkour_spin';
  claudimCombo: any;
  claudimAerialKick: any;
  claudimReviveSlam: any;
  kickStyle: 'back_right' | 'front_left' | 'sweep' | 'jump_kick' | null;
  jumpArc: number;
  flipAngle: number;
  invertProgress: number;
  claudimPose: string | null;

  // Bruna
  spinTimer: number;
  spinTickTimer: number;
  nextManaSkill: 'dagger_aoe' | 'arm_spin';
  manaUltimateLocked: boolean;
  frenzyActive: boolean;
  frenzyTimer: number;
  bonusAttackSpeed: number;
  timeSinceLastHit: number;
  frenzyDecayDelay: number;
  lifestealPct: number;
  isMoving: boolean;
  moveDirX?: number;
  moveDirY?: number;
  stabAnimTimer: number;
  stabAnimDuration: number;
  stabHandIndex: number;
  brunaReviveRage: any;
  brunaTeleportFocusTimer: number;
  brunaTeleportAnchorX: number | null;
  brunaTeleportAnchorY: number | null;
  brunaThrowState?: {
    elapsed: number;
    windupDur: number;
    released: boolean;
    targetEnemyId: number | null;
    fallbackX: number;
    fallbackY: number;
    s1Lvl: number;
  } | null;
  brunaFlipCd?: number;
  brunaFlipState?: {
    timer: number;
    duration: number;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
  } | null;
  allOrNothingTimer: number;
  allOrNothingCd: number;
  isClone?: boolean;
  cloneOwnerId?: HeroId;
  cloneDuration?: number;
  cloneMaxDuration?: number;
  cloneStatPct?: number;

  // Helena
  channelType: 'rain' | 'stun' | null;
  channelTimer: number;
  rainArrowsRemaining: number;
  rainSpawnTimer: number;
  nextHelenaSkill: 'rain' | 'stun';
  kneeling: boolean;
  aimAngle: number;
  currentTargetId: number | null;
  kiteStepTimer: number;
  kiteDirY: number;
  kiteDirX: number;
  channelStartX: number | null;
  channelStartY: number | null;
  helenaRepositionX?: number | null;
  helenaRepositionY?: number | null;
  helenaChannelDuration?: number;
  helenaShotPending?: {
    delay: number;
    maxDelay: number;
    targetEnemyId: number | null;
  } | null;
  helenaShotSeq?: number;

  // Elisa (e buff da passiva Fé)
  blessingTimer: number;
  staffGestureTimer: number;
  staffGestureType: 'forward' | 'up';
  nextCastIsMeteor: boolean;
  postReviveChainCharges: number;
  reviveChannelTargetId: HeroId | null;
  reviveChannelTimer: number;
  faithTimer: number;
  faithHotPct: number;
  faithDrPct: number;
  faithManaTimer: number;
  faithManaRate: number;

  // Platini (Mago Tático)
  platiniShotCount?: number;
  platiniPose?: 'rifle_guard' | 'rifle_aim' | 'pistol_guard' | 'pistol_aim';
  platiniPoseTimer?: number;
  platiniRecoilTimer?: number;
  platiniMoveState?: 'idle' | 'walk' | 'run';
  platiniDashCd?: number;
  platiniNextDashStyle?: 'cartwheel' | 'jump';
  platiniDashState?: {
    timer: number;
    duration: number;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    style: 'cartwheel' | 'jump';
    facing: 1 | -1;
  } | null;
  platiniDashBuffShots?: number;
  platiniDashBuffTimer?: number;
  platiniCastState?: {
    which: 1 | 2;
    timer: number;
    maxTimer: number;
  } | null;
  platiniRiflePending?: {
    delay: number;
    targetEnemyId: number;
    rarityId: RarityId | null;
    isDashBoosted?: boolean;
  } | null;
  platiniRapidState?: {
    phase: 'to_pistol' | 'aim_windup' | 'firing' | 'back_to_rifle';
    shotsRemaining: number;
    shotTimer: number;
    targetEnemyId: number | null;
    dmgPerShot: number;
    s1Lvl: number;
  } | null;
  platiniDrones?: Array<{
    x: number;
    y: number;
    hoverX: number;
    hoverY: number;
    phase: 'entering' | 'hovering' | 'exiting';
    shotsRemaining: number;
    maxShots: number;
    exitDelay?: number;
    vx?: number;
    vy?: number;
    tilt?: number;
    scale?: number;
    aoeRadius: number;
    offsetX: number;
    offsetY: number;
    timer: number;
    maxTimer: number;
    fireTimer: number;
    fireInterval: number;
    dmgPerShot: number;
    isUlt?: boolean;
    aimX?: number;
    aimY?: number;
    muzzleFlash?: number;
    rotorPhase?: number;
    patrolX?: number;
    patrolY?: number;
    patrolTimer?: number;
    facingDir?: 1 | -1;
    emergeBehindFair?: boolean;
  }>;
  nextPlatiniSkill?: 'rapid_pistol' | 'drone_laser';

  // Mirsileide (Controladora Tática 3D)
  mihShotCount?: number;
  mihFocusStacks?: number;
  mihFocusDecayTimer?: number;
  mihNextKickStyle?: 'chute_frontal_02' | 'golpe_lateral';
  mihDancing?: boolean;
  mihDodgeCd?: number;
  mihDodgeState?: {
    timer: number;
    duration: number;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
  } | null;
  mihAnimOverride?:
    | 'attack'
    | 'throw'
    | 'kick'
    | 'stepOut'
    | 'pose'
    | 'whip'
    | 'whipCombo'
    | 'chute_frontal_02'
    | 'golpe_lateral'
    | 'arremesso_beisebol'
    | 'mortal'
    | 'aterrorizado'
    | 'cair'
    | 'mergulhar'
    | 'danca'
    | 'morto'
    | null;
  mihAnimOverrideTimer?: number;
  mihEntranceTimer?: number;
  mihActionState?: {
    phase: 'pull' | 'kick';
    timer: number;
    targetEnemyId: number;
    targetStartX: number;
    targetStartY: number;
    dmg: number;
    s2Lvl: number;
    kickStyle?: 'chute_frontal_02' | 'golpe_lateral';
    firstKickDone?: boolean;
    kickHitDone?: boolean;
    kickDuration?: number;
    whipFired?: boolean;
    whipCcHitDone?: boolean;
    pushStartX?: number;
    pushEndX?: number;
    pushElapsed?: number;
    pushHitIds?: number[];
  } | null;
  mihGrenadeThrowState?: {
    elapsed: number;
    releaseAt: number;
    totalDur: number;
    released: boolean;
    targetX: number;
    targetY: number;
    radius: number;
    dmg: number;
    freezeDur: number;
  } | null;
  nextMihSkill?: 'cryo_grenade' | 'grapple_kick';

  // Wilhinha (Mago da Água Tóxica)
  nextWilhinhaSkill?: 'poison_balloon' | 'corrosive_jet';
  wilhinhaShotTimer?: number;
  wilhinhaCastTimer?: number;

  facingSign: number;
  slots: Record<SlotKey, HeroSlot>;
  bag: EquipmentItem[];
  autoSoldCount: number;
  hitFlash: number;
  animPhase: number;
  itemBurnPct?: number;
  itemStunChance?: number;
  itemFuryPct?: number;
  itemLuckPct?: number;
  manualMoveX?: number | null;
  manualMoveY?: number | null;
  manualTargetEnemyId?: number | null;
  manualHoldTimer?: number;
  chillTimer?: number;
  chillFactor?: number;
  lastTargetX?: number;
  lastTargetY?: number;
  lastTargetTime?: number;
  isRivalBoss?: boolean;
}

export interface Enemy {
  id: number;
  name: string;
  breed: string;
  speciesIndex: number;
  color: string;
  isBoss: boolean;
  isBrute: boolean;
  lane: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  resistance: number;
  sizeScale: number;
  speed: number;
  goldReward: number;
  attackTimer: number;
  tauntedBy: HeroId | null;
  stunTimer: number;
  chillTimer: number;
  chillFactor: number;
  hitFlash: number;
  walkPhase: number;
  physicalRes?: number;
  magicRes?: number;
  altForm?: 'scarab' | 'wraith';
  altTimer?: number;
  bossSkillTimer?: number;
  bossSkillStep?: number;
  bossShieldHp?: number;
  bossMaxShieldHp?: number;
  bossEnraged?: boolean;
  bossPendingSkill?: {
    kind: string;
    timer: number;
    maxTimer: number;
    targetX: number;
    targetY: number;
    radius: number;
    label: string;
    color: string;
    dmgMult: number;
    stunSec?: number;
    slowSec?: number;
  } | null;
  dashTimer?: number;
  dashVx?: number;
  dashVy?: number;
  bossDrShieldTimer?: number;
  bossDrPct?: number;
  bossArchetype?: 'magic_tank' | 'phys_tank' | 'berserker';
  bossAttackType?: 'physical' | 'magic';
  bossLabel?: string;
  ccImmune?: boolean;
  bossDodgeCd?: number;
  bossImmunityMask?: number;
  isHeroBoss?: boolean;
  heroBossId?: HeroId;
  heroBossLevel?: number;
  heroBossSkillCd?: number;
  heroBossSkillStep?: number;
  heroBossCastTimer?: number;
  rivalHero?: Hero;
  bossJumpTimer?: number;
  bossJumpDuration?: number;
  bossJumpStartX?: number;
  bossJumpStartY?: number;
  bossJumpTargetX?: number;
  bossJumpTargetY?: number;
  bossJumpHeight?: number;
  bossJumpDmgMult?: number;
  bossJumpRadius?: number;
  bossJumpColor?: string;
  bossJumpSpawnSlimes?: boolean;
  bossJumpSlowSec?: number;
  bossJumpStunSec?: number;
  itemBurn?: {
    timer: number;
    tickTimer: number;
    pctPerSec: number;
    sourceHeroId: HeroId | null;
  } | null;
  frozenTimer?: number;
  launchStartX: number | null;
  launchStartY: number | null;
  launchTargetX: number | null;
  launchTargetY: number | null;
  launchTimer: number;
  launchDuration: number;
  launchPeakHeight?: number;
  launchArcHeight?: number;
  launchStage?: string | null;
  launchAoeRadius: number;
  launchDmg: number;
  launchStunDuration: number;
  launchSourceHeroId: HeroId | null;
  corpseFlyingToGroup?: boolean;
  countedKillFromDive?: boolean;
  giantReviveScale?: number;
  liveSummonKind?: 'likezinho' | 'rosinho';
  ownerName?: string;
  emergeTimer?: number;
  emergeDuration?: number;
  brunaBleed?: {
    timer: number;
    tickTimer: number;
    tickDmg: number;
    sourceHeroId: HeroId;
    lifestealPct?: number;
    isReviveBleed?: boolean;
  } | null;
  wilhinhaPoison?: {
    stacks: number;
    timer: number;
    tickTimer: number;
    atkSnapshot: number;
    passiveLvl: number;
    sourceHeroId: HeroId;
  } | null;
}

export interface Projectile {
  x: number;
  y: number;
  targetId: number | null;
  fallbackX: number;
  fallbackY: number;
  startX?: number;
  startY?: number;
  angle?: number;
  speed: number;
  dmg: number;
  sourceHeroId: HeroId | null;
  color: string;
  rarityId?: RarityId | null;
  radius: number;
  isCastleBolt?: boolean;
  isCritArrow?: boolean;
  predeterminedCrit?: boolean;
  isGiantPiercingDagger?: boolean;
  pierceHits?: Array<{
    enemyId: number;
    hitX: number;
    hitY: number;
    dmg: number;
    triggered: boolean;
  }>;
  lastHitEnemyId?: number;
  stunDuration?: number;
  teleportTargetId?: number;
  isRainArrow?: boolean;
  rainLevel?: number;
  hasSplit?: boolean;
  spawnedSkyVolley?: boolean;
  isGiantStunArrow?: boolean;
  isColossalReviveArrow?: boolean;
  aoeRadius?: number;
  phase?: 'ascend' | 'descend';
  giantScale?: number;
  isEnemyProjectile?: boolean;
  targetHeroId?: HeroId | null;
  enemyTargetCastle?: boolean;
  enemySlowSec?: number;
  enemyStunSec?: number;
  enemyAttackType?: 'physical' | 'magic';
  isRollingSnowball?: boolean;
  rollHitHeroIds?: HeroId[];
  rollRadius?: number;
  rollVx?: number;
  rollVy?: number;
  isPlushBearBomb?: boolean;
  plushBearLevel?: number;
  plushFlightElapsed?: number;
  plushFlightDuration?: number;
  plushArcHeight?: number;
  slowFactor?: number;
  slowDuration?: number;
  isPlatiniRifleShot?: boolean;
  isPlatiniEmpowered?: boolean;
  isPlatiniPistolShot?: boolean;
  isPlatiniLaser?: boolean;
  isUltLaser?: boolean;
  isWaterBolt?: boolean;
  isPoisonBalloon?: boolean;
  poisonStacksOnHit?: number;
  poisonPuddleRadius?: number;
  balloonFlightElapsed?: number;
  balloonFlightDuration?: number;
  balloonArcHeight?: number;
}

export interface GroundDrop {
  kind: 'gold' | 'item';
  amount?: number;
  item?: EquipmentItem;
  recipientId?: HeroId;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  landX: number;
  landY: number;
  flyFromX?: number;
  flyFromY?: number;
  flyTimer?: number;
  flyDuration?: number;
  age: number;
  bounceDuration: number;
  phase: 'bounce' | 'ground' | 'fly_castle';
  groundTimer: number;
  seed: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  fontSize: number;
  vy: number;
  isCrit: boolean;
  critLabel: string;
}

export interface VisualEffect {
  type: string;
  x: number;
  y: number;
  radius?: number;
  maxRadius?: number;
  width?: number;
  maxWidth?: number;
  color?: string;
  life: number;
  maxLife: number;
  [key: string]: any;
}

export interface SkillStatusView {
  kind: 'passive' | 'skill1' | 'skill2' | 'ultimate';
  icon: string;
  name: string;
  reqLevel: number;
  unlocked: boolean;
  level: number;
  maxLevel: number;
  upgradeCost: number;
  cooldownRemaining: number;
  cooldownMax: number;
  statusText: string;
  cooling: boolean;
  desc: string;
  nextDesc?: string;
  canUpgrade?: boolean;
  skillPointsAvailable?: number;
  nextUpgradeReqLevel?: number | null;
}

export interface GameState {
  phase: 'TITLE_MENU' | 'STARTER_SELECT' | 'PLAYING';
  starterHeroId: HeroId | null;
  wave: number;
  waveTimer: number;
  spawnTimer: number;
  kills: number;
  gold: number;
  castleHp: number;
  castleMaxHp: number;
  castleRegenAcc: number;
  castleHitFlash: number;
  castleHealFlash: number;
  castleLevel: number;
  castleDefense: number;
  castleTurretLevel: number;
  castleTurretTimer: number;
  castleRegenLevel: number;
  castleGoldLevel: number;
  castleAuraLevel: number;
  castleModalOpen: boolean;
  heroUnlockModalOpen: boolean;
  paused: boolean;
  gameOver: boolean;
  surrendered?: boolean;
  selectedHeroId: HeroId;
  bagModalOpen: boolean;
  bagHeroId: HeroId | null;
  bagFilter: 'all' | SlotKey;
  inspectedItemId: number | null;
  inspectedEquippedSlot: SlotKey | null;
  nextItemId: number;
  time: number;
  enemiesSpawnedCount: number;
  speciesIndex: number;
  speciesKills: number;
  bossSpawnedForCurrentSpecies: boolean;
  bossDefeatedCount: number;
  infiniteCycle: number;
  stageStartWave: number;
  waveFocus: WaveFocusType;
  nextDeathOrder: number;
  stageRetryNerfStacks: number;
  subWaveIndex: number;
  subWaveRemainingToSpawn: number;
  subWavePauseTimer: number;
  waveClearPauseTimer: number;
  lootHeroQueue: HeroId[];
  selectedSquadHeroIds?: HeroId[];
  controlMode: 'auto' | 'manual';
  joystickVisibility: 'subtle' | 'medium' | 'bold';
  manualAutoAttack: boolean;
  skillsModalOpen: boolean;
  gameSpeed: 1 | 2 | 3 | 5;
  notice: string;
  noticeTimer: number;
  noviceRewindCount: number;
  rewindGuideActive: boolean;
  rewindFlashTimer: number;
  bagTutorialStep: 0 | 1 | 2 | 3 | 4;
  bagTutorialHeroId: HeroId | null;
  bossIncomingTimer?: number;
  bossIncomingMaxTimer?: number;
  bossIncomingHeroes?: BossIncomingPreview[];
  autoPilotEnabled?: boolean;
  autoPilotMaxHeroes?: 2 | 3 | 4;
  liveModeEnabled?: boolean;
  cameraBgEnabled?: boolean;
}

export interface BossIncomingPreview {
  heroId: HeroId;
  name: string;
  role: string;
  level: number;
  archetype: 'magic_tank' | 'phys_tank' | 'berserker';
  label: string;
  hp: number;
  atk: number;
  clonedFromPlayer: boolean;
  lane: number;
}

export type LiveSummonKind = 'likezinho' | 'rosinho';

export interface LiveSummon {
  id: number;
  kind: LiveSummonKind;
  ownerName: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  moveSpeed: number;
  attackRange: number;
  attackInterval: number;
  attackTimer: number;
  life: number;
  maxLife: number;
  facingSign: 1 | -1;
  animPhase: number;
  hitFlash: number;
  isMoving: boolean;
  lungeTimer: number;
  spawnAnim: number;
}

export type PartyGuestAction =
  | 'idle_dance'
  | 'dance'
  | 'sit'
  | 'attack'
  | 'climb'
  | 'jump_dive'
  | 'move';

export interface PartyGuest {
  id: number;
  key: string;
  username: string;
  spriteIdx: number;
  isVip: boolean;
  totalLikes: number;
  totalCoins: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  climbHeight: number;
  action: PartyGuestAction;
  actionTimer: number;
  seatIndex: number | null;
  facingSign: 1 | -1;
  animPhase: number;
  lungeTimer: number;
  attackTimer: number;
  jumpTimer: number;
  jumpDuration: number;
  jumpStartX: number;
  jumpStartY: number;
  jumpStartHeight: number;
  jumpTargetX: number;
  jumpTargetY: number;
  jumpIsDive: boolean;
  bubbleText: string | null;
  bubbleTimer: number;
  bubbleIsCommand: boolean;
  giftGlowTimer: number;
  commandCooldown: number;
  lastActiveAt: number;
}

export interface AirplaneBannerMessage {
  line1: string;
  line2: string;
  badge: string;
  kind: 'promo' | 'commands' | 'gift' | 'vip';
  expiresAt?: number;
}
