from fastapi import APIRouter, FastAPI, HTTPException
from pydantic import BaseModel, Field

from .config import FIXED_TIME_CONFIG
from .models import SignalTarget
from .simulation import SimulationService


class VehicleRequest(BaseModel):
    lane: int = Field(ge=1, le=2)
    count: int = Field(default=1, ge=1, le=20)


class PedestrianRequest(BaseModel):
    zone: str = "waiting_left"
    count: int = Field(default=1, ge=1, le=20)


class SensorRequest(BaseModel):
    available: bool


class SignalSwitchRequest(BaseModel):
    target: SignalTarget


app = FastAPI(
    title="Smart Traffic Light Simulation API",
    version="1.0.0",
    description="Educational traffic-control simulation; not for real roads.",
)
simulation = SimulationService()
fixed_time_simulation = SimulationService(config=FIXED_TIME_CONFIG)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def simulation_router(service: SimulationService) -> APIRouter:
    router = APIRouter()

    @router.get("/state")
    def get_state() -> dict[str, object]:
        return service.state()

    @router.post("/simulation/vehicles")
    def add_vehicles(request: VehicleRequest) -> dict[str, object]:
        return service.add_vehicles(lane=request.lane, count=request.count)

    @router.post("/simulation/pedestrians")
    def add_pedestrians(request: PedestrianRequest) -> dict[str, object]:
        try:
            return service.add_pedestrians(zone=request.zone, count=request.count)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    @router.post("/simulation/sensor")
    def set_sensor(request: SensorRequest) -> dict[str, object]:
        return service.set_sensor_available(available=request.available)

    @router.post("/simulation/signals")
    def switch_signals(request: SignalSwitchRequest) -> dict[str, object]:
        return service.switch_signals(target=request.target)

    @router.post("/simulation/reset")
    def reset_simulation() -> dict[str, object]:
        return service.reset()

    return router


app.include_router(simulation_router(simulation), prefix="/api")
app.include_router(simulation_router(fixed_time_simulation), prefix="/api/fixed-time")

