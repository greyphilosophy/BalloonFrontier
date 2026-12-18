"""Stateless flight workshop. Links carry a design and weather, never a score."""

from dataclasses import replace

from balloon_frontier.launch_sky import (
    LayeredAir,
    PROFILES,
    SITES,
    CLASSIC_DATE,
    CLASSIC_SKY,
    make_sky,
)
from balloon_frontier.flight_controls import (
    SOURCES,
    Controls,
    Connection,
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
    "count": (1, 12),
    "clock": (0, 86399),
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
        contracts=MISSIONS,
        sites=SITES,
        profiles=PROFILES,
        classic_sunset=CLASSIC_SKY.sunset,
        shells={
            key: round(
                1000
                * (
                    CATALOG.envelope("latex")
                    if key == "standard"
                    else CATALOG.balloon(key)
                ).mass_kg
            )
            for key in SIZES
        },
        fields=FIELDS,
        sources=SOURCES,
        bottle=round(1000 * BOTTLE_MASS),
    )


def _integer(value, bounds, field):
    low, high = bounds
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Set {field} to a whole number from {low} to {high}.")


def _upgrade(design):
    """Accept old mobile clients while keeping their original scoring rules."""
    if not isinstance(design, dict):
        raise ValueError("Incomplete blueprint.")
    if "mission" not in design:
        return design
    old_fields = (set(FIELDS) - {"clock", "count"}) | {
        "mission",
        "offset",
        "size",
        "gas",
        "parts",
        *PORTS,
    }
    if set(design) != old_fields:
        raise ValueError("Incomplete legacy blueprint.")
    old = design.copy()
    offset = old.pop("offset")
    _integer(offset, (-300, 240), "offset")
    mission = old.pop("mission")
    return dict(
        old,
        contracts=[mission],
        date=CLASSIC_DATE,
        site="aberdeen",
        profile="seeded",
        count=1,
        clock=CLASSIC_SKY.sunset + offset,
    )


def validate(design):
    design = _upgrade(design)
    choices = dict(size=SIZES, gas=GASES, profile=PROFILES)
    if not isinstance(design, dict) or set(design) != {
        *FIELDS,
        *choices,
        *PORTS,
        "parts",
        "contracts",
        "site",
        "date",
    }:
        raise ValueError("Incomplete blueprint.")
    for name, bounds in FIELDS.items():
        _integer(design[name], bounds, name)
    for name, allowed in choices.items():
        if design[name] not in allowed:
            raise ValueError(f"Unknown {name}.")
    active = design["contracts"]
    if (
        not isinstance(active, list)
        or len(active) > len(MISSIONS)
        or any(key not in MISSIONS for key in active)
        or len(set(active)) != len(active)
    ):
        raise ValueError("Unknown or duplicate contract.")
    sky = make_sky(design["site"], design["date"])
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
    return Controls(design["clock"], connections, sky)


def fly(design):
    design = _upgrade(design)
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
    if design["profile"] != "seeded":
        prep = replace(
            prep,
            atmosphere_provider=LayeredAir(prep.atmosphere_provider, design["profile"]),
        )
    state = prep.sim_state
    # Fill is per envelope. Resolve its limit before scaling to a cluster.
    count = design["count"]
    state.gas_mass_kg *= count
    state.envelope = replace(
        state.envelope,
        mass_kg=state.envelope.mass_kg * count,
        max_volume_m3=state.envelope.max_volume_m3 * count,
    )
    if design["water"]:
        state.ballast_mass_kg = design["water"] / 1000
        state.payload_mass_kg += BOTTLE_MASS
    if "light" in parts:
        state.payload_mass_kg += LIGHT_MASS
    initial_fill = round(state.gas_mass_kg * 1000, 1)
    result = service.simulate(prep, 900, before_step=controls.act)
    return {
        **summarize(design, result.telemetry, controls, prep.atmosphere_provider),
        "fill": initial_fill,
        "opened": controls.opened,
        "notes": result.flight_notes,
    }


def summarize(design, ticks, controls, atmosphere):
    """Judge every 100 ms. Keep a 1 Hz replay plus transitions and touchdown."""
    parts = design["parts"]
    clock, sky, opened = controls.clock, controls.sky, controls.opened
    inventions = []
    coldest = None
    inversion = shear = None
    frame = None
    surface_wind = None
    points, events, discoveries = [], [], []
    peak = photo = sounding = streak = best = 0
    # In Encore the observer also watches the ground sunset before launch.
    dark = sky.sunset is not None and clock >= sky.sunset
    returned = encore = False
    previous = None
    if "camera" in parts:
        highest = max(
            (
                p
                for p in ticks
                if p["battery_remaining_wh"] > 0 and p["altitude_m"] > 0.001
            ),
            key=lambda p: p["altitude_m"],
            default=None,
        )
        if highest:
            frame = round(highest["time_s"], 1)
    for i, p in enumerate(ticks):
        t = round(p["time_s"], 1)
        h, x = p["altitude_m"], p["x_m"]
        powered = p["battery_remaining_wh"] > 0
        filming = powered and "camera" in parts
        z = sky.height(t + clock, h, x)
        phase = "night" if z <= -1 else "day" if z >= 1 else "edge"
        peak = max(h, peak)
        if filming and abs(x) <= 150:
            photo = max(h, photo)
        if powered and "weather_sensor" in parts:
            sounding = max(sounding, h)
        if filming and h > 0.001 and phase == "edge" and 43200 <= clock + t <= 86400:
            streak += 1
            best = max(best, streak)
        else:
            streak = 0
        if (
            filming
            and h > 0.001
            and sky.sunset is not None
            and 43200 <= clock + t <= 86400
        ):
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
            or t == frame
            or t in opened.values()
        ):
            air = atmosphere.sample(h, time_s=t)
            wind = air.wind_x_mps
            if powered and "weather_sensor" in parts:
                temp = p["ambient_temperature_k"]
                if surface_wind is None:
                    surface_wind = wind
                if coldest is None or temp < coldest[1]:
                    coldest = (h, temp)
                if (
                    inversion is None
                    and h >= coldest[0] + 80
                    and temp >= coldest[1] + 1
                ):
                    inversion = t
                    events.append([t, "Temperature inversion measured"])
                if shear is None and h > 100 and abs(wind - surface_wind) >= 5:
                    shear = t
                    events.append([t, "Wind changed by 5 m/s"])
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
                    wind=round(wind, 2),
                    pressure=round(p["ambient_pressure_pa"] / 100, 1),
                    temperature=round(p["ambient_temperature_k"] - 273.15, 1),
                )
            )
        previous = phase

    last = ticks[-1]
    airborne = peak > 0.001
    safe = airborne and last["landed"] and not last["crashed"]
    drift = abs(last["x_m"])
    objectives = {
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
    }
    agreements = {
        key: {
            "checks": objectives[key],
            "won": airborne and all(passed for _, passed in objectives[key]),
        }
        for key in design["contracts"]
    }
    checks = [item for result in agreements.values() for item in result["checks"]]
    if airborne:
        discoveries.append("First lift")
        if peak >= 1000:
            discoveries.append("Above a kilometre")
        if inversion is not None:
            discoveries.append("Temperature inversion")
        if shear is not None:
            discoveries.append("Wind shear")
        if encore:
            discoveries.append("Second sunset")
        if design["count"] > 1:
            inventions.append("Cluster flight")
        if opened:
            inventions.append("Automatic release")
        if any(design[key]["source"] == "camera" for key in opened):
            inventions.append("Camera as a switch")
        if returned:
            discoveries.append("Borrowed daylight")
        if photo >= 60:
            discoveries.append("School portrait")
        if sounding >= 500:
            discoveries.append("Weather profile")
        if best >= 4400:
            discoveries.append("Seven minutes of gold")
        if len(opened) == 2:
            inventions.append("Two working valves")
        if any(
            design[key]["source"] in ("camera", "light", "pressure", "descent", "wind")
            for key in opened
        ):
            inventions.append("A sensor took the controls")
        if safe and drift <= 100:
            discoveries.append("Close to home")
    if frame:
        events.append([frame, "Camera at peak altitude"])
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
        inventions=inventions,
        contracts=agreements,
        frame=frame,
        status=status,
        burst=last["burst"],
        peak=round(peak, 1),
        drift=round(drift, 1),
        best=best / 10,
        photo=round(photo, 1),
        sounding=round(sounding, 1),
        checks=checks,
        won=all(entry["won"] for entry in agreements.values()) if agreements else None,
    )
