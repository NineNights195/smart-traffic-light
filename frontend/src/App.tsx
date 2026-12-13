import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { fixedTimeApi, simulationApi } from './api'
import { Configuration } from './components/Configuration'
import { ControlPanel } from './components/ControlPanel'
import { Intersection } from './components/Intersection'
import { Telemetry } from './components/Telemetry'
import type { SimulationState } from './types'
import './App.css'

const POLL_INTERVAL_MS = 350
const FIXED_TIME_PATH = '/fixed-time'

interface SimulationNavigationProps {
  fixedTime: boolean
  onNavigate: (fixedTime: boolean) => void
}

function SimulationNavigation({ fixedTime, onNavigate }: SimulationNavigationProps) {
  const navigate = (event: MouseEvent<HTMLAnchorElement>, destination: boolean) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (destination !== fixedTime) onNavigate(destination)
  }

  return (
    <nav className="simulation-nav" aria-label="Simulation mode">
      <a href="/" aria-current={fixedTime ? undefined : 'page'} onClick={(event) => navigate(event, false)}>
        Adaptive
      </a>
      <a href={FIXED_TIME_PATH} aria-current={fixedTime ? 'page' : undefined} onClick={(event) => navigate(event, true)}>
        Fixed time
      </a>
    </nav>
  )
}

function isFixedTimePath() {
  return window.location.pathname.replace(/\/$/, '') === FIXED_TIME_PATH
}

function App() {
  const [page, setPage] = useState(() => ({ fixedTime: isFixedTimePath(), revision: 0 }))

  const switchMode = useCallback((fixedTime: boolean) => {
    setPage((current) => current.fixedTime === fixedTime
      ? current
      : { fixedTime, revision: current.revision + 1 })
  }, [])

  useEffect(() => {
    const restoreMode = () => switchMode(isFixedTimePath())
    window.addEventListener('popstate', restoreMode)
    return () => window.removeEventListener('popstate', restoreMode)
  }, [switchMode])

  const navigate = (fixedTime: boolean) => {
    window.history.pushState(null, '', fixedTime ? FIXED_TIME_PATH : '/')
    switchMode(fixedTime)
  }

  return (
    <SimulationPage
      key={page.revision}
      fixedTime={page.fixedTime}
      resetOnEntry={page.revision > 0}
      onNavigate={navigate}
    />
  )
}

interface SimulationPageProps extends SimulationNavigationProps {
  resetOnEntry: boolean
}

function SimulationPage({ fixedTime, resetOnEntry, onNavigate }: SimulationPageProps) {
  const api = fixedTime ? fixedTimeApi : simulationApi
  const title = fixedTime ? 'Fixed-Time Traffic Light' : 'Smart Traffic Light'
  const [state, setState] = useState<SimulationState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [connectionAttempt, setConnectionAttempt] = useState(0)
  const needsReset = useRef(resetOnEntry)
  const actionRevision = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const poll = async () => {
      const revision = actionRevision.current
      try {
        const nextState = needsReset.current ? await api.reset(signal) : await api.state(signal)
        if (signal.aborted) return
        needsReset.current = false
        if (revision === actionRevision.current) {
          setState(nextState)
          setError(null)
        }
      } catch (caught) {
        if (signal.aborted) return
        if (revision === actionRevision.current) {
          setError(caught instanceof Error ? caught.message : 'Backend unavailable')
        }
      }
      timeout = window.setTimeout(() => void poll(), POLL_INTERVAL_MS)
    }

    let timeout = window.setTimeout(() => void poll(), 0)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [api, connectionAttempt])

  const runAction = async (action: () => Promise<SimulationState>) => {
    setPending(true)
    try {
      setState(await action())
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Action failed')
    } finally {
      actionRevision.current += 1
      setPending(false)
    }
  }

  if (!state) {
    return (
      <main className="loading-screen">
        <title>{`${title} Simulation`}</title>
        <div className="loading-mark">STL</div>
        <h1>Connecting to simulation…</h1>
        <p>{error ?? 'Waiting for the FastAPI backend on port 8000.'}</p>
        <button type="button" onClick={() => setConnectionAttempt((attempt) => attempt + 1)}>
          Retry connection
        </button>
        <SimulationNavigation fixedTime={fixedTime} onNavigate={onNavigate} />
      </main>
    )
  }

  return (
    <main className="app-shell">
      <title>{`${title} Simulation`}</title>
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true"><i /><i /><i /></div>
        <div>
          <span className="eyebrow">Educational control lab</span>
          <h1>{title}</h1>
        </div>
        <div className="phase-block">
          <span>Current phase</span>
          <strong>{state.phase.replaceAll('_', ' ')}</strong>
        </div>
      </header>
      <SimulationNavigation fixedTime={fixedTime} onNavigate={onNavigate} />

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
          phase={state.phase}
          timeRemaining={state.time_remaining}
          sensorAvailable={state.sensor_available}
          pending={pending}
          onSwitchSignals={(target) => void runAction(() => api.switchSignals(target))}
          onAddVehicle={(lane) => void runAction(() => api.addVehicles(lane))}
          onAddPedestrian={() => void runAction(() => api.addPedestrians())}
          onSensorChange={(available) => void runAction(() => api.setSensor(available))}
          onReset={() => void runAction(api.reset)}
        />
      </div>

      <Telemetry state={state} />
      <Configuration config={state.config} fixedTime={fixedTime} />

      <footer>
        <span>Software simulation · no hardware control</span>
        <span>Portfolio prototype / not for public-road deployment</span>
      </footer>
    </main>
  )
}

export default App
