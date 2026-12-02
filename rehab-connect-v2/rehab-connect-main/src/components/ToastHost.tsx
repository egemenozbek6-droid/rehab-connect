import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ToastCtx, type ToastKind } from '../lib/toastContext'

export function ToastHost({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: ToastKind } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((message: string, kind: ToastKind = 'ok') => {
    window.clearTimeout(timer.current)
    setToast({ message, kind })
    timer.current = window.setTimeout(() => setToast(null), kind === 'error' ? 6000 : 3000)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div className={'toast toast-' + toast.kind} role={toast.kind === 'error' ? 'alert' : 'status'}>
          {toast.message}
        </div>
      )}
    </ToastCtx.Provider>
  )
}
