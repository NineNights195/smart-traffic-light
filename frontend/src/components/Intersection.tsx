import type { SimulationState } from '../types'
import { EntityStack } from './EntityStack'
import { SectionHeading } from './SectionHeading'

function VehicleSignal({ state }: { state: SimulationState }) {
  return (
    <div className="vehicle-signal" aria-label={`Vehicle light ${state.vehicle_light}`}>
      {(['RED', 'YELLOW', 'GREEN'] as const).map((light) => (
        <span
          key={light}
          className={`bulb ${light.toLowerCase()} ${
            state.vehicle_light === light
            || (state.vehicle_light === 'FLASHING_YELLOW'
              && light === 'YELLOW'
              && state.flash_on)
              ? 'active'
              : ''
          }`}
        />
      ))}
    </div>
  )
}

function PedestrianLight({ state }: { state: SimulationState }) {
  const stopIlluminated =
    state.pedestrian_signal === 'DONT_WALK'
    || (state.pedestrian_signal === 'FLASHING_DONT_WALK' && state.flash_on)
  return (
    <div className="pedestrian-light" aria-label={`Pedestrian signal ${state.pedestrian_signal}`}>
      <span className={`ped-icon stop ${stopIlluminated ? 'active' : ''}`}>✋</span>
      <span className={`ped-icon walk ${state.pedestrian_signal === 'WALK' ? 'active' : ''}`}>●</span>
    </div>
  )
}

function Lane({ number, count }: { number: 1 | 2; count: number }) {
  return (
    <div className={`lane ${number === 1 ? 'lane-one' : 'lane-two'}`}>
      <span className="lane-label">LANE {number}</span>
      <EntityStack count={count} kind="car" />
      <span className="direction">→</span>
    </div>
  )
}

export function Intersection({ state }: { state: SimulationState }) {
  return (
    <section className="intersection-card" aria-label="Intersection simulation">
      <SectionHeading className="scene-heading" eyebrow="Live intersection" title="Two-lane crossing">
        <span className={`live-pill ${state.sensor_available ? '' : 'fault'}`}>
          <i /> {state.sensor_available ? 'Sensor live' : 'Movement frozen'}
        </span>
      </SectionHeading>

      <div className={`intersection ${state.phase === 'SENSOR_FAULT' ? 'frozen' : ''}`}>
        <div className="waiting-zone">
          <span className="zone-label">Waiting zone</span>
          <EntityStack count={state.people_waiting_zone} kind="person" />
        </div>

        <div className="signal-cluster">
          <VehicleSignal state={state} />
          <PedestrianLight state={state} />
        </div>

        <div className="road">
          <Lane number={1} count={state.vehicle_queue_by_lane['1']} />
          <div className="center-line" />
          <Lane number={2} count={state.vehicle_queue_by_lane['2']} />
          <div className="crosswalk" aria-label="Crosswalk">
            {Array.from({ length: 7 }, (_, index) => <i key={index} />)}
            <div className="crosswalk-people">
              <EntityStack count={state.people_on_crosswalk} kind="person" limit={10} />
            </div>
          </div>
          <div className="stop-line" />
        </div>
      </div>
    </section>
  )
}
