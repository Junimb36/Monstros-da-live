export interface SavedGlbMeta {
  id: string;
  name: string;
  fileName: string;
  byteSize: number;
  savedAt: number;
  builtin?: boolean;
  url?: string;
}

export const BUILTIN_GLB_MODELS: SavedGlbMeta[] = [
  {
    id: 'builtin_mih_3d',
    name: 'Mirsileide (Rig 3D com Ações)',
    fileName: 'police_officer_3d.glb',
    byteSize: 2863000,
    savedAt: 3,
    builtin: true,
    url: '/assets/mih/police_officer_3d.glb',
  },
  {
    id: 'builtin_platini_3d',
    name: 'Platini (Rig 3D Oficial)',
    fileName: 'platini_3d.glb',
    byteSize: 6668000,
    savedAt: 3,
    builtin: true,
    url: '/assets/platini/platini_3d.glb',
  },
  {
    id: 'builtin_bruna_3d',
    name: 'Bruna (Rig 3D Oficial)',
    fileName: 'bruna_3d.glb',
    byteSize: 9570096,
    savedAt: 3,
    builtin: true,
    url: '/assets/bruna/bruna_3d.glb',
  },
  {
    id: 'builtin_claudim_3d',
    name: 'Claudim (Rig 3D Oficial)',
    fileName: 'claudim_3d.glb',
    byteSize: 3973824,
    savedAt: 3,
    builtin: true,
    url: '/assets/claudim3d/claudim_3d.glb',
  },
  {
    id: 'builtin_junim_3d',
    name: 'Junim (Rig 3D Oficial)',
    fileName: 'junim_3d.glb',
    byteSize: 4810584,
    savedAt: 3,
    builtin: true,
    url: '/assets/junim3d/junim_3d.glb',
  },
  {
    id: 'builtin_helena_3d',
    name: 'Helena (Rig 3D Oficial)',
    fileName: 'helena_3d.glb',
    byteSize: 3881000,
    savedAt: 3,
    builtin: true,
    url: '/assets/helena3d/helena_3d.glb',
  },
  {
    id: 'builtin_wilhinha_3d',
    name: 'Wilhinha (Rig 3D Oficial)',
    fileName: 'wilhinha_3d.glb',
    byteSize: 2350000,
    savedAt: 3,
    builtin: true,
    url: '/assets/wilhinha3d/wilhinha_3d.glb',
  },
];

export interface SavedGlbRecord extends SavedGlbMeta {
  data: ArrayBuffer;
}

const DB_NAME = 'b36_defense_glb_store';
const STORE_NAME = 'models';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir banco local 3D.'));
  });
}

export async function listGlbModels(): Promise<SavedGlbMeta[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result || []) as SavedGlbRecord[];
      const metas: SavedGlbMeta[] = rows
        .map(({ id, name, fileName, byteSize, savedAt }) => ({
          id,
          name,
          fileName,
          byteSize,
          savedAt,
        }))
        .sort((a, b) => b.savedAt - a.savedAt);
      resolve(metas);
    };
    req.onerror = () => reject(req.error || new Error('Erro ao listar modelos 3D.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveGlbModel(file: File, customName?: string): Promise<SavedGlbMeta> {
  const data = await file.arrayBuffer();
  const baseName =
    (customName && customName.trim()) ||
    file.name.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim() ||
    'Modelo 3D';
  const record: SavedGlbRecord = {
    id: `glb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: baseName,
    fileName: file.name,
    byteSize: data.byteLength,
    savedAt: Date.now(),
    data,
  };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () =>
      resolve({
        id: record.id,
        name: record.name,
        fileName: record.fileName,
        byteSize: record.byteSize,
        savedAt: record.savedAt,
      });
    req.onerror = () => reject(req.error || new Error('Erro ao salvar arquivo 3D no navegador.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getGlbModel(id: string): Promise<SavedGlbRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve((req.result as SavedGlbRecord) || null);
    req.onerror = () => reject(req.error || new Error('Erro ao carregar modelo 3D.'));
    tx.oncomplete = () => db.close();
  });
}

export type BoundHeroId = 'henrique' | 'bruna' | 'thiago' | 'helena' | 'clesia' | 'platini' | 'mih' | 'wilhinha';

export interface HeroGlbBinding {
  modelId: string;
  name: string;
  scale: number;
  yawOffsetDeg: number;
}

export type HeroGlbBindingsMap = Partial<Record<BoundHeroId, HeroGlbBinding>>;

const BINDINGS_STORAGE_KEY = 'b36_defense_hero_glb_bindings_v1';
const bindingListeners = new Set<(map: HeroGlbBindingsMap) => void>();

export function getHeroGlbBindings(): HeroGlbBindingsMap {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(BINDINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as HeroGlbBindingsMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistBindings(next: HeroGlbBindingsMap): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(BINDINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignora erro de quota
    }
  }
  for (const listener of bindingListeners) {
    try {
      listener(next);
    } catch {
      // mantém outros ouvintes ativos
    }
  }
}

export function setHeroGlbBinding(heroId: BoundHeroId, binding: HeroGlbBinding | null): HeroGlbBindingsMap {
  const cur = { ...getHeroGlbBindings() };
  if (!binding) {
    delete cur[heroId];
  } else {
    cur[heroId] = {
      modelId: binding.modelId,
      name: binding.name,
      scale: Math.max(0.6, Math.min(2.0, binding.scale || 1)),
      yawOffsetDeg: binding.yawOffsetDeg || 0,
    };
  }
  persistBindings(cur);
  return cur;
}

export function subscribeHeroGlbBindings(cb: (map: HeroGlbBindingsMap) => void): () => void {
  bindingListeners.add(cb);
  return () => {
    bindingListeners.delete(cb);
  };
}

export async function deleteGlbModel(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Erro ao remover modelo 3D.'));
    tx.oncomplete = () => db.close();
  });
  // Remove automaticamente qualquer herói que usava este modelo
  const cur = getHeroGlbBindings();
  let changed = false;
  const next: HeroGlbBindingsMap = { ...cur };
  for (const key of Object.keys(next) as BoundHeroId[]) {
    if (next[key]?.modelId === id) {
      delete next[key];
      changed = true;
    }
  }
  if (changed) {
    persistBindings(next);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
