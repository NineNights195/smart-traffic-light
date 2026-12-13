import type { SignalTarget, SimulationState } from './types'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })

  if (!response.ok) {
    throw new Error(`API request failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

function createSimulationApi(basePath: string) {
  return {
    state: (signal?: AbortSignal) =>
      request<SimulationState>(`${basePath}/state`, { signal }),
    addVehicles: (lane: 1 | 2, count = 1) =>
      request<SimulationState>(`${basePath}/simulation/vehicles`, {
        method: 'POST',
        body: JSON.stringify({ lane, count }),
      }),
    addPedestrians: (count = 1) =>
      request<SimulationState>(`${basePath}/simulation/pedestrians`, {
        method: 'POST',
        body: JSON.stringify({ zone: 'waiting_left', count }),
      }),
    setSensor: (available: boolean) =>
      request<SimulationState>(`${basePath}/simulation/sensor`, {
        method: 'POST',
        body: JSON.stringify({ available }),
      }),
    switchSignals: (target: SignalTarget) =>
      request<SimulationState>(`${basePath}/simulation/signals`, {
        method: 'POST',
        body: JSON.stringify({ target }),
      }),
    reset: (signal?: AbortSignal) =>
      request<SimulationState>(`${basePath}/simulation/reset`, { method: 'POST', signal }),
  }
}

export const simulationApi = createSimulationApi('/api')
export const fixedTimeApi = createSimulationApi('/api/fixed-time')

