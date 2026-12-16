import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Card, FlipDigits, PrimaryButton, ScreenShell } from '../ui'
import { useDialogA11y } from '../../hooks/useDialogA11y'

const ONBOARDING_KEY = 'scoremate-seam-onboarded-v1'

const SLIDES = [
  {
    title: 'Score in one hand',
    body: 'Big floodlight keypad built for quick taps between deliveries on any phone.',
  },
  {
    title: 'Tap the field for shot direction',
    body: 'Record wagon wheels and run-rate worms without slowing down the over.',
  },
  {
    title: 'Share match stories',
    body: 'Export crisp scorecards, PDFs, and Player of the Match posters in seconds.',
  },
] as const

export function OnboardingOverlay() {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false
      if (
        window.location.pathname === '/styleguide' ||
        window.location.hash.startsWith('#live') ||
        window.location.hash === '#styleguide'
      ) {
        return false
      }
      return localStorage.getItem(ONBOARDING_KEY) !== 'true'
    } catch {
      return false
    }
  })
  const [slideIdx, setSlideIdx] = useState(0)
  const overlayRef = useRef<HTMLDivElement | null>(null)

  function finish() {
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true')
    } catch {
      // ignore
    }
    setVisible(false)
  }

  useDialogA11y({
    open: visible,
    onClose: finish,
    containerRef: overlayRef,
  })

  if (!visible) return null

  const slide = SLIDES[slideIdx]

  const overlay = (
    <div
      ref={overlayRef}
      tabIndex={-1}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 120,
        background: 'var(--nv-bg)',
        overflowY: 'auto',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to ScoreMate"
    >
      <ScreenShell
        surface="navy"
        focus
        style={{ justifyContent: 'space-between', minHeight: '100dvh' }}
      >
        <div className="sw-stack" style={{ alignItems: 'center', textAlign: 'center', marginTop: '36px', gap: '16px' }}>
          <FlipDigits value="0/0" ariaLabel="0 for 0" />
          <h1
            className="sw-display"
            style={{ fontSize: '56px', color: 'var(--nv-text)', margin: 0 }}
          >
            ScoreMate
          </h1>
          <hr className="sw-seam-divider" style={{ width: '100%', borderTopColor: 'var(--seam)' }} />
        </div>

        <Card
          variant="navy"
          className="sw-stack"
          style={{
            gap: '10px',
            minHeight: '150px',
            justifyContent: 'center',
            textAlign: 'center',
            border: '1px solid var(--nv-line)',
          }}
        >
          <strong className="sw-display" style={{ fontSize: '30px', color: 'var(--nv-text)' }}>
            {slide.title}
          </strong>
          <p className="sw-caption" style={{ margin: 0, fontSize: '14px' }}>
            {slide.body}
          </p>
        </Card>

        <div className="sw-stack" style={{ gap: '16px', paddingBottom: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }} role="tablist" aria-label="Onboarding steps">
            {SLIDES.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                role="tab"
                aria-selected={slideIdx === idx}
                aria-label={`Slide ${idx + 1}: ${s.title}`}
                onClick={() => setSlideIdx(idx)}
                style={{
                  width: slideIdx === idx ? '26px' : '10px',
                  height: '10px',
                  borderRadius: '999px',
                  border: 'none',
                  background: slideIdx === idx ? 'var(--seam)' : 'var(--nv-line)',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
            ))}
          </div>

          {slideIdx < SLIDES.length - 1 ? (
            <div className="sw-grid-2">
              <PrimaryButton variant="ghost" onClick={finish}>
                Skip
              </PrimaryButton>
              <PrimaryButton variant="primary" onClick={() => setSlideIdx((i) => i + 1)}>
                Next
              </PrimaryButton>
            </div>
          ) : (
            <PrimaryButton variant="primary" onClick={finish}>
              Start scoring
            </PrimaryButton>
          )}
        </div>
      </ScreenShell>
    </div>
  )

  if (typeof document === 'undefined' || !document.body) {
    return overlay
  }
  return createPortal(overlay, document.body)
}

export default OnboardingOverlay
