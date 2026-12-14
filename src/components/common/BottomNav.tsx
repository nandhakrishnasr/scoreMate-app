import { useEffect, useState } from 'react'
import type { Screen } from '../../types/match'

export interface BottomNavProps {
  active: string
  setScreen: (screen: Screen) => void
}

const NAV_ITEMS: ReadonlyArray<{ id: string; label: string; screen: Screen }> = [
  { id: 'new', label: 'Home', screen: 'setup' },
  { id: 'teams', label: 'Teams', screen: 'teams' },
  { id: 'players', label: 'Players', screen: 'players' },
  { id: 'history', label: 'History', screen: 'history' },
  { id: 'profile', label: 'Me', screen: 'profile' },
]

export function BottomNav({ active, setScreen }: BottomNavProps) {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false)

  useEffect(() => {
    const handleViewportChange = () => {
      const vv = window.visualViewport
      if (!vv) return
      const heightDiff = window.innerHeight - vv.height
      const isInputFocused =
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      setIsKeyboardOpen(heightDiff > 140 && isInputFocused)
    }

    const handleFocusIn = () => {
      setTimeout(handleViewportChange, 150)
    }

    const handleFocusOut = () => {
      setTimeout(() => {
        const isInputFocused =
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement
        if (!isInputFocused) {
          setIsKeyboardOpen(false)
        }
      }, 150)
    }

    const vv = window.visualViewport
    if (vv) {
      vv.addEventListener('resize', handleViewportChange)
    }
    window.addEventListener('focusin', handleFocusIn)
    window.addEventListener('focusout', handleFocusOut)

    return () => {
      if (vv) {
        vv.removeEventListener('resize', handleViewportChange)
      }
      window.removeEventListener('focusin', handleFocusIn)
      window.removeEventListener('focusout', handleFocusOut)
    }
  }, [])

  if (isKeyboardOpen) {
    return null
  }

  return (
    <nav className="sw-bottom-nav bottom-nav" aria-label="Primary navigation">
      {NAV_ITEMS.map((item) => {
        const isActive = active === item.id
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            className={`sw-bottom-nav__item ${isActive ? 'selected is-active' : ''}`}
            onClick={() => setScreen(item.screen)}
          >
            {item.label}
          </button>
        )
      })}
    </nav>
  )
}

export default BottomNav
