import { useId, useRef, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PrimaryButton } from './index'
import { useDialogA11y } from '../../hooks/useDialogA11y'

function renderInPortal(node: ReactNode): ReactNode {
  if (typeof document === 'undefined' || !document.body) {
    return node
  }
  return createPortal(node, document.body)
}

/* -------------------------------------------------------------------------- */
/* ModalContainer (flexible accessible dialog wrapper preserving CSS classes) */
/* -------------------------------------------------------------------------- */

export interface ModalContainerProps {
  open: boolean
  onClose: () => void
  dismissible?: boolean
  ariaLabel?: string
  ariaLabelledBy?: string
  ariaDescribedBy?: string
  backdropClassName?: string
  modalClassName?: string
  as?: 'div' | 'section'
  children: ReactNode
}

export function ModalContainer({
  open,
  onClose,
  dismissible = true,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  backdropClassName = 'settings-backdrop',
  modalClassName = 'settings-modal',
  as = 'div',
  children,
}: ModalContainerProps) {
  const modalRef = useRef<HTMLElement | null>(null)

  useDialogA11y({
    open,
    onClose,
    containerRef: modalRef,
    dismissible,
  })

  if (!open) return null

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (dismissible && event.target === event.currentTarget) {
      onClose()
    }
  }

  const dialogProps = {
    className: modalClassName,
    role: 'dialog' as const,
    'aria-modal': true as const,
    'aria-labelledby': ariaLabelledBy,
    'aria-label': ariaLabelledBy ? undefined : (ariaLabel ?? 'Dialog'),
    'aria-describedby': ariaDescribedBy,
    tabIndex: -1,
    onClick: (event: MouseEvent<HTMLElement>) => event.stopPropagation(),
  }

  return renderInPortal(
    <div className={backdropClassName} onClick={handleBackdropClick}>
      {as === 'section' ? (
        <section
          ref={(node) => {
            modalRef.current = node
          }}
          {...dialogProps}
        >
          {children}
        </section>
      ) : (
        <div
          ref={(node) => {
            modalRef.current = node
          }}
          {...dialogProps}
        >
          {children}
        </div>
      )}
    </div>,
  )
}

/* -------------------------------------------------------------------------- */
/* BottomSheet (30px top radius, grab handle, scrim, Escape + focus trap)     */
/* -------------------------------------------------------------------------- */

export interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  titleTone?: 'default' | 'seam'
  dismissible?: boolean
  children: ReactNode
}

export function BottomSheet({
  open,
  onClose,
  title,
  titleTone = 'default',
  dismissible = true,
  children,
}: BottomSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null)
  const titleId = useId()

  useDialogA11y({
    open,
    onClose,
    containerRef: sheetRef,
    dismissible,
  })

  if (!open) return null

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (dismissible && event.target === event.currentTarget) {
      onClose()
    }
  }

  return renderInPortal(
    <div className="sw-scrim" onClick={handleBackdropClick}>
      <div
        ref={sheetRef}
        className="sw-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="sw-sheet__handle" aria-hidden="true" />
        <h2
          id={titleId}
          className={`sw-sheet__title ${titleTone === 'seam' ? 'sw-sheet__title--seam' : ''}`}
        >
          {title}
        </h2>
        {children}
      </div>
    </div>,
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
  dismissible?: boolean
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
  dismissible = true,
  onPrimary,
  onClose,
}: DialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const titleId = useId()
  const bodyId = useId()

  useDialogA11y({
    open,
    onClose,
    containerRef: dialogRef,
    dismissible,
  })

  if (!open) return null

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (dismissible && event.target === event.currentTarget) {
      onClose()
    }
  }

  return renderInPortal(
    <div className="sw-scrim sw-scrim--center" onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="sw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="sw-dialog__title">
          {title}
        </h2>
        <div id={bodyId} className="sw-dialog__body">
          {body}
        </div>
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
    </div>,
  )
}
