"""Stateless flight workshop. Links carry a design and weather, never a score."""

from balloon_frontier.flight_controls import (
    SOURCES,
    Controls,
    Connection,
    solar_height,
    visible_percent,
)
from balloon_frontier.flight_service import FlightService
from balloon_frontier.launch_result import CATALOG, FillMode, LaunchRequest

PARTS = (
    "camera",
    "battery",
    "quadcopter",
    "valve",
    "weather_sensor",
    "light",
    "electric_heater",
)
MISSIONS = ("campus", "sunset", "encore", "sounding", "free")
SIZES = ("standard", "s36", "s55", "s70", "s100", "s150")
GASES = ("helium", "hydrogen", "air")
FIELDS = {
    "seed": (0, 2**32 - 1),
    "fill": (1, 30000),
    "water": (0, 5000),
    "offset": (-300, 240),
    "goal": (1, 20000),
}
PORTS = ("drain", "vent")
LIGHT_MASS = 0.03
BOTTLE_MASS = 0.05


def options():
    return dict(
        parts={
            p: round(
                1000 * (LIGHT_MASS if p == "light" else CATALOG.payload(p).mass_kg)
            )
            for p in PARTS
        },
        sizes=SIZES,
        gases=GASES,
        missions=MISSIONS,
        fields=FIELDS,
        sources=SOURCES,
        bottle=round(1000 * BOTTLE_MASS),
    )


def _integer(value, bounds, field):
    low, high = bounds
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Set {field} to a whole number from {low} to {high}.")


def validate(design):
    choices = dict(mission=MISSIONS, size=SIZES, gas=GASES)
    if not isinstance(design, dict) or set(design) != {
        *FIELDS,
        *choices,
        *PORTS,
        "parts",
    }:
        raise ValueError("Incomplete blueprint.")
    for name, bounds in FIELDS.items():
        _integer(design[name], bounds, name)
    for name, allowed in choices.items():
        if design[name] not in allowed:
            raise ValueError(f"Unknown {name}.")
    parts = design["parts"]
    if (
        not isinstance(parts, list)
        or len(parts) > len(PARTS)
        or any(p not in PARTS for p in parts)
        or len(set(parts)) != len(parts)
    ):
        raise ValueError("Invalid equipment list.")
    connections = {}
    for port in PORTS:
        raw = design[port]
        if not isinstance(raw, dict) or set(raw) != {"source", "threshold", "seconds"}:
            raise ValueError("Incomplete connection.")
        rule = Connection(**raw)
        if not isinstance(rule.source, str) or rule.source not in SOURCES:
            raise ValueError("Unknown signal.")
        low, high, required = SOURCES[rule.source]
        _integer(rule.threshold, (low, high), "threshold")
        _integer(rule.seconds, (1, 900), "duration")
        if rule.source == "off":
            continue
        if port == "vent" and "valve" not in parts:
            raise ValueError("Fit a pressure valve to vent gas.")
        if port == "drain" and not design["water"]:
            raise ValueError("Add water to use the drain.")
        if required and (required not in parts or "battery" not in parts):
            raise ValueError("Connect the selected instrument and a battery.")
        connections[port] = rule
    return Controls(design["offset"], connections)


def fly(design):
    controls = validate(design)
    parts = design["parts"]
    request = LaunchRequest(
        gas_id=design["gas"],
        envelope_id="latex",
        balloon_size=None if design["size"] == "standard" else design["size"],
        payload_ids=tuple(p for p in PARTS if p in parts and p != "light"),
        launch_site_id="field",
        fill_mode=FillMode.MANUAL,
        manual_gas_mass_kg=design["fill"] / 1000,
    )
    service = FlightService()
    prep = service.prepare(request, weather_seed=design["seed"], assign_missions=False)
    state = prep.sim_state
    if design["water"]:
        state.ballast_mass_kg = design["water"] / 1000
        state.payload_mass_kg += BOTTLE_MASS
    if "light" in parts:
        state.payload_mass_kg += LIGHT_MASS
    initial_fill = round(state.gas_mass_kg * 1000, 1)
    result = service.simulate(prep, 900, before_step=controls.act)
    return {
        **summarize(design, result.telemetry, controls.opened),
        "fill": initial_fill,
        "opened": controls.opened,
        "notes": result.flight_notes,
    }


def summarize(design, ticks, opened):
    """Judge every 100 ms. Keep a 1 Hz replay plus transitions and touchdown."""
    parts = design["parts"]
    offset = design["offset"]
    points, events, discoveries = [], [], []
    peak = photo = sounding = streak = best = 0
    # In Encore the observer also watches the ground sunset before launch.
    dark = offset >= 0
    returned = encore = False
    previous = None
    for i, p in enumerate(ticks):
        t = round(p["time_s"], 1)
        h, x = p["altitude_m"], p["x_m"]
        powered = p["battery_remaining_wh"] > 0
        filming = powered and "camera" in parts
        z = solar_height(t + offset, h, x)
        phase = "night" if z <= -1 else "day" if z >= 1 else "edge"
        peak = max(h, peak)
        if filming and abs(x) <= 150:
            photo = max(h, photo)
        if powered and "weather_sensor" in parts:
            sounding = max(sounding, h)
        if filming and h > 0.001 and phase == "edge":
            streak += 1
            best = max(best, streak)
        else:
            streak = 0
        if filming and h > 0.001:
            if phase == "night":
                dark = True
                encore |= returned
            elif dark:
                returned = True
        if phase != previous:
            events.append(
                [
                    t,
                    {
                        "day": "Sun clears the horizon",
                        "night": "Sun below horizon",
                        "edge": "Sun on the horizon",
                    }[phase],
                ]
            )
        if (
            i % 10 == 9
            or i == 0
            or i == len(ticks) - 1
            or phase != previous
            or t in opened.values()
        ):
            points.append(
                dict(
                    t=t,
                    h=round(h, 2),
                    x=round(x, 2),
                    z=round(z, 5),
                    v=round(p["velocity_mps"], 2),
                    gas=round(p["gas_mass_kg"] * 1000, 1),
                    battery=round(p["battery_fraction"] * 100, 1),
                    light=round(visible_percent(z), 1),
                    streak=streak / 10,
                    pressure=round(p["ambient_pressure_pa"] / 100, 1),
                    temperature=round(p["ambient_temperature_k"] - 273.15, 1),
                )
            )
        previous = phase

    last = ticks[-1]
    airborne = peak > 0.001
    safe = airborne and last["landed"] and not last["crashed"]
    drift = abs(last["x_m"])
    checks = {
        "campus": [
            ("Photo at 60 m or higher within 150 m of school", photo >= 60),
            ("Safe landing within 350 m", safe and drift <= 350),
        ],
        "sunset": [("Film 440 continuous seconds of sunset", best >= 4400)],
        "encore": [
            ("Film the Sun returning", returned),
            ("Film it setting again", encore),
        ],
        "sounding": [
            ("Measure weather at 500 m", sounding >= 500),
            ("Recover the instruments", safe),
        ],
        "free": [(f"Reach {design['goal']} m", peak >= design["goal"])],
    }[design["mission"]]
    if airborne:
        if returned:
            discoveries.append("Borrowed daylight")
        if photo >= 60:
            discoveries.append("School portrait")
        if sounding >= 500:
            discoveries.append("Weather profile")
        if best >= 4400:
            discoveries.append("Seven minutes of gold")
        if len(opened) == 2:
            discoveries.append("Two working valves")
        if any(
            design[key]["source"] in ("camera", "light", "pressure") for key in opened
        ):
            discoveries.append("A sensor took the controls")
        if safe and drift <= 100:
            discoveries.append("Close to home")
    for key, t in opened.items():
        events.append([t, "Bottle opened" if key == "drain" else "Gas bleed started"])
    status = (
        "No liftoff"
        if not airborne
        else "Crashed" if last["crashed"] else "Landed" if safe else "Still flying"
    )
    return dict(
        points=points,
        events=sorted(events),
        discoveries=discoveries,
        status=status,
        burst=last["burst"],
        peak=round(peak, 1),
        drift=round(drift, 1),
        best=best / 10,
        photo=round(photo, 1),
        sounding=round(sounding, 1),
        checks=checks,
        won=airborne and all(passed for _, passed in checks),
    )
