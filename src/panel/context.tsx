import { createContext, useContext } from 'react'
import type { Session } from './session'

export type PanelCtx = { session: Session }
export const PanelContext = createContext<PanelCtx | null>(null)
export const usePanel = () => {
  const c = useContext(PanelContext)
  if (!c) throw new Error('usePanel outside the panel')
  return c
}
