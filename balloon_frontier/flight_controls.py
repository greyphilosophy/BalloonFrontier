"""Workshop instruments and one-shot connections, evaluated on physics ticks."""

from dataclasses import dataclass, field
from math import acos, pi, sqrt

from balloon_frontier.launch_sky import CLASSIC_SKY, Sky
from balloon_frontier.wind import wind_vector

from balloon_frontier.physics import atmosphere_pressure
from balloon_frontier.simulation import SimulationState


def solar_height(time_s: float, altitude_m: float, east_m: float) -> float:
    """Compatibility clock for the original equinox blueprints."""
    return CLASSIC_SKY.height(CLASSIC_SKY.sunset + time_s, altitude_m, east_m)


def visible_percent(height: float) -> float:
    """Area of the circular segment above the horizon."""
    z = max(-1, min(1, height))
    return 100 * (acos(-z) + z * sqrt(1 - z * z)) / pi


# Accepted set points and the part that supplies each signal. A mechanical
# timer, pinhole and aneroid switch need no electrical supply.
SOURCES = {
    "off": (0, 0, None),
    "launch": (0, 0, None),
    "timer": (0, 900, None),
    "altitude": (1, 20000, None),
    "camera": (1, 100, "camera"),
    "light": (1, 100, "light"),
    "pressure": (1, 1100, "weather_sensor"),
    "wind": (1, 50, "weather_sensor"),
    "descent": (1, 20, "weather_sensor"),
}


@dataclass(frozen=True)
class Connection:
    source: str
    threshold: int
    seconds: int

    def triggered(self, state, previous_light, light, powered):
        if SOURCES[self.source][2] and not powered:
            return False
        if self.source == "launch":
            return True
        if self.source == "timer":
            return state.time_s + 1e-7 >= self.threshold
        if self.source == "altitude":
            return state.altitude_m >= self.threshold
        if self.source == "wind":
            east, _ = wind_vector(state.altitude_m, state.time_s)
            return abs(east) >= self.threshold
        if self.source == "descent":
            return state.has_lifted_off and state.velocity_mps <= -self.threshold
        if self.source == "pressure":
            return atmosphere_pressure(state.altitude_m) <= 100 * self.threshold
        if self.source in ("light", "camera"):
            return (
                previous_light is not None and previous_light >= self.threshold > light
            )
        return False


@dataclass
class Controls:
    clock: int
    connections: dict[str, Connection]
    sky: Sky = CLASSIC_SKY
    opened: dict[str, float] = field(default_factory=dict)
    previous_light: float | None = None

    def act(self, state: SimulationState, dt: float, powered: bool):
        t = state.time_s
        light = visible_percent(
            self.sky.height(t + self.clock, state.altitude_m, state.x_m)
        )
        for port, rule in self.connections.items():
            if port not in self.opened:
                if not rule.triggered(state, self.previous_light, light, powered):
                    continue
                self.opened[port] = round(t, 1)
            elapsed = max(0, t - self.opened[port])
            if port == "drain":
                # Falling water head slows the flow as the bottle empties.
                fraction = min(1, elapsed / rule.seconds)
                state.ballast_released_kg = state.ballast_mass_kg * (
                    1 - (1 - fraction) ** 2
                )
            elif elapsed < rule.seconds - 1e-7 and not state.burst:
                # Metered bleed independent of automatic relief or recovery venting.
                # Use the same one-gram reserve as the passive relief valve.
                # Heating an arbitrarily small mass makes the thermal step unstable.
                available = max(0.0, state.gas_mass_kg - 0.001)
                state.gas_mass_kg -= min(available, 0.005 * dt)
        self.previous_light = light
