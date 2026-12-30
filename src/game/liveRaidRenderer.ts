import { drawCryoGrenade3D } from './cryoGrenade3d';
import { drawHero3DIfEquipped } from './hero3dRuntime';
import {
  ActiveRaider,
  LiveRaidContext,
  RaidBoss,
  RaidProjectile,
  RaidVfx,
  getBossPreset,
} from './liveRaidEngine';
import { drawViatura3D } from './viatura3d';

const DRAGON_OPEN_SRC = '/assets/dragon_open.webp';
const DRAGON_CLOSED_SRC = '/assets/dragon_closed.webp';
const GORILLA_OPEN_SRC = '/assets/gorilla_open.webp';
const GORILLA_CLOSED_SRC = '/assets/gorilla_closed.webp';
const DRONE_YELLOW_SRC = '/assets/platini/drone_s2.png';
const DRONE_BLUE_SRC = '/assets/platini/drone_ult.png';

interface ProcessedDragonPart {
  body: HTMLCanvasElement;
  claw: HTMLCanvasElement;
  whiteBody: HTMLCanvasElement;
  whiteClaw: HTMLCanvasElement;
  width: number;
  height: number;
}

interface DragonSpriteCache {
  open: HTMLImageElement;
  closed: HTMLImageElement;
  processedOpen?: ProcessedDragonPart;
  processedClosed?: ProcessedDragonPart;
}

interface DroneSpriteCache {
  yellow: HTMLImageElement;
  blue: HTMLImageElement;
}

// Pivô natural no cotovelo/ombro do braço dianteiro erguido do dragão
const CLAW_PIVOT_U = 0.258;
const CLAW_PIVOT_V = 0.635;

// Polígono que remove a mão/garra dianteira + antebraço do corpo do dragão
const BODY_CUT_POLY: Array<[number, number]> = [
  [0.0, 0.465],
  [0.195, 0.465],
  [0.228, 0.555],
  [0.258, 0.59],
  [0.255, 0.685],
  [0.215, 0.76],
  [0.195, 0.845],
  [0.0, 0.845],
];

// Polígono ligeiramente maior para extrair a garra dianteira com tampa de articulação
const CLAW_KEEP_POLY: Array<[number, number]> = [
  [0.0, 0.465],
  [0.202, 0.465],
  [0.236, 0.548],
  [0.278, 0.582],
  [0.282, 0.668],
  [0.252, 0.728],
  [0.215, 0.778],
  [0.195, 0.845],
  [0.0, 0.845],
];

// Remove a asa esquerda erguida (que tampava o rosto na câmera) preservando chifres, cabeça e mandíbula
const WING_CUT_POLY_LEFT: Array<[number, number]> = [
  [0.0, 0.0],
  [0.295, 0.0],
  [0.295, 0.095],
  [0.225, 0.135],
  [0.17, 0.19],
  [0.13, 0.255],
  [0.105, 0.315],
  [0.102, 0.44],
  [0.0, 0.44],
];

// Remove a asa direita erguida (para não invadir o topo durante investidas) preservando pescoço, peito e pata
const WING_CUT_POLY_RIGHT: Array<[number, number]> = [
  [0.425, 0.0],
  [1.0, 0.0],
  [1.0, 0.48],
  [0.56, 0.48],
  [0.49, 0.38],
  [0.44, 0.34],
  [0.425, 0.2],
];

// Pivô natural no cotovelo/ombro do braço dianteiro do Kong Furioso
const GORILLA_FIST_PIVOT_U = 0.325;
const GORILLA_FIST_PIVOT_V = 0.505;

// Remove o punho dianteiro e antebraço do corpo do gorila para animá-lo nos socos!
const GORILLA_BODY_CUT_POLY: Array<[number, number]> = [
  [0.0, 0.34],
  [0.245, 0.34],
  [0.315, 0.415],
  [0.335, 0.525],
  [0.285, 0.625],
  [0.18, 0.655],
  [0.0, 0.655],
];

// Recorte um pouco maior para o braço articulado não deixar fresta na junta
const GORILLA_FIST_KEEP_POLY: Array<[number, number]> = [
  [0.0, 0.34],
  [0.255, 0.34],
  [0.33, 0.405],
  [0.352, 0.535],
  [0.305, 0.635],
  [0.18, 0.665],
  [0.0, 0.665],
];

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tracePoly(ctx: CanvasRenderingContext2D, poly: Array<[number, number]>, w: number, h: number) {
  ctx.beginPath();
  poly.forEach(([u, v], idx) => {
    const px = u * w;
    const py = v * h;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

function makeWhiteSilhouette(source: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.drawImage(source, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function buildProcessedDragon(img: HTMLImageElement): ProcessedDragonPart | undefined {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return undefined;
  // Redimensiona para no máximo 768x512 para manter nitidez alta e renderização ultra leve
  const scale = Math.min(1, 768 / img.naturalWidth);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  // Corpo sem a garra dianteira
  const body = makeCanvas(w, h);
  const bCtx = body.getContext('2d');
  if (!bCtx) return undefined;
  bCtx.drawImage(img, 0, 0, w, h);
  bCtx.globalCompositeOperation = 'destination-out';
  tracePoly(bCtx, BODY_CUT_POLY, w, h);
  bCtx.fill();
  // Retira as duas asas erguidas para liberar totalmente o rosto do streamer na live
  tracePoly(bCtx, WING_CUT_POLY_LEFT, w, h);
  bCtx.fill();
  tracePoly(bCtx, WING_CUT_POLY_RIGHT, w, h);
  bCtx.fill();
  bCtx.globalCompositeOperation = 'source-over';

  // Garra dianteira isolada com margem na junta do cotovelo
  const claw = makeCanvas(w, h);
  const cCtx = claw.getContext('2d');
  if (!cCtx) return undefined;
  tracePoly(cCtx, CLAW_KEEP_POLY, w, h);
  cCtx.clip();
  cCtx.drawImage(img, 0, 0, w, h);

  // Silhuetas totalmente brancas para quando o dragão for congelado
  const whiteBody = makeWhiteSilhouette(body, w, h);
  const whiteClaw = makeWhiteSilhouette(claw, w, h);

  return { body, claw, whiteBody, whiteClaw, width: w, height: h };
}

function getDragonSprites(): DragonSpriteCache {
  const win = window as unknown as { __b36DragonSpritesV2?: DragonSpriteCache };
  if (!win.__b36DragonSpritesV2) {
    const open = new Image();
    open.src = DRAGON_OPEN_SRC;
    const closed = new Image();
    closed.src = DRAGON_CLOSED_SRC;
    win.__b36DragonSpritesV2 = { open, closed };
  }
  const cache = win.__b36DragonSpritesV2;
  if (!cache.processedOpen && cache.open.complete && cache.open.naturalWidth > 0) {
    cache.processedOpen = buildProcessedDragon(cache.open);
  }
  if (!cache.processedClosed && cache.closed.complete && cache.closed.naturalWidth > 0) {
    cache.processedClosed = buildProcessedDragon(cache.closed);
  }
  return cache;
}

function buildProcessedGorilla(img: HTMLImageElement): ProcessedDragonPart | undefined {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return undefined;
  const scale = Math.min(1, 768 / img.naturalWidth);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const body = makeCanvas(w, h);
  const bCtx = body.getContext('2d');
  if (!bCtx) return undefined;
  bCtx.drawImage(img, 0, 0, w, h);
  bCtx.globalCompositeOperation = 'destination-out';
  tracePoly(bCtx, GORILLA_BODY_CUT_POLY, w, h);
  bCtx.fill();
  bCtx.globalCompositeOperation = 'source-over';

  const claw = makeCanvas(w, h);
  const cCtx = claw.getContext('2d');
  if (!cCtx) return undefined;
  tracePoly(cCtx, GORILLA_FIST_KEEP_POLY, w, h);
  cCtx.clip();
  cCtx.drawImage(img, 0, 0, w, h);

  const whiteBody = makeWhiteSilhouette(body, w, h);
  const whiteClaw = makeWhiteSilhouette(claw, w, h);
  return { body, claw, whiteBody, whiteClaw, width: w, height: h };
}

function getGorillaSprites(): DragonSpriteCache {
  const win = window as unknown as { __b36GorillaSprites?: DragonSpriteCache };
  if (!win.__b36GorillaSprites) {
    const open = new Image();
    open.src = GORILLA_OPEN_SRC;
    const closed = new Image();
    closed.src = GORILLA_CLOSED_SRC;
    win.__b36GorillaSprites = { open, closed };
  }
  const cache = win.__b36GorillaSprites;
  if (!cache.processedOpen && cache.open.complete && cache.open.naturalWidth > 0) {
    cache.processedOpen = buildProcessedGorilla(cache.open);
  }
  if (!cache.processedClosed && cache.closed.complete && cache.closed.naturalWidth > 0) {
    cache.processedClosed = buildProcessedGorilla(cache.closed);
  }
  return cache;
}

function getDroneSprites(): DroneSpriteCache {
  const win = window as unknown as { __b36DroneSprites?: DroneSpriteCache };
  if (!win.__b36DroneSprites) {
    const yellow = new Image();
    yellow.src = DRONE_YELLOW_SRC;
    const blue = new Image();
    blue.src = DRONE_BLUE_SRC;
    win.__b36DroneSprites = { yellow, blue };
  }
  return win.__b36DroneSprites;
}

function getCounterProgress(boss: RaidBoss): number {
  const dur = Math.max(0.2, boss.counterDuration || 0.78);
  return Math.max(0, Math.min(1, 1 - boss.stateTimer / dur));
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(v: number): number {
  const x = clamp01(v);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(v: number): number {
  const x = clamp01(v);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/** Calcula o retângulo do Dragão mais escondido na borda direita da tela (mostrando cabeça, garra e ponta do pé). */
function getDragonLayout(engine: LiveRaidContext) {
  const boss = engine.boss;
  const dh = Math.min(350, Math.max(250, engine.height * 0.42));
  const dw = dh * 1.5; // proporção exata 1536x1024
  const isCounter = boss.animState === 'counter_attack';
  const isPulled = boss.animState === 'pulled';
  const isKnock = boss.animState === 'knockback';

  let offsetX = 0;
  if (isCounter) {
    const p = getCounterProgress(boss);
    if (boss.activeElimination === 'claw_slash') {
      // Recuo rápido -> investida forte para dentro da tela -> retorno
      if (p < 0.22) {
        offsetX = 16 * easeOutCubic(p / 0.22);
      } else if (p < 0.54) {
        offsetX = 16 - (16 + dw * 0.16) * easeOutCubic((p - 0.22) / 0.32);
      } else if (p < 0.7) {
        offsetX = -dw * 0.16;
      } else {
        offsetX = -dw * 0.16 * (1 - easeInOutQuad((p - 0.7) / 0.3));
      }
    } else {
      offsetX = -Math.sin(p * Math.PI) * dw * 0.10;
    }
  } else if (isPulled) {
    offsetX = boss.x - boss.homeX;
  } else if (isKnock) {
    offsetX = 24;
  }

  // Esconde a maior parte do corpo/asas/cauda fora da borda direita; só cabeça, garra dianteira e ponta do pé aparecem!
  const visibleFraction = engine.width < 560 ? 0.36 : 0.42;
  const drawX = engine.width - dw * visibleFraction + offsetX;
  const drawY = boss.y - dh * 0.91;
  const eyeX = drawX + dw * 0.195;
  const eyeY = drawY + dh * 0.305;
  const mouthX = drawX + dw * 0.205;
  const mouthY = drawY + dh * 0.415;
  const headTopY = drawY + dh * 0.12;
  return { dh, dw, drawX, drawY, eyeX, eyeY, mouthX, mouthY, headTopY };
}

/** Calcula o retângulo do Kong Furioso posicionado na direita sem cobrir o rosto da câmera. */
function getGorillaLayout(engine: LiveRaidContext) {
  const boss = engine.boss;
  const dh = Math.min(340, Math.max(240, engine.height * 0.40));
  const dw = dh * 1.5; // proporção exata 840x560
  const isCounter = boss.animState === 'counter_attack';
  const isPulled = boss.animState === 'pulled';
  const isKnock = boss.animState === 'knockback';

  let offsetX = 0;
  if (isCounter) {
    const p = getCounterProgress(boss);
    if (boss.activeElimination === 'claw_slash') {
      if (p < 0.22) {
        offsetX = 18 * easeOutCubic(p / 0.22);
      } else if (p < 0.52) {
        offsetX = 18 - (18 + dw * 0.14) * easeOutCubic((p - 0.22) / 0.30);
      } else if (p < 0.68) {
        offsetX = -dw * 0.14;
      } else {
        offsetX = -dw * 0.14 * (1 - easeInOutQuad((p - 0.68) / 0.32));
      }
    } else {
      offsetX = -Math.sin(p * Math.PI) * dw * 0.09;
    }
  } else if (isPulled) {
    offsetX = boss.x - boss.homeX;
  } else if (isKnock) {
    offsetX = 24;
  }

  const visibleFraction = engine.width < 560 ? 0.50 : 0.56;
  const drawX = engine.width - dw * visibleFraction + offsetX;
  const drawY = boss.y - dh * 0.94;
  const eyeX = drawX + dw * 0.285;
  const eyeY = drawY + dh * 0.165;
  const mouthX = drawX + dw * 0.265;
  const mouthY = drawY + dh * 0.285;
  const headTopY = drawY + dh * 0.03;
  return { dh, dw, drawX, drawY, eyeX, eyeY, mouthX, mouthY, headTopY };
}

function drawBaseline(ctx: CanvasRenderingContext2D, engine: LiveRaidContext) {
  const w = engine.width;
  const y = engine.height * engine.baselineRatio;
  ctx.save();
  // Faixa sutil translúcida para ancorar os personagens sobre a câmera sem tampar o fundo
  const grad = ctx.createLinearGradient(0, y - 6, 0, y + 20);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0)');
  grad.addColorStop(0.32, 'rgba(2, 6, 23, 0.42)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y - 6, w, 26);

  const lineGrad = ctx.createLinearGradient(0, y, w, y);
  lineGrad.addColorStop(0, 'rgba(56, 189, 248, 0.1)');
  lineGrad.addColorStop(0.22, 'rgba(56, 189, 248, 0.75)');
  lineGrad.addColorStop(0.5, 'rgba(250, 204, 21, 0.8)');
  lineGrad.addColorStop(0.78, 'rgba(244, 63, 94, 0.78)');
  lineGrad.addColorStop(1, 'rgba(244, 63, 94, 0.12)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(w, y);
  ctx.stroke();
  ctx.restore();
}

function drawBossHpBar(
  ctx: CanvasRenderingContext2D,
  engine: LiveRaidContext,
  barTopY?: number
) {
  const boss = engine.boss;
  const canvasW = engine.width;
  const likeRegenIntervalSec = engine.likeRegenIntervalSec;
  const barW = Math.min(216, Math.max(146, canvasW * 0.44));
  const barH = 22;
  const x = Math.max(10, Math.min(canvasW - barW - 10, canvasW - barW - 14));
  const y = barTopY !== undefined ? Math.max(48, barTopY) : boss.y - 222;
  const ratio = boss.maxHp > 0 ? Math.max(0, Math.min(1, boss.hp / boss.maxHp)) : 0;

  ctx.save();
  // Nome do chefão com alto contraste
  const preset = getBossPreset(boss.id);
  ctx.font = '900 13px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.96)';
  ctx.lineWidth = 4;
  ctx.strokeText(boss.name, x + barW * 0.5, y - 4);
  ctx.fillStyle = boss.animState === 'defeated' ? '#facc15' : boss.id === 'glacius_rex' ? '#fed7aa' : boss.id === 'mecha_vortex' ? '#bbf7d0' : '#fecaca';
  ctx.fillText(boss.name, x + barW * 0.5, y - 4);

  // Moldura escura nítida
  ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
  ctx.strokeStyle = boss.hitFlash > 0 ? '#fde047' : preset.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, barW, barH, 11);
  ctx.fill();
  ctx.stroke();

  // Preenchimento
  if (ratio > 0) {
    const fillW = Math.max(8, (barW - 4) * ratio);
    const fillGrad = ctx.createLinearGradient(x, y, x + barW, y);
    if (ratio > 0.25) {
      fillGrad.addColorStop(0, preset.hpBarStart);
      fillGrad.addColorStop(1, preset.hpBarEnd);
    } else {
      fillGrad.addColorStop(0, '#dc2626');
      fillGrad.addColorStop(1, '#fb7185');
    }
    ctx.fillStyle = fillGrad;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, fillW, barH - 4, 9);
    ctx.fill();
  }

  // Texto HP grande com números tabulares
  const hpText = `${Math.round(boss.hp).toLocaleString('pt-BR')} / ${Math.round(boss.maxHp).toLocaleString('pt-BR')}`;
  ctx.font = '900 12.5px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
  ctx.lineWidth = 3.5;
  ctx.strokeText(hpText, x + barW * 0.5, y + barH * 0.5 + 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(hpText, x + barW * 0.5, y + barH * 0.5 + 0.5);

  // Indicação discreta de cura pendente dos likes (só aparece quando > 0)
  if (likeRegenIntervalSec > 0 && boss.likeDamagePendingHeal > 0 && boss.animState !== 'defeated') {
    const secs = Math.max(0, Math.ceil(boss.likeRegenTimer));
    const mm = Math.floor(secs / 60);
    const ss = String(secs % 60).padStart(2, '0');
    const regenLabel = `+${Math.round(boss.likeDamagePendingHeal)} likes · ${mm}:${ss}`;
    ctx.font = '800 10.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
    ctx.lineWidth = 3;
    ctx.strokeText(regenLabel, x + barW * 0.5, y + barH + 3);
    ctx.fillStyle = '#4ade80';
    ctx.fillText(regenLabel, x + barW * 0.5, y + barH + 3);
  }
  ctx.restore();
}

function drawBossSpeechBubble(
  ctx: CanvasRenderingContext2D,
  boss: RaidBoss,
  canvasW: number,
  anchorY?: number
) {
  if (!boss.speechText) return;
  const maxW = Math.min(248, canvasW - 24);
  ctx.save();
  ctx.font = '800 12px "Outfit", system-ui, sans-serif';

  // Quebra em linhas
  const words = boss.speechText.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW - 24 && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  const shown = lines.slice(0, 4);

  const lineH = 16;
  const padX = 12;
  const padY = 8;
  const headerH = boss.speechUser ? 14 : 0;
  const bw = Math.min(
    maxW,
    Math.max(120, ...shown.map((l) => ctx.measureText(l).width + padX * 2))
  );
  const bh = headerH + shown.length * lineH + padY * 2;
  const bx = Math.max(10, Math.min(canvasW - bw - 10, canvasW - bw - 14));
  const by = Math.max(14, (anchorY !== undefined ? anchorY - 26 : boss.y - 256) - bh);

  ctx.fillStyle = 'rgba(15, 6, 28, 0.94)';
  ctx.strokeStyle = boss.speaking ? '#fde047' : '#a855f7';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 12);
  ctx.fill();
  ctx.stroke();

  // Pontinha do balão
  const tailX = Math.max(bx + 18, Math.min(bx + bw - 18, boss.x - 16));
  ctx.beginPath();
  ctx.moveTo(tailX - 7, by + bh - 1);
  ctx.lineTo(tailX + 2, by + bh + 11);
  ctx.lineTo(tailX + 9, by + bh - 1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (boss.speechUser) {
    ctx.font = '800 10px "Outfit", system-ui, sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`→ @${boss.speechUser.replace(/^@+/, '')}`, bx + padX, by + padY - 1);
  }

  ctx.font = '800 12px "Outfit", system-ui, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  shown.forEach((line, i) => {
    ctx.fillText(line, bx + padX, by + padY + headerH + i * lineH);
  });
  ctx.restore();
}

function drawDragonSpriteBoss(ctx: CanvasRenderingContext2D, engine: LiveRaidContext): boolean {
  const sprites = getDragonSprites();
  const boss = engine.boss;
  const openPart = sprites.processedOpen;
  const closedPart = sprites.processedClosed;
  if (!openPart && !closedPart) return false;

  const t = engine.time;
  const defeated = boss.animState === 'defeated';
  const isCounter = boss.animState === 'counter_attack';
  const isPulled = boss.animState === 'pulled';
  const isChilled = boss.freezeTimer > 0;
  const isHit = boss.hitFlash > 0;
  const isRoaring = isCounter || isPulled || boss.hitFlash > 0.08 || defeated;
  const mouthOpen = boss.speaking ? boss.mouthOpen > 0.34 : isRoaring;

  const part = mouthOpen
    ? (openPart ?? closedPart)!
    : (closedPart ?? openPart)!;

  const layout = getDragonLayout(engine);
  const wobbleX = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 11 : 0;
  const wobbleY = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 6 : 0;
  // Dragão de fogo continua vivo e se mexendo mesmo quando resfriado pelo gelo!
  const breatheY = defeated ? 0 : Math.sin(t * 2.5) * 0.025;
  const breatheX = defeated ? 0 : -Math.sin(t * 2.5) * 0.012;
  const bobY = defeated ? 18 : Math.sin(t * 2.5) * 4;
  const tilt = defeated
    ? 0.18
    : isCounter
      ? boss.activeElimination === 'claw_slash'
        ? -0.10
        : -0.07
      : isPulled
        ? -0.06
        : boss.animState === 'knockback'
          ? 0.08
          : Math.sin(t * 1.85) * 0.022;

  // Pivô natural no peito/ombro para a cabeça e o corpo balançarem na borda direita
  const bodyPivotU = 0.40;
  const bodyPivotV = 0.72;
  const pivotX = layout.drawX + layout.dw * bodyPivotU + wobbleX;
  const pivotY = layout.drawY + layout.dh * bodyPivotV + wobbleY + bobY;

  ctx.save();
  // Sombra suave na linha de base
  ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
  ctx.beginPath();
  ctx.ellipse(layout.drawX + layout.dw * 0.30, boss.y + 4, layout.dw * 0.24, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  if (defeated) {
    ctx.globalAlpha = Math.max(0.24, boss.respawnTimer / 4.2);
  }

  ctx.translate(pivotX, pivotY);
  ctx.rotate(tilt);
  ctx.scale(1 + breatheX, 1 + breatheY);

  const imgX = -layout.dw * bodyPivotU;
  const imgY = -layout.dh * bodyPivotV;

  // Corpo vermelho do dragão de fogo (não vira estátua congelada!)
  ctx.drawImage(part.body, imgX, imgY, layout.dw, layout.dh);

  // Flash de impacto dourado quando leva dano (sem caixa azul e sem travar a GPU)
  if (isHit) {
    const hitAlpha = Math.min(0.45, boss.hitFlash * 2.0);
    const hx = (0.24 - bodyPivotU) * layout.dw;
    const hy = (0.40 - bodyPivotV) * layout.dh;
    const hg = ctx.createRadialGradient(hx, hy, 8, hx, hy, layout.dw * 0.22);
    hg.addColorStop(0, `rgba(254, 249, 195, ${hitAlpha})`);
    hg.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, hy, layout.dw * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Coordenadas locais da boca e do olho
  const localEyeX = (0.195 - bodyPivotU) * layout.dw;
  const localEyeY = (0.305 - bodyPivotV) * layout.dh;
  const localMouthX = (0.205 - bodyPivotU) * layout.dw;
  const localMouthY = (0.415 - bodyPivotV) * layout.dh;

  // Brilho pulsante nos olhos do dragão de fogo
  const isBeam = isCounter && boss.activeElimination === 'eye_beam';
  const eyePulse = isBeam ? 1 : boss.speaking ? 0.85 : 0.4 + Math.sin(t * 4.5) * 0.2;
  const eyeColor = isBeam ? 'rgba(254, 240, 138,' : 'rgba(251, 146, 60,';
  const eyeR = isBeam ? 32 : boss.speaking ? 20 : 14;
  const eyeGrad = ctx.createRadialGradient(localEyeX, localEyeY, 2, localEyeX, localEyeY, eyeR);
  eyeGrad.addColorStop(0, `${eyeColor}${eyePulse})`);
  eyeGrad.addColorStop(1, `${eyeColor}0)`);
  ctx.fillStyle = eyeGrad;
  ctx.beginPath();
  ctx.arc(localEyeX, localEyeY, eyeR, 0, Math.PI * 2);
  ctx.fill();

  // Labaredas / brasas saindo da boca aberta quando ruge ou fala com o chat
  if (mouthOpen && !defeated) {
    const flameStrength = isCounter ? 1 : boss.speaking ? 0.65 : 0.35;
    const flameLen = isCounter ? 86 + Math.sin(t * 36) * 22 : boss.speaking ? 34 + Math.sin(t * 28) * 10 : 18;
    const fg = ctx.createRadialGradient(
      localMouthX - flameLen * 0.22,
      localMouthY + 6,
      4,
      localMouthX - flameLen * 0.38,
      localMouthY + 12,
      flameLen
    );
    fg.addColorStop(0, `rgba(254, 249, 195, ${0.88 * flameStrength})`);
    fg.addColorStop(0.45, `rgba(249, 115, 22, ${0.7 * flameStrength})`);
    fg.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(localMouthX - flameLen * 0.32, localMouthY + 8, flameLen * 0.68, flameLen * 0.36, 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fagulhas de fogo sempre vivas
  if (!defeated) {
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.9 + i * 0.27) % 1;
      const sx = localMouthX - p * 48 + Math.sin(t * 6 + i * 2) * 8;
      const sy = localMouthY - p * 54;
      ctx.fillStyle = `rgba(253, 224, 71, ${(1 - p) * 0.85})`;
      ctx.beginPath();
      ctx.arc(sx, sy, (1 - p) * 3.5 + 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ======== ANIMAÇÃO REAL DA MÃO / GARRA DIANTEIRA DO DRAGÃO ========
  const clawLocalPivotX = imgX + layout.dw * CLAW_PIVOT_U;
  const clawLocalPivotY = imgY + layout.dh * CLAW_PIVOT_V;

  let clawDx = 0;
  let clawDy = 0;
  let clawRot = 0;
  let clawScale = 1;
  let clawGlow = 0;
  let clawSlashArc = 0;

  if (!defeated) {
    if (isCounter && boss.activeElimination === 'claw_slash') {
      const p = getCounterProgress(boss);
      // Converte alvo da tela para coordenadas locais do dragão
      const targetScreenX = boss.counterTargetX ?? engine.width * 0.34;
      const targetScreenY = boss.counterTargetY ?? boss.y - 54;
      const palmBaseScreenX = pivotX + (imgX + layout.dw * 0.135);
      const palmBaseScreenY = pivotY + (imgY + layout.dh * 0.64);
      const reachDx = Math.max(-engine.width * 0.62, Math.min(-36, targetScreenX - palmBaseScreenX));
      const reachDy = Math.max(-120, Math.min(115, targetScreenY - palmBaseScreenY));

      if (p < 0.24) {
        // 1. Prepara / arma a garra para trás e para cima
        const k = easeOutCubic(p / 0.24);
        clawDx = 24 * k;
        clawDy = -38 * k;
        clawRot = 0.56 * k;
        clawScale = 1 + 0.08 * k;
        clawGlow = 0.7 * k;
      } else if (p < 0.52) {
        // 2. Bote violento até o inimigo!
        const k = easeOutCubic((p - 0.24) / 0.28);
        clawDx = 24 + (reachDx - 24) * k;
        clawDy = -38 + (reachDy - 18 + 38) * k;
        clawRot = 0.56 + (-0.52 - 0.56) * k;
        clawScale = 1.08 + 0.24 * k;
        clawGlow = 1;
        clawSlashArc = Math.sin(k * Math.PI);
      } else if (p < 0.68) {
        // 3. Rasga para baixo (follow-through feroz)
        const k = easeInOutQuad((p - 0.52) / 0.16);
        clawDx = reachDx + 18 * k;
        clawDy = reachDy - 18 + 68 * k;
        clawRot = -0.52 - 0.34 * k;
        clawScale = 1.32 - 0.12 * k;
        clawGlow = 0.85 * (1 - k * 0.5);
        clawSlashArc = 1 - k * 0.7;
      } else {
        // 4. Recolhe de volta para a guarda
        const k = easeInOutQuad((p - 0.68) / 0.32);
        clawDx = (reachDx + 18) * (1 - k);
        clawDy = (reachDy + 50) * (1 - k);
        clawRot = -0.86 * (1 - k);
        clawScale = 1.2 - 0.2 * k;
        clawGlow = 0.4 * (1 - k);
      }

      // Feixe/energia conectando o ombro à mão durante o bote longo para não parecer solta
      if (Math.hypot(clawDx, clawDy) > 22) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(153, 27, 27, 0.9)';
        ctx.lineWidth = 30;
        ctx.beginPath();
        ctx.moveTo(clawLocalPivotX + 6, clawLocalPivotY);
        ctx.lineTo(clawLocalPivotX + clawDx * 0.86, clawLocalPivotY + clawDy * 0.86);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(239, 68, 68, 0.92)';
        ctx.lineWidth = 20;
        ctx.beginPath();
        ctx.moveTo(clawLocalPivotX + 6, clawLocalPivotY);
        ctx.lineTo(clawLocalPivotX + clawDx * 0.88, clawLocalPivotY + clawDy * 0.88);
        ctx.stroke();

        ctx.strokeStyle = `rgba(253, 224, 71, ${0.72 * Math.max(0.3, clawGlow)})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(clawLocalPivotX + 4, clawLocalPivotY);
        ctx.lineTo(clawLocalPivotX + clawDx * 0.94, clawLocalPivotY + clawDy * 0.94);
        ctx.stroke();
        ctx.restore();
      }
    } else if (isCounter && boss.activeElimination === 'meteor_slam') {
      const p = getCounterProgress(boss);
      if (p < 0.35) {
        const k = easeOutCubic(p / 0.35);
        clawDy = -56 * k;
        clawDx = 12 * k;
        clawRot = 0.65 * k;
        clawGlow = 0.85 * k;
      } else if (p < 0.58) {
        const k = easeOutCubic((p - 0.35) / 0.23);
        clawDy = -56 + 104 * k;
        clawDx = 12 - 42 * k;
        clawRot = 0.65 - 1.15 * k;
        clawScale = 1 + 0.16 * k;
        clawGlow = 1;
      } else {
        const k = easeInOutQuad((p - 0.58) / 0.42);
        clawDy = 48 * (1 - k);
        clawDx = -30 * (1 - k);
        clawRot = -0.5 * (1 - k);
        clawScale = 1.16 - 0.16 * k;
        clawGlow = 1 - k;
      }
    } else if (isCounter && boss.activeElimination === 'eye_beam') {
      const p = getCounterProgress(boss);
      const lift = Math.sin(p * Math.PI);
      clawDx = -18 * lift;
      clawDy = -16 * lift;
      clawRot = -0.18 * lift;
      clawGlow = 0.45 * lift;
    } else if (isHit) {
      clawDx = 10;
      clawDy = -6;
      clawRot = 0.14;
    } else {
      // Guarda viva e ameaçadora: a mão respira, balança e ameaça o tempo todo!
      clawDx = Math.sin(t * 2.1) * 5.5;
      clawDy = Math.cos(t * 2.6) * 4.5 - 2;
      clawRot = Math.sin(t * 2.4 - 0.5) * 0.075;
    }
  }

  ctx.save();
  ctx.translate(clawLocalPivotX + clawDx, clawLocalPivotY + clawDy);
  ctx.rotate(clawRot);
  ctx.scale(clawScale, clawScale);

  // Aura de fogo envolta das garras quando carrega/ataca com a mão
  if (clawGlow > 0.05) {
    const gPalmX = (0.12 - CLAW_PIVOT_U) * layout.dw;
    const gPalmY = (0.64 - CLAW_PIVOT_V) * layout.dh;
    const gr = layout.dw * 0.13;
    const fg = ctx.createRadialGradient(gPalmX, gPalmY, 4, gPalmX, gPalmY, gr);
    fg.addColorStop(0, `rgba(254, 249, 195, ${0.85 * clawGlow})`);
    fg.addColorStop(0.5, `rgba(249, 115, 22, ${0.65 * clawGlow})`);
    fg.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(gPalmX, gPalmY, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.drawImage(part.claw, -layout.dw * CLAW_PIVOT_U, -layout.dh * CLAW_PIVOT_V, layout.dw, layout.dh);

  // Rastros de fogo saindo das pontas das garras no rasgo!
  if (clawSlashArc > 0.05) {
    ctx.lineCap = 'round';
    const baseX = (0.09 - CLAW_PIVOT_U) * layout.dw;
    const baseY = (0.63 - CLAW_PIVOT_V) * layout.dh;
    for (let i = -1; i <= 1; i++) {
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.9 * clawSlashArc})`;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(baseX + 26, baseY - 26 + i * 20);
      ctx.lineTo(baseX - 38, baseY + 34 + i * 20);
      ctx.stroke();

      ctx.strokeStyle = `rgba(254, 249, 195, ${0.95 * clawSlashArc})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(baseX + 20, baseY - 22 + i * 20);
      ctx.lineTo(baseX - 34, baseY + 30 + i * 20);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Efeito de "resfriado" SÓ NA PARTE DE BAIXO (gelo não congela o dragão de fogo!)
  if (isChilled) {
    const chillAlpha = Math.min(1, boss.freezeTimer / 0.6);
    const baseY = imgY + layout.dh * 0.94;
    const frostGrad = ctx.createRadialGradient(
      localEyeX + 34,
      baseY - 6,
      10,
      localEyeX + 34,
      baseY - 12,
      layout.dw * 0.22
    );
    frostGrad.addColorStop(0, `rgba(224, 242, 254, ${0.65 * chillAlpha})`);
    frostGrad.addColorStop(0.55, `rgba(125, 211, 252, ${0.28 * chillAlpha})`);
    frostGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = frostGrad;
    ctx.beginPath();
    ctx.ellipse(localEyeX + 34, baseY - 10, layout.dw * 0.20, 38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cristais baixos de geada só nos pés
    ctx.strokeStyle = `rgba(224, 242, 254, ${0.9 * chillAlpha})`;
    ctx.fillStyle = `rgba(240, 249, 255, ${0.72 * chillAlpha})`;
    ctx.lineWidth = 1.6;
    for (let s = -2; s <= 2; s++) {
      const sx = localEyeX + 34 + s * 22;
      const h = 16 + (Math.abs(s) % 2) * 10;
      ctx.beginPath();
      ctx.moveTo(sx - 7, baseY);
      ctx.lineTo(sx, baseY - h);
      ctx.lineTo(sx + 7, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Nevoeiro frio leve subindo dos pés
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.9 + i * 0.25) % 1;
      const fx = localEyeX + 4 + ((i * 29) % 72) + Math.sin(t * 3 + i) * 6;
      const fy = baseY - p * 44;
      ctx.fillStyle = `rgba(224, 242, 254, ${(1 - p) * 0.65 * chillAlpha})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 4 + p * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bolhas tóxicas quando envenenado
  if (boss.poisonTimer > 0) {
    for (let b = 0; b < 4; b++) {
      const by = -((t * 58 + b * 36) % 140) + 20;
      const bx = localEyeX + 18 + Math.sin(t * 4 + b * 2) * 32;
      ctx.fillStyle = 'rgba(163, 230, 53, 0.82)';
      ctx.beginPath();
      ctx.arc(bx, by, 4 + (b % 2) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  const barY = Math.max(52, layout.headTopY - 28);
  drawBossHpBar(ctx, engine, barY);
  drawBossSpeechBubble(ctx, boss, engine.width, barY);
  return true;
}

function drawGorillaSpriteBoss(ctx: CanvasRenderingContext2D, engine: LiveRaidContext): boolean {
  const sprites = getGorillaSprites();
  const boss = engine.boss;
  const isMouthOpen =
    boss.animState === 'counter_attack' ||
    boss.animState === 'taunt' ||
    boss.animState === 'hurt' ||
    boss.mouthOpen > 0.35;

  const part = isMouthOpen
    ? sprites.processedOpen || sprites.processedClosed
    : sprites.processedClosed || sprites.processedOpen;
  if (!part) return false;

  const t = engine.time;
  const defeated = boss.animState === 'defeated';
  const isCounter = boss.animState === 'counter_attack';
  const isHit = boss.hitFlash > 0;
  const isChilled = boss.freezeTimer > 0;

  const layout = getGorillaLayout(engine);
  const wobbleX = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 14 : 0;
  const wobbleY = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 8 : 0;
  const breathe = defeated ? 0 : Math.sin(t * 2.8) * 3.8;
  const tilt = defeated
    ? 0.24
    : isCounter
      ? boss.activeElimination === 'meteor_slam'
        ? -0.10
        : -0.07
      : isHit
        ? 0.055
        : Math.sin(t * 1.9) * 0.02;

  const pivotX = layout.drawX + layout.dw * 0.34;
  const pivotY = boss.y - layout.dh * 0.36;
  const imgX = layout.drawX - pivotX;
  const imgY = layout.drawY - pivotY;

  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
  ctx.beginPath();
  ctx.ellipse(layout.drawX + layout.dw * 0.30, boss.y + 4, layout.dw * 0.28, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  if (defeated) {
    ctx.globalAlpha = Math.max(0.22, boss.respawnTimer / 4.2);
  }

  ctx.translate(pivotX + wobbleX, pivotY + wobbleY + breathe + (defeated ? 16 : 0));
  ctx.rotate(tilt);

  ctx.drawImage(part.body, imgX, imgY, layout.dw, layout.dh);

  if (isHit && !defeated) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.65, boss.hitFlash * 2.4);
    ctx.drawImage(part.whiteBody, imgX, imgY, layout.dw, layout.dh);
    ctx.restore();
  }

  // Brilho feroz nos olhos vermelhos durante contra-ataque
  const localEyeX = layout.eyeX - pivotX;
  const localEyeY = layout.eyeY - pivotY;
  if (!defeated) {
    const eyeGlow = isCounter && boss.activeElimination === 'eye_beam' ? 0.95 : 0.42 + Math.sin(t * 5) * 0.14;
    const g = ctx.createRadialGradient(localEyeX, localEyeY, 1, localEyeX, localEyeY, 14);
    g.addColorStop(0, `rgba(255, 255, 255, ${eyeGlow})`);
    g.addColorStop(0.45, `rgba(239, 68, 68, ${eyeGlow * 0.9})`);
    g.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(localEyeX, localEyeY, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // ======== ANIMAÇÃO DO PUNHO GIGANTE DO KONG FURIOSO ========
  const fistPivotX = imgX + layout.dw * GORILLA_FIST_PIVOT_U;
  const fistPivotY = imgY + layout.dh * GORILLA_FIST_PIVOT_V;
  let fistDx = 0;
  let fistDy = 0;
  let fistRot = 0;
  let fistScale = 1;
  let fistGlow = 0;

  if (!defeated) {
    if (isCounter && boss.activeElimination === 'claw_slash') {
      const p = getCounterProgress(boss);
      const targetScreenX = boss.counterTargetX ?? engine.width * 0.34;
      const targetScreenY = boss.counterTargetY ?? boss.y - 54;
      const fistScreenX = pivotX + (imgX + layout.dw * 0.14);
      const fistScreenY = pivotY + (imgY + layout.dh * 0.52);
      const reachDx = Math.max(-engine.width * 0.62, Math.min(-34, targetScreenX - fistScreenX));
      const reachDy = Math.max(-110, Math.min(110, targetScreenY - fistScreenY));

      if (p < 0.24) {
        const k = easeOutCubic(p / 0.24);
        fistDx = 26 * k;
        fistDy = -28 * k;
        fistRot = 0.45 * k;
        fistGlow = 0.7 * k;
      } else if (p < 0.52) {
        const k = easeOutCubic((p - 0.24) / 0.28);
        fistDx = 26 + (reachDx - 26) * k;
        fistDy = -28 + (reachDy + 28) * k;
        fistRot = 0.45 - 0.68 * k;
        fistScale = 1 + 0.28 * k;
        fistGlow = 1;
      } else if (p < 0.68) {
        const k = easeInOutQuad((p - 0.52) / 0.16);
        fistDx = reachDx + 16 * k;
        fistDy = reachDy + 26 * k;
        fistScale = 1.28 - 0.12 * k;
        fistGlow = 0.8 * (1 - k * 0.5);
      } else {
        const k = easeInOutQuad((p - 0.68) / 0.32);
        fistDx = (reachDx + 16) * (1 - k);
        fistDy = (reachDy + 26) * (1 - k);
        fistRot = -0.23 * (1 - k);
        fistScale = 1.16 - 0.16 * k;
        fistGlow = 0.4 * (1 - k);
      }

      if (Math.hypot(fistDx, fistDy) > 22) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(30, 27, 46, 0.92)';
        ctx.lineWidth = 34;
        ctx.beginPath();
        ctx.moveTo(fistPivotX + 6, fistPivotY);
        ctx.lineTo(fistPivotX + fistDx * 0.86, fistPivotY + fistDy * 0.86);
        ctx.stroke();

        ctx.strokeStyle = `rgba(249, 115, 22, ${0.75 * Math.max(0.3, fistGlow)})`;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(fistPivotX + 4, fistPivotY);
        ctx.lineTo(fistPivotX + fistDx * 0.94, fistPivotY + fistDy * 0.94);
        ctx.stroke();
        ctx.restore();
      }
    } else if (isCounter && boss.activeElimination === 'meteor_slam') {
      const p = getCounterProgress(boss);
      if (p < 0.36) {
        const k = easeOutCubic(p / 0.36);
        fistDy = -64 * k;
        fistDx = 12 * k;
        fistRot = 0.55 * k;
        fistGlow = 0.9 * k;
      } else if (p < 0.58) {
        const k = easeOutCubic((p - 0.36) / 0.22);
        fistDy = -64 + 120 * k;
        fistDx = 12 - 38 * k;
        fistRot = 0.55 - 1.05 * k;
        fistScale = 1 + 0.18 * k;
        fistGlow = 1;
      } else {
        const k = easeInOutQuad((p - 0.58) / 0.42);
        fistDy = 56 * (1 - k);
        fistDx = -26 * (1 - k);
        fistRot = -0.5 * (1 - k);
        fistScale = 1.18 - 0.18 * k;
        fistGlow = 1 - k;
      }
    } else if (isHit) {
      fistDx = 10;
      fistDy = -5;
      fistRot = 0.12;
    } else {
      // Guarda viva: balança o punho pronto para bater!
      fistDx = Math.sin(t * 2.3) * 5;
      fistDy = Math.cos(t * 2.8) * 4.2;
      fistRot = Math.sin(t * 2.1) * 0.065;
    }
  }

  ctx.save();
  ctx.translate(fistPivotX + fistDx, fistPivotY + fistDy);
  ctx.rotate(fistRot);
  ctx.scale(fistScale, fistScale);

  if (fistGlow > 0.05) {
    const gfX = (0.14 - GORILLA_FIST_PIVOT_U) * layout.dw;
    const gfY = (0.50 - GORILLA_FIST_PIVOT_V) * layout.dh;
    const gr = layout.dw * 0.14;
    const fg = ctx.createRadialGradient(gfX, gfY, 4, gfX, gfY, gr);
    fg.addColorStop(0, `rgba(254, 240, 138, ${0.8 * fistGlow})`);
    fg.addColorStop(0.5, `rgba(249, 115, 22, ${0.58 * fistGlow})`);
    fg.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(gfX, gfY, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.drawImage(part.claw, -layout.dw * GORILLA_FIST_PIVOT_U, -layout.dh * GORILLA_FIST_PIVOT_V, layout.dw, layout.dh);
  if (isHit && !defeated) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.65, boss.hitFlash * 2.4);
    ctx.drawImage(part.whiteClaw, -layout.dw * GORILLA_FIST_PIVOT_U, -layout.dh * GORILLA_FIST_PIVOT_V, layout.dw, layout.dh);
    ctx.restore();
  }
  ctx.restore();

  // Efeito de gelo só na base/pés quando resfriado
  if (isChilled) {
    const chillAlpha = Math.min(1, boss.freezeTimer / 0.6);
    const baseY = imgY + layout.dh * 0.94;
    ctx.fillStyle = `rgba(186, 230, 253, ${0.5 * chillAlpha})`;
    ctx.beginPath();
    ctx.ellipse(localEyeX + 12, baseY - 6, layout.dw * 0.22, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let s = -2; s <= 2; s++) {
      const sx = localEyeX + 12 + s * 22;
      const h = 15 + (Math.abs(s) % 2) * 9;
      ctx.fillStyle = `rgba(240, 249, 255, ${0.72 * chillAlpha})`;
      ctx.beginPath();
      ctx.moveTo(sx - 6, baseY);
      ctx.lineTo(sx, baseY - h);
      ctx.lineTo(sx + 6, baseY);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (boss.poisonTimer > 0) {
    for (let b = 0; b < 4; b++) {
      const by = -((t * 58 + b * 36) % 140) + 20;
      const bx = localEyeX + 16 + Math.sin(t * 4 + b * 2) * 30;
      ctx.fillStyle = 'rgba(163, 230, 53, 0.82)';
      ctx.beginPath();
      ctx.arc(bx, by, 4 + (b % 2) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  const barY = Math.max(52, layout.headTopY - 22);
  drawBossHpBar(ctx, engine, barY);
  drawBossSpeechBubble(ctx, boss, engine.width, barY);
  return true;
}

function drawBoss2D(ctx: CanvasRenderingContext2D, engine: LiveRaidContext) {
  const boss = engine.boss;
  // Dragão Rubro usa as imagens PNG transparentes oficiais do usuário com lip-sync real!
  if (boss.id === 'senhor_b36' && drawDragonSpriteBoss(ctx, engine)) {
    return;
  }
  // Kong Furioso (2ª opção de chefão) usa as imagens oficiais do gorila com lip-sync e soco animado!
  if (boss.id === 'glacius_rex' && drawGorillaSpriteBoss(ctx, engine)) {
    return;
  }

  const t = engine.time;
  const defeated = boss.animState === 'defeated';
  const breathe = defeated ? 0 : Math.sin(t * 3.1) * 4;
  const wobbleX = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 12 : 0;
  const wobbleY = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 6 : 0;
  const isCounter = boss.animState === 'counter_attack';
  const isPulled = boss.animState === 'pulled';
  const isFrozen = boss.freezeTimer > 0;
  const isStunned = boss.stunTimer > 0;
  const isHit = boss.hitFlash > 0;

  const tilt = defeated
    ? 0.42
    : isCounter
      ? -0.22
      : isPulled
        ? -0.18
        : boss.animState === 'knockback'
          ? 0.16
          : Math.sin(t * 2.1) * 0.035;

  const x = boss.x + wobbleX;
  const y = boss.y + wobbleY;

  ctx.save();
  // Sombra no chão
  ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
  ctx.beginPath();
  ctx.ellipse(x, boss.y + 4, defeated ? 76 : 62, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  if (defeated) {
    ctx.globalAlpha = Math.max(0.22, boss.respawnTimer / 4.2);
  }

  ctx.translate(x, y + (defeated ? 16 : 0));
  ctx.scale(1.18, 1.18);
  ctx.rotate(tilt);

  const isIceBoss = boss.id === 'glacius_rex';
  const isMechaBoss = boss.id === 'mecha_vortex';
  const preset = getBossPreset(boss.id);

  // Paleta temática do chefão ativo (100% branco gelado quando congelado!)
  const capeFill = isFrozen ? '#e2e8f0' : isHit ? '#ffffff' : isIceBoss ? '#0c4a6e' : isMechaBoss ? '#1e293b' : '#2e1065';
  const capeStroke = isFrozen ? '#ffffff' : isIceBoss ? '#38bdf8' : isMechaBoss ? '#4ade80' : '#7e22ce';
  const legFill = isFrozen ? '#f1f5f9' : isHit ? '#ffffff' : isIceBoss ? '#1e3a5f' : isMechaBoss ? '#334155' : '#1e1b4b';
  const torsoFill = isFrozen ? '#f8fafc' : isHit ? '#fef08a' : isIceBoss ? '#0f2942' : isMechaBoss ? '#1f2937' : '#0f172a';
  const torsoStroke = isFrozen ? '#ffffff' : isHit ? '#ffffff' : preset.accent;
  const shoulderFill = isFrozen ? '#f8fafc' : isHit ? '#ffffff' : isIceBoss ? '#0369a1' : isMechaBoss ? '#374151' : '#1f2937';
  const spikeFill = isFrozen ? '#ffffff' : isIceBoss ? '#bae6fd' : isMechaBoss ? '#4ade80' : '#fb923c';
  const headFill = isFrozen ? '#ffffff' : isHit ? '#ffffff' : isIceBoss ? '#172554' : isMechaBoss ? '#27272a' : '#18181b';

  // Capa / placas traseiras do chefe
  const capeWave = Math.sin(t * 4.2) * (isMechaBoss ? 4 : 12);
  ctx.fillStyle = capeFill;
  ctx.strokeStyle = capeStroke;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-24, -108 + breathe);
  ctx.quadraticCurveTo(46, -92, 60 + capeWave, -12);
  ctx.lineTo(28 + capeWave * 0.6, -18);
  ctx.lineTo(14 + capeWave * 0.3, -6);
  ctx.lineTo(-16, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pernas / base pesada
  ctx.fillStyle = legFill;
  ctx.beginPath();
  ctx.roundRect(-28, -42, 22, 42, isMechaBoss ? 4 : 8);
  ctx.roundRect(8, -42, 22, 42, isMechaBoss ? 4 : 8);
  ctx.fill();

  // Tronco blindado
  ctx.fillStyle = torsoFill;
  ctx.strokeStyle = torsoStroke;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-42, -112 + breathe, 84, 78, isMechaBoss ? 10 : 22);
  ctx.fill();
  ctx.stroke();

  // Núcleo energético no peito
  const corePulse = 0.72 + Math.sin(t * 6) * 0.28;
  ctx.fillStyle = isFrozen
    ? `rgba(125, 211, 252, ${corePulse})`
    : isIceBoss
      ? `rgba(56, 189, 248, ${corePulse})`
      : isMechaBoss
        ? `rgba(74, 222, 128, ${corePulse})`
        : `rgba(249, 115, 22, ${corePulse})`;
  if (isMechaBoss) {
    ctx.beginPath();
    ctx.arc(0, -72 + breathe, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -88 + breathe);
    ctx.lineTo(15, -72 + breathe);
    ctx.lineTo(0, -54 + breathe);
    ctx.lineTo(-15, -72 + breathe);
    ctx.closePath();
    ctx.fill();
  }

  // Ombreiras com espinhos/cristais/propulsores
  const drawShoulder = (side: -1 | 1) => {
    const sx = side * 48;
    const sy = -98 + breathe + Math.sin(t * 3.8 + side) * 4;
    ctx.fillStyle = shoulderFill;
    ctx.strokeStyle = isFrozen ? '#38bdf8' : preset.accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (isMechaBoss) {
      ctx.roundRect(sx - 18, sy - 16, 36, 32, 6);
    } else {
      ctx.arc(sx, sy, 18, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = spikeFill;
    ctx.beginPath();
    ctx.moveTo(sx + side * 6, sy - 14);
    ctx.lineTo(sx + side * 24, sy - (isIceBoss ? 34 : 28));
    ctx.lineTo(sx + side * 14, sy - 2);
    ctx.closePath();
    ctx.fill();
  };
  drawShoulder(-1);
  drawShoulder(1);

  // Braço/garra esquerda (frente, varia conforme a animação de eliminação do chefão!)
  const isClawCounter = isCounter && boss.activeElimination === 'claw_slash';
  const isSlamCounter = isCounter && boss.activeElimination === 'meteor_slam';
  const isBeamCounter = isCounter && boss.activeElimination === 'eye_beam';
  const clawOffsetX = isClawCounter ? -82 : isSlamCounter ? -22 : Math.sin(t * 3.2) * 5;
  const clawOffsetY = isClawCounter ? -10 : isSlamCounter ? -64 : Math.cos(t * 3.2) * 6;
  ctx.fillStyle = isHit ? '#ffffff' : isIceBoss ? '#0284c7' : isMechaBoss ? '#475569' : '#312e81';
  ctx.strokeStyle = isCounter ? '#fde047' : preset.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(-50 + clawOffsetX, -58 + breathe + clawOffsetY, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = -1; i <= 1; i++) {
    ctx.fillStyle = isIceBoss ? '#e0f2fe' : isMechaBoss ? '#fde047' : '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-64 + clawOffsetX, -62 + breathe + clawOffsetY + i * 7);
    ctx.lineTo(-80 + clawOffsetX, -56 + breathe + clawOffsetY + i * 10);
    ctx.lineTo(-61 + clawOffsetX, -54 + breathe + clawOffsetY + i * 7);
    ctx.closePath();
    ctx.fill();
  }

  // Cabeça temática (Chifres / Coroa de Gelo / Antenas Cibernéticas)
  const headY = -126 + breathe;
  if (isIceBoss) {
    // Coroa de cristais glaciais
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-26, headY - 20);
    ctx.lineTo(-22, headY - 48);
    ctx.lineTo(-10, headY - 28);
    ctx.lineTo(0, headY - 58);
    ctx.lineTo(10, headY - 28);
    ctx.lineTo(22, headY - 48);
    ctx.lineTo(26, headY - 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (isMechaBoss) {
    // Antenas / torres de radar cibernéticas
    ctx.fillStyle = '#4ade80';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-26, headY - 54, 6, 34);
    ctx.fillRect(20, headY - 54, 6, 34);
    ctx.beginPath();
    ctx.arc(-23, headY - 57, 6, 0, Math.PI * 2);
    ctx.arc(23, headY - 57, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Chifres demoníacos clássicos do SENHOR B36
    ctx.fillStyle = '#b91c1c';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-22, headY - 12);
    ctx.quadraticCurveTo(-48, headY - 40, -34, headY - 58);
    ctx.quadraticCurveTo(-24, headY - 38, -12, headY - 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(22, headY - 12);
    ctx.quadraticCurveTo(48, headY - 40, 34, headY - 58);
    ctx.quadraticCurveTo(24, headY - 38, 12, headY - 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Crânio / capacete
  ctx.fillStyle = headFill;
  ctx.strokeStyle = isFrozen ? '#7dd3fc' : preset.accent;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.roundRect(-29, headY - 24, 58, 44, isMechaBoss ? 7 : 15);
  ctx.fill();
  ctx.stroke();

  // Olhos brilhantes (acendem forte durante o Raio dos Olhos!)
  const eyeColor = isBeamCounter
    ? '#fef08a'
    : isFrozen
      ? '#bae6fd'
      : isStunned
        ? '#fde047'
        : boss.speaking
          ? '#facc15'
          : isIceBoss
            ? '#7dd3fc'
            : isMechaBoss
              ? '#4ade80'
              : '#fb7185';
  ctx.fillStyle = eyeColor;
  if (defeated) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-18, headY - 11);
    ctx.lineTo(-8, headY - 1);
    ctx.moveTo(-8, headY - 11);
    ctx.lineTo(-18, headY - 1);
    ctx.moveTo(4, headY - 11);
    ctx.lineTo(14, headY - 1);
    ctx.moveTo(14, headY - 11);
    ctx.lineTo(4, headY - 1);
    ctx.stroke();
  } else if (isBeamCounter) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(-13, headY - 6, 9, 0, Math.PI * 2);
    ctx.arc(9, headY - 6, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(-13, headY - 6, 5, 0, Math.PI * 2);
    ctx.arc(9, headY - 6, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (isMechaBoss) {
    // Visor cibernético contínuo com scanner animado
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-22, headY - 11, 44, 12);
    ctx.fillStyle = eyeColor;
    ctx.fillRect(-20, headY - 9, 40, 8);
    const scanX = -18 + (Math.sin(t * 5) * 0.5 + 0.5) * 26;
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(scanX, headY - 9, 10, 8);
  } else {
    ctx.beginPath();
    ctx.moveTo(-21, headY - 10);
    ctx.lineTo(-6, headY - 4);
    ctx.lineTo(-19, headY - 1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(17, headY - 10);
    ctx.lineTo(2, headY - 4);
    ctx.lineTo(15, headY - 1);
    ctx.closePath();
    ctx.fill();
  }

  // Mandíbula articulada (abre e mexe junto com a voz da IA!)
  const jawOpen = isCounter ? 12 : boss.mouthOpen * 13;
  ctx.fillStyle = '#450a0a';
  ctx.beginPath();
  ctx.roundRect(-18, headY + 4, 34, 8 + jawOpen, 4);
  ctx.fill();
  // Dentes
  ctx.fillStyle = '#f8fafc';
  for (let d = 0; d < 4; d++) {
    ctx.beginPath();
    ctx.moveTo(-15 + d * 8, headY + 4);
    ctx.lineTo(-11 + d * 8, headY + 9);
    ctx.lineTo(-7 + d * 8, headY + 4);
    ctx.closePath();
    ctx.fill();
  }

  // Efeito de gelo cristalino em vez de caixa azul
  if (isFrozen) {
    for (let i = 0; i < 6; i++) {
      const p = (t * 0.75 + i * 0.17) % 1;
      const fx = -34 + ((i * 29) % 68);
      const fy = -152 + p * 150;
      ctx.fillStyle = `rgba(255, 255, 255, ${(1 - p) * 0.9})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Estrelas girando quando atordoado
  if (isStunned) {
    for (let s = 0; s < 3; s++) {
      const ang = t * 5 + s * ((Math.PI * 2) / 3);
      const sx = Math.cos(ang) * 34;
      const sy = headY - 36 + Math.sin(ang) * 9;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      ctx.fillText('★', sx, sy);
    }
  }

  // Bolhas tóxicas quando envenenado
  if (boss.poisonTimer > 0) {
    for (let b = 0; b < 4; b++) {
      const by = -20 - ((t * 55 + b * 36) % 120);
      const bx = -26 + Math.sin(t * 4 + b * 2) * 28;
      ctx.fillStyle = 'rgba(163, 230, 53, 0.8)';
      ctx.beginPath();
      ctx.arc(bx, by, 4 + (b % 2) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  drawBossHpBar(ctx, engine);
  drawBossSpeechBubble(ctx, boss, engine.width);
}

function drawRaiderBadge(ctx: CanvasRenderingContext2D, r: ActiveRaider) {
  const y = r.y - r.jumpHeight - 110;
  ctx.save();
  ctx.globalAlpha = r.alpha;

  const badgeText = r.username;
  ctx.font = '900 12px "Outfit", system-ui, sans-serif';
  const tw = Math.min(180, Math.max(70, ctx.measureText(badgeText).width + 18));
  ctx.fillStyle = r.isBigCrit ? 'rgba(120, 53, 15, 0.94)' : 'rgba(2, 6, 23, 0.88)';
  ctx.strokeStyle = r.isBigCrit ? '#facc15' : '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(r.x - tw * 0.5, y, tw, 22, 11);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = r.isBigCrit ? '#fef08a' : '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, r.x, y + 11.5, tw - 10);

  // Nome da habilidade atual logo abaixo
  const curStep = r.plan[r.stepIndex];
  if (r.phase === 'attack' && curStep && curStep.kind !== 'basic') {
    ctx.font = '800 11px "Outfit", system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.96)';
    ctx.lineWidth = 3.5;
    ctx.strokeText(curStep.skillName, r.x, y - 9);
    ctx.fillStyle = '#fde047';
    ctx.fillText(curStep.skillName, r.x, y - 9);
  }
  ctx.restore();
}

function drawActiveRaider(ctx: CanvasRenderingContext2D, engine: LiveRaidContext, r: ActiveRaider) {
  ctx.save();
  ctx.globalAlpha = r.alpha;

  // Sombra no chão
  const fade = Math.max(0.3, 1 - r.jumpHeight / 150);
  ctx.fillStyle = `rgba(2, 6, 23, ${0.46 * fade})`;
  ctx.beginPath();
  ctx.ellipse(r.x, r.y + 4, 24 * fade, 7 * fade, 0, 0, Math.PI * 2);
  ctx.fill();

  // Chicote da Mirsileide conectado ao chefão
  if (r.whipActive) {
    const startX = r.x + 18;
    const startY = r.y - r.jumpHeight - 54;
    const endX = startX + (engine.boss.x - startX) * r.whipProgress;
    const endY = startY + (engine.boss.y - 62 - startY) * r.whipProgress;
    ctx.save();
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(
      (startX + endX) * 0.5,
      Math.min(startY, endY) - 24 * Math.sin(r.whipProgress * Math.PI),
      endX,
      endY
    );
    ctx.stroke();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // Cache lazy dos sprites oficiais da Luiza/Clésia (única campeã sem arquivo .glb)
  const drawLuizaSprite = () => {
    const win = window as unknown as { __b36LuizaImgs?: HTMLImageElement[] };
    if (!win.__b36LuizaImgs) {
      win.__b36LuizaImgs = ['/assets/luiza/idle.png', '/assets/luiza/walk_1.png', '/assets/luiza/walk_2.png'].map((src) => {
        const img = new Image();
        img.src = src;
        return img;
      });
    }
    const imgs = win.__b36LuizaImgs;
    const moving = r.phase === 'enter' || r.heroRig.isMoving;
    const idx = moving ? (Math.floor(engine.time * 7) % 2) + 1 : 0;
    const img = imgs[idx] && imgs[idx].complete && imgs[idx].naturalWidth > 0 ? imgs[idx] : imgs[0];
    if (!img || !img.complete || img.naturalWidth <= 0) return false;
    const h = 84;
    const w = h * (img.naturalWidth / img.naturalHeight);
    ctx.drawImage(img, r.x - w * 0.5, r.y - r.jumpHeight - h + 6, w, h);
    return true;
  };

  // Tenta renderizar o modelo 3D real do campeão (.glb com todas as animações!)
  // Reduzimos para 0.68x ancorado nos pés para o Chefão parecer gigante e imponente!
  const rot = r.enterRotation || 0;
  let drewHero = false;
  ctx.save();
  if (Math.abs(rot) > 0.008) {
    const pivotY = r.y - r.jumpHeight - 44;
    ctx.translate(r.x, pivotY);
    ctx.rotate(rot);
    ctx.translate(-r.x, -pivotY);
  }
  if (r.heroId !== 'clesia') {
    try {
      ctx.save();
      ctx.translate(r.x, r.y - r.jumpHeight);
      ctx.scale(0.68, 0.68);
      drewHero = drawHero3DIfEquipped(ctx, r.heroRig, engine.time, 0.9);
      ctx.restore();
    } catch {
      drewHero = false;
    }
  } else {
    drewHero = drawLuizaSprite();
  }
  ctx.restore();

  // Estrelinhas brilhantes discretas enquanto o campeão faz entrada especial
  if (r.phase === 'enter' && (r.enterStyle === 'sparkle' || r.enterStyle === 'dive')) {
    const by = r.y - r.jumpHeight - 46;
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const ang = engine.time * 6.5 + (i * Math.PI * 2) / 5;
      const dist = r.enterStyle === 'sparkle' ? 28 + Math.sin(engine.time * 9 + i) * 8 : 22;
      const sx = r.x + Math.cos(ang) * dist;
      const sy = by + Math.sin(ang) * dist * 0.72;
      const sr = r.enterStyle === 'sparkle' ? 5.5 : 3.8;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(0, -sr);
      ctx.lineTo(sr * 0.32, -sr * 0.32);
      ctx.lineTo(sr, 0);
      ctx.lineTo(sr * 0.32, sr * 0.32);
      ctx.lineTo(0, sr);
      ctx.lineTo(-sr * 0.32, sr * 0.32);
      ctx.lineTo(-sr, 0);
      ctx.lineTo(-sr * 0.32, -sr * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Enquanto o .glb 3D termina de carregar, mostra um portal energético limpo (sem bonequinho fake!)
  if (!drewHero) {
    const by = r.y - r.jumpHeight;
    const pulse = 0.72 + Math.sin(engine.time * 10) * 0.28;
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.ellipse(r.x, by, 30, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(r.x, by - 46, 20, 42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = '900 11px "Outfit", system-ui, sans-serif';
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(r.heroName, r.x, by - 46);
    ctx.restore();
  }

  // Flash de contra-ataque fatal
  if (r.hitFlash > 0) {
    ctx.fillStyle = `rgba(239, 68, 68, ${Math.min(0.6, r.hitFlash * 1.4)})`;
    ctx.beginPath();
    ctx.arc(r.x, r.y - r.jumpHeight - 48, 38, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  drawRaiderBadge(ctx, r);
}

function drawProjectile(ctx: CanvasRenderingContext2D, p: RaidProjectile, time: number) {
  if (p.elapsed < 0) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  const dx = p.targetX - p.startX;
  const dy = p.targetY - p.startY;
  const angle = Math.atan2(dy, dx);
  const dur = Math.max(0.08, p.duration || 0.5);
  const prog = clamp01(p.elapsed / dur);
  const arcDeriv = (p.arcHeight || 0) * Math.PI * Math.cos(prog * Math.PI);
  const flightAngle = Math.atan2(dy / dur - arcDeriv / dur, dx / dur);

  if (p.kind === 'arrow' || p.kind === 'stun_arrow' || p.kind === 'meteor_arrow') {
    ctx.rotate(flightAngle);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.kind === 'arrow' ? 3 : 5.5;
    ctx.beginPath();
    ctx.moveTo(-p.size, 0);
    ctx.lineTo(p.size * 0.6, 0);
    ctx.stroke();
    ctx.fillStyle = p.kind === 'stun_arrow' ? '#ffffff' : '#fef08a';
    ctx.beginPath();
    ctx.moveTo(p.size * 0.9, 0);
    ctx.lineTo(p.size * 0.25, -6);
    ctx.lineTo(p.size * 0.25, 6);
    ctx.closePath();
    ctx.fill();
  } else if (p.kind === 'dagger') {
    ctx.rotate(p.rotation);
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -5);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, 5);
    ctx.closePath();
    ctx.fill();
  } else if (p.kind === 'bear') {
    ctx.rotate(p.rotation * 0.5);
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.arc(-9, -10, 5, 0, Math.PI * 2);
    ctx.arc(9, -10, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 3, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === 'ice_boulder') {
    ctx.rotate(p.rotation * 0.3);
    ctx.fillStyle = '#7dd3fc';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -p.size * 0.6);
    ctx.lineTo(p.size * 0.55, -p.size * 0.1);
    ctx.lineTo(p.size * 0.35, p.size * 0.55);
    ctx.lineTo(-p.size * 0.45, p.size * 0.45);
    ctx.lineTo(-p.size * 0.5, -p.size * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (p.kind === 'grenade') {
    // Granada de gelo 3D REAL da Mih ("Granada-de-gelo (3).glb")
    const drew3d = drawCryoGrenade3D(ctx, 0, 0, Math.max(38, p.size * 3.1), p.rotation, time);
    if (!drew3d) {
      ctx.rotate(p.rotation);
      const gg = ctx.createRadialGradient(-3, -4, 2, 0, 0, 14);
      gg.addColorStop(0, '#e0f2fe');
      gg.addColorStop(0.55, '#0ea5e9');
      gg.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = gg;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 1, 10, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(-10, -2, 20, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-4, -14, 8, 5);
    }
    // Rastro gelado atrás da granada
    for (let i = 1; i <= 2; i++) {
      ctx.fillStyle = `rgba(186, 230, 253, ${0.7 - i * 0.22})`;
      ctx.beginPath();
      ctx.arc(-Math.cos(flightAngle) * i * 11, -Math.sin(flightAngle) * i * 11, 3.5 - i, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (p.kind === 'water_balloon') {
    // Bexiga d'água brilhante e translúcida arremessada na pose de beisebol pela Wilhinha!
    ctx.rotate(flightAngle);
    const wobble = Math.sin(time * 32) * 0.08;
    const rx = p.size * (1.16 + wobble);
    const ry = p.size * (0.88 - wobble);

    // Gotinhas soltas atrás do vôo
    for (let i = 1; i <= 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(163, 230, 53, 0.72)' : 'rgba(56, 189, 248, 0.78)';
      ctx.beginPath();
      ctx.arc(-rx - i * 8, Math.sin(time * 18 + i * 2) * 5, 4 - i * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nó de borracha atrás da bexiga
    ctx.fillStyle = '#0891b2';
    ctx.strokeStyle = '#083344';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-rx + 1, -3);
    ctx.lineTo(-rx - 7, -6);
    ctx.lineTo(-rx - 6, 6);
    ctx.lineTo(-rx + 1, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Corpo translúcido em forma de gota da bexiga cheia d'água
    const bg = ctx.createRadialGradient(rx * 0.25, -ry * 0.3, 2, 0, 0, rx * 1.15);
    bg.addColorStop(0, '#ecfeff');
    bg.addColorStop(0.28, '#22d3ee');
    bg.addColorStop(0.7, '#06b6d4');
    bg.addColorStop(1, '#0e7490');
    ctx.fillStyle = bg;
    ctx.strokeStyle = 'rgba(207, 250, 254, 0.92)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-rx, 0);
    ctx.bezierCurveTo(-rx * 0.55, -ry * 1.05, rx * 0.78, -ry * 1.12, rx, 0);
    ctx.bezierCurveTo(rx * 0.78, ry * 1.12, -rx * 0.55, ry * 1.05, -rx, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Líquido brilhante/reflexo vítreo no topo da bexiga
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(rx * 0.16, -ry * 0.36, rx * 0.42, ry * 0.22, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // Bolha interna
    ctx.fillStyle = 'rgba(190, 242, 100, 0.65)';
    ctx.beginPath();
    ctx.arc(-rx * 0.22, ry * 0.22, ry * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === 'water_blob') {
    // Jato pressurizado de água (não é mais bolinha simples!)
    ctx.rotate(flightAngle);
    const len = p.size * 2.1;
    const wg = ctx.createLinearGradient(-len, 0, p.size, 0);
    wg.addColorStop(0, 'rgba(56, 189, 248, 0)');
    wg.addColorStop(0.55, '#22d3ee');
    wg.addColorStop(1, '#ecfeff');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(p.size * 1.1, 0);
    ctx.quadraticCurveTo(0, -p.size * 0.9, -len, 0);
    ctx.quadraticCurveTo(0, p.size * 0.9, p.size * 1.1, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.size * 0.35, -p.size * 0.18, p.size * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === 'bullet') {
    // Projétil traçante rápido e nítido
    ctx.rotate(angle);
    const lg = ctx.createLinearGradient(-26, 0, 8, 0);
    lg.addColorStop(0, 'rgba(250, 204, 21, 0)');
    lg.addColorStop(0.6, p.color);
    lg.addColorStop(1, '#ffffff');
    ctx.strokeStyle = lg;
    ctx.lineWidth = Math.max(4, p.size * 0.95);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(8, 0);
    ctx.stroke();
  } else if (p.kind === 'plasma') {
    // Disparo de plasma esmeralda/ciano do Platini com cauda energética
    ctx.rotate(angle);
    const pg = ctx.createLinearGradient(-30, 0, 10, 0);
    pg.addColorStop(0, 'rgba(52, 211, 153, 0)');
    pg.addColorStop(0.55, p.color);
    pg.addColorStop(1, '#ffffff');
    ctx.strokeStyle = pg;
    ctx.lineWidth = p.size * 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(6, 0);
    ctx.stroke();
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    ctx.arc(4, 0, p.size * 0.72, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === 'laser') {
    // Lança de luz dourada/mágica
    ctx.rotate(angle);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.size * 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-32, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, p.size * 0.55);
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
  } else {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawVfxItem(ctx: CanvasRenderingContext2D, engine: LiveRaidContext, v: RaidVfx) {
  const prog = Math.min(1, 1 - v.life / Math.max(0.05, v.maxLife));
  const alpha = Math.max(0, 1 - prog);

  ctx.save();
  if (v.kind === 'viatura') {
    const startX = -110;
    const endX = engine.width + 130;
    const vx = startX + (endX - startX) * prog;
    drawViatura3D(ctx, vx, v.y, 1.0, engine.time, {
      facingSign: 1,
      wheelSpin: prog * 28,
      brakePitch: 0,
      sirenActive: true,
    });
    ctx.restore();
    return;
  }

  if (v.kind === 'drone_yellow' || v.kind === 'drone_blue') {
    const sprites = getDroneSprites();
    const isYellow = v.kind === 'drone_yellow';
    const img = isYellow ? sprites.yellow : sprites.blue;
    const ready = img.complete && img.naturalWidth > 0;

    let dx = v.x;
    let dy = v.y;
    let bankAngle = 0;

    if (isYellow) {
      dx = v.x + Math.cos(engine.time * 4.5) * 14;
      dy = v.y + Math.sin(engine.time * 8.5) * 7;
      bankAngle = 0.08 + Math.sin(engine.time * 5) * 0.05;
    } else {
      // Drone azul entra voando rápido pela esquerda, metralha o dragão e sai!
      const stopX = Math.max(92, engine.width * 0.42);
      if (prog < 0.22) {
        const k = easeOutCubic(prog / 0.22);
        dx = -70 + (stopX + 70) * k;
        bankAngle = 0.24 * (1 - k * 0.5);
      } else if (prog < 0.82) {
        dx = stopX + Math.sin(engine.time * 6) * 12;
        dy = v.y + Math.cos(engine.time * 7) * 9;
        bankAngle = 0.1 + Math.sin(engine.time * 5) * 0.04;
      } else {
        const k = easeInOutQuad((prog - 0.82) / 0.18);
        dx = stopX + (engine.width + 90 - stopX) * k;
        dy = v.y - 36 * k;
        bankAngle = 0.28;
      }
    }

    const tx = v.targetX ?? engine.boss.x - 40;
    const ty = v.targetY ?? engine.boss.y - 80;

    // Brilho de propulsão embaixo do drone
    const thrustGrad = ctx.createRadialGradient(dx, dy + (isYellow ? 14 : 24), 4, dx, dy + (isYellow ? 24 : 36), isYellow ? 34 : 52);
    thrustGrad.addColorStop(0, isYellow ? 'rgba(56, 189, 248, 0.58)' : 'rgba(96, 165, 250, 0.72)');
    thrustGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = thrustGrad;
    ctx.beginPath();
    ctx.arc(dx, dy + (isYellow ? 18 : 26), isYellow ? 34 : 52, 0, Math.PI * 2);
    ctx.fill();

    // Sprite oficial do drone do Platini!
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(bankAngle);
    if (ready) {
      const targetH = isYellow ? 56 : 86;
      const targetW = targetH * (img.naturalWidth / img.naturalHeight);
      ctx.drawImage(img, -targetW * 0.5, -targetH * 0.5, targetW, targetH);
    } else {
      ctx.fillStyle = v.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-v.radius * 0.55, -14, v.radius * 1.1, 28, 8);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Laser / rajada de plasma atingindo o dragão com faíscas de impacto
    const firing = isYellow ? Math.sin(engine.time * 28) > -0.35 : prog >= 0.18 && prog <= 0.85;
    if (firing) {
      const muzzleX = dx + (isYellow ? 18 : 34);
      const muzzleY = dy + (isYellow ? 10 : 12);
      ctx.save();
      ctx.lineCap = 'round';
      if (isYellow) {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.92)';
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.moveTo(muzzleX, muzzleY);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(muzzleX, muzzleY);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      } else {
        // Barragem de plasma azul do drone grande
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(muzzleX, muzzleY);
        ctx.lineTo(tx, ty + Math.sin(engine.time * 36) * 20);
        ctx.stroke();
        ctx.strokeStyle = '#ecfeff';
        ctx.lineWidth = 4;
        ctx.stroke();
        for (let b = 0; b < 3; b++) {
          const bp = (engine.time * 6.5 + b * 0.33) % 1;
          const bx = muzzleX + (tx - muzzleX) * bp;
          const by = muzzleY + (ty - muzzleY) * bp + Math.sin(b * 2.1 + engine.time * 20) * 14;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(bx, by, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Clarão de impacto no chefão
      const burstR = isYellow ? 16 : 28;
      ctx.fillStyle = isYellow ? 'rgba(254, 240, 138, 0.85)' : 'rgba(125, 211, 252, 0.88)';
      ctx.beginPath();
      ctx.arc(tx, ty, burstR * (0.7 + Math.sin(engine.time * 40) * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (v.kind === 'water_splash') {
    // Explosão da bexiga d'água da Wilhinha: arcos líquidos, gotas e espuma!
    ctx.globalAlpha = Math.max(0, 1 - prog * 0.9);
    const r = v.radius * (0.35 + prog * 1.15);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 6 * (1 - prog * 0.65);
    ctx.beginPath();
    ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(v.x, v.y, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI * 2) / 10 + 0.15;
      const dist = v.radius * (0.3 + prog * 1.4);
      const px = v.x + Math.cos(ang) * dist;
      const py = v.y + Math.sin(ang) * dist + prog * prog * 44;
      ctx.fillStyle = i % 3 === 0 ? '#a3e635' : i % 2 === 0 ? '#22d3ee' : '#ecfeff';
      ctx.beginPath();
      ctx.ellipse(px, py, 7 * (1 - prog * 0.55), 4.2 * (1 - prog * 0.55), ang, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (v.kind === 'beam') {
    ctx.globalAlpha = Math.sin(prog * Math.PI);
    ctx.fillStyle = v.color;
    ctx.fillRect(v.x - v.radius * 0.45, 0, v.radius * 0.9, v.y);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(v.x - v.radius * 0.2, 0, v.radius * 0.4, v.y);
  } else if (v.kind === 'acid_jet') {
    const tx = v.targetX ?? v.x + 200;
    const ty = v.targetY ?? v.y;
    ctx.globalAlpha = alpha * 0.95;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#4d7c0f';
    ctx.lineWidth = 24 + Math.sin(engine.time * 24) * 6;
    ctx.beginPath();
    ctx.moveTo(v.x, v.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = '#84cc16';
    ctx.lineWidth = 14 + Math.sin(engine.time * 28) * 4;
    ctx.stroke();
    ctx.strokeStyle = '#ecfccb';
    ctx.lineWidth = 5;
    ctx.stroke();
    // Gotinhas borbulhando ao redor do jato ácido
    for (let i = 0; i < 6; i++) {
      const sp = (engine.time * 4 + i * 0.17) % 1;
      const sx = v.x + (tx - v.x) * sp;
      const sy = v.y + (ty - v.y) * sp + Math.sin(engine.time * 18 + i * 2.5) * 18;
      ctx.fillStyle = i % 2 === 0 ? '#a3e635' : '#ecfccb';
      ctx.beginPath();
      ctx.arc(sx, sy, 4 + (i % 3) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (v.kind === 'tidal_wave') {
    const wx = v.x + ((v.targetX ?? engine.width) - v.x) * prog;
    ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.94;
    const wg = ctx.createLinearGradient(wx, v.y - v.radius, wx, v.y + 10);
    wg.addColorStop(0, '#ecfccb');
    wg.addColorStop(0.28, '#4ade80');
    wg.addColorStop(1, '#15803d');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(wx, v.y - 22, v.radius * 0.72, Math.PI, Math.PI * 2);
    ctx.lineTo(wx + v.radius * 0.72, v.y + 8);
    ctx.lineTo(wx - v.radius * 0.72, v.y + 8);
    ctx.closePath();
    ctx.fill();
    // Crista espumante branca/ciano no topo da onda
    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(wx, v.y - 22, v.radius * 0.7, Math.PI * 1.05, Math.PI * 1.85);
    ctx.stroke();
  } else if (v.kind === 'poison_puddle') {
    ctx.globalAlpha = alpha * 0.65;
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.ellipse(v.x, v.y + 4, v.radius, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (v.kind === 'solar_seal') {
    ctx.globalAlpha = Math.sin(prog * Math.PI);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(v.x, v.y, v.radius, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (v.kind === 'counter_claw') {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(v.x - 32 + i * 16, v.y - 38);
      ctx.lineTo(v.x + 28 + i * 16, v.y + 38);
      ctx.stroke();
    }
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(v.x - 30 + i * 16, v.y - 34);
      ctx.lineTo(v.x + 26 + i * 16, v.y + 34);
      ctx.stroke();
    }
  } else if (v.kind === 'counter_slam') {
    // Esmagamento Abissal: pilar roxo/carmesim descendo do topo + cratera no chão
    const dropProg = Math.min(1, prog * 2.2);
    const pillarTop = 0;
    const pillarBottom = v.y * dropProg;
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = '#581c87';
    ctx.fillRect(v.x - 32, pillarTop, 64, pillarBottom);
    ctx.fillStyle = '#c084fc';
    ctx.fillRect(v.x - 16, pillarTop, 32, pillarBottom);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(v.x - 5, pillarTop, 10, pillarBottom);
    if (dropProg > 0.72) {
      const wave = (prog - 0.3) * 1.45;
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 2, v.radius * Math.max(0.2, wave), 22 * Math.max(0.2, wave), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 2, v.radius * 0.6 * Math.max(0.2, wave), 12 * Math.max(0.2, wave), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (v.kind === 'counter_beam') {
    // Raio dos Olhos: sai direto dos olhos reais do Dragão Rubro ou do Kong Furioso
    const useDragonEye = engine.boss.id === 'senhor_b36';
    const useGorillaEye = engine.boss.id === 'glacius_rex';
    const dLayout = useDragonEye ? getDragonLayout(engine) : useGorillaEye ? getGorillaLayout(engine) : null;
    const ox = dLayout ? dLayout.eyeX : v.x;
    const oy = dLayout ? dLayout.eyeY : v.y;
    const tx = v.targetX ?? ox - 180;
    const ty = v.targetY ?? oy + 80;
    const pulse = 0.75 + Math.sin(engine.time * 40) * 0.25;
    ctx.globalAlpha = Math.max(0, (1 - prog * 0.7) * pulse);
    ctx.lineCap = 'round';
    // Feixe externo vermelho/dourado
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(ox - 6, oy);
    ctx.lineTo(tx, ty);
    ctx.moveTo(ox + 6, oy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    // Núcleo branco/amarelo
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(ox - 6, oy);
    ctx.lineTo(tx, ty);
    ctx.moveTo(ox + 6, oy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    // Explosão no ponto de impacto
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(tx, ty, 24 * (0.7 + prog * 0.7), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(tx, ty, 11, 0, Math.PI * 2);
    ctx.fill();
  } else if (v.kind === 'sword_slash') {
    // Espadada Pesada do Junim: arco dourado largo + lâmina brilhante
    const sweep = -1.4 + prog * 2.8;
    ctx.globalAlpha = Math.min(1, alpha * 1.15);
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 16 * Math.max(0.25, 1 - prog * 0.6);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(v.x - 14, v.y, v.radius * (0.75 + prog * 0.28), sweep - 1.15, sweep);
    ctx.stroke();
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(v.x - 14, v.y, v.radius * (0.78 + prog * 0.28), sweep - 0.9, sweep);
    ctx.stroke();
    // Espada estilizada girando no corte
    ctx.save();
    ctx.translate(v.x - 14, v.y);
    ctx.rotate(sweep);
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, -6);
    ctx.lineTo(v.radius * 0.98, 0);
    ctx.lineTo(16, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(10, -16, 7, 32);
    ctx.restore();
  } else if (v.kind === 'sword_slam') {
    // Espadona celestial estilo Garen caindo em cima do dragão e desaparecendo em luz dourada!
    const impactProg = Math.min(1, prog * 3.1);
    const fadeOut = prog < 0.62 ? 1 : Math.max(0, 1 - (prog - 0.62) / 0.38);
    const dropEase = easeOutCubic(impactProg);
    const bladeBottom = v.y - (1 - dropEase) * 340;
    const scale = 1.25;

    ctx.globalAlpha = fadeOut;

    // Pilar celestial dourado descendo do topo da tela
    const beamAlpha = impactProg > 0.5 ? (1 - prog * 0.65) * 0.58 : 0.32;
    const beamGrad = ctx.createLinearGradient(v.x - 56, 0, v.x + 56, 0);
    beamGrad.addColorStop(0, 'rgba(253, 224, 71, 0)');
    beamGrad.addColorStop(0.35, `rgba(250, 204, 21, ${beamAlpha})`);
    beamGrad.addColorStop(0.5, `rgba(255, 255, 255, ${beamAlpha * 1.25})`);
    beamGrad.addColorStop(0.65, `rgba(250, 204, 21, ${beamAlpha})`);
    beamGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(v.x - 62, 0, 124, v.y + 12);

    // Onda de choque dourada no impacto no chão
    if (impactProg > 0.72) {
      const shock = Math.min(1, (prog - 0.22) * 1.8);
      ctx.strokeStyle = `rgba(253, 224, 71, ${Math.max(0, (1 - shock) * 0.95)})`;
      ctx.lineWidth = 6 * (1 - shock * 0.5);
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 4, v.radius * (0.3 + shock * 0.95), 26 * (0.3 + shock * 0.9), 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0, (1 - shock) * 0.85)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 4, v.radius * (0.18 + shock * 0.65), 16 * (0.18 + shock * 0.6), 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Lâmina colossal dourada e branca
    ctx.save();
    ctx.translate(v.x, bladeBottom);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#fefce8';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(-24, -36);
    ctx.lineTo(-19, -184);
    ctx.lineTo(19, -184);
    ctx.lineTo(24, -36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Núcleo radiante central
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-5, -176, 10, 152);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-2, -172, 4, 144);

    // Guarda alada dourada
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-58, -194);
    ctx.lineTo(-20, -182);
    ctx.lineTo(20, -182);
    ctx.lineTo(58, -194);
    ctx.lineTo(44, -174);
    ctx.lineTo(0, -170);
    ctx.lineTo(-44, -174);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gema azul/branca no centro da guarda
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, -182, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    ctx.arc(-2, -184, 3, 0, Math.PI * 2);
    ctx.fill();

    // Cabo e pomo
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-9, -232, 18, 42);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(0, -236, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Faíscas douradas evaporando quando a espada desaparece
    if (prog > 0.45) {
      for (let i = 0; i < 8; i++) {
        const sp = (prog - 0.45) / 0.55;
        const sx = v.x + Math.sin(i * 1.9 + sp * 4) * (24 + sp * 42);
        const sy = v.y - (i * 26) - sp * 55;
        ctx.fillStyle = `rgba(254, 240, 138, ${(1 - sp) * 0.9})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.5 * (1 - sp * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (v.kind === 'heal_aura') {
    // Aura verde esmeralda quando o Chefão recupera HP perdido nos likes
    ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.92;
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 4.5;
    for (let i = 0; i < 2; i++) {
      const rp = (prog + i * 0.35) % 1;
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 52 - rp * 110, v.radius * (0.48 + rp * 0.25), 18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.font = '900 18px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#86efac';
    for (let c = 0; c < 4; c++) {
      const cx = v.x + (c - 1.5) * 34;
      const cy = v.y + 40 - prog * 105 - (c % 2) * 18;
      ctx.fillText('+', cx, cy);
    }
  } else if (v.kind === 'capoeira_arc') {
    // Arco giratório de chute de capoeira (rasteira/meia-lua/furacão)
    const sweep = -1.9 + prog * 4.2;
    ctx.globalAlpha = Math.max(0, 1 - prog * 0.75);
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 11 * Math.max(0.3, 1 - prog * 0.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(v.x, v.y, v.radius * (0.72 + prog * 0.35), v.radius * 0.38, -0.25, sweep - 1.5, sweep);
    ctx.stroke();
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(v.x, v.y, v.radius * (0.75 + prog * 0.35), v.radius * 0.38, -0.25, sweep - 1.1, sweep);
    ctx.stroke();
  } else if (v.kind === 'punch_impact') {
    // Impacto seco de soco/chute real com ondas e faíscas radiais
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.radius * 0.32 * (1 - prog * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.radius * (0.28 + prog * 0.78), 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 + 0.2;
      const r1 = v.radius * (0.25 + prog * 0.35);
      const r2 = v.radius * (0.55 + prog * 0.65);
      ctx.beginPath();
      ctx.moveTo(v.x + Math.cos(ang) * r1, v.y + Math.sin(ang) * r1);
      ctx.lineTo(v.x + Math.cos(ang) * r2, v.y + Math.sin(ang) * r2);
      ctx.stroke();
    }
  } else if (v.kind === 'slash') {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.radius * (0.65 + prog * 0.45), -0.9, 1.3);
    ctx.stroke();
  } else if (v.kind === 'explosion' || v.kind === 'ice_burst' || v.kind === 'death_puff') {
    ctx.globalAlpha = alpha * 0.88;
    ctx.fillStyle = v.color;
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.radius * (0.28 + prog * 0.72), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.radius * (0.4 + prog * 0.72), 0, Math.PI * 2);
    ctx.stroke();
  } else if (v.kind === 'sparkle_burst') {
    // Entrada estrelada com anel luminoso e estrelas de 4 pontas girando
    ctx.globalAlpha = Math.max(0, 1 - prog * 0.92);
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 3.5 * (1 - prog * 0.6);
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.radius * (0.28 + prog * 0.85), 0, Math.PI * 2);
    ctx.stroke();

    const starCount = 8;
    for (let i = 0; i < starCount; i++) {
      const ang = (i * Math.PI * 2) / starCount + prog * 2.1;
      const dist = v.radius * (0.18 + prog * 0.82);
      const sx = v.x + Math.cos(ang) * dist;
      const sy = v.y + Math.sin(ang) * dist * 0.88 - prog * 18;
      const sr = (i % 2 === 0 ? 11 : 7) * (1 - prog * 0.55);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang + prog * 3);
      ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(0, -sr);
      ctx.lineTo(sr * 0.3, -sr * 0.3);
      ctx.lineTo(sr, 0);
      ctx.lineTo(sr * 0.3, sr * 0.3);
      ctx.lineTo(0, sr);
      ctx.lineTo(-sr * 0.3, sr * 0.3);
      ctx.lineTo(-sr, 0);
      ctx.lineTo(-sr * 0.3, -sr * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.radius * (0.22 + prog * 0.82), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawLiveRaidScene(
  canvas: HTMLCanvasElement,
  engine: LiveRaidContext,
  dpr = 1
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = engine.width;
  const h = engine.height;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if (engine.screenShakeTimer > 0 && engine.screenShakeMag > 0) {
    const mag = engine.screenShakeMag * Math.min(1, engine.screenShakeTimer / 0.25);
    ctx.translate((Math.random() - 0.5) * 2 * mag, (Math.random() - 0.5) * 2 * mag);
  }

  drawBaseline(ctx, engine);

  // VFX atrás
  for (const v of engine.vfx) {
    if (v.kind === 'poison_puddle' || v.kind === 'solar_seal' || v.kind === 'drone_yellow' || v.kind === 'drone_blue') {
      drawVfxItem(ctx, engine, v);
    }
  }

  drawBoss2D(ctx, engine);

  for (const r of engine.raiders) {
    drawActiveRaider(ctx, engine, r);
  }

  // Pré-carrega apenas os sprites leves dos drones oficiais (granada 3D carrega sob demanda)
  getDroneSprites();

  // Projéteis
  for (const p of engine.projectiles) {
    drawProjectile(ctx, p, engine.time);
  }

  // VFX frente
  for (const v of engine.vfx) {
    if (v.kind !== 'poison_puddle' && v.kind !== 'solar_seal' && v.kind !== 'drone_yellow' && v.kind !== 'drone_blue') {
      drawVfxItem(ctx, engine, v);
    }
  }

  // Textos de dano flutuantes com alto contraste
  for (const ft of engine.floatingTexts) {
    const alpha = Math.max(0, Math.min(1, ft.life / Math.max(0.15, ft.maxLife * 0.45)));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${ft.fontSize}px "Outfit", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.96)';
    ctx.lineWidth = ft.isCrit ? 6 : 5;
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    if (ft.subText) {
      ctx.font = `900 ${ft.isCrit ? 12 : 11}px "Outfit", system-ui, sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeText(ft.subText, ft.x, ft.y - ft.fontSize * 0.72);
      ctx.fillStyle = ft.isCrit ? '#fde047' : '#e0f2fe';
      ctx.fillText(ft.subText, ft.x, ft.y - ft.fontSize * 0.72);
    }
    ctx.restore();
  }

  // Banner épico quando o chefão é derrotado
  if (engine.defeatBanner) {
    const bw = Math.min(w - 28, 340);
    const bx = (w - bw) * 0.5;
    const by = Math.max(24, h * 0.16);
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 68, 16);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 18px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`${engine.defeatBanner.bossName} DERROTADO!`, w * 0.5, by + 23);

    ctx.font = '800 13.5px "Outfit", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`Golpe final: @${engine.defeatBanner.finisher}`, w * 0.5, by + 48);
    ctx.restore();
  }

  ctx.restore();
}
