"""Run the browser game and Discord Activity on the same origin."""

import asyncio
import json
import os
from pathlib import Path

from aiohttp import web

from balloon_frontier.workshop import fly, options, validate
from balloon_frontier.launch_sky import make_sky

WEB = Path(__file__).resolve().parents[1] / "web"
ASSETS = (
    "index.html",
    "game.js",
    "style.css",
    "replay.js",
    "blueprint.js",
    "bench.js",
    "journal.js",
    "dist/activity.js",
)


def create_app():
    app = web.Application(client_max_size=4096)
    pending: dict[str, asyncio.Task] = {}

    async def config(request):
        return web.json_response(
            {**options(), "clientId": os.getenv("DISCORD_CLIENT_ID", "")}
        )

    async def sky(request):
        try:
            model = make_sky(request.query.get("site"), request.query.get("date"))
        except ValueError:
            raise web.HTTPBadRequest(text="Invalid site or date.")
        return web.json_response(
            {"sunset": model.sunset, "polarDay": model.height(43200, 0, 0) > -1}
        )

    async def launch(request):
        if request.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType()
        try:
            design = await request.json()
            validate(design)
        except (ValueError, RecursionError):
            raise web.HTTPBadRequest(
                text="Invalid blueprint. Check the parts and control settings."
            )
        # A group joining the same Activity or opening a challenge together
        # needs just one calculation. A departing player must not cancel it.
        key = json.dumps(design, sort_keys=True)
        if key not in pending:
            if len(pending) >= 2:
                raise web.HTTPServiceUnavailable(
                    text="Both launch pads are busy. Try again in a moment."
                )
            task = asyncio.create_task(asyncio.to_thread(fly, design))
            pending[key] = task
            task.add_done_callback(lambda _: pending.pop(key, None))
        return web.json_response(await asyncio.shield(pending[key]))

    async def asset(request):
        return web.FileResponse(
            WEB / (request.path[1:] or "index.html"),
            headers={"Cache-Control": "no-cache"},
        )

    app.router.add_get("/api/config", config)
    app.router.add_get("/api/sky", sky)
    app.router.add_post("/api/flight", launch)
    app.router.add_get("/", asset)
    for name in ASSETS:
        app.router.add_get("/" + name, asset)
    return app


if __name__ == "__main__":
    web.run_app(
        create_app(),
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8080")),
    )
