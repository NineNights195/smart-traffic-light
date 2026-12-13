import { useCallback, useEffect, useState } from 'react'
import { simulationApi } from './api'
import { Configuration } from './components/Configuration'
import { ControlPanel } from './components/ControlPanel'
import { Intersection } from './components/Intersection'
import { Telemetry } from './components/Telemetry'
import type { SimulationState } from './types'
import './App.css'

const POLL_INTERVAL_MS = 350

function App() {
  const [state, setState] = useState<SimulationState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const nextState = await simulationApi.state(signal)
      setState(nextState)
      setError(null)
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') return
      setError(caught instanceof Error ? caught.message : 'Backend unavailable')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const initialPoll = window.setTimeout(
      () => void refresh(controller.signal),
      0,
    )
    const interval = window.setInterval(() => void refresh(controller.signal), POLL_INTERVAL_MS)
    return () => {
      window.clearTimeout(initialPoll)
      window.clearInterval(interval)
      controller.abort()
    }
  }, [refresh])

  const runAction = async (action: () => Promise<SimulationState>) => {
    setPending(true)
    try {
      setState(await action())
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Action failed')
    } finally {
      setPending(false)
    }
  }

  if (!state) {
    return (
      <main className="loading-screen">
        <div className="loading-mark">STL</div>
        <h1>Connecting to simulation…</h1>
        <p>{error ?? 'Waiting for the FastAPI backend on port 8000.'}</p>
        <button type="button" onClick={() => void refresh()}>Retry connection</button>
      </main>
    )
  }

  return (
    <main className="app-shell">
      <title>Smart Traffic Light Simulation</title>
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true"><i /><i /><i /></div>
        <div>
          <span className="eyebrow">Educational control lab</span>
          <h1>Smart Traffic Light</h1>
        </div>
        <div className="phase-block">
          <span>Current phase</span>
          <strong>{state.phase.replaceAll('_', ' ')}</strong>
        </div>
      </header>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {state.phase === 'SENSOR_FAULT' && (
        <div className="fault-banner" role="alert">
          <strong>Sensor fault safety fallback active</strong>
          <span>All movement is frozen. Vehicle FLASHING YELLOW · Pedestrian OFF</span>
        </div>
      )}

      <div className="dashboard-grid">
        <Intersection state={state} />

        <ControlPanel
          timeRemaining={state.time_remaining}
          sensorAvailable={state.sensor_available}
          pending={pending}
          onAddVehicle={(lane) => void runAction(() => simulationApi.addVehicles(lane))}
          onAddPedestrian={() => void runAction(() => simulationApi.addPedestrians())}
          onSensorChange={(available) => void runAction(() => simulationApi.setSensor(available))}
          onReset={() => void runAction(simulationApi.reset)}
        />
      </div>

      <Telemetry state={state} />
      <Configuration config={state.config} />

      <footer>
        <span>Software simulation · no hardware control</span>
        <span>Portfolio prototype / not for public-road deployment</span>
      </footer>
    </main>
  )
}

export default App
