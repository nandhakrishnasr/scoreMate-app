/* -------------------------------------------------------------------------- */
/* Seam & Whites SVG Charts: RunWorm, RunsPerOverChart, ShotField             */
/* Always includes sr-only text summary for screen readers.                   */
/* -------------------------------------------------------------------------- */

export interface ShotPoint {
  x: number // 0..100 normalized
  y: number // 0..100 normalized
  runs?: number
  label?: string
}

export interface ShotFieldProps {
  selected?: ShotPoint | null
  shots?: ShotPoint[]
  onSelect?: (point: ShotPoint) => void
  interactive?: boolean
  label?: string
}

export function ShotField({
  selected = null,
  shots = [],
  onSelect,
  interactive = true,
  label = 'Tap the field for shot direction (optional)',
}: ShotFieldProps) {
  function handleClick(event: React.MouseEvent<SVGSVGElement>) {
    if (!interactive || !onSelect) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.round(((event.clientX - rect.left) / rect.width) * 100)
    const y = Math.round(((event.clientY - rect.top) / rect.height) * 100)
    onSelect({ x, y })
  }

  return (
    <div className="sw-shot-field">
      <svg
        viewBox="0 0 200 160"
        className="sw-shot-field__svg"
        role={interactive ? 'button' : 'img'}
        aria-label={label}
        tabIndex={interactive ? 0 : undefined}
        onClick={handleClick}
      >
        {/* Outer oval ground */}
        <ellipse
          cx="100"
          cy="80"
          rx="92"
          ry="72"
          fill="var(--nv-tile)"
          stroke="var(--nv-line)"
          strokeWidth="1.5"
        />
        {/* 30-yard circle */}
        <ellipse
          cx="100"
          cy="80"
          rx="48"
          ry="38"
          fill="none"
          stroke="var(--nv-line)"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        {/* 8 sector lines */}
        {[0, 45, 90, 135].map((deg) => {
          const rad = (deg * Math.PI) / 180
          const dx = Math.cos(rad) * 92
          const dy = Math.sin(rad) * 72
          return (
            <line
              key={deg}
              x1={100 - dx}
              y1={80 - dy}
              x2={100 + dx}
              y2={80 + dy}
              stroke="var(--nv-line)"
              strokeWidth="1"
              opacity="0.55"
            />
          )
        })}
        {/* Central pitch strip */}
        <rect x="95" y="62" width="10" height="36" rx="2" fill="var(--ochre)" opacity="0.85" />

        {/* Recorded shots (wagon wheel) */}
        {shots.map((pt, idx) => (
          <g key={idx}>
            <line
              x1="100"
              y1="80"
              x2={(pt.x / 100) * 200}
              y2={(pt.y / 100) * 160}
              stroke={pt.runs === 6 ? 'var(--six)' : pt.runs === 4 ? 'var(--ochre)' : 'var(--nv-text)'}
              strokeWidth="2"
              strokeDasharray={pt.runs && pt.runs >= 4 ? undefined : '4 3'}
            />
            <circle
              cx={(pt.x / 100) * 200}
              cy={(pt.y / 100) * 160}
              r="3.5"
              fill={pt.runs === 6 ? 'var(--six)' : pt.runs === 4 ? 'var(--ochre)' : 'var(--nv-text)'}
            />
          </g>
        ))}

        {/* Active tapped shot */}
        {selected && (
          <g>
            <line
              x1="100"
              y1="80"
              x2={(selected.x / 100) * 200}
              y2={(selected.y / 100) * 160}
              stroke="var(--seam-bright)"
              strokeWidth="2.5"
              strokeDasharray="5 4"
            />
            <circle
              cx={(selected.x / 100) * 200}
              cy={(selected.y / 100) * 160}
              r="5"
              fill="var(--seam-bright)"
            />
          </g>
        )}
      </svg>
      <span className="sw-caption">{label}</span>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* RunWorm (two polylines: navy solid, seam dashed, wicket dots)              */
/* -------------------------------------------------------------------------- */

export interface RunWormProps {
  firstSeries: number[]
  secondSeries?: number[]
  firstLabel: string
  secondLabel?: string
  firstWicketOvers?: number[]
  secondWicketOvers?: number[]
}

export function RunWorm({
  firstSeries,
  secondSeries = [],
  firstLabel,
  secondLabel,
  firstWicketOvers = [],
  secondWicketOvers = [],
}: RunWormProps) {
  const maxOvers = Math.max(1, firstSeries.length, secondSeries.length)
  const maxRuns = Math.max(10, ...firstSeries, ...secondSeries)
  const W = 320
  const H = 120
  const padX = 12
  const padY = 12

  const toPoint = (overIdx: number, runs: number) => {
    const x = padX + ((overIdx + 1) / maxOvers) * (W - padX * 2)
    const y = H - padY - (runs / maxRuns) * (H - padY * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }

  const firstPoints = [`${padX},${H - padY}`, ...firstSeries.map((r, i) => toPoint(i, r))].join(' ')
  const secondPoints =
    secondSeries.length > 0
      ? [`${padX},${H - padY}`, ...secondSeries.map((r, i) => toPoint(i, r))].join(' ')
      : ''

  const summaryText = `${firstLabel} finished on ${firstSeries[firstSeries.length - 1] ?? 0} runs${
    secondLabel && secondSeries.length
      ? `; ${secondLabel} on ${secondSeries[secondSeries.length - 1] ?? 0} runs`
      : ''
  }.`

  return (
    <div className="sw-stack" style={{ gap: '8px' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} aria-hidden="true">
        <line x1={padX} y1={H - padY} x2={W - padX} y2={H - padY} stroke="var(--surface-line)" strokeWidth="1" />
        <line x1={padX} y1={H / 2} x2={W - padX} y2={H / 2} stroke="var(--surface-line)" strokeWidth="1" strokeDasharray="3 4" />
        {firstSeries.length > 0 && (
          <polyline
            fill="none"
            stroke="var(--surface-text)"
            strokeWidth="2.5"
            points={firstPoints}
          />
        )}
        {secondPoints && (
          <polyline
            fill="none"
            stroke="var(--surface-accent)"
            strokeWidth="2.5"
            strokeDasharray="6 4"
            points={secondPoints}
          />
        )}
        {firstWicketOvers.map((ov) => {
          const val = firstSeries[ov - 1]
          if (val === undefined) return null
          const [cx, cy] = toPoint(ov - 1, val).split(',')
          return <circle key={`f-${ov}`} cx={cx} cy={cy} r="4" fill="var(--surface-text)" />
        })}
        {secondWicketOvers.map((ov) => {
          const val = secondSeries[ov - 1]
          if (val === undefined) return null
          const [cx, cy] = toPoint(ov - 1, val).split(',')
          return <circle key={`s-${ov}`} cx={cx} cy={cy} r="4" fill="var(--surface-accent)" />
        })}
      </svg>
      <p className="sr-only">{summaryText}</p>
      <div style={{ display: 'flex', gap: '14px', fontSize: '12px', fontWeight: 600 }}>
        <span style={{ color: 'var(--surface-text)' }}>— {firstLabel}</span>
        {secondLabel && secondSeries.length > 0 && (
          <span style={{ color: 'var(--surface-accent)' }}>-- {secondLabel}</span>
        )}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* RunsPerOverChart (navy bars, top two overs in ochre)                       */
/* -------------------------------------------------------------------------- */

export function RunsPerOverChart({
  overs,
  label = 'Runs per over',
}: {
  overs: number[]
  label?: string
}) {
  const maxVal = Math.max(1, ...overs)
  const peakSet = new Set(
    overs
      .map((val, idx) => ({ val, idx }))
      .sort((a, b) => b.val - a.val)
      .slice(0, 2)
      .filter((x) => x.val > 0)
      .map((x) => x.idx),
  )

  return (
    <div>
      <div className="sw-rpo-bars" aria-hidden="true">
        {overs.map((runs, idx) => (
          <div className="sw-rpo-col" key={idx}>
            <span
              className={`sw-rpo-bar ${peakSet.has(idx) ? 'is-peak' : ''}`}
              style={{ height: `${Math.max(10, Math.round((runs / maxVal) * 100))}%` }}
              title={`Over ${idx + 1}: ${runs} runs`}
            />
            <span className="sw-rpo-label">{idx + 1}</span>
          </div>
        ))}
      </div>
      <p className="sr-only">
        {label}: {overs.map((r, i) => `Over ${i + 1}: ${r} runs`).join(', ')}.
      </p>
    </div>
  )
}
