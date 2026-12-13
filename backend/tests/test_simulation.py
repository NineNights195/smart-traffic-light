import pytest

from app.config import DEFAULT_CONFIG, FIXED_TIME_CONFIG, TrafficConfig
from app.models import Phase, SignalTarget
from app.simulation import SimulationService


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_vehicle_queue_represents_waiting_vehicles_and_drains_on_green() -> None:
    clock = FakeClock()
    simulation = SimulationService(clock=clock)

    added = simulation.add_vehicles(lane=1, count=3)
    clock.advance(1)
    moved = simulation.state()

    assert added["vehicle_queue_by_lane"] == {"1": 3, "2": 0}
    assert moved["vehicle_queue_by_lane"] == {"1": 2, "2": 0}
    assert moved["total_vehicle_queue"] == 2


def test_sensor_fault_freezes_entities_and_uses_fallback() -> None:
    clock = FakeClock()
    simulation = SimulationService(clock=clock)
    simulation.add_vehicles(lane=1, count=2)

    fault = simulation.set_sensor_available(available=False)
    clock.advance(5)
    still_faulted = simulation.state()

    assert fault["phase"] == Phase.SENSOR_FAULT.value
    assert fault["vehicle_light"] == "FLASHING_YELLOW"
    assert fault["pedestrian_signal"] == "OFF"
    assert still_faulted["vehicle_queue_by_lane"] == {"1": 2, "2": 0}


def test_sensor_recovery_does_not_skip_buffer() -> None:
    clock = FakeClock()
    simulation = SimulationService(clock=clock)
    simulation.set_sensor_available(available=False)

    recovered = simulation.set_sensor_available(available=True)
    clock.advance(1)
    green = simulation.state()

    assert recovered["phase"] == Phase.ALL_RED_TO_VEHICLE.value
    assert green["phase"] == Phase.VEHICLE_GREEN.value


def test_reset_restores_controller_and_all_simulation_counts() -> None:
    clock = FakeClock()
    simulation = SimulationService(clock=clock)
    simulation.add_vehicles(lane=2, count=4)
    simulation.add_pedestrians(zone="waiting_left", count=3)
    simulation.set_sensor_available(available=False)

    reset = simulation.reset()

    assert reset["phase"] == Phase.VEHICLE_GREEN.value
    assert reset["time_remaining"] == 0
    assert reset["vehicle_queue_by_lane"] == {"1": 0, "2": 0}
    assert reset["people_waiting_zone"] == 0
    assert reset["people_on_crosswalk"] == 0
    assert reset["sensor_available"] is True
    assert reset["sensor_status"] == "OK"

    clock.advance(1)
    assert simulation.state()["time_remaining"] == 0

    added = simulation.add_vehicles(lane=1, count=10)
    assert added["time_remaining"] == 0
    assert added["target_green_duration"] == simulation.config.min_green

    clock.advance(1)
    moved = simulation.state()
    assert moved["time_remaining"] == 0
    assert moved["total_vehicle_queue"] == 9


def test_pedestrian_added_immediately_after_reset_keeps_green_countdown_at_zero() -> None:
    clock = FakeClock()
    simulation = SimulationService(clock=clock)
    simulation.reset()

    added = simulation.add_pedestrians(zone="waiting_left", count=1)
    assert added["people_waiting_zone"] == 1
    assert added["phase"] == Phase.VEHICLE_GREEN.value
    assert added["time_remaining"] == 0

    clock.advance(1.5)
    confirmed = simulation.state()
    assert confirmed["phase"] == Phase.VEHICLE_GREEN.value
    assert confirmed["time_remaining"] == 0

    clock.advance(3.5)
    yellow = simulation.state()
    assert yellow["phase"] == Phase.VEHICLE_YELLOW.value
    assert yellow["time_remaining"] == 3


def test_state_exposes_the_active_simulation_configuration() -> None:
    clock = FakeClock()
    config = TrafficConfig(
        max_green=17,
        crosswalk_distance_m=7,
        walking_speed_mps=0.8,
    )
    simulation = SimulationService(config=config, clock=clock)

    state = simulation.state()

    assert state["config"]["max_green"] == 17
    assert state["config"]["crosswalk_distance_m"] == 7
    assert state["config"]["walking_speed_mps"] == 0.8
    assert state["config"]["pedestrian_clearance_duration"] == 9


def test_waiting_pedestrians_move_to_crosswalk_during_walk_phase() -> None:
    clock = FakeClock()
    simulation = SimulationService(clock=clock)
    simulation.add_pedestrians(zone="waiting_left", count=2)

    clock.advance(5)
    simulation.state()
    clock.advance(3)
    simulation.state()
    clock.advance(1)
    walking = simulation.state()

    assert walking["phase"] == Phase.PED_WALK.value
    assert walking["people_waiting_zone"] == 0
    assert walking["people_on_crosswalk"] == 2


def test_pedestrians_added_during_walk_wait_before_entering_crosswalk() -> None:
    clock = FakeClock()
    simulation = SimulationService(clock=clock)
    simulation.add_pedestrians(zone="waiting_left", count=2)

    clock.advance(5)
    simulation.state()
    clock.advance(3)
    simulation.state()
    clock.advance(1)
    simulation.state()

    added_during_walk = simulation.add_pedestrians(zone="waiting_right", count=1)
    clock.advance(1.4)
    still_waiting = simulation.state()
    clock.advance(0.1)
    joined_crosswalk = simulation.state()

    assert added_during_walk["phase"] == Phase.PED_WALK.value
    assert added_during_walk["people_waiting_zone"] == 1
    assert added_during_walk["people_on_crosswalk"] == 2
    assert still_waiting["people_waiting_zone"] == 1
    assert still_waiting["people_on_crosswalk"] == 2
    assert joined_crosswalk["people_waiting_zone"] == 0
    assert joined_crosswalk["people_on_crosswalk"] == 3


@pytest.mark.parametrize("config", [DEFAULT_CONFIG, FIXED_TIME_CONFIG])
def test_manual_signal_switches_restart_timers_and_preserve_queues(
    config: TrafficConfig,
) -> None:
    clock = FakeClock()
    simulation = SimulationService(config=config, clock=clock)
    simulation.add_vehicles(lane=1, count=2)
    simulation.add_pedestrians(zone="waiting_left", count=1)
    clock.advance(2)

    yellow = simulation.switch_signals(target=SignalTarget.PEDESTRIAN)
    assert yellow["vehicle_light"] == "FLASHING_YELLOW"
    assert yellow["pedestrian_signal"] == "DONT_WALK"
    assert yellow["phase_elapsed"] == 0
    assert yellow["time_remaining"] == 3
    assert yellow["flash_on"] is True

    clock.advance(0.5)
    repeated = simulation.switch_signals(target=SignalTarget.PEDESTRIAN)
    assert repeated["time_remaining"] == 2.5
    assert repeated["flash_on"] is False

    clock.advance(2.5)
    assert simulation.state()["phase"] == Phase.ALL_RED_TO_PED.value
    clock.advance(1)
    walk = simulation.state()
    assert walk["vehicle_light"] == "RED"
    assert walk["pedestrian_signal"] == "WALK"
    assert walk["people_on_crosswalk"] == 1

    clearance = simulation.switch_signals(target=SignalTarget.VEHICLE)
    assert clearance["vehicle_light"] == "RED"
    assert clearance["pedestrian_signal"] == "FLASHING_DONT_WALK"
    assert clearance["phase_elapsed"] == 0
    assert clearance["time_remaining"] == 6

    clock.advance(5.5)
    crossing = simulation.state()
    assert crossing["people_on_crosswalk"] == 1
    assert crossing["total_vehicle_queue"] == 2
    clock.advance(0.5)
    assert simulation.state()["phase"] == Phase.ALL_RED_TO_VEHICLE.value

    clock.advance(1)
    green = simulation.state()
    assert green["vehicle_light"] == "GREEN"
    assert green["pedestrian_signal"] == "DONT_WALK"
    assert green["people_on_crosswalk"] == 0
    assert green["total_vehicle_queue"] == 2
    clock.advance(1)
    assert simulation.state()["total_vehicle_queue"] == 1


def test_missed_poll_does_not_release_vehicles_for_occupied_time() -> None:
    clock = FakeClock()
    simulation = SimulationService(config=FIXED_TIME_CONFIG, clock=clock)
    simulation.add_vehicles(lane=1, count=3)
    simulation.sensor.crosswalk_completion_times.append(5)

    clock.advance(5.5)
    clear = simulation.state()

    assert clear["people_on_crosswalk"] == 0
    assert clear["total_vehicle_queue"] == 3
    clock.advance(0.5)
    assert simulation.state()["total_vehicle_queue"] == 2
