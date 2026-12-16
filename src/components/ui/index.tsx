import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react'
import Icon from '../Icon'

export {
  BottomSheet,
  Dialog,
  ModalContainer,
  type BottomSheetProps,
  type DialogProps,
  type ModalContainerProps,
} from './Overlays'
export {
  ShotField,
  RunWorm,
  RunsPerOverChart,
  type ShotPoint,
  type ShotFieldProps,
  type RunWormProps,
} from './Charts'

/* -------------------------------------------------------------------------- */
/* ScreenShell                                                                */
/* -------------------------------------------------------------------------- */

export interface ScreenShellProps extends HTMLAttributes<HTMLDivElement> {
  surface?: 'cream' | 'navy'
  focus?: boolean
}

export function ScreenShell({
  surface = 'cream',
  focus = false,
  className = '',
  ...props
}: ScreenShellProps) {
  return (
    <div
      data-surface={surface}
      className={`sw-shell ${surface === 'navy' ? 'sw-shell--navy' : ''} ${focus ? 'sw-shell--focus' : ''} ${className}`.trim()}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------- */
/* PageHeader & StatusChip                                                    */
/* -------------------------------------------------------------------------- */

export interface StatusChipProps {
  status: 'synced' | 'syncing' | 'offline'
  label?: string
  onClick?: () => void
}

export function StatusChip({ status, label, onClick }: StatusChipProps) {
  const text =
    label ??
    (status === 'syncing' ? 'Syncing' : status === 'offline' ? 'Offline' : 'Synced')

  const inner = (
    <>
      <span className={`sw-status-chip__dot sw-status-chip__dot--${status}`} aria-hidden="true" />
      <span>{text}</span>
    </>
  )

  if (onClick) {
    return (
      <button type="button" className="sw-status-chip" onClick={onClick}>
        {inner}
      </button>
    )
  }

  return <span className="sw-status-chip">{inner}</span>
}

export interface PageHeaderProps {
  title: ReactNode
  onBack?: () => void
  right?: ReactNode
}

export function PageHeader({ title, onBack, right }: PageHeaderProps) {
  return (
    <header className="sw-page-header">
      <div className="sw-page-header__left">
        {onBack && (
          <button
            type="button"
            className="sw-back-btn"
            onClick={onBack}
            aria-label="Go back"
          >
            <Icon name="chevron-left" size={20} />
          </button>
        )}
        <h1 className="sw-page-header__title">{title}</h1>
      </div>
      {right && <div className="sw-page-header__right">{right}</div>}
    </header>
  )
}

/* -------------------------------------------------------------------------- */
/* Chip & ChipRow                                                             */
/* -------------------------------------------------------------------------- */

export type ChipTone = 'white' | 'ink' | 'accent' | 'ink-2' | 'seam' | 'ochre'

export interface ToggleChipProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> {
  mode?: 'toggle'
  active?: boolean
  emphasis?: never
  tone?: ChipTone
}

export interface ActionChipProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> {
  mode: 'action'
  emphasis?: boolean
  active?: never
  'aria-pressed'?: never
  tone?: ChipTone
}

export interface BadgeChipProps
  extends Omit<HTMLAttributes<HTMLSpanElement>, 'onClick' | 'aria-pressed'> {
  mode: 'badge'
  active?: never
  emphasis?: never
  onClick?: never
  type?: never
  disabled?: never
  'aria-pressed'?: never
  tone?: ChipTone
}

export type ChipProps = ToggleChipProps | ActionChipProps | BadgeChipProps

export function Chip(props: ChipProps) {
  const toneClass =
    props.tone === 'seam' || props.tone === 'accent'
      ? 'sw-chip--seam'
      : props.tone === 'ochre'
        ? 'sw-chip--ochre'
        : ''

  if (props.mode === 'badge') {
    const {
      mode: _mode,
      tone: _tone,
      className = '',
      active: _active,
      emphasis: _emphasis,
      onClick: _onClick,
      type: _type,
      disabled: _disabled,
      'aria-pressed': _ariaPressed,
      ...spanProps
    } = props
    return (
      <span
        className={`sw-chip sw-chip--badge ${toneClass} ${className}`.trim()}
        {...spanProps}
      />
    )
  }

  if (props.mode === 'action') {
    const {
      mode: _mode,
      emphasis = false,
      tone: _tone,
      className = '',
      type = 'button',
      active: _active,
      'aria-pressed': _ariaPressed,
      ...buttonProps
    } = props
    return (
      <button
        type={type}
        className={`sw-chip ${emphasis ? 'is-active' : ''} ${toneClass} ${className}`.trim()}
        {...buttonProps}
      />
    )
  }

  const {
    mode: _mode,
    active = false,
    tone: _tone,
    className = '',
    type = 'button',
    emphasis: _emphasis,
    ...buttonProps
  } = props
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`sw-chip ${active ? 'is-active' : ''} ${toneClass} ${className}`.trim()}
      {...buttonProps}
    />
  )
}

export function ChipRow({
  children,
  className = '',
  ariaLabel,
}: {
  children: ReactNode
  className?: string
  ariaLabel?: string
}) {
  return (
    <div
      className={`sw-chip-row ${className}`.trim()}
      role={ariaLabel ? 'group' : undefined}
      aria-label={ariaLabel}
    >
      {children}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Card & HeroCard                                                            */
/* -------------------------------------------------------------------------- */

export type CardVariant =
  | 'paper'
  | 'tint-ochre'
  | 'tint-blue'
  | 'tint-sand'
  | 'navy'
  | 'dashed-seam'
  | 'white'
  | 'ink'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant
  hero?: boolean
}

export function Card({
  variant = 'paper',
  hero = false,
  className = '',
  ...props
}: CardProps) {
  const mapped =
    variant === 'white'
      ? 'paper'
      : variant === 'ink'
        ? 'navy'
        : variant
  const classes = [
    'sw-card',
    `sw-card--${mapped}`,
    hero || mapped === 'navy' ? 'sw-hero-card' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return <div className={classes} {...props} />
}

export function HeroCard({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`sw-hero-card ${className}`.trim()} {...props} />
}

/* -------------------------------------------------------------------------- */
/* FlipDigits                                                                 */
/* -------------------------------------------------------------------------- */

export interface FlipDigitsProps {
  value: string | number
  size?: 'md' | 'sm'
  ariaLabel?: string
}

export function FlipDigits({ value, size = 'md', ariaLabel }: FlipDigitsProps) {
  const textValue = String(value)
  const chars = textValue.split('')
  return (
    <span
      className={`sw-flip-group ${size === 'sm' ? 'sw-flip-group--sm' : ''}`.trim()}
    >
      <span className="sr-only">{ariaLabel ?? textValue}</span>
      {chars.map((char, index) => {
        if (char === '/' || char === '-' || char === '.' || char === ' ') {
          return (
            <span key={`${index}-${char}`} className="sw-flip-sep" aria-hidden="true">
              {char}
            </span>
          )
        }
        return (
          <span key={`${index}-${char}`} className="sw-flip-tile" aria-hidden="true">
            {char}
          </span>
        )
      })}
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/* BallPip & BallPipRow                                                       */
/* -------------------------------------------------------------------------- */

export type BallPipState =
  | 'dot'
  | 'run'
  | 'four'
  | 'six'
  | 'wicket'
  | 'extra'
  | 'empty'
  | 'win-outline'
  | 'loss-outline'

export interface BallPipProps {
  label?: string
  state?: BallPipState
}

export function BallPip({ label = '', state = 'empty' }: BallPipProps) {
  const accessibleText = state === 'empty' ? 'Empty ball' : label || state
  return (
    <span role="listitem" className={`sw-pip sw-pip--${state}`}>
      <span className="sr-only">{accessibleText}</span>
      <span aria-hidden="true">{state === 'empty' ? '·' : label}</span>
    </span>
  )
}

export function BallPipRow({
  children,
  ariaLabel = 'Over deliveries',
}: {
  children: ReactNode
  ariaLabel?: string
}) {
  return (
    <div role="list" className="sw-pip-row" aria-label={ariaLabel}>
      {children}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* StatBar                                                                    */
/* -------------------------------------------------------------------------- */

export interface StatBarProps {
  percent: number
  tone?: 'default' | 'ochre' | 'ink' | 'accent'
  ariaLabel?: string
}

export function StatBar({ percent, tone = 'default', ariaLabel }: StatBarProps) {
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <div
      className="sw-stat-bar"
      role={ariaLabel ? 'progressbar' : undefined}
      aria-label={ariaLabel}
      aria-valuenow={ariaLabel ? Math.round(clamped) : undefined}
      aria-valuemin={ariaLabel ? 0 : undefined}
      aria-valuemax={ariaLabel ? 100 : undefined}
    >
      <span
        className={`sw-stat-bar__fill ${tone === 'ochre' ? 'sw-stat-bar__fill--ochre' : ''}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* PrimaryButton                                                              */
/* -------------------------------------------------------------------------- */

export interface PrimaryButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ink' | 'ghost' | 'destructive' | 'accent' | 'white'
  size?: 'default' | 'small'
  fullWidth?: boolean
}

export function PrimaryButton({
  variant = 'primary',
  size = 'default',
  fullWidth = true,
  className = '',
  type = 'button',
  ...props
}: PrimaryButtonProps) {
  const mapped =
    variant === 'accent'
      ? 'primary'
      : variant === 'white'
        ? 'secondary'
        : variant
  const classes = [
    'sw-btn',
    `sw-btn--${mapped}`,
    size === 'small' ? 'sw-btn--small' : '',
    fullWidth ? 'sw-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return <button type={type} className={classes} {...props} />
}

/* -------------------------------------------------------------------------- */
/* SegmentedControl                                                           */
/* -------------------------------------------------------------------------- */

export interface SegmentedOption<T extends string> {
  value: T
  label: string
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[]
  value: T | null
  onChange: (value: T) => void
  ariaLabel: string
  className?: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      className={`sw-segmented ${className}`.trim()}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={`sw-segmented__btn ${active ? 'is-active' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Toggle & Stepper                                                           */
/* -------------------------------------------------------------------------- */

export interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
  disabled?: boolean
}

export function Toggle({ checked, onChange, ariaLabel, disabled = false }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`sw-toggle ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="sw-toggle__knob" aria-hidden="true" />
    </button>
  )
}

export interface StepperProps {
  value: number
  min?: number
  max?: number
  onChange: (next: number) => void
  label: string
}

export function Stepper({
  value,
  min = 1,
  max = 50,
  onChange,
  label,
}: StepperProps) {
  return (
    <div className="sw-stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="sw-stepper__btn"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <span className="sw-stepper__val">{value}</span>
      <button
        type="button"
        className="sw-stepper__btn"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* TextField, SelectField, SearchField                                        */
/* -------------------------------------------------------------------------- */

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

export function TextField({ label, error, id, className = '', ...props }: TextFieldProps) {
  const inputId = id ?? (label ? `field-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)
  return (
    <div className="sw-field">
      {label && (
        <label className="sw-field__label" htmlFor={inputId}>
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`sw-field__input ${error ? 'is-error' : ''} ${className}`.trim()}
        {...props}
      />
      {error && <span className="sw-field__error">{error}</span>}
    </div>
  )
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
}

export function SelectField({ label, error, id, className = '', ...props }: SelectFieldProps) {
  const selectId = id ?? (label ? `select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)
  return (
    <div className="sw-field">
      {label && (
        <label className="sw-field__label" htmlFor={selectId}>
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`sw-field__select ${error ? 'is-error' : ''} ${className}`.trim()}
        {...props}
      />
      {error && <span className="sw-field__error">{error}</span>}
    </div>
  )
}

export function SearchField({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="sw-search">
      <span className="sw-search__icon" aria-hidden="true">
        <Icon name="search" size={16} />
      </span>
      <input
        type="search"
        className={`sw-field__input sw-search__input ${className}`.trim()}
        {...props}
      />
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Avatar & ListRow                                                           */
/* -------------------------------------------------------------------------- */

export interface AvatarProps {
  initials: string
  src?: string | null
  tone?: 'sand' | 'blue' | 'ochre' | 'seam'
  size?: 'md' | 'lg'
  alt?: string
}

export function Avatar({
  initials,
  src,
  tone = 'sand',
  size = 'md',
  alt = '',
}: AvatarProps) {
  return (
    <span className={`sw-avatar sw-avatar--${tone} ${size === 'lg' ? 'sw-avatar--lg' : ''}`}>
      {src ? (
        <img src={src} alt={alt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        initials
      )}
    </span>
  )
}

export interface ListRowProps {
  avatar?: ReactNode
  avatarTone?: 'sand' | 'blue' | 'ochre' | 'seam' | 'tint-blue' | 'tint-sand' | 'accent' | 'ink'
  title: ReactNode
  caption?: ReactNode
  right?: ReactNode
  chevron?: boolean
  danger?: boolean
  onClick?: () => void
}

export function ListRow({
  avatar,
  avatarTone = 'sand',
  title,
  caption,
  right,
  chevron = false,
  danger = false,
  onClick,
}: ListRowProps) {
  const mappedTone =
    avatarTone === 'tint-blue'
      ? 'blue'
      : avatarTone === 'tint-sand'
        ? 'sand'
        : avatarTone === 'accent'
          ? 'seam'
          : avatarTone === 'ink'
            ? 'ochre'
            : avatarTone

  const inner = (
    <>
      {avatar !== undefined &&
        (typeof avatar === 'string' ? (
          <Avatar initials={avatar} tone={mappedTone} />
        ) : (
          avatar
        ))}
      <span className="sw-row__body">
        <span className={`sw-row__title ${danger ? 'is-danger' : ''}`}>{title}</span>
        {caption && <span className="sw-row__caption">{caption}</span>}
      </span>
      {(right !== undefined || chevron) && (
        <span className="sw-row__right tabular-nums">
          {right}
          {chevron && <Icon name="chevron-right" size={16} />}
        </span>
      )}
    </>
  )

  if (onClick) {
    return (
      <button type="button" className="sw-row is-interactive" onClick={onClick}>
        {inner}
      </button>
    )
  }

  return <div className="sw-row">{inner}</div>
}

/* -------------------------------------------------------------------------- */
/* Keypad (Navy Surface Scoring Keypad)                                       */
/* -------------------------------------------------------------------------- */

export interface KeypadProps {
  onRun: (run: number) => void
  onExtra: (kind: 'wide' | 'noBall' | 'bye' | 'legBye') => void
  onWicket: () => void
  onUndo: () => void
  disabled?: boolean
}

export function Keypad({
  onRun,
  onExtra,
  onWicket,
  onUndo,
  disabled = false,
}: KeypadProps) {
  return (
    <section className="sw-keypad" aria-label="Scoring keypad">
      <div className="sw-keypad__runs">
        {[0, 1, 2, 3, 4, 6].map((run) => (
          <button
            key={run}
            type="button"
            disabled={disabled}
            className={`sw-keypad__run-btn ${
              run === 4
                ? 'sw-keypad__run-btn--four'
                : run === 6
                  ? 'sw-keypad__run-btn--six'
                  : ''
            }`}
            onClick={() => onRun(run)}
          >
            {run}
          </button>
        ))}
      </div>
      <div className="sw-keypad__extras">
        <button
          type="button"
          className="sw-keypad__extra-btn"
          disabled={disabled}
          onClick={() => onExtra('wide')}
        >
          Wide
        </button>
        <button
          type="button"
          className="sw-keypad__extra-btn"
          disabled={disabled}
          onClick={() => onExtra('noBall')}
        >
          No ball
        </button>
        <button
          type="button"
          className="sw-keypad__extra-btn"
          disabled={disabled}
          onClick={() => onExtra('bye')}
        >
          Bye
        </button>
        <button
          type="button"
          className="sw-keypad__extra-btn"
          disabled={disabled}
          onClick={() => onExtra('legBye')}
        >
          Leg bye
        </button>
      </div>
      <div className="sw-keypad__bottom">
        <button
          type="button"
          className="sw-keypad__wicket-btn"
          disabled={disabled}
          onClick={onWicket}
        >
          Wicket
        </button>
        <button
          type="button"
          className="sw-keypad__undo-btn"
          onClick={onUndo}
        >
          Undo
        </button>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* Toast, Skeleton, EmptyState                                                */
/* -------------------------------------------------------------------------- */

export interface ToastProps {
  highlight?: ReactNode
  message: ReactNode
  variant?: 'milestone' | 'info' | 'error' | 'free-hit'
}

export function Toast({ highlight, message, variant = 'milestone' }: ToastProps) {
  return (
    <div className={`sw-toast sw-toast--${variant}`} role="status" aria-live="polite">
      {highlight && <strong className="sw-toast__num tabular-nums">{highlight}</strong>}
      <span>{message}</span>
    </div>
  )
}

export function Skeleton({
  width = '100%',
  height = 20,
}: {
  width?: string | number
  height?: number
}) {
  return (
    <div
      className="sw-skeleton"
      style={{ width, height }}
      aria-hidden="true"
    />
  )
}

export interface EmptyStateProps {
  icon?: string
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}

export function EmptyState({
  icon = 'trophy',
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <section className="sw-empty">
      <span className="sw-empty__icon" aria-hidden="true">
        <Icon name={icon} size={24} />
      </span>
      <h2 className="sw-empty__title">{title}</h2>
      <p className="sw-caption" style={{ margin: 0 }}>
        {description}
      </p>
      {actionLabel && onAction && (
        <div style={{ width: '100%', marginTop: '6px' }}>
          <PrimaryButton onClick={onAction}>{actionLabel}</PrimaryButton>
        </div>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* Compatibility Exports for Legacy Screens (removed as Steps 3-7 complete)   */
/* -------------------------------------------------------------------------- */

export function BallDot({
  label,
  tone = 'default',
}: {
  label: string
  tone?: 'default' | 'boundary' | 'wicket'
}) {
  const state: BallPipState =
    tone === 'wicket' ? 'wicket' : tone === 'boundary' ? (label === '6' ? 'six' : 'four') : 'run'
  return <BallPip label={label} state={state} />
}

export function KeypadButton({
  tone = 'default',
  spanTwo = false,
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'default' | 'accent' | 'loss'
  spanTwo?: boolean
}) {
  return (
    <button
      type={type}
      className={`sm-keypad-btn sm-keypad-btn--${tone} ${spanTwo ? 'is-span-2' : ''} ${className}`.trim()}
      {...props}
    />
  )
}
