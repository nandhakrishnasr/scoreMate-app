import { useEffect, useId, useRef, type RefObject } from 'react'

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

export interface DialogStackEntry {
  id: string
  container: HTMLElement
  previousFocus: HTMLElement | null
  getDismissible: () => boolean
  getOnClose: () => void
}

export interface DialogA11yManager {
  register: (entry: DialogStackEntry) => () => void
  getStack: () => readonly DialogStackEntry[]
  isTopDialog: (id: string) => boolean
  handleKeyDown: (event: KeyboardEvent) => void
  reset: () => void
}

function safeFocus(element: HTMLElement | null | undefined): boolean {
  if (!element || typeof element.focus !== 'function') return false
  if ('isConnected' in element && !element.isConnected) return false
  if ((element as HTMLButtonElement).disabled) return false
  if (element.getAttribute?.('aria-hidden') === 'true') return false
  if (typeof element.hasAttribute === 'function' && element.hasAttribute('inert')) return false
  try {
    element.focus({ preventScroll: true })
  } catch {
    try {
      element.focus()
    } catch {
      return false
    }
  }
  return true
}

function isElementVisibleAndFocusable(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled) return false
  if (el.hasAttribute?.('disabled')) return false
  if (el.getAttribute?.('aria-hidden') === 'true') return false
  if (el.hasAttribute?.('hidden') || el.hasAttribute?.('inert')) return false
  if (typeof el.closest === 'function' && el.closest('[inert], [hidden]')) return false

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const style = window.getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false
      }
    } catch {
      // Ignore computed style errors in non-standard environments
    }
  }

  return true
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  if (typeof container.querySelectorAll !== 'function') return []
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
  return candidates.filter(isElementVisibleAndFocusable)
}

function setElementInert(el: HTMLElement, inert: boolean): void {
  const inertEl = el as HTMLElement & { inert?: boolean }
  if (inert) {
    inertEl.inert = true
    el.setAttribute('inert', '')
    el.setAttribute('aria-hidden', 'true')
  } else {
    inertEl.inert = false
    el.removeAttribute('inert')
    el.removeAttribute('aria-hidden')
  }
}

export function createDialogA11yManager(
  getDocument: () => Document | null = () => (typeof document !== 'undefined' ? document : null),
  getAppRoot: (doc: Document) => HTMLElement | null = (doc) => doc.getElementById('root'),
): DialogA11yManager {
  const stack: DialogStackEntry[] = []
  let listenerAttached = false
  let appRootInertApplied = false
  const inertDialogs = new Set<HTMLElement>()

  function syncInertState(): void {
    const doc = getDocument()
    const appRoot = doc ? getAppRoot(doc) : null

    if (stack.length > 0) {
      // Mark main app root inert + aria-hidden only if no open dialog lives inside it
      if (appRoot && !stack.some((entry) => appRoot.contains(entry.container))) {
        if (!appRootInertApplied) {
          setElementInert(appRoot, true)
          appRootInertApplied = true
        }
      }

      const top = stack[stack.length - 1]
      for (const entry of stack) {
        if (entry === top) {
          if (inertDialogs.has(entry.container)) {
            setElementInert(entry.container, false)
            inertDialogs.delete(entry.container)
          }
        } else if (!entry.container.contains(top.container)) {
          if (!inertDialogs.has(entry.container)) {
            setElementInert(entry.container, true)
            inertDialogs.add(entry.container)
          }
        }
      }
    } else {
      if (appRoot && appRootInertApplied) {
        setElementInert(appRoot, false)
        appRootInertApplied = false
      }
      for (const container of inertDialogs) {
        setElementInert(container, false)
      }
      inertDialogs.clear()
    }
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (stack.length === 0) return
    const top = stack[stack.length - 1]
    if (!top) return

    if (event.key === 'Escape') {
      if (!top.getDismissible()) {
        event.preventDefault()
        return
      }
      event.preventDefault()
      top.getOnClose()
      return
    }

    if (event.key === 'Tab') {
      const doc = getDocument()
      const activeElement = (doc?.activeElement as HTMLElement | null) ?? null
      const focusables = getFocusableElements(top.container)

      if (focusables.length === 0) {
        event.preventDefault()
        safeFocus(top.container)
        return
      }

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const isInside = activeElement !== null && top.container.contains(activeElement)

      if (event.shiftKey) {
        if (!isInside || activeElement === first || activeElement === top.container) {
          event.preventDefault()
          safeFocus(last)
        }
      } else {
        if (!isInside || activeElement === last) {
          event.preventDefault()
          safeFocus(first)
        }
      }
    }
  }

  function ensureListener(): void {
    const doc = getDocument()
    if (!doc) return
    if (stack.length > 0 && !listenerAttached) {
      doc.addEventListener('keydown', handleKeyDown)
      listenerAttached = true
    } else if (stack.length === 0 && listenerAttached) {
      doc.removeEventListener('keydown', handleKeyDown)
      listenerAttached = false
    }
  }

  function placeInitialFocus(container: HTMLElement): void {
    const doc = getDocument()
    const active = (doc?.activeElement as HTMLElement | null) ?? null
    // Respect autoFocus or already-focused descendant inside the dialog
    if (active && active !== container && container.contains(active)) {
      return
    }
    const focusables = getFocusableElements(container)
    if (focusables.length > 0) {
      safeFocus(focusables[0])
    } else {
      safeFocus(container)
    }
  }

  function register(entry: DialogStackEntry): () => void {
    // Avoid duplicate registration for the same id
    const existingIdx = stack.findIndex((item) => item.id === entry.id)
    if (existingIdx !== -1) {
      stack.splice(existingIdx, 1)
    }

    stack.push(entry)
    ensureListener()
    syncInertState()
    placeInitialFocus(entry.container)

    let cleanedUp = false
    return () => {
      if (cleanedUp) return
      cleanedUp = true

      const idx = stack.findIndex((item) => item.id === entry.id)
      const wasTop = idx === stack.length - 1
      if (idx !== -1) {
        stack.splice(idx, 1)
      }

      if (inertDialogs.has(entry.container)) {
        setElementInert(entry.container, false)
        inertDialogs.delete(entry.container)
      }

      ensureListener()
      // Remove inert from #root / underlying dialog BEFORE restoring focus
      syncInertState()

      if (wasTop) {
        const restored = safeFocus(entry.previousFocus)
        if (!restored && stack.length > 0) {
          const nextTop = stack[stack.length - 1]
          safeFocus(nextTop.container)
        }
      }
    }
  }

  function reset(): void {
    stack.length = 0
    ensureListener()
    syncInertState()
  }

  return {
    register,
    getStack: () => stack,
    isTopDialog: (id: string) => stack.length > 0 && stack[stack.length - 1].id === id,
    handleKeyDown,
    reset,
  }
}

export const defaultDialogA11yManager = createDialogA11yManager()

export interface UseDialogA11yOptions {
  open: boolean
  onClose: () => void
  containerRef: RefObject<HTMLElement | null>
  dismissible?: boolean
}

export function useDialogA11y({
  open,
  onClose,
  containerRef,
  dismissible = true,
}: UseDialogA11yOptions): void {
  const id = useId()
  const onCloseRef = useRef(onClose)
  const dismissibleRef = useRef(dismissible)

  useEffect(() => {
    onCloseRef.current = onClose
    dismissibleRef.current = dismissible
  }, [onClose, dismissible])

  useEffect(() => {
    if (!open) return
    const container = containerRef.current
    if (!container) return

    const previousFocus =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

    return defaultDialogA11yManager.register({
      id,
      container,
      previousFocus,
      getDismissible: () => dismissibleRef.current,
      getOnClose: () => onCloseRef.current(),
    })
  }, [open, containerRef, id])
}
