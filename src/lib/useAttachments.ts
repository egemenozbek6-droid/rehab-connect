import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_ATTACHMENTS, prepareFile } from './media'
import type { Prepared } from '../types'

export function useAttachments() {
  const [items, setItems] = useState<Prepared[]>([])
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const itemsRef = useRef<Prepared[]>([])
  itemsRef.current = items

  const add = useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const files = Array.from(fileList)
    const room = MAX_ATTACHMENTS - itemsRef.current.length
    const problems: string[] = []
    if (files.length > room) problems.push(`Bir seferde en fazla ${MAX_ATTACHMENTS} dosya eklenebilir.`)
    setBusy(true)
    const ready: Prepared[] = []
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        ready.push(await prepareFile(file))
      } catch (error) {
        problems.push(error instanceof Error ? error.message : 'Dosya işlenemedi.')
      }
    }
    setItems(list => [...list, ...ready])
    setErrors(problems)
    setBusy(false)
  }, [])

  const remove = useCallback((index: number) => {
    setItems(list => {
      const target = list[index]
      if (target) URL.revokeObjectURL(target.previewUrl)
      return list.filter((_, i) => i !== index)
    })
  }, [])

  /** Gönderim başarılı olunca önizlemeleri temizler. */
  const clear = useCallback(() => {
    for (const item of itemsRef.current) URL.revokeObjectURL(item.previewUrl)
    setItems([])
    setErrors([])
  }, [])

  useEffect(() => () => {
    for (const item of itemsRef.current) URL.revokeObjectURL(item.previewUrl)
  }, [])

  return { items, busy, errors, add, remove, clear }
}
