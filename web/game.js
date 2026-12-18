import { drawBench } from "./bench.js";
import { openJournal, research } from "./journal.js";
import { encode, decode, presets, rule, blank, example } from "./blueprint.js";
import { render, renderPhoto } from "./replay.js";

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
  wind: "Wind speed",
  descent: "Descent rate",
  off: "Disconnected",
  launch: "At launch",
  timer: "Timer",
  altitude: "Altitude switch",
  camera: "Camera feed",
  light: "Light sensor",
  pressure: "Air pressure",
};
const thresholdNames = {
  wind: "Wind (m/s)",
  descent: "Fall rate (m/s)",
  timer: "Delay (s)",
  altitude: "At height (m)",
  camera: "Below light (%)",
  light: "Below light (%)",
  pressure: "Below (hPa)",
};
const defaults = {
  wind: 6,
  descent: 1,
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
const journal = openJournal(() => localStorage),
  book = journal.data,
  persist = journal.persist;
const hardwareFields = ["fill", "count", "water"];
const launchFields = [
  "date",
  "clock",
  "site",
  "profile",
  "seed",
  "contracts",
  "goal",
];
let plan = {},
  parentDesign = null,
  loading = true;
const query = new URLSearchParams(location.search);
if (embedded && query.get("platform") === "mobile")
  document.documentElement.classList.add("discord-mobile");
function solar(seconds) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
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
  for (const [key, [city, lat]] of Object.entries(cfg.sites))
    $("site").add(
      new Option(
        city + " · " + Math.abs(lat) + "° " + (lat < 0 ? "S" : "N"),
        key,
      ),
    );
  for (const key of cfg.sizes)
    $("size").add(
      new Option(
        key === "standard" ? "Standard · 10 m³" : key.slice(1) + " inches",
        key,
      ),
    );
  for (const key of cfg.gases)
    $("gas").add(new Option(key[0].toUpperCase() + key.slice(1), key));
  for (const key of hardwareFields) limit($(key), cfg.fields[key]);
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
  $("size").onchange = () => chooseSize($("size").value);
  $("gas").onchange = update;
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
    ...plan,
    gas: $("gas").value,
    size: $("size").value,
    parts: Object.keys(cfg.parts).filter((key) => $(key).checked),
    drain: wiring("drain"),
    vent: wiring("vent"),
  };
  for (const key of hardwareFields) d[key] = +$(key).value;
  return d;
}
function setRules(d) {
  for (const port of ["drain", "vent"]) {
    $(port).value = d[port].source;
    $(port + "Value").value = d[port].threshold;
    $(port + "Seconds").value = d[port].seconds;
  }
}
function showBench() {
  pause();
  $("bench").hidden = false;
  $("flight").hidden = $("data").hidden = true;
}
function chooseSize(size) {
  const first = !$("gas").value;
  $("size").value = size;
  if (first && size) {
    $("gas").value = "helium";
    $("fill").value = {
      s36: 85,
      s55: 170,
      s70: 350,
      standard: 900,
      s100: 950,
      s150: 1600,
    }[size];
  }
  if (!size) {
    $("gas").value = "";
    $("fill").value = 0;
    $("count").value = 1;
  }
  update();
}
function load(d, parent = null) {
  parentDesign = parent;
  plan = Object.fromEntries(launchFields.map((k) => [k, d[k]]));
  for (const field of ["gas", "size", ...hardwareFields])
    $(field).value = d[field];
  for (const key in cfg.parts) $(key).checked = d.parts.includes(key);
  setRules(d);
  page("rig");
  update();
}
function unlocked(source) {
  const study = research.find((r) => r.source === source);
  return !study || book.finds.includes(study.finding);
}
function refreshSignals() {
  for (const key of ["drain", "vent"]) {
    for (const opt of $(key).options) {
      opt.disabled = opt.value !== $(key).value && !unlocked(opt.value);
      opt.textContent =
        signals[opt.value] + (opt.disabled ? " · Research" : "");
    }
  }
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
  showBench();
  refreshSignals();
  const built = !!d.size;
  const ready = !!(built && d.gas && d.fill > 0 && d.count > 0);
  const shell = cfg.shells[d.size] || 0;
  const n = Math.max(0, d.count || 0);
  const volume = d.fill * n;
  const lift = Math.round(
    volume * ({ helium: 6.24, hydrogen: 13.37, air: 0 }[d.gas] || 0) -
      mass -
      n * shell,
  );
  for (const key of ["count", "fill", "gas"]) $(key).disabled = !built;
  $("save").disabled = $("launch").disabled = loading || !ready;
  $("add").hidden = built;
  $("quickLaunch").hidden = !ready;
  $("totals").hidden = !built;
  $("last").hidden = !run;
  set(
    "mode",
    !d.contracts.length
      ? "Free flight"
      : d.contracts.length === 1
        ? "1 active goal"
        : d.contracts.length + " active goals",
  );
  set(
    "name",
    parentDesign?.label || (built ? "Untitled design" : "Empty workbench"),
  );
  set(
    "rigName",
    built ? n + " × " + $("size").selectedOptions[0].text : "Assembly view",
  );
  set(
    "rigCount",
    built ? d.parts.length + " fitted" + (d.water ? " + water" : "") : "",
  );
  set("place", cfg.sites[d.site][0] + " · " + solar(d.clock));
  set(
    "conditions",
    d.date +
      " · " +
      $("profile").querySelector('[value="' + d.profile + '"]').textContent,
  );
  set("padLabel", cfg.sites[d.site][0].split(",")[0] + "  ›");
  set(
    "hint",
    !built
      ? "Start with a balloon or pick a design from the Hangar."
      : !ready
        ? "Choose a gas and fill the envelope."
        : lift <= 0
          ? "Lift looks low. Try more gas, another balloon or a lighter payload."
          : d.parts.some((p) =>
                [
                  "camera",
                  "quadcopter",
                  "light",
                  "weather_sensor",
                  "electric_heater",
                ].includes(p),
              ) && !d.parts.includes("battery")
            ? "Add a battery to run the electrical equipment."
            : "Lift estimate uses standard air. Actual lift depends on weather and fill limits.",
  );
  $("totals").replaceChildren(
    ...[
      ["Gas", volume + " g"],
      ["Payload", mass + " g"],
      ["Est. lift", (lift > 0 ? "+" : "") + lift + " g"],
    ].map(([k, v]) => {
      const dl = make("dl", "");
      dl.append(make("dt", k), make("dd", v));
      return dl;
    }),
  );
  set(
    "summary",
    !built
      ? "Add a balloon to enable launch."
      : d.contracts.length
        ? d.contracts.map((key) => presets[key].title).join(" · ")
        : "Free flight · Discoveries are always on",
  );
  set("launch", loading ? "Simulating…" : "Launch flight ↑");
  $("brief").hidden = !d.contracts.length;
  $("brief").replaceChildren(
    ...d.contracts.map((k) => {
      const p = make("p", "");
      p.append(
        make("b", presets[k].title + " · "),
        k === "free" ? "Reach " + d.goal + " m." : presets[k].brief,
      );
      return p;
    }),
  );
  drawBench($("craft"), d);
}
new ResizeObserver(() => {
  if (cfg && !loading) drawBench($("craft"), design());
}).observe($("craft"));
function dialog(title) {
  set("dialogTitle", title);
  $("contents").replaceChildren();
  $("dialog").showModal();
  return $("contents");
}
$("close").onclick = () => $("dialog").close();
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
function close() {
  $("dialog").close();
}
$("add").onclick = () => {
  const box = dialog("Choose a balloon");
  box.append(
    make(
      "p",
      "Pick a latex envelope. You can adjust the gas and fill on the bench.",
    ),
  );
  const list = make("div", "");
  list.className = "grid";
  for (const k of cfg.sizes) {
    const b = button(
      k === "standard" ? "Standard · 10 m³" : k.slice(1) + " inches",
      () => {
        close();
        page("rig");
        chooseSize(k);
      },
    );
    b.append(make("small", cfg.shells[k] + " g shell"));
    list.append(b);
  }
  box.append(list);
};
$("reset").onclick = () => {
  const reset = () => {
    load({ ...blank(), ...plan });
    notice("");
  };
  if (!design().size && !design().parts.length && !design().water)
    return reset();
  const box = dialog("Clear this workbench?");
  box.append(
    make(
      "p",
      "This removes the current hardware and wiring. Saved designs, contracts and launch settings stay in place.",
    ),
    button("Clear hardware", () => {
      close();
      reset();
    }),
  );
};
$("contracts").onclick = () => {
  const box = dialog("Mission board");
  box.append(
    make(
      "p",
      "Choose any combination or fly without a contract. A flight can earn discoveries either way.",
    ),
  );
  const options = [];
  const goal = make("input", "");
  goal.type = "number";
  limit(goal, cfg.fields.goal);
  goal.value = plan.goal;
  goal.required = true;
  goal.setAttribute("aria-label", "Target altitude in metres");
  for (const key of cfg.contracts) {
    const c = make("input", "");
    c.type = "checkbox";
    c.value = key;
    c.checked = plan.contracts.includes(key);
    c.id = "contract-" + key;
    options.push(c);
    const label = make("label", "");
    label.className = "option";
    label.append(
      c,
      make("strong", presets[key].title + (book.wins[key] ? " ✓" : "")),
      make("small", presets[key].brief),
    );
    box.append(label);
    if (key === "free") {
      goal.hidden = !c.checked;
      c.onchange = () => (goal.hidden = !c.checked);
      box.append(goal);
    }
  }
  const row = make("div", "");
  row.className = "row";
  const apply = button("Apply goals", () => {
    if (!goal.hidden && !goal.reportValidity()) return;
    plan = {
      ...plan,
      contracts: options.filter((c) => c.checked).map((c) => c.value),
      goal: goal.hidden ? plan.goal : +goal.value,
    };
    close();
    update();
  });
  apply.className = "solid";
  row.append(
    button("Fly without goals", () => {
      plan = { ...plan, contracts: [] };
      close();
      update();
    }),
    apply,
  );
  box.append(row);
};
let forecast = 0;
async function showDusk() {
  const n = ++forecast;
  $("dusk").hidden = true;
  set("when", "");
  if (!$("date").validity.valid) return;
  try {
    const response = await fetch(
      "/api/sky?" +
        new URLSearchParams({ site: $("site").value, date: $("date").value }),
    );
    if (!response.ok) throw Error();
    const { sunset, polarDay } = await response.json();
    if (n !== forecast) return;
    set(
      "when",
      sunset === null
        ? polarDay
          ? "Midnight sun · no sunset"
          : "Polar night · no sunrise"
        : "Sunset · " + solar(sunset),
    );
    $("dusk").hidden = sunset === null;
    $("dusk").onclick = () => ($("time").value = solar(sunset - 120));
  } catch {
    if (n === forecast) set("when", "Sunset estimate unavailable.");
  }
}
$("pad").onclick = $("padQuick").onclick = () => {
  for (const key of ["site", "date", "profile", "seed"])
    $(key).value = plan[key];
  $("time").value = solar(plan.clock);
  $("launchPad").showModal();
  showDusk();
};
$("site").onchange = $("date").onchange = showDusk;
$("cancelPad").onclick = () => $("launchPad").close();
$("reroll").onclick = () =>
  ($("seed").value = crypto.getRandomValues(new Uint32Array(1))[0]);
$("padForm").onsubmit = (e) => {
  e.preventDefault();
  plan = {
    ...plan,
    site: $("site").value,
    date: $("date").value,
    clock: $("time").valueAsNumber / 1000,
    seed: +$("seed").value,
    profile: $("profile").value,
  };
  $("launchPad").close();
  update();
};
function entryRow(box, item, { saved = false } = {}) {
  const row = make("div", "");
  row.className = "log";
  row.append(make("strong", item.label), make("br", ""));
  if (saved) {
    row.append(
      make("small", "Revision " + (item.revision || 1)),
      make("br", ""),
      button("Edit", () => {
        close();
        load(decode(item.code), item);
      }),
      button("Duplicate", () => {
        close();
        load(decode(item.code), { label: item.label + " copy", revision: 0 });
      }),
      button("Remove", (e) => {
        if (e.target.textContent === "Remove") {
          e.target.textContent = "Confirm removal";
          return;
        }
        book.saved = book.saved.filter((v) => v !== item);
        persist();
        row.remove();
      }),
    );
  } else {
    row.append(
      button("Replay", () => {
        close();
        restore(item.code, false, "log");
      }),
      button("Use design", () => {
        close();
        load(decode(item.code));
      }),
    );
    if (item.frame != null)
      row.append(
        button("View photo", async () => {
          close();
          await restore(item.code, true, "log");
        }),
      );
  }
  box.append(row);
}
$("library").onclick = () => {
  const box = dialog("Hangar");
  box.append(
    make(
      "p",
      journal.persistent
        ? "Saved on this device. Each save keeps the previous revision."
        : "Storage unavailable. Saves last for this session only.",
    ),
  );
  const code = make("input", "");
  code.placeholder = "Paste a flight code or link";
  code.setAttribute("aria-label", "Flight code");
  box.append(
    code,
    button("Open flight", () => {
      close();
      restore(code.value.trim().split("#").at(-1));
    }),
  );
  for (const item of book.saved) entryRow(box, item, { saved: true });
  box.append(
    make("h3", "Example designs"),
    make(
      "p",
      "Load a design with its launch settings. Your current contracts stay in place.",
    ),
  );
  const names = {
    campus: "School photographer",
    sunset: "Leaky bottle",
    encore: "Twilight camera",
    sounding: "Weather station",
    free: "Camera carrier",
  };
  for (const [key, name] of Object.entries(names)) {
    box.append(
      button(name, () => {
        close();
        const rig = example(key);
        load(
          { ...rig, contracts: plan.contracts, goal: plan.goal },
          { label: name, revision: 0 },
        );
        if (key === "sunset" || key === "sounding") page("signals");
      }),
    );
  }
};
$("save").onclick = () => {
  if (!$("workshop").reportValidity()) return;
  const box = dialog("Save design");
  const name = make("input", "");
  name.setAttribute("aria-label", "Design name");
  name.maxLength = 60;
  name.value = parentDesign?.label || "Prototype " + (book.saved.length + 1);
  const save = button("Save to hangar", () => {
    if (!name.value.trim()) {
      name.focus();
      return;
    }
    parentDesign = journal.save(design(), name.value.trim());
    close();
    set("name", parentDesign.label);
    notice(
      journal.persistent
        ? "Saved " + parentDesign.label + " · Revision " + parentDesign.revision
        : "Saved for this session only.",
    );
  });
  box.append(
    make(
      "p",
      "Keep the hardware, controls, launch conditions and optional goals together.",
    ),
    name,
    save,
  );
  name.select();
};
$("journal").onclick = () => {
  const box = dialog("Expedition log");
  box.append(
    make(
      "p",
      book.flights +
        " flights · " +
        book.finds.length +
        " discoveries · " +
        book.inventions.length +
        " inventions",
    ),
  );
  for (const [heading, entries] of [
    ["Discoveries", book.finds],
    ["Inventions", book.inventions],
    ["Completed goals", Object.keys(book.wins).map((k) => presets[k]?.title)],
  ]) {
    box.append(
      make("h3", heading),
      make("p", entries.join(" · ") || "None recorded yet."),
    );
  }
  if (Object.keys(book.records).length) {
    box.append(make("h3", "Personal records"));
    for (const [key, item] of Object.entries(book.records)) {
      entryRow(box, {
        ...item,
        label:
          {
            peak: "Highest · ",
            drift: "Farthest · ",
            best: "Longest sunset · ",
          }[key] + (key === "best" ? clock(item.score) : item.score + " m"),
      });
    }
  }
  if (book.best[plan.seed]) {
    box.append(make("h3", "Longest sunset in this weather seed"));
    entryRow(box, book.best[plan.seed]);
  }
  box.append(make("h3", "Recent flights"));
  if (!book.recent.length)
    box.append(
      make("p", "Launch from your workbench to record the first expedition."),
    );
  for (const item of book.recent) entryRow(box, item);
};
$("research").onclick = () => {
  const box = dialog("Research");
  box.append(
    make(
      "p",
      "Fly experiments to unlock new signals. They can drive either valve on a later build.",
    ),
  );
  for (const study of research) {
    box.append(
      make(
        "h3",
        study.title + (unlocked(study.source) ? " · Available" : " · Locked"),
      ),
      make("p", study.hint + " " + study.effect),
    );
    if (unlocked(study.source))
      box.append(
        button("Open controls", () => {
          close();
          page("signals");
          $("signals").scrollIntoView({ block: "nearest" });
        }),
      );
  }
  box.append(make("h3", "Atmospheric observations"));
  for (const [find, hint] of [
    [
      "Temperature inversion",
      "Can you find air that warms as you climb? Try the cool marine layer.",
    ],
    [
      "Wind shear",
      "Look for a change in wind between the ground and a higher layer.",
    ],
    [
      "Second sunset",
      "After sunset, can you climb fast enough to see the Sun return and set again?",
    ],
  ]) {
    box.append(
      make(
        "p",
        (book.finds.includes(find) ? "✓ " : "○ ") + find + " · " + hint,
      ),
    );
  }
};
$("share").onclick = async () => {
  const code = encode(run.design);
  if (activity) {
    try {
      await activity.share(
        code,
        "Balloon Frontier" +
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
  const box = dialog("Share flight");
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
      "Open this in the Hangar to replay the same design in the same weather.",
    ),
    input,
    copy,
  );
  input.select();
};

function resultText(r) {
  if (r.design.contracts.includes("sunset"))
    return "Longest take · " + clock(r.best);
  if (r.design.contracts.includes("campus"))
    return r.status + " · " + r.drift + " m away";
  return r.status === "No liftoff" ? r.status : "Peak · " + r.peak + " m";
}
function explain(r) {
  if (r.status === "No liftoff")
    return "Try more lifting gas, a larger envelope or less payload.";
  const d = r.design;
  const lines = [r.status + " · " + r.drift + " m from launch."];
  if (r.opened.drain !== undefined)
    lines.push("Drain opened at " + clock(r.opened.drain) + ".");
  if (r.opened.vent !== undefined)
    lines.push("Gas bleed at " + clock(r.opened.vent) + ".");
  if (r.best > 0) {
    const gap = r.events.find(
      ([t, label], i) => i && label === "Sun clears the horizon",
    );
    if (gap)
      lines.push(
        "The Sun rose clear at " + clock(gap[0]) + ", resetting the clock.",
      );
    if (!d.contracts.includes("sunset"))
      lines.push("Sunset take · " + clock(r.best) + ".");
    if (
      prior?.best &&
      prior.design.seed === d.seed &&
      prior.design.profile === d.profile
    ) {
      const delta = r.best - prior.best;
      lines.push((delta >= 0 ? "+" : "") + delta.toFixed(1) + " s vs last.");
    }
  }
  if (d.contracts.includes("campus"))
    lines.push("Best photo near school · " + r.photo + " m.");
  if (d.contracts.includes("sounding"))
    lines.push("Weather profile · " + r.sounding + " m.");
  if (
    d.contracts.some((k) => ["sunset", "encore", "campus"].includes(k)) &&
    (!d.parts.includes("camera") || !d.parts.includes("battery"))
  )
    lines.push("Fit a camera and a battery to record images.");
  if (
    d.contracts.includes("sounding") &&
    (!d.parts.includes("weather_sensor") || !d.parts.includes("battery"))
  )
    lines.push("Fit a weather sensor and a battery.");
  return lines.join(" ");
}
function jump(t) {
  pause();
  index = run.points.findIndex((p) => p.t >= t);
  if (index < 0) index = run.points.length - 1;
  if (index < run.points.length - 1) set("play", "Resume");
  draw();
}
function draw() {
  if (!run || $("flight").hidden) return;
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
    d.contracts.includes("sunset") || (sky && d.parts.includes("camera"))
      ? "Take " + clock(p.streak)
      : p.v + " m/s",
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
        ["E–W wind", p.wind + " m/s"],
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
$("return").onclick = () => {
  showBench();
  update();
};
$("last").onclick = () => showFlight("last");
function photo() {
  pause();
  const at = run.points.findIndex((p) => p.t === run.frame);
  if (at < 0) return;
  const box = dialog("Flight photograph");
  const picture = make("canvas", "");
  picture.className = "picture";
  const p = run.points[at];
  box.append(
    picture,
    make(
      "p",
      cfg.sites[run.design.site][0] +
        " · " +
        clock(p.t) +
        " into flight · " +
        p.h +
        " m",
    ),
  );
  renderPhoto(picture, p);
}
$("photo").onclick = photo;
function showFlight(kind, fresh = []) {
  pause();
  $("bench").hidden = true;
  $("quickLaunch").hidden = true;
  $("flight").hidden = $("data").hidden = false;
  const d = run.design;
  sky =
    d.contracts.some((k) => ["sunset", "encore"].includes(k)) || run.best > 30;
  $("seek").max = run.points.length - 1;
  const done = Object.values(run.contracts).filter(
    (result) => result.won,
  ).length;
  const label =
    kind === "log"
      ? "Logbook replay"
      : kind === "replay"
        ? "Shared replay"
        : kind === "last"
          ? "Last flight"
          : !d.contracts.length
            ? "Free flight"
            : done + " / " + d.contracts.length + " goals met";
  set("score", resultText(run));
  set("status", label);
  $("status").classList.toggle("won", !!run.won);
  set("lesson", explain(run));
  const results = $("results");
  results.replaceChildren();
  for (const [key, entry] of Object.entries(run.contracts)) {
    results.append(
      make(
        "p",
        (entry.won ? "✓ " : "○ ") +
          presets[key].title +
          " · " +
          (entry.won
            ? "Completed"
            : entry.checks
                .filter(([, ok]) => !ok)
                .map(([task]) => task)
                .join(" · ")),
      ),
    );
  }
  if (fresh.length)
    results.append(make("p", "New in the logbook · " + fresh.join(" · ")));
  for (const study of research)
    if (fresh.includes(study.finding))
      results.append(make("p", "Research unlocked · " + study.title));
  set(
    "comparison",
    prior
      ? prior.design.seed === d.seed && prior.design.profile === d.profile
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
  if (run.inventions.length)
    report.append(make("p", "Inventions · " + run.inventions.join(" · ")));
  if (run.burst) report.append(make("p", "The envelope burst."));
  if (run.fill !== d.fill * d.count)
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
  $("photo").hidden = run.frame == null;
  index = sky
    ? run.points.findIndex((p) => p.t >= Math.min(260, run.points.at(-1).t / 2))
    : run.points.length - 1;
  draw();
  if (kind === "launch") {
    $("flight").scrollIntoView({ block: "nearest" });
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      index = 0;
      play();
    }
  }
}
function busy(value) {
  loading = value;
  for (const id of [
    "pad",
    "contracts",
    "research",
    "journal",
    "library",
    "add",
    "quickLaunch",
    "return",
    "share",
    "photo",
    "play",
    "view",
    "seek",
  ])
    $(id).disabled = value;
  $("workshop").querySelector("fieldset").disabled = value;
  if (value) {
    $("save").disabled = true;
    set("launch", "Simulating…");
  }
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
          : "Check the blueprint settings and try again.",
      );
    const data = await res.json();
    if (request !== sequence) return false;
    prior = run;
    run = { ...data, design: d };
    const fresh =
      kind === "launch"
        ? journal.record(run, cfg.sites[d.site][0] + " · " + resultText(run))
        : [];
    busy(false);
    if (kind === "replay" || kind === "log") load(d);
    else update();
    showFlight(kind, fresh);
    if (!journal.persistent)
      notice("Storage unavailable. Progress will last for this session only.");
    return true;
  } catch (err) {
    if (request !== sequence) return false;
    busy(false);
    update();
    notice("Flight unavailable. " + err.message);
    return false;
  }
}
async function restore(code, openPhoto = false, kind = "replay") {
  try {
    const d = decode(code);
    if ((await simulate(d, kind)) && openPhoto && run.frame != null) photo();
  } catch {
    notice(
      "Could not read this flight code. Start a new design or open the Hangar.",
    );
  }
}
$("workshop").onsubmit = (e) => {
  e.preventDefault();
  if (loading || $("launch").disabled) return;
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
  busy(false);
  load(blank());
  if (code) await restore(code);
}
init().catch(() =>
  notice("The workshop could not load. Check your connection and reload."),
);
