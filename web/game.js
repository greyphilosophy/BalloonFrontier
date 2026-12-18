import { encode, decode, presets, rule, starter } from "./blueprint.js";
import { render } from "./replay.js";

const $ = (id) => document.getElementById(id);
const set = (id, text) => ($(id).textContent = text);
const make = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
function button(text, action) {
  const b = make("button", text);
  b.type = "button";
  b.onclick = action;
  return b;
}
const clock = (s) =>
  Math.floor(s / 60) +
  ":" +
  String(Math.floor(s % 60)).padStart(2, "0") +
  "." +
  (Math.round(s * 10) % 10);
const instruments = {
  camera: ["Camera", "Takes photos and measures visible sunlight."],
  battery: ["Battery", "Powers instruments, propulsion and heating."],
  quadcopter: ["Quadcopter", "Offsets drift and attempts a return."],
  valve: [
    "Pressure valve",
    "Protects against burst and accepts a bleed signal.",
  ],
  weather_sensor: [
    "Weather sensor",
    "Logs conditions and detects low pressure.",
  ],
  light: [
    "Light sensor",
    "Triggers on dimming and measures the Sun’s angle at the horizon.",
  ],
  electric_heater: [
    "Electric heater",
    "Adds lift through heat and draws on the battery.",
  ],
};
const signals = {
  off: "Disconnected",
  launch: "At launch",
  timer: "Timer",
  altitude: "Altitude switch",
  camera: "Camera feed",
  light: "Light sensor",
  pressure: "Air pressure",
};
const thresholdNames = {
  timer: "Delay (s)",
  altitude: "At height (m)",
  camera: "Below light (%)",
  light: "Below light (%)",
  pressure: "Below (hPa)",
};
const defaults = {
  timer: 60,
  altitude: 100,
  camera: 90,
  light: 90,
  pressure: 950,
};
const embedded = new URLSearchParams(location.search).has("frame_id");
const tabs = document.querySelectorAll("[data-page]");
let cfg,
  activity,
  run,
  prior,
  sky,
  index,
  playing,
  started,
  step,
  sequence = 0;
let book = { saved: [], finds: [], wins: {}, recent: [], best: {} };
let persistent = true;
try {
  const saved = JSON.parse(localStorage.getItem("frontier-v1"));
  if (
    saved?.saved &&
    saved?.finds &&
    saved?.wins &&
    saved?.best &&
    saved?.recent
  )
    book = saved;
} catch {
  persistent = false;
}
function persist() {
  try {
    localStorage.setItem("frontier-v1", JSON.stringify(book));
  } catch {
    persistent = false;
  }
}
function notice(text) {
  set("notice", text);
  $("notice").hidden = !text;
}
function page(name) {
  for (const tab of tabs) {
    const active = tab.dataset.page === name;
    $(tab.dataset.page).hidden = !active;
    tab.setAttribute("aria-pressed", active);
  }
}
function limit(field, [min, max]) {
  field.min = min;
  field.max = max;
}
function configure() {
  for (const key of cfg.missions)
    $("mission").add(new Option(presets[key].title, key));
  for (const key of cfg.sizes)
    $("size").add(
      new Option(
        key === "standard" ? "Standard · 10 m³" : key.slice(1) + " inches",
        key,
      ),
    );
  for (const key of cfg.gases)
    $("gas").add(new Option(key[0].toUpperCase() + key.slice(1), key));
  for (const key in cfg.fields) limit($(key), cfg.fields[key]);
  for (const [key, mass] of Object.entries(cfg.parts)) {
    const label = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.id = key;
    label.append(box, instruments[key][0], make("small", instruments[key][1]));
    label.insertBefore(make("span", mass + " g"), label.lastChild);
    $("equipment").append(label);
  }
  for (const port of ["drain", "vent"]) {
    const group = document.createElement("div");
    group.innerHTML =
      '<h3></h3><label>Open when<select></select></label><div class="grid"><label><span></span><input type="number" required></label><label><span></span><input type="number" required min="1" max="900"></label></div><small></small>';
    const water = port === "drain";
    group.querySelector("h3").textContent = water
      ? "Water bottle"
      : "Gas valve";
    const source = group.querySelector("select"),
      [threshold, seconds] = group.querySelectorAll("input");
    source.id = port;
    threshold.id = port + "Value";
    seconds.id = port + "Seconds";
    seconds.previousSibling.textContent = water
      ? "Drain time (s)"
      : "Bleed time (s)";
    group.querySelector("small").id = port + "Hint";
    for (const key in cfg.sources) source.add(new Option(signals[key], key));
    source.onchange = () => {
      threshold.value = defaults[source.value] ?? 0;
      if (source.value !== "off") {
        if (water && +$("water").value === 0) $("water").value = 1000;
        if (!water) $("valve").checked = true;
        const part = cfg.sources[source.value][2];
        if (part) {
          $(part).checked = true;
          $("battery").checked = true;
        }
      }
      update();
    };
    $("connections").append(group);
  }
  for (const tab of tabs) tab.onclick = () => page(tab.dataset.page);
  $("workshop").oninput = update;
  $("water").onchange = update;
  $("workshop").addEventListener(
    "invalid",
    (e) => {
      const section = e.target.closest("section");
      if (section) page(section.id);
    },
    true,
  );
  $("pasteRules").hidden = !book.setup;
}
function wiring(port) {
  return rule(
    $(port).value,
    +$(port + "Value").value,
    +$(port + "Seconds").value,
  );
}
function design() {
  const d = {
    mission: $("mission").value,
    gas: $("gas").value,
    size: $("size").value,
    parts: Object.keys(cfg.parts).filter((key) => $(key).checked),
    drain: wiring("drain"),
    vent: wiring("vent"),
  };
  for (const key in cfg.fields) d[key] = +$(key).value;
  return d;
}
function setRules(d) {
  for (const port of ["drain", "vent"]) {
    $(port).value = d[port].source;
    $(port + "Value").value = d[port].threshold;
    $(port + "Seconds").value = d[port].seconds;
  }
}
function load(d) {
  for (const field of ["mission", "gas", "size", ...Object.keys(cfg.fields)])
    $(field).value = d[field];
  for (const key in cfg.parts) $(key).checked = d.parts.includes(key);
  $("goalRow").hidden = d.mission !== "free";
  setRules(d);
  set("brief", presets[d.mission].brief);
  update();
}
function update(e) {
  // Removing hardware disconnects the affected wire, leaving other routes intact.
  for (const port of ["drain", "vent"]) {
    const input = $(port);
    const part = cfg.sources[input.value][2];
    if (
      e &&
      e.target !== input &&
      ((part && (!$(part).checked || !$("battery").checked)) ||
        (port === "drain"
          ? e.type === "change" && $("water").value === "0"
          : !$("valve").checked))
    ) {
      input.value = "off";
    }
    const source = input.value,
      threshold = $(port + "Value"),
      duration = $(port + "Seconds");
    limit(threshold, cfg.sources[source]);
    threshold.previousSibling.textContent = thresholdNames[source] || "";
    threshold.parentElement.hidden = !thresholdNames[source];
    if (threshold.parentElement.hidden) threshold.value = 0;
    duration.parentElement.hidden = source === "off";
    if (source === "off" && !duration.validity.valid) duration.value = 120;
    const water = port === "drain";
    set(
      port + "Hint",
      source === "off"
        ? water
          ? "Choose a trigger to fit a leaky bottle."
          : "Choose a trigger to fit a pressure valve."
        : water
          ? "Water drains fastest at first. Losing weight adds lift."
          : "Bleeds 5 g/s of gas in addition to automatic pressure relief.",
    );
  }
  const d = design();
  const mass =
    d.parts.reduce((n, k) => n + cfg.parts[k], 0) +
    (d.water ? d.water + cfg.bottle : 0);
  set("mass", mass + " g incl. water");
  set(
    "when",
    d.offset === 0
      ? "At sunset"
      : clock(Math.abs(d.offset)) +
          (d.offset < 0 ? " before" : " after") +
          " ground sunset",
  );
  const changed = run && encode(run.design) !== encode(d);
  set(
    "summary",
    d.fill +
      " g " +
      d.gas +
      " · " +
      d.water +
      " mL water · " +
      mass +
      " g payload" +
      (changed ? " · Unsaved changes to rig" : ""),
  );
  set("launch", changed ? "Launch new design ↑" : "Launch flight ↑");
}
function dialog(title) {
  set("dialogTitle", title);
  $("contents").replaceChildren();
  $("dialog").showModal();
  return $("contents");
}
$("close").onclick = () => $("dialog").close();
$("reset").onclick = () => load(starter($("mission").value));
$("reroll").onclick = () => {
  $("seed").value = crypto.getRandomValues(new Uint32Array(1))[0];
  update();
};
$("copyRules").onclick = () => {
  if (!$("workshop").reportValidity()) return;
  const d = design();
  book.setup = { drain: d.drain, vent: d.vent, water: d.water };
  persist();
  $("pasteRules").hidden = false;
  set("copyRules", "Setup saved ✓");
};
$("pasteRules").onclick = () => {
  const s = book.setup;
  $("water").value = s.water;
  for (const [port, r] of [
    ["drain", s.drain],
    ["vent", s.vent],
  ]) {
    if (port === "vent" && r.source !== "off") $("valve").checked = true;
    const part = cfg.sources[r.source][2];
    if (part) {
      $(part).checked = true;
      $("battery").checked = true;
    }
  }
  setRules(s);
  update();
};
function record(r) {
  const d = r.design;
  const entry = {
    code: encode(d),
    label: presets[d.mission].title + " · " + d.fill + " g · " + resultText(r),
  };
  if (r.won) book.wins[d.mission] = entry;
  book.finds = [...new Set([...book.finds, ...r.discoveries])];
  book.recent = [
    entry,
    ...book.recent.filter((item) => item.code !== entry.code),
  ].slice(0, 10);
  if (d.mission === "sunset" && r.best > (book.best[d.seed]?.seconds || 0))
    book.best[d.seed] = { ...entry, seconds: r.best };
  persist();
}
function entryRow(parent, item, remove = false) {
  const row = make("div", "");
  row.className = "log";
  row.append(
    make("strong", item.label),
    make("br", ""),
    button("Load & replay", () => {
      $("dialog").close();
      restore(item.code);
    }),
  );
  if (remove)
    row.append(
      button("Remove", () => {
        book.saved = book.saved.filter((v) => v !== item);
        persist();
        row.remove();
      }),
    );
  parent.append(row);
}
$("library").onclick = () => {
  const box = dialog("Blueprints");
  box.append(
    make(
      "p",
      persistent
        ? "Saved on this device. Load a flight to copy and modify it."
        : "Storage unavailable. Saves will last for this session only.",
    ),
  );
  const code = document.createElement("input");
  code.placeholder = "Paste a flight code or link";
  code.setAttribute("aria-label", "Flight code");
  box.append(
    code,
    button("Open flight", () => {
      $("dialog").close();
      restore(code.value.trim().split("#").at(-1));
    }),
  );
  for (const item of book.saved) entryRow(box, item, true);
};
$("save").onclick = () => {
  const box = dialog("Save flown blueprint");
  const name = document.createElement("input");
  name.maxLength = 70;
  name.value = presets[run.design.mission].title + " · " + resultText(run);
  name.setAttribute("aria-label", "Blueprint name");
  box.append(
    make(
      "p",
      "This saves the balloon, connections and weather from the displayed flight.",
    ),
    name,
    button("Save copy", () => {
      book.saved.unshift({
        code: encode(run.design),
        label: name.value.trim() || "Flight",
      });
      persist();
      $("dialog").close();
      notice(
        persistent
          ? "Saved to Blueprints."
          : "Saved for this session only. Local storage unavailable.",
      );
    }),
  );
  name.select();
};
$("journal").onclick = () => {
  const box = dialog("Field logbook");
  box.append(
    make(
      "p",
      Object.keys(book.wins).length +
        " of 5 assignments complete · " +
        book.finds.length +
        " discoveries",
    ),
  );
  for (const key of cfg.missions)
    box.append(
      button((book.wins[key] ? "✓ " : "") + presets[key].title, () => {
        $("dialog").close();
        start(key);
      }),
    );
  box.append(
    make("h3", "Discoveries"),
    make(
      "p",
      book.finds.join(" · ") ||
        "Launch your own design to start recording discoveries.",
    ),
  );
  if (book.best[run.design.seed]) {
    box.append(make("h3", "Best sunset in this weather"));
    entryRow(box, book.best[run.design.seed]);
  }
  box.append(make("h3", "Recent designs"));
  for (const item of book.recent) entryRow(box, item);
};
$("share").onclick = async () => {
  const code = encode(run.design);
  if (activity) {
    try {
      await activity.share(
        code,
        presets[run.design.mission].title +
          " · " +
          resultText(run) +
          ". Can you beat my flight?",
      );
      return;
    } catch {
      notice("Discord sharing is unavailable. Send the flight code instead.");
    }
  }
  const value = embedded
    ? code
    : location.origin + location.pathname + "#" + code;
  const box = dialog("Share challenge");
  const input = document.createElement("input");
  input.readOnly = true;
  input.value = value;
  input.setAttribute("aria-label", "Share link or code");
  const copy = button("Copy", async () => {
    input.select();
    try {
      await navigator.clipboard.writeText(value);
      copy.textContent = "Copied ✓";
    } catch {
      copy.textContent = "Select and copy manually";
    }
  });
  box.append(
    make(
      "p",
      "Open this in Blueprints to replay the same design in the same weather.",
    ),
    input,
    copy,
  );
  input.select();
};

function resultText(r) {
  switch (r.design.mission) {
    case "sunset":
      return "Longest take · " + clock(r.best);
    case "campus":
      return r.status + " · " + r.drift + " m away";
    case "encore":
      return r.won
        ? "Two sunsets"
        : r.checks[0][1]
          ? "Sun returned"
          : "No return yet";
    case "sounding":
      return "Profile · " + r.sounding + " m";
    default:
      return "Peak · " + r.peak + " m";
  }
}
function explain(r) {
  const d = r.design;
  if (r.status === "No liftoff")
    return "No liftoff. Try adding lifting gas or reducing the payload.";
  if (d.mission !== "free" && !d.parts.includes("battery"))
    return "The instruments need a battery to record data.";
  if (
    ["sunset", "campus", "encore"].includes(d.mission) &&
    !d.parts.includes("camera")
  )
    return "Fit a camera to capture this view.";
  if (d.mission === "sunset") {
    const gap = r.events.find((e, i) => i && e[1] === "Sun clears the horizon");
    const delta =
      prior && prior.design.seed === d.seed ? r.best - prior.best : null;
    const change =
      delta === null
        ? ""
        : " " + (delta >= 0 ? "+" : "") + delta.toFixed(1) + " s vs last.";
    const opened =
      r.opened.drain === undefined
        ? ""
        : "Drain opened at " + clock(r.opened.drain) + ". ";
    return (
      opened +
      (gap
        ? "The Sun rose clear at " + clock(gap[0]) + ", resetting the clock."
        : r.won
          ? "You kept the Sun on the horizon."
          : "Try changing the climb rate or launch time.") +
      change
    );
  }
  if (d.mission === "campus")
    return (
      "Highest photo near school was " +
      r.photo +
      " m. " +
      (r.won
        ? "You got the shot and brought it home."
        : r.photo < 60
          ? "Can you climb faster before drifting away?"
          : "Can you shorten the flight without losing the shot?")
    );
  if (d.mission === "encore")
    return r.won
      ? "Your climb brought the Sun back into view. Find its return in the flight report."
      : "Launch just after dark and climb quickly to see farther over the horizon.";
  if (d.mission === "sounding")
    return !d.parts.includes("weather_sensor")
      ? "Fit a weather sensor."
      : r.won
        ? "Profile recovered. Check the instruments along the way."
        : "Try a longer valve opening once you have a reading at 500 m.";
  return (
    r.status +
    " · " +
    r.drift +
    " m from launch. " +
    (r.burst ? "The balloon burst." : "Try your design in new weather.")
  );
}
function jump(t) {
  pause();
  index = run.points.findIndex((p) => p.t >= t);
  if (index < 0) index = run.points.length - 1;
  if (index < run.points.length - 1) set("play", "Resume");
  draw();
}
function draw() {
  if (!run) return;
  const d = run.design,
    p = run.points[index],
    end = run.points.at(-1);
  render($("scene"), $("trace"), run, prior, index, sky);
  set("view", sky ? "Horizon ⇄" : "Flight path ⇄");
  $("phase").parentElement.hidden = !sky;
  set(
    "alt",
    Math.round(p.h) +
      " m" +
      (sky ? "" : " ↑ · " + Math.round(Math.abs(p.x)) + " m away"),
  );
  const phase =
    p.z >= 1 ? "Above horizon" : p.z <= -1 ? "Below horizon" : "On horizon";
  set("phase", phase);
  const opened = run.opened.drain;
  const left =
    opened === undefined
      ? 1
      : 1 - Math.min(1, Math.max(0, p.t - opened) / d.drain.seconds);
  set(
    "remaining",
    d.water ? Math.round(d.water * left ** 2) + " mL left" : p.gas + " g gas",
  );
  set("clock", clock(p.t) + " / " + clock(end.t));
  set(
    "streak",
    d.mission === "sunset" ? "Take " + clock(p.streak) : p.v + " m/s",
  );
  $("seek").value = index;
  $("seek").setAttribute("aria-valuetext", clock(p.t));
  const values = [
    ["Altitude", p.h.toFixed(1) + " m"],
    ["Drift", p.x.toFixed(1) + " m"],
    ["Climb", p.v + " m/s"],
    ["Gas", p.gas + " g"],
  ];
  if (d.parts.includes("battery")) values.push(["Battery", p.battery + "%"]);
  if (p.battery > 0) {
    if (d.parts.includes("weather_sensor"))
      values.push(
        ["Pressure", p.pressure + " hPa"],
        ["Air", p.temperature + " °C"],
      );
    if (d.parts.includes("camera") || d.parts.includes("light"))
      values.push(["Sunlight", p.light + "%"]);
    if (d.parts.includes("light"))
      values.push([
        "Sun angle",
        Math.abs(p.z) < 1 ? ((p.z * 16) / 60).toFixed(3) + "°" : "Off scale",
      ]);
  }
  $("metrics").replaceChildren(
    ...values.map(([key, value]) => {
      const dl = make("dl", "");
      dl.append(make("dt", key), make("dd", value));
      return dl;
    }),
  );
}
function pause() {
  cancelAnimationFrame(playing);
  playing = null;
  set("play", "Replay");
}
function frame(now) {
  if (!playing) return;
  const elapsed = ((now - started) / 1000) * step;
  while (index < run.points.length - 1 && run.points[index + 1].t <= elapsed)
    index++;
  draw();
  if (index === run.points.length - 1) pause();
  else playing = requestAnimationFrame(frame);
}
function play() {
  if (playing) {
    pause();
    set("play", "Resume");
    return;
  }
  if ($("play").textContent === "Replay" || index >= run.points.length - 1)
    index = 0;
  step = Math.max(0.1, run.points.at(-1).t / 14);
  started = performance.now() - (run.points[index].t / step) * 1000;
  playing = requestAnimationFrame(frame);
  set("play", "Pause");
}
$("play").onclick = play;
$("view").onclick = () => {
  sky = !sky;
  draw();
};
$("seek").oninput = () => {
  pause();
  index = +$("seek").value;
  if (index < run.points.length - 1) set("play", "Resume");
  draw();
};
new ResizeObserver(draw).observe($("scene"));
function showFlight(kind) {
  const d = run.design;
  sky = ["sunset", "encore"].includes(d.mission);
  $("seek").max = run.points.length - 1;
  const label =
    kind === "launch"
      ? run.won
        ? "Challenge cleared"
        : "Try again"
      : kind === "reference"
        ? "Reference flight"
        : "Shared replay";
  set("score", resultText(run));
  set("status", label);
  $("status").classList.toggle("won", run.won);
  set("lesson", explain(run));
  set(
    "comparison",
    prior
      ? prior.design.seed === d.seed
        ? "Dashed · previous flight"
        : "Dashed · different weather"
      : "Altitude over time",
  );
  const report = $("report");
  report.replaceChildren(
    make(
      "p",
      run.status +
        " · Peak " +
        run.peak +
        " m · " +
        run.drift +
        " m away · Seed " +
        d.seed,
    ),
  );
  if (run.discoveries.length)
    report.append(make("p", "Discoveries · " + run.discoveries.join(" · ")));
  if (run.burst) report.append(make("p", "The envelope burst."));
  if (run.fill !== d.fill)
    report.append(
      make("p", "The fill limit reduced the gas load to " + run.fill + " g."),
    );
  for (const [task, ok] of run.checks)
    report.append(make("p", (ok ? "✓ " : "○ ") + task));
  for (const port of ["drain", "vent"]) {
    if (d[port].source !== "off" && run.opened[port] === undefined)
      report.append(
        make(
          "p",
          signals[d[port].source] + " did not trigger the " + port + ".",
        ),
      );
  }
  for (const [time, event] of run.events) {
    const action = button(clock(time) + " · " + event, () => {
      jump(time);
      $("flight").scrollIntoView({ block: "nearest" });
    });
    action.className = "link";
    report.append(action);
  }
  for (const note of run.notes) report.append(make("p", note));
  $("next").hidden = kind !== "launch" || !run.won;
  index = sky
    ? run.points.findIndex((p) => p.t >= Math.min(260, run.points.at(-1).t / 2))
    : run.points.length - 1;
  draw();
  update();
  if (kind === "launch") {
    $("flight").scrollIntoView({ block: "nearest" });
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      index = 0;
      play();
    }
  }
}
function busy(value) {
  for (const id of [
    "mission",
    "play",
    "share",
    "save",
    "journal",
    "library",
    "next",
    "seek",
    "view",
  ])
    $(id).disabled = value || (!run && id !== "mission");
  $("workshop").querySelector("fieldset").disabled = value;
  if (value) set("launch", "Simulating…");
  else update();
}
async function simulate(d, kind) {
  const request = ++sequence;
  pause();
  busy(true);
  try {
    const res = await fetch("/api/flight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(d),
    });
    if (!res.ok)
      throw Error(
        res.status === 503
          ? "Launch pads busy. Try again in a moment."
          : "Check your blueprint settings and try again.",
      );
    const data = await res.json();
    if (request !== sequence) return;
    prior = run?.design.mission === d.mission ? run : null;
    run = { ...data, design: d };
    load(d);
    if (kind === "launch") record(run);
    showFlight(kind);
  } catch (err) {
    if (request !== sequence) return;
    if (run && kind !== "launch") load(run.design);
    notice("Flight unavailable. " + err.message);
  } finally {
    if (request === sequence) busy(false);
  }
}
function start(mission) {
  const d = starter(mission);
  load(d);
  page(
    mission === "sunset" || mission === "sounding"
      ? "signals"
      : mission === "encore"
        ? "weather"
        : "rig",
  );
  return simulate(d, "reference");
}
function restore(code) {
  try {
    const d = decode(code);
    page("rig");
    return simulate(d, "replay");
  } catch {
    notice(
      "Could not read this flight code. Choose a blueprint or start a new flight.",
    );
  }
}
$("mission").onchange = () => start($("mission").value);
$("next").onclick = () =>
  start(
    cfg.missions[
      (cfg.missions.indexOf(run.design.mission) + 1) % cfg.missions.length
    ],
  );
$("workshop").onsubmit = (e) => {
  e.preventDefault();
  notice("");
  simulate(design(), "launch");
};
async function init() {
  cfg = await (await fetch("/api/config")).json();
  configure();
  let code = location.hash.slice(1);
  if (embedded) {
    try {
      const { connect } = await import("/dist/activity.js");
      activity = await connect(cfg.clientId);
      code = activity.code || code;
      set("platform", "Discord Activity");
    } catch {
      notice(
        "Discord could not connect. You can still fly and share flight codes.",
      );
      code = new URLSearchParams(location.search).get("custom_id") || code;
    }
  }
  load(starter("sunset"));
  if (code) await restore(code);
  if (!run) await start("sunset");
}
init().catch(() =>
  notice("The workshop could not load. Check your connection and reload."),
);
