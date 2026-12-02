import { useEffect, useState } from 'react'
import { idb } from './idb'
import type { BlobRecord } from '../types'

/** IndexedDB'deki bir dosyayı nesne URL'sine çevirir; bileşen kapanınca URL serbest bırakılır. */
export function useBlobUrl(id: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    if (!id) return
    let cancelled = false
    let created: string | null = null
    idb.get<BlobRecord>('blobs', id)
      .then(record => {
        if (cancelled || !record) return
        created = URL.createObjectURL(record.blob)
        setUrl(created)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [id])
  return url
}

export async function getBlob(id: string): Promise<Blob | null> {
  const record = await idb.get<BlobRecord>('blobs', id)
  return record?.blob ?? null
}
