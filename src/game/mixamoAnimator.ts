import * as THREE from 'three';

export type MixamoAnimState =
  | 'idle'
  | 'walk'
  | 'attack'
  | 'skill'
  | 'pose'
  | 'throw'
  | 'kick'
  | 'stepOut'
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
  | 'morto';

interface BoneRest {
  bone: THREE.Object3D;
  restLocalQuat: THREE.Quaternion;
  restWorldQuat: THREE.Quaternion;
  restWorldQuatInv: THREE.Quaternion;
  restLocalPos: THREE.Vector3;
}

const _qX = new THREE.Quaternion();
const _qY = new THREE.Quaternion();
const _qZ = new THREE.Quaternion();
const _deltaWorld = new THREE.Quaternion();
const _tmpQuat = new THREE.Quaternion();
const _rootWorldQuat = new THREE.Quaternion();
const _rootWorldQuatInv = new THREE.Quaternion();
const _boneWorldQuat = new THREE.Quaternion();
const _charX = new THREE.Vector3(1, 0, 0);
const _charY = new THREE.Vector3(0, 1, 0);
const _charZ = new THREE.Vector3(0, 0, 1);

const BONE_ALIASES = [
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
  'LeftToeBase',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase',
] as const;

type BoneKey = (typeof BONE_ALIASES)[number];

/**
 * Animador esquelético procedural para a Mih (rig Mixamo).
 * Regra crítica de topologia do modelo:
 * - A mão/braço ESQUERDO está fundida ao coldre da coxa esquerda por 273 triângulos contínuos.
 *   Por isso, LeftShoulder/LeftArm/LeftForeArm/LeftHand permanecem SEMPRE no repouso natural
 *   (mão apoiada com estilo no coldre/quadril, ZERO estiramento de short ou elástico!).
 * - O braço DIREITO está 100% livre (0 triângulos conectados à perna/quadril).
 *   Ele empunha a pistola tática 3D, estende na direção do inimigo com o corpo virado 3/4 para a câmera,
 *   e executa o recuo seco subindo a ponta da arma a cada disparo!
 */
export class MixamoProceduralAnimator {
  private bones = new Map<BoneKey, BoneRest>();
  private state: MixamoAnimState = 'idle';
  private time = 0;
  private stateTime = 0;
  private hasBones = false;
  private hipsBaseScaleY = 1;
  private attackRecoilPulse = 0;
  private facingSign: 1 | -1 = 1;

  private currentQuats = new Map<BoneKey, THREE.Quaternion>();
  private targetQuats = new Map<BoneKey, THREE.Quaternion>();
  private hipsPosOffset = new THREE.Vector3();
  private hipsTargetPosOffset = new THREE.Vector3();

  constructor(modelRoot: THREE.Object3D) {
    modelRoot.updateMatrixWorld(true);
    modelRoot.getWorldQuaternion(_rootWorldQuat);
    _rootWorldQuatInv.copy(_rootWorldQuat).invert();

    const found = new Map<BoneKey, THREE.Object3D>();
    modelRoot.traverse((obj) => {
      if (!obj.name) return;
      const clean = obj.name.replace(/^mixamorig:/i, '').replace(/^mixamorig/i, '');
      for (const alias of BONE_ALIASES) {
        if (clean === alias && !found.has(alias)) {
          found.set(alias, obj);
          break;
        }
      }
    });

    if (found.size < 6) {
      this.hasBones = false;
      return;
    }

    for (const [key, bone] of found.entries()) {
      bone.getWorldQuaternion(_boneWorldQuat);
      const restWorldInRoot = _rootWorldQuatInv.clone().multiply(_boneWorldQuat);
      this.bones.set(key, {
        bone,
        restLocalQuat: bone.quaternion.clone(),
        restWorldQuat: restWorldInRoot.clone(),
        restWorldQuatInv: restWorldInRoot.clone().invert(),
        restLocalPos: bone.position.clone(),
      });
      this.currentQuats.set(key, bone.quaternion.clone());
      this.targetQuats.set(key, bone.quaternion.clone());
    }

    const hips = this.bones.get('Hips');
    if (hips) {
      const worldScale = new THREE.Vector3();
      modelRoot.getWorldScale(worldScale);
      this.hipsBaseScaleY = Math.max(0.01, hips.restLocalPos.y > 0 ? 1 : worldScale.y);
    }

    this.hasBones = this.bones.has('Hips') || this.bones.has('Spine') || this.bones.has('RightArm');
  }

  public isValid(): boolean {
    return this.hasBones;
  }

  public getBone(name: BoneKey): THREE.Object3D | null {
    return this.bones.get(name)?.bone || null;
  }

  public getBoneRestWorldQuat(name: BoneKey): THREE.Quaternion | null {
    return this.bones.get(name)?.restWorldQuat || null;
  }

  public setState(next: MixamoAnimState): void {
    if (this.state !== next) {
      this.state = next;
      this.stateTime = 0;
    }
  }

  public setFacingSign(sign: 1 | -1): void {
    this.facingSign = sign;
  }

  /** Sincroniza o recuo da arma com o exato momento do tiro no motor de combate (0..1). */
  public setAttackRecoil(pulse01: number): void {
    this.attackRecoilPulse = Math.max(0, Math.min(1, pulse01));
  }

  public getState(): MixamoAnimState {
    return this.state;
  }

  private resetTargets(): void {
    for (const [key, info] of this.bones.entries()) {
      const tq = this.targetQuats.get(key);
      if (tq) tq.copy(info.restLocalQuat);
    }
    this.hipsTargetPosOffset.set(0, 0, 0);
  }

  /**
   * Composição exata em world-space do personagem (+X esquerda, +Y cima, +Z frente).
   * - Braço/perna descendo (-Y): ax < 0 sobe p/ frente (+Z).
   * - Braço estendido (+Z): ay > 0 mira mais à esquerda (+X, tela direita quando virada p/ câmera).
   */
  private setRot(key: BoneKey, ax: number, ay: number, az: number): void {
    const info = this.bones.get(key);
    const tq = this.targetQuats.get(key);
    if (!info || !tq) return;

    _qX.setFromAxisAngle(_charX, ax);
    _qY.setFromAxisAngle(_charY, ay);
    _qZ.setFromAxisAngle(_charZ, az);
    _deltaWorld.copy(_qY).multiply(_qX).multiply(_qZ);

    _tmpQuat.copy(info.restWorldQuatInv).multiply(_deltaWorld).multiply(info.restWorldQuat);
    tq.copy(info.restLocalQuat).multiply(_tmpQuat);
  }

  /**
   * Mira limpa com APENAS o braço direito livre (com a pistola 3D na mão).
   * O braço esquerdo NUNCA sai do coldre, preservando 100% da escultura original sem esticar nada.
   */
  private applyOneHandAim(pitchForward: number, recoil: number, extraYaw = 0): void {
    const aimYaw = this.facingSign === 1 ? 0.36 + extraYaw : -0.26 + extraYaw;
    this.setRot('RightShoulder', -0.02, aimYaw * 0.25, 0);
    this.setRot('RightArm', pitchForward - recoil * 0.16, aimYaw, -0.08);
    this.setRot('RightForeArm', -0.06 - recoil * 0.08, 0, 0);
    // Coice realista apenas na mão/pulso subindo a ponta da arma a cada disparo!
    this.setRot('RightHand', -0.34 * recoil, 0, 0);
  }

  public update(dt: number): void {
    if (!this.hasBones) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.time += clampedDt;
    this.stateTime += clampedDt;
    this.resetTargets();

    const t = this.time;
    const st = this.stateTime;

    // IMPORTANTE: LeftShoulder / LeftArm / LeftForeArm / LeftHand ficam em repouso absoluto
    // (restLocalQuat via resetTargets) em TODOS os estados — a mão fica pousada com estilo no coldre!

    if (this.state === 'idle') {
      // Pose estilosa virada para nós: respiração sutil, mão esquerda no coldre, arma pronta na mão direita!
      const breath = Math.sin(t * 2.0);
      const sway = Math.sin(t * 1.0);

      this.hipsTargetPosOffset.set(0, breath * 0.003, 0);
      this.setRot('Spine', 0.015 + breath * 0.018, sway * 0.02, 0);
      this.setRot('Spine1', breath * 0.015, 0, 0);
      this.setRot('Neck', -0.01, Math.sin(t * 0.65) * 0.05, 0);
      this.setRot('Head', -0.01 + breath * 0.01, Math.sin(t * 0.5) * 0.08, 0);

      // Mão direita segurando a pistola tática em guarda baixa relaxada ao lado do corpo
      this.setRot('RightArm', -0.45 + breath * 0.04, 0.08, -0.14);
      this.setRot('RightForeArm', -0.32 - breath * 0.02, 0, 0);
      this.setRot('RightHand', 0.08, 0, 0);
    } else if (this.state === 'walk') {
      // Deslocamento tático: tronco firme, arma apontada pronta, passos sutis sem abrir o coldre da perna esquerda!
      const cycle = t * 9.0;
      const sinC = Math.sin(cycle);
      const bounce = Math.abs(sinC);

      this.hipsTargetPosOffset.set(0, (bounce - 0.5) * 0.022, 0);
      this.setRot('Spine', 0.05, -sinC * 0.04, 0);
      this.setRot('Spine1', 0.025, 0, 0);
      this.setRot('Head', -0.04 + bounce * 0.015, 0, 0);

      // Perna direita balança livre; perna esquerda faz movimento discreto para manter o coldre 100% íntegro
      const rSwing = -sinC * 0.44;
      const rKnee = Math.max(0.05, Math.sin(cycle + Math.PI - 0.8) * 0.65 + 0.18);
      this.setRot('RightUpLeg', -rSwing, 0, -0.02);
      this.setRot('RightLeg', rKnee, 0, 0);
      this.setRot('RightFoot', rSwing * 0.2 - rKnee * 0.16, 0, 0);

      const lSwing = sinC * 0.1;
      const lKnee = Math.max(0.02, Math.sin(cycle - 0.8) * 0.28 + 0.06);
      this.setRot('LeftUpLeg', -lSwing, 0, 0.01);
      this.setRot('LeftLeg', lKnee, 0, 0);

      // Braço direito estendido em prontidão apontando para o alvo enquanto corre!
      this.applyOneHandAim(-1.18 + bounce * 0.06, 0, sinC * 0.03);
    } else if (this.state === 'attack') {
      // Pose pedida pelo usuário: corpo virado 3/4 para a câmera, ereto, parado firme,
      // mão esquerda descansando no coldre (zero estiramento!) e SÓ a mão direita estendida atirando com coice!
      const recoil = this.attackRecoilPulse;
      const breath = Math.sin(t * 2.2) * 0.012;

      this.hipsTargetPosOffset.set(0, 0, 0);
      this.setRot('Spine', 0.02 - recoil * 0.02, 0, 0);
      this.setRot('Spine1', 0.01 - recoil * 0.015, 0, 0);
      this.setRot('Neck', -0.01, this.facingSign * 0.08, 0);
      this.setRot('Head', -0.01 + recoil * 0.02, this.facingSign * 0.14, 0);

      // Só o braço direito levanta, estica firme na horizontal (-1.52) e dá o coice seco na ponta da arma!
      this.applyOneHandAim(-1.52 + breath, recoil, 0);
    } else if (this.state === 'throw') {
      // Arremesso da Granada Criogênica com o braço DIREITO livre!
      const p = Math.min(1, st / 0.58);
      if (p < 0.35) {
        const w = Math.sin((p / 0.35) * (Math.PI / 2));
        this.setRot('Spine', -0.08 * w, -0.22 * w, 0);
        this.setRot('RightArm', -2.25 * w, 0.1, -0.28 * w);
        this.setRot('RightForeArm', -0.75 * w, 0, 0);
      } else {
        const f = Math.min(1, (p - 0.35) / 0.38);
        const ease = 1 - (1 - f) * (1 - f);
        this.setRot('Spine', 0.12 * ease, 0.22 * ease, 0);
        this.setRot('RightArm', -2.25 + 1.48 * ease, 0.22, -0.1);
        this.setRot('RightForeArm', -0.75 + 0.58 * ease, 0, 0);
      }
    } else if (this.state === 'kick') {
      // Meia-Lua de Compasso / Chute Giratório usando a perna DIREITA livre (coldre esquerdo intacto!)
      const p = Math.min(1, st / 0.56);
      const kickEnv = p < 0.22
        ? p / 0.22
        : p < 0.68
          ? 1.0
          : Math.max(0, 1 - (p - 0.68) / 0.32);
      const spin = p < 0.15
        ? -0.4 * (p / 0.15)
        : p < 0.72
          ? -0.4 + ((p - 0.15) / 0.57) * (Math.PI * 1.9)
          : Math.PI * 1.5;

      this.hipsTargetPosOffset.set(0, -0.05 * kickEnv + Math.sin(p * Math.PI) * 0.045, 0);
      this.setRot('Hips', 0.26 * kickEnv, spin, -0.14 * kickEnv);
      this.setRot('Spine', 0.22 * kickEnv, 0.18 * kickEnv, -0.08 * kickEnv);
      this.setRot('Head', -0.22 * kickEnv, -0.1 * kickEnv, 0);

      // Perna direita alta em arco (0 triângulos ligados ao tronco/coldre!)
      this.setRot('RightUpLeg', -1.82 * kickEnv, -0.2 * kickEnv, -0.55 * kickEnv);
      this.setRot('RightLeg', 0.1 * kickEnv, 0, 0);
      this.setRot('RightFoot', -0.2 * kickEnv, 0, 0);

      // Braço direito aberto para equilíbrio no giro
      this.setRot('RightArm', -0.35 * kickEnv, 0, -0.78 * kickEnv);
      this.setRot('RightForeArm', -0.4 * kickEnv, 0, 0);
    } else if (this.state === 'pose') {
      // Pose heroica de Ultimate: arma erguida, corpo virado pra câmera, mão esquerda no coldre
      const breath = Math.sin(t * 2.0);
      this.hipsTargetPosOffset.set(0, breath * 0.004, 0);
      this.setRot('Spine', -0.03 + breath * 0.015, 0.04, 0);
      this.setRot('Head', -0.03, 0.08, 0);
      this.applyOneHandAim(-1.62, 0, 0);
    } else if (this.state === 'stepOut') {
      // Desembarque confiante da viatura policial direto em pose pronta
      const p = Math.min(1, st / 0.65);
      const hop = Math.sin(p * Math.PI);
      const land = p > 0.7 ? Math.sin(((p - 0.7) / 0.3) * Math.PI) : 0;
      this.hipsTargetPosOffset.set(0, hop * 0.06 - land * 0.02, 0);
      this.setRot('Spine', 0.04 * hop, 0, 0);
      this.setRot('RightUpLeg', -0.35 * hop, 0, -0.03);
      this.setRot('RightLeg', 0.48 * hop + 0.1 * land, 0, 0);
      this.applyOneHandAim(-0.9 - 0.45 * hop, 0, 0);
    } else if (this.state === 'skill') {
      const p = (st % 1.1) / 1.1;
      const lift = Math.sin(p * Math.PI) * 0.06;
      this.hipsTargetPosOffset.set(0, lift, 0);
      this.setRot('Hips', 0.04, p * Math.PI * 2, 0);
      this.applyOneHandAim(-1.45, 0, 0);
    }

    const dampLambda =
      this.state === 'attack'
        ? 30
        : this.state === 'kick' || this.state === 'throw'
          ? 20
          : this.state === 'stepOut'
            ? 16
            : 11;
    const alpha = 1 - Math.exp(-dampLambda * clampedDt);

    for (const [key, info] of this.bones.entries()) {
      const cq = this.currentQuats.get(key);
      const tq = this.targetQuats.get(key);
      if (cq && tq) {
        cq.slerp(tq, alpha);
        info.bone.quaternion.copy(cq);
      }
    }

    const hips = this.bones.get('Hips');
    if (hips) {
      this.hipsPosOffset.lerp(this.hipsTargetPosOffset, alpha);
      hips.bone.position.set(
        hips.restLocalPos.x + this.hipsPosOffset.x * this.hipsBaseScaleY,
        hips.restLocalPos.y + this.hipsPosOffset.y * this.hipsBaseScaleY,
        hips.restLocalPos.z + this.hipsPosOffset.z * this.hipsBaseScaleY
      );
    }
  }
}
