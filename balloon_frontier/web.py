"""Run the browser game and Discord Activity on the same origin."""

import asyncio
import os
from pathlib import Path

from aiohttp import web

from balloon_frontier.workshop import fly, options, validate

WEB = Path(__file__).resolve().parents[1] / "web"
ASSETS = (
    "index.html",
    "game.js",
    "style.css",
    "replay.js",
    "blueprint.js",
    "dist/activity.js",
)


def create_app():
    app = web.Application(client_max_size=4096)
    slots = asyncio.Semaphore(2)

    async def config(request):
        return web.json_response(
            {**options(), "clientId": os.getenv("DISCORD_CLIENT_ID", "")}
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
        if slots.locked():
            raise web.HTTPServiceUnavailable(
                text="Both launch pads are busy. Try again in a moment."
            )
        async with slots:
            result = await asyncio.to_thread(fly, design)
        return web.json_response(result)

    async def asset(request):
        return web.FileResponse(
            WEB / (request.path[1:] or "index.html"),
            headers={"Cache-Control": "no-cache"},
        )

    app.router.add_get("/api/config", config)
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
