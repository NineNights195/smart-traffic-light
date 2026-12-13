import type { SimulationConfig } from '../types'
import { SectionHeading } from './SectionHeading'

type ConfigurationRow = readonly [keyof SimulationConfig, string, string, string]

const ADAPTIVE_TIMING_ROWS: ConfigurationRow[] = [
  ['min_green', 'MIN_GREEN', 's', 'Base vehicle-green service window'],
  ['max_green', 'MAX_GREEN', 's', 'Hard upper bound for the active green window'],
  ['time_per_vehicle', 'TIME_PER_VEHICLE', 's', 'Service and discharge time per vehicle'],
  ['person_confirm', 'PERSON_CONFIRM', 's', 'Continuous waiting-zone presence required'],
  ['no_person_confirm', 'NO_PERSON_CONFIRM', 's', 'Continuous empty controlled zones required'],
  ['min_ped_walk', 'MIN_PED_WALK', 's', 'Minimum pedestrian walk interval'],
  ['max_ped_walk', 'MAX_PED_WALK', 's', 'Walk timeout when vehicle demand exists'],
]

const FIXED_TIMING_ROWS: ConfigurationRow[] = [
  ['min_green', 'Vehicle green', 's', 'Vehicle-green interval each cycle'],
  ['max_ped_walk', 'Pedestrian green', 's', 'Pedestrian walk interval each cycle'],
  ['time_per_vehicle', 'TIME_PER_VEHICLE', 's', 'Time between simulated vehicle releases'],
]

const SHARED_ROWS: ConfigurationRow[] = [
  ['yellow_duration', 'YELLOW_DURATION', 's', 'Fixed vehicle-yellow interval'],
  ['all_red_to_ped_duration', 'ALL_RED_TO_PED_DURATION', 's', 'Safety buffer before pedestrian walk'],
  ['all_red_to_vehicle_duration', 'ALL_RED_TO_VEHICLE_DURATION', 's', 'Safety buffer before vehicle green'],
  ['crosswalk_distance_m', 'CROSSWALK_DISTANCE_M', 'm', 'Crossing distance used for clearance'],
  ['walking_speed_mps', 'WALKING_SPEED_MPS', 'm/s', 'Assumed pedestrian walking speed'],
  ['pedestrian_clearance_duration', 'PEDESTRIAN_CLEARANCE_DURATION', 's', 'Derived clearance time (distance ÷ speed)'],
  ['flash_interval', 'FLASH_INTERVAL', 's', 'Signal flash interval'],
  ['sensor_max_age', 'SENSOR_MAX_AGE', 's', 'Maximum sensor snapshot age'],
  ['pedestrian_entry_delay', 'PEDESTRIAN_ENTRY_DELAY', 's', 'Delay before a new pedestrian starts crossing'],
  ['sensor_fault_vehicle_light', 'SENSOR_FAULT_VEHICLE_LIGHT', '', 'Vehicle signal during a sensor fault'],
  ['sensor_fault_pedestrian_signal', 'SENSOR_FAULT_PEDESTRIAN_SIGNAL', '', 'Pedestrian signal during a sensor fault'],
  ['freeze_movement_on_sensor_fault', 'FREEZE_MOVEMENT_ON_SENSOR_FAULT', '', 'Freeze simulated entities during a fault'],
]

function formatConfigValue(value: number | string | boolean, unit: string) {
  if (typeof value === 'boolean') return value ? 'Enabled' : 'Disabled'
  return `${value}${unit ? ` ${unit}` : ''}`
}

export function Configuration({ config, fixedTime }: { config: SimulationConfig; fixedTime: boolean }) {
  const timingRows = fixedTime ? FIXED_TIMING_ROWS : ADAPTIVE_TIMING_ROWS
  return (
    <section className="configuration-section" aria-labelledby="configuration-title">
      <SectionHeading
        className="configuration-heading"
        eyebrow="Backend source of truth"
        title="Current simulation configuration"
        titleId="configuration-title"
      >
        <p>Live values from the active TrafficConfig instance.</p>
      </SectionHeading>
      <div className="configuration-table-wrap">
        <table className="configuration-table">
          <thead>
            <tr>
              <th scope="col">Setting</th>
              <th scope="col">Current value</th>
              <th scope="col">Meaning</th>
            </tr>
          </thead>
          <tbody>
            {[...timingRows, ...SHARED_ROWS].map(([key, label, unit, meaning]) => (
              <tr key={key}>
                <th scope="row"><code>{label}</code></th>
                <td>{formatConfigValue(config[key], unit)}</td>
                <td>{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
