import { createContext, useContext } from 'react'

export type ToastKind = 'ok' | 'error'
export type ToastFn = (message: string, kind?: ToastKind) => void

export const ToastCtx = createContext<ToastFn>(() => undefined)
export const useToast = () => useContext(ToastCtx)
