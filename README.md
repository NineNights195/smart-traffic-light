# 🚦 Smart Traffic Light

A software-focused, full-stack traffic-light simulation. A Python state machine owns every control decision; the React interface only displays state and sends simulated sensor inputs.

![Smart Traffic Light Demo](assets/demo.gif)

> **Educational prototype only.** This project is not a certified traffic controller and must not be used on public roads. Every timing value and fallback policy below is for demonstration and requires design, hazard analysis, verification, and approval by qualified traffic-safety professionals before any real-world use.

## 🌟 What Makes This System Different

Compared with a basic fixed-time signal or simple simulation, this project:

- **Adapts to vehicle demand** with a bounded green target between 5 and 15 seconds.

![](assets/adaptive-vehicle-demand.gif)

- **Prioritizes pedestrian safety** by tracking waiting zones and holding vehicle red while the crosswalk is occupied.

![](assets/prioritizes-pedestrian.gif)

- **Handles sensor faults** with flashing yellow, frozen movement, and safe recovery.

![](assets/sensor-fault.gif)

- **Makes safety logic explicit** through separate yellow, all-red, walk, and clearance states.

- **Keeps control logic testable** through a Python State Machine and deterministic tests.

## ✨ What the simulation demonstrates

- Two independent vehicle queues that discharge while the vehicle signal is green and the crosswalk is empty.
- A waiting zone that is the only source of pedestrian requests.
- A crosswalk zone that prevents an early end to the walk phase.
- Confirmed presence/absence timers that reject a single noisy detection frame.
- Distance-based pedestrian clearance with flashing `DONT_WALK`.
- A configurable fail-safe simulation policy for missing, unavailable, or stale sensor data.
- Flashing-yellow vehicle and disabled pedestrian signals during `SENSOR_FAULT`, followed by an all-red recovery buffer before vehicle green.

## 🚀 Quick start

Python 3 and pnpm are the only prerequisites. From the repository root, run:

```bash
./run.sh
```

The script automatically:

- Creates and activates `backend/.venv` if it does not exist.
- Installs the backend packages from `backend/requirements.txt`.
- Installs the frontend packages from `frontend/package.json` and `frontend/pnpm-lock.yaml` with a frozen lockfile.
- Starts FastAPI at `http://127.0.0.1:8000` and Vite at `http://127.0.0.1:5173`.

Open `http://127.0.0.1:5173`, and press `Ctrl+C` in the terminal to stop both servers. Dependency installation is safe to run again, so the same command can be used after pulling dependency updates.

Select **Fixed time** or open `http://127.0.0.1:5173/fixed-time` to use the same two-lane crossing on a repeating 76-second schedule. The control desk counts down each phase. Vehicle green lasts 45 seconds and pedestrian green lasts 20 seconds, regardless of traffic demand. The cycle also includes 3 seconds of vehicle yellow, a 1-second all-red buffer before walk, 6 seconds of pedestrian clearance, and a 1-second all-red buffer before vehicle green. Each mode has its own queues, sensor controls, and reset.

Switching modes resets the selected simulation to vehicle green, a pedestrian stop signal, and an empty intersection. During the first adaptive green phase after a reset, the countdown stays at zero and the green target stays at `MIN_GREEN` regardless of the vehicle queue.

The **Instant signal switch** controls work in both modes. **Switch to pedestrian Walk** starts a fresh flashing-yellow interval, then runs the all-red buffer before showing Walk. **Switch to vehicle green** starts a fresh flashing Don’t Walk interval. Vehicles stay stopped until the crosswalk is empty and the all-red buffer completes. Both controls preserve queued vehicles and pedestrians.

## 🏗️ Architecture

```text
React presentation layer
  └── typed /api client + 350 ms polling
        └── FastAPI routes
              └── SimulationService (entities, queues, movement)
                    ├── SimulationSensorAdapter
                    │     └── zone-aware SensorSnapshot
                    └── pure StateMachine (all control decisions)
```

Key backend modules:

- `backend/app/config.py` — one immutable configuration object.
- `backend/app/models.py` — phase, signal, controller-state, and zone-aware sensor models.
- `backend/app/state_machine.py` — framework-independent control domain using externally supplied monotonic time.
- `backend/app/simulation.py` — first sensor adapter, queued entities, movement, and thread-safe orchestration.
- `backend/app/api.py` — request validation and HTTP routes only.

The `SensorAdapter` protocol keeps simulated sensor inputs separate from control decisions. It converts simulation state into `vehicle_queue_by_lane`, `people_waiting_zone`, `people_on_crosswalk`, and `people_outside_zones`; control rules remain in the state machine.

## 🔄 State transitions

### Main signal cycle

```mermaid
flowchart LR
    Green[Vehicle green] --> Yellow[Vehicle yellow] --> RedToWalk[All red before walk]
    RedToWalk --> Walk[Pedestrian walk] --> Clearance[Pedestrian clearance]
    Clearance --> RedToGreen[All red before green] --> Green
```

In adaptive mode, a confirmed pedestrian request starts the switch once the vehicle-green window ends. Vehicle green resumes after pedestrians clear the crosswalk and the final all-red buffer completes.

### Detailed state transitions

```mermaid
stateDiagram-v2
    [*] --> VEHICLE_GREEN
    VEHICLE_GREEN --> VEHICLE_YELLOW: confirmed waiting-zone request and active green target elapsed
    VEHICLE_GREEN --> VEHICLE_FLASHING_YELLOW: manual switch to pedestrians
    VEHICLE_YELLOW --> VEHICLE_FLASHING_YELLOW: manual switch to pedestrians
    VEHICLE_FLASHING_YELLOW --> ALL_RED_TO_PED: YELLOW_DURATION
    VEHICLE_YELLOW --> ALL_RED_TO_PED: YELLOW_DURATION
    ALL_RED_TO_PED --> PED_WALK: all-red buffer complete
    PED_WALK --> PED_CLEARANCE: confirmed clear zones after minimum walk or MAX_PED_WALK when vehicle demand exists
    PED_WALK --> PED_CLEARANCE: manual switch to vehicles
    PED_CLEARANCE --> ALL_RED_TO_VEHICLE: clearance complete and crosswalk empty
    PED_CLEARANCE --> CROSSWALK_OCCUPIED: clearance complete and crosswalk occupied
    VEHICLE_GREEN --> CROSSWALK_OCCUPIED: pedestrian detected on crosswalk
    ALL_RED_TO_VEHICLE --> CROSSWALK_OCCUPIED: pedestrian detected on crosswalk
    CROSSWALK_OCCUPIED --> ALL_RED_TO_VEHICLE: crosswalk clear
    ALL_RED_TO_VEHICLE --> VEHICLE_GREEN: all-red buffer complete and crosswalk empty
    VEHICLE_GREEN --> SENSOR_FAULT: invalid sensor health
    VEHICLE_YELLOW --> SENSOR_FAULT: invalid sensor health
    VEHICLE_FLASHING_YELLOW --> SENSOR_FAULT: invalid sensor health
    ALL_RED_TO_PED --> SENSOR_FAULT: invalid sensor health
    PED_WALK --> SENSOR_FAULT: invalid sensor health
    PED_CLEARANCE --> SENSOR_FAULT: invalid sensor health
    CROSSWALK_OCCUPIED --> SENSOR_FAULT: invalid sensor health
    ALL_RED_TO_VEHICLE --> SENSOR_FAULT: invalid sensor health
    SENSOR_FAULT --> ALL_RED_TO_VEHICLE: fresh valid snapshot and crosswalk empty
    SENSOR_FAULT --> CROSSWALK_OCCUPIED: fresh valid snapshot and crosswalk occupied
```

The pedestrian signal flashes `DONT_WALK` during `PED_CLEARANCE` and `CROSSWALK_OCCUPIED`.

<details>
<summary>Earlier state diagram from September 21, 2026</summary>

This snapshot from commit `ac21c79` shows the controller before manual switching and the dedicated `CROSSWALK_OCCUPIED` state were added.

```mermaid
stateDiagram-v2
    [*] --> VEHICLE_GREEN
    VEHICLE_GREEN --> VEHICLE_YELLOW: confirmed waiting-zone request and active green target elapsed
    VEHICLE_YELLOW --> ALL_RED_TO_PED: YELLOW_DURATION
    ALL_RED_TO_PED --> PED_WALK: all-red buffer complete
    PED_WALK --> PED_CLEARANCE: confirmed clear zones after minimum walk or MAX_PED_WALK when vehicle demand exists
    PED_CLEARANCE --> ALL_RED_TO_VEHICLE: distance-based clearance complete
    ALL_RED_TO_VEHICLE --> VEHICLE_GREEN: all-red buffer complete
    VEHICLE_GREEN --> SENSOR_FAULT: invalid sensor health
    VEHICLE_YELLOW --> SENSOR_FAULT: invalid sensor health
    ALL_RED_TO_PED --> SENSOR_FAULT: invalid sensor health
    PED_WALK --> SENSOR_FAULT: invalid sensor health
    PED_CLEARANCE --> SENSOR_FAULT: invalid sensor health
    ALL_RED_TO_VEHICLE --> SENSOR_FAULT: invalid sensor health
    SENSOR_FAULT --> ALL_RED_TO_VEHICLE: fresh valid snapshot
```

</details>

## 🐍 Run the backend manually

Python 3.14.7 is supported and used for verification.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
uvicorn app.api:app --reload --host 127.0.0.1 --port 8000
```

OpenAPI documentation is available at `http://127.0.0.1:8000/docs`.

`requirements.txt` intentionally contains only the web-simulation dependencies, so the portfolio application runs without computer-vision, machine-learning, or model packages.

## 💻 Run the frontend manually

In a second terminal:

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm run dev
```

Open the URL printed by Vite (normally `http://127.0.0.1:5173`). The Vite proxy forwards the single `/api` base path to FastAPI at `127.0.0.1:8000`.

## 🔌 API

| Method | Endpoint                      | Purpose / example body                                     |
| ------ | ----------------------------- | ---------------------------------------------------------- |
| `GET`  | `/api/health`                 | Service health                                             |
| `GET`  | `/api/state`                  | Current controller, timer, queues, zones, and sensor state |
| `POST` | `/api/simulation/vehicles`    | `{"lane": 1, "count": 1}`                                  |
| `POST` | `/api/simulation/pedestrians` | `{"zone": "waiting_left", "count": 1}`                     |
| `POST` | `/api/simulation/sensor`      | `{"available": false}` or `{"available": true}`            |
| `POST` | `/api/simulation/signals`     | `{"target": "pedestrian"}` or `{"target": "vehicle"}`       |
| `POST` | `/api/simulation/reset`       | Reset controller, queues, people, and sensor               |

The fixed-time simulation uses the same state and control endpoints under `/api/fixed-time`, for example `GET /api/fixed-time/state`.

## ⚙️ Configuration

All values live in `backend/app/config.py` as `TrafficConfig`.

| Setting                       | Default | Meaning                                                                                                   |
| ----------------------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| `MIN_GREEN`                   | 5 s     | Base duration for each fixed vehicle-green service window                                                 |
| `MAX_GREEN`                   | 15 s    | Hard upper bound for the active green window                                                              |
| `TIME_PER_VEHICLE`            | 1 s     | Service time per starting vehicle; also the simulated vehicle discharge interval                          |
| `PERSON_CONFIRM`              | 1.5 s   | Continuous waiting-zone presence required                                                                 |
| `NO_PERSON_CONFIRM`           | 1.5 s   | Continuous empty controlled zones required                                                                |
| `YELLOW_DURATION`             | 3 s     | Fixed vehicle yellow interval                                                                             |
| `ALL_RED_TO_PED_DURATION`     | 1 s     | Buffer before pedestrian walk                                                                             |
| `ALL_RED_TO_VEHICLE_DURATION` | 1 s     | Buffer before vehicle green                                                                               |
| `MIN_PED_WALK`                | 4 s     | Minimum pedestrian walk interval                                                                          |
| `MAX_PED_WALK`                | 30 s    | Ends an occupied walk phase when vehicle demand exists; otherwise walk remains active until a car arrives |
| `CROSSWALK_DISTANCE_M`        | 6 m     | Crossing distance used for clearance                                                                      |
| `WALKING_SPEED_MPS`           | 1.0 m/s | Demonstration walking speed                                                                               |
| `FLASH_INTERVAL`              | 0.5 s   | Vehicle and pedestrian flash cadence                                                                      |
| `SENSOR_MAX_AGE`              | 2 s     | Maximum sensor snapshot age                                                                               |
| `PEDESTRIAN_ENTRY_DELAY`      | 1.5 s   | Waiting-zone delay before a newly added pedestrian enters an active walk phase                            |

Target green is calculated as:

```text
clamp(total_vehicle_queue × TIME_PER_VEHICLE, MIN_GREEN, MAX_GREEN)
```

The initial target is captured when the controller enters `VEHICLE_GREEN`. If more cars arrive, the target grows only enough to serve the remaining queue at the one-second discharge rate. Small and medium arrivals can therefore pass during the active green, while the 15-second `MAX_GREEN` limit is a hard cap that prevents a large or continuous queue from indefinitely delaying a confirmed pedestrian request. The target never shrinks during a green phase.

Pedestrian clearance is independent of pedestrian count:

```text
ceil(CROSSWALK_DISTANCE_M / WALKING_SPEED_MPS)
```

The simulation's configurable sensor-fault fallback is vehicle `FLASHING_YELLOW`, pedestrian `OFF`, and frozen vehicle/pedestrian movement. This is a project policy for demonstrating fault handling, **not a universal or standards-based public-road policy**.

## 🎬 Demo walkthrough

1. Start both servers and open the dashboard.
2. Add several vehicles to each lane. The vehicle-green target starts from the initial queue and can grow for new arrivals, but never beyond `MAX_GREEN`; waiting vehicles leave while green.
3. Add a pedestrian. The backend confirms continuous waiting-zone presence, then waits for the active green target to finish before changing the signal.
4. Watch the exact sequence `VEHICLE_YELLOW → ALL_RED_TO_PED → PED_WALK`.
5. Observe the person move from the waiting zone to the crosswalk. The backend eventually enters `PED_CLEARANCE`, where the pedestrian signal flashes `DONT_WALK` for the distance-based duration.
6. Select **Simulate fault**. Both signals use the fallback and all movement freezes.
7. Select **Restore sensor**. The controller enters `ALL_RED_TO_VEHICLE` before returning to green.
8. Select **Reset simulation** to clear every entity and restore the initial state.

## ✅ Verification

Run the deterministic backend tests:

```bash
cd backend
python -m pytest -q
```

Run frontend checks:

```bash
cd frontend
pnpm run lint
pnpm run build
```

The unit tests inject time rather than sleeping. They cover confirmation timing, zone semantics, mandatory yellow/all-red phases, distance-based clearance, bounded green calculation, stale/unavailable sensors, safe recovery, entity movement, and reset.

## 📌 Scope

This milestone intentionally does not connect GPIO, a Raspberry Pi, IoT services, or physical signals. Camera/YOLO and hardware experiments remain available only as historical work in the `competition/regional-2025` and `competition/national-2025` branches; the software-focused edition does not merge or modify those branches.

## 📄 License

See [LICENSE](LICENSE).
