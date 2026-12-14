import { Dialog } from '../ui'

export interface ConfirmModalProps {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmModal({
  title,
  message = 'Please confirm this action.',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  return (
    <Dialog
      open
      title={title}
      body={message}
      primaryLabel={confirmLabel}
      ghostLabel={cancelLabel}
      destructive
      onPrimary={onConfirm}
      onClose={onCancel}
    />
  )
}

export default ConfirmModal
