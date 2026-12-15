import {MixSettings, TrackRecord} from '../types/studio';

const DB_NAME = 'ostforge_studio_db';
const DB_VERSION = 1;
const STORE_TRACKS = 'tracks';

let connection: Promise<IDBDatabase> | undefined;
function openDatabase(): Promise<IDBDatabase> {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_TRACKS)) {
        const store = db.createObjectStore(STORE_TRACKS, {keyPath: 'id'});
        store.createIndex('createdAt', 'createdAt', {unique: false});
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        connection = undefined;
      };
      database.onclose = () => { connection = undefined; };
      resolve(database);
    };
    request.onerror = () => { connection = undefined; reject(request.error); };
  });
}

export async function getAllTracks(): Promise<TrackRecord[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRACKS, 'readonly');
    const store = tx.objectStore(STORE_TRACKS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as TrackRecord[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveTrack(track: TrackRecord): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRACKS, 'readwrite');
    tx.objectStore(STORE_TRACKS).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateTrackMix(
  trackId: string,
  mix: MixSettings
): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRACKS, 'readwrite');
    const store = tx.objectStore(STORE_TRACKS);
    const getReq = store.get(trackId);
    getReq.onsuccess = () => {
      const existing = getReq.result as TrackRecord | undefined;
      if (!existing) {
        resolve();
        return;
      }
      store.put({...existing, mix});
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateTrackMeta(
  trackId: string,
  patch: Partial<Pick<TrackRecord, 'title' | 'favorite'>>
): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRACKS, 'readwrite');
    const store = tx.objectStore(STORE_TRACKS);
    const getReq = store.get(trackId);
    getReq.onsuccess = () => {
      const existing = getReq.result as TrackRecord | undefined;
      if (!existing) {
        resolve();
        return;
      }
      store.put({...existing, ...patch});
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteTrack(trackId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRACKS, 'readwrite');
    tx.objectStore(STORE_TRACKS).delete(trackId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
