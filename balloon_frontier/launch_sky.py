"""A deterministic game sky in local solar time, independent of host timezone."""

from dataclasses import dataclass, replace
from datetime import date
from math import acos, asin, cos, pi, radians, sin

from balloon_frontier.atmosphere import AtmosphereProvider

EARTH_RADIUS = 6_371_000
SUN_RADIUS = radians(16 / 60)
# The launch fields use a clear sea horizon and the same reference elevation.
SITES = {
    "aberdeen": ("Aberdeen, WA", 46.98),
    "honolulu": ("Honolulu", 21.31),
    "singapore": ("Singapore", 1.29),
    "reykjavik": ("Reykjavík", 64.15),
    "tromso": ("Tromsø", 69.65),
    "capetown": ("Cape Town", -33.92),
    "sydney": ("Sydney", -33.87),
}
PROFILES = ("seeded", "marine", "shear")
CLASSIC_DATE = "2026-03-20"


@dataclass(frozen=True)
class Sky:
    baseline: float
    amplitude: float
    longitude_scale: float
    sunset: int | None
    phase: float

    def height(self, seconds: float, altitude_m: float, east_m: float) -> float:
        """Solar center relative to the sea horizon, in solar radii."""
        angle = self.phase + pi * seconds / 43_200 + east_m * self.longitude_scale
        dip = acos(EARTH_RADIUS / (EARTH_RADIUS + max(0, altitude_m)))
        center = asin(max(-1, min(1, self.baseline + self.amplitude * cos(angle))))
        return (center + dip) / SUN_RADIUS


def make_sky(site: str, day: str) -> Sky:
    if not isinstance(site, str) or site not in SITES or not isinstance(day, str):
        raise ValueError("Choose a launch site and date.")
    when = date.fromisoformat(day)
    if not 2000 <= when.year <= 2099 or day != when.isoformat():
        raise ValueError("Use a date from 2000 through 2099.")
    latitude = radians(SITES[site][1])
    season = (when - date(when.year, 3, 20)).days * 2 * pi / 365.25
    declination = radians(23.44) * sin(season)
    base = sin(latitude) * sin(declination)
    amplitude = cos(latitude) * cos(declination)
    limb = (-sin(SUN_RADIUS) - base) / amplitude
    sunset = None
    phase = -pi
    if -1 <= limb <= 1:
        angle = acos(limb)
        sunset = round(43_200 * (1 + angle / pi))
        # Anchor the crossing to an integer second, including archived flights.
        phase = angle - pi * sunset / 43_200
    return Sky(base, amplitude, 1 / (EARTH_RADIUS * cos(latitude)), sunset, phase)


CLASSIC_SKY = make_sky("aberdeen", CLASSIC_DATE)


@dataclass(frozen=True)
class LayeredAir:
    """Two optional experimental conditions overlay the same seeded column."""

    column: AtmosphereProvider
    profile: str

    def sample(self, altitude_m, *, time_s=0.0):
        air = self.column.sample(altitude_m, time_s=time_s)
        fraction = max(0, min(1, (altitude_m - 150) / 250))
        if self.profile == "marine":
            return replace(air, temperature_k=air.temperature_k - 6 * (1 - fraction))
        return replace(air, wind_x_mps=air.wind_x_mps + 10 * fraction)
