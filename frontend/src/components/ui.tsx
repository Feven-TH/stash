import * as Dialog from '@radix-ui/react-dialog'
import * as Dropdown from '@radix-ui/react-dropdown-menu'
import { AlertCircle, Check, LoaderCircle, MoreHorizontal, X } from 'lucide-react'
import { createContext, useContext, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function Button({
  children,
  className = '',
  variant = 'primary',
  loading,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  loading?: boolean
}) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`button button-${variant} ${className}`}
    >
      {loading && <LoaderCircle size={17} className="spin" />}
      {children}
    </button>
  )
}
export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...props} className={`icon-button ${className}`} aria-label={label} title={label}>
      {children}
    </button>
  )
}
export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
}: {
  title: string
  description?: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const previousFocus = useRef(
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  )
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            previousFocus.current?.focus()
          }}
          className={`modal ${wide ? 'modal-wide' : ''}`}
        >
          <div className="modal-heading">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              {description && <Dialog.Description>{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <IconButton label="Close dialog">
                <X size={20} />
              </IconButton>
            </Dialog.Close>
          </div>
          {!description && (
            <Dialog.Description className="sr-only">{title} dialog</Dialog.Description>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Menu({
  label = 'More options',
  children,
  trigger,
}: {
  label?: string
  children: ReactNode
  trigger?: ReactNode
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        {trigger ?? (
          <IconButton label={label}>
            <MoreHorizontal size={20} />
          </IconButton>
        )}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="dropdown" align="end" sideOffset={8}>
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  )
}
export function MenuItem({
  children,
  onSelect,
  danger = false,
  disabled = false,
}: {
  children: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <Dropdown.Item
      className={`menu-item ${danger ? 'text-danger' : ''}`}
      onSelect={onSelect}
      disabled={disabled}
    >
      {children}
    </Dropdown.Item>
  )
}
export function FormError({ message }: { message?: string | null }) {
  return message ? (
    <p className="form-error" role="alert">
      <AlertCircle size={16} />
      {message}
    </p>
  ) : null
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="state-box" role="alert">
      <span className="state-icon">
        <AlertCircle />
      </span>
      <h2>Couldn’t load your stash.</h2>
      <p>{error instanceof Error ? error.message : 'Please try again in a moment.'}</p>
      {retry && (
        <Button variant="secondary" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  )
}
export function Spinner({ label = 'Loading your stash…' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <LoaderCircle className="spin" size={24} />
      <span>{label}</span>
    </div>
  )
}
export function SkeletonCards() {
  return (
    <div className="bookmark-grid" aria-label="Loading bookmarks" aria-busy="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div className="card-skeleton" key={i}>
          <div />
          <span />
          <span />
        </div>
      ))}
    </div>
  )
}

const ToastContext = createContext<(message: string) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const notify = (next: string) => {
    clearTimeout(timer.current)
    setMessage(next)
    timer.current = setTimeout(() => setMessage(''), 4500)
  }
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className={`toast ${message ? 'toast-visible' : ''}`} role="status" aria-live="polite">
        {message && (
          <>
            <Check size={18} />
            {message}
            <IconButton label="Dismiss notification" onClick={() => setMessage('')}>
              <X size={16} />
            </IconButton>
          </>
        )}
      </div>
    </ToastContext.Provider>
  )
}
export function useToast() {
  return useContext(ToastContext)
}
