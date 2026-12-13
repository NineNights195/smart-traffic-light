import { formatSeconds } from '../formatSeconds'
import type { SimulationState } from '../types'
import { SectionHeading } from './SectionHeading'

function Metric({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  )
}

export function Telemetry({ state }: { state: SimulationState }) {
  return (
    <section className="telemetry-section">
      <SectionHeading className="telemetry-heading" eyebrow="Backend source of truth" title="Live telemetry">
        <p>{state.transition_reason}</p>
      </SectionHeading>
      <div className="metrics-grid">
        <Metric label="Vehicle light" value={state.vehicle_light} />
        <Metric label="Pedestrian signal" value={state.pedestrian_signal.replaceAll('_', ' ')} />
        <Metric label="Lane 1 queue" value={state.vehicle_queue_by_lane['1']} />
        <Metric label="Lane 2 queue" value={state.vehicle_queue_by_lane['2']} />
        <Metric label="Total queue" value={state.total_vehicle_queue} />
        <Metric label="Waiting zone" value={state.people_waiting_zone} />
        <Metric label="On crosswalk" value={state.people_on_crosswalk} />
        <Metric label="Clearance duration" value={`${state.pedestrian_clearance_duration}s`} note="distance ÷ walking speed" />
        <Metric label="Sensor status" value={state.sensor_status} />
        <Metric label="Sensor age" value={formatSeconds(state.sensor_age)} />
      </div>
    </section>
  )
}
