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

interface DragonSpriteCache {
  open: HTMLImageElement;
  closed: HTMLImageElement;
}

function getDragonSprites(): DragonSpriteCache {
  const win = window as unknown as { __b36DragonSprites?: DragonSpriteCache };
  if (!win.__b36DragonSprites) {
    const open = new Image();
    open.src = DRAGON_OPEN_SRC;
    const closed = new Image();
    closed.src = DRAGON_CLOSED_SRC;
    win.__b36DragonSprites = { open, closed };
  }
  return win.__b36DragonSprites;
}

/** Calcula o retângulo do Dragão saindo parcialmente pela borda direita da tela (poupa espaço da câmera!) */
function getDragonLayout(engine: LiveRaidContext) {
  const boss = engine.boss;
  const dh = Math.min(340, Math.max(245, engine.height * 0.41));
  const dw = dh * 1.5; // proporção exata 1536x1024
  const isCounter = boss.animState === 'counter_attack';
  const isPulled = boss.animState === 'pulled';
  const isKnock = boss.animState === 'knockback';
  const offsetX = isCounter
    ? -42
    : isPulled
      ? boss.x - boss.homeX
      : isKnock
        ? 26
        : 0;
  // Mantém cabeça, pescoço, asa dianteira e garra visíveis no canto direito; corpo/cauda ficam fora da borda
  const visibleFraction = engine.width < 560 ? 0.56 : 0.62;
  const drawX = engine.width - dw * visibleFraction + offsetX;
  const drawY = boss.y - dh * 0.90;
  const eyeX = drawX + dw * 0.195;
  const eyeY = drawY + dh * 0.305;
  const mouthX = drawX + dw * 0.205;
  const mouthY = drawY + dh * 0.415;
  const headTopY = drawY + dh * 0.12;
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
  ctx.fillStyle = boss.animState === 'defeated' ? '#facc15' : boss.id === 'glacius_rex' ? '#bae6fd' : boss.id === 'mecha_vortex' ? '#bbf7d0' : '#fecaca';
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
    ctx.fillText(`→ @${boss.speechUser}`, bx + padX, by + padY - 1);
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
  const openReady = sprites.open.complete && sprites.open.naturalWidth > 0;
  const closedReady = sprites.closed.complete && sprites.closed.naturalWidth > 0;
  if (!openReady && !closedReady) return false;

  const t = engine.time;
  const defeated = boss.animState === 'defeated';
  const isCounter = boss.animState === 'counter_attack';
  const isPulled = boss.animState === 'pulled';
  const isFrozen = boss.freezeTimer > 0;
  const isStunned = boss.stunTimer > 0;
  const isHit = boss.hitFlash > 0;
  const isRoaring = isCounter || isPulled || boss.hitFlash > 0.08 || defeated;
  const mouthOpen = boss.speaking
    ? boss.mouthOpen > 0.34
    : isRoaring;

  const img = mouthOpen
    ? (openReady ? sprites.open : sprites.closed)
    : (closedReady ? sprites.closed : sprites.open);

  const layout = getDragonLayout(engine);
  const wobbleX = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 11 : 0;
  const wobbleY = boss.shakeTimer > 0 ? (Math.random() - 0.5) * 6 : 0;
  const breatheY = defeated ? 0 : Math.sin(t * 2.5) * 0.028;
  const breatheX = defeated ? 0 : -Math.sin(t * 2.5) * 0.014;
  const bobY = defeated ? 18 : Math.sin(t * 2.5) * 4.5;
  const tilt = defeated
    ? 0.18
    : isCounter
      ? -0.09
      : isPulled
        ? -0.07
        : boss.animState === 'knockback'
          ? 0.08
          : Math.sin(t * 1.85) * 0.024;

  // Pivô natural no peito/ombro para a cabeça balançar enquanto o corpo sai pela borda direita
  const pivotX = layout.drawX + layout.dw * 0.42 + wobbleX;
  const pivotY = layout.drawY + layout.dh * 0.72 + wobbleY + bobY;

  ctx.save();
  // Sombra suave na linha de base
  ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
  ctx.beginPath();
  ctx.ellipse(engine.width - layout.dw * 0.24, boss.y + 4, layout.dw * 0.34, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  if (defeated) {
    ctx.globalAlpha = Math.max(0.24, boss.respawnTimer / 4.2);
  }

  ctx.translate(pivotX, pivotY);
  ctx.rotate(tilt);
  ctx.scale(1 + breatheX, 1 + breatheY);
  ctx.drawImage(
    img,
    -layout.dw * 0.42,
    -layout.dh * 0.72,
    layout.dw,
    layout.dh
  );

  // Flash leve de impacto (evita source-atop que trava a GPU do Canvas2D!)
  if (isHit) {
    const hitAlpha = Math.min(0.45, boss.hitFlash * 2.0);
    const hg = ctx.createRadialGradient(
      (0.24 - 0.42) * layout.dw,
      (0.40 - 0.72) * layout.dh,
      8,
      (0.24 - 0.42) * layout.dw,
      (0.40 - 0.72) * layout.dh,
      layout.dw * 0.24
    );
    hg.addColorStop(0, `rgba(254, 249, 195, ${hitAlpha})`);
    hg.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc((0.24 - 0.42) * layout.dw, (0.40 - 0.72) * layout.dh, layout.dw * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }

  // Coordenadas locais da boca e do olho dentro do pivô animado
  const localEyeX = (0.195 - 0.42) * layout.dw;
  const localEyeY = (0.305 - 0.72) * layout.dh;
  const localMouthX = (0.205 - 0.42) * layout.dw;
  const localMouthY = (0.415 - 0.72) * layout.dh;

  // Brilho pulsante nos olhos do dragão (forte na fala e no Raio dos Olhos!)
  const isBeam = isCounter && boss.activeElimination === 'eye_beam';
  const eyePulse = isBeam ? 1 : boss.speaking ? 0.85 : 0.4 + Math.sin(t * 4.5) * 0.2;
  const eyeColor = isFrozen
    ? 'rgba(125, 211, 252,'
    : isBeam
      ? 'rgba(254, 240, 138,'
      : 'rgba(251, 146, 60,';
  const eyeR = isBeam ? 32 : boss.speaking ? 20 : 14;
  const eyeGrad = ctx.createRadialGradient(localEyeX, localEyeY, 2, localEyeX, localEyeY, eyeR);
  eyeGrad.addColorStop(0, `${eyeColor}${eyePulse})`);
  eyeGrad.addColorStop(1, `${eyeColor}0)`);
  ctx.fillStyle = eyeGrad;
  ctx.beginPath();
  ctx.arc(localEyeX, localEyeY, eyeR, 0, Math.PI * 2);
  ctx.fill();

  // Labaredas / brasas saindo da boca aberta quando ruge ou fala com o chat!
  if (mouthOpen && !defeated) {
    const flameStrength = isCounter ? 1 : boss.speaking ? 0.65 : 0.35;
    const flameLen = isCounter ? 86 + Math.sin(t * 36) * 22 : boss.speaking ? 34 + Math.sin(t * 28) * 10 : 18;
    const fg = ctx.createRadialGradient(localMouthX - flameLen * 0.22, localMouthY + 6, 4, localMouthX - flameLen * 0.38, localMouthY + 12, flameLen);
    fg.addColorStop(0, `rgba(254, 249, 195, ${0.88 * flameStrength})`);
    fg.addColorStop(0.45, `rgba(249, 115, 22, ${0.7 * flameStrength})`);
    fg.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(localMouthX - flameLen * 0.32, localMouthY + 8, flameLen * 0.68, flameLen * 0.36, 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fagulhas suaves flutuando ao redor da boca/chifres (efeito dragão vivo)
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

  // Bloco de gelo quando congelado
  if (isFrozen) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.28)';
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.88)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-layout.dw * 0.36, -layout.dh * 0.62, layout.dw * 0.56, layout.dh * 0.72, 18);
    ctx.fill();
    ctx.stroke();
  }

  // Estrelas girando sobre os chifres quando atordoado
  if (isStunned) {
    for (let s = 0; s < 3; s++) {
      const ang = t * 5 + s * ((Math.PI * 2) / 3);
      const sx = localEyeX + Math.cos(ang) * 34;
      const sy = localEyeY - 52 + Math.sin(ang) * 9;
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

function drawBoss2D(ctx: CanvasRenderingContext2D, engine: LiveRaidContext) {
  const boss = engine.boss;
  // Dragão Rubro usa as imagens PNG transparentes oficiais do usuário com lip-sync real!
  if (boss.id === 'senhor_b36' && drawDragonSpriteBoss(ctx, engine)) {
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

  // Paleta temática do chefão ativo
  const capeFill = isHit ? '#ffffff' : isIceBoss ? '#0c4a6e' : isMechaBoss ? '#1e293b' : '#2e1065';
  const capeStroke = isIceBoss ? '#38bdf8' : isMechaBoss ? '#4ade80' : '#7e22ce';
  const legFill = isHit ? '#ffffff' : isIceBoss ? '#1e3a5f' : isMechaBoss ? '#334155' : '#1e1b4b';
  const torsoFill = isHit ? '#fef08a' : isIceBoss ? '#0f2942' : isMechaBoss ? '#1f2937' : '#0f172a';
  const torsoStroke = isFrozen ? '#7dd3fc' : isHit ? '#ffffff' : preset.accent;
  const shoulderFill = isHit ? '#ffffff' : isIceBoss ? '#0369a1' : isMechaBoss ? '#374151' : '#1f2937';
  const spikeFill = isIceBoss ? '#bae6fd' : isMechaBoss ? '#4ade80' : '#fb923c';
  const headFill = isHit ? '#ffffff' : isIceBoss ? '#172554' : isMechaBoss ? '#27272a' : '#18181b';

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

  // Bloco de gelo translúcido quando congelado
  if (isFrozen) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.34)';
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-52, -162, 104, 166, 16);
    ctx.fill();
    ctx.stroke();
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

  const badgeText =
    r.source === 'like'
      ? `${r.username}  ·  ${r.giftLabel}`
      : `${r.username}  ·  ${r.totalCoins.toLocaleString('pt-BR')}m`;
  ctx.font = '900 12px "Outfit", system-ui, sans-serif';
  const tw = Math.min(188, Math.max(82, ctx.measureText(badgeText).width + 18));
  ctx.fillStyle = r.isBigCrit ? 'rgba(120, 53, 15, 0.94)' : 'rgba(2, 6, 23, 0.88)';
  ctx.strokeStyle = r.source === 'like' ? '#4ade80' : r.isBigCrit ? '#facc15' : '#38bdf8';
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
  let drewHero = false;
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

function drawProjectile(ctx: CanvasRenderingContext2D, p: RaidProjectile) {
  if (p.elapsed < 0) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  const angle = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);

  if (p.kind === 'arrow' || p.kind === 'stun_arrow' || p.kind === 'meteor_arrow') {
    ctx.rotate(angle);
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
    ctx.rotate(p.rotation);
    ctx.fillStyle = '#0ea5e9';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-8, -10, 16, 20, 6);
    ctx.fill();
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
    const hoverY = v.y + Math.sin(engine.time * 9) * 8;
    const dx = v.x + Math.cos(engine.time * 4) * 16;
    ctx.fillStyle = v.color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(dx - v.radius * 0.65, hoverY - 11, v.radius * 1.3, 22, 8);
    ctx.fill();
    ctx.stroke();
    // Laser disparando no chefão
    if (Math.sin(engine.time * 28) > -0.25 && v.targetX !== undefined && v.targetY !== undefined) {
      ctx.strokeStyle = v.kind === 'drone_yellow' ? '#ef4444' : '#38bdf8';
      ctx.lineWidth = v.kind === 'drone_yellow' ? 3.5 : 5.5;
      ctx.beginPath();
      ctx.moveTo(dx + 12, hoverY + 8);
      ctx.lineTo(v.targetX, v.targetY);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (v.kind === 'beam') {
    ctx.globalAlpha = Math.sin(prog * Math.PI);
    ctx.fillStyle = v.color;
    ctx.fillRect(v.x - v.radius * 0.45, 0, v.radius * 0.9, v.y);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(v.x - v.radius * 0.2, 0, v.radius * 0.4, v.y);
  } else if (v.kind === 'acid_jet') {
    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = '#84cc16';
    ctx.lineWidth = 18 + Math.sin(engine.time * 20) * 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(v.x, v.y);
    ctx.lineTo(v.targetX ?? v.x + 200, v.targetY ?? v.y);
    ctx.stroke();
    ctx.strokeStyle = '#ecfccb';
    ctx.lineWidth = 6;
    ctx.stroke();
  } else if (v.kind === 'tidal_wave') {
    const wx = v.x + ((v.targetX ?? engine.width) - v.x) * prog;
    ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.9;
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(wx, v.y - 22, v.radius * 0.72, Math.PI, Math.PI * 2);
    ctx.lineTo(wx + v.radius * 0.72, v.y + 8);
    ctx.lineTo(wx - v.radius * 0.72, v.y + 8);
    ctx.closePath();
    ctx.fill();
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
    // Raio dos Olhos: sai direto dos olhos reais do Dragão Rubro (ou do chefão) até o campeão
    const useDragonEye = engine.boss.id === 'senhor_b36';
    const dLayout = useDragonEye ? getDragonLayout(engine) : null;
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
    // Lâmina da B36: espada dourada gigante cravando na linha de base + onda de choque
    const impactProg = Math.min(1, prog * 2.4);
    const bladeBottom = v.y - (1 - impactProg) * 230;
    ctx.globalAlpha = alpha * 0.98;
    // Pilar de luz dourada no impacto
    if (impactProg > 0.65) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.38)';
      ctx.fillRect(v.x - 36, 0, 72, v.y + 8);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 4, v.radius * Math.max(0.2, prog), 24 * Math.max(0.2, prog), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Lâmina gigante vertical
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(v.x, bladeBottom + 8);
    ctx.lineTo(v.x - 20, bladeBottom - 36);
    ctx.lineTo(v.x - 16, bladeBottom - 168);
    ctx.lineTo(v.x + 16, bladeBottom - 168);
    ctx.lineTo(v.x + 20, bladeBottom - 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Linha central luminosa da espada
    ctx.fillStyle = '#fde047';
    ctx.fillRect(v.x - 4, bladeBottom - 162, 8, 134);
    // Guarda e punho dourado
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(v.x - 44, bladeBottom - 182, 88, 16, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#451a03';
    ctx.fillRect(v.x - 8, bladeBottom - 224, 16, 42);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(v.x, bladeBottom - 228, 11, 0, Math.PI * 2);
    ctx.fill();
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

  // Projéteis
  for (const p of engine.projectiles) {
    drawProjectile(ctx, p);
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
