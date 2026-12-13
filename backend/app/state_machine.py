from __future__ import annotations

from .config import DEFAULT_CONFIG, TrafficConfig
from .models import (
    ControllerState,
    PedestrianSignal,
    Phase,
    SensorSnapshot,
    SignalTarget,
    VehicleLight,
)


TIMED_TRANSITIONS = {
    Phase.VEHICLE_GREEN: (
        Phase.VEHICLE_YELLOW, "Fixed vehicle-green interval completed",
    ),
    Phase.VEHICLE_YELLOW: (
        Phase.ALL_RED_TO_PED, "Vehicle yellow interval completed",
    ),
    Phase.VEHICLE_FLASHING_YELLOW: (
        Phase.ALL_RED_TO_PED, "Flashing vehicle yellow interval completed",
    ),
    Phase.ALL_RED_TO_PED: (
        Phase.PED_WALK, "All-red pedestrian buffer completed",
    ),
    Phase.PED_WALK: (
        Phase.PED_CLEARANCE, "Fixed pedestrian walk interval completed",
    ),
    Phase.PED_CLEARANCE: (
        Phase.ALL_RED_TO_VEHICLE, "Distance-based pedestrian clearance completed",
    ),
    Phase.ALL_RED_TO_VEHICLE: (
        Phase.VEHICLE_GREEN, "All-red vehicle buffer completed",
    ),
}


class StateMachine:
    """Pure traffic-control domain logic with an injected monotonic clock value."""

    def __init__(
        self,
        *,
        now: float,
        config: TrafficConfig = DEFAULT_CONFIG,
    ) -> None:
        self.config = config
        self.phase = Phase.VEHICLE_GREEN
        self.phase_started_at = now
        self.target_green_duration = config.min_green
        self.person_detect_started_at: float | None = None
        self.no_person_started_at: float | None = None
        self.ped_walk_waiting_for_vehicle = False
        self.in_adaptive_reset_green = False
        self.transition_reason = "Controller initialized with vehicle green"

    def reset(self, *, now: float) -> None:
        self.phase = Phase.VEHICLE_GREEN
        self.phase_started_at = now
        self.target_green_duration = self.config.min_green
        self.person_detect_started_at = None
        self.no_person_started_at = None
        self.ped_walk_waiting_for_vehicle = False
        self.in_adaptive_reset_green = not self.config.fixed_time
        self.transition_reason = "Simulation reset"

    def calculate_target_green(self, *, total_vehicle_queue: int) -> float:
        if self.config.fixed_time:
            return self.config.min_green
        requested = total_vehicle_queue * self.config.time_per_vehicle
        return min(self.config.max_green, max(self.config.min_green, requested))

    def switch_signals(
        self,
        *,
        target: SignalTarget,
        snapshot: SensorSnapshot | None,
        now: float,
    ) -> None:
        if self._sensor_error(snapshot=snapshot, now=now) is not None:
            return

        if target is SignalTarget.PEDESTRIAN and self.phase in {
            Phase.VEHICLE_GREEN, Phase.VEHICLE_YELLOW,
        }:
            self._transition(
                to=Phase.VEHICLE_FLASHING_YELLOW,
                now=now,
                reason="Manual switch requested pedestrian walk",
            )
        elif target is SignalTarget.VEHICLE and self.phase is Phase.PED_WALK:
            self._transition(
                to=Phase.PED_CLEARANCE,
                now=now,
                reason="Manual switch requested vehicle green",
            )

    def update(
        self,
        *,
        snapshot: SensorSnapshot | None,
        now: float,
    ) -> ControllerState:
        sensor_error = self._sensor_error(snapshot=snapshot, now=now)
        if sensor_error is not None:
            if self.phase is not Phase.SENSOR_FAULT:
                self._transition(
                    to=Phase.SENSOR_FAULT,
                    now=now,
                    reason=sensor_error,
                )
            else:
                self.transition_reason = sensor_error
            return self.current_state(snapshot=snapshot, now=now)

        assert snapshot is not None
        if snapshot.people_on_crosswalk > 0 and self.phase in {
            Phase.VEHICLE_GREEN, Phase.ALL_RED_TO_VEHICLE, Phase.SENSOR_FAULT,
        }:
            self._hold_for_crosswalk(now=now)
        elif self.phase is Phase.SENSOR_FAULT:
            self._transition(
                to=Phase.ALL_RED_TO_VEHICLE,
                now=now,
                reason="Sensor recovered; enforcing all-red safety buffer",
            )
        elif self.phase is Phase.CROSSWALK_OCCUPIED:
            if snapshot.people_on_crosswalk == 0:
                self._transition(
                    to=Phase.ALL_RED_TO_VEHICLE,
                    now=now,
                    reason="Crosswalk clear; enforcing all-red safety buffer",
                )

        elif self.config.fixed_time:
            self._advance_fixed_cycle(snapshot=snapshot, now=now)

        elif self.phase is Phase.VEHICLE_GREEN:
            elapsed = now - self.phase_started_at
            if not self.in_adaptive_reset_green:
                queue_clearance_target = min(
                    self.config.max_green,
                    elapsed
                    + snapshot.total_vehicle_queue * self.config.time_per_vehicle,
                )
                self.target_green_duration = max(
                    self.target_green_duration,
                    queue_clearance_target,
                )

            if snapshot.people_waiting_zone > 0:
                if self.person_detect_started_at is None:
                    self.person_detect_started_at = now
                confirmed = (
                    now - self.person_detect_started_at
                    >= self.config.person_confirm
                )
                green_window_complete = elapsed >= self.target_green_duration
                if confirmed and green_window_complete:
                    self._transition(
                        to=Phase.VEHICLE_YELLOW,
                        now=now,
                        reason=(
                            "Vehicle-green service window completed for "
                            "confirmed pedestrian request"
                        ),
                    )
            else:
                self.person_detect_started_at = None

        elif self.phase is Phase.PED_WALK:
            elapsed = now - self.phase_started_at
            if elapsed >= self.config.max_ped_walk:
                pedestrians_present = (
                    snapshot.people_waiting_zone > 0
                    or snapshot.people_on_crosswalk > 0
                )
                vehicles_present = snapshot.total_vehicle_queue > 0
                if self.ped_walk_waiting_for_vehicle:
                    if vehicles_present:
                        self._transition(
                            to=Phase.PED_CLEARANCE,
                            now=now,
                            reason=(
                                "Vehicle detected after extended pedestrian "
                                "walk"
                            ),
                        )
                elif pedestrians_present and not vehicles_present:
                    self.ped_walk_waiting_for_vehicle = True
                    self.transition_reason = (
                        "Pedestrian walk extended until a vehicle is detected"
                    )
                else:
                    self._transition(
                        to=Phase.PED_CLEARANCE,
                        now=now,
                        reason="Maximum pedestrian walk guard reached",
                    )
            elif elapsed >= self.config.min_ped_walk:
                nobody_in_controlled_zones = (
                    snapshot.people_waiting_zone == 0
                    and snapshot.people_on_crosswalk == 0
                )
                if nobody_in_controlled_zones:
                    if self.no_person_started_at is None:
                        self.no_person_started_at = now
                    elif (
                        now - self.no_person_started_at
                        >= self.config.no_person_confirm
                    ):
                        self._transition(
                            to=Phase.PED_CLEARANCE,
                            now=now,
                            reason="Controlled pedestrian zones remained clear",
                        )
                else:
                    self.no_person_started_at = None

        elif now - self.phase_started_at >= self._phase_durations()[self.phase]:
            self._finish_timed_phase(snapshot=snapshot, now=now)

        return self.current_state(snapshot=snapshot, now=now)

    def _advance_fixed_cycle(self, *, snapshot: SensorSnapshot, now: float) -> None:
        durations = self._phase_durations()
        cycle_duration = sum(
            duration for phase, duration in durations.items()
            if phase is not Phase.VEHICLE_FLASHING_YELLOW
        )
        while (phase_end := self.phase_started_at + durations[self.phase]) <= now:
            # Anchor the next phase at the deadline so polling delays cannot
            # extend the signal or accumulate across cycles.
            self._finish_timed_phase(snapshot=snapshot, now=phase_end)
            if self.phase is Phase.CROSSWALK_OCCUPIED:
                return
            if self.phase is Phase.VEHICLE_GREEN:
                complete_cycles = (now - self.phase_started_at) // cycle_duration
                self.phase_started_at += complete_cycles * cycle_duration

    def _finish_timed_phase(self, *, snapshot: SensorSnapshot, now: float) -> None:
        next_phase, reason = TIMED_TRANSITIONS[self.phase]
        if snapshot.people_on_crosswalk > 0 and next_phase in {
            Phase.ALL_RED_TO_VEHICLE, Phase.VEHICLE_GREEN,
        }:
            self._hold_for_crosswalk(now=now)
        else:
            self._transition(to=next_phase, now=now, reason=reason, snapshot=snapshot)

    def _hold_for_crosswalk(self, *, now: float) -> None:
        self._transition(
            to=Phase.CROSSWALK_OCCUPIED,
            now=now,
            reason="Holding vehicle red until the crosswalk is clear",
        )

    def current_state(
        self,
        *,
        snapshot: SensorSnapshot | None,
        now: float,
    ) -> ControllerState:
        elapsed = max(0.0, now - self.phase_started_at)
        sensor_age = (
            None if snapshot is None else max(0.0, now - snapshot.captured_at)
        )
        sensor_error = self._sensor_error(snapshot=snapshot, now=now)
        vehicle_light, pedestrian_signal = self._signals()
        flash_on = (
            self.phase in {
                Phase.VEHICLE_FLASHING_YELLOW, Phase.PED_CLEARANCE,
                Phase.CROSSWALK_OCCUPIED, Phase.SENSOR_FAULT,
            }
            and int(elapsed / self.config.flash_interval) % 2 == 0
        )
        return ControllerState(
            phase=self.phase,
            vehicle_light=vehicle_light,
            pedestrian_signal=pedestrian_signal,
            phase_elapsed=elapsed,
            time_remaining=self._time_remaining(elapsed=elapsed),
            target_green_duration=self.target_green_duration,
            pedestrian_clearance_duration=(
                self.config.pedestrian_clearance_duration
            ),
            transition_reason=self.transition_reason,
            sensor_status="OK" if sensor_error is None else sensor_error,
            sensor_age=sensor_age,
            flash_on=flash_on,
        )

    def _sensor_error(
        self,
        *,
        snapshot: SensorSnapshot | None,
        now: float,
    ) -> str | None:
        if snapshot is None:
            return "Sensor snapshot missing"
        if not snapshot.sensor_available:
            return "Sensor unavailable"
        if now - snapshot.captured_at > self.config.sensor_max_age:
            return "Sensor data stale"
        return None

    def _transition(
        self,
        *,
        to: Phase,
        now: float,
        reason: str,
        snapshot: SensorSnapshot | None = None,
    ) -> None:
        self.phase = to
        self.phase_started_at = now
        self.person_detect_started_at = None
        self.no_person_started_at = None
        self.ped_walk_waiting_for_vehicle = False
        self.in_adaptive_reset_green = False
        self.transition_reason = reason
        if to is Phase.VEHICLE_GREEN:
            vehicle_count = 0 if snapshot is None else snapshot.total_vehicle_queue
            self.target_green_duration = self.calculate_target_green(
                total_vehicle_queue=vehicle_count
            )

    def _signals(self) -> tuple[VehicleLight, PedestrianSignal]:
        if self.phase is Phase.SENSOR_FAULT:
            return VehicleLight.FLASHING_YELLOW, PedestrianSignal.OFF
        if self.phase is Phase.VEHICLE_GREEN:
            return VehicleLight.GREEN, PedestrianSignal.DONT_WALK
        if self.phase is Phase.VEHICLE_YELLOW:
            return VehicleLight.YELLOW, PedestrianSignal.DONT_WALK
        if self.phase is Phase.VEHICLE_FLASHING_YELLOW:
            return VehicleLight.FLASHING_YELLOW, PedestrianSignal.DONT_WALK
        if self.phase is Phase.PED_WALK:
            return VehicleLight.RED, PedestrianSignal.WALK
        if self.phase in {Phase.PED_CLEARANCE, Phase.CROSSWALK_OCCUPIED}:
            return VehicleLight.RED, PedestrianSignal.FLASHING_DONT_WALK
        return VehicleLight.RED, PedestrianSignal.DONT_WALK

    def _phase_durations(self) -> dict[Phase, float]:
        return {
            Phase.VEHICLE_GREEN: self.target_green_duration,
            Phase.VEHICLE_YELLOW: self.config.yellow_duration,
            Phase.VEHICLE_FLASHING_YELLOW: self.config.yellow_duration,
            Phase.ALL_RED_TO_PED: self.config.all_red_to_ped_duration,
            Phase.PED_WALK: self.config.max_ped_walk,
            Phase.PED_CLEARANCE: self.config.pedestrian_clearance_duration,
            Phase.ALL_RED_TO_VEHICLE: self.config.all_red_to_vehicle_duration,
        }

    def _time_remaining(self, *, elapsed: float) -> float | None:
        if self.in_adaptive_reset_green:
            return 0.0
        duration = self._phase_durations().get(self.phase)
        if duration is None:
            return None
        return max(0.0, duration - elapsed)
