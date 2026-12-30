import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyDirectTextureToObject } from './glbTextureFix';

const GRENADE_TEX_URL = '/assets/mih/tex/grenade_base.jpg?v=1';

const CANVAS_SIZE = 128;
const GRENADE_RAW_PATH = '/assets/mih/Granada-de-gelo (3).glb';
const GRENADE_GLB_URL = encodeURI(GRENADE_RAW_PATH);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let envTex: THREE.Texture | null = null;
let rootGroup: THREE.Group | null = null;
let glbLoaded = false;
let glbLoading = false;
let glbFailed = false;
let initFailed = false;
let isSoftwareGl = false;
let lastDrawMs = 0;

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

function loadGrenadeGlb(): void {
  if (glbLoaded || glbLoading || glbFailed || !rootGroup || !renderer) return;
  glbLoading = true;
  const maxAniso = renderer.capabilities.getMaxAnisotropy?.() || 4;
  const loader = new GLTFLoader();

  fetch(GRENADE_GLB_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar ${GRENADE_RAW_PATH}`);
      return res.arrayBuffer();
    })
    .then((buffer) => {
      loader.parse(
        buffer,
        '',
        (gltf) => {
          const model = gltf.scene;
          model.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              const std = mat as THREE.MeshStandardMaterial;
              if (!std) continue;
              if (std.emissive) {
                std.emissive.set('#0ea5e9');
                std.emissiveIntensity = 0.22;
              }
              std.needsUpdate = true;
            }
          });

          void applyDirectTextureToObject(model, GRENADE_TEX_URL, {
            texCoord: 0,
            roughness: 0.45,
            metalness: 0.22,
            envMapIntensity: 0.5,
            side: THREE.DoubleSide,
            onApplied: () => {
              lastDrawMs = 0;
            },
          }).finally(() => {
            const box = new THREE.Box3().setFromObject(model);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const s = 1.55 / maxDim;
            model.scale.setScalar(s);
            model.position.set(-center.x * s, -center.y * s, -center.z * s);

            rootGroup?.add(model);
            glbLoaded = true;
            glbLoading = false;
            lastDrawMs = 0;
          });
        },
        (err) => {
          console.error('Erro ao processar Granada-de-gelo (3).glb:', err);
          glbFailed = true;
          glbLoading = false;
        }
      );
    })
    .catch((err) => {
      console.error('Erro ao baixar Granada-de-gelo (3).glb:', err);
      glbFailed = true;
      glbLoading = false;
    });
}

function ensureEngine(): boolean {
  if (initFailed) return false;
  if (renderer && scene && camera && rootGroup) return true;
  try {
    isSoftwareGl = detectSoftwareGl();
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;

    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.setPixelRatio(1);
    renderer.setSize(CANVAS_SIZE, CANVAS_SIZE, false);
    renderer.setClearColor(0x000000, 0);

    scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight('#e0f2fe', '#0c4a6e', 1.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(2.5, 3.5, 4.0);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#38bdf8', 1.8);
    rim.position.set(-2.5, 1.5, -2.5);
    scene.add(rim);

    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    camera.position.set(0, 0.1, 3.3);
    camera.lookAt(0, 0, 0);

    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    loadGrenadeGlb();
    return true;
  } catch (err) {
    console.error('Falha ao iniciar renderizador 3D da granada de gelo:', err);
    initFailed = true;
    return false;
  }
}

export function preloadCryoGrenade3D(): void {
  if (typeof document === 'undefined') return;
  ensureEngine();
}

/**
 * Desenha a granada criogênica 3D real ("Granada-de-gelo (3).glb") girando no ar durante o arremesso.
 * Retorna `true` se o modelo 3D foi desenhado; caso contrário o canvas usa o desenho 2D temporário.
 */
export function drawCryoGrenade3D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sizePx: number,
  spinAngle: number,
  stateTime: number
): boolean {
  if (!ensureEngine() || !renderer || !scene || !camera || !rootGroup || !glbLoaded) {
    return false;
  }
  const nowMs = performance.now();
  const minInterval = isSoftwareGl ? 60 : 12;
  if (nowMs - lastDrawMs >= minInterval || lastDrawMs === 0) {
    lastDrawMs = nowMs;
    rootGroup.rotation.set(spinAngle * 0.65, spinAngle * 1.15, spinAngle * 0.85);
    renderer.render(scene, camera);
  }
  ctx.save();
  ctx.translate(x, y);
  // Brilho glacial suave ao redor da granada 3D
  ctx.shadowColor = Math.sin(stateTime * 28) > 0 ? '#e0f2fe' : '#22d3ee';
  ctx.shadowBlur = 14;
  ctx.drawImage(renderer.domElement, -sizePx / 2, -sizePx / 2, sizePx, sizePx);
  ctx.restore();
  return true;
}
