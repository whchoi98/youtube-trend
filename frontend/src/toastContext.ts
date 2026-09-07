import { createContext, useContext } from 'react'

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastApi {
  toast: (text: string, kind?: ToastKind) => void
}

export const ToastContext = createContext<ToastApi>({ toast: () => {} })

/** 어디서든 토스트를 띄운다. Provider 밖에서는 조용히 무시한다(테스트·격리 렌더). */
export function useToast(): ToastApi {
  return useContext(ToastContext)
}
