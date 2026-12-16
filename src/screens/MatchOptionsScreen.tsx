import { useState } from 'react'
import {
  Card,
  Chip,
  ChipRow,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SelectField,
  Stepper,
  TextField,
  Toggle,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import type { MatchRules, Screen } from '../types/match'

export interface MatchOptionsScreenProps {
  teamOne: string
  teamTwo: string
  overs: string
  teamSize: string
  lastManBatting: boolean
  matchRules: MatchRules
  venue: string
  competition: string
  message: string
  setOvers: (value: string) => void
  setTeamSize: (value: string) => void
  setLastManBatting: (value: boolean) => void
  setMatchRules: (value: MatchRules | ((prev: MatchRules) => MatchRules)) => void
  setVenue: (value: string) => void
  setCompetition: (value: string) => void
  startMatch: () => void
  setScreen: (screen: Screen) => void
}

const OVER_PRESETS = ['5', '8', '10', '15', '20'] as const

export function MatchOptionsScreen(props: MatchOptionsScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const [advanced, setAdvanced] = useState(Boolean(props.venue || props.competition))
  const playersCount = Number(props.teamSize) || 11
  const oversCount = Number(props.overs) || 10

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader
        title="Match settings"
        onBack={() => props.setScreen('setup')}
        right={
          <span className="sw-status-chip">
            {props.teamOne || 'Host'} v {props.teamTwo || 'Visitor'}
          </span>
        }
      />

      <Card style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <strong style={{ fontSize: '15px', display: 'block' }}>Players per team</strong>
          <span className="sw-caption">Squad size for each side</span>
        </div>
        <Stepper
          value={playersCount}
          min={2}
          max={25}
          label="Players per team"
          onChange={(n) => props.setTeamSize(String(n))}
        />
      </Card>

      <Card className="sw-stack" style={{ gap: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '15px' }}>Overs</strong>
          <Stepper
            value={oversCount}
            min={1}
            max={50}
            label="Overs"
            onChange={(n) => props.setOvers(String(n))}
          />
        </div>
        <ChipRow ariaLabel="Quick over presets">
          {OVER_PRESETS.map((ov) => (
            <Chip
              key={ov}
              active={String(oversCount) === ov}
              onClick={() => props.setOvers(ov)}
            >
              {ov} ov
            </Chip>
          ))}
        </ChipRow>
      </Card>

      <Card className="sw-stack" style={{ gap: '14px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
          MATCH RULES
        </span>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <strong style={{ fontSize: '14px', display: 'block' }}>Last man batting</strong>
            <span className="sw-caption">Allow final batter to continue solo</span>
          </div>
          <Toggle
            checked={props.lastManBatting}
            ariaLabel="Last man batting"
            onChange={props.setLastManBatting}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <strong style={{ fontSize: '14px', display: 'block' }}>Re-ball on Wide</strong>
            <span className="sw-caption">Off = wide counts as a legal ball</span>
          </div>
          <Toggle
            checked={props.matchRules.reballWide}
            ariaLabel="Re-ball on Wide"
            onChange={(checked) =>
              props.setMatchRules((prev) => ({ ...prev, reballWide: checked }))
            }
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <strong style={{ fontSize: '14px', display: 'block' }}>Re-ball on No-Ball</strong>
            <span className="sw-caption">Off = no-ball counts toward 6-ball over</span>
          </div>
          <Toggle
            checked={props.matchRules.reballNoBall}
            ariaLabel="Re-ball on No-Ball"
            onChange={(checked) =>
              props.setMatchRules((prev) => ({ ...prev, reballNoBall: checked }))
            }
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <strong style={{ fontSize: '14px', display: 'block' }}>Free hit on No-Ball</strong>
            <span className="sw-caption">Next delivery cannot dismiss batter</span>
          </div>
          <Toggle
            checked={props.matchRules.freeHitEnabled}
            ariaLabel="Free hit on No-Ball"
            onChange={(checked) =>
              props.setMatchRules((prev) => ({ ...prev, freeHitEnabled: checked }))
            }
          />
        </div>

        <SelectField
          label="Max overs per bowler"
          value={String(props.matchRules.maxOversPerBowler)}
          onChange={(e) =>
            props.setMatchRules((prev) => ({
              ...prev,
              maxOversPerBowler: Number(e.target.value) || 0,
            }))
          }
        >
          <option value="0">Unlimited</option>
          <option value="1">1 over max</option>
          <option value="2">2 overs max</option>
          <option value="3">3 overs max</option>
          <option value="4">4 overs max</option>
        </SelectField>
      </Card>

      <PrimaryButton
        variant="ghost"
        size="small"
        onClick={() => setAdvanced((prev) => !prev)}
      >
        {advanced ? 'Hide venue & competition' : 'Add venue & competition'}
      </PrimaryButton>

      {advanced && (
        <Card className="sw-stack" style={{ gap: '10px' }}>
          <TextField
            label="Match venue (optional)"
            placeholder="e.g. Chinnaswamy Turf"
            value={props.venue}
            onChange={(e) => props.setVenue(e.target.value)}
          />
          <TextField
            label="Competition (optional)"
            placeholder="e.g. Sunday Premier League"
            value={props.competition}
            onChange={(e) => props.setCompetition(e.target.value)}
          />
        </Card>
      )}

      {props.message && (
        <p style={{ color: 'var(--surface-accent)', fontSize: '13px', fontWeight: 600, margin: 0 }}>
          {props.message}
        </p>
      )}

      <PrimaryButton variant="primary" onClick={props.startMatch}>
        Build squads
      </PrimaryButton>
    </ScreenShell>
  )
}

export default MatchOptionsScreen
