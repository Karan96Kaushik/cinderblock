import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** Each page opens at its top. Pages scroll the window, so a route change would otherwise keep the old offset. */
export function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname])
  return null
}
