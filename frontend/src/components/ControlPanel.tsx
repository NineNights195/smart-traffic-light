import type { ReactNode } from 'react'
import { formatSeconds } from '../formatSeconds'
import type { Phase, SignalTarget } from '../types'
import { SectionHeading } from './SectionHeading'

interface ControlGroupProps {
  label: string
  className?: string
  children: ReactNode
}

function ControlGroup({ label, className, children }: ControlGroupProps) {
  return (
    <div className={className ? `control-group ${className}` : 'control-group'}>
      <span className="control-label">{label}</span>
      {children}
    </div>
  )
}

interface ControlButtonProps {
  label: string
  detail: string
  icon: string
  className?: string
  disabled: boolean
  onClick: () => void
}

function ControlButton({ label, detail, icon, className, disabled, onClick }: ControlButtonProps) {
  return (
    <button disabled={disabled} type="button" className={className} onClick={onClick}>
      <span>{label}</span><b>{detail}</b><i aria-hidden="true">{icon}</i>
    </button>
  )
}

interface ControlPanelProps {
  phase: Phase
  timeRemaining: number | null
  sensorAvailable: boolean
  pending: boolean
  onSwitchSignals: (target: SignalTarget) => void
  onAddVehicle: (lane: 1 | 2) => void
  onAddPedestrian: () => void
  onSensorChange: (available: boolean) => void
  onReset: () => void
}

export function ControlPanel({
  phase,
  timeRemaining,
  sensorAvailable,
  pending,
  onSwitchSignals,
  onAddVehicle,
  onAddPedestrian,
  onSensorChange,
  onReset,
}: ControlPanelProps) {
  const canSwitchToPedestrians = phase === 'VEHICLE_GREEN' || phase === 'VEHICLE_YELLOW'

  return (
    <aside className="control-panel">
      <SectionHeading className="panel-heading" eyebrow="Simulation input" title="Control desk">
        <span className="timer" role="timer" aria-label="Time remaining in current phase">
          {formatSeconds(timeRemaining)}
        </span>
      </SectionHeading>

      <ControlGroup label="Instant signal switch">
        <ControlButton
          label="Flash vehicle yellow"
          detail="Switch to pedestrian Walk"
          icon="→"
          className="ped-button"
          disabled={pending || !canSwitchToPedestrians}
          onClick={() => onSwitchSignals('pedestrian')}
        />
        <ControlButton
          label="Flash pedestrian Don’t Walk"
          detail="Switch to vehicle green"
          icon="→"
          disabled={pending || phase !== 'PED_WALK'}
          onClick={() => onSwitchSignals('vehicle')}
        />
      </ControlGroup>

      <ControlGroup label="Vehicle queues">
        {([1, 2] as const).map((lane) => (
          <ControlButton
            key={lane}
            label="Add vehicle"
            detail={`Lane ${lane}`}
            icon="＋"
            disabled={pending}
            onClick={() => onAddVehicle(lane)}
          />
        ))}
      </ControlGroup>

      <ControlGroup label="Pedestrian demand">
        <ControlButton
          label="Add pedestrian"
          detail="Waiting zone"
          icon="＋"
          className="ped-button"
          disabled={pending}
          onClick={onAddPedestrian}
        />
      </ControlGroup>

      <ControlGroup label="Safety testing" className="safety-controls">
        <ControlButton
          label={sensorAvailable ? 'Simulate fault' : 'Restore sensor'}
          detail={sensorAvailable ? 'Disable snapshots' : 'Resume snapshots'}
          icon={sensorAvailable ? '!' : '↻'}
          className={sensorAvailable ? 'danger-button' : 'restore-button'}
          disabled={pending}
          onClick={() => onSensorChange(!sensorAvailable)}
        />
        <button disabled={pending} type="button" className="reset-button" onClick={onReset}>
          Reset simulation
        </button>
      </ControlGroup>
    </aside>
  )
}
