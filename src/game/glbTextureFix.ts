import * as THREE from 'three';

export interface DirectGlbTextureOptions {
  texCoord?: number;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  side?: THREE.Side;
  skipNames?: string[];
  onApplied?: () => void;
}

/**
 * Carrega a textura JPEG diretamente via URL HTTP comum (igual às imagens 2D do jogo que
 * sempre funcionam em celulares e iframes), evitando falhas de blob:/ImageBitmapLoader do Three.js 0.188+
 * que deixam modelos .glb 100% brancos.
 */
export function applyDirectTextureToObject(
  root: THREE.Object3D,
  imageUrl: string,
  opts?: DirectGlbTextureOptions
): Promise<boolean> {
  const texCoord = opts?.texCoord ?? 0;
  const roughness = opts?.roughness ?? 0.62;
  const metalness = opts?.metalness ?? 0.1;
  const envMapIntensity = opts?.envMapIntensity ?? 0.42;
  const skipSet = new Set(opts?.skipNames || ['WaistWhipCoil']);

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const timer = window.setTimeout(() => finish(false), 4500);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      window.clearTimeout(timer);
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        finish(false);
        return;
      }

      const tex = new THREE.Texture(img);
      tex.flipY = false;
      tex.channel = texCoord;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;

      let applied = false;
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        if (skipSet.has(mesh.name) || (mesh.parent && skipSet.has(mesh.parent.name))) return;

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const rawMat of mats) {
          const std = rawMat as THREE.MeshStandardMaterial;
          if (!std || !('map' in std)) continue;

          const prevMap = std.map;
          const prevNorm = std.normalMap;
          const prevRough = std.roughnessMap;
          const prevMetal = std.metalnessMap;

          std.map = tex;
          std.normalMap = null;
          std.roughnessMap = null;
          std.metalnessMap = null;
          std.color.setRGB(1, 1, 1);
          std.roughness = roughness;
          std.metalness = metalness;
          std.envMapIntensity = envMapIntensity;
          std.vertexColors = false;
          std.transparent = false;
          std.opacity = 1;
          if (opts?.side !== undefined) std.side = opts.side;
          std.needsUpdate = true;

          if (prevMap && prevMap !== tex) prevMap.dispose();
          if (prevNorm && prevNorm !== tex) prevNorm.dispose();
          if (prevRough && prevRough !== tex) prevRough.dispose();
          if (prevMetal && prevMetal !== tex && prevMetal !== prevRough) prevMetal.dispose();
          applied = true;
        }
      });

      if (applied && opts?.onApplied) {
        opts.onApplied();
      }
      finish(applied);
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      console.warn('Falha ao carregar textura direta do modelo 3D:', imageUrl);
      finish(false);
    };

    img.src = imageUrl;
  });
}

/**
 * Fallback leve para modelos .glb personalizados enviados pelo usuário (IndexedDB),
 * decodificando a imagem embutida com timeout seguro.
 */
export async function applyEmbeddedGlbTextureFallback(
  buffer: ArrayBuffer,
  root: THREE.Object3D,
  onApplied?: () => void,
  opts?: Omit<DirectGlbTextureOptions, 'texCoord' | 'onApplied'>
): Promise<boolean> {
  if (buffer.byteLength < 20) return false;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) return false;
  const totalLen = Math.min(buffer.byteLength, view.getUint32(8, true));

  let offset = 12;
  let json: {
    materials?: Array<{ pbrMetallicRoughness?: { baseColorTexture?: { index: number; texCoord?: number } } }>;
    textures?: Array<{ source?: number }>;
    images?: Array<{ bufferView?: number; mimeType?: string }>;
    bufferViews?: Array<{ byteOffset?: number; byteLength: number }>;
  } | null = null;
  let binOffset = -1;
  let binLength = 0;

  while (offset + 8 <= totalLen) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    if (dataStart + chunkLen > totalLen) break;
    if (chunkType === 0x4e4f534a) {
      try {
        json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, dataStart, chunkLen)));
      } catch {
        return false;
      }
    } else if (chunkType === 0x004e4942) {
      binOffset = dataStart;
      binLength = chunkLen;
    }
    offset = dataStart + chunkLen;
  }

  if (!json || binOffset < 0 || binLength <= 0) return false;
  const bct = json.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture;
  if (!bct) return false;
  const srcIdx = json.textures?.[bct.index]?.source;
  const imgDef = srcIdx !== undefined ? json.images?.[srcIdx] : undefined;
  const bv = imgDef?.bufferView !== undefined ? json.bufferViews?.[imgDef.bufferView] : undefined;
  if (!imgDef || !bv) return false;

  const start = binOffset + (bv.byteOffset || 0);
  if (start + bv.byteLength > binOffset + binLength) return false;
  const copy = new Uint8Array(bv.byteLength);
  copy.set(new Uint8Array(buffer, start, bv.byteLength));
  const blob = new Blob([copy], { type: imgDef.mimeType || 'image/jpeg' });

  const dataUrl = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
  if (!dataUrl) return false;

  return applyDirectTextureToObject(root, dataUrl, {
    texCoord: bct.texCoord || 0,
    roughness: opts?.roughness,
    metalness: opts?.metalness,
    envMapIntensity: opts?.envMapIntensity,
    side: opts?.side,
    skipNames: opts?.skipNames,
    onApplied,
  });
}
