import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyDirectTextureToObject } from './glbTextureFix';
import { MixamoAnimState } from './mixamoAnimator';

// Caminhos codificados com encodeURI para suportar espaços e parênteses nos nomes dos .glb
const PINK_PISTOL_RAW_PATH = '/assets/mih/pink pistol 3d model (4).glb';
const WHIP_RAW_PATH = '/assets/mih/Chicote.glb';
const PINK_PISTOL_URL = encodeURI(PINK_PISTOL_RAW_PATH);
const WHIP_URL = encodeURI(WHIP_RAW_PATH);
const PISTOL_TEX_URL = '/assets/mih/tex/pistol_base.jpg?v=1';
const WHIP_TEX_URL = '/assets/mih/tex/whip_base.jpg?v=1';

export type MihBoneName =
  | 'Hips'
  | 'Spine'
  | 'Head'
  | 'LeftArm'
  | 'LeftForeArm'
  | 'LeftHand'
  | 'RightArm'
  | 'RightForeArm'
  | 'RightHand'
  | 'LeftUpLeg'
  | 'LeftLeg'
  | 'RightUpLeg'
  | 'RightLeg';

const BONE_ORDER: MihBoneName[] = [
  'Hips',
  'Spine',
  'Head',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'RightUpLeg',
  'RightLeg',
];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / Math.max(1e-5, b - a));
  return t * t * (3 - 2 * t);
}

/**
 * Converte a malha estática T-pose de "Minha-3D.glb" em um SkinnedMesh articulado limpo
 * com 13 ossos e pesos matemáticos sem vazamento entre braços, tronco, short e pernas.
 * - Frente: +Z | Cima: +Y | Esquerda: +X | Direita: -X
 * - Mão esquerda (LeftHand): segura a pistola rosa ("pink pistol 3d model (4).glb")
 * - Mão direita (RightHand): segura o chicote animado ("Chicote.glb")
 */
export class MihDualGearAnimator {
  public readonly root = new THREE.Group();
  private readonly bones = new Map<MihBoneName, THREE.Bone>();
  private readonly restPos = new Map<MihBoneName, THREE.Vector3>();
  private readonly curEuler = new Map<MihBoneName, THREE.Euler>();
  private readonly tgtEuler = new Map<MihBoneName, THREE.Euler>();
  private readonly hipsPosOffset = new THREE.Vector3();
  private readonly hipsTargetOffset = new THREE.Vector3();

  private state: MixamoAnimState = 'idle';
  private time = 0;
  private stateTime = 0;
  private attackRecoil = 0;
  private attackRate = 1.1;
  private shotHandToggle: 0 | 1 = 0;
  private lastRecoilHigh = false;
  private isBackpedaling = false;
  private facingSign: 1 | -1 = 1;
  private kickStyle: 'chute_frontal_02' | 'golpe_lateral' = 'chute_frontal_02';

  private pistolMuzzleFlash: THREE.Object3D | null = null;
  private rightPistolHolder: THREE.Group | null = null;
  private rightPistolMuzzleFlash: THREE.Object3D | null = null;
  private whipHolder: THREE.Group | null = null;
  private waistWhipCoil: THREE.Group | null = null;
  private whipBones: THREE.Object3D[] = [];
  private whipSegLens: number[] = [];
  private whipPos: THREE.Vector3[] = [];
  private whipPrev: THREE.Vector3[] = [];
  private whipReady = false;
  private whipAnchorObj: THREE.Object3D | null = null;
  private leftLegBone: THREE.Bone | null = null;
  private rightLegBone: THREE.Bone | null = null;
  private readonly _tmpV1 = new THREE.Vector3();
  private readonly _tmpV2 = new THREE.Vector3();
  private readonly _tmpV3 = new THREE.Vector3();
  private readonly _tmpQ1 = new THREE.Quaternion();
  private readonly _tmpQ2 = new THREE.Quaternion();
  private readonly _tmpM1 = new THREE.Matrix4();
  private readonly _tmpM2 = new THREE.Matrix4();
  private readonly _upY = new THREE.Vector3(0, 1, 0);
  private readonly _invRootMat = new THREE.Matrix4();
  private readonly _invRootQuat = new THREE.Quaternion();
  private readonly _parentWorldQ = new THREE.Quaternion();

  constructor(sourceModel: THREE.Object3D, maxAniso = 4) {
    // 1. Encontra a malha principal de Minha-3D.glb
    let srcMesh: THREE.Mesh | null = null;
    sourceModel.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!srcMesh && m.isMesh && m.geometry) {
        srcMesh = m;
      }
    });

    if (!srcMesh) {
      this.root.add(sourceModel);
      return;
    }

    const foundMesh = srcMesh as THREE.Mesh;
    sourceModel.updateMatrixWorld(true);
    const geom = foundMesh.geometry.clone();
    geom.applyMatrix4(foundMesh.matrixWorld);

    // Normaliza escala: altura = 1.0, pés apoiados em Y = 0, centralizada em X/Z
    geom.computeBoundingBox();
    const bb = geom.boundingBox!;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bb.getSize(size);
    bb.getCenter(center);
    const normScale = 1.0 / Math.max(size.y, 0.001);
    geom.translate(-center.x, -bb.min.y, -center.z);
    geom.scale(normScale, normScale, normScale);
    geom.computeBoundingBox();

    // 2. Cria esqueleto limpo em T-pose exata para Minha-3D.glb
    const mkBone = (name: MihBoneName, x: number, y: number, z: number, parent?: THREE.Object3D) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      if (parent) parent.add(b);
      this.bones.set(name, b);
      this.restPos.set(name, b.position.clone());
      this.curEuler.set(name, new THREE.Euler(0, 0, 0, 'YXZ'));
      this.tgtEuler.set(name, new THREE.Euler(0, 0, 0, 'YXZ'));
      return b;
    };

    const hips = mkBone('Hips', 0, 0.50, 0);
    const spine = mkBone('Spine', 0, 0.09, 0, hips); // world y = 0.59
    mkBone('Head', 0, 0.22, 0, spine); // world y = 0.81

    // Braço ESQUERDO (+X): segura a pistola rosa ("pink pistol 3d model (4).glb")
    const lArm = mkBone('LeftArm', 0.115, 0.175, 0.014, spine); // world (0.115, 0.765, 0.014)
    const lFore = mkBone('LeftForeArm', 0.11, -0.02, 0.012, lArm); // world (0.225, 0.745, 0.026)
    const lHand = mkBone('LeftHand', 0.10, -0.036, 0.012, lFore); // world (0.325, 0.709, 0.038)

    // Braço DIREITO (-X): segura o chicote animado ("Chicote.glb")
    const rArm = mkBone('RightArm', -0.115, 0.175, 0.014, spine); // world (-0.115, 0.765, 0.014)
    const rFore = mkBone('RightForeArm', -0.11, -0.02, 0.012, rArm); // world (-0.225, 0.745, 0.026)
    const rHand = mkBone('RightHand', -0.10, -0.032, 0.012, rFore); // world (-0.325, 0.713, 0.038)

    // Pernas 100% separadas
    const lUpLeg = mkBone('LeftUpLeg', 0.056, -0.01, 0, hips); // world (0.056, 0.49, 0)
    this.leftLegBone = mkBone('LeftLeg', 0.008, -0.24, 0, lUpLeg); // world (0.064, 0.25, 0)
    const rUpLeg = mkBone('RightUpLeg', -0.056, -0.01, 0, hips); // world (-0.056, 0.49, 0)
    this.rightLegBone = mkBone('RightLeg', -0.008, -0.24, 0, rUpLeg); // world (-0.064, 0.25, 0)

    const boneList = BONE_ORDER.map((n) => this.bones.get(n)!);
    const idxOf = new Map<MihBoneName, number>();
    BONE_ORDER.forEach((n, i) => idxOf.set(n, i));

    // 3. Calcula pesos de skinning perfeitamente limpos por região anatômica (0 vazamento braço/coxa!)
    const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
    const count = posAttr.count;
    const skinIdx = new Uint16Array(count * 4);
    const skinW = new Float32Array(count * 4);

    const pushW = (v: number, pairs: Array<[MihBoneName, number]>) => {
      const filtered = pairs.filter((p) => p[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
      let sum = 0;
      for (const [, w] of filtered) sum += w;
      if (sum <= 1e-5) {
        skinIdx[v * 4] = idxOf.get('Hips')!;
        skinW[v * 4] = 1;
        return;
      }
      const inv = 1 / sum;
      for (let k = 0; k < filtered.length; k++) {
        skinIdx[v * 4 + k] = idxOf.get(filtered[k][0])!;
        skinW[v * 4 + k] = filtered[k][1] * inv;
      }
    };

    for (let v = 0; v < count; v++) {
      const x = posAttr.getX(v);
      const y = posAttr.getY(v);
      const ax = Math.abs(x);

      // Braços em T-pose: completamente isolados do quadril e das pernas!
      if (y > 0.635 && ax > 0.105) {
        const isLeft = x >= 0;
        const bArm: MihBoneName = isLeft ? 'LeftArm' : 'RightArm';
        const bFore: MihBoneName = isLeft ? 'LeftForeArm' : 'RightForeArm';
        const bHand: MihBoneName = isLeft ? 'LeftHand' : 'RightHand';

        if (ax < 0.155) {
          const t = smooth(0.105, 0.155, ax);
          pushW(v, [['Spine', 1 - t], [bArm, t]]);
        } else if (ax < 0.20) {
          pushW(v, [[bArm, 1]]);
        } else if (ax < 0.255) {
          const t = smooth(0.20, 0.255, ax);
          pushW(v, [[bArm, 1 - t], [bFore, t]]);
        } else if (ax < 0.305) {
          pushW(v, [[bFore, 1]]);
        } else {
          const t = smooth(0.305, 0.34, ax);
          pushW(v, [[bFore, 1 - t], [bHand, t]]);
        }
      } else if (y > 0.785) {
        // Cabeça e pescoço
        const t = smooth(0.785, 0.835, y);
        pushW(v, [['Spine', 1 - t], ['Head', t]]);
      } else if (y < 0.515) {
        // Pernas separadas esquerda (+X) / direita (-X)
        const isLeft = x >= 0;
        const bUp: MihBoneName = isLeft ? 'LeftUpLeg' : 'RightUpLeg';
        const bLow: MihBoneName = isLeft ? 'LeftLeg' : 'RightLeg';
        if (y > 0.455) {
          const t = smooth(0.455, 0.515, y);
          pushW(v, [[bUp, 1 - t], ['Hips', t]]);
        } else if (y > 0.22) {
          const t = smooth(0.22, 0.285, y);
          pushW(v, [[bLow, 1 - t], [bUp, t]]);
        } else {
          pushW(v, [[bLow, 1]]);
        }
      } else {
        // Tronco central (Hips <-> Spine)
        const t = smooth(0.48, 0.62, y);
        pushW(v, [['Hips', 1 - t], ['Spine', t]]);
      }
    }

    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));

    // Realça textura PBR de Minha-3D.glb (textura real será garantida por applyGlbTexturesFromBuffer)
    const rawMats = Array.isArray(foundMesh.material) ? foundMesh.material : [foundMesh.material];
    const clonedMats = rawMats.map((m) => {
      const cloned = m.clone() as THREE.MeshStandardMaterial;
      cloned.envMapIntensity = 0.6;
      cloned.side = THREE.DoubleSide;
      cloned.needsUpdate = true;
      return cloned;
    });

    const skinned = new THREE.SkinnedMesh(geom, clonedMats.length === 1 ? clonedMats[0] : clonedMats);
    skinned.name = 'Minha3D_Skinned';
    skinned.frustumCulled = false;
    skinned.add(hips);
    const skeleton = new THREE.Skeleton(boneList);
    skinned.bind(skeleton);

    this.root.add(skinned);
    this.root.updateMatrixWorld(true);

    // 4. Carrega e acopla os equipamentos 3D oficiais nas mãos livres e o chicote enrolado na cintura!
    this.attachWaistWhipCoil(hips);
    this.attachPinkPistolToHand(lHand, 'left', maxAniso);
    this.attachPinkPistolToHand(rHand, 'right', maxAniso);
    this.attachWhipToRightHand(rHand, maxAniso);
  }

  private attachWaistWhipCoil(hips: THREE.Bone): void {
    const coilGroup = new THREE.Group();
    coilGroup.name = 'WaistWhipCoil';
    const leatherMat = new THREE.MeshStandardMaterial({
      color: '#4c1d3d',
      roughness: 0.65,
      metalness: 0.15,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: '#1e1b2e',
      roughness: 0.48,
      metalness: 0.45,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#c084fc',
      emissive: '#9333ea',
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });

    // 3 voltas compactas do chicote enrolado e preso na lateral direita do cinto
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.056 - i * 0.004, 0.009, 8, 18),
        i === 1 ? accentMat : leatherMat
      );
      ring.position.set(i * 0.009, -i * 0.01, 0);
      ring.rotation.y = Math.PI / 2;
      coilGroup.add(ring);
    }
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.022), strapMat);
    clasp.position.set(0.008, 0.054, 0);
    coilGroup.add(clasp);

    coilGroup.position.set(-0.105, 0.015, 0.012);
    coilGroup.rotation.z = 0.25;
    hips.add(coilGroup);
    this.waistWhipCoil = coilGroup;
  }

  private attachPinkPistolToHand(handBone: THREE.Bone, side: 'left' | 'right', maxAniso: number): void {
    const loader = new GLTFLoader();
    fetch(PINK_PISTOL_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar ${PINK_PISTOL_RAW_PATH}`);
        return res.arrayBuffer();
      })
      .then((buffer) => {
        loader.parse(
          buffer,
          '',
          (gltf) => {
            const pistol = gltf.scene;
            pistol.traverse((c) => {
              const mesh = c as THREE.Mesh;
              if (!mesh.isMesh) return;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const mat of mats) {
                const std = mat as THREE.MeshStandardMaterial;
                if (!std) continue;
                std.envMapIntensity = 0.65;
                std.needsUpdate = true;
              }
            });
            void applyDirectTextureToObject(pistol, PISTOL_TEX_URL, {
              texCoord: 0,
              roughness: 0.48,
              metalness: 0.2,
              envMapIntensity: 0.45,
            });

            // "pink pistol 3d model (4).glb":
            // raw barrel = -X (-0.50), raw top = +Y (0.657), raw grip ≈ (+0.29, 0.16, 0)
            // Girar 180° em Y faz o cano apontar para +X (ao longo do braço esquerdo estendido!),
            // sights para +Y (cima) e o cabo exatamente dentro da mão esquerda!
            // Pistola rosa proporcional e realista na mão da Mih (~40% menor!)
            const gunScale = 0.155;
            const holder = new THREE.Group();
            pistol.scale.setScalar(gunScale);
            if (side === 'left') {
              pistol.rotation.y = Math.PI;
              pistol.position.set(0.29 * gunScale, -0.17 * gunScale, 0);
              holder.position.set(0.016, -0.005, 0.004);
            } else {
              // Mão direita aponta em -X local -> cano natural em -X sem girar 180°
              pistol.position.set(-0.29 * gunScale, -0.17 * gunScale, 0);
              holder.position.set(-0.016, -0.005, 0.004);
            }
            holder.add(pistol);

            // Flash de disparo rosa/branco proporcional ao tamanho da pistola
            const flash = new THREE.Group();
            const dirSign = side === 'left' ? 1 : -1;
            flash.position.set(dirSign * 0.82 * gunScale, 0.34 * gunScale, 0);
            const coreMat = new THREE.MeshBasicMaterial({ color: '#fdf2f8', transparent: true, opacity: 0.96 });
            const pinkMat = new THREE.MeshBasicMaterial({ color: '#f472b6', transparent: true, opacity: 0.88 });
            const core = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), coreMat);
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.068, 6), pinkMat);
            cone.rotation.z = side === 'left' ? -Math.PI / 2 : Math.PI / 2;
            cone.position.x = dirSign * 0.03;
            const starH = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.065, 0.01), coreMat);
            const starV = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.065), pinkMat);
            flash.add(core, cone, starH, starV);
            flash.visible = false;
            holder.add(flash);

            if (side === 'left') {
              this.pistolMuzzleFlash = flash;
            } else {
              holder.visible = false;
              this.rightPistolHolder = holder;
              this.rightPistolMuzzleFlash = flash;
            }
            handBone.add(holder);
          },
          (err) => console.error('Erro ao processar pink pistol 3d model (4).glb:', err)
        );
      })
      .catch((err) => console.error('Erro ao baixar pink pistol 3d model (4).glb:', err));
  }

  private attachWhipToRightHand(rightHand: THREE.Bone, maxAniso: number): void {
    const loader = new GLTFLoader();
    fetch(WHIP_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar ${WHIP_RAW_PATH}`);
        return res.arrayBuffer();
      })
      .then((buffer) => {
        loader.parse(
          buffer,
          '',
          (gltf) => {
            const whip = gltf.scene;
            let startBone: THREE.Object3D | null = null;

            whip.traverse((c) => {
              const mesh = c as THREE.Mesh;
              if (mesh.isMesh) {
                mesh.frustumCulled = false;
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                for (const mat of mats) {
                  const std = mat as THREE.MeshStandardMaterial;
                  if (!std) continue;
                  std.envMapIntensity = 0.72;
                  std.needsUpdate = true;
                }
              }
              if (!startBone && /bone_1$/i.test(c.name)) {
                startBone = c;
              }
            });
            void applyDirectTextureToObject(whip, WHIP_TEX_URL, {
              texCoord: 0,
              roughness: 0.58,
              metalness: 0.16,
              envMapIntensity: 0.48,
            });

            // Percorre a hierarquia real pai -> filho a partir de bone_1!
            // (Evita bug do GLTFLoader que remove "::" de "tripo::Tail_0" -> "tripoTail_0"!)
            const foundChain: THREE.Object3D[] = [];
            let cur: THREE.Object3D | null = startBone as THREE.Object3D | null;
            while (cur && foundChain.length < 24) {
              const node: THREE.Object3D = cur;
              foundChain.push(node);
              const nextChild: THREE.Object3D | undefined =
                node.children.find((ch: THREE.Object3D) => (ch as THREE.Bone).isBone || /bone_|tail/i.test(ch.name)) ||
                node.children[0];
              cur = nextChild || null;
            }

            // Segura EXATAMENTE pelo CABO reto na palma da mão direita!
            const whipScale = 0.62;
            const holder = new THREE.Group();
            const handlePivot = new THREE.Group();
            const handleDir = new THREE.Vector3(0.103, 0.117, -0.095).normalize();
            const desiredHandleDir = new THREE.Vector3(-0.18, -0.45, 0.87).normalize();
            handlePivot.quaternion.setFromUnitVectors(handleDir, desiredHandleDir);

            whip.scale.setScalar(whipScale);
            whip.position.set(0.415 * whipScale, -0.105 * whipScale, -0.075 * whipScale);
            handlePivot.add(whip);
            holder.position.set(-0.02, -0.008, 0.008);
            holder.add(handlePivot);
            holder.visible = false;
            this.whipHolder = holder;
            rightHand.add(holder);

            this.whipBones = foundChain;
            this.whipAnchorObj = foundChain[0] || null;
            this.whipSegLens = [];
            this.whipPos = [];
            this.whipPrev = [];

            if (foundChain.length >= 2) {
              this.root.updateMatrixWorld(true);
              const invRoot = this._invRootMat.copy(this.root.matrixWorld).invert();
              const anchor = new THREE.Vector3();
              foundChain[0].getWorldPosition(anchor).applyMatrix4(invRoot);

              let dropY = anchor.y;
              for (let i = 0; i < foundChain.length; i++) {
                const seg = i > 0 ? Math.max(0.02, foundChain[i].position.length() * whipScale) : 0;
                if (i > 0) {
                  this.whipSegLens.push(seg);
                  dropY = Math.max(0.014, dropY - seg);
                }
                // Já nasce pendurado reto pra baixo até o chão (0% enrolado!)
                const floorRun = dropY <= 0.016 ? i * 0.036 : i * 0.004;
                const p = new THREE.Vector3(anchor.x, dropY, anchor.z - floorRun);
                this.whipPos.push(p);
                this.whipPrev.push(p.clone());
              }
              this.whipReady = true;
            }
          },
          (err) => console.error('Erro ao processar Chicote.glb:', err)
        );
      })
      .catch((err) => console.error('Erro ao baixar Chicote.glb:', err));
  }

  public setState(next: MixamoAnimState): void {
    if (this.state !== next) {
      if (this.state === 'whipCombo' || this.state === 'kick') {
        const hipsCur = this.curEuler.get('Hips');
        if (hipsCur) {
          let y = hipsCur.y % (Math.PI * 2);
          if (y > Math.PI) y -= Math.PI * 2;
          if (y <= -Math.PI) y += Math.PI * 2;
          hipsCur.y = y;
        }
      }
      this.state = next;
      this.stateTime = 0;
    }
  }

  public setFacingSign(sign: 1 | -1): void {
    this.facingSign = sign;
  }

  public setKickStyle(style: 'chute_frontal_02' | 'golpe_lateral'): void {
    this.kickStyle = style;
  }

  public setAttackRate(rate: number): void {
    this.attackRate = Math.max(0.5, rate || 1.1);
  }

  public setBackpedaling(back: boolean): void {
    this.isBackpedaling = back;
  }

  public setAttackRecoil(pulse01: number): void {
    const next = Math.max(0, Math.min(1, pulse01));
    if (next > 0.72 && !this.lastRecoilHigh) {
      this.shotHandToggle = this.shotHandToggle === 0 ? 1 : 0;
      this.lastRecoilHigh = true;
    } else if (next < 0.35) {
      this.lastRecoilHigh = false;
    }
    this.attackRecoil = next;
  }

  private setE(name: MihBoneName, x: number, y: number, z: number): void {
    const e = this.tgtEuler.get(name);
    if (e) e.set(x, y, z, 'YXZ');
  }

  public update(dt: number): void {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.time += clampedDt;
    this.stateTime += clampedDt;

    for (const e of this.tgtEuler.values()) e.set(0, 0, 0, 'YXZ');
    this.hipsTargetOffset.set(0, 0, 0);

    const t = this.time;
    const st = this.stateTime;

    // Orientação T-pose do esqueleto de Minha-3D:
    // - LeftArm (+X): pistola rosa | RightArm (-X): cabo do chicote (corda livre com física Verlet!)

    if (this.state === 'idle') {
      // Guarda ágil e alerta (ritmo rápido de jogo de ação!)
      const breath = Math.sin(t * 4.2);
      const sway = Math.sin(t * 2.1);
      const shift = Math.sin(t * 1.45);
      this.hipsTargetOffset.set(0, breath * 0.008 - Math.abs(shift) * 0.006, 0);
      this.setE('Hips', 0.04, 0.16 + sway * 0.1, shift * 0.03);
      this.setE('Spine', 0.06 + breath * 0.028, -0.12 + sway * 0.07, -shift * 0.022);
      this.setE('Head', -0.04 + breath * 0.014, 0.06 + Math.sin(t * 1.1) * 0.06, 0);

      this.setE('LeftUpLeg', -0.16 - shift * 0.05, 0.05, 0.02);
      this.setE('LeftLeg', 0.24 + Math.abs(shift) * 0.06, 0, 0);
      this.setE('RightUpLeg', 0.14 + shift * 0.05, -0.05, -0.02);
      this.setE('RightLeg', 0.16, 0, 0);

      this.setE('LeftArm', 0.06, -0.92 + sway * 0.08, -0.78 + breath * 0.05);
      this.setE('LeftForeArm', 0, -0.18, 0.1);
      this.setE('LeftHand', 0, 0, 0.08);

      this.setE('RightArm', 0.08 + sway * 0.06, 0.24, 1.08 + breath * 0.05);
      this.setE('RightForeArm', 0, 0.26, -0.2);
      this.setE('RightHand', 0, 0, -0.1);
    } else if (this.state === 'walk' && this.isBackpedaling) {
      // ANDAR DE RÉ: inclina o tronco levemente pra trás, mantém mira pros inimigos e recua os passos!
      const cyc = -t * 15.2;
      const s = Math.sin(cyc);
      const c = Math.cos(cyc);
      const bounce = Math.abs(s);
      const dual = this.attackRate >= 1.45;
      this.hipsTargetOffset.set(0, (bounce - 0.42) * 0.028, 0);
      this.setE('Hips', -0.18, s * 0.16, c * 0.03);
      this.setE('Spine', -0.22 - Math.abs(c) * 0.03, -s * 0.2, -c * 0.025);
      this.setE('Head', 0.28, s * 0.05, 0);

      const lHip = -s * 0.68 + 0.14;
      const rHip = s * 0.68 + 0.14;
      const lKnee = Math.max(0.14, Math.pow(Math.max(0, Math.sin(cyc + 0.7)), 1.15) * 0.96 + 0.2);
      const rKnee = Math.max(0.14, Math.pow(Math.max(0, Math.sin(cyc + Math.PI + 0.7)), 1.15) * 0.96 + 0.2);
      this.setE('LeftUpLeg', lHip, 0, 0);
      this.setE('LeftLeg', lKnee, 0, 0);
      this.setE('RightUpLeg', rHip, 0, 0);
      this.setE('RightLeg', rKnee, 0, 0);

      this.setE('LeftArm', 0, -Math.PI / 2, 0.04 + bounce * 0.04);
      this.setE('LeftForeArm', 0, -0.04, 0);
      this.setE('LeftHand', 0, 0, 0.06);

      if (dual) {
        this.setE('RightArm', 0, Math.PI / 2, -0.04 - bounce * 0.04);
        this.setE('RightForeArm', 0, 0.04, 0);
        this.setE('RightHand', 0, 0, -0.06);
      } else {
        this.setE('RightArm', 0.12 - s * 0.18, 0.26, 0.98 + c * 0.08);
        this.setE('RightForeArm', 0, 0.26, -0.2);
      }
    } else if (this.state === 'walk') {
      // Sprint rápido e agressivo no ritmo acelerado da arena!
      const cyc = t * 16.8;
      const s = Math.sin(cyc);
      const c = Math.cos(cyc);
      const bounce = Math.abs(s);
      const dual = this.attackRate >= 1.45;
      this.hipsTargetOffset.set(0, (bounce - 0.46) * 0.042, 0);
      this.setE('Hips', 0.18, s * 0.24, c * 0.045);
      this.setE('Spine', 0.22 + Math.abs(c) * 0.035, -s * 0.34, -c * 0.035);
      this.setE('Head', -0.24, s * 0.08, 0);

      const lHip = -s * 0.84 - 0.1;
      const rHip = s * 0.84 - 0.1;
      const lKnee = Math.max(0.1, Math.pow(Math.max(0, Math.sin(cyc - 0.85)), 1.15) * 1.24 + 0.16);
      const rKnee = Math.max(0.1, Math.pow(Math.max(0, Math.sin(cyc + Math.PI - 0.85)), 1.15) * 1.24 + 0.16);
      this.setE('LeftUpLeg', lHip, 0, 0);
      this.setE('LeftLeg', lKnee, 0, 0);
      this.setE('RightUpLeg', rHip, 0, 0);
      this.setE('RightLeg', rKnee, 0, 0);

      this.setE('LeftArm', 0.05 + s * 0.12, -1.48 + s * 0.1, -0.28 + bounce * 0.06);
      this.setE('LeftForeArm', 0, -0.06, 0.04);
      this.setE('LeftHand', 0, 0, 0.08);

      if (dual) {
        this.setE('RightArm', 0.05 - s * 0.12, 1.48 - s * 0.1, 0.28 - bounce * 0.06);
        this.setE('RightForeArm', 0, 0.06, -0.04);
        this.setE('RightHand', 0, 0, -0.08);
      } else {
        this.setE('RightArm', 0.24 - s * 0.5, 0.24 - s * 0.2, 0.94 + c * 0.1);
        this.setE('RightForeArm', 0, 0.3, -0.24);
      }
    } else if (this.state === 'attack') {
      // Tiro rápido e seco em perfil: com Velocidade de Ataque alta saca DUAS pistolas alternadas!
      const recoil = this.attackRecoil;
      const dual = this.attackRate >= 1.45;
      const leftRec = !dual || this.shotHandToggle === 0 ? recoil : recoil * 0.2;
      const rightRec = dual && this.shotHandToggle === 1 ? recoil : recoil * 0.2;
      const breath = Math.sin(t * 3.8) * 0.015;

      this.hipsTargetOffset.set(0, -0.014 + breath * 0.25, 0);
      this.setE('Hips', 0.07, dual ? 0.08 : 0.22, 0);
      this.setE('Spine', 0.08 - recoil * 0.075, dual ? (this.shotHandToggle === 0 ? -0.14 : 0.14) : -0.2 + recoil * 0.05, 0);
      this.setE('Head', -0.09 + recoil * 0.035, 0.02, 0);

      this.setE('LeftUpLeg', -0.26, 0.04, 0.02);
      this.setE('LeftLeg', 0.3, 0, 0);
      this.setE('RightUpLeg', 0.24, -0.06, -0.02);
      this.setE('RightLeg', 0.14, 0, 0);

      this.setE('LeftArm', 0, -Math.PI / 2, 0.02 + leftRec * 0.2 + breath);
      this.setE('LeftForeArm', 0, 0, 0);
      this.setE('LeftHand', 0, 0, 0.45 * leftRec);

      if (dual) {
        this.setE('RightArm', 0, Math.PI / 2, -0.02 - rightRec * 0.2 - breath);
        this.setE('RightForeArm', 0, 0, 0);
        this.setE('RightHand', 0, 0, -0.45 * rightRec);
      } else {
        this.setE('RightArm', 0.12 + recoil * 0.05, 0.28, 1.06 + breath * 0.8);
        this.setE('RightForeArm', 0, 0.26, -0.2);
      }
    } else if (this.state === 'whip') {
      // Chicotada ultra-rápida (0.24s!) no ritmo frenético do combate!
      const p = Math.min(1, st / 0.24);
      if (p < 0.26) {
        const w = Math.sin((p / 0.26) * (Math.PI / 2));
        this.hipsTargetOffset.set(0, -0.018 * w, 0);
        this.setE('Hips', 0.08, -0.36 * w, 0);
        this.setE('Spine', -0.14 * w, -0.72 * w, 0);
        this.setE('Head', 0.02, 0.48 * w, 0);
        this.setE('LeftUpLeg', -0.22, 0, 0);
        this.setE('RightUpLeg', 0.24, 0, 0);
        this.setE('RightArm', -0.48 * w, -0.42 * w, 0.25 * (1 - w) - 0.65 * w);
        this.setE('RightForeArm', 0, -0.2 * w, 0);
        this.setE('LeftArm', 0.1, -0.75, -0.82);
      } else if (p < 0.72) {
        const s = (p - 0.26) / 0.46;
        const snap = 1 - Math.pow(1 - s, 4);
        this.hipsTargetOffset.set(0, -0.026 * snap, 0);
        this.setE('Hips', 0.16 * snap, -0.36 + 0.74 * snap, 0);
        this.setE('Spine', 0.25 * snap, -0.72 + 1.38 * snap, 0);
        this.setE('Head', -0.12 * snap, -0.3 * snap, 0);
        this.setE('LeftUpLeg', -0.42 * snap, 0, 0);
        this.setE('LeftLeg', 0.46 * snap, 0, 0);
        this.setE('RightUpLeg', 0.36 * snap, 0, 0);
        this.setE('RightLeg', 0.14, 0, 0);
        this.setE('RightArm', 0.04, 1.54, 0.08 - 0.05 * snap);
        this.setE('RightForeArm', 0, 0, 0);
        this.setE('LeftArm', 0.15, -0.5, -0.95);
      } else {
        const r = (p - 0.72) / 0.28;
        this.setE('Hips', 0.16 * (1 - r), 0.38 * (1 - r), 0);
        this.setE('Spine', 0.25 * (1 - r), 0.66 * (1 - r), 0);
        this.setE('RightArm', 0.06, 1.54 - 1.24 * r, 0.04 + 0.98 * r);
        this.setE('RightForeArm', 0, 0.24 * r, -0.2 * r);
        this.setE('LeftArm', 0.08, -0.9, -0.78);
      }
    } else if (this.state === 'throw') {
      // Arremesso rápido (0.38s) da granada de gelo 3D
      const p = Math.min(1, st / 0.38);
      if (p < 0.34) {
        const w = Math.sin((p / 0.34) * (Math.PI / 2));
        this.setE('Spine', -0.16 * w, -0.5 * w, 0);
        this.setE('RightArm', -0.58 * w, 0.3 * w, -0.82 * w);
        this.setE('RightForeArm', 0, 0.25 * w, 0);
      } else {
        const f = Math.min(1, (p - 0.34) / 0.36);
        const e = 1 - (1 - f) * (1 - f);
        this.setE('Spine', 0.2 * e, 0.48 * e, 0);
        this.setE('RightArm', -0.24, 1.5 * e, 0.28 * e);
        this.setE('RightForeArm', 0, 0, 0);
      }
      this.setE('LeftUpLeg', -0.28, 0, 0);
      this.setE('LeftLeg', 0.26, 0, 0);
      this.setE('RightUpLeg', 0.28, 0, 0);
      this.setE('LeftArm', 0, -1.0, -0.56);
    } else if (this.state === 'kick') {
      // Meia-Lua de Compasso ARTICULADA em 5 fases fluidas (0.72s):
      // 1) Agacha/ginga -> 2) Lança a perna alta à vista -> 3) Varrida de impacto ->
      // 4) Cai pisando do outro lado -> 5) Retorna firme à posição de base!
      const p = Math.min(1, st / 0.72);
      const ss = (a: number, b: number, x: number) => {
        const u = Math.max(0, Math.min(1, (x - a) / Math.max(1e-4, b - a)));
        return u * u * (3 - 2 * u);
      };
      const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

      let hY = 0;
      let hRotX = 0;
      let hRotY = 0;
      let hRotZ = 0;
      let spX = 0;
      let spY = 0;
      let spZ = 0;
      let hdX = 0;
      let hdY = 0;
      let rHipX = 0;
      let rHipZ = 0;
      let rKnee = 0;
      let lHipX = 0;
      let lHipZ = 0;
      let lKnee = 0;
      let lArmX = 0;
      let lArmY = -0.9;
      let lArmZ = -0.78;
      let rArmX = 0.08;
      let rArmY = 0.24;
      let rArmZ = 1.08;

      if (p < 0.18) {
        // Fase 1: Esquiva baixa / agachamento de ginga carregando o impulso
        const u = ss(0, 0.18, p);
        hY = lerp(0, -0.14, u);
        hRotX = lerp(0.04, 0.36, u);
        hRotY = lerp(0.16, -0.46, u);
        hRotZ = lerp(0, -0.14, u);
        spX = lerp(0.06, 0.44, u);
        spY = lerp(-0.12, -0.34, u);
        spZ = lerp(0, 0.26, u);
        hdX = lerp(-0.04, -0.38, u);
        hdY = lerp(0.06, 0.42, u);
        lHipX = lerp(-0.16, -0.68, u);
        lKnee = lerp(0.24, 0.94, u);
        rHipX = lerp(0.14, -0.48, u);
        rHipZ = lerp(0, -0.12, u);
        rKnee = lerp(0.16, 0.86, u);
        lArmX = lerp(0.06, 0.28, u);
        lArmY = lerp(-0.92, -0.48, u);
        lArmZ = lerp(-0.78, -1.06, u);
        rArmX = lerp(0.08, -0.32, u);
        rArmY = lerp(0.24, -0.25, u);
        rArmZ = lerp(1.08, 0.48, u);
      } else if (p < 0.34) {
        // Fase 2: Subida explosiva — joga a perna direita (voltada pra câmera!) alta e esticada!
        const u = ss(0.18, 0.34, p);
        hY = lerp(-0.14, -0.02, u);
        hRotX = lerp(0.36, 0.26, u);
        hRotY = lerp(-0.46, 0.42, u);
        hRotZ = lerp(-0.14, -0.26, u);
        spX = lerp(0.44, 0.36, u);
        spY = lerp(-0.34, -0.12, u);
        spZ = lerp(0.26, 0.48, u);
        hdX = lerp(-0.38, -0.28, u);
        hdY = lerp(0.42, 0.14, u);
        lHipX = lerp(-0.68, -0.22, u);
        lHipZ = lerp(0, 0.12, u);
        lKnee = lerp(0.94, 0.24, u);
        rHipX = lerp(-0.48, -1.96, u);
        rHipZ = lerp(-0.12, -0.68, u);
        rKnee = lerp(0.86, 0.04, u);
        lArmX = lerp(0.28, 0.18, u);
        lArmY = lerp(-0.48, -0.15, u);
        lArmZ = lerp(-1.06, -0.82, u);
        rArmX = lerp(-0.32, 0.08, u);
        rArmY = lerp(-0.25, -0.58, u);
        rArmZ = lerp(0.48, 0.22, u);
      } else if (p < 0.56) {
        // Fase 3: VARREDURA DE IMPACTO — perna estendida cruza todo o arco em cima dos inimigos!
        const u = ss(0.34, 0.56, p);
        const crest = Math.sin(u * Math.PI);
        hY = lerp(-0.02, -0.05, u) + crest * 0.04;
        hRotX = lerp(0.26, 0.22, u);
        hRotY = lerp(0.42, 2.38, u);
        hRotZ = lerp(-0.26, -0.14, u);
        spX = lerp(0.36, 0.28, u);
        spY = lerp(-0.12, 0.36, u);
        spZ = lerp(0.48, -0.16, u);
        hdX = lerp(-0.28, -0.18, u);
        hdY = lerp(0.14, -0.26, u);
        lHipX = lerp(-0.22, -0.28, u);
        lHipZ = lerp(0.12, 0.08, u);
        lKnee = lerp(0.24, 0.32, u);
        rHipX = lerp(-1.96, -1.24, u) - crest * 0.14;
        rHipZ = lerp(-0.68, 0.22, u);
        rKnee = 0.03;
        lArmX = lerp(0.18, 0.08, u);
        lArmY = lerp(-0.15, -0.55, u);
        lArmZ = lerp(-0.82, -0.52, u);
        rArmX = lerp(0.08, 0.2, u);
        rArmY = lerp(-0.58, 0.88, u);
        rArmZ = lerp(0.22, 0.45, u);
      } else if (p < 0.78) {
        // Fase 4: Queda natural da perna e aterrissagem firme do outro lado!
        const u = ss(0.56, 0.78, p);
        const landDip = Math.sin(u * Math.PI);
        hY = lerp(-0.05, -0.1, u) - landDip * 0.04;
        hRotX = lerp(0.22, 0.16, u);
        hRotY = lerp(2.38, Math.PI * 1.82, u);
        hRotZ = lerp(-0.14, 0, u);
        spX = lerp(0.28, 0.22, u);
        spY = lerp(0.36, -0.14, u);
        spZ = lerp(-0.16, 0, u);
        hdX = lerp(-0.18, -0.14, u);
        hdY = lerp(-0.26, 0.1, u);
        lHipX = lerp(-0.28, -0.22, u);
        lHipZ = lerp(0.08, 0.04, u);
        lKnee = lerp(0.32, 0.56, u);
        rHipX = lerp(-1.24, -0.34, u);
        rHipZ = lerp(0.22, -0.04, u);
        rKnee = lerp(0.03, 0.78, u);
        lArmX = lerp(0.08, 0.06, u);
        lArmY = lerp(-0.55, -0.82, u);
        lArmZ = lerp(-0.52, -0.78, u);
        rArmX = lerp(0.2, 0.12, u);
        rArmY = lerp(0.88, 0.34, u);
        rArmZ = lerp(0.45, 0.96, u);
      } else {
        // Fase 5: Retorno fluido e equilibrado para a posição de base voltada pros inimigos!
        const u = ss(0.78, 1.0, p);
        hY = lerp(-0.1, 0, u);
        hRotX = lerp(0.16, 0.06, u);
        hRotY = lerp(Math.PI * 1.82, Math.PI * 2 + 0.16, u);
        hRotZ = 0;
        spX = lerp(0.22, 0.06, u);
        spY = lerp(-0.14, -0.12, u);
        spZ = 0;
        hdX = lerp(-0.14, -0.04, u);
        hdY = lerp(0.1, 0.06, u);
        lHipX = lerp(-0.22, -0.16, u);
        lKnee = lerp(0.56, 0.24, u);
        rHipX = lerp(-0.34, 0.14, u);
        rHipZ = lerp(-0.04, 0, u);
        rKnee = lerp(0.78, 0.16, u);
        lArmX = lerp(0.06, 0.06, u);
        lArmY = lerp(-0.82, -0.92, u);
        lArmZ = lerp(-0.78, -0.78, u);
        rArmX = lerp(0.12, 0.08, u);
        rArmY = lerp(0.34, 0.24, u);
        rArmZ = lerp(0.96, 1.08, u);
      }

      this.hipsTargetOffset.set(0, hY, 0);
      this.setE('Hips', hRotX, hRotY, hRotZ);
      this.setE('Spine', spX, spY, spZ);
      this.setE('Head', hdX, hdY, 0);
      this.setE('RightUpLeg', rHipX, 0, rHipZ);
      this.setE('RightLeg', rKnee, 0, 0);
      this.setE('LeftUpLeg', lHipX, 0, lHipZ);
      this.setE('LeftLeg', lKnee, 0, 0);
      this.setE('LeftArm', lArmX, lArmY, lArmZ);
      this.setE('LeftForeArm', 0, -0.12, 0.06);
      this.setE('RightArm', rArmX, rArmY, rArmZ);
      this.setE('RightForeArm', 0, 0.18, -0.14);
    } else if (this.state === 'whipCombo') {
      // Sequência completa (1.72s) de Chicote & Meia-Lua:
      // 1) Puxa o chicote da cintura (0.00–0.22s)
      // 2) Vira de costas pra câmera, perna/braço direito à frente, braço baixo (0.22–0.42s)
      // 3) Estende o braço direito por baixo lançando o chicote no inimigo (0.42–0.64s)
      // 4) Puxa o alvo pra perto (0.64–0.90s)
      // 5) Guarda o chicote e prepara o giro (0.90–1.04s)
      // 6) Giro Meia-Lua varrendo com a PERNA ESQUERDA estendida (1.04–1.34s)
      // 7) Aterrissagem e retorno suave à base (1.34–1.72s)
      const p = Math.min(1, st / 1.72);
      const ss = (a: number, b: number, x: number) => {
        const u = Math.max(0, Math.min(1, (x - a) / Math.max(1e-4, b - a)));
        return u * u * (3 - 2 * u);
      };
      const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

      let hY = 0;
      let hRotX = 0.04;
      let hRotY = 0.16;
      let hRotZ = 0;
      let spX = 0.06;
      let spY = -0.12;
      let spZ = 0;
      let hdX = -0.04;
      let hdY = 0.06;
      let rHipX = 0.14;
      let rHipZ = 0;
      let rKnee = 0.16;
      let lHipX = -0.16;
      let lHipZ = 0;
      let lKnee = 0.24;
      let lArmX = 0.06;
      let lArmY = -0.92;
      let lArmZ = -0.78;
      let lForeY = -0.12;
      let lForeZ = 0.06;
      let rArmX = 0.08;
      let rArmY = 0.24;
      let rArmZ = 1.08;
      let rForeY = 0.18;
      let rForeZ = -0.14;

      if (p < 0.128) {
        // 1) Puxa o chicote da cintura (0.00–0.22s)
        const u = ss(0, 0.128, p);
        hY = lerp(0, -0.05, u);
        hRotX = lerp(0.04, 0.08, u);
        hRotY = lerp(0.16, 0.42, u);
        spX = lerp(0.06, 0.12, u);
        spY = lerp(-0.12, 0.18, u);
        hdX = lerp(-0.04, -0.06, u);
        hdY = lerp(0.06, -0.16, u);
        rHipX = lerp(0.14, -0.1, u);
        rHipZ = lerp(0, -0.12, u);
        rKnee = lerp(0.16, 0.24, u);
        lHipX = lerp(-0.16, 0.06, u);
        lHipZ = lerp(0, 0.1, u);
        lKnee = lerp(0.24, 0.18, u);
        rArmX = lerp(0.08, 0.18, u);
        rArmY = lerp(0.24, 0.06, u);
        rArmZ = lerp(1.08, 1.02, u);
        rForeY = lerp(0.18, 0.34, u);
        rForeZ = lerp(-0.14, -0.28, u);
        lArmX = lerp(0.06, 0.1, u);
        lArmY = lerp(-0.92, -0.32, u);
        lArmZ = lerp(-0.78, -0.96, u);
      } else if (p < 0.244) {
        // 2) Vira de costas pra câmera: perna direita e braço direito à frente, braço baixo (0.22–0.42s)
        const u = ss(0.128, 0.244, p);
        hY = lerp(-0.05, -0.09, u);
        hRotX = lerp(0.08, 0.12, u);
        hRotY = lerp(0.42, 1.35, u);
        hRotZ = lerp(0, 0.05, u);
        spX = lerp(0.12, 0.18, u);
        spY = lerp(0.18, -0.14, u);
        spZ = lerp(0, -0.06, u);
        hdX = lerp(-0.06, -0.1, u);
        hdY = lerp(-0.16, 0.28, u);
        rHipX = lerp(-0.1, -0.18, u);
        rHipZ = lerp(-0.12, -0.28, u);
        rKnee = lerp(0.24, 0.26, u);
        lHipX = lerp(0.06, 0.1, u);
        lHipZ = lerp(0.1, 0.22, u);
        lKnee = lerp(0.18, 0.16, u);
        rArmX = lerp(0.18, 0.14, u);
        rArmY = lerp(0.06, -0.04, u);
        rArmZ = lerp(1.02, 0.62, u);
        rForeY = lerp(0.34, 0.06, u);
        rForeZ = lerp(-0.28, -0.18, u);
        lArmX = lerp(0.1, 0.14, u);
        lArmY = lerp(-0.32, 0.18, u);
        lArmZ = lerp(-0.96, -1.04, u);
        lForeY = lerp(-0.12, -0.22, u);
        lForeZ = lerp(0.06, 0.14, u);
      } else if (p < 0.372) {
        // 3) Estende o braço direito por baixo para lançar o chicote até o inimigo (0.42–0.64s)
        const u = ss(0.244, 0.372, p);
        const snap = Math.sin(u * Math.PI);
        hY = lerp(-0.09, -0.06, u);
        hRotX = lerp(0.12, 0.1, u);
        hRotY = lerp(1.35, 1.38, u);
        hRotZ = lerp(0.05, 0.08, u);
        spX = lerp(0.18, 0.14, u);
        spY = lerp(-0.14, -0.28, u);
        spZ = lerp(-0.06, -0.12, u);
        hdX = lerp(-0.1, -0.08, u);
        hdY = lerp(0.28, 0.36, u);
        rHipX = lerp(-0.18, -0.22, u);
        rHipZ = lerp(-0.28, -0.34, u);
        rKnee = lerp(0.26, 0.22, u);
        lHipX = lerp(0.1, 0.12, u);
        lHipZ = lerp(0.22, 0.26, u);
        lKnee = lerp(0.16, 0.14, u);
        rArmX = lerp(0.14, 0.04, u);
        rArmY = lerp(-0.04, 0.08, u);
        rArmZ = lerp(0.62, 0.16, u) + snap * 0.06;
        rForeY = lerp(0.06, 0.0, u);
        rForeZ = lerp(-0.18, 0.0, u);
        lArmX = lerp(0.14, 0.12, u);
        lArmY = lerp(0.18, 0.28, u);
        lArmZ = lerp(-1.04, -0.92, u);
        lForeY = -0.22;
        lForeZ = 0.14;
      } else if (p < 0.523) {
        // 4) Puxa o alvo pra perto inclinando o tronco para trás com firmeza (0.64–0.90s)
        const u = ss(0.372, 0.523, p);
        hY = lerp(-0.06, -0.11, u);
        hRotX = lerp(0.1, -0.1, u);
        hRotY = lerp(1.38, 1.32, u);
        hRotZ = lerp(0.08, -0.06, u);
        spX = lerp(0.14, -0.18, u);
        spY = lerp(-0.28, 0.22, u);
        spZ = lerp(-0.12, 0.08, u);
        hdX = lerp(-0.08, 0.12, u);
        hdY = lerp(0.36, 0.18, u);
        rHipX = lerp(-0.22, -0.28, u);
        rHipZ = lerp(-0.34, -0.24, u);
        rKnee = lerp(0.22, 0.42, u);
        lHipX = lerp(0.12, -0.14, u);
        lHipZ = lerp(0.26, 0.22, u);
        lKnee = lerp(0.14, 0.34, u);
        rArmX = lerp(0.04, 0.2, u);
        rArmY = lerp(0.08, -0.62, u);
        rArmZ = lerp(0.16, 0.54, u);
        rForeY = lerp(0.0, 0.65, u);
        rForeZ = lerp(0.0, -0.32, u);
        lArmX = lerp(0.12, 0.16, u);
        lArmY = lerp(0.28, 0.05, u);
        lArmZ = lerp(-0.92, -0.82, u);
        lForeY = lerp(-0.22, -0.32, u);
        lForeZ = lerp(0.14, 0.2, u);
      } else if (p < 0.605) {
        // 5) Guarda o chicote e agacha carregando o giro na perna direita (0.90–1.04s)
        const u = ss(0.523, 0.605, p);
        hY = lerp(-0.11, -0.13, u);
        hRotX = lerp(-0.1, 0.28, u);
        hRotY = lerp(1.32, 1.9, u);
        hRotZ = lerp(-0.06, 0.14, u);
        spX = lerp(-0.18, 0.38, u);
        spY = lerp(0.22, 0.26, u);
        spZ = lerp(0.08, -0.24, u);
        hdX = lerp(0.12, -0.28, u);
        hdY = lerp(0.18, -0.22, u);
        rHipX = lerp(-0.28, -0.44, u);
        rHipZ = lerp(-0.24, -0.1, u);
        rKnee = lerp(0.42, 0.72, u);
        lHipX = lerp(-0.14, -0.58, u);
        lHipZ = lerp(0.22, 0.14, u);
        lKnee = lerp(0.34, 0.86, u);
        rArmX = lerp(0.2, 0.24, u);
        rArmY = lerp(-0.62, 0.36, u);
        rArmZ = lerp(0.54, 1.0, u);
        rForeY = lerp(0.65, 0.2, u);
        rForeZ = lerp(-0.32, -0.18, u);
        lArmX = lerp(0.16, -0.18, u);
        lArmY = lerp(0.05, 0.28, u);
        lArmZ = lerp(-0.82, -0.52, u);
        lForeY = lerp(-0.32, -0.12, u);
        lForeZ = lerp(0.2, 0.08, u);
      } else if (p < 0.779) {
        // 6) ALTERNÂNCIA DINÂMICA: chute_frontal_02 OU golpe_lateral (1.04–1.34s)
        const u = ss(0.605, 0.779, p);
        const crest = Math.sin(u * Math.PI);
        if (this.kickStyle === 'chute_frontal_02') {
          // Chute frontal alto direto (corpo inclinado para trás, joelho estala à frente!)
          hY = lerp(-0.1, 0.04, crest);
          hRotX = lerp(0.18, -0.22 * crest, u);
          hRotY = lerp(1.9, Math.PI * 2, Math.min(1, u * 1.4));
          hRotZ = 0;
          spX = lerp(0.24, -0.32 * crest, u);
          spY = lerp(0.14, 0.04, u);
          spZ = 0;
          hdX = lerp(-0.16, 0.22 * crest, u);
          hdY = 0;
          lHipX = lerp(-0.42, -0.14, u);
          lHipZ = 0.06;
          lKnee = lerp(0.55, 0.14, u);
          // Perna direita lança chute frontal alto!
          rHipX = lerp(-0.35, -1.78, Math.sin(u * Math.PI * 0.65));
          rHipZ = -0.06;
          rKnee = u < 0.35 ? lerp(1.15, 0.12, u / 0.35) : lerp(0.06, 0.42, (u - 0.35) / 0.65);
          lArmX = lerp(-0.1, -0.38 * crest, u);
          lArmY = -0.82;
          lArmZ = -0.58;
          lForeY = -0.2;
          lForeZ = 0.14;
          rArmX = lerp(0.2, 0.32 * crest, u);
          rArmY = 0.48;
          rArmZ = 0.88;
          rForeY = 0.2;
          rForeZ = -0.16;
        } else {
          // Golpe Lateral / Meia-Lua com a PERNA ESQUERDA alta e estendida varrendo os inimigos
          hY = lerp(-0.13, -0.02, Math.min(1, u * 1.6)) + crest * 0.04;
          hRotX = lerp(0.28, 0.22, u);
          hRotY = lerp(1.9, 5.25, u);
          hRotZ = lerp(0.14, 0.26 * crest, u);
          spX = lerp(0.38, 0.28, u);
          spY = lerp(0.26, -0.32, u);
          spZ = lerp(-0.24, -0.44 * crest + 0.1 * u, u);
          hdX = lerp(-0.28, -0.18, u);
          hdY = lerp(-0.22, 0.26, u);
          rHipX = lerp(-0.44, -0.24, u);
          rHipZ = lerp(-0.1, -0.08, u);
          rKnee = lerp(0.72, 0.26, u);
          lHipX = lerp(-0.58, -1.32, u) - crest * 0.56;
          lHipZ = lerp(0.14, 0.58 * crest - 0.14 * u, u);
          lKnee = lerp(0.86, 0.04, Math.min(1, u * 2.2));
          lArmX = lerp(-0.18, 0.16, u);
          lArmY = lerp(0.28, -0.68, u);
          lArmZ = lerp(-0.52, -0.32, u);
          lForeY = -0.1;
          lForeZ = 0.06;
          rArmX = lerp(0.24, 0.1, u);
          rArmY = lerp(0.36, 0.58, u);
          rArmZ = lerp(1.0, 0.52, u);
          rForeY = 0.16;
          rForeZ = -0.12;
        }
      } else if (p < 0.895) {
        // 7a) Aterrissagem controlada da perna esquerda completando o giro (1.34–1.54s)
        const u = ss(0.779, 0.895, p);
        const landDip = Math.sin(u * Math.PI);
        hY = lerp(-0.02, -0.09, u) - landDip * 0.035;
        hRotX = lerp(0.22, 0.14, u);
        hRotY = lerp(5.25, Math.PI * 1.9, u);
        hRotZ = lerp(0.08, 0, u);
        spX = lerp(0.28, 0.18, u);
        spY = lerp(-0.32, -0.14, u);
        spZ = lerp(0.08, 0, u);
        hdX = lerp(-0.18, -0.1, u);
        hdY = lerp(0.26, 0.08, u);
        rHipX = lerp(-0.24, -0.16, u);
        rHipZ = lerp(-0.08, -0.02, u);
        rKnee = lerp(0.26, 0.44, u);
        lHipX = lerp(-1.32, -0.32, u);
        lHipZ = lerp(-0.08, 0.02, u);
        lKnee = lerp(0.04, 0.68, u);
        lArmX = lerp(0.16, 0.06, u);
        lArmY = lerp(-0.68, -0.84, u);
        lArmZ = lerp(-0.32, -0.78, u);
        rArmX = lerp(0.1, 0.1, u);
        rArmY = lerp(0.58, 0.32, u);
        rArmZ = lerp(0.52, 0.98, u);
      } else {
        // 7b) Retorno suave à base de combate voltada pros inimigos (1.54–1.72s)
        const u = ss(0.895, 1.0, p);
        hY = lerp(-0.09, 0, u);
        hRotX = lerp(0.14, 0.04, u);
        hRotY = lerp(Math.PI * 1.9, Math.PI * 2 + 0.16, u);
        hRotZ = 0;
        spX = lerp(0.18, 0.06, u);
        spY = lerp(-0.14, -0.12, u);
        spZ = 0;
        hdX = lerp(-0.1, -0.04, u);
        hdY = lerp(0.08, 0.06, u);
        rHipX = lerp(-0.16, 0.14, u);
        rHipZ = lerp(-0.02, 0, u);
        rKnee = lerp(0.44, 0.16, u);
        lHipX = lerp(-0.32, -0.16, u);
        lHipZ = lerp(0.02, 0, u);
        lKnee = lerp(0.68, 0.24, u);
        lArmX = 0.06;
        lArmY = lerp(-0.84, -0.92, u);
        lArmZ = -0.78;
        rArmX = lerp(0.1, 0.08, u);
        rArmY = lerp(0.32, 0.24, u);
        rArmZ = lerp(0.98, 1.08, u);
      }

      this.hipsTargetOffset.set(0, hY, 0);
      this.setE('Hips', hRotX, hRotY, hRotZ);
      this.setE('Spine', spX, spY, spZ);
      this.setE('Head', hdX, hdY, 0);
      this.setE('RightUpLeg', rHipX, 0, rHipZ);
      this.setE('RightLeg', rKnee, 0, 0);
      this.setE('LeftUpLeg', lHipX, 0, lHipZ);
      this.setE('LeftLeg', lKnee, 0, 0);
      this.setE('LeftArm', lArmX, lArmY, lArmZ);
      this.setE('LeftForeArm', 0, lForeY, lForeZ);
      this.setE('RightArm', rArmX, rArmY, rArmZ);
      this.setE('RightForeArm', 0, rForeY, rForeZ);
    } else if (this.state === 'pose') {
      this.setE('Spine', -0.08, -0.2, 0);
      this.setE('LeftArm', 0, -1.5, 0.32);
      this.setE('LeftForeArm', 0, 0, 0);
      this.setE('RightArm', 0, 0.45, 0.55);
    } else if (this.state === 'stepOut') {
      // Salto ágil (0.52s) pra fora da viatura parada!
      const p = Math.min(1, st / 0.52);
      if (p < 0.6) {
        const a = p / 0.6;
        const hop = Math.sin(a * Math.PI);
        this.hipsTargetOffset.set(0, hop * 0.14, 0);
        this.setE('Hips', 0.18 * hop, 0.12, 0);
        this.setE('Spine', 0.2 * hop, -0.16, 0);
        this.setE('RightUpLeg', -0.72 * hop, 0, 0);
        this.setE('RightLeg', 0.96 * hop, 0, 0);
        this.setE('LeftUpLeg', -0.48 * hop, 0, 0);
        this.setE('LeftLeg', 0.72 * hop, 0, 0);
        this.setE('LeftArm', 0, -1.42, -0.25 + 0.35 * hop);
        this.setE('RightArm', -0.2 * hop, 0.3, 0.95 - 0.55 * hop);
      } else {
        const l = (p - 0.6) / 0.4;
        const crouch = Math.sin(l * Math.PI);
        this.hipsTargetOffset.set(0, -crouch * 0.095, 0);
        this.setE('Spine', 0.26 * crouch, -0.14, 0);
        this.setE('LeftUpLeg', -0.58 * crouch, 0, 0);
        this.setE('LeftLeg', 0.88 * crouch, 0, 0);
        this.setE('RightUpLeg', -0.34 * crouch, 0, 0);
        this.setE('RightLeg', 0.64 * crouch, 0, 0);
        this.setE('LeftArm', 0, -1.5, -0.12);
        this.setE('RightArm', 0.1, 0.28, 1.05);
      }
    } else if (this.state === 'chute_frontal_02') {
      // Chute frontal rápido (0.58s)
      const p = Math.min(1, st / 0.58);
      const snap = Math.sin(p * Math.PI);
      this.hipsTargetOffset.set(0, snap * 0.04, 0);
      this.setE('Hips', -0.2 * snap, 0, 0);
      this.setE('Spine', -0.26 * snap, 0, 0);
      this.setE('Head', 0.18 * snap, 0, 0);
      this.setE('LeftUpLeg', -0.12, 0, 0.05);
      this.setE('LeftLeg', 0.18, 0, 0);
      this.setE('RightUpLeg', -1.78 * snap, 0, -0.05);
      this.setE('RightLeg', p < 0.35 ? 0.9 * (1 - p / 0.35) : 0.35 * ((p - 0.35) / 0.65), 0, 0);
      this.setE('LeftArm', -0.25 * snap, -1.0, -0.62);
      this.setE('RightArm', 0.28 * snap, 0.42, 0.85);
    } else if (this.state === 'golpe_lateral') {
      // Golpe lateral / circular (0.62s)
      const p = Math.min(1, st / 0.62);
      const arc = Math.sin(p * Math.PI);
      this.hipsTargetOffset.set(0, arc * 0.06, 0);
      this.setE('Hips', 0.14 * arc, -0.95 * arc, 0.32 * arc);
      this.setE('Spine', 0.16 * arc, 0.55 * arc, -0.28 * arc);
      this.setE('Head', -0.1 * arc, 0.35 * arc, 0);
      this.setE('RightUpLeg', -0.18, 0, -0.06);
      this.setE('RightLeg', 0.22, 0, 0);
      this.setE('LeftUpLeg', -1.25 * arc, 0, 0.68 * arc);
      this.setE('LeftLeg', 0.12 * (1 - arc * 0.7), 0, 0);
      this.setE('LeftArm', 0.08, -0.78, -0.44);
      this.setE('RightArm', 0.12, 0.45, 0.66);
    } else if (this.state === 'arremesso_beisebol') {
      // Arremesso estilo arremessador de beisebol (0.56s) para granada criogênica e objetos
      const p = Math.min(1, st / 0.56);
      if (p < 0.42) {
        const w = Math.sin((p / 0.42) * (Math.PI / 2));
        this.hipsTargetOffset.set(0, -0.04 * w, 0);
        this.setE('Hips', -0.08 * w, -0.68 * w, 0);
        this.setE('Spine', -0.16 * w, -0.48 * w, -0.14 * w);
        this.setE('Head', 0.08 * w, 0.72 * w, 0);
        // Levanta a perna da frente como no arremesso de beisebol
        this.setE('LeftUpLeg', -1.05 * w, 0, 0.08 * w);
        this.setE('LeftLeg', 1.15 * w, 0, 0);
        this.setE('RightUpLeg', 0.18 * w, 0, -0.08 * w);
        this.setE('RightLeg', 0.24 * w, 0, 0);
        // Arma o braço direito bem atrás e alto
        this.setE('RightArm', -0.95 * w, -0.35 * w, -1.25 * w);
        this.setE('RightForeArm', 0, 0.55 * w, -0.38 * w);
        this.setE('LeftArm', 0.1, -1.05 * w, -0.42);
      } else {
        const f = Math.min(1, (p - 0.42) / 0.34);
        const e = 1 - Math.pow(1 - f, 2);
        this.hipsTargetOffset.set(0, -0.06 * (1 - f * 0.5), 0.1 * e);
        this.setE('Hips', 0.16 * e, 0.48 * e, 0);
        this.setE('Spine', 0.32 * e, 0.58 * e, 0.16 * e);
        this.setE('Head', -0.22 * e, -0.6 * e, 0);
        this.setE('LeftUpLeg', -0.52 * e, 0, 0);
        this.setE('LeftLeg', 0.58 * e, 0, 0);
        this.setE('RightUpLeg', 0.48 * e, 0, 0);
        this.setE('RightLeg', 0.22 * e, 0, 0);
        // Chicotada rápida do braço direito cruzando à frente
        this.setE('RightArm', -0.28 + 0.9 * e, 1.45 * e, 0.42 * e);
        this.setE('RightForeArm', 0, -0.15 * e, 0);
        this.setE('LeftArm', 0.24 * e, -0.78, -0.75);
      }
    } else if (this.state === 'mortal') {
      // Salto acrobático mortal 360° (0.52s) para esquivas e movimentos aéreos
      const p = Math.min(1, st / 0.52);
      const lift = Math.sin(p * Math.PI) * 0.44;
      const tuck = Math.sin(p * Math.PI);
      this.hipsTargetOffset.set(0, lift, 0);
      this.setE('Hips', -p * Math.PI * 2, 0, 0);
      this.setE('Spine', 0.52 * tuck, 0, 0);
      this.setE('Head', 0.32 * tuck, 0, 0);
      this.setE('LeftUpLeg', -1.25 * tuck, 0, 0.12);
      this.setE('LeftLeg', 1.65 * tuck, 0, 0);
      this.setE('RightUpLeg', -1.18 * tuck, 0, -0.12);
      this.setE('RightLeg', 1.58 * tuck, 0, 0);
      this.setE('LeftArm', -0.45 * tuck, -0.95, -0.45);
      this.setE('RightArm', -0.45 * tuck, 0.95, 0.45);
    } else if (this.state === 'aterrorizado' || this.state === 'cair') {
      // Efeito/animação de dano da Mirsileide desativado a pedido do jogador.
    } else if (this.state === 'mergulhar') {
      // Mergulho tático entrando ou saindo da viatura (0.58s), aterrissando em pose de combate!
      const p = Math.min(1, st / 0.58);
      if (p < 0.62) {
        const a = p / 0.62;
        const arc = Math.sin(a * Math.PI);
        this.hipsTargetOffset.set(0, arc * 0.2 - 0.14 * a, a * 0.16);
        this.setE('Hips', 0.92 * arc + 0.35 * a, 0.14, 0);
        this.setE('Spine', 0.42 * arc, -0.14, 0);
        this.setE('Head', -0.38 * arc, 0, 0);
        this.setE('LeftUpLeg', 0.48 * arc, 0, 0.08);
        this.setE('LeftLeg', 0.62 * arc, 0, 0);
        this.setE('RightUpLeg', 0.32 * arc, 0, -0.08);
        this.setE('RightLeg', 0.72 * arc, 0, 0);
        this.setE('LeftArm', -0.78 * arc, -1.25, 0.15);
        this.setE('RightArm', -0.72 * arc, 1.0, 0.25);
      } else {
        const l = (p - 0.62) / 0.38;
        const settle = Math.sin(l * Math.PI);
        this.hipsTargetOffset.set(0, -0.12 * settle, 0);
        this.setE('Hips', 0.18 * settle, 0.12, 0);
        this.setE('Spine', 0.28 * settle, -0.12, 0);
        this.setE('LeftUpLeg', -0.52 * settle, 0, 0);
        this.setE('LeftLeg', 0.78 * settle, 0, 0);
        this.setE('RightUpLeg', -0.24 * settle, 0, 0);
        this.setE('RightLeg', 0.52 * settle, 0, 0);
        this.setE('LeftArm', 0, -1.5, -0.08);
        this.setE('RightArm', 0.1, 0.32, 0.95);
      }
    } else if (this.state === 'danca') {
      // Dança comemorativa / provocação livre no Modo Manual!
      const beat = t * 6.8;
      const sway = Math.sin(beat);
      const bounce = Math.abs(Math.sin(beat));
      this.hipsTargetOffset.set(sway * 0.06, -bounce * 0.045, 0);
      this.setE('Hips', 0.08 * bounce, sway * 0.32, -sway * 0.14);
      this.setE('Spine', -0.06 + 0.08 * bounce, -sway * 0.28, sway * 0.12);
      this.setE('Head', -0.06 * bounce, sway * 0.24, -sway * 0.16);
      this.setE('LeftUpLeg', -0.22 * bounce, 0, 0.08 + sway * 0.1);
      this.setE('LeftLeg', 0.34 * bounce, 0, 0);
      this.setE('RightUpLeg', -0.22 * bounce, 0, -0.08 + sway * 0.1);
      this.setE('RightLeg', 0.34 * bounce, 0, 0);
      // Braços em onda alegre no ritmo!
      this.setE('LeftArm', -0.65 + Math.sin(beat * 2) * 0.35, -0.45 + sway * 0.45, -0.52 - Math.cos(beat) * 0.32);
      this.setE('LeftForeArm', 0, -0.55 + Math.sin(beat) * 0.3, 0);
      this.setE('RightArm', -0.65 - Math.sin(beat * 2) * 0.35, 0.45 + sway * 0.45, 0.52 + Math.cos(beat) * 0.32);
      this.setE('RightForeArm', 0, 0.55 + Math.sin(beat) * 0.3, 0);
    } else if (this.state === 'morto') {
      // Estado de morte persistente: corpo caído no exato local do óbito sem sumir
      this.hipsTargetOffset.set(0, -0.39, -0.1);
      this.setE('Hips', -1.52, 0.18, 0.12);
      this.setE('Spine', 0.06, -0.08, 0.06);
      this.setE('Head', -0.08, 0.42, 0.18);
      this.setE('LeftUpLeg', 0.06, 0, 0.22);
      this.setE('LeftLeg', 0.18, 0, 0);
      this.setE('RightUpLeg', -0.04, 0, -0.26);
      this.setE('RightLeg', 0.28, 0, 0);
      this.setE('LeftArm', 0.12, -0.22, -1.18);
      this.setE('LeftForeArm', 0, -0.18, 0);
      this.setE('RightArm', 0.18, 0.28, 1.12);
      this.setE('RightForeArm', 0, 0.22, 0);
    }

    // Interpolação ágil e responsiva combinando com a velocidade real do jogo!
    const damp =
      this.state === 'whip'
        ? 60
        : this.state === 'whipCombo'
          ? 56
          : this.state === 'attack' || this.state === 'kick' || this.state === 'chute_frontal_02' || this.state === 'golpe_lateral' || this.state === 'mortal'
            ? 52
            : this.state === 'throw' || this.state === 'arremesso_beisebol' || this.state === 'stepOut' || this.state === 'mergulhar' || this.state === 'aterrorizado' || this.state === 'cair'
              ? 40
              : this.state === 'walk' || this.state === 'danca'
                ? 32
                : this.state === 'morto'
                  ? 14
                  : 22;
    const alpha = 1 - Math.exp(-damp * clampedDt);
    for (const name of BONE_ORDER) {
      const b = this.bones.get(name);
      const c = this.curEuler.get(name);
      const tg = this.tgtEuler.get(name);
      if (!b || !c || !tg) continue;
      c.x += (tg.x - c.x) * alpha;
      let dy = tg.y - c.y;
      if (
        this.state !== 'kick' &&
        this.state !== 'whipCombo' &&
        this.state !== 'mortal' &&
        this.state !== 'chute_frontal_02' &&
        this.state !== 'golpe_lateral'
      ) {
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
      }
      c.y += dy * alpha;
      c.z += (tg.z - c.z) * alpha;
      b.rotation.copy(c);
    }

    const hips = this.bones.get('Hips');
    const hRest = this.restPos.get('Hips');
    if (hips && hRest) {
      this.hipsPosOffset.lerp(this.hipsTargetOffset, alpha);
      hips.position.copy(hRest).add(this.hipsPosOffset);
    }

    // ATERRAMENTO EXATO: força a sola do pé mais baixo a tocar y = 0.000 em todo frame!
    // (Exceto em saltos aéreos, mortal, mergulho, queda e estado de morte persistente!)
    this.root.updateMatrixWorld(true);
    const skipGroundClamp =
      this.state === 'stepOut' ||
      this.state === 'mortal' ||
      this.state === 'mergulhar' ||
      this.state === 'cair' ||
      this.state === 'morto';
    if (hips && this.leftLegBone && this.rightLegBone && !skipGroundClamp) {
      const invRoot = this._invRootMat.copy(this.root.matrixWorld).invert();
      this._tmpV1.set(0, -0.25, 0).applyMatrix4(this.leftLegBone.matrixWorld).applyMatrix4(invRoot);
      this._tmpV2.set(0, -0.25, 0).applyMatrix4(this.rightLegBone.matrixWorld).applyMatrix4(invRoot);
      const lowestFootY = Math.min(this._tmpV1.y, this._tmpV2.y);
      // Desce/ajusta suavemente o quadril para nunca flutuar acima nem afundar abaixo do chão!
      hips.position.y -= lowestFootY;
      this.root.updateMatrixWorld(true);
    }

    // Visibilidade inteligente: chicote enrolado na cintura fora de combate; saca na mão só na chicotada; segunda pistola aparece com Vel.Atq alta!
    const dualEnabled =
      this.attackRate >= 1.45 && this.state !== 'whip' && this.state !== 'whipCombo' && this.state !== 'throw';
    const whipActive = this.state === 'whip' || (this.state === 'whipCombo' && st >= 0.08 && st < 0.96);
    if (this.whipHolder) this.whipHolder.visible = whipActive;
    if (this.waistWhipCoil) this.waistWhipCoil.visible = !whipActive;
    if (this.rightPistolHolder) this.rightPistolHolder.visible = dualEnabled;

    // Flash 3D rosa/branco alternado nas pistolas
    if (this.pistolMuzzleFlash) {
      const showLeft = this.state === 'attack' && this.attackRecoil > 0.48 && (!dualEnabled || this.shotHandToggle === 0);
      this.pistolMuzzleFlash.visible = showLeft;
      if (showLeft) {
        const s = 0.95 + Math.random() * 0.55;
        this.pistolMuzzleFlash.scale.setScalar(s);
        this.pistolMuzzleFlash.rotation.x = Math.random() * Math.PI * 2;
      }
    }
    if (this.rightPistolMuzzleFlash) {
      const showRight = dualEnabled && this.state === 'attack' && this.attackRecoil > 0.48 && this.shotHandToggle === 1;
      this.rightPistolMuzzleFlash.visible = showRight;
      if (showRight) {
        const s = 0.95 + Math.random() * 0.55;
        this.rightPistolMuzzleFlash.scale.setScalar(s);
        this.rightPistolMuzzleFlash.rotation.x = Math.random() * Math.PI * 2;
      }
    }

    // Física real Verlet do chicote livre quando sacado na mão direita
    if (whipActive) {
      this.updateWhipPhysics(clampedDt, t, st);
    }
  }

  private updateWhipPhysics(dt: number, t: number, st: number): void {
    if (!this.whipReady || !this.whipAnchorObj || this.whipBones.length < 2) return;

    const invRoot = this._invRootMat.copy(this.root.matrixWorld).invert();
    const invRootQuat = this._invRootQuat.setFromRotationMatrix(invRoot);

    const anchor = this._tmpV1;
    this.whipAnchorObj.getWorldPosition(anchor).applyMatrix4(invRoot);

    const n = this.whipPos.length;
    const isCracking = this.state === 'whip' && st >= 0.05 && st < 0.2;
    const isComboThrow = this.state === 'whipCombo' && st >= 0.42 && st < 0.64;
    const isComboPull = this.state === 'whipCombo' && st >= 0.64 && st < 0.96;
    const isComboPrep = this.state === 'whipCombo' && st < 0.42;
    const isSpinKick = this.state === 'kick' && st >= 0.14 && st < 0.56;
    const isWindup = this.state === 'whip' && st < 0.05;
    const isRunning = this.state === 'walk';

    const subSteps = 2;
    const subDt = dt / subSteps;
    const subDt2 = subDt * subDt;
    const gravityY = -32.0; // Gravidade real pesada: cai mole até o chão (zero aspecto de arame!)
    const damping = isCracking || isComboThrow || isComboPull || isSpinKick ? 0.88 : 0.84;
    const floorY = 0.014;

    for (let step = 0; step < subSteps; step++) {
      this.whipPos[0].copy(anchor);
      this.whipPrev[0].copy(anchor);

      for (let i = 1; i < n; i++) {
        const p = this.whipPos[i];
        const prev = this.whipPrev[i];
        const vx = (p.x - prev.x) * damping;
        const vy = (p.y - prev.y) * damping;
        const vz = (p.z - prev.z) * damping;
        prev.copy(p);

        let fx = 0;
        let fy = gravityY;
        let fz = 0;

        if (isWindup) {
          fx = -1.8;
          fy = 7.5;
          fz = -22.0;
        } else if (isComboPrep) {
          // Logo ao puxar da cintura e virar de costas: o chicote desenrola baixo pronto pro arremesso
          fx = 12.0;
          fy = -10.0;
          fz = -8.0;
        } else if (isComboThrow) {
          // Lança o chicote POR BAIXO ao longo do braço direito (-X no modelo = direção do inimigo!)
          const frac = i / (n - 1);
          const waveP = Math.min(1, (st - 0.42) / 0.22);
          const wave = Math.sin(frac * Math.PI * 2.2 - waveP * Math.PI * 3.0) * (1 - waveP * 0.55) * 0.09;
          const targetX = anchor.x - frac * 0.92;
          const targetY = Math.max(0.18, anchor.y - 0.06 * (1 - frac) + 0.08 * frac + wave);
          const targetZ = anchor.z + frac * 0.14;
          const pull = 720 * (0.55 + waveP * 0.85);
          fx = (targetX - p.x) * pull;
          fy = (targetY - p.y) * pull;
          fz = (targetZ - p.z) * pull;
        } else if (isComboPull) {
          // Tenso horizontalmente enquanto ela puxa o alvo pra perto!
          const frac = i / (n - 1);
          const pullP = Math.min(1, (st - 0.64) / 0.26);
          const len = 0.86 * (1 - pullP * 0.42);
          const targetX = anchor.x - frac * len;
          const targetY = Math.max(0.24, anchor.y + 0.04 * frac);
          const targetZ = anchor.z + frac * 0.12;
          const pull = 780;
          fx = (targetX - p.x) * pull;
          fy = (targetY - p.y) * pull;
          fz = (targetZ - p.z) * pull;
        } else if (isSpinKick) {
          // Força centrífuga natural enquanto a Mih gira na Meia-Lua!
          const frac = i / (n - 1);
          const ang = ((st - 0.14) / 0.42) * Math.PI * 2;
          fx = -Math.cos(ang) * (12 + frac * 18);
          fy = -6.0 + frac * 4.0;
          fz = -Math.sin(ang) * (12 + frac * 18);
        } else if (isCracking) {
          // Estica TODO o chicote reto pra frente numa chicotada real de alta velocidade!
          const frac = i / (n - 1);
          const waveP = Math.min(1, (st - 0.05) / 0.14);
          const wave = Math.sin(frac * Math.PI * 2.0 - waveP * Math.PI * 3.2) * (1 - waveP * 0.65) * 0.11;
          const targetX = anchor.x * (1 - frac * 0.6);
          const targetY = Math.max(0.22, anchor.y - 0.01 * frac + wave);
          const targetZ = anchor.z + frac * 0.74;
          const pull = 680 * (0.55 + waveP * 0.85);
          fx = (targetX - p.x) * pull;
          fy = (targetY - p.y) * pull;
          fz = (targetZ - p.z) * pull;
        } else if (isRunning) {
          // Corrida rápida: chicote arrasta mole no chão atrás dos pés
          fx = Math.sin(t * 16.8 - i * 0.45) * 0.6;
          fz = -14.0;
        } else {
          // Parada / atirando: cai completamente reto/mole pela gravidade até encostar no chão!
          fx = Math.sin(t * 3.2 - i * 0.35) * 0.22;
          fz = -0.35;
        }

        p.x += vx + fx * subDt2;
        p.y += vy + fy * subDt2;
        p.z += vz + fz * subDt2;

        if (p.y < floorY) {
          p.y = floorY;
          prev.x = p.x - (p.x - prev.x) * 0.55;
          prev.z = p.z - (p.z - prev.z) * 0.55;
        }
      }

      // 12 iterações = corda de couro real, firme no comprimento e totalmente flexível!
      for (let iter = 0; iter < 12; iter++) {
        this.whipPos[0].copy(anchor);
        for (let i = 0; i < n - 1; i++) {
          const a = this.whipPos[i];
          const b = this.whipPos[i + 1];
          const segLen = this.whipSegLens[i] || 0.052;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const d = Math.hypot(dx, dy, dz) || 1e-5;
          const diff = (d - segLen) / d;
          if (i === 0) {
            b.x -= dx * diff;
            b.y -= dy * diff;
            b.z -= dz * diff;
          } else {
            a.x += dx * diff * 0.5;
            a.y += dy * diff * 0.5;
            a.z += dz * diff * 0.5;
            b.x -= dx * diff * 0.5;
            b.y -= dy * diff * 0.5;
            b.z -= dz * diff * 0.5;
          }
          if (b.y < floorY) b.y = floorY;
        }
      }
    }

    // Orienta TODOS os ossos (bone_1..Tail_10) na direção exata da corda!
    for (let i = 0; i < n - 1; i++) {
      const bone = this.whipBones[i];
      const parent = bone.parent;
      if (!parent) continue;

      const dir = this._tmpV2.subVectors(this.whipPos[i + 1], this.whipPos[i]);
      if (dir.lengthSq() < 1e-8) continue;
      dir.normalize();

      const qInRoot = this._tmpQ1.setFromUnitVectors(this._upY, dir);
      parent.getWorldQuaternion(this._parentWorldQ);
      const qParentInRoot = this._tmpQ2.copy(invRootQuat).multiply(this._parentWorldQ);
      bone.quaternion.copy(qParentInRoot.invert().multiply(qInRoot));
      bone.updateMatrixWorld(true);
    }

    if (this.whipBones[n - 1]) {
      this.whipBones[n - 1].quaternion.identity();
    }
    void this._tmpV3;
    void this._tmpM1;
    void this._tmpM2;
  }
}
