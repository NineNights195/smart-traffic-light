# Smart Traffic Light National

A Raspberry Pi prototype for an adaptive pedestrian crossing. The controller uses two Picamera2 feeds and YOLOv8 detections to choose signal phases. It shows annotated video and signal status in an OpenCV window and records five-minute detection totals in SQLite. GPIO outputs drive the signal LEDs and a TM1637 countdown display.

## State diagram

The diagram follows [`StateMachine.step(vehicle_count, person_count, now)`](backend/app/state_machine.py). Its labels refer to the inputs received by the state machine.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> VEHICLE

    VEHICLE: VEHICLE (green / stop)
    YELLOW: YELLOW (yellow / stop)
    PERSON: PERSON (red / walk)

    VEHICLE --> VEHICLE: Vehicles only / hide countdown
    VEHICLE --> VEHICLE: No detections and timer expires / reset timer
    VEHICLE --> YELLOW: Timer expires and pedestrians are detected
    YELLOW --> PERSON: 3-second timer expires
    PERSON --> PERSON: Pedestrians only / hide countdown
    PERSON --> VEHICLE: Timer expires outside the pedestrians-only hold
```

| Count used for the phase | Vehicle green | Pedestrian walk |
| ------------------------ | ------------: | --------------: |
| 0                        |           0 s |             0 s |
| 1–3                      |           7 s |             8 s |
| 4–6                      |           9 s |            10 s |
| 7+                       |          11 s |            12 s |

The yellow phase always leads to `PERSON`, even if the pedestrian count drops to zero during yellow. When `step()` changes state, its returned `state` and countdown update immediately. The signal colors update on the next call.

The detection pipeline currently has two count-order inconsistencies. The detector increments `vehicles` for YOLO class 0 (person) and `persons` for class 2 (car). The main loop then passes `persons, vehicles` to a state machine that expects `vehicle_count, person_count`. Those reversals cancel out for the controller inputs, while the SQLite `humans` and `vehicles` columns receive the reversed counts.

## Run on a Raspberry Pi

1. Use a Python environment with access to Picamera2 and connect two supported cameras. Check the camera indices in [`backend/app/config.py`](backend/app/config.py).
2. Install the dependencies with `python3 -m pip install -r requirements.txt`. GPIO mode also requires the `tm1637` Python module.
3. Put the YOLOv8n weights at `backend/models/yolov8n.pt`. For GPIO mode, check the pin assignments in the configuration. Set `SIMULATION = True` to run with the OpenCV display and GPIO disabled. Both modes use the cameras and model.
4. From the repository root, run:

   ```sh
   python3 backend/app/main.py
   ```

   Press `q` in the OpenCV window to exit. The controller creates its database at `backend/data/traffic.db`.

## Repository layout

| Path                                   | Purpose                                                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [`backend/app/`](backend/app/)         | Controller, detector, configuration, and state machine                                                                                  |
| [`backend/test/`](backend/test/)       | Standalone camera, detection, GPIO, and display checks                                                                                  |
| [`frontend/public/`](frontend/public/) | Dashboard prototype that expects count and camera API endpoints on port 8000. The controller currently runs as a standalone OpenCV app. |

---

> **This README.md created after the competition**
