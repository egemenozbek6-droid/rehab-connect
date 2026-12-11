import { createContext, useContext } from 'react'

/** Üst çubuktaki profil (avatar) düğmesi ve geri dönüş için uygulama kabuğunun sağladığı işlevler. */
export type NavApi = { openProfile: () => void; openPrivacy: () => void; goHome: () => void; profileActive: boolean }
export const NavCtx = createContext<NavApi>({ openProfile: () => undefined, openPrivacy: () => undefined, goHome: () => undefined, profileActive: false })
export const useNav = () => useContext(NavCtx)
