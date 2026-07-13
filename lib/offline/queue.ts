/**
 * Tiny IndexedDB-backed queue for offline attendance saves. On a cricket ground
 * with poor connectivity, a coach's Save is written here first and replayed
 * when the device reconnects. The upsert_attendance RPC is idempotent, so
 * replaying an entry (even twice) is safe.
 */
export interface QueuedAttendance {
  key: string; // `${batchId}:${sessionDate}` — one pending save per batch/day
  batchId: string;
  sessionDate: string;
  records: { student_id: string; status: string }[];
  queuedAt: number;
}

const DB_NAME = "creaseos";
const STORE = "attendance_queue";
const VERSION = 1;

function hasIDB(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const store = db.transaction(STORE, mode).objectStore(STORE);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
      }),
  );
}

export async function queueSave(entry: QueuedAttendance): Promise<void> {
  if (!hasIDB()) return;
  await tx("readwrite", (s) => s.put(entry));
}

export async function allQueued(): Promise<QueuedAttendance[]> {
  if (!hasIDB()) return [];
  return (await tx<QueuedAttendance[]>("readonly", (s) => s.getAll())) ?? [];
}

export async function removeQueued(key: string): Promise<void> {
  if (!hasIDB()) return;
  await tx("readwrite", (s) => s.delete(key));
}

export async function queuedCount(): Promise<number> {
  return (await allQueued()).length;
}
