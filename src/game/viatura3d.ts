import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyDirectTextureToObject } from './glbTextureFix';

const TRUCK_TEX_URL = '/assets/mih/tex/truck_base.jpg?v=1';

const CANVAS_W = 640;
const CANVAS_H = 360;

// Caminho codificado corretamente para suportar espaços e parênteses nos nomes dos arquivos .glb
const POLICE_TRUCK_RAW_PATH = '/assets/mih/police truck 3d model.glb';
const POLICE_TRUCK_GLB_URL = encodeURI(POLICE_TRUCK_RAW_PATH);

// Dimensões exatas do modelo "police truck 3d model.glb":
// X (comprimento): [-0.500, +0.500] (frente = +X, traseira = -X)
// Y (altura):      [ 0.000, +0.345] (pneus apoiados exatamente em y = 0)
// Z (largura):     [-0.197, +0.197]
// Giroflex/sirene: X ≈ [-0.043, +0.067], Y ≈ [0.329, 0.345], Z ≈ [-0.102, +0.101]
const TRUCK_GLB_SCALE = 4.9;
const TRUCK_HITBOX_HALF_W = 162; // Alinhado com a carroceria frontal maior na escala 1.0

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let envTex: THREE.Texture | null = null;
let truckRoot: THREE.Group | null = null;
let fallbackGroup: THREE.Group | null = null;
let glbGroup: THREE.Group | null = null;
let glbLoaded = false;
let glbLoading = false;
let glbFailed = false;

let redLightMat: THREE.MeshBasicMaterial | null = null;
let blueLightMat: THREE.MeshBasicMaterial | null = null;
let redPointLight: THREE.PointLight | null = null;
let bluePointLight: THREE.PointLight | null = null;

let isSoftwareGl = false;
let initFailed = false;
let lastDrawMs = 0;
let groundYRatio = 0.72; // atualizado dinamicamente via projeção exata da câmera 3D
let sirenYRatio = 0.25;
let headlightYRatio = 0.55;

export function getViaturaHitboxHalfWidth(scale = 1): number {
  return TRUCK_HITBOX_HALF_W * scale;
}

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

/**
 * Fallback leve exibido apenas durante o carregamento inicial do GLB da viatura (1.3 MB)
 * ou caso o dispositivo não suporte WebGL.
 */
function buildTempFallbackGroup(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.5 });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.4, metalness: 0.15 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.78, 1.72), bodyMat);
  hull.position.set(0, 0.65, 0);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.58, 1.56), doorMat);
  cabin.position.set(-0.25, 1.24, 0);
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#020617', roughness: 0.9, metalness: 0.05 });
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14);
  wheelGeo.rotateX(Math.PI / 2);
  const wPositions: Array<[number, number, number]> = [
    [1.35, 0.32, 0.86],
    [1.35, 0.32, -0.86],
    [-1.35, 0.32, 0.86],
    [-1.35, 0.32, -0.86],
  ];
  g.add(hull, cabin);
  for (const [wx, wy, wz] of wPositions) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    g.add(w);
  }
  return g;
}

function updateProjectedAnchors(): void {
  if (!camera) return;
  camera.updateMatrixWorld(true);
  const toCanvasYRatio = (px: number, py: number, pz: number) => {
    const v = new THREE.Vector3(px, py, pz).project(camera!);
    return (1 - v.y) * 0.5;
  };
  // Projeta a base exata dos pneus (y = 0) alinhada entre os eixos dianteiro e traseiro
  const nearGround = toCanvasYRatio(0, 0, 0.72);
  const midGround = toCanvasYRatio(0, 0, 0);
  groundYRatio = Math.max(0.55, Math.min(0.96, (nearGround + midGround) * 0.5));
  sirenYRatio = Math.max(0.05, Math.min(0.6, toCanvasYRatio(0.06, 1.72, 0)));
  headlightYRatio = Math.max(0.3, Math.min(0.85, toCanvasYRatio(2.35, 0.72, 0)));
}

/**
 * Adiciona pontos de sirene vermelha e azul sobre a barra real do teto do GLB
 * para que a luz alterne de verdade sobre a textura 2K da viatura.
 */
function attachSirenLights(parent: THREE.Group): void {
  redLightMat = new THREE.MeshBasicMaterial({
    color: '#ff3b3b',
    transparent: true,
    opacity: 0.92,
  });
  blueLightMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.2,
  });

  // Posição calibrada na barra de sirene do GLB (TRUCK_GLB_SCALE = 4.9):
  const barX = 0.059;
  const barY = 1.66;
  const barZ = 0.285;

  const redOrb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.36), redLightMat);
  redOrb.position.set(barX, barY, barZ);
  const blueOrb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.36), blueLightMat);
  blueOrb.position.set(barX, barY, -barZ);
  parent.add(redOrb, blueOrb);

  // Luzes reais que refletem alternadamente sobre o teto, capô e laterais da viatura 2K
  redPointLight = new THREE.PointLight('#ff2e2e', 5.5, 5.2, 2);
  redPointLight.position.set(barX, barY + 0.32, barZ + 0.25);
  bluePointLight = new THREE.PointLight('#0ea5e9', 0.4, 5.2, 2);
  bluePointLight.position.set(barX, barY + 0.32, -(barZ + 0.25));
  parent.add(redPointLight, bluePointLight);
}

function loadPoliceTruckGlb(): void {
  if (glbLoaded || glbLoading || glbFailed || !truckRoot || !renderer) return;
  glbLoading = true;
  const maxAniso = renderer.capabilities.getMaxAnisotropy?.() || 4;
  const loader = new GLTFLoader();

  fetch(POLICE_TRUCK_GLB_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar ${POLICE_TRUCK_RAW_PATH}`);
      return res.arrayBuffer();
    })
    .then((buffer) => {
      loader.parse(
        buffer,
        '',
        (gltf) => {
          const model = gltf.scene;

          // Centraliza em X/Z, encaixa na escala da pista e apoia os pneus exatamente em Y = 0
          model.scale.setScalar(TRUCK_GLB_SCALE);
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const center = new THREE.Vector3();
          box.getCenter(center);
          model.position.x -= center.x;
          model.position.z -= center.z;
          model.position.y -= box.min.y;

          // Aplica a textura real via HTTP direto (100% confiável no celular) antes de exibir
          void applyDirectTextureToObject(model, TRUCK_TEX_URL, {
            texCoord: 0,
            roughness: 0.62,
            metalness: 0.14,
            envMapIntensity: 0.42,
            side: THREE.DoubleSide,
            onApplied: () => {
              lastDrawMs = 0;
            },
          }).finally(() => {
            glbGroup = new THREE.Group();
            glbGroup.add(model);

            if (truckRoot) {
              if (fallbackGroup) {
                truckRoot.remove(fallbackGroup);
                fallbackGroup = null;
              }
              truckRoot.add(glbGroup);
            }

            glbLoaded = true;
            glbLoading = false;
            lastDrawMs = 0;
          });
        },
        (err) => {
          console.error('Erro ao processar police truck 3d model.glb:', err);
          glbFailed = true;
          glbLoading = false;
        }
      );
    })
    .catch((err) => {
      console.error('Erro ao baixar police truck 3d model.glb:', err);
      glbFailed = true;
      glbLoading = false;
    });
}

function ensureViaturaEngine(): boolean {
  if (initFailed) return false;
  if (renderer && scene && camera && truckRoot) return true;
  try {
    isSoftwareGl = detectSoftwareGl();
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;

    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    renderer.setPixelRatio(1);
    renderer.setSize(CANVAS_W, CANVAS_H, false);
    renderer.setClearColor(0x000000, 0);

    scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Iluminação 3 pontos calibrada para manter ótima visibilidade das marcações e textura 2K
    const hemi = new THREE.HemisphereLight('#f1f5f9', '#1e293b', 1.45);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#fffaf0', 2.45);
    key.position.set(3.2, 5.4, 5.8);
    scene.add(key);

    const fill = new THREE.DirectionalLight('#e0f2fe', 1.15);
    fill.position.set(-3.5, 2.6, 4.2);
    scene.add(fill);

    const rim = new THREE.DirectionalLight('#a78bfa', 1.0);
    rim.position.set(-4.2, 3.2, -3.8);
    scene.add(rim);

    // Câmera lateral baixa 3/4: deixa os 4 pneus nivelados no mesmo plano da pista!
    camera = new THREE.PerspectiveCamera(31, CANVAS_W / CANVAS_H, 0.1, 40);
    camera.position.set(0.95, 1.02, 6.55);
    camera.lookAt(0, 0.78, 0);
    updateProjectedAnchors();

    truckRoot = new THREE.Group();
    fallbackGroup = buildTempFallbackGroup();
    truckRoot.add(fallbackGroup);
    attachSirenLights(truckRoot);
    scene.add(truckRoot);

    loadPoliceTruckGlb();
    return true;
  } catch (err) {
    console.error('Falha ao iniciar viatura 3D:', err);
    initFailed = true;
    return false;
  }
}

/**
 * Pré-carrega o modelo 3D da viatura policial para que entre instantaneamente na cena.
 */
export function preloadViatura3D(): void {
  if (typeof document === 'undefined') return;
  ensureViaturaEngine();
}

/**
 * Renderiza a nova viatura policial 3D ("police truck 3d model.glb") sobre a pista 2D da arena
 * com sirenes vermelha/azul alternadas, faróis dianteiros e textura 2K nítida.
 */
export function drawViatura3D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  stateTime: number,
  opts?: {
    facingSign?: 1 | -1;
    wheelSpin?: number;
    brakePitch?: number;
    sirenActive?: boolean;
  }
): void {
  const facing = opts?.facingSign ?? 1;
  const sirenActive = opts?.sirenActive !== false;
  const flashPhase = Math.sin(stateTime * 18);
  const redOn = sirenActive && flashPhase > 0;
  const blueOn = sirenActive && flashPhase <= 0;

  const drawW = 445 * scale;
  const drawH = (CANVAS_H / CANVAS_W) * drawW;
  const groundOffsetPx = drawH * groundYRatio;
  const headlightOffsetY = drawH * (headlightYRatio - groundYRatio);

  // Sombra de contato + reflexo alternado da sirene diretamente sob os pneus no asfalto!
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.ellipse(0, 2 * scale, 158 * scale, 17 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  if (sirenActive) {
    const sGrad = ctx.createRadialGradient(
      redOn ? -24 * scale : 24 * scale,
      0,
      6,
      0,
      0,
      204 * scale
    );
    sGrad.addColorStop(0, redOn ? 'rgba(239, 68, 68, 0.44)' : 'rgba(56, 189, 248, 0.48)');
    sGrad.addColorStop(0.6, redOn ? 'rgba(239, 68, 68, 0.12)' : 'rgba(56, 189, 248, 0.14)');
    sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.ellipse(0, 2 * scale, 208 * scale, 38 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Feixe de farol dianteiro alinhado exatamente ao para-choque dianteiro
  const beamDir = facing;
  const bGrad = ctx.createLinearGradient(148 * scale * beamDir, headlightOffsetY, 340 * scale * beamDir, headlightOffsetY + 12 * scale);
  bGrad.addColorStop(0, 'rgba(254, 249, 195, 0.46)');
  bGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
  ctx.fillStyle = bGrad;
  ctx.beginPath();
  ctx.moveTo(148 * scale * beamDir, headlightOffsetY - 14 * scale);
  ctx.lineTo(348 * scale * beamDir, headlightOffsetY - 54 * scale);
  ctx.lineTo(348 * scale * beamDir, 28 * scale);
  ctx.lineTo(148 * scale * beamDir, headlightOffsetY + 18 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (!ensureViaturaEngine() || !renderer || !scene || !camera || !truckRoot) {
    // Fallback vetorial simples se WebGL indisponível
    ctx.save();
    ctx.translate(x, y - 22 * scale);
    ctx.scale(facing * scale, scale);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-72, -18, 144, 34);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-36, -38, 72, 22);
    ctx.fillStyle = redOn ? '#ef4444' : '#38bdf8';
    ctx.fillRect(-10, -44, 20, 6);
    ctx.restore();
    return;
  }

  const nowMs = performance.now();
  const minInterval = isSoftwareGl ? 90 : 12;
  if (nowMs - lastDrawMs >= minInterval || lastDrawMs === 0) {
    lastDrawMs = nowMs;

    if (redLightMat && blueLightMat) {
      redLightMat.opacity = redOn ? 0.96 : 0.14;
      blueLightMat.opacity = blueOn ? 0.96 : 0.14;
    }
    if (redPointLight && bluePointLight) {
      redPointLight.intensity = redOn ? 6.0 : 0.35;
      bluePointLight.intensity = blueOn ? 6.2 : 0.35;
    }

    // Viatura sempre reta e nivelada na pista (sem traseira empinada), apenas leve vibração do motor
    truckRoot.rotation.z = 0;
    truckRoot.position.y = Math.sin(stateTime * 18) * 0.008;

    renderer.render(scene, camera);
  }

  ctx.save();
  // Alinha EXATAMENTE a base projetada dos pneus 3D (y = 0) sobre a linha Y do chão da pista!
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  ctx.drawImage(renderer.domElement, -drawW / 2, -groundOffsetPx, drawW, drawH);

  // Halo luminoso da sirene posicionado diretamente sobre o giroflex do teto da viatura
  if (sirenActive) {
    const sx = -4 * scale;
    const sy = drawH * (sirenYRatio - groundYRatio);
    const sg = ctx.createRadialGradient(sx, sy, 3, sx, sy, 62 * scale);
    sg.addColorStop(0, redOn ? 'rgba(255, 80, 80, 0.94)' : 'rgba(100, 210, 255, 0.96)');
    sg.addColorStop(0.5, redOn ? 'rgba(239, 68, 68, 0.36)' : 'rgba(56, 189, 248, 0.4)');
    sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, 62 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
