// Removes what the service worker keeps for offline use: cached API reads and
// changes queued for a retry. Called on sign-out and when the server answers
// 401, so the next person on this browser sees none of it.
//
// No imports on purpose: tests run this file directly with node --test.

export const API_CACHE_NAME = 'api-get-cache';
const QUEUE_DB_NAME = 'workbox-background-sync';
const QUEUE_STORE_NAME = 'requests';

// Empties the queue store instead of deleting the database: the service worker
// keeps the database open, which would hold a delete back until it stops.
function clearQueuedChanges(idb: IDBFactory): Promise<void> {
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = idb.open(QUEUE_DB_NAME);
    } catch {
      resolve();
      return;
    }
    req.onupgradeneeded = () => {
      // The database did not exist: do not create an empty one.
      req.transaction?.abort();
    };
    req.onerror = () => resolve();
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE_NAME)) {
        db.close();
        resolve();
        return;
      }
      const tx = db.transaction(QUEUE_STORE_NAME, 'readwrite');
      tx.objectStore(QUEUE_STORE_NAME).clear();
      const done = () => {
        db.close();
        resolve();
      };
      tx.oncomplete = done;
      tx.onerror = done;
      tx.onabort = done;
    };
  });
}

export async function clearOfflineData(
  env: { caches?: CacheStorage; indexedDB?: IDBFactory } = globalThis,
): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  if (env.caches) tasks.push(env.caches.delete(API_CACHE_NAME).catch(() => false));
  if (env.indexedDB) tasks.push(clearQueuedChanges(env.indexedDB));
  await Promise.all(tasks);
}
