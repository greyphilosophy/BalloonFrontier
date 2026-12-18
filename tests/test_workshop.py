"""Regression flights shared by desktop, mobile and Activity clients."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

from aiohttp.test_utils import TestClient, TestServer
import pytest

from balloon_frontier.flight_controls import solar_height, visible_percent
from balloon_frontier.flight_service import FlightService
from balloon_frontier.launch_result import LaunchRequest, FillMode
from balloon_frontier.powered_simulation import run_powered_simulation
from balloon_frontier.simulation import SimulationState
from balloon_frontier.web import create_app
from balloon_frontier.workshop import fly, validate


def signal(source="off", threshold=0, seconds=120):
    return dict(source=source, threshold=threshold, seconds=seconds)


def design(**changes):
    return {
        "mission": "sunset",
        "seed": 1449661400,
        "offset": -125,
        "goal": 500,
        "size": "s150",
        "gas": "helium",
        "fill": 1600,
        "water": 1000,
        "parts": ["camera", "battery"],
        "drain": signal("timer", 30),
        "vent": signal(),
        **changes,
    }


@pytest.mark.parametrize("parts", [(), ("battery",)])
def test_touchdown_retained_between_samples(parts):
    state = SimulationState(altitude_m=3, velocity_mps=-1, has_lifted_off=True)
    result = run_powered_simulation(state, payload_ids=parts, step_interval=30)
    assert len(result.telemetry) == 2
    assert not result.telemetry[0]["landed"]
    assert result.telemetry[-1]["landed"]
    assert result.telemetry[-1]["time_s"] < 30


def test_zero_score_for_no_liftoff():
    request = LaunchRequest(
        gas_id="helium",
        envelope_id="latex",
        launch_site_id="field",
        payload_ids=("battery",),
        fill_mode=FillMode.MANUAL,
        manual_gas_mass_kg=0.01,
    )
    outcome = FlightService().run(request)
    assert outcome.score == 0
    assert all(not result.completed for result in outcome.mission_results)
    assert "No liftoff" in outcome.flight_notes[0]


def test_sunset_geometry():
    assert solar_height(0, 0, 0) == pytest.approx(-1)
    assert solar_height(0, 50, 0) > -1
    assert solar_height(0, 0, 50) < -1
    assert [visible_percent(z) for z in (-2, 0, 2)] == [0, 50, 100]


@pytest.mark.parametrize(
    "source,value,opened,best",
    [
        ("timer", 30, 30, 366.9),
        ("timer", 60, 60, 450.8),
        ("camera", 90, 168.8, 442.8),
    ],
)
def test_continuous_take_not_accumulated(source, value, opened, best):
    result = fly(design(drain=signal(source, value)))
    assert result["opened"] == {"drain": opened}
    assert result["best"] == best
    assert result["won"] == (best >= 440)


def test_power_required_for_capture():
    result = fly(design(parts=["camera"]))
    assert result["peak"] > 0
    assert result["best"] == result["photo"] == 0
    assert not result["won"]


@pytest.mark.parametrize("mass,won", [(968, False), (956, True)])
def test_campus_photo_and_recovery(mass, won):
    result = fly(
        design(
            mission="campus",
            seed=2830946963,
            fill=mass,
            size="standard",
            water=0,
            drain=signal(),
            parts=["camera", "battery", "quadcopter"],
        )
    )
    assert result["photo"] >= 60
    assert result["status"] == "Landed"
    assert (result["drift"] <= 350) == won == result["won"]


def test_second_sunset_requires_both_crossings():
    result = fly(
        design(mission="encore", offset=60, fill=9000, water=0, drain=signal())
    )
    assert result["won"]
    assert "Borrowed daylight" in result["discoveries"]


def test_soundings_can_be_recovered_with_a_valve():
    d = design(
        mission="sounding",
        water=0,
        drain=signal(),
        parts=["weather_sensor", "battery", "valve"],
        vent=signal("altitude", 500, 150),
    )
    result = fly(d)
    assert result["won"] and result["sounding"] >= 500
    assert result["status"] == "Landed"


def test_two_signals_latch_once_and_stop_bleeding():
    d = design(
        parts=["weather_sensor", "battery", "valve"],
        drain=signal("launch"),
        vent=signal("pressure", 1050, 1),
    )
    control = validate(d)
    state = SimulationState(ballast_mass_kg=1, gas_mass_kg=1)
    for t in range(121):
        state.time_s = t
        control.act(state, 1, True)
        if t == 60:
            assert state.ballast_released_kg == 0.75
    assert state.gas_mass_kg == 0.995
    assert state.ballast_released_kg == 1
    assert control.opened == {"drain": 0, "vent": 0}


@pytest.mark.parametrize(
    "bad",
    [
        {"fill": True},
        {"water": -1},
        {"offset": 999},
        {"goal": float("nan")},
        {"seed": 2**32},
        {"parts": ["battery", "battery"]},
        {"parts": [{}]},
        {"drain": signal("camera", 101)},
        {"drain": signal("light", 50)},
        {"vent": signal("launch")},
        {"water": 0},
        {"won": True},
    ],
)
def test_reject_invalid_designs(bad):
    with pytest.raises(ValueError):
        validate(design(**bad))


def test_game_api(monkeypatch):
    monkeypatch.setenv("DISCORD_CLIENT_ID", "12345678")

    async def run():
        async with TestClient(TestServer(create_app())) as client:
            assert (await client.get("/")).status == 200
            assert (await client.get("/requirements.txt")).status == 404
            assert (await (await client.get("/api/config")).json())[
                "clientId"
            ] == "12345678"
            assert (await client.post("/api/flight", json={"fill": 1})).status == 400
            assert (await client.post("/api/flight", data="{}")).status == 415
            assert (
                await client.post("/api/flight", json={"x": "." * 4097})
            ).status == 413
            payload = design(fill=1)

            async def launch():
                response = await client.post("/api/flight", json=payload)
                assert response.status == 200
                return await response.json()

            r = await launch()
            assert r["status"] == "No liftoff" and not r["won"]
            assert r == await launch()

    asyncio.run(run())


def test_activity_button_is_opt_in(monkeypatch):
    from balloon_frontier.discord_ui.game_menu import GameModeView

    async def run():
        def buttons():
            view = GameModeView(player_id="1", channel_kind="guild", service=None)
            return {b.custom_id: b for b in view.children}

        monkeypatch.delenv("BF_ACTIVITY_ENABLED", raising=False)
        assert "flight_workshop" not in buttons()
        monkeypatch.setenv("BF_ACTIVITY_ENABLED", "1")
        response = SimpleNamespace(launch_activity=AsyncMock())
        await buttons()["flight_workshop"].callback(SimpleNamespace(response=response))
        response.launch_activity.assert_awaited_once_with()

    asyncio.run(run())


def test_heated_grounded_balloon_survives_extended_bleed():
    import json

    result = fly(
        design(
            mission="free",
            parts=["battery", "valve", "electric_heater"],
            water=0,
            drain=signal(),
            gas="air",
            fill=2500,
            vent=signal("launch", 0, 900),
        )
    )
    assert result["status"] == "No liftoff"
    assert result["points"][-1]["gas"] > 0
    json.dumps(result, allow_nan=False)


def test_large_envelope_does_not_accelerate_past_wind_and_diverge():
    result = fly(
        design(
            mission="free",
            size="s70",
            gas="hydrogen",
            fill=1500,
            seed=2354153409,
            parts=["battery", "electric_heater", "valve"],
            water=0,
            drain=signal(),
            vent=signal("launch", 0, 900),
        )
    )
    assert result["peak"] > 0
    assert all(abs(p["x"]) < 100_000 for p in result["points"])


def test_concurrent_activity_opens_share_one_simulation(monkeypatch):
    from threading import Event

    release = Event()
    calls = []
    arrivals = []

    def validate_and_track(blueprint):
        validate(blueprint)
        arrivals.append(blueprint)
        if len(arrivals) == 4:
            release.set()

    def slow_flight(blueprint):
        calls.append(blueprint)
        assert release.wait(5)
        return {"peak": 40}

    monkeypatch.setattr("balloon_frontier.web.fly", slow_flight)
    monkeypatch.setattr("balloon_frontier.web.validate", validate_and_track)

    async def run():
        async with TestClient(TestServer(create_app())) as client:
            flights = [client.post("/api/flight", json=design()) for _ in range(4)]
            for response in await asyncio.gather(*flights):
                assert await response.json() == {"peak": 40}
            assert len(calls) == 1

    asyncio.run(run())
