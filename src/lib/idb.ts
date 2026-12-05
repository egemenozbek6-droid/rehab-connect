const DB_NAME = 'rehabconnect'
const DB_VERSION = 4

export const STORES = ['users', 'students', 'sessions', 'messages', 'media', 'blobs', 'audit', 'announcements', 'guidance', 'appointments', 'profiles', 'assessments'] as const
export type StoreName = (typeof STORES)[number]

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('Veritabanı açılamadı'))
    })
  }
  return dbPromise
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const request = fn(tx.objectStore(store))
    tx.oncomplete = () => resolve(request.result)
    tx.onerror = () => reject(tx.error ?? new Error('Kayıt işlemi başarısız'))
    tx.onabort = () => reject(tx.error ?? new Error('Kayıt işlemi iptal edildi (depolama dolu olabilir)'))
  })
}

export const idb = {
  getAll: <T>(store: StoreName) => run<T[]>(store, 'readonly', s => s.getAll() as IDBRequest<T[]>),
  get: <T>(store: StoreName, id: string) => run<T | undefined>(store, 'readonly', s => s.get(id) as IDBRequest<T | undefined>),
  put: <T extends { id: string }>(store: StoreName, value: T) => run<IDBValidKey>(store, 'readwrite', s => s.put(value)),
  remove: (store: StoreName, id: string) => run<undefined>(store, 'readwrite', s => s.delete(id)),
  clear: (store: StoreName) => run<undefined>(store, 'readwrite', s => s.clear()),
}

export async function resetAll(): Promise<void> {
  for (const name of STORES) await idb.clear(name)
}

/** Tarayıcıdan verinin kalıcı saklanmasını ister (temizlik sırasında silinmesin diye). */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist()
  } catch {
    /* desteklenmiyor */
  }
  return false
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (navigator.storage?.estimate) {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate()
      return { usage, quota }
    }
  } catch {
    /* desteklenmiyor */
  }
  return null
}
