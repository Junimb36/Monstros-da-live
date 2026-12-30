import {
  EquipmentItem,
  Hero,
  HeroId,
  HeroTemplate,
  ItemBonusAffix,
  ItemBonusKey,
  RarityDef,
  SkillStatusView,
  SlotDef,
  SlotKey,
  SpeciesDef,
} from './types';

export const RARITIES: RarityDef[] = [
  { id: 'comum', name: 'Comum', weight: 40, mult: 1, sell: 16, color: '#e2e8f0' },
  { id: 'incomum', name: 'Incomum', weight: 28, mult: 2, sell: 32, color: '#22c55e' },
  { id: 'raro', name: 'Raro', weight: 16, mult: 4, sell: 64, color: '#3b82f6' },
  { id: 'epico', name: 'Épico', weight: 10, mult: 8, sell: 128, color: '#a855f7' },
  { id: 'lendario', name: 'Lendário', weight: 5, mult: 16, sell: 256, color: '#f59e0b' },
  { id: 'supremo', name: 'Supremo', weight: 2.5, mult: 32, sell: 512, color: '#ef4444' },
  { id: 'deus', name: 'Nível Deus', weight: 1, mult: 64, sell: 1024, color: '#ffffff' },
];

export const BASE_MAX_ATK_SPEED = 2.5;
export const ABS_MAX_ATK_SPEED = 5.0;

export function getFullSetBonus(hero: Pick<Hero, 'slots'>): {
  tier: 'lendario' | 'supremo' | 'deus' | null;
  atkSpeedBonus: number;
  label: string;
} {
  let minIdx = RARITIES.length;
  for (const sDef of SLOT_DEFS) {
    const it = hero.slots[sDef.key]?.item;
    if (!it) {
      return { tier: null, atkSpeedBonus: 0, label: '' };
    }
    const rIdx = RARITIES.findIndex((r) => r.id === it.rarityId);
    if (rIdx < 0) return { tier: null, atkSpeedBonus: 0, label: '' };
    if (rIdx < minIdx) minIdx = rIdx;
  }
  if (minIdx >= 6) return { tier: 'deus', atkSpeedBonus: 2.5, label: 'Set Deus (+2.5 Vel.Atq)' };
  if (minIdx >= 5) return { tier: 'supremo', atkSpeedBonus: 1.5, label: 'Set Supremo (+1.5 Vel.Atq)' };
  if (minIdx >= 4) return { tier: 'lendario', atkSpeedBonus: 0.5, label: 'Set Lendário (+0.5 Vel.Atq)' };
  return { tier: null, atkSpeedBonus: 0, label: '' };
}

export const SLOT_DEFS: SlotDef[] = [
  { key: 'weapon', label: 'Arma', icon: '⚔️' },
  { key: 'relic', label: 'Elmo', icon: '🪖' },
  { key: 'armor', label: 'Armadura', icon: '🦺' },
  { key: 'shield', label: 'Escudo / Manopla', icon: '🛡️' },
  { key: 'boots', label: 'Botas', icon: '👢' },
];

export function getSlotDisplayLabel(heroId: HeroId, slot: SlotKey): string {
  if (slot === 'weapon') {
    if (heroId === 'helena') return 'Arco';
    if (heroId === 'clesia') return 'Cajado';
    if (heroId === 'thiago') return 'Calçado';
    if (heroId === 'platini') return 'Fuzil Mágico';
    if (heroId === 'wilhinha') return 'Pistola de Água';
    if (heroId === 'mih') return 'Pistola / Fuzil';
    return 'Arma';
  }
  if (slot === 'relic') {
    if (heroId === 'clesia') return 'Tiara';
    if (heroId === 'platini' || heroId === 'mih') return 'Boina';
    if (heroId === 'wilhinha') return 'Óculos';
    return 'Elmo';
  }
  if (slot === 'armor') return heroId === 'platini' || heroId === 'mih' ? 'Colete' : heroId === 'wilhinha' ? 'Regata' : 'Armadura';
  if (slot === 'shield') {
    if (heroId === 'helena') return 'Manopla';
    if (heroId === 'henrique') return 'Escudo';
    if (heroId === 'bruna' || heroId === 'thiago') return 'Manopla';
    if (heroId === 'platini' || heroId === 'mih') return 'Algemas';
    if (heroId === 'wilhinha') return 'Reservatório';
    return 'Grimório';
  }
  return heroId === 'platini' || heroId === 'mih' ? 'Coturno' : heroId === 'wilhinha' ? 'Chinelo' : 'Botas';
}

export function getSlotItemIcon(heroId: HeroId, slot: SlotKey): string {
  if (slot === 'weapon') {
    if (heroId === 'helena') return '🏹';
    if (heroId === 'bruna') return '🗡️';
    if (heroId === 'henrique') return '🔨';
    if (heroId === 'thiago') return '👟';
    if (heroId === 'platini' || heroId === 'mih' || heroId === 'wilhinha') return '🔫';
    return '🪄';
  }
  if (slot === 'relic') return heroId === 'helena' ? '🪶' : heroId === 'clesia' ? '💎' : heroId === 'platini' || heroId === 'mih' ? '🧢' : heroId === 'wilhinha' ? '🥽' : '🪖';
  if (slot === 'armor') return '🦺';
  if (slot === 'shield') return heroId === 'helena' ? '🧤' : heroId === 'platini' || heroId === 'mih' ? '⛓️' : heroId === 'wilhinha' ? '🧪' : '🛡️';
  return '👢';
}

export function getHeroClassLabel(heroId: HeroId): string {
  switch (heroId) {
    case 'henrique':
      return 'Tank';
    case 'bruna':
      return 'Assassina';
    case 'thiago':
      return 'Lutador';
    case 'helena':
      return 'Arqueira';
    case 'clesia':
      return 'Maga';
    case 'platini':
      return 'Mago';
    case 'wilhinha':
      return 'Mago';
    case 'mih':
      return 'Atiradora';
    default:
      return 'Campeão';
  }
}

export function isMagicHeroId(heroId: HeroId): boolean {
  return heroId === 'clesia' || heroId === 'platini' || heroId === 'wilhinha';
}

export type WeaponBuildArchetype = 'archer' | 'gunner' | 'mage' | 'water' | 'melee';

export function getWeaponBuildArchetype(weaponHeroId: HeroId): WeaponBuildArchetype {
  if (weaponHeroId === 'helena') return 'archer';
  if (weaponHeroId === 'mih') return 'gunner';
  if (weaponHeroId === 'wilhinha') return 'water';
  if (weaponHeroId === 'clesia' || weaponHeroId === 'platini') return 'mage';
  return 'melee';
}

export const SPECIES_DEFS: SpeciesDef[] = [
  { id: 'slime', name: 'Slimezinho', bossName: 'Campeão Rival', killsRequired: 30, baseHp: 52, baseAtk: 4, speed: 38, gold: 32, bossMultHp: 18, bossMultAtk: 1.6, color: '#22c55e' },
  { id: 'snowman', name: 'Boneco de Neve', bossName: 'Campeão Rival', killsRequired: 32, baseHp: 146, baseAtk: 9, speed: 50, gold: 47, bossMultHp: 34, bossMultAtk: 2.15, color: '#bae6fd' },
  { id: 'polar_bear', name: 'Filhote de Urso Polar', bossName: 'Campeão Rival', killsRequired: 34, baseHp: 238, baseAtk: 14, speed: 60, gold: 58, bossMultHp: 42, bossMultAtk: 2.6, color: '#e0f2fe' },
  { id: 'spider', name: 'Aranha Sombria', bossName: 'Campeão Rival', killsRequired: 36, baseHp: 430, baseAtk: 23, speed: 74, gold: 72, bossMultHp: 62, bossMultAtk: 3.15, color: '#9333ea' },
  { id: 'dragon_egg', name: 'Ovos de Dragão', bossName: 'Campeão Rival', killsRequired: 38, baseHp: 650, baseAtk: 32, speed: 58, gold: 90, bossMultHp: 66, bossMultAtk: 3.25, color: '#f59e0b' },
  { id: 'dragon_mother', name: 'Draconiano', bossName: 'Campeão Rival', killsRequired: 40, baseHp: 940, baseAtk: 42, speed: 66, gold: 115, bossMultHp: 72, bossMultAtk: 3.35, color: '#ef4444' },
  { id: 'scarab_wraith', name: 'Escaravelho Arcano', bossName: 'Campeão Rival', killsRequired: 42, baseHp: 1340, baseAtk: 53, speed: 65, gold: 144, bossMultHp: 76, bossMultAtk: 3.45, color: '#eab308' },
  { id: 'magma_golem', name: 'Elemental de Brasa', bossName: 'Campeão Rival', killsRequired: 44, baseHp: 1860, baseAtk: 66, speed: 52, gold: 176, bossMultHp: 82, bossMultAtk: 3.6, color: '#f97316' },
  { id: 'chimera', name: 'Fera Quimérica', bossName: 'Campeão Rival', killsRequired: 46, baseHp: 2540, baseAtk: 83, speed: 72, gold: 212, bossMultHp: 86, bossMultAtk: 3.75, color: '#ec4899' },
  { id: 'lich_knight', name: 'Guarda Ossos', bossName: 'Campeão Rival', killsRequired: 48, baseHp: 3420, baseAtk: 102, speed: 66, gold: 256, bossMultHp: 92, bossMultAtk: 3.9, color: '#38bdf8' },
  { id: 'brood', name: 'Cria da Ninhada', bossName: 'Campeão Rival', killsRequired: 50, baseHp: 4600, baseAtk: 128, speed: 70, gold: 313, bossMultHp: 100, bossMultAtk: 4.15, color: '#a855f7' },
];

export function getStageKillsRequired(speciesIndex: number, infiniteCycle = 0): number {
  const sp = SPECIES_DEFS[Math.max(0, Math.min(SPECIES_DEFS.length - 1, speciesIndex || 0))];
  const base = sp?.killsRequired || 30;
  if (infiniteCycle <= 0) return base;
  return Math.min(60, base + Math.min(10, infiniteCycle * 4));
}

// Ordem estratégica de exibição: Tank, Mercenária, Lutador, Arqueira, Sacerdotisa
export const HERO_TEMPLATES: HeroTemplate[] = [
  {
    id: 'henrique',
    name: 'Junim',
    role: 'Tank',
    lane: 1,
    baseX: 206,
    baseHp: 420,
    baseAtk: 44,
    baseArmor: 18,
    baseMr: 16,
    baseSpeed: 88,
    attackRange: 74,
    attackInterval: 1.35,
    manaRegen: 0,
    maxMana: 100,
    recruitCost: 75,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: 'Conversão Titânica',
    passiveDesc: 'Converte atributos não-tank em Vida Máx, reflete dano baseado em Defesa/RM e faz ataques mágicos em área.',
    skill1Title: 'Provocar',
    skill1Desc: 'Atrai os inimigos da arena para focarem no Junim.',
    skill1Cooldown: 8,
    skill2Title: 'Refletir (Flexão)',
    skill2Desc: 'Faz flexões reduzindo o dano sofrido e refletindo dano. Ganha +0,5% de Vida Máxima permanente a cada uso.',
    skill2Cooldown: 12,
    ultimateTitle: 'Salto da Placa ETEO',
    ultimateDesc: 'Alterna após Provocar e Refletir: corre e escala a placa, gira no alto e salta causando 5x da Vida Máxima em área (custa 50% da Vida Atual).',
    ultimateCooldown: 24,
    itemNames: {
      weapon: ['Clava Pesada', 'Maça de Ferro', 'Martelo de Guerra', 'Quebra-Ossos', 'Martelo Titânico', 'Martelo Supremo', 'Malho do Colosso Imortal'],
      armor: ['Placas de Ferro', 'Cota de Aço', 'Couraça Bastilha', 'Armadura Colossal', 'Égide do Colosso', 'Armadura Suprema', 'Bastião da Égide Eterna'],
      shield: ['Escudão de Carvalho', 'Pavês Reforçado', 'Escudo da Torre', 'Baluarte de Aço', 'Escudão Soberano', 'Escudo Supremo', 'Muralha dos Cinco Reinos'],
      relic: ['Elmo de Guarda', 'Elmo de Ferro', 'Elmo da Muralha', 'Elmo de Pedra', 'Coroa do Titã', 'Elmo Supremo', 'Elmo do Titã Inabalável'],
      boots: ['Grevas Pesadas', 'Grevas de Marcha', 'Grevas do Guardião', 'Passos de Ferro', 'Grevas do Colosso', 'Grevas Supremas', 'Botas do Terremoto Dourado'],
    },
  },
  {
    id: 'bruna',
    name: 'Bruna',
    role: 'Mercenária',
    lane: 2,
    baseX: 224,
    baseHp: 240,
    baseAtk: 21,
    baseArmor: 6,
    baseMr: 6,
    baseSpeed: 128,
    attackRange: 66,
    attackInterval: 1.0,
    manaRegen: 0,
    maxMana: 200,
    recruitCost: 55,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: 'Frenesi',
    passiveDesc: 'Acumula velocidade de ataque até o limite de 2.5/s (até 5.0/s com Set Deus) e rouba vida em combate.',
    skill1Title: 'Adaga & Teleporte',
    skill1Desc: 'Lança uma adaga perfurante até o alvo mais distante, atordoa e teleporta até ele.',
    skill1Cooldown: 9,
    skill2Title: 'Chute Giratório',
    skill2Desc: 'Avança levemente em direção ao maior grupo de inimigos em chutes giratórios; cada golpe causa 120% do dano de ataque em área.',
    skill2Cooldown: 14,
    ultimateTitle: 'Explosão de Clones',
    ultimateDesc: 'Explode ao redor e cria clones com parte dos atributos que lutam apenas com ataques básicos.',
    ultimateCooldown: 22,
    itemNames: {
      weapon: ['Adagas de Aço', 'Lâminas Sombrias', 'Estiletes da Maré', 'Garras Solares', 'Adagas do Crepúsculo', 'Adaga Suprema', 'Adaga da Deusa Bruna'],
      armor: ['Peitoral de Couro', 'Couraça Reforçada', 'Armadura de Caça', 'Couraça da Brisa', 'Armadura Solar', 'Armadura Suprema', 'Manto da Noite Carmesim'],
      shield: ['Manopla de Ferro', 'Manopla Veloz', 'Manopla da Maré', 'Manopla Solar', 'Manopla Sombria', 'Manopla Suprema', 'Garras do Eclipse Veloz'],
      relic: ['Elmo Sombrio', 'Elmo de Caça', 'Elmo de Aço', 'Elmo Veloz', 'Coroa Solar', 'Coroa Suprema', 'Diadema das Sombras Vivas'],
      boots: ['Grevas Ágeis', 'Grevas de Couro', 'Grevas Sombrias', 'Grevas da Maré', 'Grevas do Vento', 'Grevas Supremas', 'Passos do Vendaval Silencioso'],
    },
  },
  {
    id: 'thiago',
    name: 'Claudim',
    role: 'Lutador',
    lane: 0,
    baseX: 184,
    baseHp: 235,
    baseAtk: 20,
    baseArmor: 7,
    baseMr: 8,
    baseSpeed: 148,
    attackRange: 66,
    attackInterval: 0.95,
    manaRegen: 0,
    maxMana: 100,
    recruitCost: 140,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: 'Ginga Brutal',
    passiveDesc: '10% de chance em ataques básicos ou habilidades de causar dano dobrado (2x, não crítico) e roubar 35% desse dano em vida.',
    skill1Title: 'Chute Alto',
    skill1Desc: 'Chuta o inimigo bem alto e o arremessa contra o maior grupo, atordoando por 2s.',
    skill1Cooldown: 10,
    skill2Title: 'Salto & Giro',
    skill2Desc: 'Pula pelo escudo do Junim, cai em parkour e gira as pernas atingindo a área.',
    skill2Cooldown: 15,
    ultimateTitle: 'Roda Suprema do Dragão',
    ultimateDesc: 'Avança por 3s aplicando uma sequência rápida de golpes em área que arrasta e empurra os inimigos à sua frente, finalizando com chute de impacto e stun.',
    ultimateCooldown: 23,
    itemNames: {
      weapon: ['Chinelo Reforçado', 'Tênis de Combate', 'Bota do Mestre', 'Sapatilha Rúnica', 'Calçado Celestial', 'Calçado Supremo', 'Pisante do Dragão Ascendente'],
      armor: ['Couraça de Treino', 'Peitoral de Aço', 'Armadura de Batalha', 'Couraça do Mestre', 'Armadura de Roda', 'Armadura Suprema', 'Couraça do Punho Invicto'],
      shield: ['Braçadeira de Ferro', 'Manopla Trançada', 'Manopla de Impacto', 'Manopla Dourada', 'Manopla Sagrada', 'Manopla Suprema', 'Faixas do Trovão Dourado'],
      relic: ['Elmo de Treino', 'Elmo da Roda', 'Elmo da Mandinga', 'Elmo de Guerra', 'Coroa do Mestre', 'Coroa Suprema', 'Coroa da Ginga Suprema'],
      boots: ['Grevas de Treino', 'Grevas Leves', 'Grevas de Impacto', 'Grevas Velozes', 'Grevas de Vento', 'Grevas Supremas', 'Passadas do Meteoro Vivo'],
    },
  },
  {
    id: 'helena',
    name: 'Helena',
    role: 'Arqueira',
    lane: 0,
    baseX: 126,
    baseHp: 190,
    baseAtk: 19,
    baseArmor: 4,
    baseMr: 5,
    baseSpeed: 104,
    attackRange: 99999,
    attackInterval: 1.0,
    manaRegen: 0,
    maxMana: 150,
    recruitCost: 55,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: '+ATK por Distância',
    passiveDesc: 'Aumenta o dano linearmente pela distância do inimigo: até +15% (Nv.1), +30% (Nv.2) ou +45% (Nv.3).',
    skill1Title: 'Saraivada de Tiros',
    skill1Desc: 'Executa uma saraivada de tiros contínuos com a besta enquanto durar a pose de habilidade.',
    skill1Cooldown: 10,
    skill2Title: 'Flecha de Stun',
    skill2Desc: 'Dispara uma flecha pesada que explode em área e atordoa os inimigos por 3s.',
    skill2Cooldown: 15,
    ultimateTitle: 'Julgamento Celestial',
    ultimateDesc: 'Abre um selo solar nos céus invocando 7 flechas meteóricas gigantes que explodem em área, causam lentidão de 45% e queimam o solo.',
    ultimateCooldown: 22,
    itemNames: {
      weapon: ['Arco Curto', 'Arco de Caça', 'Arco Longo', 'Arco da Tempestade', 'Arco Celeste', 'Arco Supremo', 'Arco da Deusa Helena'],
      armor: ['Couraça Leve', 'Peitoral de Caçadora', 'Couraça de Plumas', 'Armadura do Vento', 'Armadura da Caçadora', 'Armadura Suprema', 'Túnica das Asas Solares'],
      shield: ['Manopla Leve', 'Manopla de Couro', 'Manopla de Prata', 'Manopla do Vento', 'Manopla Celestial', 'Manopla Suprema', 'Braçadeira da Mira Astral'],
      relic: ['Elmo de Falcão', 'Visor de Águia', 'Elmo de Cristal', 'Elmo Precisão', 'Elmo da Caçadora', 'Coroa Suprema', 'Olhar da Fênix Celeste'],
      boots: ['Grevas de Trilha', 'Grevas Leves', 'Grevas de Patrulha', 'Grevas Silenciosas', 'Grevas do Vento', 'Grevas Supremas', 'Sandálias do Horizonte Infinito'],
    },
  },
  {
    id: 'clesia',
    name: 'Luiza',
    role: 'Maga',
    lane: 2,
    baseX: 104,
    baseHp: 225,
    baseAtk: 21,
    baseArmor: 5,
    baseMr: 12,
    baseSpeed: 106,
    attackRange: 99999,
    attackInterval: 1.4286,
    manaRegen: 0,
    maxMana: 40,
    recruitCost: 220,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: 'Milagre Arcano',
    passiveDesc: 'Ao conjurar qualquer habilidade, tem 50% de chance de ressuscitar um aliado morto e aplica Fé (cura/s e redução de dano).',
    skill1Title: 'Raio de Luz',
    skill1Desc: 'Um feixe de luz cai no aliado com menos vida, curando-o e explodindo no chão com dano mágico em área.',
    skill1Cooldown: 6,
    skill2Title: 'Ursinho Explosivo',
    skill2Desc: 'Arremessa um ursinho de pelúcia que explode em área com dano mágico, lentidão (mov. e vel. de ataque) e cura um aliado.',
    skill2Cooldown: 10,
    ultimateTitle: 'Pedra de Gelo',
    ultimateDesc: 'Lança uma única pedra de gelo que causa dano mágico em área e aplica lentidão nos inimigos atingidos.',
    ultimateCooldown: 24,
    itemNames: {
      weapon: ['Cajado de Luz', 'Báculo Sagrado', 'Cetro da Deusa', 'Cajado de Cristal', 'Cajado da Aurora', 'Cajado Supremo', 'Cajado da Primeira Alvorada'],
      armor: ['Couraça Rúnica', 'Manto Sagrado', 'Couraça Sagrada', 'Armadura Celestial', 'Armadura da Deusa', 'Armadura Suprema', 'Veste do Sol Nascente'],
      shield: ['Tomo de Luz', 'Orbe Sagrado', 'Cálice Sagrado', 'Grimório da Deusa', 'Relíquia da Aurora', 'Orbe Supremo', 'Cálice da Graça Eterna'],
      relic: ['Tiara de Luz', 'Lágrima da Deusa', 'Coroa de Prata', 'Halo Purificador', 'Diadema da Deusa', 'Coroa Suprema', 'Auréola do Serafim Puro'],
      boots: ['Grevas de Luz', 'Grevas Puras', 'Grevas Sagradas', 'Grevas da Deusa', 'Grevas da Aurora', 'Grevas Supremas', 'Passos de Luz Serena'],
    },
  },
  {
    id: 'platini',
    name: 'Platini',
    role: 'Mago',
    lane: 1,
    baseX: 118,
    baseHp: 220,
    baseAtk: 24,
    baseArmor: 6,
    baseMr: 11,
    baseSpeed: 108,
    attackRange: 99999,
    attackInterval: 1.4286,
    manaRegen: 0,
    maxMana: 50,
    recruitCost: 240,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: 'Balística Acrobática',
    passiveDesc: 'Após o salto/mergulho tático de recuo, zera a recarga do ataque básico para disparar 2 tiros em seguida, sendo o 2º com dano mágico aumentado e explosão em área.',
    skill1Title: 'Saque Rápido',
    skill1Desc: 'Cruza os braços por 1,5s para conjurar, troca do rifle para a pistola e descarrega 6 disparos rápidos mágicos (AP), voltando ao rifle.',
    skill1Cooldown: 8,
    skill2Title: 'Drone Laser',
    skill2Desc: 'Cruza os braços por 2s para invocar um drone amarelo que circula livremente atirando lasers vermelhos mágicos (2.5/s, escala com AP) por 5s/7s/9s.',
    skill2Cooldown: 25,
    ultimateTitle: 'Drone de Assalto',
    ultimateDesc: 'Um grande drone azul emerge de trás da feira perto do castelo, dispara 6 tiros mágicos que explodem em área crescente com lentidão e sai.',
    ultimateCooldown: 60,
    itemNames: {
      weapon: ['Fuzil Tático', 'Carabina Arcana', 'Rifle Esmeralda', 'Fuzil de Plasma', 'Rifle Estelar', 'Fuzil Supremo', 'Fuzil Arcano do Platini'],
      armor: ['Colete Leve', 'Colete Balístico', 'Colete Tático', 'Colete Blindado', 'Colete Esmeralda', 'Colete Supremo', 'Égide Tática Esmeralda'],
      shield: ['Coldre Reforçado', 'Algemas de Aço', 'Algemas Rúnicas', 'Contenção Arcana', 'Selo Tático', 'Algemas Supremas', 'Algemas da Contenção Eterna'],
      relic: ['Boina Padrão', 'Boina Tática', 'Boina da Ronda', 'Boina de Comando', 'Boina Esmeralda', 'Boina Suprema', 'Boina do Comandante Astral'],
      boots: ['Coturno Simples', 'Coturno Tático', 'Coturno de Aço', 'Coturno Rúnico', 'Coturno Esmeralda', 'Coturno Supremo', 'Coturno do Trovão Verde'],
    },
  },
  {
    id: 'mih',
    name: 'Mirsileide',
    role: 'Atiradora Física',
    lane: 1,
    baseX: 112,
    baseHp: 245,
    baseAtk: 34,
    baseArmor: 9,
    baseMr: 10,
    baseSpeed: 132,
    attackRange: 460,
    attackInterval: 0.88,
    manaRegen: 0,
    maxMana: 150,
    recruitCost: 260,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: 'Instinto de Caça',
    passiveDesc: 'Cada ataque básico acumula até 8 cargas de foco (+Dano Físico, +Crítico e +Penetração de Armadura). No máximo, cada 3º disparo dispara uma Rajada Letal dupla crítica.',
    skill1Title: 'Granada Criogênica',
    skill1Desc: 'Com arremesso de beisebol, lança uma granada tática que explode em área causando dano físico e congelando os inimigos por 2.2s/2.8s/3.4s.',
    skill1Cooldown: 12,
    skill2Title: 'Chicote & Chute',
    skill2Desc: 'Estende o chicote até o inimigo, puxa para perto e alterna entre Chute Frontal e Golpe Lateral arremessando o alvo até o canto da tela.',
    skill2Cooldown: 13,
    ultimateTitle: 'Código Zero: Viatura',
    ultimateDesc: 'Mirsileide mergulha taticamente enquanto uma viatura 3D com sirenes atravessa a pista atropelando, congelando e arremessando os inimigos.',
    ultimateCooldown: 48,
    itemNames: {
      weapon: ['Pistola 9mm', 'Pistola Tática', 'Pistola Dupla', 'Submetralhadora', 'Carabina Física', 'Fuzil de Precisão', 'Canhão de Mão da Mirsileide'],
      armor: ['Colete Leve', 'Colete Policial', 'Colete Tático', 'Colete Blindado', 'Colete Violeta', 'Colete Supremo', 'Couraça Código Zero'],
      shield: ['Coldre Simples', 'Algemas de Aço', 'Luvas de Tiro', 'Coldre Duplo', 'Selo da Justiça', 'Coldre Supremo', 'Coldre da Capitã B36'],
      relic: ['Boina Padrão', 'Boina Tática', 'Mira Holográfica', 'Visor de Precisão', 'Boina Violeta', 'Mira Suprema', 'Boina da Capitã B36'],
      boots: ['Bota Tática', 'Coturno Policial', 'Coturno Ágil', 'Coturno de Corrida', 'Coturno Violeta', 'Coturno Supremo', 'Passos da Meia-Lua'],
    },
  },
  {
    id: 'wilhinha',
    name: 'Wilhinha',
    role: 'Mago',
    lane: 1,
    baseX: 116,
    baseHp: 215,
    baseAtk: 23,
    baseArmor: 5,
    baseMr: 12,
    baseSpeed: 112,
    attackRange: 99999,
    attackInterval: 1.4286,
    manaRegen: 0,
    maxMana: 70,
    recruitCost: 230,
    unlockCastleLevel: 1,
    starterOption: true,
    passiveTitle: 'Veneno Tóxico',
    passiveDesc: 'Seus ataques de água e habilidades acumulam até 6 cargas de veneno mágico (5s), causando dano contínuo balanceado (com limite justo contra chefões).',
    skill1Title: 'Bexiga Venenosa',
    skill1Desc: 'Lança uma bexiga de água envenenada que explode em área, aplica +2 cargas de veneno e deixa uma poça tóxica (3.5s) que causa lentidão e veneno.',
    skill1Cooldown: 8,
    skill2Title: 'Jato Corrosivo',
    skill2Desc: 'Dispara uma rajada ampla de água ácida que causa dano mágico em área, reduz a velocidade dos inimigos e aplica +2 cargas de veneno.',
    skill2Cooldown: 12,
    ultimateTitle: 'Dilúvio Tóxico',
    ultimateDesc: 'Inunda o maior grupo de inimigos com uma onda venenosa gigante, detonando as cargas de veneno acumuladas para dano explosivo e aplicando +3 cargas.',
    ultimateCooldown: 26,
    itemNames: {
      weapon: ['Pistola de Água', 'Super Jato', 'Lança-Água Verde', 'Hidro Tóxico', 'Canhão Venenoso', 'Pistola Suprema', 'Hidro-B36 Tóxico Supremo'],
      armor: ['Regata Leve', 'Colete Impermeável', 'Traje de Borracha', 'Veste Tóxica', 'Manto Ácido', 'Armadura Suprema', 'Veste da Maré Venenosa'],
      shield: ['Cantil Verde', 'Bexiga Reforçada', 'Tanque Pressurizado', 'Ampola Ácida', 'Reservatório Tóxico', 'Tanque Supremo', 'Coração do Dilúvio Verde'],
      relic: ['Óculos de Sol', 'Óculos de Mergulho', 'Visor Químico', 'Máscara Leve', 'Coroa Esmeralda', 'Visor Supremo', 'Diadema da Chuva Ácida'],
      boots: ['Chinelo Leve', 'Sandália Ágil', 'Botinha de Chuva', 'Galocha Tóxica', 'Passo Ácido', 'Grevas Supremas', 'Passos da Poça Eterna'],
    },
  },
];

export const PASSIVE_UNLOCK_LEVEL = 10;
export const SKILL1_UNLOCK_LEVEL = 20;
export const SKILL2_UNLOCK_LEVEL = 30;
export const ULTIMATE_UNLOCK_LEVEL = 40;
export const MAX_SKILL_LEVEL = 3;
export const FIRST_SKILL_UPGRADE_LEVEL = 50;
export const SKILL_UPGRADE_LEVEL_STEP = 5;

export function getHeroSkillUpgradesEarned(hero: Hero): number {
  const lvl = getHeroLevel(hero);
  if (lvl < FIRST_SKILL_UPGRADE_LEVEL) return 0;
  return 1 + Math.floor((lvl - FIRST_SKILL_UPGRADE_LEVEL) / SKILL_UPGRADE_LEVEL_STEP);
}

export function getHeroSkillUpgradesUsed(hero: Hero): number {
  return (
    Math.max(0, (hero.passiveLevel || 1) - 1) +
    Math.max(0, (hero.skill1Level || 1) - 1) +
    Math.max(0, (hero.skill2Level || 1) - 1) +
    Math.max(0, (hero.ultimateLevel || 1) - 1)
  );
}

export function getHeroSkillUpgradePoints(hero: Hero): number {
  return Math.max(0, getHeroSkillUpgradesEarned(hero) - getHeroSkillUpgradesUsed(hero));
}

export function getNextSkillUpgradeLevel(hero: Hero): number | null {
  const maxTotalUpgrades = 4 * (MAX_SKILL_LEVEL - 1);
  if (getHeroSkillUpgradesEarned(hero) >= maxTotalUpgrades) return null;
  const lvl = getHeroLevel(hero);
  if (lvl < FIRST_SKILL_UPGRADE_LEVEL) return FIRST_SKILL_UPGRADE_LEVEL;
  return FIRST_SKILL_UPGRADE_LEVEL + getHeroSkillUpgradesEarned(hero) * SKILL_UPGRADE_LEVEL_STEP;
}

export function getHeroSkillUpgradeCost(
  kind: 'passive' | 'skill1' | 'skill2' | 'ultimate',
  skillLevel: number
): number {
  const cur = Math.max(1, skillLevel || 1);
  if (cur >= MAX_SKILL_LEVEL) return 0;
  if (kind === 'passive') return cur === 1 ? 85 : 195;
  if (kind === 'skill1') return cur === 1 ? 115 : 245;
  if (kind === 'skill2') return cur === 1 ? 150 : 320;
  return cur === 1 ? 210 : 440;
}

export function getHeroSkillCooldown(heroId: HeroId, which: 1 | 2 | 3, skillLevel = 1): number {
  const tpl = HERO_TEMPLATES.find((t) => t.id === heroId);
  const base = tpl
    ? which === 1
      ? tpl.skill1Cooldown
      : which === 2
        ? tpl.skill2Cooldown
        : tpl.ultimateCooldown
    : 10;
  const lvl = Math.max(1, Math.min(MAX_SKILL_LEVEL, skillLevel || 1));
  if (lvl === 1) return base;
  if (lvl === 2) return Number((base * 0.88).toFixed(1));
  return Number((base * 0.75).toFixed(1));
}

export function getHeroLevel(hero: Hero): number {
  return Math.max(1, hero.level || 1);
}

export function getHeroLevelUpCost(level: number): number {
  return Math.round(12 * Math.pow(1.12, Math.max(1, level) - 1));
}

export function isHeroPassiveUnlocked(hero: Hero): boolean {
  return getHeroLevel(hero) >= PASSIVE_UNLOCK_LEVEL;
}

export function isHeroSkillUnlocked(hero: Hero, skillNumber: 1 | 2 | 3): boolean {
  const lvl = getHeroLevel(hero);
  if (skillNumber === 1) return lvl >= SKILL1_UNLOCK_LEVEL;
  if (skillNumber === 2) return lvl >= SKILL2_UNLOCK_LEVEL;
  return lvl >= ULTIMATE_UNLOCK_LEVEL;
}

export function getSlotUpgradeCost(slotLevel: number): number {
  return Math.round(16 * Math.pow(1.19, Math.max(1, slotLevel) - 1));
}

export function getSlotUpgradeMultiplier(slotLevel: number): number {
  return 1 + (Math.max(1, slotLevel) - 1) * 0.24;
}

export function getCastleUpgradeCost(level: number): number {
  return Math.round(45 * Math.pow(1.175, Math.max(1, level) - 1));
}

export function getCastleTurretUpgradeCost(level: number): number {
  return Math.round(50 * Math.pow(1.24, Math.max(0, level)));
}

export function getCastleRegenUpgradeCost(level: number): number {
  return Math.round(42 * Math.pow(1.22, Math.max(1, level) - 1));
}

export function getCastleGoldUpgradeCost(level: number): number {
  return Math.round(55 * Math.pow(1.25, Math.max(1, level) - 1));
}

export function getCastleAuraUpgradeCost(level: number): number {
  return Math.round(75 * Math.pow(1.26, Math.max(0, level)));
}

export function getCastleRepairCost(castleHp: number, castleMaxHp: number): number {
  const missing = Math.max(0, castleMaxHp - castleHp);
  if (missing <= 0) return 0;
  return Math.max(15, Math.round(missing * 0.08));
}

export function rollRarity(minRank = 0, maxRank = RARITIES.length - 1, luckPct = 0): RarityDef {
  const minR = Math.max(0, Math.min(RARITIES.length - 1, minRank));
  const maxR = Math.max(minR, Math.min(RARITIES.length - 1, maxRank));

  // Se Nível Deus (índice 6) estiver liberado nesta faixa, 1% de chance rígida (levemente escalada por Sorte)
  if (maxR >= 6) {
    const godChance = Math.min(0.025, 0.01 * (1 + Math.max(0, luckPct)));
    if (Math.random() < godChance) {
      return RARITIES[6];
    }
  }

  const effectiveMax = maxR >= 6 ? 5 : maxR;
  const eligible = RARITIES.slice(minR, effectiveMax + 1);
  const luckBias = Math.max(0, luckPct);
  const weights = eligible.map((r, idx) => r.weight * (1 + idx * luckBias * 0.65));
  const total = weights.reduce((acc, w) => acc + w, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < eligible.length; i++) {
    if (roll < weights[i]) return eligible[i];
    roll -= weights[i];
  }
  return eligible[0];
}

export function rollDropRarityForStage(
  speciesIndex: number,
  isBoss: boolean,
  infiniteCycle = 0,
  luckPct = 0
): RarityDef {
  // Progressão rígida de drops:
  // - Slimes (estágio 0): até Incomum
  // - Bonecos de Neve (estágio 1) e Ursos Polares (estágio 2): até Épico
  // - Estágios 3..9: desbloqueia Raro -> Épico -> Lendário gradualmente
  // - Chefão Final (estágio 10) ou Modo Infinito (ciclo >= 1): libera Lendário, Supremo vermelho e 1% Nível Deus
  if (infiniteCycle >= 1) {
    const minRank = isBoss ? 3 : 1;
    const maxRank = isBoss ? 6 : 5;
    return rollRarity(minRank, maxRank, luckPct);
  }
  if (speciesIndex <= 0) {
    return rollRarity(isBoss ? 1 : 0, 1, luckPct);
  }
  if (speciesIndex <= 2) {
    return rollRarity(isBoss ? 1 : 0, 3, luckPct);
  }
  if (speciesIndex <= 4) {
    return rollRarity(isBoss ? 2 : 0, 3, luckPct);
  }
  if (speciesIndex <= 9) {
    return rollRarity(isBoss ? 2 : 1, 4, luckPct);
  }
  // Chefão Final (estágio 10 / Ninhada): libera Lendário, Supremo vermelho e 1% Nível Deus
  return rollRarity(isBoss ? 4 : 2, isBoss ? 6 : 5, luckPct);
}

const ITEM_BONUS_POOL: ItemBonusKey[] = ['crit', 'critDmg', 'burn', 'stun', 'fury', 'luck'];

function rollRandomItemBonuses(rIdx: number): ItemBonusAffix[] {
  // 1 a 6 bônus aleatórios conforme a raridade:
  // Comum=1, Incomum=2, Raro=3, Épico=4, Lendário=5, Supremo=6, Deus=6
  const count = Math.min(6, rIdx >= 5 ? 6 : rIdx + 1);
  const pool = [...ITEM_BONUS_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const chosen = pool.slice(0, count);
  const tierScale = [1, 1.5, 2.25, 3.4, 5.0, 7.5, 12.0][rIdx] || 1;
  const jitter = () => 0.92 + Math.random() * 0.16;

  return chosen.map((key) => {
    if (key === 'crit') {
      const val = Number((0.02 * tierScale * jitter()).toFixed(3));
      return { key, label: 'Crítico', value: val };
    }
    if (key === 'critDmg') {
      const val = Number((0.12 * tierScale * jitter()).toFixed(2));
      return { key, label: 'Dano Crítico', value: val };
    }
    if (key === 'burn') {
      const val = Number((0.005 * tierScale * jitter()).toFixed(4));
      return { key, label: 'Queimadura % HP', value: val };
    }
    if (key === 'stun') {
      const val = Number((0.022 * tierScale * jitter()).toFixed(3));
      return { key, label: 'Stun', value: val };
    }
    if (key === 'fury') {
      const val = Number((0.045 * tierScale * jitter()).toFixed(3));
      return { key, label: 'Fúria', value: val };
    }
    const val = Number((0.04 * tierScale * jitter()).toFixed(3));
    return { key, label: 'Sorte', value: val };
  });
}

export function createEquipmentItem(
  heroTemplate: HeroTemplate,
  slotKey: SlotKey,
  rarityObj: RarityDef,
  levelHint = 1,
  nextId: number
): EquipmentItem {
  const names = heroTemplate.itemNames[slotKey] || ['Equipamento'];
  const rIdx = Math.max(0, RARITIES.findIndex((r) => r.id === rarityObj.id));
  const itemName = names[Math.min(names.length - 1, rIdx)];
  // Dobra estritamente (2x por raridade) para atributos base; bônus de nível limitado a +60% para que uma raridade menor NUNCA supere a maior.
  const rarityMult = Math.pow(2, rIdx);
  const levelScale = 1 + Math.min(0.6, Math.max(0, levelHint - 1) * 0.03);
  const scale = rarityMult * levelScale;
  const speedTierScale = [1, 1.35, 1.8, 2.4, 3.2, 4.2, 5.6][rIdx] || 1;
  const isTank = heroTemplate.id === 'henrique';
  const isArcher = heroTemplate.id === 'helena';
  const isAssassin = heroTemplate.id === 'bruna';
  const isFighter = heroTemplate.id === 'thiago';

  // Atributos fixos travados por slot
  let atkBonus = 0;
  let hpBonus = 0;
  let armorBonus = 0;
  let speedBonus = 0;
  let atkSpeedBonus = 0;
  let critChanceBonus = 0;
  let critDmgBonus = 0;
  let regenPerSec = 0;
  let regenPctPerSec = 0;
  let lifestealBonus = 0;
  let specialEffectId: EquipmentItem['specialEffectId'];
  let specialDesc: string | undefined;

  if (isArcher) {
    const archerWeaponAtkSpd = [0.16, 0.34, 0.56, 0.82, 1.15, 1.65, 2.35];
    const archerGloveAtkSpd = [0.10, 0.24, 0.38, 0.58, 0.82, 1.04, 1.25];
    const archerBootAtkSpd = [0.10, 0.20, 0.34, 0.50, 0.72, 0.92, 1.12];

    if (slotKey === 'weapon') {
      atkBonus = Math.round(14 * scale);
      atkSpeedBonus = Number((archerWeaponAtkSpd[rIdx] ?? 0.16).toFixed(2));
      if (rarityObj.id === 'deus') {
        atkBonus = Math.round(atkBonus * 1.55);
        specialEffectId = 'arco_deus';
        specialDesc = '20% atirar em 2 alvos · 5% Lentidão 60% · 5% -1% HP máx do alvo';
      }
    } else if (slotKey === 'armor') {
      hpBonus = Math.round(64 * scale);
      armorBonus = Math.round(6.5 * scale);
    } else if (slotKey === 'relic') {
      hpBonus = Math.round(42 * scale);
      atkBonus = Math.round(6.5 * scale);
      armorBonus = Math.round(4 * scale);
    } else if (slotKey === 'shield') {
      atkBonus = Math.round(7.5 * scale);
      armorBonus = Math.round(3.5 * scale);
      atkSpeedBonus = Number((archerGloveAtkSpd[rIdx] ?? 0.1).toFixed(2));
    } else if (slotKey === 'boots') {
      speedBonus = Math.round(8 * speedTierScale);
      atkSpeedBonus = Number((archerBootAtkSpd[rIdx] ?? 0.1).toFixed(2));
      hpBonus = Math.round(28 * scale);
    }
  } else if (isAssassin) {
    if (slotKey === 'weapon') {
      atkBonus = Math.round(16 * scale);
      if (rarityObj.id === 'deus') {
        atkBonus = Math.round(atkBonus * 1.38);
        lifestealBonus = 0.10;
        specialEffectId = 'adaga_deus';
        specialDesc = '+10% Roubo de Vida · 10% 2x dano (-5% HP) · 5% Tudo ou Nada (2x dano, +50% dano recebido 3s)';
      }
    } else if (slotKey === 'armor') {
      hpBonus = Math.round(76 * scale);
      armorBonus = Math.round(6 * scale);
    } else if (slotKey === 'shield') {
      atkBonus = Math.round(10 * scale);
      armorBonus = Math.round(4.5 * scale);
    } else if (slotKey === 'relic') {
      atkBonus = Math.round(10 * scale);
      hpBonus = Math.round(46 * scale);
      armorBonus = Math.round(3.2 * scale);
    } else if (slotKey === 'boots') {
      speedBonus = Math.round(11 * speedTierScale);
      hpBonus = Math.round(40 * scale);
    }
  } else if (isTank) {
    if (slotKey === 'weapon') {
      atkBonus = Math.round(12 * scale);
      hpBonus = Math.round(92 * scale);
      if (rarityObj.id === 'deus') {
        atkBonus = Math.round(atkBonus * 1.35);
        hpBonus = Math.round(hpBonus * 1.25);
        specialEffectId = 'martelo_deus';
        specialDesc = '15% Martelada Sísmica em área (1.8x dano + atordoa 1.2s)';
      }
    } else if (slotKey === 'armor') {
      hpBonus = Math.round(205 * scale);
      armorBonus = Math.round(9.5 * scale);
    } else if (slotKey === 'shield') {
      hpBonus = Math.round(175 * scale);
      armorBonus = Math.round(11 * scale);
      if (rarityObj.id === 'deus') {
        hpBonus = Math.round(hpBonus * 1.35);
        armorBonus = Math.round(armorBonus * 1.35);
        specialEffectId = 'escudo_deus';
        specialDesc = 'Ao sofrer dano: 5% atordoa atacante 2.5s · 20% reflete 2x o dano recebido';
      }
    } else if (slotKey === 'relic') {
      hpBonus = Math.round(140 * scale);
      armorBonus = Math.round(7.5 * scale);
    } else if (slotKey === 'boots') {
      speedBonus = Math.round(7 * speedTierScale);
      hpBonus = Math.round(115 * scale);
    }
    const baseRegenByRarity = [0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4];
    const rawRegen = (baseRegenByRarity[rIdx] ?? 0.1) * (1 + Math.min(0.6, Math.max(0, levelHint - 1) * 0.03));
    regenPerSec = Math.max(0.01, Number(rawRegen.toFixed(2)));
    regenPctPerSec = regenPerSec;
  } else if (isFighter) {
    if (slotKey === 'weapon') {
      atkBonus = Math.round(15 * scale);
      speedBonus = Math.round(6 * speedTierScale);
      if (rarityObj.id === 'deus') {
        atkBonus = Math.round(atkBonus * 1.4);
        speedBonus += 24;
        lifestealBonus = 0.20;
        specialEffectId = 'calcado_deus';
        specialDesc = '+20% Roubo de Vida · 12% Chute Sônico em área (1.8x dano + atordoa 1.4s)';
      }
    } else if (slotKey === 'armor') {
      hpBonus = Math.round(100 * scale);
      armorBonus = Math.round(7 * scale);
    } else if (slotKey === 'shield') {
      atkBonus = Math.round(9 * scale);
      armorBonus = Math.round(6.5 * scale);
    } else if (slotKey === 'relic') {
      atkBonus = Math.round(9.5 * scale);
      hpBonus = Math.round(62 * scale);
    } else if (slotKey === 'boots') {
      speedBonus = Math.round(10 * speedTierScale);
      hpBonus = Math.round(54 * scale);
    }
  } else if (heroTemplate.id === 'platini' || heroTemplate.id === 'wilhinha') {
    // Platini / Wilhinha (Magos): foco amplo em Poder Mágico (AP)
    if (slotKey === 'weapon') {
      atkBonus = Math.round(21 * scale);
      if (rarityObj.id === 'deus') {
        atkBonus = Math.round(atkBonus * 1.48);
        specialEffectId = 'cajado_deus';
        specialDesc =
          heroTemplate.id === 'wilhinha'
            ? 'Poder Mágico Tóxico ampliado: jatos de água e veneno causam grande dano arcano.'
            : 'Poder Mágico ampliado: tiros de rifle e drones causam grande dano arcano.';
      }
    } else if (slotKey === 'armor') {
      hpBonus = Math.round(88 * scale);
      armorBonus = Math.round(6.5 * scale);
      atkBonus = Math.round(8 * scale);
    } else if (slotKey === 'shield') {
      atkBonus = Math.round(14.5 * scale);
      armorBonus = Math.round(5.5 * scale);
    } else if (slotKey === 'relic') {
      atkBonus = Math.round(15 * scale);
      hpBonus = Math.round(54 * scale);
    } else if (slotKey === 'boots') {
      atkBonus = Math.round(6.5 * scale);
      speedBonus = Math.round(9 * speedTierScale);
      hpBonus = Math.round(46 * scale);
    }
  } else if (heroTemplate.id === 'mih') {
    // Mih (Atiradora Física / DPS): foco em Dano Físico, Velocidade de Ataque e Crítico!
    const mihWeaponAtkSpd = [0.18, 0.34, 0.54, 0.78, 1.08, 1.48, 2.05];
    const mihGloveAtkSpd = [0.10, 0.22, 0.36, 0.52, 0.72, 0.94, 1.18];
    const mihBootAtkSpd = [0.08, 0.16, 0.28, 0.42, 0.58, 0.76, 0.98];
    const mihCritByRarity = [0.04, 0.06, 0.09, 0.12, 0.16, 0.20, 0.26];
    const mihCritDmgByRarity = [0.10, 0.16, 0.24, 0.32, 0.42, 0.54, 0.70];

    if (slotKey === 'weapon') {
      atkBonus = Math.round(18.5 * scale);
      atkSpeedBonus = Number((mihWeaponAtkSpd[rIdx] ?? 0.18).toFixed(2));
      critChanceBonus = mihCritByRarity[rIdx] ?? 0.04;
      critDmgBonus = mihCritDmgByRarity[rIdx] ?? 0.10;
      if (rarityObj.id === 'deus') {
        atkBonus = Math.round(atkBonus * 1.48);
        specialEffectId = 'pistola_deus';
        specialDesc = 'Dano Físico Supremo: pistolas duplas ultrarrápidas com crítico devastador e perfuração.';
      }
    } else if (slotKey === 'armor') {
      hpBonus = Math.round(92 * scale);
      armorBonus = Math.round(7.5 * scale);
      atkBonus = Math.round(7 * scale);
    } else if (slotKey === 'shield') {
      atkBonus = Math.round(11.5 * scale);
      armorBonus = Math.round(4.5 * scale);
      atkSpeedBonus = Number((mihGloveAtkSpd[rIdx] ?? 0.10).toFixed(2));
      critChanceBonus = Number(((mihCritByRarity[rIdx] ?? 0.04) * 0.65).toFixed(3));
    } else if (slotKey === 'relic') {
      atkBonus = Math.round(11.5 * scale);
      hpBonus = Math.round(52 * scale);
      critDmgBonus = Number(((mihCritDmgByRarity[rIdx] ?? 0.10) * 0.75).toFixed(2));
    } else if (slotKey === 'boots') {
      speedBonus = Math.round(12 * speedTierScale);
      atkSpeedBonus = Number((mihBootAtkSpd[rIdx] ?? 0.08).toFixed(2));
      hpBonus = Math.round(46 * scale);
    }
  } else {
    // Luiza (Sacerdotisa / Maga)
    if (slotKey === 'weapon') {
      atkBonus = Math.round(19 * scale);
      if (rarityObj.id === 'deus') {
        atkBonus = Math.round(atkBonus * 1.45);
        specialEffectId = 'cajado_deus';
        specialDesc = '10% Pulso Divino: cura aliado ferido (100% AP) e reduz recargas em 1.5s';
      }
    } else if (slotKey === 'armor') {
      hpBonus = Math.round(95 * scale);
      armorBonus = Math.round(7 * scale);
      atkBonus = Math.round(6 * scale);
    } else if (slotKey === 'shield') {
      atkBonus = Math.round(13 * scale);
      armorBonus = Math.round(6 * scale);
    } else if (slotKey === 'relic') {
      atkBonus = Math.round(13.5 * scale);
      hpBonus = Math.round(58 * scale);
    } else if (slotKey === 'boots') {
      atkBonus = Math.round(5 * scale);
      speedBonus = Math.round(8.5 * speedTierScale);
      hpBonus = Math.round(50 * scale);
    }
  }

  // 1 a 6 bônus aleatórios conforme raridade (Crítico, Dano Crítico, Queimadura % HP, Stun, Fúria, Sorte)
  const randomBonuses = rollRandomItemBonuses(rIdx);
  let burnPctBonus = 0;
  let stunChanceBonus = 0;
  let furyBonus = 0;
  let luckBonus = 0;

  for (const b of randomBonuses) {
    if (b.key === 'crit') critChanceBonus = Number((critChanceBonus + b.value).toFixed(3));
    else if (b.key === 'critDmg') critDmgBonus = Number((critDmgBonus + b.value).toFixed(2));
    else if (b.key === 'burn') burnPctBonus = Number((burnPctBonus + b.value).toFixed(4));
    else if (b.key === 'stun') stunChanceBonus = Number((stunChanceBonus + b.value).toFixed(3));
    else if (b.key === 'fury') furyBonus = Number((furyBonus + b.value).toFixed(3));
    else if (b.key === 'luck') luckBonus = Number((luckBonus + b.value).toFixed(3));
  }

  const powerScore =
    atkBonus * 2.4 +
    hpBonus * 0.25 +
    armorBonus * 2.2 +
    speedBonus * 1.2 +
    atkSpeedBonus * 180 +
    critChanceBonus * 260 +
    critDmgBonus * 75 +
    burnPctBonus * 4500 +
    stunChanceBonus * 420 +
    furyBonus * 280 +
    luckBonus * 140 +
    regenPerSec * 30 +
    lifestealBonus * 350;

  return {
    id: nextId,
    heroId: heroTemplate.id,
    slot: slotKey,
    name: itemName,
    rarityId: rarityObj.id,
    rarityName: rarityObj.name,
    rarityColor: rarityObj.color,
    sellValue: Math.round(rarityObj.sell * (1 + Math.min(0.6, Math.max(0, levelHint - 1) * 0.05))),
    atkBonus,
    hpBonus,
    armorBonus,
    speedBonus,
    atkSpeedBonus,
    critChanceBonus,
    critDmgBonus,
    regenPerSec,
    regenPctPerSec,
    lifestealBonus: lifestealBonus || undefined,
    burnPctBonus: burnPctBonus || undefined,
    stunChanceBonus: stunChanceBonus || undefined,
    furyBonus: furyBonus || undefined,
    luckBonus: luckBonus || undefined,
    randomBonuses,
    specialEffectId,
    specialDesc,
    powerScore,
  };
}

export function createStarterBossGodWeapon(
  starterId: HeroId,
  levelHint = 1,
  nextId: number
): EquipmentItem {
  const tpl = HERO_TEMPLATES.find((t) => t.id === starterId)!;
  const deusRarity = RARITIES[RARITIES.length - 1];
  return createEquipmentItem(tpl, 'weapon', deusRarity, Math.max(2, levelHint), nextId);
}

function getSkillLevelDescription(
  heroId: HeroId,
  kind: 'passive' | 'skill1' | 'skill2' | 'ultimate',
  level: number
): string {
  const lvl = Math.max(1, Math.min(MAX_SKILL_LEVEL, level));
  if (heroId === 'helena') {
    if (kind === 'passive') {
      return lvl === 1
        ? '+ATK cresce linearmente pela distância até +15%.'
        : lvl === 2
          ? '+ATK cresce linearmente pela distância até +30%.'
          : '+ATK cresce linearmente pela distância até +45%.';
    }
    if (kind === 'skill1') {
      return lvl === 1
        ? 'Saraivada contínua de virotes retos (115% ATK por tiro) durante a pose.'
        : lvl === 2
          ? 'Saraivada dupla contínua (2 virotes · 125% ATK cada) durante a pose.'
          : 'Saraivada tripla contínua (3 virotes · 135% ATK cada) durante a pose.';
    }
    if (kind === 'skill2') {
      return lvl === 1
        ? 'Flecha pesada explode em área (165% ATK) e atordoa por 3s.'
        : lvl === 2
          ? 'Explosão ampliada (245% ATK, raio +22%) e atordoa por 4s.'
          : 'Impacto sísmico massivo (340% ATK, raio +48%) e atordoa por 5s.';
    }
    return lvl === 1
      ? 'Invoca 7 meteoros solares (320% ATK cada), lentidão 45% e solo ardente.'
      : lvl === 2
        ? 'Invoca 8 meteoros solares (440% ATK cada), lentidão 55% e queimadura intensa.'
        : 'Chuva Orbital de 10 meteoros solares (580% ATK cada) com área expandida e queimadura extrema.';
  }

  if (heroId === 'clesia') {
    if (kind === 'passive') {
      return lvl === 1
        ? 'Ao conjurar habilidade: 50% de chance de reviver um aliado (50% HP, 4s imune) e aplica Fé (2% HP/s, 20% red. dano).'
        : lvl === 2
          ? 'Ao conjurar habilidade: 65% de chance de reviver um aliado (70% HP, 5s imune) e aplica Fé (3.2% HP/s, 28% red. dano).'
          : 'Ao conjurar habilidade: 80% de chance de reviver um aliado (90% HP, 6s imune) e aplica Fé (4.5% HP/s, 36% red. dano).';
    }
    if (kind === 'skill1') {
      return lvl === 1
        ? 'Raio de luz no aliado com menor % HP: cura 115% AP e explode no chão (190% AP mágico, raio médio).'
        : lvl === 2
          ? 'Raio de luz ampliado: cura 165% AP e explode no chão (265% AP mágico, área +38%).'
          : 'Raio de luz colossal: cura 225% AP e explode no chão (350% AP mágico, área +78%).';
    }
    if (kind === 'skill2') {
      return lvl === 1
        ? 'Arremessa um ursinho explosivo (240% AP mágico em área), slow 40% (mov./vel.atq, 3.5s) e cura 1 aliado (65% AP).'
        : lvl === 2
          ? 'Ursinho ampliado (330% AP mágico, raio +28%), slow 50% (mov./vel.atq, 4.5s) e cura 1 aliado (90% AP).'
          : 'Ursinho gigante (440% AP mágico, raio +60%), slow 60% (mov./vel.atq, 5.5s) e cura 1 aliado (120% AP).';
    }
    return lvl === 1
      ? 'Lança 1 pedra de gelo no maior grupo (340% AP mágico em área e slow 50% por 4s).'
      : lvl === 2
        ? 'Lança 1 pedra de gelo no maior grupo (440% AP mágico em área e slow 55% por 4.5s).'
        : 'Lança 1 pedra de gelo no maior grupo (560% AP mágico em área e slow 60% por 5s).';
  }

  if (heroId === 'platini') {
    if (kind === 'passive') {
      return lvl === 1
        ? 'Após o salto/mergulho tático, anula a recarga do básico e libera 2 tiros seguidos: o 2º causa +65% de dano mágico em área.'
        : lvl === 2
          ? 'Após o salto/mergulho tático, anula a recarga do básico e libera 2 tiros seguidos: o 2º causa +95% de dano mágico em área ampliada.'
          : 'Após o salto/mergulho tático, anula a recarga do básico e libera 2 tiros seguidos: o 2º causa +130% de dano mágico em grande área.';
    }
    if (kind === 'skill1') {
      return lvl === 1
        ? 'Cruza os braços por 1,5s, saca a pistola e dispara 6 tiros rápidos mágicos (60% AP cada · 360% AP total).'
        : lvl === 2
          ? 'Cruza os braços por 1,5s, saca a pistola e dispara 6 tiros rápidos mágicos (75% AP cada · 450% AP total).'
          : 'Cruza os braços por 1,5s, saca a pistola e dispara 6 tiros rápidos mágicos (95% AP cada · 570% AP total).';
    }
    if (kind === 'skill2') {
      return lvl === 1
        ? 'Cruza os braços por 2s para invocar drone amarelo que circula livre por 5s atirando lasers (2.5/s · 38% AP mágico).'
        : lvl === 2
          ? 'Cruza os braços por 2s para invocar drone amarelo que circula livre por 7s atirando lasers (2.5/s · 48% AP mágico).'
          : 'Cruza os braços por 2s para invocar drone amarelo que circula livre por 9s atirando lasers (2.5/s · 60% AP mágico).';
    }
    return lvl === 1
      ? 'Grande drone azul surge de trás da feira e dá 6 tiros (125% AP mágico) em área média com lentidão.'
      : lvl === 2
        ? 'Grande drone azul surge de trás da feira e dá 6 tiros (165% AP mágico) em área ampliada com lentidão.'
        : 'Grande drone azul surge de trás da feira e dá 6 tiros (215% AP mágico) em grande área com lentidão.';
  }

  if (heroId === 'wilhinha') {
    if (kind === 'passive') {
      return lvl === 1
        ? 'Ataques de água aplicam veneno mágico acumulando até 6x (5s): 8% AP/s por carga (teto justo em chefões).'
        : lvl === 2
          ? 'Veneno tóxico até 6x (5s): 11% AP/s por carga (teto justo em chefões).'
          : 'Veneno supremo até 6x (5s): 14% AP/s por carga (teto justo em chefões).';
    }
    if (kind === 'skill1') {
      return lvl === 1
        ? 'Bexiga de água venenosa (20 mana): 150% AP mágico em área, +2 cargas de veneno e poça tóxica (3.5s, -22% vel.).'
        : lvl === 2
          ? 'Bexiga venenosa ampliada (20 mana): 190% AP mágico em área, +2 cargas e poça tóxica mais forte.'
          : 'Bexiga venenosa gigante (20 mana): 230% AP mágico em área, +2 cargas e poça tóxica ampla.';
    }
    if (kind === 'skill2') {
      return lvl === 1
        ? 'Jato corrosivo (25 mana): 130% AP mágico em área, lentidão leve e +2 cargas de veneno.'
        : lvl === 2
          ? 'Jato corrosivo intenso (25 mana): 170% AP mágico em área, lentidão e +2 cargas de veneno.'
          : 'Jato corrosivo máximo (25 mana): 210% AP mágico em área, lentidão forte e +2 cargas de veneno.';
    }
    return lvl === 1
      ? 'Dilúvio Tóxico (40 mana): 240% AP mágico em grande área, detona cargas (+32% AP/carga) e aplica +3 cargas.'
      : lvl === 2
        ? 'Dilúvio Tóxico ampliado (40 mana): 300% AP mágico, detona cargas (+32% AP/carga) e aplica +3 cargas.'
        : 'Dilúvio Tóxico supremo (40 mana): 370% AP mágico, detona cargas (+32% AP/carga) e aplica +3 cargas.';
  }

  if (heroId === 'mih') {
    if (kind === 'passive') {
      return lvl === 1
        ? 'Acumula até 8 cargas: +3% dano físico, +2% crítico e +3% pen. armadura por carga. No máximo, a cada 3º disparo solta Rajada Letal dupla (100% crit).'
        : lvl === 2
          ? 'Acumula até 8 cargas: +4% dano físico, +3% crítico e +4% pen. armadura por carga. No máximo, a cada 3º disparo solta Rajada Letal dupla (+30% dano, 100% crit).'
          : 'Acumula até 8 cargas: +5% dano físico, +4% crítico e +5% pen. armadura por carga. No máximo, a cada 3º disparo solta Rajada Letal dupla (+50% dano, 100% crit).';
    }
    if (kind === 'skill1') {
      return lvl === 1
        ? 'Granada criogênica explode em área (180% ATK) e CONGELA todos os inimigos por 2.2s.'
        : lvl === 2
          ? 'Granada criogênica ampliada (250% ATK) e CONGELA todos os inimigos por 2.8s.'
          : 'Granada criogênica gigante (330% ATK) e CONGELA todos os inimigos por 3.4s.';
    }
    if (kind === 'skill2') {
      return lvl === 1
        ? 'Puxa 1 alvo com gancho e aplica Meia-Lua giratória (240% ATK), arremessando-o longe e ferindo quem estiver no caminho.'
        : lvl === 2
          ? 'Puxa 1 alvo e aplica Meia-Lua reforçada (330% ATK), arremesso maior e lentidão em área.'
          : 'Puxa 1 alvo e aplica Meia-Lua devastadora (430% ATK), grande impacto e congelamento curto na aterrissagem.';
    }
    return lvl === 1
      ? 'Viatura 3D com sirenes atravessa a pista (360% ATK), CONGELA todos por 2.5s, empurra e deixa gelo por 5s.'
      : lvl === 2
        ? 'Viatura 3D blindada atravessa a pista (480% ATK), CONGELA por 3.2s, empurra forte e deixa gelo por 6s.'
        : 'Viatura 3D Suprema atravessa a pista (620% ATK), CONGELA por 4.0s, mega empurrão e faixa glacial por 7s.';
  }

  if (heroId === 'bruna') {
    if (kind === 'passive') {
      return lvl === 1
        ? 'Acumula velocidade até 2.5/s (até 5.0/s com Set Deus) e rouba 12% vida (50% em Frenesi).'
        : lvl === 2
          ? 'Acumula rápido até 2.5/s (5.0/s Set Deus), rouba 18% vida (60% Frenesi) e sangramento (25% ATK/s).'
          : 'Acumula muito rápido até 2.5/s (5.0/s Set Deus), rouba 25% vida (70% Frenesi) e sangramento (45% ATK/s).';
    }
    if (kind === 'skill1') {
      return lvl === 1
        ? 'Adaga perfurante (210% ATK), atordoa 2s e teleporta até o alvo.'
        : lvl === 2
          ? 'Adaga (300% ATK), atordoa 2.6s e corta em área ao teleportar (150% ATK).'
          : 'Adaga (420% ATK), atordoa 3.2s, explosão ao teleportar (230% ATK) e ativa Frenesi.';
    }
    if (kind === 'skill2') {
      return lvl === 1
        ? 'Salta e gira por 3s (200% ATK a cada golpe em área).'
        : lvl === 2
          ? 'Gira por 3.5s (275% ATK, raio maior) e reduz 30% do dano recebido.'
          : 'Ciclone por 4s (360% ATK, raio máximo), puxa inimigos e reduz 50% do dano recebido.';
    }
    return lvl === 1
      ? 'Explode ao redor e cria 1 Clone com 30% de todos os atributos por 4s (ataques básicos).'
      : lvl === 2
        ? 'Explode ao redor e cria 2 Clones com 40% de todos os atributos por 7s (ataques básicos).'
        : 'Explode ao redor e cria 4 Clones com 50% de todos os atributos por 10s (ataques básicos).';
  }

  if (heroId === 'henrique') {
    if (kind === 'passive') {
      return lvl === 1
        ? 'Converte atributos não-tank em HP Máx, regenera 1% HP/s, reflete 30% + 0.8x (DEF+RM) e ataca em área.'
        : lvl === 2
          ? 'Converte atributos não-tank em HP Máx, regenera 2% HP/s, +20% DEF/RM e reflete 40% + 1.1x (DEF+RM).'
          : 'Converte atributos não-tank em HP Máx, regenera 3.2% HP/s, +40% DEF/RM e reflete 55% + 1.5x (DEF+RM).';
    }
    if (kind === 'skill1') {
      return lvl === 1
        ? 'Atrai todos os inimigos da arena para focarem no Junim.'
        : lvl === 2
          ? 'Provoca todos, causa 150% ATK mágico em área e aplica 35% de lentidão.'
          : 'Provoca todos, causa 260% ATK mágico em área, atordoa 1.8s e cura 15% HP.';
    }
    if (kind === 'skill2') {
      return lvl === 1
        ? 'Fica imune a todo dano por 5s e recarrega 35% mais rápido.'
        : lvl === 2
          ? 'Imune por 6.5s, cura 15% HP e fortalece aliados próximos (+10% HP).'
          : 'Imune por 8s, cura 25% HP e explode onda de choque mágica (240% ATK + stun 1.5s).';
    }
    return lvl === 1
      ? 'Pulo com stun, escala a placa da ETEO, gira e salta no centro causando 5x Vida Máx em área (custa 50% da Vida Atual).'
      : lvl === 2
        ? 'Pulo com stun (2.2s), escala a placa da ETEO, gira e salta no centro causando 5x Vida Máx em área (custa 50% da Vida Atual).'
        : 'Pulo com stun (2.6s), escala a placa da ETEO, gira e salta no centro causando 5x Vida Máx em área (custa 50% da Vida Atual).';
  }

  // thiago (Claudim)
  if (kind === 'passive') {
    return lvl === 1
      ? '10% de chance de causar 2.0x dano e roubar 35% em vida.'
      : lvl === 2
        ? '16% de chance de causar 2.3x dano e roubar 45% em vida.'
        : '24% de chance de 2.7x dano, rouba 55% vida e gera onda de impacto (60% dano).';
  }
  if (kind === 'skill1') {
    return lvl === 1
      ? 'Chuta o alvo para o alto e arremessa no grupo (300% ATK, stun 2s).'
      : lvl === 2
        ? 'Chute alto aéreo (410% ATK em área maior, stun 2.6s).'
        : 'Impacto meteórico (550% ATK em área ampla, stun 3.4s).';
  }
  if (kind === 'skill2') {
    return lvl === 1
      ? 'Salta do escudo, cai (200% ATK) e gira 4x atingindo a área (100% ATK).'
      : lvl === 2
        ? 'Queda causa 285% ATK + stun 1.2s e gira 5x em raio maior (145% ATK).'
        : 'Queda causa 380% ATK + stun 2.0s e gira 6x devastando a área (195% ATK).';
  }
  return lvl === 1
    ? 'Avança por 3.0s dando golpes rápidos em área (55% ATK/hit) que arrastam os inimigos à frente + chute final (180% ATK, stun 2.5s).'
    : lvl === 2
      ? 'Avança por 3.3s com rajada frenética (75% ATK/hit) empurrando a onda inteira + chute final (240% ATK, stun 3.0s).'
      : 'Avança por 3.6s em sequência suprema (95% ATK/hit, cura 15% do dano) + chute meteórico final (300% ATK, stun 3.5s).';
}

export function getHeroSkillsStatus(hero: Hero): SkillStatusView[] {
  const tpl = HERO_TEMPLATES.find((t) => t.id === hero.id)!;
  const pUnlocked = isHeroPassiveUnlocked(hero);
  const s1Unlocked = isHeroSkillUnlocked(hero, 1);
  const s2Unlocked = isHeroSkillUnlocked(hero, 2);
  const ultUnlocked = isHeroSkillUnlocked(hero, 3);

  const pLvl = Math.max(1, Math.min(MAX_SKILL_LEVEL, hero.passiveLevel || 1));
  const s1Lvl = Math.max(1, Math.min(MAX_SKILL_LEVEL, hero.skill1Level || 1));
  const s2Lvl = Math.max(1, Math.min(MAX_SKILL_LEVEL, hero.skill2Level || 1));
  const ultLvl = Math.max(1, Math.min(MAX_SKILL_LEVEL, hero.ultimateLevel || 1));

  const passiveIcon =
    hero.id === 'helena' ? '🏹' :
    hero.id === 'henrique' ? '💚' :
    hero.id === 'bruna' ? '🔥' :
    hero.id === 'thiago' ? '💥' :
    hero.id === 'platini' ? '🎯' :
    hero.id === 'wilhinha' ? '☠️' :
    hero.id === 'mih' ? '🎯' : '✨';

  const s1Icon =
    hero.id === 'helena' ? '🌧️' :
    hero.id === 'henrique' ? '🛡️' :
    hero.id === 'bruna' ? '🗡️' :
    hero.id === 'thiago' ? '🦶' :
    hero.id === 'platini' ? '🔫' :
    hero.id === 'wilhinha' ? '🎈' :
    hero.id === 'mih' ? '💣' : '⚡';

  const s2Icon =
    hero.id === 'helena' ? '⚡' :
    hero.id === 'henrique' ? '💠' :
    hero.id === 'bruna' ? '🌀' :
    hero.id === 'thiago' ? '🤸' :
    hero.id === 'platini' ? '🛸' :
    hero.id === 'wilhinha' ? '💧' :
    hero.id === 'mih' ? '🪝' : '🧸';

  const ultIcon =
    hero.id === 'helena' ? '☄️' :
    hero.id === 'henrique' ? '🚴' :
    hero.id === 'bruna' ? '⚔️' :
    hero.id === 'thiago' ? '🌪️' :
    hero.id === 'platini' ? '🛰️' :
    hero.id === 'wilhinha' ? '🌊' :
    hero.id === 'mih' ? '🚓' : '🧊';

  const s1Cd = Math.max(0, hero.skill1Cd || 0);
  const s2Cd = Math.max(0, hero.skill2Cd || 0);
  const ultCd = Math.max(0, hero.ultimateCd || 0);
  const s1Max = getHeroSkillCooldown(hero.id, 1, s1Lvl);
  const s2Max = getHeroSkillCooldown(hero.id, 2, s2Lvl);
  const ultMax = getHeroSkillCooldown(hero.id, 3, ultLvl);

  let passiveStatus = pUnlocked ? 'ATIVA' : `Nv.${PASSIVE_UNLOCK_LEVEL}`;
  if (pUnlocked && hero.id === 'bruna') {
    passiveStatus = hero.frenzyActive ? `FRENESI` : `${(hero.attackRate || 1).toFixed(1)}/s`;
  } else if (pUnlocked && hero.id === 'henrique') {
    passiveStatus = pLvl === 1 ? `HP→DMG` : pLvl === 2 ? `+20% DEF` : `+40% DEF`;
  } else if (pUnlocked && hero.id === 'helena') {
    passiveStatus = `até +${15 * pLvl}%`;
  } else if (pUnlocked && hero.id === 'thiago') {
    passiveStatus = pLvl === 1 ? `10% 2x` : pLvl === 2 ? `16% 2.3x` : `24% 2.7x`;
  } else if (pUnlocked && hero.id === 'clesia') {
    passiveStatus = pLvl === 1 ? `50% Rev.` : pLvl === 2 ? `65% Rev.` : `80% Rev.`;
  } else if (pUnlocked && hero.id === 'platini') {
    const buff = hero.platiniDashBuffShots || 0;
    passiveStatus = buff === 1 ? `2º TIRO!` : buff === 2 ? `DASH 2x` : `Dash→2x`;
  } else if (pUnlocked && hero.id === 'wilhinha') {
    passiveStatus = `Veneno 6x`;
  } else if (pUnlocked && hero.id === 'mih') {
    const stacks = Math.min(8, hero.mihFocusStacks || 0);
    passiveStatus = stacks >= 8 ? `FOCO MÁX!` : `${stacks}/8 Foco`;
  }

  const skillPointsAvailable = getHeroSkillUpgradePoints(hero);
  const nextUpgradeReqLevel = getNextSkillUpgradeLevel(hero);

  return [
    {
      kind: 'passive',
      icon: passiveIcon,
      name: tpl.passiveTitle,
      reqLevel: PASSIVE_UNLOCK_LEVEL,
      unlocked: pUnlocked,
      level: pLvl,
      maxLevel: MAX_SKILL_LEVEL,
      upgradeCost: getHeroSkillUpgradeCost('passive', pLvl),
      cooldownRemaining: 0,
      cooldownMax: 0,
      statusText: passiveStatus,
      cooling: false,
      desc: getSkillLevelDescription(hero.id, 'passive', pLvl),
      nextDesc: pLvl < MAX_SKILL_LEVEL ? getSkillLevelDescription(hero.id, 'passive', pLvl + 1) : undefined,
      canUpgrade: pUnlocked && pLvl < MAX_SKILL_LEVEL && skillPointsAvailable > 0,
      skillPointsAvailable,
      nextUpgradeReqLevel,
    },
    {
      kind: 'skill1',
      icon: s1Icon,
      name: tpl.skill1Title,
      reqLevel: SKILL1_UNLOCK_LEVEL,
      unlocked: s1Unlocked,
      level: s1Lvl,
      maxLevel: MAX_SKILL_LEVEL,
      upgradeCost: getHeroSkillUpgradeCost('skill1', s1Lvl),
      cooldownRemaining: s1Cd,
      cooldownMax: s1Max,
      statusText: !s1Unlocked
        ? `Nv.${SKILL1_UNLOCK_LEVEL}`
        : s1Cd > 0.05
          ? `${s1Cd.toFixed(1)}s`
          : 'PRONTO',
      cooling: s1Unlocked && s1Cd > 0.05,
      desc: getSkillLevelDescription(hero.id, 'skill1', s1Lvl),
      nextDesc: s1Lvl < MAX_SKILL_LEVEL ? getSkillLevelDescription(hero.id, 'skill1', s1Lvl + 1) : undefined,
      canUpgrade: s1Unlocked && s1Lvl < MAX_SKILL_LEVEL && skillPointsAvailable > 0,
      skillPointsAvailable,
      nextUpgradeReqLevel,
    },
    {
      kind: 'skill2',
      icon: s2Icon,
      name: tpl.skill2Title,
      reqLevel: SKILL2_UNLOCK_LEVEL,
      unlocked: s2Unlocked,
      level: s2Lvl,
      maxLevel: MAX_SKILL_LEVEL,
      upgradeCost: getHeroSkillUpgradeCost('skill2', s2Lvl),
      cooldownRemaining: s2Cd,
      cooldownMax: s2Max,
      statusText: !s2Unlocked
        ? `Nv.${SKILL2_UNLOCK_LEVEL}`
        : s2Cd > 0.05
          ? `${s2Cd.toFixed(1)}s`
          : 'PRONTO',
      cooling: s2Unlocked && s2Cd > 0.05,
      desc: getSkillLevelDescription(hero.id, 'skill2', s2Lvl),
      nextDesc: s2Lvl < MAX_SKILL_LEVEL ? getSkillLevelDescription(hero.id, 'skill2', s2Lvl + 1) : undefined,
      canUpgrade: s2Unlocked && s2Lvl < MAX_SKILL_LEVEL && skillPointsAvailable > 0,
      skillPointsAvailable,
      nextUpgradeReqLevel,
    },
    {
      kind: 'ultimate',
      icon: ultIcon,
      name: tpl.ultimateTitle,
      reqLevel: ULTIMATE_UNLOCK_LEVEL,
      unlocked: ultUnlocked,
      level: ultLvl,
      maxLevel: MAX_SKILL_LEVEL,
      upgradeCost: getHeroSkillUpgradeCost('ultimate', ultLvl),
      cooldownRemaining: ultCd,
      cooldownMax: ultMax,
      statusText: !ultUnlocked
        ? `Nv.${ULTIMATE_UNLOCK_LEVEL}`
        : ultCd > 0.05
          ? `${ultCd.toFixed(1)}s`
          : 'PRONTO',
      cooling: ultUnlocked && ultCd > 0.05,
      desc: getSkillLevelDescription(hero.id, 'ultimate', ultLvl),
      nextDesc: ultLvl < MAX_SKILL_LEVEL ? getSkillLevelDescription(hero.id, 'ultimate', ultLvl + 1) : undefined,
      canUpgrade: ultUnlocked && ultLvl < MAX_SKILL_LEVEL && skillPointsAvailable > 0,
      skillPointsAvailable,
      nextUpgradeReqLevel,
    },
  ];
}

export function getHeroRecruitCost(heroId: HeroId): number {
  const tpl = HERO_TEMPLATES.find((t) => t.id === heroId);
  return tpl ? tpl.recruitCost : 100;
}

export const CASTLE_HERO_UNLOCK_INTERVAL = 10;
export const MAX_UNLOCKED_HEROES = 4;

const HERO_UNLOCK_ORDER: HeroId[] = ['wilhinha', 'mih', 'clesia', 'platini', 'henrique', 'thiago', 'helena', 'bruna'];

export function getNextHeroUnlockCastleLevel(
  unlockedCount: number,
  maxSquadSize?: number
): number | null {
  const cap =
    typeof maxSquadSize === 'number' && maxSquadSize > 0
      ? Math.min(MAX_UNLOCKED_HEROES, HERO_TEMPLATES.length, maxSquadSize)
      : Math.min(MAX_UNLOCKED_HEROES, HERO_TEMPLATES.length);
  if (unlockedCount >= cap) return null;
  return Math.max(1, unlockedCount) * CASTLE_HERO_UNLOCK_INTERVAL;
}

export function getPendingHeroUnlocks(
  castleLevel: number,
  heroes: Array<{ unlocked: boolean }>,
  maxSquadSize?: number
): number {
  const maxHeroes =
    typeof maxSquadSize === 'number' && maxSquadSize > 0
      ? Math.min(MAX_UNLOCKED_HEROES, HERO_TEMPLATES.length, maxSquadSize)
      : Math.min(MAX_UNLOCKED_HEROES, HERO_TEMPLATES.length);
  const totalSlots = Math.min(
    maxHeroes,
    1 + Math.floor(Math.max(1, castleLevel) / CASTLE_HERO_UNLOCK_INTERVAL)
  );
  const unlockedCount = heroes.filter((h) => h.unlocked).length;
  return Math.max(0, totalSlots - unlockedCount);
}

export function getHeroUnlockCastleLevel(heroId: HeroId, starterHeroId: HeroId | null): number {
  const effectiveStarter: HeroId = starterHeroId || 'helena';
  if (heroId === effectiveStarter) return 1;
  const remaining = HERO_UNLOCK_ORDER.filter((id) => id !== effectiveStarter);
  const idx = remaining.indexOf(heroId);
  if (idx >= 0) return (idx + 1) * CASTLE_HERO_UNLOCK_INTERVAL;
  const tpl = HERO_TEMPLATES.find((t) => t.id === heroId);
  return tpl ? tpl.unlockCastleLevel : 1;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs < 1000) return `${sign}${Math.round(abs)}`;

  const units = [
    { threshold: 1e15, suffix: 'Q' },
    { threshold: 1e12, suffix: 'T' },
    { threshold: 1e9, suffix: 'B' },
    { threshold: 1e6, suffix: 'M' },
    { threshold: 1e3, suffix: 'K' },
  ];

  for (let i = 0; i < units.length; i++) {
    const { threshold, suffix } = units[i];
    if (abs >= threshold) {
      const scaled = abs / threshold;
      const decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
      const rounded = Number(scaled.toFixed(decimals));
      if (rounded >= 1000 && i > 0) {
        return `${sign}1${units[i - 1].suffix}`;
      }
      const clean = String(rounded).replace(/\.0+$/, '');
      return `${sign}${clean}${suffix}`;
    }
  }

  return `${sign}${Math.round(abs)}`;
}
