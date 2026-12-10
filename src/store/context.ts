import { createContext, useContext } from 'react'
import type { Store } from './types'

export const StoreCtx = createContext<Store | null>(null)

export function useStore(): Store {
  const store = useContext(StoreCtx)
  if (!store) throw new Error('StoreProvider eksik')
  return store
}
