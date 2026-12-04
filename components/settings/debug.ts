import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

export const SETTINGS_DEBUG_KEY = 'cinderblock_debug'

/** True when the URL has ?debug=1 or localStorage cinderblock_debug is "1". ?debug=0 clears it. */
export function useSettingsDebug(): boolean {
  const location = useLocation()
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const flag = params.get('debug')
    if (flag === '0') {
      localStorage.removeItem(SETTINGS_DEBUG_KEY)
      setEnabled(false)
      return
    }
    if (flag === '1') {
      localStorage.setItem(SETTINGS_DEBUG_KEY, '1')
      setEnabled(true)
      return
    }
    setEnabled(localStorage.getItem(SETTINGS_DEBUG_KEY) === '1')
  }, [location.search, location.pathname])

  return enabled
}
