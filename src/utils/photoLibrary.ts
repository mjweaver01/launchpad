import { shallowRef } from 'vue';

/**
 * The photos shown by Photo Frame widgets: kept on this device in IndexedDB
 * (they are too large for localStorage) and shared by every Photo Frame.
 */
const DB_NAME = 'launchpad-photos';
const STORE = 'photos';
// Longest side in px after import: plenty for a phone or tablet screen, and
// keeps a camera photo to a few hundred KB
const MAX_SIDE = 1920;

interface StoredPhoto {
  id: string;
  blob: Blob;
  addedAt: number;
}

export interface Photo {
  id: string;
  /** Object URL for an <img>. */
  url: string;
}

export const photos = shallowRef<Photo[]>([]);

let db: Promise<IDBDatabase> | null = null;
let loaded: Promise<void> | null = null;

const open = () =>
  (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));

const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) => {
  const database = await open();
  return new Promise<T>((resolve, reject) => {
    const request = work(database.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/** Read the saved photos once; later calls reuse the result. */
export const loadPhotos = () =>
  (loaded ??= run<StoredPhoto[]>('readonly', store => store.getAll()).then(stored => {
    photos.value = stored
      .sort((a, b) => a.addedAt - b.addedAt)
      .map(photo => ({ id: photo.id, url: URL.createObjectURL(photo.blob) }));
  }));

/** The image scaled down to MAX_SIDE and re-encoded as JPEG. */
const shrink = async (file: File): Promise<Blob> => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Could not encode image'))),
      'image/jpeg',
      0.85
    )
  );
};

/** Add image files to the library. Returns how many could not be read (for example HEIC in Chrome). */
export const addPhotos = async (files: File[]): Promise<number> => {
  await loadPhotos();
  let failed = 0;
  for (const file of files) {
    try {
      const blob = await shrink(file);
      const stored: StoredPhoto = { id: crypto.randomUUID(), blob, addedAt: Date.now() };
      await run('readwrite', store => store.put(stored));
      photos.value = [...photos.value, { id: stored.id, url: URL.createObjectURL(blob) }];
    } catch (error) {
      console.warn('Could not add photo:', file.name, error);
      failed++;
    }
  }
  return failed;
};

export const removePhoto = async (id: string) => {
  await run('readwrite', store => store.delete(id));
  const removed = photos.value.find(photo => photo.id === id);
  photos.value = photos.value.filter(photo => photo.id !== id);
  if (removed) URL.revokeObjectURL(removed.url);
};
