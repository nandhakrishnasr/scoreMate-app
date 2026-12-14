import { useEffect, useRef, type ReactNode } from 'react'
import { PrimaryButton } from './index'

/* -------------------------------------------------------------------------- */
/* BottomSheet (30px top radius, grab handle, scrim, Escape + focus trap)     */
/* -------------------------------------------------------------------------- */

export interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  titleTone?: 'default' | 'seam'
  children: ReactNode
}

export function BottomSheet({
  open,
  onClose,
  title,
  titleTone = 'default',
  children,
}: BottomSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => {
      const firstFocusable = sheetRef.current?.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      firstFocusable?.focus()
    }, 20)

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="sw-scrim" onClick={onClose}>
      <div
        ref={sheetRef}
        className="sw-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Sheet'}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="sw-sheet__handle" aria-hidden="true" />
        <h2
          className={`sw-sheet__title ${titleTone === 'seam' ? 'sw-sheet__title--seam' : ''}`}
        >
          {title}
        </h2>
        {children}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Dialog (centered paper 28px radius, stacked primary + ghost buttons)       */
/* -------------------------------------------------------------------------- */

export interface DialogProps {
  open: boolean
  title: string
  body: ReactNode
  primaryLabel: string
  ghostLabel?: string
  destructive?: boolean
  onPrimary: () => void
  onClose: () => void
}

export function Dialog({
  open,
  title,
  body,
  primaryLabel,
  ghostLabel = 'Cancel',
  destructive = false,
  onPrimary,
  onClose,
}: DialogProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="sw-scrim sw-scrim--center" onClick={onClose}>
      <div
        className="sw-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="sw-dialog__title">{title}</h2>
        <div className="sw-dialog__body">{body}</div>
        <div className="sw-stack" style={{ gap: '8px' }}>
          <PrimaryButton
            variant={destructive ? 'destructive' : 'primary'}
            onClick={onPrimary}
          >
            {primaryLabel}
          </PrimaryButton>
          <PrimaryButton variant="ghost" onClick={onClose}>
            {ghostLabel}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}
