# Flight Workshop

## How to play

Start the [browser game](../README.md#play-the-flight-workshop). Every assignment starts with a reference flight. Use the mission title to switch at any time. Only your launches count toward your discoveries and personal records.

1. Pick **Balloon** to choose latex size, gas, water and equipment. The payload total includes a 50 g bottle when filled. The simulator limits unsafe fills for the selected envelope. Check the flight report for the actual fill.
2. In **Controls**, connect either output to a trigger. A connection fits missing hardware automatically. Removing a required part disconnects that wire. Save a control setup to move the connections and water load between designs.
3. **Launch** adjusts time relative to the last sliver of Sun disappearing on the ground. The weather seed stays fixed between changes until you reroll it or load another design.
4. Launch a flight. Switch between the horizon and the flight path, scrub through the instruments or jump to events in the report. The path shows distance from the launch site. The plot below shows altitude over time. Dashed lines always belong to the preceding flight in the same assignment.
5. Save the flown design, load it and launch a variation. Open **Logbook** for discoveries, recent flights and the longest sunset under the current seed. **Share challenge** creates a link or opens Discord's share dialog. **Blueprints** accepts both links and raw flight codes.

| Assignment | What to try |
| --- | --- |
| The whole campus | Get high enough for the shot without drifting out of the recovery zone. |
| One continuous sunset | Adjust ascent so the solar disc intersects the horizon for 440 uninterrupted seconds. |
| A second sunset | Launch after dark. Can climbing lift the Sun back into view? |
| Bring back the weather | Take a reading at 500 m or above and return the instruments within 15 minutes. |
| Open skies | Set your own altitude target and challenge a friend to beat your peak. |

## Design principles

- Give a new part at least two meaningful uses. A camera can record an image and supply a light measurement. A light sensor can trigger a valve and estimate the solar angle while the disc crosses the horizon. An automatic pressure valve can also meter out gas on command.
- Reward measured outcomes. Keep multiple solutions viable. For example, the sunset clock cares about the view through a powered camera. A timer, fixed leak, altitude switch or sensor can influence it.
- Let players combine simple effects. The same signal can drive both valves. Extra equipment carries mass. More electronics can need a larger power budget. Leave the simplest working design competitive.
- Make experiments reproducible. Show the event that interrupted a take, keep the weather constant and let the player vary one thing at a time.

## Model and storage

The workshop uses the Python flight service, including the existing weather column, thermal model, pressure relief, battery and quadcopter controller. Its assignments are independent of the legacy bot and CLI campaigns. The field is at sea level. The optical model assumes equinox near 47° N, a clear ocean, eastward positive drift and an ideal tracking sensor. Clouds and refraction do not obscure the disc. Launch time changes the view and sensor signals. It does not re-seed or advance atmospheric conditions.

Physics and scoring run every 0.1 s for up to 900 s. Replays retain one sample per second plus optical transitions, trigger times and the final sample. Mechanical triggers run without power. Optical and weather readings require a battery. The light and weather sensors are modeled as negligible loads. A bottle empties progressively more slowly. Gas bleed removes up to 5 g/s independently of automatic relief. These are game approximations. Do not plan a real launch with this simulator.

The server holds no player accounts. Saved designs, controls and discoveries are local to the browser or Activity storage partition. If storage is unavailable they last only for the session. A versioned 46-character code includes the mission, launch settings, seed, parts and connections. Anyone with a code can copy it. The server checks the design and simulates it again. Updates to the physics may change earlier results. Challenges are asynchronous. Players do not share live controls or progress.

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
