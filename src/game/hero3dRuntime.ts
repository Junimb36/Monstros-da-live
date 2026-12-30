import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  BUILTIN_GLB_MODELS,
  BoundHeroId,
  HeroGlbBinding,
  HeroGlbBindingsMap,
  getGlbModel,
  getHeroGlbBindings,
  subscribeHeroGlbBindings,
} from './glbStore';
import { preloadCryoGrenade3D } from './cryoGrenade3d';
import { applyDirectTextureToObject, applyEmbeddedGlbTextureFallback } from './glbTextureFix';
import { MihDualGearAnimator } from './mihGearRig';
import { MixamoAnimState, MixamoProceduralAnimator } from './mixamoAnimator';
import { Hero } from './types';

const MIH_TEX_URL = '/assets/mih/tex/officer_base.jpg?v=1';
const MIH_PISTOL_GLB_URL = '/assets/mih/pink pistol 3d model (4).glb';
const MIH_PISTOL_TEX_URL = '/assets/mih/tex/pistol_base.jpg?v=1';
const MIH_WHIP_GLB_URL = '/assets/mih/Chicote.glb';
const MIH_WHIP_TEX_URL = '/assets/mih/tex/whip_base.jpg?v=1';

const PLATINI_TEX_URL = '/assets/platini/tex/platini_base.jpg?v=1';
const PLATINI_RIFLE_GLB_URL = '/assets/platini/rifle_platini.glb';
const PLATINI_RIFLE_TEX_URL = '/assets/platini/tex/rifle_base.jpg?v=1';
const PLATINI_PISTOL_GLB_URL = '/assets/platini/pistola_platini.glb';
const PLATINI_PISTOL_TEX_URL = '/assets/platini/tex/pistol_base.jpg?v=1';

const HELENA_CROSSBOW_GLB_URL = '/assets/helena3d/helena_crossbow.glb';
const HELENA_BOLT_GLB_URL = '/assets/helena3d/helena_bolt.glb';

const WILHINHA_WATER_GUN_GLB_URL = '/assets/wilhinha3d/water_gun_3d.glb';

const NATIVE_HERO_GLB_BINDINGS: Partial<Record<BoundHeroId, HeroGlbBinding>> = {
  mih: {
    modelId: 'builtin_mih_3d',
    name: 'Mirsileide (Rig 3D Oficial)',
    scale: 1.08,
    yawOffsetDeg: 0,
  },
  platini: {
    modelId: 'builtin_platini_3d',
    name: 'Platini (Rig 3D Oficial)',
    scale: 1.08,
    yawOffsetDeg: 0,
  },
  bruna: {
    modelId: 'builtin_bruna_3d',
    name: 'Bruna (Rig 3D Oficial)',
    scale: 1.08,
    yawOffsetDeg: 0,
  },
  thiago: {
    modelId: 'builtin_claudim_3d',
    name: 'Claudim (Rig 3D Oficial)',
    scale: 1.12,
    yawOffsetDeg: 0,
  },
  henrique: {
    modelId: 'builtin_junim_3d',
    name: 'Junim (Rig 3D Oficial)',
    scale: 0.94,
    yawOffsetDeg: 0,
  },
  helena: {
    modelId: 'builtin_helena_3d',
    name: 'Helena (Rig 3D Oficial)',
    scale: 1.0,
    yawOffsetDeg: 0,
  },
  wilhinha: {
    modelId: 'builtin_wilhinha_3d',
    name: 'Wilhinha (Rig 3D Oficial)',
    scale: 0.96,
    yawOffsetDeg: 0,
  },
};

const WEAPON_SKIP_NAMES = ['WaistWhipCoil', 'AttachedHeroWeapon'];

/**
 * Matriz de base ortonormal que alinha armas (+X = cano, +Y = mira/topo, +Z = lado direito)
 * diretamente ao espaço local do osso mixamorig:RightHand nos rigs Mixamo do jogo:
 * em pose de disparo, RightHand +Y aponta para a frente (+Z mundo), -Z aponta para cima (+Y mundo),
 * e -X aponta para a direita do personagem (-X mundo).
 */
const WEAPON_TO_RIGHT_HAND_QUAT = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(-1, 0, 0)
  )
);

interface LoadedHeroRig {
  modelId: string;
  wrapper: THREE.Group;
  inner: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  mixamo: MixamoProceduralAnimator | null;
  mihDual: MihDualGearAnimator | null;
  actionsByName: Map<string, THREE.AnimationAction>;
  activeClipKey: string;
  activeClipAction: THREE.AnimationAction | null;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  attackAction: THREE.AnimationAction | null;
  mihPistolObj: THREE.Object3D | null;
  mihWhipObj: THREE.Object3D | null;
  mihRightHandBone: THREE.Object3D | null;
  bonesByKey?: Map<string, THREE.Object3D>;
  rightHandOffsetX: number;
  rightHandOffsetY: number;
  rifleObj: THREE.Object3D | null;
  rifleMuzzleFlash: THREE.Object3D | null;
  pistolObj: THREE.Object3D | null;
  pistolMuzzleFlash: THREE.Object3D | null;
  helenaCrossbowObj: THREE.Object3D | null;
  helenaCrossbowFlash: THREE.Object3D | null;
  wilhinhaGunObj: THREE.Object3D | null;
  wilhinhaGunFlash: THREE.Object3D | null;
  aimHoldTimer: number;
  currentAnim: 'idle' | 'walk' | 'attack';
  yaw: number;
  lastHeroX: number | null;
  lastHeroY: number | null;
  smoothVx: number;
  smoothVy: number;
  moveHeadingYaw: number | null;
  lastRenderTime: number;
  lastFrameAtMs: number;
  lastRenderScale: number;
  cachedCanvas: HTMLCanvasElement;
  cachedCtx: CanvasRenderingContext2D | null;
}

const PLATINI_GLB_URL = '/assets/platini/platini_3d.glb';

interface SharedLocomotionPack {
  srcScene: THREE.Object3D;
  srcRestLocal: Map<string, THREE.Quaternion>;
  srcRestWorld: Map<string, THREE.Quaternion>;
  srcArmDirs: Map<string, THREE.Vector3>;
  clips: Map<string, THREE.AnimationClip>;
}

let sharedLocomotionPromise: Promise<SharedLocomotionPack | null> | null = null;
let sharedPitchPromise: Promise<SharedLocomotionPack | null> | null = null;
const MIH_PITCH_GLB_URL = '/assets/mih/police_officer_3d.glb';

function cleanBoneKey(name: string): string {
  return name.replace(/^mixamorig:/i, '').replace(/^mixamorig/i, '').replace(/:/g, '');
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let delta = (target - current) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

const _aimBonePos = new THREE.Vector3();
const _aimChildPos = new THREE.Vector3();
const _aimCurDir = new THREE.Vector3();
const _aimTargetDir = new THREE.Vector3();
const _aimDeltaQ = new THREE.Quaternion();
const _aimParentWorldQ = new THREE.Quaternion();
const _aimBoneWorldQ = new THREE.Quaternion();
const _aimRefQuat = new THREE.Quaternion();
const _aimInvRefQuat = new THREE.Quaternion();
const _aimAxis = new THREE.Vector3();
const _aimLocalQ = new THREE.Quaternion();

function getRigBonesMap(rig: LoadedHeroRig): Map<string, THREE.Object3D> {
  if (rig.bonesByKey) return rig.bonesByKey;
  const map = new Map<string, THREE.Object3D>();
  rig.inner.traverse((obj) => {
    if (!obj.name || !/^mixamorig/i.test(obj.name)) return;
    const key = cleanBoneKey(obj.name);
    if (!map.has(key)) map.set(key, obj);
  });
  rig.bonesByKey = map;
  return map;
}

/**
 * Alinha um osso ao longo de uma direção desejada (no espaço local de rig.wrapper,
 * onde +Z é a frente exata do personagem e +Y é para cima).
 */
function alignBoneTowardWrapperDir(
  rig: LoadedHeroRig,
  bone: THREE.Object3D | undefined,
  child: THREE.Object3D | undefined,
  wrapperTargetDir: THREE.Vector3,
  weight = 1.0
): void {
  if (!bone || !child || !bone.parent) return;
  rig.wrapper.updateMatrixWorld(true);
  bone.getWorldPosition(_aimBonePos);
  child.getWorldPosition(_aimChildPos);
  _aimCurDir.subVectors(_aimChildPos, _aimBonePos);
  if (_aimCurDir.lengthSq() < 1e-6) return;
  _aimCurDir.normalize();

  rig.wrapper.getWorldQuaternion(_aimRefQuat);
  _aimTargetDir.copy(wrapperTargetDir).normalize().applyQuaternion(_aimRefQuat).normalize();
  _aimDeltaQ.setFromUnitVectors(_aimCurDir, _aimTargetDir);
  if (weight < 0.999) {
    _aimDeltaQ.slerp(new THREE.Quaternion(), 1 - weight);
  }

  bone.getWorldQuaternion(_aimBoneWorldQ);
  _aimBoneWorldQ.premultiply(_aimDeltaQ);
  bone.parent.getWorldQuaternion(_aimParentWorldQ);
  _aimInvRefQuat.copy(_aimParentWorldQ).invert();
  bone.quaternion.copy(_aimInvRefQuat.multiply(_aimBoneWorldQ));
  bone.updateMatrixWorld(true);
}

/**
 * Mirsileide: postura aberta 3/4 voltada pra câmera, pernas levemente afastadas,
 * braço direito totalmente esticado disparando com uma única mão direto no alvo,
 * e mão esquerda aberta para trás em total visibilidade.
 */
function applyMihOpenStancePistolAim(
  rig: LoadedHeroRig,
  recoil01: number,
  facing: 1 | -1,
  aimDirX: number,
  aimDirY: number
): void {
  const bones = getRigBonesMap(rig);
  const rightArm = bones.get('RightArm');
  const rightForeArm = bones.get('RightForeArm');
  const rightHand = bones.get('RightHand');
  const leftArm = bones.get('LeftArm');
  const leftForeArm = bones.get('LeftForeArm');
  const leftHand = bones.get('LeftHand');
  const rightUpLeg = bones.get('RightUpLeg');
  const rightLeg = bones.get('RightLeg');
  const leftUpLeg = bones.get('LeftUpLeg');
  const leftLeg = bones.get('LeftLeg');
  const spine = bones.get('Spine');
  const spine1 = bones.get('Spine1');

  // Abre ligeiramente o tronco para a câmera deixando rosto e silhueta bem visíveis
  if (spine) {
    _aimLocalQ.setFromAxisAngle(_aimAxis.set(0, 1, 0), facing * -0.14);
    spine.quaternion.multiply(_aimLocalQ);
  }
  if (spine1) {
    _aimLocalQ.setFromAxisAngle(_aimAxis.set(1, 0, 0), -0.05);
    spine1.quaternion.multiply(_aimLocalQ);
  }
  rig.wrapper.updateMatrixWorld(true);

  // Base atlética com pernas levemente afastadas (postura limpa e aberta)
  if (rightUpLeg && rightLeg) {
    alignBoneTowardWrapperDir(rig, rightUpLeg, rightLeg, _aimAxis.set(-0.22, -0.96, 0.14), 0.72);
  }
  if (leftUpLeg && leftLeg) {
    alignBoneTowardWrapperDir(rig, leftUpLeg, leftLeg, _aimAxis.set(0.24, -0.95, -0.08), 0.72);
  }

  // Converte a direção real do alvo no espaço de tela (world XY) para o espaço local do wrapper
  const kickPitch = recoil01 * 0.1;
  _aimTargetDir.set(aimDirX, -aimDirY * 0.35 + 0.04 + kickPitch, 0.18).normalize();
  rig.wrapper.getWorldQuaternion(_aimRefQuat);
  _aimInvRefQuat.copy(_aimRefQuat).invert();
  _aimTargetDir.applyQuaternion(_aimInvRefQuat).normalize();

  // Braço direito totalmente esticado com UMA mão apontando direto pro inimigo
  alignBoneTowardWrapperDir(rig, rightArm, rightForeArm, _aimTargetDir, 1.0);
  alignBoneTowardWrapperDir(rig, rightForeArm, rightHand, _aimTargetDir, 1.0);

  // Braço esquerdo recuado e visível para trás (silhueta aberta e elegante)
  const backWorldX = facing > 0 ? -0.78 : 0.78;
  _aimTargetDir.set(backWorldX, -0.34, 0.32).normalize().applyQuaternion(_aimInvRefQuat).normalize();
  alignBoneTowardWrapperDir(rig, leftArm, leftForeArm, _aimTargetDir, 0.94);
  _aimTargetDir.set(backWorldX * 0.92, -0.52, 0.44).normalize().applyQuaternion(_aimInvRefQuat).normalize();
  alignBoneTowardWrapperDir(rig, leftForeArm, leftHand, _aimTargetDir, 0.9);
}

/**
 * Mirsileide: de costas para a câmera durante o chicote — pega o chicote na cintura,
 * estica totalmente o braço direito em direção ao alvo e puxa trazendo o inimigo pra perto.
 */
function applyMihWhipPullPose(
  rig: LoadedHeroRig,
  progRaw: number,
  facing: 1 | -1
): void {
  const p = Math.max(0, Math.min(1, progRaw));
  const bones = getRigBonesMap(rig);
  const rightArm = bones.get('RightArm');
  const rightForeArm = bones.get('RightForeArm');
  const rightHand = bones.get('RightHand');
  const leftArm = bones.get('LeftArm');
  const leftForeArm = bones.get('LeftForeArm');
  const spine = bones.get('Spine');
  const spine1 = bones.get('Spine1');
  const rightUpLeg = bones.get('RightUpLeg');
  const rightLeg = bones.get('RightLeg');
  const leftUpLeg = bones.get('LeftUpLeg');
  const leftLeg = bones.get('LeftLeg');

  // Base firme com pernas afastadas
  if (rightUpLeg && rightLeg) {
    alignBoneTowardWrapperDir(rig, rightUpLeg, rightLeg, _aimAxis.set(-0.2, -0.96, 0.16), 0.65);
  }
  if (leftUpLeg && leftLeg) {
    alignBoneTowardWrapperDir(rig, leftUpLeg, leftLeg, _aimAxis.set(0.22, -0.95, -0.14), 0.65);
  }

  let reachWeight = 0;
  let pullBack = 0;
  if (p < 0.28) {
    // Fase 1: pega o chicote na cintura
    reachWeight = 0;
    pullBack = Math.sin((p / 0.28) * Math.PI * 0.5);
  } else if (p < 0.58) {
    // Fase 2: estende TOTALMENTE o braço direito pro inimigo e dispara o chicote
    reachWeight = Math.sin(((p - 0.28) / 0.3) * Math.PI * 0.5);
  } else if (p < 0.78) {
    // Fase 3: segura esticado enquanto o chicote enrola no inimigo
    reachWeight = 1.0;
  } else {
    // Fase 4: dá o puxão trazendo o inimigo pra perto!
    const u = (p - 0.78) / 0.22;
    reachWeight = Math.max(0.22, 1.0 - u * 0.78);
    pullBack = u;
  }

  if (spine) {
    _aimLocalQ.setFromAxisAngle(_aimAxis.set(0, 1, 0), facing * (pullBack * 0.26 - reachWeight * 0.18));
    spine.quaternion.multiply(_aimLocalQ);
  }
  if (spine1) {
    _aimLocalQ.setFromAxisAngle(_aimAxis.set(1, 0, 0), reachWeight * 0.14 - pullBack * 0.1);
    spine1.quaternion.multiply(_aimLocalQ);
  }
  rig.wrapper.updateMatrixWorld(true);

  rig.wrapper.getWorldQuaternion(_aimRefQuat);
  _aimInvRefQuat.copy(_aimRefQuat).invert();

  // Alvo real no mundo (direita ou esquerda) + leve elevação na mão
  const worldReachX = facing;
  const worldReachY = 0.04 + (reachWeight - pullBack) * 0.04;
  if (p < 0.28) {
    // Mão direita vai até a cintura para pegar o chicote
    alignBoneTowardWrapperDir(rig, rightArm, rightForeArm, _aimAxis.set(-0.28, -0.88, -0.18), 0.96);
    alignBoneTowardWrapperDir(rig, rightForeArm, rightHand, _aimAxis.set(-0.08, -0.45, 0.58), 0.96);
  } else {
    // Braço direito estica reto até o inimigo e depois puxa pra trás
    _aimTargetDir.set(worldReachX, worldReachY, 0.16).normalize().applyQuaternion(_aimInvRefQuat).normalize();
    alignBoneTowardWrapperDir(rig, rightArm, rightForeArm, _aimTargetDir, 1.0);
    _aimTargetDir.set(worldReachX, worldReachY - pullBack * 0.14, 0.18).normalize().applyQuaternion(_aimInvRefQuat).normalize();
    alignBoneTowardWrapperDir(rig, rightForeArm, rightHand, _aimTargetDir, 1.0);
  }

  // Braço esquerdo equilibra o corpo
  alignBoneTowardWrapperDir(rig, leftArm, leftForeArm, _aimAxis.set(0.58, -0.48, -0.22), 0.85);
}

/**
 * Helena: postura firme de mira com besta 3D, puxada de corda (draw01) e recuo nítido (recoil01)
 * sincronizado com cada disparo básico e habilidades (Chuva de Flechas / Flecha de Stun).
 */
function applyHelenaCrossbowAim(
  rig: LoadedHeroRig,
  draw01: number,
  recoil01: number,
  mode: 'lowered' | 'aim' | 'skill_up'
): void {
  const bones = getRigBonesMap(rig);
  const spine = bones.get('Spine');
  const spine1 = bones.get('Spine1');
  const rightArm = bones.get('RightArm');
  const rightForeArm = bones.get('RightForeArm');
  const rightHand = bones.get('RightHand');
  const leftArm = bones.get('LeftArm');
  const leftForeArm = bones.get('LeftForeArm');
  const leftHand = bones.get('LeftHand');

  if (mode === 'lowered') {
    // Idle_WeaponLowered: ambas as mãos firmes na besta, arma baixa em prontidão
    if (spine) spine.rotation.x += 0.03;
    if (spine1) spine1.rotation.x += 0.02;
    alignBoneTowardWrapperDir(rig, rightArm, rightForeArm, _aimAxis.set(-0.18, -0.68, 0.7), 0.96);
    alignBoneTowardWrapperDir(rig, rightForeArm, rightHand, _aimAxis.set(-0.08, -0.32, 0.94), 0.96);
    alignBoneTowardWrapperDir(rig, leftArm, leftForeArm, _aimAxis.set(0.28, -0.64, 0.72), 0.94);
    alignBoneTowardWrapperDir(rig, leftForeArm, leftHand, _aimAxis.set(-0.22, -0.36, 0.9), 0.94);
    return;
  }

  const aimUp = mode === 'skill_up';
  const elev = aimUp ? 0.42 : 0.04;
  const kickY = recoil01 * 0.16 - draw01 * 0.04;
  const kickZ = 1.0;

  if (spine) spine.rotation.x += recoil01 * -0.05 + (aimUp ? -0.14 : 0.04);
  if (spine1) spine1.rotation.x += recoil01 * -0.06 + (aimUp ? -0.12 : 0.03);

  // Aim_DoubleShot: mão direita firme no gatilho e mão esquerda apoiando a frente da besta
  alignBoneTowardWrapperDir(rig, rightArm, rightForeArm, _aimAxis.set(-0.08, elev + kickY, kickZ), 1.0);
  alignBoneTowardWrapperDir(rig, rightForeArm, rightHand, _aimAxis.set(-0.04, elev * 0.85 + kickY * 0.9, kickZ), 1.0);

  const pullBackX = aimUp ? 0.12 : 0.18 + draw01 * 0.06;
  alignBoneTowardWrapperDir(rig, leftArm, leftForeArm, _aimAxis.set(pullBackX, elev - 0.08 + kickY * 0.5, 0.94), 0.96);
  alignBoneTowardWrapperDir(rig, leftForeArm, leftHand, _aimAxis.set(-0.18, elev + 0.02 + kickY * 0.65, 0.96), 0.96);
}

/**
 * Mirsileide: meia-lua giratória 360° procedural sobre o esqueleto Mixamo real.
 * Sincronizado com engine.ts: kickDur = 1.38s, impacto exato em 0.84s (prog ≈ 0.61).
 */
function applyMihMeiaLuaSpinKick(rig: LoadedHeroRig, progRaw: number): number {
  const p = Math.max(0, Math.min(1, progRaw));
  const bones = getRigBonesMap(rig);
  const rightUpLeg = bones.get('RightUpLeg');
  const rightLeg = bones.get('RightLeg');
  const rightFoot = bones.get('RightFoot');
  const leftUpLeg = bones.get('LeftUpLeg');
  const leftLeg = bones.get('LeftLeg');
  const spine = bones.get('Spine');
  const spine1 = bones.get('Spine1');
  const rightArm = bones.get('RightArm');
  const rightForeArm = bones.get('RightForeArm');
  const leftArm = bones.get('LeftArm');
  const leftForeArm = bones.get('LeftForeArm');

  // Curva de extensão da perna direita: sobe forte entre 0.28..0.61 e desce em 0.61..0.95
  let legLift = 0;
  if (p >= 0.22 && p <= 0.61) {
    const u = (p - 0.22) / 0.39;
    legLift = Math.sin(u * Math.PI * 0.5);
  } else if (p > 0.61 && p <= 0.96) {
    const u = (p - 0.61) / 0.35;
    legLift = Math.cos(u * Math.PI * 0.5);
  }

  // Giro 360° fluido com pequeno recolhimento inicial (windup)
  let spinY = 0;
  if (p < 0.22) {
    spinY = -0.42 * Math.sin((p / 0.22) * Math.PI * 0.5);
  } else if (p < 0.9) {
    const u = (p - 0.22) / 0.68;
    const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    spinY = -0.42 + (Math.PI * 2 + 0.42) * eased;
  } else {
    spinY = Math.PI * 2;
  }
  rig.inner.rotation.y = spinY;

  // Inclina o tronco levemente para trás/lado para dar equilíbrio atlético de meia-lua
  if (spine) {
    _aimLocalQ.setFromAxisAngle(_aimAxis.set(1, 0, 0), -0.32 * legLift);
    spine.quaternion.multiply(_aimLocalQ);
  }
  if (spine1) {
    _aimLocalQ.setFromAxisAngle(_aimAxis.set(0, 0, 1), 0.26 * legLift);
    spine1.quaternion.multiply(_aimLocalQ);
  }
  rig.inner.updateMatrixWorld(true);

  // Perna de apoio (esquerda) firme no chão
  if (leftUpLeg && leftLeg) {
    alignBoneTowardWrapperDir(rig, leftUpLeg, leftLeg, _aimAxis.set(0.08, -0.98, -0.05), 0.85 * legLift);
  }

  // Perna direita alta e estendida varrendo horizontalmente em meia-lua!
  if (legLift > 0.01 && rightUpLeg && rightLeg && rightFoot) {
    const sweepAngle = (p - 0.61) * 2.2;
    const kickDirX = Math.sin(sweepAngle) * 0.55;
    const kickDirY = -0.92 + legLift * 1.12;
    const kickDirZ = Math.cos(sweepAngle) * 0.96;
    alignBoneTowardWrapperDir(rig, rightUpLeg, rightLeg, _aimAxis.set(kickDirX, kickDirY, kickDirZ), legLift);
    alignBoneTowardWrapperDir(rig, rightLeg, rightFoot, _aimAxis.set(kickDirX, kickDirY - 0.06, kickDirZ), legLift);
  }

  // Braços abertos em guarda/equilíbrio durante o giro
  alignBoneTowardWrapperDir(rig, rightArm, rightForeArm, _aimAxis.set(-0.78, -0.25, 0.52), legLift * 0.85);
  alignBoneTowardWrapperDir(rig, leftArm, leftForeArm, _aimAxis.set(0.82, -0.2, 0.48), legLift * 0.85);

  return Math.sin(Math.min(1, Math.max(0, (p - 0.18) / 0.72)) * Math.PI) * 0.14;
}

function captureMixamoRestPose(root: THREE.Object3D): {
  restLocal: Map<string, THREE.Quaternion>;
  restWorld: Map<string, THREE.Quaternion>;
  bonesByKey: Map<string, THREE.Object3D>;
  armDirs: Map<string, THREE.Vector3>;
  hipsRestPos: THREE.Vector3 | null;
} {
  root.updateMatrixWorld(true);
  const rootWorldInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rootQuatInv = new THREE.Quaternion();
  root.getWorldQuaternion(rootQuatInv).invert();

  const restLocal = new Map<string, THREE.Quaternion>();
  const restWorld = new Map<string, THREE.Quaternion>();
  const bindPosByKey = new Map<string, THREE.Vector3>();
  const bonesByKey = new Map<string, THREE.Object3D>();
  const armDirs = new Map<string, THREE.Vector3>();
  const tmpW = new THREE.Quaternion();
  const tmpBindM = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  // 1. Extrai a VERDADEIRA bind-pose (imune a qualquer frame de animação em execução!)
  // diretamente de SkinnedMesh.skeleton.boneInverses
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
    const bones = mesh.skeleton.bones;
    const inverses = mesh.skeleton.boneInverses;
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      const inv = inverses[i];
      if (!bone || !inv || !bone.name || !/^mixamorig/i.test(bone.name)) continue;
      const key = cleanBoneKey(bone.name);
      if (bonesByKey.has(key)) continue;
      bonesByKey.set(key, bone);
      tmpBindM.copy(inv).invert();
      tmpBindM.premultiply(mesh.matrixWorld).premultiply(rootWorldInv);
      tmpBindM.decompose(tmpPos, tmpQuat, tmpScale);
      restWorld.set(key, tmpQuat.clone().normalize());
      bindPosByKey.set(key, tmpPos.clone());
      restLocal.set(key, bone.quaternion.clone());
    }
  });

  // 2. Fallback para nós Mixamo que não estejam em boneInverses (ex.: ossos-folha)
  root.traverse((obj) => {
    if (!obj.name || !/^mixamorig/i.test(obj.name)) return;
    const key = cleanBoneKey(obj.name);
    if (bonesByKey.has(key)) return;
    bonesByKey.set(key, obj);
    restLocal.set(key, obj.quaternion.clone());
    obj.getWorldQuaternion(tmpW);
    restWorld.set(key, rootQuatInv.clone().multiply(tmpW));
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp).applyMatrix4(rootWorldInv);
    bindPosByKey.set(key, wp);
  });

  // Mede a direção real dos braços e antebraços na bind-pose verdadeira
  const pairs: Array<[string, string]> = [
    ['LeftArm', 'LeftForeArm'],
    ['LeftForeArm', 'LeftHand'],
    ['RightArm', 'RightForeArm'],
    ['RightForeArm', 'RightHand'],
  ];
  for (const [a, b] of pairs) {
    const pa = bindPosByKey.get(a);
    const pb = bindPosByKey.get(b);
    if (!pa || !pb) continue;
    const dir = pb.clone().sub(pa);
    if (dir.lengthSq() > 1e-6) {
      armDirs.set(a, dir.normalize());
    }
  }

  // Posição de repouso do Hips no espaço local do seu pai (para não capturar o Hips já animado!)
  let hipsRestPos: THREE.Vector3 | null = null;
  const hipsBone = bonesByKey.get('Hips');
  const hipsBindRoot = bindPosByKey.get('Hips');
  if (hipsBone && hipsBindRoot) {
    if (hipsBone.parent && hipsBone.parent !== root) {
      const parentBindInv = new THREE.Matrix4().copy(hipsBone.parent.matrixWorld).invert();
      hipsRestPos = hipsBindRoot.clone().applyMatrix4(root.matrixWorld).applyMatrix4(parentBindInv);
    } else {
      hipsRestPos = hipsBindRoot.clone();
    }
  }

  return { restLocal, restWorld, bonesByKey, armDirs, hipsRestPos };
}

function loadSharedLocomotionPack(): Promise<SharedLocomotionPack | null> {
  if (sharedLocomotionPromise) return sharedLocomotionPromise;
  sharedLocomotionPromise = fetch(PLATINI_GLB_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then(
      (buf) =>
        new Promise<SharedLocomotionPack | null>((resolve) => {
          const tempLoader = new GLTFLoader();
          tempLoader.parse(
            buf,
            '',
            (gltf) => {
              const srcScene = gltf.scene;
              const { restLocal, restWorld, armDirs } = captureMixamoRestPose(srcScene);
              const clips = new Map<string, THREE.AnimationClip>();
              for (const clip of gltf.animations || []) {
                const lower = clip.name.toLowerCase();
                if (lower === 'walk' || lower === 'run' || lower === 'fire' || lower === 'flip') {
                  clips.set(lower, clip);
                }
              }
              resolve({
                srcScene,
                srcRestLocal: restLocal,
                srcRestWorld: restWorld,
                srcArmDirs: armDirs,
                clips,
              });
            },
            () => resolve(null)
          );
        })
    )
    .catch(() => null);
  return sharedLocomotionPromise;
}

function loadSharedPitchPack(): Promise<SharedLocomotionPack | null> {
  if (sharedPitchPromise) return sharedPitchPromise;
  sharedPitchPromise = fetch(MIH_PITCH_GLB_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then(
      (buf) =>
        new Promise<SharedLocomotionPack | null>((resolve) => {
          const tempLoader = new GLTFLoader();
          tempLoader.parse(
            buf,
            '',
            (gltf) => {
              const srcScene = gltf.scene;
              const { restLocal, restWorld, armDirs } = captureMixamoRestPose(srcScene);
              const clips = new Map<string, THREE.AnimationClip>();
              for (const clip of gltf.animations || []) {
                const lower = clip.name.toLowerCase();
                if (lower === 'pitch_baseball') {
                  clips.set(lower, clip);
                }
              }
              resolve({
                srcScene,
                srcRestLocal: restLocal,
                srcRestWorld: restWorld,
                srcArmDirs: armDirs,
                clips,
              });
            },
            () => resolve(null)
          );
        })
    )
    .catch(() => null);
  return sharedPitchPromise;
}

/**
 * Constrói uma animação de estocada dupla de adaga (knife-stab) limpa e anatômica
 * diretamente no esqueleto Mixamo da Bruna usando forward-kinematics em world-space:
 * - Pernas firmes em base atlética neutra (zero torção de quadril/joelho)
 * - Coluna ereta com leve inclinação frontal (+5°) e giro suave (±6° em Y)
 * - Braço direito e esquerdo alternam estocadas retas à frente em direção ao inimigo
 *   mantendo a adaga alinhada ao antebraço e punho (lâmina sempre para a frente!).
 */
function extractMixamoBindBasis(targetModel: THREE.Object3D) {
  const { restWorld, bonesByKey, hipsRestPos } = captureMixamoRestPose(targetModel);
  const hips = bonesByKey.get('Hips') || null;
  if (!hips) return null;

  targetModel.updateMatrixWorld(true);
  const rootWorldInv = new THREE.Matrix4().copy(targetModel.matrixWorld).invert();
  const bindPosByKey = new Map<string, THREE.Vector3>();
  const tmpBindM = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  targetModel.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
    const bones = mesh.skeleton.bones;
    const inverses = mesh.skeleton.boneInverses;
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      const inv = inverses[i];
      if (!bone || !inv || !bone.name || !/^mixamorig/i.test(bone.name)) continue;
      const key = cleanBoneKey(bone.name);
      if (bindPosByKey.has(key)) continue;
      tmpBindM.copy(inv).invert();
      tmpBindM.premultiply(mesh.matrixWorld).premultiply(rootWorldInv);
      tmpBindM.decompose(tmpPos, tmpQuat, tmpScale);
      bindPosByKey.set(key, tmpPos.clone());
    }
  });

  const getBindPos = (key: string): THREE.Vector3 | null => bindPosByKey.get(key) || null;
  const up = new THREE.Vector3(0, 1, 0);
  const lSh = getBindPos('LeftArm') || getBindPos('LeftShoulder');
  const rSh = getBindPos('RightArm') || getBindPos('RightShoulder');
  const right = new THREE.Vector3(-1, 0, 0);
  if (lSh && rSh) {
    right.copy(rSh).sub(lSh);
    right.y = 0;
    if (right.lengthSq() > 1e-6) right.normalize();
  }
  const forward = new THREE.Vector3().crossVectors(up, right).normalize();
  const hipsBind = getBindPos('Hips');
  const lToeBind = getBindPos('LeftToeBase') || getBindPos('LeftFoot');
  const rToeBind = getBindPos('RightToeBase') || getBindPos('RightFoot');
  if (hipsBind && (lToeBind || rToeBind)) {
    const toeZ =
      lToeBind && rToeBind ? (lToeBind.z + rToeBind.z) * 0.5 : (lToeBind || rToeBind)!.z;
    const footDir = new THREE.Vector3(0, 0, toeZ - hipsBind.z);
    if (footDir.lengthSq() > 1e-6 && footDir.dot(forward) < 0) {
      forward.negate();
      right.negate();
    }
  }

  const bonePairs: Record<string, string> = {
    Spine: 'Spine1',
    Spine1: 'Spine2',
    Spine2: 'Neck',
    LeftArm: 'LeftForeArm',
    LeftForeArm: 'LeftHand',
    LeftHand: 'LeftHandMiddle1',
    RightArm: 'RightForeArm',
    RightForeArm: 'RightHand',
    RightHand: 'RightHandMiddle1',
    LeftUpLeg: 'LeftLeg',
    LeftLeg: 'LeftFoot',
    LeftFoot: 'LeftToeBase',
    RightUpLeg: 'RightLeg',
    RightLeg: 'RightFoot',
    RightFoot: 'RightToeBase',
  };

  const restSegDirs = new Map<string, THREE.Vector3>();
  const restSegLens = new Map<string, number>();
  for (const [pKey, cKey] of Object.entries(bonePairs)) {
    const pa = getBindPos(pKey);
    const pb = getBindPos(cKey);
    if (!pa || !pb) continue;
    const v = pb.clone().sub(pa);
    const len = v.length();
    if (len < 1e-4) continue;
    restSegDirs.set(pKey, v.divideScalar(len));
    restSegLens.set(pKey, len);
  }
  if (!restSegDirs.has('LeftHand') && restSegDirs.has('LeftForeArm')) {
    restSegDirs.set('LeftHand', restSegDirs.get('LeftForeArm')!.clone());
  }
  if (!restSegDirs.has('RightHand') && restSegDirs.has('RightForeArm')) {
    restSegDirs.set('RightHand', restSegDirs.get('RightForeArm')!.clone());
  }

  const lThighLen = restSegLens.get('LeftUpLeg') ?? 0.214;
  const lShinLen = restSegLens.get('LeftLeg') ?? 0.215;
  const rThighLen = restSegLens.get('RightUpLeg') ?? 0.214;
  const rShinLen = restSegLens.get('RightLeg') ?? 0.215;
  const lHipSocket = getBindPos('LeftUpLeg');
  const rHipSocket = getBindPos('RightUpLeg');
  const lFoot = getBindPos('LeftFoot');
  const rFoot = getBindPos('RightFoot');
  const baseLegVert = Math.max(
    0.34,
    lHipSocket && lFoot
      ? lHipSocket.y - lFoot.y
      : rHipSocket && rFoot
        ? rHipSocket.y - rFoot.y
        : 0.415
  );

  const order: Array<{ key: string; bone: THREE.Object3D; parentKey: string | null }> = [];
  const walk = (obj: THREE.Object3D, parentKey: string | null) => {
    let nextParent = parentKey;
    if (obj.name && /^mixamorig/i.test(obj.name)) {
      const k = cleanBoneKey(obj.name);
      if (bonesByKey.get(k) === obj) {
        order.push({ key: k, bone: obj, parentKey });
        nextParent = k;
      }
    }
    for (const c of obj.children) walk(c, nextParent);
  };
  walk(targetModel, null);

  const dirVec = (r: number, u: number, f: number): THREE.Vector3 =>
    new THREE.Vector3()
      .addScaledVector(right, r)
      .addScaledVector(up, u)
      .addScaledVector(forward, f)
      .normalize();

  return {
    hips,
    restWorld,
    bonesByKey,
    hipsRestPos,
    up,
    right,
    forward,
    restSegDirs,
    lThighLen,
    lShinLen,
    rThighLen,
    rShinLen,
    baseLegVert,
    order,
    dirVec,
  };
}

/**
 * Combo assassino de 4 tempos com adagas duplas (inspirado nos 4 vídeos de referência):
 * 1. Corte diagonal descendente com a direita (alta → baixa cruzando)
 * 2. Corte cruzado reverso com a esquerda (baixa → alta abrindo o peito)
 * 3. Corte em X duplo aberto-fechado com avanço agachado (marca registrada de assassina!)
 * 4. Duas estocadas rápidas alternadas pela linha central (DPS cirúrgico)
 */
function bakeBrunaKnifeStabClip(targetModel: THREE.Object3D): THREE.AnimationClip | null {
  const basis = extractMixamoBindBasis(targetModel);
  if (!basis) return null;
  const {
    hips,
    restWorld,
    bonesByKey,
    hipsRestPos,
    up,
    right,
    forward,
    restSegDirs,
    lThighLen,
    lShinLen,
    rThighLen,
    rShinLen,
    baseLegVert,
    order,
    dirVec,
  } = basis;

  interface BrunakeyPose {
    t: number;
    rArm: THREE.Vector3;
    rFore: THREE.Vector3;
    rHand: THREE.Vector3;
    lArm: THREE.Vector3;
    lFore: THREE.Vector3;
    lHand: THREE.Vector3;
    yaw: number;
    lean: number;
    lunge: number;
    crouch: number; // 0 = base atlética, 1 = agachamento firme do bote / corte em X
  }

  // Combo realista usando exclusivamente as adagas reais já presas às mãos da Bruna:
  // Recuo de ombro → Estocada profunda direita → Carga cruzada → Corte reverso esquerdo
  // → Abertura dupla → Bote explosivo em X direto no alvo → Retorno limpo à guarda.
  const keys: BrunakeyPose[] = [
    // 0: Guarda assassina compacta (ombro direito levemente à frente, lâminas em alerta)
    {
      t: 0.0,
      rArm: dirVec(0.32, -0.52, 0.79),
      rFore: dirVec(-0.18, 0.14, 0.97),
      rHand: dirVec(-0.12, -0.02, 0.99),
      lArm: dirVec(-0.34, -0.56, 0.75),
      lFore: dirVec(0.18, 0.18, 0.97),
      lHand: dirVec(0.1, 0.02, 0.99),
      yaw: -0.08,
      lean: 0.16,
      lunge: 0.0,
      crouch: 0.14,
    },
    // 1: Armação direita (gira o quadril/tronco para trás e puxa a adaga direita junto às costelas)
    {
      t: 0.12,
      rArm: dirVec(0.56, -0.26, -0.28),
      rFore: dirVec(0.24, -0.02, 0.97),
      rHand: dirVec(0.06, -0.06, 1.0),
      lArm: dirVec(-0.24, -0.34, 0.91),
      lFore: dirVec(0.28, 0.2, 0.94),
      lHand: dirVec(0.22, 0.12, 0.97),
      yaw: -0.44,
      lean: 0.1,
      lunge: -0.04,
      crouch: 0.2,
    },
    // 2: Estocada direita profunda no peito do inimigo (rotação violenta de tronco + avanço)
    {
      t: 0.25,
      rArm: dirVec(-0.1, 0.02, 0.99),
      rFore: dirVec(-0.06, -0.04, 1.0),
      rHand: dirVec(-0.04, -0.1, 0.99),
      lArm: dirVec(-0.52, -0.46, -0.22),
      lFore: dirVec(-0.16, 0.18, 0.97),
      lHand: dirVec(-0.04, 0.08, 1.0),
      yaw: 0.44,
      lean: 0.34,
      lunge: 0.14,
      crouch: 0.32,
    },
    // 3: Puxa a faca direita de volta enquanto arma o corte cruzado esquerdo pelo peito
    {
      t: 0.38,
      rArm: dirVec(0.46, -0.44, 0.42),
      rFore: dirVec(-0.08, 0.24, 0.97),
      rHand: dirVec(-0.14, 0.1, 0.98),
      lArm: dirVec(0.26, 0.16, 0.62),
      lFore: dirVec(0.54, 0.08, 0.84),
      lHand: dirVec(0.48, -0.04, 0.88),
      yaw: 0.24,
      lean: 0.18,
      lunge: 0.03,
      crouch: 0.22,
    },
    // 4: Corte reverso esquerdo rasgando na diagonal à frente
    {
      t: 0.51,
      rArm: dirVec(0.58, -0.28, -0.18),
      rFore: dirVec(0.18, 0.22, 0.96),
      rHand: dirVec(0.06, 0.08, 1.0),
      lArm: dirVec(-0.56, -0.18, 0.81),
      lFore: dirVec(-0.32, -0.22, 0.92),
      lHand: dirVec(-0.22, -0.26, 0.94),
      yaw: -0.46,
      lean: 0.3,
      lunge: 0.11,
      crouch: 0.3,
    },
    // 5: Abertura dupla rápida (prepara o corte em X com ambas as lâminas)
    {
      t: 0.65,
      rArm: dirVec(0.7, 0.14, 0.36),
      rFore: dirVec(0.36, 0.24, 0.9),
      rHand: dirVec(0.22, 0.08, 0.97),
      lArm: dirVec(-0.7, 0.14, 0.36),
      lFore: dirVec(-0.36, 0.24, 0.9),
      lHand: dirVec(-0.22, 0.08, 0.97),
      yaw: 0.0,
      lean: 0.08,
      lunge: -0.03,
      crouch: 0.44,
    },
    // 6: Bote explosivo com corte em X duplo afundando no alvo
    {
      t: 0.78,
      rArm: dirVec(-0.24, -0.18, 0.95),
      rFore: dirVec(-0.52, -0.18, 0.83),
      rHand: dirVec(-0.56, -0.22, 0.8),
      lArm: dirVec(0.24, -0.18, 0.95),
      lFore: dirVec(0.52, -0.18, 0.83),
      lHand: dirVec(0.56, -0.22, 0.8),
      yaw: 0.0,
      lean: 0.4,
      lunge: 0.18,
      crouch: 0.56,
    },
    // 7: Deslize curto de recuperação (recolhe os cotovelos com firmeza)
    {
      t: 0.9,
      rArm: dirVec(0.38, -0.46, 0.8),
      rFore: dirVec(-0.24, 0.06, 0.97),
      rHand: dirVec(-0.18, -0.06, 0.98),
      lArm: dirVec(-0.38, -0.46, 0.8),
      lFore: dirVec(0.24, 0.06, 0.97),
      lHand: dirVec(0.18, -0.06, 0.98),
      yaw: -0.04,
      lean: 0.22,
      lunge: 0.05,
      crouch: 0.26,
    },
    // 8: Fecha o ciclo exatamente igual à guarda inicial
    {
      t: 1.0,
      rArm: dirVec(0.32, -0.52, 0.79),
      rFore: dirVec(-0.18, 0.14, 0.97),
      rHand: dirVec(-0.12, -0.02, 0.99),
      lArm: dirVec(-0.34, -0.56, 0.75),
      lFore: dirVec(0.18, 0.18, 0.97),
      lHand: dirVec(0.1, 0.02, 0.99),
      yaw: -0.08,
      lean: 0.16,
      lunge: 0.0,
      crouch: 0.14,
    },
  ];

  // Pernas firmes com base atlética que dobra de verdade no avanço
  const baseLUpLeg = dirVec(-0.11, -0.93, 0.34);
  const baseLLeg = dirVec(-0.04, -0.99, -0.08);
  const baseLFoot = dirVec(-0.06, -0.2, 0.98);
  const baseRUpLeg = dirVec(0.11, -0.94, -0.31);
  const baseRLeg = dirVec(0.04, -0.91, -0.41);
  const baseRFoot = dirVec(0.05, -0.32, 0.95);

  const deepLUpLeg = dirVec(-0.16, -0.84, 0.52);
  const deepLLeg = dirVec(-0.06, -0.98, -0.18);
  const deepLFoot = dirVec(-0.06, -0.22, 0.97);
  const deepRUpLeg = dirVec(0.16, -0.88, -0.45);
  const deepRLeg = dirVec(0.06, -0.84, -0.54);
  const deepRFoot = dirVec(0.06, -0.4, 0.91);

  const duration = 0.92;
  const segments = 36;
  const times = new Float32Array(segments + 1);

  const trackedKeys = [
    'Hips',
    'Spine',
    'Spine1',
    'Spine2',
    'Neck',
    'Head',
    'LeftShoulder',
    'LeftArm',
    'LeftForeArm',
    'LeftHand',
    'RightShoulder',
    'RightArm',
    'RightForeArm',
    'RightHand',
    'LeftUpLeg',
    'LeftLeg',
    'LeftFoot',
    'RightUpLeg',
    'RightLeg',
    'RightFoot',
  ];
  const outQuats = new Map<string, Float32Array>();
  for (const k of trackedKeys) {
    if (bonesByKey.has(k) && restWorld.has(k)) {
      outQuats.set(k, new Float32Array((segments + 1) * 4));
    }
  }
  const hipsPosArr = new Float32Array((segments + 1) * 3);
  const baseHipsPos = hipsRestPos ? hipsRestPos.clone() : hips.position.clone();

  const worldQMap = new Map<string, THREE.Quaternion>();
  const parentInvQ = new THREE.Quaternion();
  const localQ = new THREE.Quaternion();
  const deltaQ = new THREE.Quaternion();
  const yawQ = new THREE.Quaternion();
  const pitchQ = new THREE.Quaternion();
  const tmpRArm = new THREE.Vector3();
  const tmpRFore = new THREE.Vector3();
  const tmpRHand = new THREE.Vector3();
  const tmpLArm = new THREE.Vector3();
  const tmpLFore = new THREE.Vector3();
  const tmpLHand = new THREE.Vector3();
  const tmpLUpLeg = new THREE.Vector3();
  const tmpLLeg = new THREE.Vector3();
  const tmpLFoot = new THREE.Vector3();
  const tmpRUpLeg = new THREE.Vector3();
  const tmpRLeg = new THREE.Vector3();
  const tmpRFoot = new THREE.Vector3();

  for (let fi = 0; fi <= segments; fi++) {
    const u = fi / segments;
    times[fi] = u * duration;

    let k0 = keys[0];
    let k1 = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) {
      if (u >= keys[i].t && u <= keys[i + 1].t) {
        k0 = keys[i];
        k1 = keys[i + 1];
        break;
      }
    }
    const span = Math.max(1e-4, k1.t - k0.t);
    const lt = Math.max(0, Math.min(1, (u - k0.t) / span));
    const st = lt * lt * (3 - 2 * lt);

    tmpRArm.copy(k0.rArm).lerp(k1.rArm, st).normalize();
    tmpRFore.copy(k0.rFore).lerp(k1.rFore, st).normalize();
    tmpRHand.copy(k0.rHand).lerp(k1.rHand, st).normalize();
    tmpLArm.copy(k0.lArm).lerp(k1.lArm, st).normalize();
    tmpLFore.copy(k0.lFore).lerp(k1.lFore, st).normalize();
    tmpLHand.copy(k0.lHand).lerp(k1.lHand, st).normalize();
    const yaw = k0.yaw + (k1.yaw - k0.yaw) * st;
    const lean = k0.lean + (k1.lean - k0.lean) * st;
    const lunge = k0.lunge + (k1.lunge - k0.lunge) * st;
    const crouch = k0.crouch + (k1.crouch - k0.crouch) * st;

    tmpLUpLeg.copy(baseLUpLeg).lerp(deepLUpLeg, crouch).normalize();
    tmpLLeg.copy(baseLLeg).lerp(deepLLeg, crouch).normalize();
    tmpLFoot.copy(baseLFoot).lerp(deepLFoot, crouch).normalize();
    tmpRUpLeg.copy(baseRUpLeg).lerp(deepRUpLeg, crouch).normalize();
    tmpRLeg.copy(baseRLeg).lerp(deepRLeg, crouch).normalize();
    tmpRFoot.copy(baseRFoot).lerp(deepRFoot, crouch).normalize();

    const lSpanY = Math.abs(tmpLUpLeg.y) * lThighLen + Math.abs(tmpLLeg.y) * lShinLen;
    const rSpanY = Math.abs(tmpRUpLeg.y) * rThighLen + Math.abs(tmpRLeg.y) * rShinLen;
    const groundDrop = Math.max(0.018, Math.min(0.15, baseLegVert - Math.min(lSpanY, rSpanY)));

    hipsPosArr[fi * 3 + 0] = baseHipsPos.x + forward.x * lunge;
    hipsPosArr[fi * 3 + 1] = baseHipsPos.y - groundDrop;
    hipsPosArr[fi * 3 + 2] = baseHipsPos.z + forward.z * lunge;

    const pelvisYaw = yaw * 0.4;
    const torsoYaw = yaw * 0.6;
    const totalUpperYaw = pelvisYaw + torsoYaw;

    worldQMap.clear();
    for (const { key, parentKey } of order) {
      const baseW = restWorld.get(key);
      if (!baseW) continue;
      const wQ = baseW.clone();

      if (key === 'Hips') {
        yawQ.setFromAxisAngle(up, pelvisYaw);
        wQ.premultiply(yawQ);
      } else if (key === 'Spine') {
        pitchQ.setFromAxisAngle(right, -lean * 0.38);
        yawQ.setFromAxisAngle(up, pelvisYaw + torsoYaw * 0.35);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Spine1') {
        pitchQ.setFromAxisAngle(right, -lean * 0.72);
        yawQ.setFromAxisAngle(up, pelvisYaw + torsoYaw * 0.7);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Spine2') {
        pitchQ.setFromAxisAngle(right, -lean * 1.0);
        yawQ.setFromAxisAngle(up, totalUpperYaw);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Neck') {
        pitchQ.setFromAxisAngle(right, -lean * 0.3);
        yawQ.setFromAxisAngle(up, totalUpperYaw * 0.25);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Head') {
        yawQ.setFromAxisAngle(up, totalUpperYaw * 0.06);
        wQ.premultiply(yawQ);
      } else if (key === 'RightShoulder') {
        yawQ.setFromAxisAngle(up, Math.max(-0.24, Math.min(0.28, yaw * 0.5)));
        wQ.premultiply(yawQ);
      } else if (key === 'LeftShoulder') {
        yawQ.setFromAxisAngle(up, Math.max(-0.28, Math.min(0.24, yaw * 0.5)));
        wQ.premultiply(yawQ);
      } else if (key === 'RightArm' && restSegDirs.has('RightArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightArm')!, tmpRArm);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightForeArm' && restSegDirs.has('RightForeArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightForeArm')!, tmpRFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightHand' && restSegDirs.has('RightHand')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightHand')!, tmpRHand);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftArm' && restSegDirs.has('LeftArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftArm')!, tmpLArm);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftForeArm' && restSegDirs.has('LeftForeArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftForeArm')!, tmpLFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftHand' && restSegDirs.has('LeftHand')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftHand')!, tmpLHand);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftUpLeg' && restSegDirs.has('LeftUpLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftUpLeg')!, tmpLUpLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftLeg' && restSegDirs.has('LeftLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftLeg')!, tmpLLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftFoot' && restSegDirs.has('LeftFoot')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftFoot')!, tmpLFoot);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightUpLeg' && restSegDirs.has('RightUpLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightUpLeg')!, tmpRUpLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightLeg' && restSegDirs.has('RightLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightLeg')!, tmpRLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightFoot' && restSegDirs.has('RightFoot')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightFoot')!, tmpRFoot);
        wQ.premultiply(deltaQ);
      } else if (parentKey && worldQMap.has(parentKey)) {
        const parentBaseW = restWorld.get(parentKey);
        if (parentBaseW) {
          parentInvQ.copy(parentBaseW).invert();
          localQ.copy(parentInvQ).multiply(baseW);
          wQ.copy(worldQMap.get(parentKey)!).multiply(localQ);
        }
      }

      worldQMap.set(key, wQ);

      const arr = outQuats.get(key);
      if (arr) {
        if (parentKey && worldQMap.has(parentKey)) {
          parentInvQ.copy(worldQMap.get(parentKey)!).invert();
          localQ.copy(parentInvQ).multiply(wQ);
        } else {
          localQ.copy(wQ);
        }
        localQ.normalize();
        if (fi > 0) {
          const px = arr[(fi - 1) * 4 + 0];
          const py = arr[(fi - 1) * 4 + 1];
          const pz = arr[(fi - 1) * 4 + 2];
          const pw = arr[(fi - 1) * 4 + 3];
          if (px * localQ.x + py * localQ.y + pz * localQ.z + pw * localQ.w < 0) {
            localQ.set(-localQ.x, -localQ.y, -localQ.z, -localQ.w);
          }
        }
        arr[fi * 4 + 0] = localQ.x;
        arr[fi * 4 + 1] = localQ.y;
        arr[fi * 4 + 2] = localQ.z;
        arr[fi * 4 + 3] = localQ.w;
      }
    }
  }

  const tracks: THREE.KeyframeTrack[] = [];
  tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, hipsPosArr));
  for (const [k, arr] of outQuats.entries()) {
    const b = bonesByKey.get(k);
    if (!b) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, arr));
  }

  return new THREE.AnimationClip('bruna_knife_stab', duration, tracks);
}

/**
 * Postura de guarda/idle assassina da Bruna com adagas duplas (Videos 1, 2 e 4):
 * - Base baixa escalonada (pé esquerdo à frente, direito atrás em alerta)
 * - Adaga direita alta protegendo a linha central pronta para aparar ou estocar
 * - Adaga esquerda recolhida baixa-lateral pronta para o bote / corte em X
 * - Respiração fluida nos ombros/quadril e olhar travado à frente.
 */
function bakeBrunaAssassinIdleClip(targetModel: THREE.Object3D): THREE.AnimationClip | null {
  const basis = extractMixamoBindBasis(targetModel);
  if (!basis) return null;
  const {
    hips,
    restWorld,
    bonesByKey,
    hipsRestPos,
    up,
    right,
    restSegDirs,
    lThighLen,
    lShinLen,
    rThighLen,
    rShinLen,
    baseLegVert,
    order,
    dirVec,
  } = basis;

  const duration = 1.65;
  const segments = 20;
  const times = new Float32Array(segments + 1);

  const trackedKeys = [
    'Hips',
    'Spine',
    'Spine1',
    'Spine2',
    'Neck',
    'Head',
    'LeftArm',
    'LeftForeArm',
    'LeftHand',
    'RightArm',
    'RightForeArm',
    'RightHand',
    'LeftUpLeg',
    'LeftLeg',
    'LeftFoot',
    'RightUpLeg',
    'RightLeg',
    'RightFoot',
  ];
  const outQuats = new Map<string, Float32Array>();
  for (const k of trackedKeys) {
    if (bonesByKey.has(k) && restWorld.has(k)) {
      outQuats.set(k, new Float32Array((segments + 1) * 4));
    }
  }
  const hipsPosArr = new Float32Array((segments + 1) * 3);
  const baseHipsPos = hipsRestPos ? hipsRestPos.clone() : hips.position.clone();

  const lUpLeg = dirVec(-0.1, -0.95, 0.28);
  const lLeg = dirVec(-0.04, -0.99, -0.05);
  const lFoot = dirVec(-0.06, -0.2, 0.98);
  const rUpLeg = dirVec(0.1, -0.95, -0.24);
  const rLeg = dirVec(0.04, -0.93, -0.34);
  const rFoot = dirVec(0.05, -0.28, 0.96);

  const worldQMap = new Map<string, THREE.Quaternion>();
  const parentInvQ = new THREE.Quaternion();
  const localQ = new THREE.Quaternion();
  const deltaQ = new THREE.Quaternion();
  const yawQ = new THREE.Quaternion();
  const pitchQ = new THREE.Quaternion();

  const rArm = new THREE.Vector3();
  const rFore = new THREE.Vector3();
  const lArm = new THREE.Vector3();
  const lFore = new THREE.Vector3();

  const lSpanY = Math.abs(lUpLeg.y) * lThighLen + Math.abs(lLeg.y) * lShinLen;
  const rSpanY = Math.abs(rUpLeg.y) * rThighLen + Math.abs(rLeg.y) * rShinLen;
  const baseGroundDrop = Math.max(0.012, Math.min(0.065, baseLegVert - Math.min(lSpanY, rSpanY)));

  for (let fi = 0; fi <= segments; fi++) {
    const u = fi / segments;
    times[fi] = u * duration;
    const breath = Math.sin(u * Math.PI * 2);
    const sway = Math.cos(u * Math.PI * 2);

    hipsPosArr[fi * 3 + 0] = baseHipsPos.x + right.x * sway * 0.005;
    hipsPosArr[fi * 3 + 1] = baseHipsPos.y - baseGroundDrop + breath * 0.005;
    hipsPosArr[fi * 3 + 2] = baseHipsPos.z;

    // Guarda limpa e simétrica com ambas adagas apontadas à frente
    rArm.set(0, 0, 0)
      .addScaledVector(right, 0.28 + sway * 0.02)
      .addScaledVector(up, -0.58 + breath * 0.04)
      .addScaledVector(basis.forward, 0.76)
      .normalize();
    rFore.set(0, 0, 0)
      .addScaledVector(right, -0.14)
      .addScaledVector(up, 0.22 + breath * 0.04)
      .addScaledVector(basis.forward, 0.96)
      .normalize();
    lArm.set(0, 0, 0)
      .addScaledVector(right, -0.28 - sway * 0.02)
      .addScaledVector(up, -0.6 + breath * 0.04)
      .addScaledVector(basis.forward, 0.74)
      .normalize();
    lFore.set(0, 0, 0)
      .addScaledVector(right, 0.14)
      .addScaledVector(up, 0.2 + breath * 0.04)
      .addScaledVector(basis.forward, 0.96)
      .normalize();

    const pelvisYaw = -0.08 + sway * 0.03;
    const torsoYaw = -0.05 + breath * 0.02;
    const totalUpperYaw = pelvisYaw + torsoYaw;
    const lean = 0.12 + breath * 0.015;

    worldQMap.clear();
    for (const { key, parentKey } of order) {
      const baseW = restWorld.get(key);
      if (!baseW) continue;
      const wQ = baseW.clone();

      if (key === 'Hips') {
        yawQ.setFromAxisAngle(up, pelvisYaw);
        wQ.premultiply(yawQ);
      } else if (key === 'Spine') {
        pitchQ.setFromAxisAngle(right, -lean * 0.4);
        yawQ.setFromAxisAngle(up, pelvisYaw + torsoYaw * 0.35);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Spine1') {
        pitchQ.setFromAxisAngle(right, -lean * 0.74);
        yawQ.setFromAxisAngle(up, pelvisYaw + torsoYaw * 0.7);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Spine2') {
        pitchQ.setFromAxisAngle(right, -lean * 1.0);
        yawQ.setFromAxisAngle(up, totalUpperYaw);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Neck') {
        pitchQ.setFromAxisAngle(right, -lean * 0.32);
        yawQ.setFromAxisAngle(up, totalUpperYaw * 0.28);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Head') {
        yawQ.setFromAxisAngle(up, totalUpperYaw * 0.06);
        wQ.premultiply(yawQ);
      } else if (key === 'RightArm' && restSegDirs.has('RightArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightArm')!, rArm);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightForeArm' && restSegDirs.has('RightForeArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightForeArm')!, rFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightHand' && restSegDirs.has('RightHand')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightHand')!, rFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftArm' && restSegDirs.has('LeftArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftArm')!, lArm);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftForeArm' && restSegDirs.has('LeftForeArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftForeArm')!, lFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftHand' && restSegDirs.has('LeftHand')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftHand')!, lFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftUpLeg' && restSegDirs.has('LeftUpLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftUpLeg')!, lUpLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftLeg' && restSegDirs.has('LeftLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftLeg')!, lLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftFoot' && restSegDirs.has('LeftFoot')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftFoot')!, lFoot);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightUpLeg' && restSegDirs.has('RightUpLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightUpLeg')!, rUpLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightLeg' && restSegDirs.has('RightLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightLeg')!, rLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightFoot' && restSegDirs.has('RightFoot')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightFoot')!, rFoot);
        wQ.premultiply(deltaQ);
      } else if (parentKey && worldQMap.has(parentKey)) {
        const parentBaseW = restWorld.get(parentKey);
        if (parentBaseW) {
          parentInvQ.copy(parentBaseW).invert();
          localQ.copy(parentInvQ).multiply(baseW);
          wQ.copy(worldQMap.get(parentKey)!).multiply(localQ);
        }
      }

      worldQMap.set(key, wQ);

      const arr = outQuats.get(key);
      if (arr) {
        if (parentKey && worldQMap.has(parentKey)) {
          parentInvQ.copy(worldQMap.get(parentKey)!).invert();
          localQ.copy(parentInvQ).multiply(wQ);
        } else {
          localQ.copy(wQ);
        }
        localQ.normalize();
        if (fi > 0) {
          const px = arr[(fi - 1) * 4 + 0];
          const py = arr[(fi - 1) * 4 + 1];
          const pz = arr[(fi - 1) * 4 + 2];
          const pw = arr[(fi - 1) * 4 + 3];
          if (px * localQ.x + py * localQ.y + pz * localQ.z + pw * localQ.w < 0) {
            localQ.set(-localQ.x, -localQ.y, -localQ.z, -localQ.w);
          }
        }
        arr[fi * 4 + 0] = localQ.x;
        arr[fi * 4 + 1] = localQ.y;
        arr[fi * 4 + 2] = localQ.z;
        arr[fi * 4 + 3] = localQ.w;
      }
    }
  }

  const tracks: THREE.KeyframeTrack[] = [];
  tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, hipsPosArr));
  for (const [k, arr] of outQuats.entries()) {
    const b = bonesByKey.get(k);
    if (!b) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, arr));
  }

  return new THREE.AnimationClip('bruna_assassin_idle', duration, tracks);
}

/**
 * Constrói uma animação completa e fluida de Ginga de Capoeira diretamente no esqueleto
 * Mixamo do Claudim usando a verdadeira bind-pose (boneInverses) e FK em world-space:
 * - Ciclo de 4 tempos (1.40s, loop contínuo):
 *   Paralela → Recuo direita (braço direito na guarda do rosto, esquerdo em contrapeso atrás)
 *   → Paralela → Recuo esquerda (braço esquerdo na guarda do rosto, direito em contrapeso atrás)
 * - Quadril desce com balanço elástico (dupla frequência) calculado pelos comprimentos reais
 *   das pernas para manter o pé da base firme no chão (sem afundar nem flutuar).
 * - Tronco inclinado levemente à frente com rotação pélvica e torácica natural;
 *   pescoço e cabeça contra-rotacionam para manter o olhar travado no oponente.
 */
function bakeClaudimGingaClip(targetModel: THREE.Object3D): THREE.AnimationClip | null {
  const { restWorld, bonesByKey, hipsRestPos } = captureMixamoRestPose(targetModel);
  const hips = bonesByKey.get('Hips');
  if (!hips) return null;

  targetModel.updateMatrixWorld(true);
  const rootWorldInv = new THREE.Matrix4().copy(targetModel.matrixWorld).invert();
  const bindPosByKey = new Map<string, THREE.Vector3>();
  const tmpBindM = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  // Posições de cada osso extraídas da verdadeira bind-pose (boneInverses)
  targetModel.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
    const bones = mesh.skeleton.bones;
    const inverses = mesh.skeleton.boneInverses;
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      const inv = inverses[i];
      if (!bone || !inv || !bone.name || !/^mixamorig/i.test(bone.name)) continue;
      const key = cleanBoneKey(bone.name);
      if (bindPosByKey.has(key)) continue;
      tmpBindM.copy(inv).invert();
      tmpBindM.premultiply(mesh.matrixWorld).premultiply(rootWorldInv);
      tmpBindM.decompose(tmpPos, tmpQuat, tmpScale);
      bindPosByKey.set(key, tmpPos.clone());
    }
  });

  const getBindPos = (key: string): THREE.Vector3 | null => bindPosByKey.get(key) || null;

  // Deriva eixos reais (direita, cima, frente) da bind-pose
  const up = new THREE.Vector3(0, 1, 0);
  const lSh = getBindPos('LeftArm') || getBindPos('LeftShoulder');
  const rSh = getBindPos('RightArm') || getBindPos('RightShoulder');
  const right = new THREE.Vector3(-1, 0, 0);
  if (lSh && rSh) {
    right.copy(rSh).sub(lSh);
    right.y = 0;
    if (right.lengthSq() > 1e-6) right.normalize();
  }
  const forward = new THREE.Vector3().crossVectors(up, right).normalize();
  const hipsBind = getBindPos('Hips');
  const lToeBind = getBindPos('LeftToeBase') || getBindPos('LeftFoot');
  const rToeBind = getBindPos('RightToeBase') || getBindPos('RightFoot');
  if (hipsBind && (lToeBind || rToeBind)) {
    const toeZ =
      lToeBind && rToeBind ? (lToeBind.z + rToeBind.z) * 0.5 : (lToeBind || rToeBind)!.z;
    const footDir = new THREE.Vector3(0, 0, toeZ - hipsBind.z);
    if (footDir.lengthSq() > 1e-6 && footDir.dot(forward) < 0) {
      forward.negate();
      right.negate();
    }
  }

  const measureSeg = (pKey: string, cKey: string): { dir: THREE.Vector3; len: number } | null => {
    const pa = getBindPos(pKey);
    const pb = getBindPos(cKey);
    if (!pa || !pb) return null;
    const v = pb.clone().sub(pa);
    const len = v.length();
    if (len < 1e-4) return null;
    return { dir: v.divideScalar(len), len };
  };

  const bonePairs: Record<string, string> = {
    Spine: 'Spine1',
    Spine1: 'Spine2',
    Spine2: 'Neck',
    LeftArm: 'LeftForeArm',
    LeftForeArm: 'LeftHand',
    LeftHand: 'LeftHandMiddle1',
    RightArm: 'RightForeArm',
    RightForeArm: 'RightHand',
    RightHand: 'RightHandMiddle1',
    LeftUpLeg: 'LeftLeg',
    LeftLeg: 'LeftFoot',
    LeftFoot: 'LeftToeBase',
    RightUpLeg: 'RightLeg',
    RightLeg: 'RightFoot',
    RightFoot: 'RightToeBase',
  };

  const restSegDirs = new Map<string, THREE.Vector3>();
  const restSegLens = new Map<string, number>();
  for (const [pKey, cKey] of Object.entries(bonePairs)) {
    const seg = measureSeg(pKey, cKey);
    if (seg) {
      restSegDirs.set(pKey, seg.dir);
      restSegLens.set(pKey, seg.len);
    }
  }
  if (!restSegDirs.has('LeftHand') && restSegDirs.has('LeftForeArm')) {
    restSegDirs.set('LeftHand', restSegDirs.get('LeftForeArm')!.clone());
  }
  if (!restSegDirs.has('RightHand') && restSegDirs.has('RightForeArm')) {
    restSegDirs.set('RightHand', restSegDirs.get('RightForeArm')!.clone());
  }

  // Comprimentos reais das pernas para ancorar o pé da frente perfeitamente no chão
  const lThighLen = restSegLens.get('LeftUpLeg') ?? 0.214;
  const lShinLen = restSegLens.get('LeftLeg') ?? 0.234;
  const rThighLen = restSegLens.get('RightUpLeg') ?? 0.214;
  const rShinLen = restSegLens.get('RightLeg') ?? 0.234;
  const lHipSocketBind = getBindPos('LeftUpLeg');
  const rHipSocketBind = getBindPos('RightUpLeg');
  const lFootBind = getBindPos('LeftFoot');
  const rFootBind = getBindPos('RightFoot');
  const baseLegVert = Math.max(
    0.35,
    lHipSocketBind && lFootBind
      ? lHipSocketBind.y - lFootBind.y
      : rHipSocketBind && rFootBind
        ? rHipSocketBind.y - rFootBind.y
        : 0.448
  );

  // Coleta hierarquia em ordem topológica (pai antes do filho)
  const order: Array<{ key: string; bone: THREE.Object3D; parentKey: string | null }> = [];
  const walk = (obj: THREE.Object3D, parentKey: string | null) => {
    let nextParent = parentKey;
    if (obj.name && /^mixamorig/i.test(obj.name)) {
      const k = cleanBoneKey(obj.name);
      if (bonesByKey.get(k) === obj) {
        order.push({ key: k, bone: obj, parentKey });
        nextParent = k;
      }
    }
    for (const c of obj.children) walk(c, nextParent);
  };
  walk(targetModel, null);

  const dirVec = (r: number, u: number, f: number): THREE.Vector3 =>
    new THREE.Vector3()
      .addScaledVector(right, r)
      .addScaledVector(up, u)
      .addScaledVector(forward, f)
      .normalize();

  // Poses-chave no referencial do personagem (right, up, forward)
  // --- PERNAS ---
  // Paralela: base aberta mais larga que os ombros, joelhos flexionados, postura baixa
  const pLUpLeg = dirVec(-0.34, -0.78, 0.52);
  const pLLeg = dirVec(-0.14, -0.97, -0.2);
  const pLFoot = dirVec(-0.14, -0.24, 0.96);

  const pRUpLeg = dirVec(0.34, -0.78, 0.52);
  const pRLeg = dirVec(0.14, -0.97, -0.2);
  const pRFoot = dirVec(0.14, -0.24, 0.96);

  // Recuo DIREITA (perna direita vai atrás, esquerda sustenta dobrada à frente)
  const rdLUpLeg = dirVec(-0.24, -0.72, 0.65);
  const rdLLeg = dirVec(-0.08, -0.98, -0.18);
  const rdLFoot = dirVec(-0.08, -0.24, 0.97);

  const rdRUpLeg = dirVec(0.16, -0.87, -0.46);
  const rdRLeg = dirVec(0.1, -0.76, -0.64);
  const rdRFoot = dirVec(0.08, -0.58, 0.81); // ponta do pé firme no chão (calcanhar elevado)

  // Recuo ESQUERDA (espelho exato)
  const reRUpLeg = dirVec(0.24, -0.72, 0.65);
  const reRLeg = dirVec(0.08, -0.98, -0.18);
  const reRFoot = dirVec(0.08, -0.24, 0.97);

  const reLUpLeg = dirVec(-0.16, -0.87, -0.46);
  const reLLeg = dirVec(-0.1, -0.76, -0.64);
  const reLFoot = dirVec(-0.08, -0.58, 0.81);

  // --- BRAÇOS (regra de ouro da ginga: braço do MESMO lado da perna que vai atrás protege o rosto!) ---
  // Guarda protegendo queixo/rosto (cotovelo projetado à frente e antebraço cruzando diagonalmente)
  const rArmGuard = dirVec(0.22, -0.24, 0.94);
  const rForeGuard = dirVec(-0.82, 0.52, 0.24);
  const lArmGuard = dirVec(-0.22, -0.24, 0.94);
  const lForeGuard = dirVec(0.82, 0.52, 0.24);

  // Braço oposto em contrapeso (varre baixo e para trás fora do quadril)
  const rArmTrail = dirVec(0.68, -0.58, -0.45);
  const rForeTrail = dirVec(0.62, -0.28, -0.73);
  const lArmTrail = dirVec(-0.68, -0.58, -0.45);
  const lForeTrail = dirVec(-0.62, -0.28, -0.73);

  // Passagem central na paralela (braços fluem à frente do tórax, sem jamais atravessar o corpo)
  const rArmMid = dirVec(0.42, -0.5, 0.75);
  const rForeMid = dirVec(-0.48, 0.32, 0.82);
  const lArmMid = dirVec(-0.42, -0.5, 0.75);
  const lForeMid = dirVec(0.48, 0.32, 0.82);

  // 1 ciclo completo de ginga (paralela → trás-dir → paralela → trás-esq → paralela) em 1.40s
  const duration = 1.4;
  const segments = 24;
  const times = new Float32Array(segments + 1);

  const trackedKeys = [
    'Hips',
    'Spine',
    'Spine1',
    'Spine2',
    'Neck',
    'Head',
    'LeftShoulder',
    'LeftArm',
    'LeftForeArm',
    'LeftHand',
    'RightShoulder',
    'RightArm',
    'RightForeArm',
    'RightHand',
    'LeftUpLeg',
    'LeftLeg',
    'LeftFoot',
    'RightUpLeg',
    'RightLeg',
    'RightFoot',
  ];

  const outQuats = new Map<string, Float32Array>();
  for (const k of trackedKeys) {
    if (bonesByKey.has(k) && restWorld.has(k)) {
      outQuats.set(k, new Float32Array((segments + 1) * 4));
    }
  }
  const hipsPosArr = new Float32Array((segments + 1) * 3);
  const baseHipsPos = hipsRestPos ? hipsRestPos.clone() : hips.position.clone();

  const worldQMap = new Map<string, THREE.Quaternion>();
  const parentInvQ = new THREE.Quaternion();
  const localQ = new THREE.Quaternion();
  const deltaQ = new THREE.Quaternion();
  const yawQ = new THREE.Quaternion();
  const pitchQ = new THREE.Quaternion();
  const rollQ = new THREE.Quaternion();

  const tmpLUpLeg = new THREE.Vector3();
  const tmpLLeg = new THREE.Vector3();
  const tmpLFoot = new THREE.Vector3();
  const tmpRUpLeg = new THREE.Vector3();
  const tmpRLeg = new THREE.Vector3();
  const tmpRFoot = new THREE.Vector3();
  const tmpLArm = new THREE.Vector3();
  const tmpLFore = new THREE.Vector3();
  const tmpRArm = new THREE.Vector3();
  const tmpRFore = new THREE.Vector3();

  // Interpola suavemente entre Paralela e Recuo (s = 0 em paralela, +1 recuo direita, -1 recuo esquerda)
  const blendPose = (
    out: THREE.Vector3,
    mid: THREE.Vector3,
    pos: THREE.Vector3,
    neg: THREE.Vector3,
    s: number
  ) => {
    const w = Math.abs(s);
    const smoothW = w * w * (3 - 2 * w);
    out.copy(mid).lerp(s >= 0 ? pos : neg, smoothW).normalize();
  };

  for (let fi = 0; fi <= segments; fi++) {
    const u = fi / segments;
    times[fi] = u * duration;
    const theta = u * Math.PI * 2;
    const s = Math.sin(theta); // +1 recuo direita, 0 paralela, -1 recuo esquerda
    const absS = Math.abs(s);
    const wSwing = absS * absS * (3 - 2 * absS);

    blendPose(tmpLUpLeg, pLUpLeg, rdLUpLeg, reLUpLeg, s);
    blendPose(tmpLLeg, pLLeg, rdLLeg, reLLeg, s);
    blendPose(tmpLFoot, pLFoot, rdLFoot, reLFoot, s);

    blendPose(tmpRUpLeg, pRUpLeg, rdRUpLeg, reRUpLeg, s);
    blendPose(tmpRLeg, pRLeg, rdRLeg, reRLeg, s);
    blendPose(tmpRFoot, pRFoot, rdRFoot, reRFoot, s);

    blendPose(tmpRArm, rArmMid, rArmGuard, rArmTrail, s);
    blendPose(tmpRFore, rForeMid, rForeGuard, rForeTrail, s);
    blendPose(tmpLArm, lArmMid, lArmTrail, lArmGuard, s);
    blendPose(tmpLFore, lForeMid, lForeTrail, lForeGuard, s);

    // Mantém o pé da base perfeitamente apoiado no chão (sem afundar nem flutuar!)
    const lLegSpanY = Math.abs(tmpLUpLeg.y) * lThighLen + Math.abs(tmpLLeg.y) * lShinLen;
    const rLegSpanY = Math.abs(tmpRUpLeg.y) * rThighLen + Math.abs(tmpRLeg.y) * rShinLen;
    const supportSpanY = Math.min(lLegSpanY, rLegSpanY);
    const groundDrop = Math.max(0.015, Math.min(0.11, baseLegVert - supportSpanY));
    const bounce = Math.cos(theta * 2) * 0.008; // balanço elástico duplo característico da ginga

    // Deslocamento lateral sutil do quadril na direção da perna da frente (base de apoio)
    const sideShift = -s * 0.022;
    const fwdShift = -0.01 + wSwing * 0.012;

    hipsPosArr[fi * 3 + 0] = baseHipsPos.x + right.x * sideShift + forward.x * fwdShift;
    hipsPosArr[fi * 3 + 1] = baseHipsPos.y - groundDrop + bounce;
    hipsPosArr[fi * 3 + 2] = baseHipsPos.z + right.z * sideShift + forward.z * fwdShift;

    // Rotação corporal da ginga em world-space (progressiva de baixo para cima):
    // quadril e tronco giram em direção à perna que recua; cabeça permanece nivelada mirando à frente.
    const pelvisYaw = s * -0.32; // ~18° no quadril
    const torsoYaw = s * -0.24; // +14° nos ombros (total ~32° de giro atlético no tronco)
    const totalUpperYaw = pelvisYaw + torsoYaw;
    const torsoLean = 0.28 + wSwing * 0.08; // inclinação frontal total (~16°–21°)
    const sideRoll = -s * 0.06;

    worldQMap.clear();
    for (const { key, parentKey } of order) {
      const baseW = restWorld.get(key);
      if (!baseW) continue;
      const wQ = baseW.clone();

      if (key === 'Hips') {
        yawQ.setFromAxisAngle(up, pelvisYaw);
        rollQ.setFromAxisAngle(forward, sideRoll * 0.5);
        wQ.premultiply(rollQ).premultiply(yawQ);
      } else if (key === 'Spine') {
        pitchQ.setFromAxisAngle(right, -torsoLean * 0.4);
        yawQ.setFromAxisAngle(up, pelvisYaw + torsoYaw * 0.35);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Spine1') {
        pitchQ.setFromAxisAngle(right, -torsoLean * 0.74);
        yawQ.setFromAxisAngle(up, pelvisYaw + torsoYaw * 0.7);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Spine2') {
        pitchQ.setFromAxisAngle(right, -torsoLean * 1.0);
        yawQ.setFromAxisAngle(up, totalUpperYaw);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Neck') {
        pitchQ.setFromAxisAngle(right, -torsoLean * 0.35);
        yawQ.setFromAxisAngle(up, totalUpperYaw * 0.28);
        wQ.premultiply(pitchQ).premultiply(yawQ);
      } else if (key === 'Head') {
        // Olhos nivelados e travados no adversário à frente durante toda a ginga
        yawQ.setFromAxisAngle(up, totalUpperYaw * 0.06);
        wQ.premultiply(yawQ);
      } else if (key === 'RightShoulder') {
        // Projeta levemente o ombro da guarda à frente para o antebraço fechar bem o queixo
        yawQ.setFromAxisAngle(up, s > 0 ? wSwing * 0.14 : -wSwing * 0.08);
        wQ.premultiply(yawQ);
      } else if (key === 'LeftShoulder') {
        yawQ.setFromAxisAngle(up, s < 0 ? -wSwing * 0.14 : wSwing * 0.08);
        wQ.premultiply(yawQ);
      } else if (key === 'RightArm' && restSegDirs.has('RightArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightArm')!, tmpRArm);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightForeArm' && restSegDirs.has('RightForeArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightForeArm')!, tmpRFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightHand' && restSegDirs.has('RightHand')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightHand')!, tmpRFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftArm' && restSegDirs.has('LeftArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftArm')!, tmpLArm);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftForeArm' && restSegDirs.has('LeftForeArm')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftForeArm')!, tmpLFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftHand' && restSegDirs.has('LeftHand')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftHand')!, tmpLFore);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftUpLeg' && restSegDirs.has('LeftUpLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftUpLeg')!, tmpLUpLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftLeg' && restSegDirs.has('LeftLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftLeg')!, tmpLLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'LeftFoot' && restSegDirs.has('LeftFoot')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('LeftFoot')!, tmpLFoot);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightUpLeg' && restSegDirs.has('RightUpLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightUpLeg')!, tmpRUpLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightLeg' && restSegDirs.has('RightLeg')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightLeg')!, tmpRLeg);
        wQ.premultiply(deltaQ);
      } else if (key === 'RightFoot' && restSegDirs.has('RightFoot')) {
        deltaQ.setFromUnitVectors(restSegDirs.get('RightFoot')!, tmpRFoot);
        wQ.premultiply(deltaQ);
      } else if (parentKey && worldQMap.has(parentKey)) {
        const parentBaseW = restWorld.get(parentKey);
        if (parentBaseW) {
          parentInvQ.copy(parentBaseW).invert();
          localQ.copy(parentInvQ).multiply(baseW);
          wQ.copy(worldQMap.get(parentKey)!).multiply(localQ);
        }
      }

      worldQMap.set(key, wQ);

      const arr = outQuats.get(key);
      if (arr) {
        if (parentKey && worldQMap.has(parentKey)) {
          parentInvQ.copy(worldQMap.get(parentKey)!).invert();
          localQ.copy(parentInvQ).multiply(wQ);
        } else {
          localQ.copy(wQ);
        }
        localQ.normalize();
        // Continuidade de quaternion para interpolação sempre pelo menor arco
        if (fi > 0) {
          const px = arr[(fi - 1) * 4 + 0];
          const py = arr[(fi - 1) * 4 + 1];
          const pz = arr[(fi - 1) * 4 + 2];
          const pw = arr[(fi - 1) * 4 + 3];
          if (px * localQ.x + py * localQ.y + pz * localQ.z + pw * localQ.w < 0) {
            localQ.set(-localQ.x, -localQ.y, -localQ.z, -localQ.w);
          }
        }
        arr[fi * 4 + 0] = localQ.x;
        arr[fi * 4 + 1] = localQ.y;
        arr[fi * 4 + 2] = localQ.z;
        arr[fi * 4 + 3] = localQ.w;
      }
    }
  }

  const tracks: THREE.KeyframeTrack[] = [];
  tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, hipsPosArr));
  for (const [k, arr] of outQuats.entries()) {
    const b = bonesByKey.get(k);
    if (!b) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, arr));
  }

  return new THREE.AnimationClip('claudim_ginga', duration, tracks);
}

/**
 * Retargeting exato por delta em world-space + alinhamento de direção de braços (A-pose).
 * Converte os clipes reais walk/run/fire do rig Mixamo do Platini para o esqueleto da Mirsileide
 * (police_officer_3d.glb), eliminando braços abertos em A-pose e trazendo mocap humano fluido.
 */
function retargetMixamoClipOntoTarget(
  pack: SharedLocomotionPack,
  clipName: string,
  targetModel: THREE.Object3D,
  restHipsY: number,
  restHipsX: number,
  restHipsZ: number
): THREE.AnimationClip | null {
  const srcClip = pack.clips.get(clipName.toLowerCase());
  if (!srcClip) return null;

  const { restWorld: dstRestWorld, bonesByKey: dstBones, armDirs: dstArmDirs, hipsRestPos: dstHipsRest } =
    captureMixamoRestPose(targetModel);
  const { bonesByKey: srcBones } = captureMixamoRestPose(pack.srcScene);
  const safeHipsX = dstHipsRest ? dstHipsRest.x : restHipsX;
  const safeHipsY = dstHipsRest ? dstHipsRest.y : restHipsY;
  const safeHipsZ = dstHipsRest ? dstHipsRest.z : restHipsZ;

  // Restaura o esqueleto fonte para a pose de repouso e avalia o clipe via tracks interpoladas
  const srcOrder: Array<{ key: string; bone: THREE.Object3D; parentKey: string | null }> = [];
  const collect = (obj: THREE.Object3D, parentKey: string | null) => {
    let nextParent = parentKey;
    if (obj.name && /^mixamorig/i.test(obj.name)) {
      const k = cleanBoneKey(obj.name);
      if (srcBones.get(k) === obj) {
        srcOrder.push({ key: k, bone: obj, parentKey });
        nextParent = k;
      }
    }
    for (const c of obj.children) collect(c, nextParent);
  };
  collect(pack.srcScene, null);

  const dstOrder: Array<{ key: string; bone: THREE.Object3D; parentKey: string | null }> = [];
  const collectDst = (obj: THREE.Object3D, parentKey: string | null) => {
    let nextParent = parentKey;
    if (obj.name && /^mixamorig/i.test(obj.name)) {
      const k = cleanBoneKey(obj.name);
      if (dstBones.get(k) === obj) {
        dstOrder.push({ key: k, bone: obj, parentKey });
        nextParent = k;
      }
    }
    for (const c of obj.children) collectDst(c, nextParent);
  };
  collectDst(targetModel, null);

  // Calcula correção de A-pose nos braços e antebraços (alinha o repouso da Mirsileide ao ângulo do Platini)
  const armAlign = new Map<string, THREE.Quaternion>();
  for (const armKey of ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm']) {
    const sDir = pack.srcArmDirs.get(armKey);
    const dDir = dstArmDirs.get(armKey);
    if (sDir && dDir) {
      armAlign.set(armKey, new THREE.Quaternion().setFromUnitVectors(dDir, sDir));
    }
  }

  // Mapa de interpoladores de quatérnios da fonte por boneKey
  const quatTracks = new Map<string, THREE.Interpolant>();
  let refTimes: Float32Array | null = null;
  let hipsPosTrack: THREE.Interpolant | null = null;
  for (const track of srcClip.tracks) {
    if (track.name.endsWith('.quaternion')) {
      const rawNode = track.name.slice(0, -'.quaternion'.length);
      const key = cleanBoneKey(rawNode);
      if (srcBones.has(key)) {
        const interp = new THREE.QuaternionLinearInterpolant(
          track.times,
          track.values,
          4,
          new Float32Array(4)
        );
        quatTracks.set(key, interp);
        if (!refTimes || track.times.length > refTimes.length) {
          refTimes = track.times as Float32Array;
        }
      }
    } else if (/Hips\.position$/i.test(track.name)) {
      hipsPosTrack = new THREE.LinearInterpolant(
        track.times,
        track.values,
        3,
        new Float32Array(3)
      );
    }
  }
  if (!refTimes || refTimes.length === 0) return null;

  const times = new Float32Array(refTimes);
  const frameCount = times.length;

  // Pré-aloca arrays de saída para cada osso compatível do alvo
  const outQuats = new Map<string, Float32Array>();
  for (const { key } of dstOrder) {
    if (pack.srcRestWorld.has(key) && dstRestWorld.has(key)) {
      outQuats.set(key, new Float32Array(frameCount * 4));
    }
  }
  const outHipsPos = new Float32Array(frameCount * 3);
  const hipsBaseSrcY = pack.srcScene.getObjectByName('mixamorig:Hips')?.position.y ||
    srcBones.get('Hips')?.position.y || 0.52;

  const srcWorldNow = new Map<string, THREE.Quaternion>();
  const dstWorldNow = new Map<string, THREE.Quaternion>();
  const tmpLocal = new THREE.Quaternion();
  const tmpDelta = new THREE.Quaternion();
  const tmpTargetW = new THREE.Quaternion();
  const tmpInv = new THREE.Quaternion();
  const prevQ = new Map<string, THREE.Quaternion>();

  for (let f = 0; f < frameCount; f++) {
    const t = times[f];

    // 1. Avalia a orientação world-space do esqueleto fonte no instante t
    srcWorldNow.clear();
    for (const { key, parentKey } of srcOrder) {
      const interp = quatTracks.get(key);
      if (interp) {
        const v = interp.evaluate(t);
        tmpLocal.set(v[0], v[1], v[2], v[3]).normalize();
      } else {
        const rl = pack.srcRestLocal.get(key);
        if (rl) tmpLocal.copy(rl);
        else tmpLocal.identity();
      }
      const pW = parentKey ? srcWorldNow.get(parentKey) : null;
      const wQ = new THREE.Quaternion();
      if (pW) wQ.copy(pW).multiply(tmpLocal);
      else wQ.copy(tmpLocal);
      srcWorldNow.set(key, wQ);
    }

    // 2. Transfere cada osso usando delta world-space + correção de A-pose nos braços
    dstWorldNow.clear();
    for (const { key, parentKey } of dstOrder) {
      const arr = outQuats.get(key);
      const sW = srcWorldNow.get(key);
      const sRW = pack.srcRestWorld.get(key);
      const dRW = dstRestWorld.get(key);
      if (!arr || !sW || !sRW || !dRW) continue;

      if (key === 'RightHand' || key === 'LeftHand') {
        // Mãos herdam exatamente a orientação world-space do Platini para que besta/pistola
        // apontem 100% reto na mesma direção da referência (zero torção de punho!).
        tmpTargetW.copy(sW).normalize();
      } else {
        tmpInv.copy(sRW).invert();
        tmpDelta.copy(sW).multiply(tmpInv);
        tmpTargetW.copy(tmpDelta);
        const align = armAlign.get(key);
        if (align) {
          tmpTargetW.multiply(align);
        }
        tmpTargetW.multiply(dRW).normalize();
      }
      dstWorldNow.set(key, tmpTargetW.clone());

      const pDW = parentKey ? dstWorldNow.get(parentKey) : null;
      if (pDW) {
        tmpInv.copy(pDW).invert();
        tmpLocal.copy(tmpInv).multiply(tmpTargetW).normalize();
      } else {
        tmpLocal.copy(tmpTargetW);
      }

      // Garante continuidade de sinal do quatérnio para evitar giros de 360° entre quadros
      const pq = prevQ.get(key);
      if (pq && pq.dot(tmpLocal) < 0) {
        tmpLocal.set(-tmpLocal.x, -tmpLocal.y, -tmpLocal.z, -tmpLocal.w);
      }
      if (pq) pq.copy(tmpLocal);
      else prevQ.set(key, tmpLocal.clone());

      const o = f * 4;
      arr[o] = tmpLocal.x;
      arr[o + 1] = tmpLocal.y;
      arr[o + 2] = tmpLocal.z;
      arr[o + 3] = tmpLocal.w;
    }

    // 3. Mantém X/Z travados no centro (sem fugir do quadrante) e preserva o balanço vertical Y proporcional
    const po = f * 3;
    outHipsPos[po] = safeHipsX;
    if (hipsPosTrack) {
      const hv = hipsPosTrack.evaluate(t);
      const yDelta = hv[1] - hipsBaseSrcY;
      outHipsPos[po + 1] = safeHipsY + yDelta * 0.9;
    } else {
      outHipsPos[po + 1] = safeHipsY;
    }
    outHipsPos[po + 2] = safeHipsZ;
  }

  const tracks: THREE.KeyframeTrack[] = [];
  for (const [key, arr] of outQuats.entries()) {
    const bone = dstBones.get(key);
    if (!bone) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, arr));
  }
  const hipsBone = dstBones.get('Hips');
  if (hipsBone) {
    tracks.push(new THREE.VectorKeyframeTrack(`${hipsBone.name}.position`, times, outHipsPos));
  }
  return new THREE.AnimationClip(`retargeted_${clipName}`, srcClip.duration, tracks);
}

/**
 * Constrói uma pistola tática policial 3D (com ferrolho metálico, empunhadura, trilho criogênico ciano e flash de tiro)
 * orientada no espaço do personagem: cano apontando em -Y (que vira +Z ao estender o braço) e mira em +Z (+Y ao estender!).
 */
function buildTacticalPistol(): { group: THREE.Group; muzzleFlash: THREE.Group } {
  const gun = new THREE.Group();

  const slideMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.85,
    roughness: 0.25,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.15,
    roughness: 0.72,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.92,
    roughness: 0.18,
  });
  const cryoMat = new THREE.MeshStandardMaterial({
    color: '#67e8f9',
    emissive: '#06b6d4',
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // Dimensões em espaço local do modelo (~0.98 altura total -> 0.17 = pistola tática nítida e proporcional!)
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.165), slideMat);
  slide.position.set(0, 0.016, 0.068);
  gun.add(slide);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.135), gripMat);
  frame.position.set(0, -0.008, 0.056);
  gun.add(frame);

  // Friso criogênico ciano lateral (identidade visual da Mih)
  const cryoStrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.008, 0.105), cryoMat);
  cryoStrip.position.set(0, 0.004, 0.062);
  gun.add(cryoStrip);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.014, 0.155);
  gun.add(barrel);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.095, 0.042), gripMat);
  grip.position.set(0, -0.048, -0.006);
  grip.rotation.x = -0.22;
  gun.add(grip);

  // Flash de disparo 3D na ponta do cano
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(0, 0.014, 0.195);
  const flashMat = new THREE.MeshBasicMaterial({
    color: '#fef08a',
    transparent: true,
    opacity: 0.95,
  });
  const flashCore = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), flashMat);
  const flashSpikesMat = new THREE.MeshBasicMaterial({
    color: '#67e8f9',
    transparent: true,
    opacity: 0.85,
  });
  const spike1 = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.11, 6), flashSpikesMat);
  spike1.rotation.x = Math.PI / 2;
  spike1.position.z = 0.045;
  const spike2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.018), flashMat);
  const spike3 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.11, 0.018), flashMat);
  muzzleFlash.add(flashCore, spike1, spike2, spike3);
  muzzleFlash.visible = false;
  gun.add(muzzleFlash);

  return { group: gun, muzzleFlash };
}

const OFFSCREEN_SIZE = 384;
const BASE_CAMERA_Z = 5.5;
const CAMERA_Z = 8.4;
const CAMERA_Y = 1.28;
const CAMERA_LOOK_Y = 0.96;
const CAMERA_FOV = 33;
let feetYRatio = 0.7904;
const _boxSize = new THREE.Vector3();
const _boxCenter = new THREE.Vector3();
const _projVec = new THREE.Vector3();

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let envTex: THREE.Texture | null = null;
let loader: GLTFLoader | null = null;
let isSoftwareGl = false;
let initFailed = false;
let subscribed = false;

let bindingsMap: HeroGlbBindingsMap = {};
const rigs = new Map<string, LoadedHeroRig>();
const loadingModelByHero = new Map<string, string>();
const failedModelByHero = new Map<string, string>();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      const m = mat as THREE.MeshStandardMaterial & Record<string, unknown>;
      const texKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'];
      for (const k of texKeys) {
        const val = m[k];
        if (val && typeof (val as THREE.Texture).dispose === 'function') {
          (val as THREE.Texture).dispose();
        }
      }
      mat.dispose();
    }
  });
}

function ensureEngine(): boolean {
  if (initFailed) return false;
  if (!subscribed) {
    subscribed = true;
    bindingsMap = getHeroGlbBindings();
    subscribeHeroGlbBindings((next) => {
      bindingsMap = next;
      syncRigsWithBindings();
    });
  }
  if (renderer && scene && camera && loader) return true;

  try {
    isSoftwareGl = detectSoftwareGl();
    const glCanvas = document.createElement('canvas');
    glCanvas.width = OFFSCREEN_SIZE;
    glCanvas.height = OFFSCREEN_SIZE;

    glCanvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
    });

    renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'default',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.setPixelRatio(1);
    renderer.setSize(OFFSCREEN_SIZE, OFFSCREEN_SIZE, false);
    renderer.setClearColor(0x000000, 0);

    scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Iluminação 3 pontos neutra calibrada para preservar o tom de pele original (sem estouro nem tom arroxeado)
    const hemi = new THREE.HemisphereLight('#f8fafc', '#857061', 1.32);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fffaf2', 1.85);
    keyLight.position.set(3.2, 5.0, 4.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#f1f5f9', 0.55);
    rimLight.position.set(-3.2, 2.8, -3.5);
    scene.add(rimLight);

    // Câmera ampla (quadrante 5.0×5.0) calibrada para nunca cortar mergulhos, saltos, chicote, chutes ou rifle!
    camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 40);
    camera.position.set(0, CAMERA_Y, CAMERA_Z);
    camera.lookAt(0, CAMERA_LOOK_Y, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    _projVec.set(0, 0, 0).project(camera);
    feetYRatio = (1 - _projVec.y) * 0.5;

    loader = new GLTFLoader();
    return true;
  } catch (err) {
    console.error('Falha ao iniciar renderizador 3D em arena:', err);
    initFailed = true;
    return false;
  }
}

function pickAction(
  mixer: THREE.AnimationMixer,
  clips: THREE.AnimationClip[],
  patterns: RegExp[],
  fallback?: THREE.AnimationClip
): THREE.AnimationAction | null {
  for (const pat of patterns) {
    const found = clips.find((c) => pat.test(c.name));
    if (found) return mixer.clipAction(found);
  }
  return fallback ? mixer.clipAction(fallback) : null;
}

function findRightHandBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found || !obj.name) return;
    const clean = obj.name.replace(/^mixamorig:/i, '').replace(/^mixamorig/i, '');
    if (clean === 'RightHand') {
      found = obj;
    }
  });
  return found;
}

function findHipsBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found || !obj.name) return;
    const clean = obj.name.replace(/^mixamorig:/i, '').replace(/^mixamorig/i, '');
    if (clean === 'Hips') {
      found = obj;
    }
  });
  return found;
}

/**
 * Fixa o deslocamento horizontal (X/Z) do osso Hips nos clipes Mixamo no ponto central de repouso,
 * preservando 100% da altura Y (pulos, mergulhos, quedas e balanço de corrida).
 * Assim o personagem nunca foge para fora do quadrante 3D — quem move ele na arena é a física do jogo!
 */
function stripHorizontalRootMotion(
  clip: THREE.AnimationClip,
  restX: number,
  restZ: number,
  lockY?: number
): THREE.AnimationClip {
  const cloned = clip.clone();
  for (const track of cloned.tracks) {
    if (!/(^|[.:])(?:mixamorig:?)?Hips\.position$/i.test(track.name)) continue;
    const values = track.values;
    for (let i = 0; i + 2 < values.length; i += 3) {
      values[i] = restX;
      if (typeof lockY === 'number') {
        values[i + 1] = lockY;
      }
      values[i + 2] = restZ;
    }
  }
  return cloned;
}

function createWeaponMuzzleFlash(colorHex: string, coreHex: string, size: number): THREE.Group {
  const flash = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial({
    color: coreHex,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(size * 0.45, 8, 8), coreMat);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(size * 0.34, size * 1.9, 6), glowMat);
  cone.rotation.z = -Math.PI / 2;
  cone.position.x = size * 0.72;
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(size * 0.14, size * 1.5, size * 0.14), coreMat);
  const crossZ = new THREE.Mesh(new THREE.BoxGeometry(size * 0.14, size * 0.14, size * 1.5), glowMat);
  flash.add(core, cone, crossV, crossZ);
  flash.visible = false;
  return flash;
}

interface WeaponAttachConfig {
  modelUrl: string;
  texUrl?: string;
  scale: number;
  gripOffset: [number, number, number];
  palmPos: [number, number, number];
  muzzlePos: [number, number, number];
  flashColor: string;
  flashCore: string;
  flashSize: number;
  flipBarrelX?: boolean;
  initialVisible: boolean;
  isStillValid: () => boolean;
  onReady: (holder: THREE.Group, flash: THREE.Group) => void;
}

function attachGlbWeaponToRightHand(handBone: THREE.Object3D, cfg: WeaponAttachConfig): void {
  if (!loader) return;
  const holder = new THREE.Group();
  holder.name = 'AttachedHeroWeapon';
  holder.quaternion.copy(WEAPON_TO_RIGHT_HAND_QUAT);
  holder.position.set(cfg.palmPos[0], cfg.palmPos[1], cfg.palmPos[2]);
  holder.visible = cfg.initialVisible;

  const muzzleFlash = createWeaponMuzzleFlash(cfg.flashColor, cfg.flashCore, cfg.flashSize);
  muzzleFlash.position.set(cfg.muzzlePos[0], cfg.muzzlePos[1], cfg.muzzlePos[2]);
  holder.add(muzzleFlash);
  handBone.add(holder);

  fetch(cfg.modelUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((buf) => {
      if (!loader || !cfg.isStillValid()) return;
      loader.parse(
        buf,
        '',
        (gltf) => {
          if (!cfg.isStillValid()) {
            disposeObject3D(gltf.scene);
            return;
          }
          const weapon = gltf.scene;
          weapon.name = 'AttachedHeroWeapon';
          weapon.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.name = 'AttachedHeroWeapon';
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const mat of mats) {
                if (mat && 'envMapIntensity' in mat) {
                  (mat as THREE.MeshStandardMaterial).envMapIntensity = 0.65;
                }
              }
            }
          });
          weapon.scale.setScalar(cfg.scale);
          if (cfg.flipBarrelX) {
            weapon.rotation.y = Math.PI;
            weapon.position.set(
              cfg.gripOffset[0] * cfg.scale,
              -cfg.gripOffset[1] * cfg.scale,
              cfg.gripOffset[2] * cfg.scale
            );
          } else {
            weapon.position.set(
              -cfg.gripOffset[0] * cfg.scale,
              -cfg.gripOffset[1] * cfg.scale,
              -cfg.gripOffset[2] * cfg.scale
            );
          }
          holder.add(weapon);
          if (cfg.texUrl) {
            void applyDirectTextureToObject(weapon, cfg.texUrl, {
              texCoord: 0,
              roughness: 0.44,
              metalness: 0.25,
              envMapIntensity: 0.6,
              onApplied: () => cfg.onReady(holder, muzzleFlash),
            });
          } else {
            void applyEmbeddedGlbTextureFallback(buf, weapon, () => {
              cfg.onReady(holder, muzzleFlash);
            });
          }
          cfg.onReady(holder, muzzleFlash);
        },
        (err) => console.error(`Erro ao processar arma 3D (${cfg.modelUrl}):`, err)
      );
    })
    .catch((err) => console.error(`Erro ao baixar arma 3D (${cfg.modelUrl}):`, err));
}

function playNamedClip(
  rig: LoadedHeroRig,
  clipName: string,
  opts: {
    key?: string;
    loop?: boolean;
    timeScale?: number;
    clamp?: boolean;
    pauseAt?: number;
    startAt?: number;
    fade?: number;
  } = {}
): boolean {
  if (!rig.mixer) return false;
  const action = rig.actionsByName.get(clipName) || rig.actionsByName.get(clipName.toLowerCase());
  if (!action) return false;
  const key = opts.key || clipName;
  const fade = opts.fade ?? 0.14;
  const wantLoop = opts.loop ?? true;
  const wantClamp = opts.clamp ?? false;
  const wantScale = opts.timeScale ?? 1;

  if (rig.activeClipKey !== key || rig.activeClipAction !== action) {
    if (rig.activeClipAction && rig.activeClipAction !== action) {
      rig.activeClipAction.fadeOut(fade);
    }
    action.enabled = true;
    action.setLoop(wantLoop ? THREE.LoopRepeat : THREE.LoopOnce, wantLoop ? Infinity : 1);
    action.clampWhenFinished = wantClamp;
    action.timeScale = wantScale;
    action.reset();
    if (opts.pauseAt !== undefined) {
      action.time = opts.pauseAt;
      action.paused = true;
      action.setEffectiveWeight(1);
      action.play();
    } else {
      if (opts.startAt !== undefined) {
        action.time = opts.startAt;
      }
      action.paused = false;
      action.setEffectiveWeight(1);
      action.fadeIn(fade).play();
    }
    rig.activeClipKey = key;
    rig.activeClipAction = action;
  } else {
    action.timeScale = wantScale;
    if (opts.pauseAt !== undefined) {
      action.time = opts.pauseAt;
      action.paused = true;
    } else if (action.paused) {
      action.paused = false;
    }
  }
  return true;
}

function removeHeroRig(rigKey: string): void {
  const existing = rigs.get(rigKey);
  if (!existing) return;
  if (existing.mixer) {
    existing.mixer.stopAllAction();
  }
  if (scene) {
    scene.remove(existing.wrapper);
  }
  disposeObject3D(existing.wrapper);
  rigs.delete(rigKey);
}

function getBaseHeroIdFromRigKey(rigKey: string): BoundHeroId {
  return (rigKey.startsWith('rival_') ? rigKey.slice(6) : rigKey) as BoundHeroId;
}

function syncRigsWithBindings(): void {
  for (const rigKey of Array.from(rigs.keys())) {
    const baseHeroId = getBaseHeroIdFromRigKey(rigKey);
    const binding = getEffectiveBinding(baseHeroId);
    const rig = rigs.get(rigKey);
    if (!binding || (rig && rig.modelId !== binding.modelId)) {
      removeHeroRig(rigKey);
      failedModelByHero.delete(rigKey);
    }
  }
  const allHeroIds = new Set<BoundHeroId>([
    ...(Object.keys(NATIVE_HERO_GLB_BINDINGS) as BoundHeroId[]),
    ...(Object.keys(bindingsMap) as BoundHeroId[]),
  ]);
  for (const heroId of allHeroIds) {
    const binding = getEffectiveBinding(heroId);
    if (!binding) continue;
    if (rigs.get(heroId)?.modelId === binding.modelId) continue;
    if (loadingModelByHero.get(heroId) === binding.modelId) continue;
    if (failedModelByHero.get(heroId) === binding.modelId) continue;
    void loadRigForHero(heroId, binding, heroId);
  }
}

async function loadRigForHero(
  heroId: BoundHeroId,
  binding: HeroGlbBinding,
  rigKey: string = heroId
): Promise<void> {
  if (!ensureEngine() || !loader || !scene) return;
  const targetModelId = binding.modelId;
  loadingModelByHero.set(rigKey, targetModelId);
  try {
    let buffer: ArrayBuffer | null = null;
    const builtin = BUILTIN_GLB_MODELS.find((m) => m.id === targetModelId);
    if (builtin?.url) {
      const res = await fetch(builtin.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buffer = await res.arrayBuffer();
    } else {
      const rec = await getGlbModel(targetModelId);
      buffer = rec ? rec.data.slice(0) : null;
    }
    // Verifica se o usuário mudou de ideia enquanto carregava o arquivo
    if (getEffectiveBinding(heroId)?.modelId !== targetModelId) {
      return;
    }
    if (!buffer) {
      failedModelByHero.set(rigKey, targetModelId);
      return;
    }

    loader.parse(
      buffer,
      '',
      (gltf) => {
        if (!scene || getEffectiveBinding(heroId)?.modelId !== targetModelId) {
          disposeObject3D(gltf.scene);
          return;
        }
        removeHeroRig(rigKey);

        const wrapper = new THREE.Group();
        const inner = new THREE.Group();
        const model = gltf.scene;

        model.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              if (mat && 'envMapIntensity' in mat) {
                (mat as THREE.MeshStandardMaterial).envMapIntensity = 0.9;
              }
            }
          }
        });

        const clips = gltf.animations || [];
        let mixer: THREE.AnimationMixer | null = null;
        let mixamo: MixamoProceduralAnimator | null = null;
        let mihDual: MihDualGearAnimator | null = null;
        const actionsByName = new Map<string, THREE.AnimationAction>();
        let idleAction: THREE.AnimationAction | null = null;
        let walkAction: THREE.AnimationAction | null = null;
        let attackAction: THREE.AnimationAction | null = null;
        let mihPistolObj: THREE.Object3D | null = null;
        let mihWhipObj: THREE.Object3D | null = null;
        let mihRightHandBone: THREE.Object3D | null = null;
        let rifleObj: THREE.Object3D | null = null;
        let rifleMuzzleFlash: THREE.Object3D | null = null;
        let pistolObj: THREE.Object3D | null = null;
        let pistolMuzzleFlash: THREE.Object3D | null = null;
        let helenaCrossbowObj: THREE.Object3D | null = null;
        let helenaCrossbowFlash: THREE.Object3D | null = null;
        let wilhinhaGunObj: THREE.Object3D | null = null;
        let wilhinhaGunFlash: THREE.Object3D | null = null;

        let activeRigRef: LoadedHeroRig | null = null;
        const isStillActive = () =>
          Boolean(scene) && getEffectiveBinding(heroId)?.modelId === targetModelId;

        if (heroId === 'mih' && clips.length === 0) {
          // Fallback legado para Minha-3D.glb estática (sem esqueleto)
          preloadCryoGrenade3D();
          mihDual = new MihDualGearAnimator(model, renderer?.capabilities.getMaxAnisotropy?.() || 4);
          mihDual.root.scale.setScalar(2.05);
          inner.add(mihDual.root);
          wrapper.add(inner);
          wrapper.visible = false;
          scene.add(wrapper);
        } else {
          // Encaixa exatamente na altura padrão (2.05) com pés em y = 0
          const box = new THREE.Box3().setFromObject(model);
          box.getSize(_boxSize);
          const maxDim = Math.max(_boxSize.x, _boxSize.y, _boxSize.z, 0.001);
          const scaleFactor = 2.05 / (_boxSize.y > 0.05 ? _boxSize.y : maxDim);
          model.scale.setScalar(scaleFactor);
          model.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(model);
          scaledBox.getCenter(_boxCenter);
          model.position.x -= _boxCenter.x;
          model.position.z -= _boxCenter.z;
          model.position.y -= scaledBox.min.y;

          inner.add(model);
          wrapper.add(inner);
          wrapper.visible = false;
          scene.add(wrapper);

          if (clips.length > 0) {
            mixer = new THREE.AnimationMixer(model);
            const isBuiltinRig =
              targetModelId === 'builtin_mih_3d' ||
              targetModelId === 'builtin_platini_3d' ||
              targetModelId === 'builtin_bruna_3d' ||
              targetModelId === 'builtin_claudim_3d' ||
              targetModelId === 'builtin_junim_3d' ||
              targetModelId === 'builtin_helena_3d' ||
              targetModelId === 'builtin_wilhinha_3d';
            const hipsBone = isBuiltinRig ? findHipsBone(model) : null;
            const restHipsX = hipsBone ? hipsBone.position.x : 0;
            const restHipsY = hipsBone ? hipsBone.position.y : 0.46;
            const restHipsZ = hipsBone ? hipsBone.position.z : 0;

            for (const clip of clips) {
              if (isBuiltinRig && /^(hit_to_side|frightened)$/i.test(clip.name)) {
                continue;
              }
              const lockJunimUltY =
                targetModelId === 'builtin_junim_3d' && /^(climb|jump_down)$/i.test(clip.name)
                  ? restHipsY
                  : undefined;
              const finalClip = isBuiltinRig
                ? stripHorizontalRootMotion(clip, restHipsX, restHipsZ, lockJunimUltY)
                : clip;
              const act = mixer.clipAction(finalClip);
              actionsByName.set(clip.name, act);
              actionsByName.set(clip.name.toLowerCase(), act);
            }
            if (targetModelId === 'builtin_mih_3d') {
              // Mirsileide (police_officer_3d.glb): 9 clipes de ação reais + mocap real walk/run/fire
              // retargetado do esqueleto Mixamo do Platini (com alinhamento de A-pose para nunca ficar de braços abertos!)
              preloadCryoGrenade3D();
              void loadSharedLocomotionPack().then((pack) => {
                if (!pack || !isStillActive() || !mixer) return;
                const restY = hipsBone ? hipsBone.position.y : 0.62;
                const restX = hipsBone ? hipsBone.position.x : 0;
                const restZ = hipsBone ? hipsBone.position.z : 0;
                for (const locoName of ['walk', 'run', 'fire']) {
                  const retargeted = retargetMixamoClipOntoTarget(
                    pack,
                    locoName,
                    model,
                    restY,
                    restX,
                    restZ
                  );
                  if (retargeted) {
                    const act = mixer.clipAction(retargeted);
                    actionsByName.set(locoName, act);
                    actionsByName.set(locoName.toLowerCase(), act);
                  }
                }
                if (activeRigRef) {
                  activeRigRef.lastFrameAtMs = 0;
                }
              });
              const rHand = findRightHandBone(model);
              if (rHand) {
                mihRightHandBone = rHand;
                attachGlbWeaponToRightHand(rHand, {
                  modelUrl: MIH_PISTOL_GLB_URL,
                  texUrl: MIH_PISTOL_TEX_URL,
                  scale: 0.2,
                  gripOffset: [0.28, 0.24, 0],
                  palmPos: [0, 0.042, 0.008],
                  muzzlePos: [0.156, 0.056, 0],
                  flashColor: '#f472b6',
                  flashCore: '#fdf2f8',
                  flashSize: 0.06,
                  flipBarrelX: true,
                  initialVisible: true,
                  isStillValid: isStillActive,
                  onReady: (holder, flash) => {
                    mihPistolObj = holder;
                    pistolMuzzleFlash = flash;
                    if (activeRigRef) {
                      activeRigRef.mihPistolObj = holder;
                      activeRigRef.pistolMuzzleFlash = flash;
                      activeRigRef.lastFrameAtMs = 0;
                    }
                  },
                });
                attachGlbWeaponToRightHand(rHand, {
                  modelUrl: MIH_WHIP_GLB_URL,
                  texUrl: MIH_WHIP_TEX_URL,
                  scale: 0.42,
                  gripOffset: [-0.36, 0.08, 0],
                  palmPos: [0, 0.042, 0.008],
                  muzzlePos: [0.32, 0.08, 0],
                  flashColor: '#c084fc',
                  flashCore: '#f5d0fe',
                  flashSize: 0.001,
                  initialVisible: false,
                  isStillValid: isStillActive,
                  onReady: (holder) => {
                    mihWhipObj = holder;
                    if (activeRigRef) {
                      activeRigRef.mihWhipObj = holder;
                      activeRigRef.lastFrameAtMs = 0;
                    }
                  },
                });
              }
            } else if (targetModelId === 'builtin_platini_3d') {
              // Platini (platini_3d.glb): 7 clipes reais (walk, run, fire, fold_arms, flip, dive, defeat_03)
              // + Rifle e Pistola reais encaixados diretamente em mixamorig:RightHand!
              const rHand = findRightHandBone(model);
              if (rHand) {
                attachGlbWeaponToRightHand(rHand, {
                  modelUrl: PLATINI_RIFLE_GLB_URL,
                  texUrl: PLATINI_RIFLE_TEX_URL,
                  scale: 0.46,
                  gripOffset: [-0.18, 0.16, 0],
                  palmPos: [0, 0.038, 0.01],
                  muzzlePos: [0.313, 0.046, 0],
                  flashColor: '#38bdf8',
                  flashCore: '#fef9c3',
                  flashSize: 0.085,
                  initialVisible: true,
                  isStillValid: isStillActive,
                  onReady: (holder, flash) => {
                    rifleObj = holder;
                    rifleMuzzleFlash = flash;
                    if (activeRigRef) {
                      activeRigRef.rifleObj = holder;
                      activeRigRef.rifleMuzzleFlash = flash;
                      activeRigRef.lastFrameAtMs = 0;
                    }
                  },
                });
                attachGlbWeaponToRightHand(rHand, {
                  modelUrl: PLATINI_PISTOL_GLB_URL,
                  texUrl: PLATINI_PISTOL_TEX_URL,
                  scale: 0.22,
                  gripOffset: [-0.3, 0.28, 0],
                  palmPos: [0, 0.038, 0.01],
                  muzzlePos: [0.176, 0.062, 0],
                  flashColor: '#f59e0b',
                  flashCore: '#fef9c3',
                  flashSize: 0.068,
                  initialVisible: false,
                  isStillValid: isStillActive,
                  onReady: (holder, flash) => {
                    pistolObj = holder;
                    pistolMuzzleFlash = flash;
                    if (activeRigRef) {
                      activeRigRef.pistolObj = holder;
                      activeRigRef.pistolMuzzleFlash = flash;
                      activeRigRef.lastFrameAtMs = 0;
                    }
                  },
                });
              }
            } else if (targetModelId === 'builtin_bruna_3d') {
              // Bruna oficial (bruna_3d.glb): usa apenas as adagas duplas reais já modeladas nas mãos + Mortal ('flip') retargetado!
              void loadSharedLocomotionPack().then((pack) => {
                if (!pack || !isStillActive() || !mixer) return;
                const restY = hipsBone ? hipsBone.position.y : 0.62;
                const restX = hipsBone ? hipsBone.position.x : 0;
                const restZ = hipsBone ? hipsBone.position.z : 0;
                const retargetedFlip = retargetMixamoClipOntoTarget(
                  pack,
                  'flip',
                  model,
                  restY,
                  restX,
                  restZ
                );
                if (retargetedFlip) {
                  const act = mixer.clipAction(retargetedFlip);
                  actionsByName.set('flip', act);
                  actionsByName.set('FLIP', act);
                }
                if (activeRigRef) {
                  activeRigRef.lastFrameAtMs = 0;
                }
              });
              // Gera combo assassino de 4 tempos e postura de guarda respirante direto no esqueleto da Bruna!
              const stabClip = bakeBrunaKnifeStabClip(model);
              if (stabClip && mixer) {
                const stabAct = mixer.clipAction(stabClip);
                actionsByName.set('bruna_knife_stab', stabAct);
              }
              const idleClip = bakeBrunaAssassinIdleClip(model);
              if (idleClip && mixer) {
                const idleAct = mixer.clipAction(idleClip);
                actionsByName.set('bruna_assassin_idle', idleAct);
              }
            } else if (targetModelId === 'builtin_claudim_3d') {
              // Rig oficial Mixamo com ações embutidas + Ginga de Capoeira procedural no esqueleto
              const gingaClip = bakeClaudimGingaClip(model);
              if (gingaClip && mixer) {
                const gingaAct = mixer.clipAction(gingaClip);
                actionsByName.set('claudim_ginga', gingaAct);
              }
            } else if (targetModelId === 'builtin_junim_3d') {
              // Rig oficial Mixamo com todas as ações embutidas (sem arma acoplada)
            } else if (targetModelId === 'builtin_helena_3d') {
              // Helena oficial (helena_3d.glb): besta 3D na mão direita + retarget dos clipes reais walk/run/fire do Platini!
              // Corre segurando com uma mão só e mira/atira com as duas mãos igual ao rifle do Platini.
              preloadHelenaBolt3DSprite();
              const rHand = findRightHandBone(model);
              if (rHand) {
                attachGlbWeaponToRightHand(rHand, {
                  modelUrl: HELENA_CROSSBOW_GLB_URL,
                  scale: 0.48,
                  gripOffset: [0.08, 0.14, 0],
                  palmPos: [0, 0.04, 0.01],
                  muzzlePos: [0.28, 0.07, 0],
                  flashColor: '#bef264',
                  flashCore: '#fef9c3',
                  flashSize: 0.04,
                  flipBarrelX: true,
                  initialVisible: true,
                  isStillValid: isStillActive,
                  onReady: (holder, flash) => {
                    helenaCrossbowObj = holder;
                    helenaCrossbowFlash = flash;
                    if (activeRigRef) {
                      activeRigRef.helenaCrossbowObj = holder;
                      activeRigRef.helenaCrossbowFlash = flash;
                      activeRigRef.lastFrameAtMs = 0;
                    }
                  },
                });
              }
              void loadSharedLocomotionPack().then((pack) => {
                if (!pack || !isStillActive() || !mixer) return;
                const restY = hipsBone ? hipsBone.position.y : 0.54;
                const restX = hipsBone ? hipsBone.position.x : 0;
                const restZ = hipsBone ? hipsBone.position.z : 0;
                for (const cname of ['walk', 'run', 'fire'] as const) {
                  const retargeted = retargetMixamoClipOntoTarget(
                    pack,
                    cname,
                    model,
                    restY,
                    restX,
                    restZ
                  );
                  if (retargeted) {
                    const act = mixer.clipAction(retargeted);
                    actionsByName.set(`platini_${cname}`, act);
                  }
                }
                if (activeRigRef) {
                  activeRigRef.activeClipKey = '';
                  activeRigRef.lastFrameAtMs = 0;
                }
              });
            } else if (targetModelId === 'builtin_wilhinha_3d') {
              // Wilhinha (wilhinha_3d.glb): pistola de água dupla na mão direita + retarget dos clipes reais walk/run/fire do Platini!
              // Segura e atira com AS DUAS MÃOS usando platini_fire!
              const rHand = findRightHandBone(model);
              if (rHand) {
                attachGlbWeaponToRightHand(rHand, {
                  modelUrl: WILHINHA_WATER_GUN_GLB_URL,
                  scale: 0.52,
                  gripOffset: [0.06, 0.14, 0],
                  palmPos: [0, 0.04, 0.01],
                  muzzlePos: [0.34, 0.11, 0],
                  flashColor: '#22d3ee',
                  flashCore: '#e0f2fe',
                  flashSize: 0.045,
                  flipBarrelX: false,
                  initialVisible: true,
                  isStillValid: isStillActive,
                  onReady: (holder, flash) => {
                    wilhinhaGunObj = holder;
                    wilhinhaGunFlash = flash;
                    if (activeRigRef) {
                      activeRigRef.wilhinhaGunObj = holder;
                      activeRigRef.wilhinhaGunFlash = flash;
                      activeRigRef.lastFrameAtMs = 0;
                    }
                  },
                });
              }
              void loadSharedPitchPack().then((pack) => {
                if (!pack || !isStillActive() || !mixer) return;
                const restY = hipsBone ? hipsBone.position.y : 0.52;
                const restX = hipsBone ? hipsBone.position.x : 0;
                const restZ = hipsBone ? hipsBone.position.z : 0;
                const retargeted = retargetMixamoClipOntoTarget(
                  pack,
                  'pitch_baseball',
                  model,
                  restY,
                  restX,
                  restZ
                );
                if (retargeted) {
                  const act = mixer.clipAction(retargeted);
                  actionsByName.set('pitch_baseball', act);
                }
                if (activeRigRef) {
                  activeRigRef.activeClipKey = '';
                  activeRigRef.lastFrameAtMs = 0;
                }
              });
              void loadSharedLocomotionPack().then((pack) => {
                if (!pack || !isStillActive() || !mixer) return;
                const restY = hipsBone ? hipsBone.position.y : 0.52;
                const restX = hipsBone ? hipsBone.position.x : 0;
                const restZ = hipsBone ? hipsBone.position.z : 0;
                for (const cname of ['walk', 'run', 'fire'] as const) {
                  const retargeted = retargetMixamoClipOntoTarget(
                    pack,
                    cname,
                    model,
                    restY,
                    restX,
                    restZ
                  );
                  if (retargeted) {
                    const act = mixer.clipAction(retargeted);
                    actionsByName.set(`platini_${cname}`, act);
                  }
                }
                if (activeRigRef) {
                  activeRigRef.activeClipKey = '';
                  activeRigRef.lastFrameAtMs = 0;
                }
              });
            } else {
              idleAction = pickAction(mixer, clips, [/idle|stand|breath|wait/i], clips[0]);
              walkAction = pickAction(mixer, clips, [/walk|run|move|sprint|jog/i], idleAction ? undefined : clips[0]);
              attackAction = pickAction(mixer, clips, [/attack|punch|shoot|slash|cast|kick|strike/i]);
              if (idleAction) {
                idleAction.play();
              }
            }
          } else {
            const proc = new MixamoProceduralAnimator(model);
            if (proc.isValid()) {
              mixamo = proc;
              if (heroId === 'mih') {
                const rHand = proc.getBone('RightHand');
                const rHandRestWorld = proc.getBoneRestWorldQuat('RightHand');
                if (rHand && rHandRestWorld) {
                  const { group: gun, muzzleFlash } = buildTacticalPistol();
                  const alignInRoot = new THREE.Quaternion().setFromAxisAngle(
                    new THREE.Vector3(1, 0, 0),
                    Math.PI / 2
                  );
                  const holder = new THREE.Group();
                  holder.quaternion.copy(rHandRestWorld).invert().multiply(alignInRoot);
                  const palmOffsetInRoot = new THREE.Vector3(0.008, -0.042, 0.012);
                  holder.position.copy(palmOffsetInRoot.applyQuaternion(rHandRestWorld.clone().invert()));
                  holder.add(gun);
                  rHand.add(holder);
                  mihPistolObj = holder;
                  pistolMuzzleFlash = muzzleFlash;
                }
              }
            }
          }
        }

        const cachedCanvas = document.createElement('canvas');
        cachedCanvas.width = OFFSCREEN_SIZE;
        cachedCanvas.height = OFFSCREEN_SIZE;

        const targetTexRoot = mihDual
          ? mihDual.root.getObjectByName('Minha3D_Skinned') || mihDual.root
          : model;
        const texBuf = buffer;

        const texPromise =
          targetModelId === 'builtin_mih_3d'
            ? applyDirectTextureToObject(targetTexRoot, MIH_TEX_URL, {
                texCoord: 0,
                roughness: 0.62,
                metalness: 0.08,
                envMapIntensity: 0.36,
                side: THREE.DoubleSide,
                skipNames: WEAPON_SKIP_NAMES,
                onApplied: () => {
                  if (activeRigRef) activeRigRef.lastFrameAtMs = 0;
                },
              })
            : targetModelId === 'builtin_platini_3d'
              ? applyDirectTextureToObject(targetTexRoot, PLATINI_TEX_URL, {
                  texCoord: 0,
                  roughness: 0.58,
                  metalness: 0.12,
                  envMapIntensity: 0.42,
                  side: THREE.DoubleSide,
                  skipNames: WEAPON_SKIP_NAMES,
                  onApplied: () => {
                    if (activeRigRef) activeRigRef.lastFrameAtMs = 0;
                  },
                })
              : applyEmbeddedGlbTextureFallback(
                  texBuf,
                  targetTexRoot,
                  () => {
                    if (activeRigRef) activeRigRef.lastFrameAtMs = 0;
                  },
                  targetModelId === 'builtin_junim_3d' || targetModelId === 'builtin_claudim_3d'
                    ? {
                        roughness: 0.74,
                        metalness: 0.03,
                        envMapIntensity: 0.24,
                        side: THREE.DoubleSide,
                        skipNames: WEAPON_SKIP_NAMES,
                      }
                    : {
                        roughness: 0.66,
                        metalness: 0.06,
                        envMapIntensity: 0.34,
                        side: THREE.DoubleSide,
                        skipNames: WEAPON_SKIP_NAMES,
                      }
                );

        void texPromise.finally(() => {
          if (loadingModelByHero.get(rigKey) === targetModelId) {
            loadingModelByHero.delete(rigKey);
          }
          if (!scene || getEffectiveBinding(heroId)?.modelId !== targetModelId) {
            disposeObject3D(wrapper);
            scene?.remove(wrapper);
            return;
          }
          activeRigRef = {
            modelId: targetModelId,
            wrapper,
            inner,
            mixer,
            mixamo,
            mihDual,
            actionsByName,
            activeClipKey: '',
            activeClipAction: null,
            idleAction,
            walkAction,
            attackAction,
            mihPistolObj,
            mihWhipObj,
            mihRightHandBone,
            rightHandOffsetX: 22,
            rightHandOffsetY: -64,
            rifleObj,
            rifleMuzzleFlash,
            pistolObj,
            pistolMuzzleFlash,
            helenaCrossbowObj,
            helenaCrossbowFlash,
            wilhinhaGunObj,
            wilhinhaGunFlash,
            aimHoldTimer: 0,
            currentAnim: 'idle',
            yaw: rigKey.startsWith('rival_') ? -1.15 : 1.15,
            lastHeroX: null,
            lastHeroY: null,
            smoothVx: 0,
            smoothVy: 0,
            lastRenderScale: 1.12,
            moveHeadingYaw: null,
            lastRenderTime: 0,
            lastFrameAtMs: 0,
            cachedCanvas,
            cachedCtx: cachedCanvas.getContext('2d'),
          };
          rigs.set(rigKey, activeRigRef);
        });
      },
      (err) => {
        console.error('Erro ao carregar .glb para herói em arena:', err);
        failedModelByHero.set(rigKey, targetModelId);
        if (loadingModelByHero.get(rigKey) === targetModelId) {
          loadingModelByHero.delete(rigKey);
        }
      }
    );
  } catch (err) {
    console.error('Erro ao ler .glb do IndexedDB:', err);
    failedModelByHero.set(rigKey, targetModelId);
    if (loadingModelByHero.get(rigKey) === targetModelId) {
      loadingModelByHero.delete(rigKey);
    }
  }
}

function getEffectiveBinding(heroId: BoundHeroId): HeroGlbBinding | null {
  return bindingsMap[heroId] || NATIVE_HERO_GLB_BINDINGS[heroId] || null;
}

export function getEquippedHeroGlbScale(heroId: string): number | null {
  if (!subscribed) {
    subscribed = true;
    bindingsMap = getHeroGlbBindings();
    subscribeHeroGlbBindings((next) => {
      bindingsMap = next;
      syncRigsWithBindings();
    });
  }
  const binding = getEffectiveBinding(heroId as BoundHeroId);
  return binding ? binding.scale || 1 : null;
}

/**
 * Retorna a posição real (offset relativo aos pés do herói) da mão direita 3D
 * projetada na arena 2D — usado para o chicote da Mirsileide sair exatamente da MÃO dela!
 */
export function getHero3DRightHandOffset(
  heroId: string,
  facingSign = 1,
  isRivalBoss = false
): { x: number; y: number } {
  const rigKey = isRivalBoss ? `rival_${heroId}` : heroId;
  const rig = rigs.get(rigKey);
  if (rig && rig.mihRightHandBone) {
    return { x: rig.rightHandOffsetX, y: rig.rightHandOffsetY };
  }
  return { x: (facingSign >= 0 ? 1 : -1) * 24, y: -62 };
}

const heroMuzzleOffsets = new Map<string, { x: number; y: number }>();

export type HeroWeaponMuzzleKind = 'pistol' | 'rifle' | 'gun' | 'crossbow' | 'auto';

/**
 * Retorna a posição real (offset relativo aos pés do herói) da ponta do cano da arma 3D
 * projetada na arena 2D — usando exatamente a escala desenhada no canvas (incluindo 9:16 e profundidade)!
 */
export function getHero3DMuzzleOffset(
  hero: Pick<Hero, 'id' | 'facingSign' | 'isRivalBoss' | 'platiniPose'>,
  kind: HeroWeaponMuzzleKind = 'auto'
): { x: number; y: number } {
  const rigKey = hero.isRivalBoss ? `rival_${hero.id}` : hero.id;
  const f = hero.facingSign === -1 ? -1 : 1;
  let resolved: Exclude<HeroWeaponMuzzleKind, 'auto'> = kind === 'auto' ? 'pistol' : kind;
  if (kind === 'auto') {
    if (hero.id === 'helena') resolved = 'crossbow';
    else if (hero.id === 'wilhinha') resolved = 'gun';
    else if (hero.id === 'mih') resolved = 'pistol';
    else if (hero.id === 'platini') {
      resolved = hero.platiniPose === 'pistol_aim' || hero.platiniPose === 'pistol_guard' ? 'pistol' : 'rifle';
    }
  }
  const cached = heroMuzzleOffsets.get(`${rigKey}:${resolved}`);
  if (cached) return cached;
  if (hero.id === 'helena') return { x: f * 38, y: -56 };
  if (hero.id === 'wilhinha') return { x: f * 42, y: -54 };
  if (hero.id === 'platini') return { x: f * (resolved === 'pistol' ? 42 : 48), y: -64 };
  if (hero.id === 'mih') return { x: f * 46, y: -64 };
  return { x: f * 24, y: -48 };
}

/**
 * Retorna a posição real (offset relativo aos pés da Helena) da ponta da besta 3D
 * projetada na arena 2D — para os virotes 3D saírem exatamente da boca da besta!
 */
export function getHelenaCrossbowMuzzleOffset(
  hero: Pick<Hero, 'id' | 'facingSign' | 'isRivalBoss'>
): { x: number; y: number } {
  return getHero3DMuzzleOffset(hero, 'crossbow');
}

/**
 * Desenha o modelo 3D (.glb) vinculado ao herói diretamente no canvas 2D da arena.
 * Retorna `true` se o modelo 3D foi desenhado (substituindo o sprite 2D).
 */
export function drawHero3DIfEquipped(
  ctx: CanvasRenderingContext2D,
  hero: Hero,
  stateTime: number,
  renderScale?: number
): boolean {
  if (!subscribed) {
    subscribed = true;
    bindingsMap = getHeroGlbBindings();
    subscribeHeroGlbBindings((next) => {
      bindingsMap = next;
      syncRigsWithBindings();
    });
  }

  const heroId = hero.id as BoundHeroId;
  const rigKey = hero.isRivalBoss ? `rival_${heroId}` : heroId;
  const binding = getEffectiveBinding(heroId);
  if (!binding) return false;

  // Durante a chegada da viatura da Mih, mantém ela escondida até a viatura PARAR (1.45s restantes)!
  if (!hero.isRivalBoss && hero.id === 'mih' && (hero.mihEntranceTimer || 0) > 1.45) {
    return true;
  }

  if (!ensureEngine() || !renderer || !scene || !camera) return false;

  const rig = rigs.get(rigKey);
  if (!rig || rig.modelId !== binding.modelId) {
    if (loadingModelByHero.get(rigKey) !== binding.modelId && failedModelByHero.get(rigKey) !== binding.modelId) {
      void loadRigForHero(heroId, binding, rigKey);
    }
    return false;
  }

  const nowMs = performance.now();
  const minIntervalMs = isSoftwareGl ? 75 : 8;
  const shouldRedraw3D = rig.lastFrameAtMs === 0 || nowMs - rig.lastFrameAtMs >= minIntervalMs;

  if (shouldRedraw3D) {
    const dt = Math.min(0.06, Math.max(0.001, rig.lastRenderTime > 0 ? stateTime - rig.lastRenderTime : 0.016));
    rig.lastRenderTime = stateTime;
    rig.lastFrameAtMs = nowMs;

    const isMoving = Boolean(hero.isMoving);
    const isAttacking = (hero.basicStrikeTimer || 0) > 0.02;

    if (isMoving) {
      rig.aimHoldTimer = 0;
    } else if (isAttacking) {
      rig.aimHoldTimer = 1.45;
    } else if (rig.aimHoldTimer > 0) {
      rig.aimHoldTimer = Math.max(0, rig.aimHoldTimer - dt);
    }

    if (rig.lastHeroX !== null && rig.lastHeroY !== null) {
      const dx = hero.x - rig.lastHeroX;
      const dy = hero.y - rig.lastHeroY;
      const stepDist = Math.hypot(dx, dy);
      if (stepDist > 0.25 && stepDist < 120) {
        const vx = dx / Math.max(0.008, dt);
        const vy = dy / Math.max(0.008, dt);
        const ema = 1 - Math.exp(-12 * dt);
        rig.smoothVx += (vx - rig.smoothVx) * ema;
        rig.smoothVy += (vy - rig.smoothVy) * ema;
        if (Math.hypot(rig.smoothVx, rig.smoothVy) > 8) {
          // Orientação 3D suave em 360°:
          // direita (+X) -> +PI/2, esquerda (-X) -> -PI/2, baixo/câmera (+Y) -> 0, cima/fundo (-Y) -> PI
          rig.moveHeadingYaw = Math.atan2(rig.smoothVx, rig.smoothVy);
        }
      } else if (!isMoving) {
        rig.smoothVx *= 0.8;
        rig.smoothVy *= 0.8;
        rig.moveHeadingYaw = null;
      }
    }
    rig.lastHeroX = hero.x;
    rig.lastHeroY = hero.y;

    const facing: 1 | -1 = hero.facingSign === -1 ? -1 : 1;
    const isPlatiniDashing = Boolean(hero.id === 'platini' && hero.platiniDashState);
    const dashYaw: number | null =
      isPlatiniDashing && hero.platiniDashState
        ? Math.atan2(
            hero.platiniDashState.targetX - hero.platiniDashState.startX,
            hero.platiniDashState.targetY - hero.platiniDashState.startY
          )
        : null;
    const isMihComboActive = Boolean(
      hero.id === 'mih' && hero.mihActionState && (hero.mihAnimOverrideTimer || 0) > 0
    );
    const isMihActiveAction =
      hero.id === 'mih' &&
      (isMoving || isAttacking || rig.aimHoldTimer > 0 || (hero.mihAnimOverrideTimer || 0) > 0);
    const isPlatiniCombatHold =
      hero.id === 'platini' &&
      !isMoving &&
      (isAttacking ||
        Boolean(hero.platiniRapidState) ||
        Boolean(hero.platiniRiflePending) ||
        (hero.platiniRecoilTimer || 0) > 0);

    const isNew3DHeros =
      hero.id === 'bruna' || hero.id === 'thiago' || hero.id === 'henrique' || hero.id === 'helena' || hero.id === 'wilhinha';
    const isHelenaChanneling =
      hero.id === 'helena' && (hero.channelType === 'rain' || hero.channelType === 'stun');
    const helenaChannelTotal = hero.helenaChannelDuration || 2.15;
    const helenaChannelElapsed = isHelenaChanneling
      ? Math.max(0, helenaChannelTotal - (hero.channelTimer || 0))
      : 0;
    const isHelenaRepositioning =
      isHelenaChanneling &&
      hero.helenaRepositionX != null &&
      hero.helenaRepositionY != null &&
      helenaChannelElapsed < 0.85;
    const helenaRepositionYaw: number | null = isHelenaRepositioning
      ? Math.atan2(
          (hero.helenaRepositionX as number) - (hero.channelStartX ?? hero.x),
          (hero.helenaRepositionY as number) - (hero.channelStartY ?? hero.y)
        )
      : null;

    const hasRecentAimTarget =
      (hero.id === 'platini' || hero.id === 'mih' || isNew3DHeros) &&
      hero.lastTargetX != null &&
      hero.lastTargetY != null &&
      stateTime - (hero.lastTargetTime ?? -999) < 1.35 &&
      Math.hypot(hero.lastTargetX - hero.x, hero.lastTargetY - hero.y) > 4;
    const aimTargetYaw: number | null = hasRecentAimTarget
      ? Math.atan2((hero.lastTargetX as number) - hero.x, (hero.lastTargetY as number) - hero.y)
      : null;

    const brunaFlipYaw: number | null =
      hero.id === 'bruna' && hero.brunaFlipState
        ? Math.atan2(
            hero.brunaFlipState.targetX - hero.brunaFlipState.startX,
            hero.brunaFlipState.targetY - hero.brunaFlipState.startY
          )
        : null;

    // Gira o corpo 3D exatamente para o alvo ao atirar/chutar e suavemente em 360° para a direção da caminhada!
    const isMihWhipPull = Boolean(hero.id === 'mih' && hero.mihActionState?.phase === 'pull');
    const isMihKickAct = Boolean(hero.id === 'mih' && hero.mihActionState?.phase === 'kick');
    let targetYaw: number;
    if (dashYaw !== null) {
      targetYaw = dashYaw;
    } else if (brunaFlipYaw !== null) {
      targetYaw = brunaFlipYaw;
    } else if (isMihWhipPull) {
      // Mirsileide de COSTAS em 3/4 para a câmera na hora do chicote, puxando com o braço direito esticado!
      targetYaw = facing > 0 ? 2.18 : -2.18;
    } else if (isMihKickAct || isMihComboActive) {
      // Durante o chute meia-lua, vira diretamente para o inimigo alvo
      targetYaw = aimTargetYaw ?? facing * 1.42;
    } else if (hero.id === 'mih' && hero.mihDancing) {
      targetYaw = facing * 0.55;
    } else if (hero.id === 'platini' && hero.platiniCastState) {
      targetYaw = facing * 0.55;
    } else if (
      hero.id === 'mih' &&
      !isMoving &&
      !hero.dead &&
      !hero.mihActionState &&
      ((hero.mihAnimOverrideTimer || 0) <= 0 || hero.mihAnimOverride === 'attack')
    ) {
      // Postura aberta 3/4 voltada pra nós: corpo/rosto/pernas visíveis + tiro limpo de uma mão!
      targetYaw = facing * 0.56;
    } else if (
      hero.id === 'platini' &&
      (isAttacking || isPlatiniCombatHold) &&
      aimTargetYaw !== null
    ) {
      targetYaw = aimTargetYaw;
    } else if (hero.id === 'henrique' && hero.junimUltState) {
      const juPhase = hero.junimUltState.phase;
      if (juPhase === 'climb') {
        // De frente pro pilar RANK MOEDAS (levemente em 3/4 para enxergar bem a escalada)
        targetYaw = Math.PI * 0.88;
      } else if (juPhase === 'spin') {
        // Vira de frente direto para a tela/câmera em cima do RANK MOEDAS!
        targetYaw = 0;
      } else if (juPhase === 'leap_slam') {
        // Salta em direção ao centro da arena com leve giro pra tela
        targetYaw = 0.56;
      } else if (juPhase === 'run_to_sign' && rig.moveHeadingYaw !== null) {
        targetYaw = rig.moveHeadingYaw;
      } else {
        targetYaw = 0;
      }
    } else if (helenaRepositionYaw !== null) {
      // Corre de frente até a nova posição tática antes de ajoelhar e mirar!
      targetYaw = helenaRepositionYaw;
    } else if (hero.id === 'helena' && !isMoving && !isHelenaChanneling) {
      // Corpo em perfil/3/4 aberto para a câmera (como nas referências), deixando a arma e o rosto mirarem o inimigo!
      targetYaw = facing * 1.12;
    } else if (
      isNew3DHeros &&
      (isAttacking ||
        isHelenaChanneling ||
        (hero.id === 'bruna' && (hero.brunaThrowState || (hero.stabAnimTimer || 0) > 0)) ||
        (hero.id === 'thiago' && ((hero.slamTimer || 0) > 0 || hero.claudimCombo)) ||
        (hero.id === 'henrique' && (hero.slamTimer || 0) > 0)) &&
      aimTargetYaw !== null
    ) {
      targetYaw = aimTargetYaw;
    } else if (
      (hero.id === 'platini' || hero.id === 'mih' || isNew3DHeros) &&
      isMoving &&
      rig.moveHeadingYaw !== null &&
      !isAttacking &&
      !isHelenaChanneling &&
      !(hero.id === 'platini' && hero.platiniRapidState)
    ) {
      targetYaw = rig.moveHeadingYaw;
    } else if (hero.id === 'mih') {
      targetYaw = facing * (isMihActiveAction ? 0.58 : 0.52);
    } else if (hero.id === 'platini') {
      targetYaw = aimTargetYaw ?? facing * (isPlatiniCombatHold ? 1.38 : 1.15);
    } else if (hero.id === 'helena' || hero.id === 'wilhinha') {
      targetYaw = aimTargetYaw ?? facing * 1.12;
    } else if (isNew3DHeros) {
      targetYaw = aimTargetYaw ?? facing * (isAttacking || rig.aimHoldTimer > 0 ? 1.32 : 1.05);
    } else {
      targetYaw = facing * 0.72;
    }
    rig.yaw = dampAngle(rig.yaw, targetYaw, isMihComboActive || isAttacking ? 18 : 10, dt);

    const yawOffsetRad = THREE.MathUtils.degToRad(binding.yawOffsetDeg || 0);
    rig.wrapper.rotation.y = rig.yaw + yawOffsetRad;
    rig.inner.rotation.y = 0;

    if (rig.mixer && rig.modelId === 'builtin_mih_3d' && rig.actionsByName.size > 0) {
      // Mirsileide oficial (police_officer_3d.glb):
      // pull = chicote 3D real na mão direita (pitch_baseball 1.0x)
      // chute_frontal_02 = front_kick_01 (2 chutes em 1.0x natural!)
      // golpe_lateral = front_kick_02 (chute alto único dobrado em 1.0x natural!)
      const override = (hero.mihAnimOverrideTimer || 0) > 0 ? hero.mihAnimOverride : null;
      const whipAct = hero.mihActionState;
      let playedClip = false;
      let showPistol = true;
      let showWhip = false;

      let meiaLuaProg: number | null = null;
      if (hero.dead || override === 'morto') {
        playedClip = playNamedClip(rig, 'fall', {
          key: 'mih_dead',
          loop: false,
          clamp: true,
          timeScale: 1.0,
          fade: 0.14,
        });
        showPistol = false;
      } else if (hero.mihDancing || override === 'danca') {
        playedClip = playNamedClip(rig, 'dance_01', {
          key: 'mih_dance',
          loop: true,
          timeScale: 1.0,
          fade: 0.2,
        });
        showPistol = false;
      } else if (whipAct) {
        if (whipAct.phase === 'pull') {
          // Base estável para a pose procedural de costas pegando o chicote na cintura e esticando o braço direito
          playedClip = playNamedClip(rig, 'fire', {
            key: 'mih_whip_pull_base',
            loop: true,
            timeScale: 1.0,
            pauseAt: 0.04,
            fade: 0.1,
          });
          showWhip = true;
          showPistol = false;
        } else {
          // Sem soco/windup: vai DIRETO para a meia-lua giratória 360°!
          const kDur = Math.max(0.1, whipAct.kickDuration || 1.25);
          meiaLuaProg = Math.max(0, Math.min(1, 1 - whipAct.timer / kDur));
          playedClip = playNamedClip(rig, 'fire', {
            key: 'mih_meialua_base',
            loop: true,
            timeScale: 1.0,
            pauseAt: 0.04,
            fade: 0.08,
          });
          showPistol = false;
          showWhip = false;
        }
      } else if (override === 'chute_frontal_02' || override === 'kick') {
        playedClip = playNamedClip(rig, 'front_kick_01', {
          key: 'mih_kick_front',
          loop: false,
          clamp: true,
          startAt: 0.3,
          timeScale: 1.0,
          fade: 0.14,
        });
        showPistol = false;
      } else if (override === 'golpe_lateral') {
        const dur = Math.max(0.1, 1.38);
        meiaLuaProg = Math.max(0, Math.min(1, 1 - (hero.mihAnimOverrideTimer || 0) / dur));
        playedClip = playNamedClip(rig, 'fire', {
          key: 'mih_meialua_base',
          loop: true,
          timeScale: 1.0,
          pauseAt: 0.04,
          fade: 0.08,
        });
        showPistol = false;
      } else if (override === 'arremesso_beisebol' || override === 'throw') {
        playedClip = playNamedClip(rig, 'pitch_baseball', {
          key: 'mih_throw',
          loop: false,
          clamp: true,
          startAt: 1.15,
          timeScale: 1.25,
          fade: 0.14,
        });
        showPistol = false;
      } else if (override === 'mortal') {
        playedClip = playNamedClip(rig, 'flip', {
          key: 'mih_flip',
          loop: false,
          clamp: true,
          timeScale: 1.35,
          fade: 0.12,
        });
        showPistol = false;
      } else if (override === 'mergulhar' || override === 'stepOut') {
        playedClip = playNamedClip(rig, 'dive', {
          key: 'mih_dive',
          loop: false,
          clamp: true,
          startAt: 0.35,
          timeScale: 1.5,
          fade: 0.12,
        });
        showPistol = false;
      }
      // Efeito/animação de dano da Mirsileide ('aterrorizado'/'cair') desativado a pedido do jogador

      if (!playedClip) {
        const moveSpeedM = Math.hypot(rig.smoothVx, rig.smoothVy);
        if (isMoving && override !== 'attack') {
          const wantRunM = moveSpeedM > 55;
          playedClip = playNamedClip(rig, wantRunM ? 'run' : 'walk', {
            key: wantRunM ? 'mih_run' : 'mih_walk',
            loop: true,
            timeScale: wantRunM ? 1.2 : 1.08,
            fade: 0.18,
          });
        } else {
          const isFiringMih = override === 'attack' || isAttacking || rig.aimHoldTimer > 0;
          playedClip = playNamedClip(rig, 'fire', {
            key: 'mih_fire',
            loop: true,
            timeScale: isFiringMih ? 1.15 : 0.4,
            fade: 0.16,
          });
        }
      }

      if (playedClip) {
        rig.mixer.update(dt);
      }

      const recoil01 =
        (hero.basicStrikeTimer || 0) > 0
          ? Math.pow(Math.min(1, (hero.basicStrikeTimer || 0) / 0.22), 1.4)
          : 0;

      // Aplica a pose exata da Mirsileide: meia-lua 360° limpa, chicote de costas com braço direito esticado,
      // ou postura aberta 3/4 atirando com uma mão e outra visível atrás!
      let meiaLuaLift = 0;
      if (meiaLuaProg !== null) {
        meiaLuaLift = applyMihMeiaLuaSpinKick(rig, meiaLuaProg);
      } else if (whipAct && whipAct.phase === 'pull') {
        const pullProg = Math.max(0, Math.min(1, 1 - whipAct.timer / 1.15));
        rig.inner.rotation.y = 0;
        applyMihWhipPullPose(rig, pullProg, facing);
      } else if (
        showPistol &&
        !hero.dead &&
        (!isMoving || override === 'attack') &&
        !hero.mihDancing &&
        (!override || override === 'attack')
      ) {
        rig.inner.rotation.y = 0;
        let aimDx = facing;
        let aimDy = 0;
        if (hero.lastTargetX != null && hero.lastTargetY != null && stateTime - (hero.lastTargetTime ?? -999) < 1.5) {
          const dx = hero.lastTargetX - hero.x;
          const dy = hero.lastTargetY - 22 - (hero.y - 62);
          const d = Math.hypot(dx, dy);
          if (d > 6) {
            aimDx = dx / d;
            aimDy = dy / d;
          }
        }
        applyMihOpenStancePistolAim(rig, recoil01, facing, aimDx, aimDy);
      } else {
        rig.inner.rotation.y = 0;
      }

      if (rig.mihPistolObj) {
        rig.mihPistolObj.visible = showPistol;
        rig.mihPistolObj.position.z = 0.008 - recoil01 * 0.018;
      }
      if (rig.mihWhipObj) {
        rig.mihWhipObj.visible = showWhip;
      }
      if (rig.pistolMuzzleFlash) {
        rig.pistolMuzzleFlash.visible = showPistol && recoil01 > 0.56;
        if (rig.pistolMuzzleFlash.visible) {
          rig.pistolMuzzleFlash.scale.setScalar(0.85 + Math.random() * 0.45);
          rig.pistolMuzzleFlash.rotation.x = Math.random() * Math.PI * 2;
        }
      }
      rig.inner.position.y =
        meiaLuaProg !== null
          ? meiaLuaLift
          : playedClip && !isMoving && !hero.dead && !override && !whipAct
            ? Math.sin(stateTime * 2.8) * 0.012
            : 0;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixer && rig.modelId === 'builtin_platini_3d' && rig.actionsByName.size > 0) {
      // Platini oficial (platini_3d.glb): 7 animações reais + troca Rifle <-> Pistola na mão direita!
      const isCasting = Boolean(hero.platiniCastState);
      const isDashing = Boolean(hero.platiniDashState);
      const isRapid = Boolean(hero.platiniRapidState);
      const isFiring =
        isRapid ||
        Boolean(hero.platiniRiflePending) ||
        isAttacking ||
        (hero.platiniRecoilTimer || 0) > 0;
      let hideWeapons = false;
      let verticalLift = 0;

      if (hero.dead) {
        playNamedClip(rig, 'defeat_03', {
          key: 'platini_dead',
          loop: false,
          clamp: true,
          timeScale: 1.0,
          fade: 0.14,
        });
        hideWeapons = true;
      } else if (isCasting) {
        playNamedClip(rig, 'fold_arms', {
          key: `platini_cast_${hero.platiniCastState?.which || 1}`,
          loop: true,
          timeScale: 1.0,
          fade: 0.18,
        });
        hideWeapons = true;
      } else if (isDashing && hero.platiniDashState) {
        // Salto / mergulho tático (estilo Miraculous Ladybug) sem estrelinha e centralizado no quadrante!
        const ds = hero.platiniDashState;
        const p = Math.min(1, ds.timer / Math.max(0.05, ds.duration));
        playNamedClip(rig, 'dive', {
          key: 'platini_dash_dive',
          loop: false,
          clamp: true,
          startAt: 0.38,
          timeScale: 3.4,
          fade: 0.1,
        });
        verticalLift = Math.sin(p * Math.PI) * 0.42;
        hideWeapons = true;
      } else if (hero.platiniMoveState === 'run' || (isMoving && !isRapid && !hero.platiniRiflePending)) {
        playNamedClip(rig, 'run', {
          key: 'platini_run',
          loop: true,
          timeScale: 1.28,
          fade: 0.2,
        });
      } else if (hero.platiniMoveState === 'walk' && !isRapid && !hero.platiniRiflePending) {
        playNamedClip(rig, 'walk', {
          key: 'platini_walk',
          loop: true,
          timeScale: 1.0,
          fade: 0.22,
        });
      } else if (isFiring && !isMoving) {
        playNamedClip(rig, 'fire', {
          key: isRapid ? 'platini_fire_pistol' : 'platini_fire_rifle',
          loop: true,
          timeScale: isRapid ? 1.5 : 1.15,
          fade: 0.16,
        });
      } else if (hero.platiniMoveState === 'walk' || isMoving) {
        playNamedClip(rig, 'walk', {
          key: 'platini_walk',
          loop: true,
          timeScale: 1.0,
          fade: 0.22,
        });
      } else {
        playNamedClip(rig, 'fire', {
          key: 'platini_idle_ready',
          loop: true,
          timeScale: 1.0,
          pauseAt: 0.04,
          fade: 0.22,
        });
        verticalLift = Math.sin(stateTime * 2.8) * 0.014;
      }

      rig.mixer.update(dt);

      const usePistol = isRapid;
      if (rig.rifleObj) rig.rifleObj.visible = !hideWeapons && !usePistol;
      if (rig.pistolObj) rig.pistolObj.visible = !hideWeapons && usePistol;

      const recoilOn = (hero.platiniRecoilTimer || 0) > 0.05 || (hero.basicStrikeTimer || 0) > 0.12;
      if (rig.rifleMuzzleFlash) {
        rig.rifleMuzzleFlash.visible = !hideWeapons && !usePistol && recoilOn;
        if (rig.rifleMuzzleFlash.visible) {
          rig.rifleMuzzleFlash.scale.setScalar(0.85 + Math.random() * 0.5);
          rig.rifleMuzzleFlash.rotation.x = Math.random() * Math.PI * 2;
        }
      }
      if (rig.pistolMuzzleFlash) {
        const pistolFiring = hero.platiniRapidState?.phase === 'firing' && (hero.platiniRecoilTimer || 0) > 0.03;
        rig.pistolMuzzleFlash.visible = !hideWeapons && usePistol && pistolFiring;
        if (rig.pistolMuzzleFlash.visible) {
          rig.pistolMuzzleFlash.scale.setScalar(0.85 + Math.random() * 0.45);
          rig.pistolMuzzleFlash.rotation.x = Math.random() * Math.PI * 2;
        }
      }

      rig.inner.position.y = verticalLift;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixer && rig.modelId === 'builtin_bruna_3d' && rig.actionsByName.size > 0) {
      const moveSpeed = Math.hypot(rig.smoothVx, rig.smoothVy);
      let verticalLift = 0;
      let forwardLunge = 0;

      if (hero.dead) {
        playNamedClip(rig, 'defeat_03', {
          key: 'bruna_dead',
          loop: false,
          clamp: true,
          timeScale: 1.0,
          fade: 0.14,
        });
      } else if (hero.brunaFlipState) {
        // Mortal acrobático para alcançar rapidamente inimigos distantes!
        const fs = hero.brunaFlipState;
        const p = Math.min(1, fs.timer / Math.max(0.05, fs.duration));
        const hasFlip = playNamedClip(rig, 'flip', {
          key: 'bruna_mortal_flip',
          loop: false,
          clamp: true,
          startAt: 1.15,
          timeScale: 2.9,
          fade: 0.09,
        });
        if (!hasFlip) {
          playNamedClip(rig, 'dive', {
            key: 'bruna_mortal_dive',
            loop: false,
            clamp: true,
            startAt: 0.35,
            timeScale: 2.5,
            fade: 0.09,
          });
        }
        verticalLift = Math.sin(p * Math.PI) * 0.58;
      } else if (hero.brunaThrowState) {
        // Arremesso de adaga: pitch_baseball respeitando o tempo natural (1.0x) sem acelerar!
        playNamedClip(rig, 'pitch_baseball', {
          key: 'bruna_throw',
          loop: false,
          clamp: true,
          startAt: 0.9,
          timeScale: 1.0,
          fade: 0.14,
        });
      } else if ((hero.spinTimer || 0) > 0) {
        // Skill 2: chute giratório 360° ágil com adagas abertas
        playNamedClip(rig, 'front_kick_02', {
          key: 'bruna_spin_kick',
          loop: true,
          timeScale: 1.45,
          fade: 0.12,
        });
      } else if ((hero.stabAnimTimer || 0) > 0 || isAttacking) {
        // Estocadas alternadas limpas e corte cruzado curto à frente (ritmo exato do DPS)
        const stabScale = Math.max(0.88, Math.min(3.8, (hero.attackRate || 1.0) * 0.95));
        const hasStab = playNamedClip(rig, 'bruna_knife_stab', {
          key: 'bruna_knife_stab',
          loop: true,
          timeScale: stabScale,
          fade: 0.08,
        });
        if (!hasStab) {
          playNamedClip(rig, 'walk', {
            key: 'bruna_idle',
            loop: true,
            pauseAt: 0.05,
            fade: 0.14,
          });
        }
      } else if (!isMoving && rig.aimHoldTimer > 0) {
        // Guarda assassina viva em alerta entre combos
        const hasIdle = rig.actionsByName.has('bruna_assassin_idle');
        playNamedClip(rig, hasIdle ? 'bruna_assassin_idle' : 'bruna_knife_stab', {
          key: 'bruna_knife_guard',
          loop: true,
          ...(hasIdle ? { timeScale: 1.28 } : { pauseAt: 0.0 }),
          fade: 0.12,
        });
      } else if (isMoving) {
        const wantRun = moveSpeed > 85 || hero.frenzyActive;
        playNamedClip(rig, wantRun ? 'run' : 'walk', {
          key: wantRun ? 'bruna_run' : 'bruna_walk',
          loop: true,
          timeScale: wantRun ? 1.38 : 1.22,
          fade: 0.18,
        });
      } else {
        // Postura de guarda/idle assassina com adagas duplas e respiração natural
        const hasIdle = rig.actionsByName.has('bruna_assassin_idle');
        playNamedClip(rig, hasIdle ? 'bruna_assassin_idle' : 'walk', {
          key: 'bruna_idle',
          loop: true,
          ...(hasIdle ? { timeScale: 1.0 } : { pauseAt: 0.05 }),
          fade: 0.22,
        });
        if (!hasIdle) {
          verticalLift = Math.sin(stateTime * 2.8) * 0.012;
        }
      }

      rig.mixer.update(dt);

      // Impulso físico para frente sincronizado com as estocadas e o corte em X das adagas reais!
      if (!hero.dead && rig.activeClipKey === 'bruna_knife_stab' && rig.activeClipAction) {
        const clipDur = Math.max(0.1, rig.activeClipAction.getClip().duration);
        const u = ((rig.activeClipAction.time % clipDur) + clipDur) % clipDur / clipDur;
        const rightStab = Math.exp(-Math.pow((u - 0.25) / 0.065, 2)) * 0.22;
        const leftSlash = Math.exp(-Math.pow((u - 0.51) / 0.065, 2)) * 0.16;
        const xRend = Math.exp(-Math.pow((u - 0.78) / 0.075, 2)) * 0.28;
        const coil1 = Math.exp(-Math.pow((u - 0.12) / 0.055, 2)) * -0.06;
        const coil2 = Math.exp(-Math.pow((u - 0.65) / 0.055, 2)) * -0.06;
        forwardLunge = rightStab + leftSlash + xRend + coil1 + coil2;
      }

      rig.inner.position.y = verticalLift;
      rig.inner.position.z = forwardLunge;
      rig.inner.rotation.y = 0;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixer && rig.modelId === 'builtin_claudim_3d' && rig.actionsByName.size > 0) {
      let spinY = 0;
      let verticalLift = 0;

      if (hero.dead) {
        playNamedClip(rig, 'defeat_03', {
          key: 'claudim_dead',
          loop: false,
          clamp: true,
          timeScale: 1.0,
          fade: 0.14,
        });
      } else if (hero.ultCycloneState) {
        playNamedClip(rig, 'front_kick_02', {
          key: 'claudim_cyclone',
          loop: true,
          timeScale: 1.7,
          fade: 0.1,
        });
        spinY = stateTime * 21;
      } else if (hero.claudimAerialKick || hero.claudimReviveSlam || (hero.jumpArc || 0) > 2) {
        playNamedClip(rig, 'flip', {
          key: 'claudim_flip',
          loop: false,
          clamp: true,
          timeScale: 2.0,
          fade: 0.1,
        });
        verticalLift = Math.min(0.42, (hero.jumpArc || 0) * 0.008);
      } else if (hero.claudimCombo) {
        playNamedClip(rig, 'front_kick_01', {
          key: 'claudim_combo',
          loop: true,
          startAt: 0.25,
          timeScale: 1.65,
          fade: 0.1,
        });
      } else if ((hero.slamTimer || 0) > 0 || isAttacking) {
        // Sequência de capoeira: chute frontal 1 → chute rotativo 2 → golpe de guarda (crossfade suave)
        const capoeiraCycle = Math.floor(stateTime * 1.9) % 3;
        const capoeiraClip =
          capoeiraCycle === 0
            ? 'front_kick_01'
            : capoeiraCycle === 1
              ? 'front_kick_02'
              : 'box_02';
        playNamedClip(rig, capoeiraClip, {
          key: `claudim_capoeira_${capoeiraClip}`,
          loop: true,
          startAt: capoeiraClip === 'front_kick_01' ? 0.15 : 0.0,
          timeScale:
            capoeiraClip === 'box_02' ? 1.45 : capoeiraClip === 'front_kick_01' ? 1.45 : 1.35,
          fade: 0.16,
        });
      } else if (isMoving) {
        playNamedClip(rig, 'run', {
          key: 'claudim_ginga_move',
          loop: true,
          timeScale: 1.18,
          fade: 0.18,
        });
      } else {
        // Ginga de Capoeira real no esqueleto (paralela → recuo alternado → guarda no rosto → contrapeso)
        const hasRealGinga = rig.actionsByName.has('claudim_ginga');
        playNamedClip(rig, hasRealGinga ? 'claudim_ginga' : 'box_02', {
          key: 'claudim_ginga_base',
          loop: true,
          ...(hasRealGinga ? { timeScale: 1.05 } : { pauseAt: 0.15 }),
          fade: 0.22,
        });
        if (!hasRealGinga) {
          verticalLift = Math.abs(Math.sin(stateTime * 3.4)) * 0.022;
          spinY = Math.sin(stateTime * 2.2) * 0.14;
        }
      }

      rig.mixer.update(dt);
      rig.inner.position.y = verticalLift;
      rig.inner.rotation.y = spinY;
      rig.inner.rotation.z =
        !isMoving && !isAttacking && !hero.ultCycloneState && !rig.actionsByName.has('claudim_ginga')
          ? Math.sin(stateTime * 3.4) * 0.04
          : 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixer && rig.modelId === 'builtin_junim_3d' && rig.actionsByName.size > 0) {
      const moveSpeed = Math.hypot(rig.smoothVx, rig.smoothVy);
      let junimSpinY = 0;
      const ju = hero.junimUltState;

      if (hero.dead) {
        playNamedClip(rig, 'defeat_03', {
          key: 'junim_dead',
          loop: false,
          clamp: true,
          timeScale: 1.0,
          fade: 0.14,
        });
      } else if (ju) {
        if (ju.phase === 'jump_stun') {
          playNamedClip(rig, 'jump', {
            key: 'junim_ult_jump',
            loop: false,
            clamp: true,
            timeScale: 1.9,
            fade: 0.08,
          });
        } else if (ju.phase === 'run_to_sign') {
          playNamedClip(rig, 'run', {
            key: 'junim_ult_run',
            loop: true,
            timeScale: 1.48,
            fade: 0.1,
          });
        } else if (ju.phase === 'climb') {
          // Executa o clipe real completo 'climb' (3.46s) em ~1.65s com altura controlada sem teleporte
          playNamedClip(rig, 'climb', {
            key: 'junim_ult_climb',
            loop: false,
            clamp: true,
            timeScale: 2.05,
            fade: 0.08,
          });
        } else if (ju.phase === 'spin') {
          // Pose confiante firme em cima do RANK MOEDAS enquanto o wrapper vira de frente para a tela (yaw -> 0)!
          const ok = playNamedClip(rig, 'angry_03', {
            key: 'junim_ult_top_pose',
            loop: false,
            clamp: true,
            startAt: 0.25,
            timeScale: 1.25,
            fade: 0.14,
          });
          if (!ok) {
            playNamedClip(rig, 'standing_relax', {
              key: 'junim_ult_top_relax',
              loop: true,
              timeScale: 1.0,
              fade: 0.14,
            });
          }
          junimSpinY = 0;
        } else {
          playNamedClip(rig, 'jump_down', {
            key: 'junim_ult_slam',
            loop: false,
            clamp: true,
            startAt: 0.1,
            timeScale: 1.48,
            fade: 0.08,
          });
        }
      } else if ((hero.fortressTimer || 0) > 0) {
        // Refletir ativo: animação real de flexão ('press-up') do junim_3d.glb durante toda a duração do efeito!
        const okPushUp = playNamedClip(rig, 'press-up', {
          key: 'junim_fortress_press_up',
          loop: true,
          timeScale: 1.25,
          fade: 0.14,
        });
        if (!okPushUp) {
          playNamedClip(rig, 'angry_03', {
            key: 'junim_fortress',
            loop: true,
            timeScale: 1.15,
            fade: 0.16,
          });
        }
      } else if ((hero.slamTimer || 0) > 0 || isAttacking) {
        const useSlash = Math.floor(stateTime * 2.2) % 2 === 1;
        playNamedClip(rig, useSlash ? 'slash' : 'chop', {
          key: useSlash ? 'junim_slash' : 'junim_chop',
          loop: true,
          startAt: 0.4,
          timeScale: 2.0,
          fade: 0.1,
        });
      } else if (isMoving) {
        const wantRun = moveSpeed > 70;
        playNamedClip(rig, wantRun ? 'run' : 'swagger', {
          key: wantRun ? 'junim_run' : 'junim_swagger',
          loop: true,
          timeScale: wantRun ? 1.15 : 1.25,
          fade: 0.18,
        });
      } else {
        const ok = playNamedClip(rig, 'standing_relax', {
          key: 'junim_idle',
          loop: true,
          timeScale: 1.0,
          fade: 0.22,
        });
        if (!ok) {
          playNamedClip(rig, 'wait', {
            key: 'junim_wait',
            loop: true,
            timeScale: 1.0,
            fade: 0.22,
          });
        }
      }

      rig.mixer.update(dt);
      rig.inner.position.y = 0;
      rig.inner.rotation.y = junimSpinY;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixer && rig.modelId === 'builtin_helena_3d' && rig.actionsByName.size > 0) {
      // Helena:
      // - Skills (rain/stun): clipe original 'shoot' do helena_3d.glb 100% LIVRE (reposiciona e ajoelha para conjurar!)
      // - Movimento: walk/run retargetados do Platini (segurando a besta com uma mão só)
      // - Ataque básico / pronta: corpo de perfil/3/4 pra nós, pose firme de duas mãos ('platini_fire'),
      //   com arma e rosto (Neck/Head) voltados direto para o inimigo como nas referências!
      const isCastingSkill = hero.channelType === 'rain' || hero.channelType === 'stun';
      const isDrawingShot = !isMoving && !isCastingSkill && Boolean(hero.helenaShotPending);
      const isFiring = !isMoving && !isCastingSkill && (isDrawingShot || isAttacking);
      const showCrossbow = !hero.dead;
      const hasPlatiniFire = rig.actionsByName.has('platini_fire');
      const hasPlatiniRun = rig.actionsByName.has('platini_run');
      const hasPlatiniWalk = rig.actionsByName.has('platini_walk');
      const moveSpeedH = Math.hypot(rig.smoothVx, rig.smoothVy);
      let helenaLift = 0;

      if (hero.dead) {
        playNamedClip(rig, 'fall', {
          key: 'helena_dead',
          loop: false,
          clamp: true,
          timeScale: 1.0,
          fade: 0.14,
        });
      } else if (isCastingSkill) {
        // Animação original 'shoot' (0.2s -> 1.63s = corrida real de reposicionamento em ~0.99s, depois ajoelha e atira!)
        playNamedClip(rig, 'shoot', {
          key: `helena_skill_${hero.channelType}`,
          loop: false,
          clamp: true,
          startAt: 0.2,
          timeScale: 1.45,
          fade: 0.14,
        });
      } else if (isMoving) {
        const wantRun = moveSpeedH > 55;
        if (wantRun && hasPlatiniRun) {
          playNamedClip(rig, 'platini_run', {
            key: 'helena_p_run',
            loop: true,
            timeScale: 1.24,
            fade: 0.18,
          });
        } else if (hasPlatiniWalk) {
          playNamedClip(rig, 'platini_walk', {
            key: 'helena_p_walk',
            loop: true,
            timeScale: 1.05,
            fade: 0.2,
          });
        } else {
          playNamedClip(rig, 'run', {
            key: 'helena_run',
            loop: true,
            timeScale: 1.18,
            fade: 0.16,
          });
        }
      } else {
        // Parada (pronta ou atirando): mesma pose firme 'platini_fire' em loop suave
        // (SEM pauseAt nem rotação acumulativa de pescoço/cabeça — zero snapping e zero torção!).
        if (hasPlatiniFire) {
          playNamedClip(rig, 'platini_fire', {
            key: 'helena_p_fire',
            loop: true,
            timeScale: isFiring ? 1.18 : 0.42,
            fade: 0.16,
          });
          if (!isFiring) {
            helenaLift = Math.sin(stateTime * 2.6) * 0.008;
          }
        } else {
          playNamedClip(rig, 'idle', {
            key: 'helena_base_stand',
            loop: true,
            timeScale: 1.0,
            fade: 0.18,
          });
        }
      }

      rig.mixer.update(dt);

      const helenaRecoil01 =
        !isDrawingShot && !isMoving && !isCastingSkill && (hero.basicStrikeTimer || 0) > 0
          ? Math.pow(Math.min(1, (hero.basicStrikeTimer || 0) / 0.22), 1.35)
          : 0;

      if (rig.helenaCrossbowObj) {
        rig.helenaCrossbowObj.visible = showCrossbow;
        // Leve recuo na besta preservando o palmPos.z original (0.01) na mão direita
        rig.helenaCrossbowObj.position.z = 0.01 - helenaRecoil01 * 0.022;
      }
      const helenaPlantedSkill =
        isCastingSkill && (hero.helenaRepositionX == null || helenaChannelElapsed >= 0.72);
      if (rig.helenaCrossbowFlash) {
        rig.helenaCrossbowFlash.visible =
          showCrossbow && !isMoving && (helenaRecoil01 > 0.45 || helenaPlantedSkill);
        if (rig.helenaCrossbowFlash.visible) {
          rig.helenaCrossbowFlash.scale.setScalar(0.8 + Math.random() * 0.4);
          rig.helenaCrossbowFlash.rotation.x = Math.random() * Math.PI * 2;
        }
      }

      rig.inner.position.y = helenaLift;
      rig.inner.position.z = 0;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixer && rig.modelId === 'builtin_wilhinha_3d' && rig.actionsByName.size > 0) {
      const isCastingPoison = (hero.wilhinhaCastTimer || 0) > 0.04;
      const isFiringWater = !isMoving && ((hero.wilhinhaShotTimer || 0) > 0.04 || isAttacking);
      const showGun = !hero.dead && !isCastingPoison;
      const hasPlatiniFire = rig.actionsByName.has('platini_fire');
      const hasPlatiniRun = rig.actionsByName.has('platini_run');
      const hasPlatiniWalk = rig.actionsByName.has('platini_walk');
      const hasPitch = rig.actionsByName.has('pitch_baseball');
      const moveSpeedH = Math.hypot(rig.smoothVx, rig.smoothVy);
      let wLift = 0;

      if (isCastingPoison && hasPitch) {
        // Pose de arremessador de beisebol ao lançar a Bexiga d'Água Venenosa!
        playNamedClip(rig, 'pitch_baseball', {
          key: 'wilhinha_pitch_balloon',
          loop: false,
          clamp: true,
          startAt: 0.92,
          timeScale: 1.15,
          fade: 0.1,
        });
      } else if (isMoving) {
        if (moveSpeedH > 55 && hasPlatiniRun) {
          playNamedClip(rig, 'platini_run', {
            key: 'wilhinha_p_run',
            loop: true,
            timeScale: 1.2,
            fade: 0.16,
          });
        } else if (hasPlatiniWalk) {
          playNamedClip(rig, 'platini_walk', {
            key: 'wilhinha_p_walk',
            loop: true,
            timeScale: 1.05,
            fade: 0.18,
          });
        } else {
          playNamedClip(rig, 'run', {
            key: 'wilhinha_run',
            loop: true,
            timeScale: 1.12,
            fade: 0.16,
          });
        }
      } else if (hasPlatiniFire) {
        // Pose firme de empunhadura dupla (duas mãos) para atirar água com a pistola B36!
        playNamedClip(rig, 'platini_fire', {
          key: 'wilhinha_p_fire',
          loop: true,
          timeScale: isFiringWater ? 1.25 : 0.35,
          fade: 0.14,
        });
        if (!isFiringWater) {
          wLift = Math.sin(stateTime * 2.5) * 0.008;
        }
      } else {
        playNamedClip(rig, 'run', {
          key: 'wilhinha_idle',
          loop: true,
          timeScale: 0.15,
          fade: 0.16,
        });
      }

      rig.mixer.update(dt);

      const recoil01 =
        !isMoving && (hero.wilhinhaShotTimer || 0) > 0
          ? Math.pow(Math.min(1, (hero.wilhinhaShotTimer || 0) / 0.24), 1.3)
          : 0;
      if (rig.wilhinhaGunObj) {
        rig.wilhinhaGunObj.visible = showGun;
        rig.wilhinhaGunObj.position.z = 0.01 - recoil01 * 0.025;
      }
      if (rig.wilhinhaGunFlash) {
        rig.wilhinhaGunFlash.visible = showGun && !isMoving && (recoil01 > 0.35 || isCastingPoison);
        if (rig.wilhinhaGunFlash.visible) {
          const fMat = (rig.wilhinhaGunFlash as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
          if (fMat && 'color' in fMat) {
            fMat.color.set(isCastingPoison ? '#4ade80' : '#22d3ee');
          }
          rig.wilhinhaGunFlash.scale.setScalar(0.85 + Math.random() * 0.45);
          rig.wilhinhaGunFlash.rotation.x = Math.random() * Math.PI * 2;
        }
      }
      rig.inner.position.y = wLift;
      rig.inner.position.z = 0;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixer) {
      const wantAnim: 'idle' | 'walk' | 'attack' =
        isAttacking && rig.attackAction ? 'attack' : isMoving && rig.walkAction ? 'walk' : 'idle';
      if (wantAnim !== rig.currentAnim) {
        const nextAct =
          wantAnim === 'attack'
            ? rig.attackAction
            : wantAnim === 'walk'
              ? rig.walkAction
              : rig.idleAction;
        const prevAct =
          rig.currentAnim === 'attack'
            ? rig.attackAction
            : rig.currentAnim === 'walk'
              ? rig.walkAction
              : rig.idleAction;
        if (nextAct) {
          if (prevAct && prevAct !== nextAct) prevAct.fadeOut(0.16);
          nextAct.reset().fadeIn(0.16).play();
          rig.currentAnim = wantAnim;
        }
      }
      rig.mixer.update(dt);
      rig.inner.position.y = 0;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mihDual) {
      const rawOverride = hero.id === 'mih' && (hero.mihAnimOverrideTimer || 0) > 0 ? hero.mihAnimOverride : null;
      const override = rawOverride === 'aterrorizado' || rawOverride === 'cair' ? null : rawOverride;
      const holdAim = hero.id === 'mih' && rig.aimHoldTimer > 0 && !isMoving;
      const wantAnim: MixamoAnimState = hero.dead
        ? 'morto'
        : override
          ? override
          : hero.mihDancing
            ? 'danca'
            : isMoving
              ? 'walk'
              : holdAim
                ? 'attack'
                : 'idle';
      const recoil01 =
        hero.id === 'mih' && !hero.dead && (hero.basicStrikeTimer || 0) > 0
          ? Math.pow(Math.min(1, (hero.basicStrikeTimer || 0) / 0.22), 1.4)
          : 0;
      const isBackpedaling =
        hero.id === 'mih' && !hero.dead && isMoving && (hero.moveDirX || 0) !== 0 && hero.moveDirX !== facing;
      rig.mihDual.setFacingSign(facing);
      rig.mihDual.setKickStyle(hero.mihActionState?.kickStyle || hero.mihNextKickStyle || 'chute_frontal_02');
      rig.mihDual.setAttackRate(hero.attackRate || 1.15);
      rig.mihDual.setBackpedaling(isBackpedaling);
      rig.mihDual.setAttackRecoil(recoil01);
      rig.mihDual.setState(wantAnim);
      rig.mihDual.update(dt);
      rig.inner.position.y = 0;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else if (rig.mixamo) {
      const rawOverride = hero.id === 'mih' && (hero.mihAnimOverrideTimer || 0) > 0 ? hero.mihAnimOverride : null;
      const override = rawOverride === 'aterrorizado' || rawOverride === 'cair' ? null : rawOverride;
      const holdAim = hero.id === 'mih' && rig.aimHoldTimer > 0 && !isMoving;
      const wantAnim: MixamoAnimState =
        override
          ? override
          : isMoving
            ? 'walk'
            : holdAim
              ? 'attack'
              : 'idle';
      // Pulso exato do recuo sincronizado com cada tiro (basicStrikeTimer começa em ~0.22 e zera)
      const recoil01 =
        hero.id === 'mih' && (hero.basicStrikeTimer || 0) > 0
          ? Math.pow(Math.min(1, (hero.basicStrikeTimer || 0) / 0.22), 1.4)
          : 0;
      rig.mixamo.setFacingSign(facing);
      rig.mixamo.setAttackRecoil(recoil01);
      rig.mixamo.setState(wantAnim);
      rig.mixamo.update(dt);
      if (rig.pistolMuzzleFlash) {
        rig.pistolMuzzleFlash.visible = recoil01 > 0.58;
        if (rig.pistolMuzzleFlash.visible) {
          const s = 0.85 + Math.random() * 0.45;
          rig.pistolMuzzleFlash.scale.setScalar(s);
          rig.pistolMuzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        }
      }
      rig.inner.position.y = 0;
      rig.inner.rotation.z = 0;
      rig.inner.rotation.x = 0;
    } else {
      // Movimento vivo para GLBs estáticos sem esqueleto
      const breath = Math.sin(stateTime * 3.4) * 0.025;
      const walkBob = isMoving ? Math.abs(Math.sin(hero.animPhase * 1.4)) * 0.11 : 0;
      const attackKick = isAttacking ? Math.sin(Math.min(1, (hero.basicStrikeTimer || 0) / 0.22) * Math.PI) : 0;
      rig.inner.position.y = breath + walkBob;
      rig.inner.rotation.x = isMoving ? 0.09 : attackKick * 0.2;
      rig.inner.rotation.z = isMoving ? Math.sin(hero.animPhase * 1.4) * 0.05 : 0;
    }

    // Esconde todos os outros heróis 3D e renderiza apenas este em buffer transparente
    for (const [otherId, otherRig] of rigs.entries()) {
      otherRig.wrapper.visible = otherId === rigKey;
    }
    renderer.render(scene, camera);

    // Garante que as matrizes dos ossos e pontas de armas estejam 100% atualizadas neste frame
    rig.wrapper.updateMatrixWorld(true);
    const effectiveScale =
      renderScale && Number.isFinite(renderScale) && renderScale > 0.1
        ? renderScale
        : rig.lastRenderScale || 1.12;
    rig.lastRenderScale = effectiveScale;
    const sMult = Math.max(0.6, Math.min(2.0, binding.scale || 1));
    const dSize = 166 * (CAMERA_Z / BASE_CAMERA_Z) * sMult;
    const dX = -dSize / 2;
    const dY = -dSize * feetYRatio + 8;

    const projectWorldObjOffset = (obj: THREE.Object3D): { x: number; y: number } => {
      obj.getWorldPosition(_projVec);
      _projVec.project(camera as THREE.PerspectiveCamera);
      const uvX = (_projVec.x + 1) * 0.5;
      const uvY = (1 - _projVec.y) * 0.5;
      return {
        x: (dX + uvX * dSize) * effectiveScale,
        y: (dY + uvY * dSize) * effectiveScale,
      };
    };

    // Projeta a posição exata da mão direita 3D para a arena 2D (chicote e granada saem DA MÃO!)
    if (rig.mihRightHandBone) {
      const pOff = projectWorldObjOffset(rig.mihRightHandBone);
      rig.rightHandOffsetX = pOff.x;
      rig.rightHandOffsetY = pOff.y;
    }
    // Projeta a ponta EXATA do cano de TODAS as armas 3D (pistola, rifle, pistola de água, besta)!
    if (rig.pistolMuzzleFlash) {
      heroMuzzleOffsets.set(`${rigKey}:pistol`, projectWorldObjOffset(rig.pistolMuzzleFlash));
    }
    if (rig.rifleMuzzleFlash) {
      heroMuzzleOffsets.set(`${rigKey}:rifle`, projectWorldObjOffset(rig.rifleMuzzleFlash));
    }
    if (rig.wilhinhaGunFlash) {
      heroMuzzleOffsets.set(`${rigKey}:gun`, projectWorldObjOffset(rig.wilhinhaGunFlash));
    }
    if (rig.helenaCrossbowFlash) {
      heroMuzzleOffsets.set(`${rigKey}:crossbow`, projectWorldObjOffset(rig.helenaCrossbowFlash));
    }
    rig.wrapper.visible = false;

    if (rig.cachedCtx) {
      rig.cachedCtx.clearRect(0, 0, OFFSCREEN_SIZE, OFFSCREEN_SIZE);
      rig.cachedCtx.drawImage(renderer.domElement, 0, 0);
    }
  }

  // Compõe o frame 3D ampliado (CAMERA_Z=8.4) mantendo EXATAMENTE o mesmo tamanho visual e os pés cravados na sombra!
  const scaleMult = Math.max(0.6, Math.min(2.0, binding.scale || 1));
  const drawSize = 166 * (CAMERA_Z / BASE_CAMERA_Z) * scaleMult;
  const drawX = -drawSize / 2;
  const drawY = -drawSize * feetYRatio + 8;

  ctx.save();
  if (hero.hitFlash > 0) {
    ctx.shadowColor = '#fca5a5';
    ctx.shadowBlur = 14;
  } else if (hero.invulnTimer > 0) {
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 16;
  } else if (hero.isRivalBoss) {
    ctx.shadowColor = '#a855f7';
    ctx.shadowBlur = 12;
  }
  if (hero.isClone) {
    ctx.globalAlpha = 0.72;
  }
  ctx.drawImage(rig.cachedCanvas, drawX, drawY, drawSize, drawSize);
  ctx.restore();

  return true;
}

let helenaBoltSpriteCanvas: HTMLCanvasElement | null = null;
let helenaBoltLoading = false;
let helenaBoltFailed = false;

/**
 * Pré-renderiza a flecha/virote 3D oficial da Helena ("helena_bolt.glb") uma única vez
 * em um canvas 2D transparente (custo zero de WebGL por frame em jogo!).
 * A ponta afiada do modelo fica em -X, portanto giramos Y em PI para apontar para +X (direita).
 */
export function preloadHelenaBolt3DSprite(): void {
  if (helenaBoltSpriteCanvas || helenaBoltLoading || helenaBoltFailed) return;
  if (typeof document === 'undefined') return;
  helenaBoltLoading = true;

  fetch(HELENA_BOLT_GLB_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((buf) => {
      const tmpLoader = new GLTFLoader();
      tmpLoader.parse(
        buf,
        '',
        (gltf) => {
          const model = gltf.scene;
          void applyEmbeddedGlbTextureFallback(buf, model).finally(() => {
            const w = 256;
            const h = 64;
            let tmpRenderer: THREE.WebGLRenderer | null = null;
            let tmpEnv: THREE.Texture | null = null;
            try {
              const glCanvas = document.createElement('canvas');
              glCanvas.width = w;
              glCanvas.height = h;
              tmpRenderer = new THREE.WebGLRenderer({
                canvas: glCanvas,
                antialias: true,
                alpha: true,
              });
              tmpRenderer.outputColorSpace = THREE.SRGBColorSpace;
              tmpRenderer.toneMapping = THREE.ACESFilmicToneMapping;
              tmpRenderer.toneMappingExposure = 1.25;
              tmpRenderer.setPixelRatio(1);
              tmpRenderer.setSize(w, h, false);
              tmpRenderer.setClearColor(0x000000, 0);

              const tmpScene = new THREE.Scene();
              const pmrem = new THREE.PMREMGenerator(tmpRenderer);
              tmpEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
              tmpScene.environment = tmpEnv;
              pmrem.dispose();

              tmpScene.add(new THREE.HemisphereLight('#f8fafc', '#334155', 1.6));
              const key = new THREE.DirectionalLight('#fff7e6', 2.4);
              key.position.set(1.5, 2.8, 3.5);
              tmpScene.add(key);
              const rim = new THREE.DirectionalLight('#bef264', 1.2);
              rim.position.set(-2.0, -1.5, 2.0);
              tmpScene.add(rim);

              // Ponta em -X vira +X (direita), alinhada com ctx.rotate(angle)
              model.rotation.y = Math.PI;
              model.updateMatrixWorld(true);
              const box = new THREE.Box3().setFromObject(model);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);
              const s = 1.85 / Math.max(size.x, 0.001);
              model.scale.setScalar(s);
              model.position.set(-center.x * s, -center.y * s, -center.z * s);
              tmpScene.add(model);

              const aspect = w / h;
              const halfH = 0.28;
              const tmpCam = new THREE.OrthographicCamera(
                -halfH * aspect,
                halfH * aspect,
                halfH,
                -halfH,
                0.1,
                20
              );
              tmpCam.position.set(0, 0, 5);
              tmpCam.lookAt(0, 0, 0);

              tmpRenderer.render(tmpScene, tmpCam);

              const out = document.createElement('canvas');
              out.width = w;
              out.height = h;
              const outCtx = out.getContext('2d');
              if (outCtx) {
                outCtx.drawImage(glCanvas, 0, 0);
                helenaBoltSpriteCanvas = out;
              }
            } catch (err) {
              console.error('Erro ao pré-renderizar flecha 3D da Helena:', err);
              helenaBoltFailed = true;
            } finally {
              disposeObject3D(model);
              tmpEnv?.dispose();
              tmpRenderer?.forceContextLoss();
              tmpRenderer?.dispose();
              helenaBoltLoading = false;
            }
          });
        },
        (err) => {
          console.error('Erro ao processar helena_bolt.glb:', err);
          helenaBoltFailed = true;
          helenaBoltLoading = false;
        }
      );
    })
    .catch((err) => {
      console.error('Erro ao baixar helena_bolt.glb:', err);
      helenaBoltFailed = true;
      helenaBoltLoading = false;
    });
}

export function getHelenaBolt3DSprite(): HTMLCanvasElement | null {
  if (!helenaBoltSpriteCanvas && !helenaBoltLoading && !helenaBoltFailed) {
    preloadHelenaBolt3DSprite();
  }
  return helenaBoltSpriteCanvas;
}

let staggeredPreloadStarted = false;

export function preloadAllBuiltinHero3D(): void {
  if (staggeredPreloadStarted) return;
  if (!ensureEngine()) return;
  staggeredPreloadStarted = true;
  // Carrega 1 campeão 3D por vez em intervalos curtos para nunca travar a abertura da live
  const order: BoundHeroId[] = ['thiago', 'henrique', 'mih', 'helena', 'wilhinha', 'bruna', 'platini'];
  order.forEach((heroId, idx) => {
    window.setTimeout(() => {
      try {
        const binding = getEffectiveBinding(heroId);
        if (!binding) return;
        if (rigs.get(heroId)?.modelId === binding.modelId) return;
        if (loadingModelByHero.get(heroId) === binding.modelId) return;
        if (failedModelByHero.get(heroId) === binding.modelId) return;
        void loadRigForHero(heroId, binding, heroId);
      } catch {
        // Ignora erro isolado de carga de um modelo
      }
    }, idx * 750);
  });
}

export function isHero3DLoaded(heroId: string): boolean {
  const rig = rigs.get(heroId);
  return Boolean(rig);
}

export function disposeHero3DRuntime(): void {
  for (const id of Array.from(rigs.keys())) {
    removeHeroRig(id);
  }
  helenaBoltSpriteCanvas = null;
  helenaBoltLoading = false;
  helenaBoltFailed = false;
  envTex?.dispose();
  envTex = null;
  renderer?.forceContextLoss();
  renderer?.dispose();
  renderer = null;
  scene = null;
  camera = null;
  loader = null;
}
