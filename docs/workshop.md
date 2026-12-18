# Flight Workshop

## How to play

[Open the workshop](../README.md#play-the-flight-workshop). A normal visit starts with an empty bench. Pick a balloon and fly whenever you like. A direct challenge link opens its replay.

1. **Workbench** — Add a latex envelope. The first selection suggests a helium fill. Edit the gas and grams per balloon, or increase the quantity to fly up to 12 matching envelopes. Attach equipment and water to the shared payload. The diagram shows the assembly and an estimate of available lift.
2. **Hangar** — Save a design before or after a flight. Each save keeps a revision. Edit a revision or duplicate it under a new name. The old scenario balloons are here as example designs. Loading an example replaces the rig and launch settings and keeps your current goals.
3. **Launch pad** — Choose a site, date, local solar time, weather profile and seed. Solar noon is 12:00 everywhere. Try the sunset shortcut, or investigate polar day and night in Tromsø. Keep the weather seed and profile fixed to test one change at a time.
4. **Contracts** — Accept any combination of jobs, set a personal altitude target, or leave everything unchecked. Accepting or dropping work never changes the rig or launches a flight. Each accepted job has independent results. Completed goals receive a permanent check mark in the local log.
5. **Logbook** — Every launch can earn discoveries, invention milestones and personal records. Revisit recent flights, load their designs and view the camera's highest recorded frame. Watching a replay earns no progress.
6. **Research** — Record a weather profile at 500 m to unlock a wind switch. Land safely within 100 m of launch to unlock a descent switch. Both use a powered weather sensor. Shared designs retain working connections when their recipient has not yet unlocked the switches.

Try flying a weather sensor through the cool marine layer and then through shifting winds. Compare the readings and event times. The simulator checks the measurements for an inversion and wind shear, regardless of any contracts. A camera, battery and leaky bottle can discover a long sunset on the very same flight.

Use **Controls** to connect either output to a signal. Choosing a connection adds the required parts. Removing a required part disconnects the affected wire. Save a control setup to move its connections and water load between designs. In a replay, switch between the flight path and horizon, scrub through the instruments or jump to an event in the report. Dashed lines show the preceding flight.

## Design principles

- Give a new part at least two meaningful uses. A camera can record an image and supply a light measurement. A light sensor can trigger a valve and estimate the solar angle while the disc crosses the horizon. An automatic pressure valve can also meter out gas on command.
- Reward measured outcomes. Keep multiple solutions viable. For example, the sunset clock cares about the view through a powered camera. A timer, fixed leak, altitude switch or sensor can influence it.
- Let players combine simple effects. The same signal can drive both valves. Extra equipment carries mass. More electronics can need a larger power budget. Leave the simplest working design competitive.
- Make experiments reproducible. Show the event that interrupted a take, keep the weather constant and let the player vary one thing at a time.

## Model and storage

The workshop uses the Python flight service, including its thermal model, pressure relief, battery and quadcopter controller. Its progress is separate from the legacy bot and CLI campaigns. A cluster uses one equivalent envelope with the combined volume, shell mass and gas of the individual balloons. The simulator clamps each balloon's gas fill before scaling it up. The equipment and optional 50 g bottle fly once per cluster.

Launch sites are sea-level reference fields. Their latitudes, a simplified seasonal solar model and eastward drift determine the light at the balloon. Launch time uses local solar time, independent of the device clock. The sky assumes a clear horizon with no atmospheric refraction. The seed determines the underlying weather column. The optional marine and wind profiles add a cool surface layer or stronger eastward flow aloft. These are simulated conditions, independent of real weather. The camera image is a rendered view of the simulation.

Physics run every 0.1 s for up to 900 s. Replays retain one sample per second plus light transitions, triggers, the highest recorded camera frame and the last sample. Optical and weather signals require a battery. The light and weather sensors are modeled as negligible loads. The temperature and wind discoveries use recorded instrument samples. Wind measures the east–west component. A bottle empties progressively more slowly. Gas bleed removes up to 5 g/s independently of automatic relief. Do not plan a real launch with this game.

The server holds no player accounts. Designs, controls, records, the 40 most recent launches and other progress are local to the browser or Activity storage partition. If storage is unavailable they last for the session. **Share flight** opens Discord sharing or creates a browser link. Paste a link or code into the Hangar. Version 2 codes are 56 characters and include the hardware, connections, launch settings and any goals. They include no player identity, discovery credit or scores. The original 46-character codes are still accepted. Physics updates may change replay outcomes. Challenges are asynchronous.

## Deploy the browser game and Discord Activity

Use Python 3.12 and Node 24. The SDK is loaded only for Discord launches. From the project root run the following, substituting the public Application ID from the [Discord Developer Portal](https://discord.com/developers/applications).

```sh
python -m pip install -r requirements.txt
npm ci
npm run build
DISCORD_CLIENT_ID=YOUR_APPLICATION_ID HOST=0.0.0.0 PORT=8080 python -m balloon_frontier.web
```

Or build the container, which includes the SDK bundle.

```sh
docker build -t balloon-frontier .
docker run --rm -p 127.0.0.1:8080:8080 -e DISCORD_CLIENT_ID=YOUR_APPLICATION_ID balloon-frontier
```

1. Put the whole service behind HTTPS at the root of one hostname. Both clients use the same relative asset and API paths. The Python process must be running. Configure rate limits at the proxy for public hosting. Each process admits two concurrent flights. Simultaneous requests for the same blueprint share one calculation. Excess requests return HTTP 503.
2. In the Developer Portal, enable Activities and map the root prefix `/` to the HTTPS host serving the workshop. Enable the intended desktop, web and mobile platforms. Use the Activity launcher in a test server. See [Discord networking](https://docs.discord.com/developers/activities/development-guides/networking) and [mobile setup](https://docs.discord.com/developers/activities/development-guides/mobile).
3. The existing bot can also show a **Flight Workshop** button. Set `BF_ACTIVITY_ENABLED=1` on the bot process only after enabling the Activity on that same Discord application. Restart the bot. The standalone Activity also works without the bot.
4. Check for the **Discord Activity** header, launch a design and share it into a test channel. Reopen it and verify the seed and flight report. If sharing is unavailable, copy the flight code into **Blueprints**.

The game waits for [SDK readiness](https://docs.discord.com/developers/developer-tools/embedded-app-sdk) and invokes sharing only on a player click. It does not need a client secret, bot token or Discord user data. Keep bot credentials on the separate bot process. The Activity uses the public application ID only.

## Test

```sh
python -m pip install -r requirements.txt pytest
python -m pytest tests/test_workshop.py -q
npm ci
npx playwright install chromium
npm test
```

The browser suite builds the SDK and starts a disposable local server. Its iframe test exercises the real SDK against a simulated Discord host. It cannot check Developer Portal settings, distribution or the official client UI. Set `CHROMIUM_PATH` to use an existing Chromium executable.
