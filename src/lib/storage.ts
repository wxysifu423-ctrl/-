/**
 * IndexedDB-based persistent storage for TRPG desktop app.
 * Stores map entries (each with image + tokens + grid settings) and character definitions.
 */

const DB_NAME = 'trpg-desktop';
const DB_VERSION = 2;

const STORE_SETTINGS = 'settings';
const STORE_BLOBS = 'blobs';

// Keys used in settings store
const KEY_CHARACTER_DEFS = 'characterDefs';
const KEY_MAP_ENTRIES = 'mapEntries_v2'; // per-map metadata (id, name, gridCols, gridVisible, tokens)
const KEY_ACTIVE_MAP_ID = 'activeMapId';

// Blobs store: key = `mapImage_${mapId}`, value = data URL

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getSetting<T>(key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const store = tx.objectStore(STORE_SETTINGS);
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function setSetting<T>(key: string, value: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    const store = tx.objectStore(STORE_SETTINGS);
    const request = store.put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function getBlob(key: string): Promise<string | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const store = tx.objectStore(STORE_BLOBS);
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result as string | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function setBlob(key: string, value: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);
    const request = store.put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function deleteBlob(key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);
    const request = store.delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// ---- Types for persistence ----

interface MapEntryMeta {
  id: string;
  name: string;
  gridCols: number;
  gridVisible: boolean;
  tokens: import('@/types').MapToken[];
}

// ---- Public API ----

export interface PersistedState {
  characterDefs: import('@/types').CharacterDef[];
  mapEntries: MapEntryMeta[];
  activeMapId: string | null;
  mapImages: Record<string, string>; // mapId -> data URL
}

/**
 * Migrate from v1 (single-map) to v2 (multi-map) format.
 * Reads old keys, converts to new structure, writes new keys, deletes old keys.
 */
async function migrateFromV1(): Promise<void> {
  const [
    oldMapTokens,
    oldGridCols,
    oldGridVisible,
    oldMapImage,
  ] = await Promise.all([
    getSetting<import('@/types').MapToken[]>('mapTokens'),
    getSetting<number>('gridCols'),
    getSetting<boolean>('gridVisible'),
    getBlob('mapImage'),
  ]);

  // Only migrate if there's old data
  if (oldMapImage) {
    const mapId = `map-${Date.now()}`;
    const meta: MapEntryMeta = {
      id: mapId,
      name: '默认地图',
      gridCols: oldGridCols ?? 30,
      gridVisible: oldGridVisible ?? true,
      tokens: oldMapTokens ?? [],
    };
    await Promise.all([
      setSetting(KEY_MAP_ENTRIES, [meta]),
      setSetting(KEY_ACTIVE_MAP_ID, mapId),
      setBlob(`mapImage_${mapId}`, oldMapImage),
      // Clean up old keys
      setSetting('mapTokens', undefined as unknown as null),
      setSetting('gridCols', undefined as unknown as null),
      setSetting('gridVisible', undefined as unknown as null),
      deleteBlob('mapImage'),
    ]);
  }

  // Keep characterDefs as-is (key unchanged)
}

export async function loadState(): Promise<Partial<PersistedState>> {
  // Try migration first
  const hasV2 = await getSetting<MapEntryMeta[]>(KEY_MAP_ENTRIES);
  if (!hasV2) {
    await migrateFromV1();
  }

  const [characterDefs, mapEntries, activeMapId] = await Promise.all([
    getSetting<import('@/types').CharacterDef[]>(KEY_CHARACTER_DEFS),
    getSetting<MapEntryMeta[]>(KEY_MAP_ENTRIES),
    getSetting<string | null>(KEY_ACTIVE_MAP_ID),
  ]);

  // Load all map images
  const mapImages: Record<string, string> = {};
  if (mapEntries) {
    await Promise.all(
      mapEntries.map(async (entry) => {
        const img = await getBlob(`mapImage_${entry.id}`);
        if (img) mapImages[entry.id] = img;
      }),
    );
  }

  return {
    ...(characterDefs ? { characterDefs } : {}),
    ...(mapEntries ? { mapEntries } : {}),
    ...(activeMapId ? { activeMapId } : {}),
    ...(Object.keys(mapImages).length > 0 ? { mapImages } : {}),
  };
}

export async function saveCharacterDefs(defs: import('@/types').CharacterDef[]): Promise<void> {
  await setSetting(KEY_CHARACTER_DEFS, defs);
}

export async function saveMapEntries(entries: MapEntryMeta[]): Promise<void> {
  await setSetting(KEY_MAP_ENTRIES, entries);
}

export async function saveActiveMapId(id: string | null): Promise<void> {
  await setSetting(KEY_ACTIVE_MAP_ID, id);
}

export async function saveMapImage(mapId: string, dataUrl: string): Promise<void> {
  await setBlob(`mapImage_${mapId}`, dataUrl);
}

export async function deleteMapImage(mapId: string): Promise<void> {
  await deleteBlob(`mapImage_${mapId}`);
}
