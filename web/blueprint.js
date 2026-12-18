// Stable wire order. One blueprint fits in a Discord Activity custom_id.
// Do not reorder existing choices when extending the workshop.
const choices = {
  mission: ["campus", "sunset", "encore", "sounding", "free"],
  size: ["standard", "s36", "s55", "s70", "s100", "s150"],
  gas: ["helium", "hydrogen", "air"],
  parts: [
    "camera",
    "battery",
    "quadcopter",
    "valve",
    "weather_sensor",
    "light",
    "electric_heater",
  ],
  source: [
    "off",
    "launch",
    "timer",
    "altitude",
    "camera",
    "light",
    "pressure",
    "wind",
    "descent",
  ],
  site: [
    "aberdeen",
    "honolulu",
    "singapore",
    "reykjavik",
    "tromso",
    "capetown",
    "sydney",
  ],
  profile: ["seeded", "marine", "shear"],
};
export const rule = (source = "off", threshold = 0, seconds = 120) => ({
  source,
  threshold,
  seconds,
});
export const presets = {
  campus: {
    title: "The whole campus",
    brief:
      "Take a photo from at least 60 m up while still within 150 m of school. Land safely within 350 m.",
    settings: {
      seed: 2830946963,
      fill: 968,
      size: "standard",
      parts: ["camera", "battery", "quadcopter"],
    },
  },
  sunset: {
    title: "One continuous sunset",
    brief:
      "Film the Sun touching the ocean for 7 min 20 sec. If it rises clear of the water or slips below it, the clock resets.",
    settings: { water: 1000, drain: rule("timer", 30) },
  },
  encore: {
    title: "A second sunset",
    brief:
      "Watch the Sun disappear, then film it coming back and setting again. Try changing when you launch.",
    settings: { offset: 90, fill: 1600 },
  },
  sounding: {
    title: "Bring back the weather",
    brief:
      "Record a weather reading at 500 m or higher and land safely before the 15-minute flight ends.",
    settings: {
      parts: ["weather_sensor", "battery", "valve"],
      vent: rule("altitude", 500, 30),
    },
  },
  free: {
    title: "Personal altitude target",
    brief:
      "Choose a target altitude, build whatever you like and see where the winds take you.",
    settings: {},
  },
};
function classic(mission) {
  return structuredClone({
    mission,
    gas: "helium",
    size: "s150",
    fill: 1600,
    parts: ["camera", "battery"],
    water: 0,
    offset: -125,
    seed: 1449661400,
    goal: 1000,
    drain: rule(),
    vent: rule("off", 0, 10),
    ...presets[mission].settings,
  });
}
function encodeOld(d) {
  const index = (key, value) => choices[key].indexOf(value);
  const port = ({ source, threshold, seconds }) => [
    index("source", source),
    threshold,
    seconds,
  ];
  const flags = d.parts.reduce((bits, p) => bits | (1 << index("parts", p)), 0);
  const words = [
    1,
    index("mission", d.mission),
    index("size", d.size),
    index("gas", d.gas),
    flags,
    d.fill,
    d.water,
    d.offset + 300,
    d.goal,
    d.seed >>> 16,
    d.seed & 65535,
    ...port(d.drain),
    ...port(d.vent),
  ];
  const bytes = words.flatMap((n) => [n >>> 8, n & 255]);
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
function decodeOld(code) {
  if (!/^[\w-]{46}$/.test(code)) throw Error("Invalid flight code.");
  const raw = atob(code.replaceAll("-", "+").replaceAll("_", "/"));
  const read = (i) => raw.charCodeAt(2 * i) * 256 + raw.charCodeAt(2 * i + 1);
  const port = (i) => rule(choices.source[read(i)], read(i + 1), read(i + 2));
  const design = {
    mission: choices.mission[read(1)],
    size: choices.size[read(2)],
    gas: choices.gas[read(3)],
    parts: choices.parts.filter((p, i) => read(4) & (1 << i)),
    fill: read(5),
    water: read(6),
    offset: read(7) - 300,
    goal: read(8),
    seed: read(9) * 65536 + read(10),
    drain: port(11),
    vent: port(14),
  };
  if (read(0) !== 1 || encodeOld(design) !== code)
    throw Error("Unsupported blueprint.");
  return design;
}

// A new design carries launch settings separately from accepted work.
export function blank() {
  return {
    size: "",
    gas: "",
    count: 1,
    fill: 0,
    parts: [],
    water: 0,
    drain: rule(),
    vent: rule("off", 0, 10),
    contracts: [],
    goal: 1000,
    site: "aberdeen",
    date: "2026-03-20",
    clock: 43200,
    profile: "seeded",
    seed: 1449661400,
  };
}
function upgrade({ mission, offset, ...rig }) {
  return { ...blank(), ...rig, contracts: [mission], clock: 64894 + offset };
}
export function example(key) {
  return { ...upgrade(classic(key)), contracts: [] };
}
const day = 86400000,
  epoch = Date.UTC(2000, 0, 1);
function mask(list, selected) {
  return list.reduce(
    (n, key, i) => (selected.includes(key) ? n | (1 << i) : n),
    0,
  );
}
const unpack = (list, bits) => list.filter((_, i) => bits & (1 << i));
export function encode(d) {
  const port = ({ source, threshold, seconds }) => [
    choices.source.indexOf(source),
    threshold,
    seconds,
  ];
  const words = [
    2,
    mask(choices.mission, d.contracts),
    choices.size.indexOf(d.size),
    choices.gas.indexOf(d.gas),
    mask(choices.parts, d.parts),
    d.fill,
    d.water,
    d.count,
    d.goal,
    d.seed >>> 16,
    d.seed & 65535,
    ...port(d.drain),
    ...port(d.vent),
    choices.site.indexOf(d.site),
    (Date.parse(d.date) - epoch) / day,
    d.clock & 65535,
    2 * choices.profile.indexOf(d.profile) + (d.clock >>> 16),
  ];
  return btoa(String.fromCharCode(...words.flatMap((n) => [n >>> 8, n & 255])))
    .replaceAll("+", "-")
    .replaceAll("/", "_");
}
export function decode(code) {
  if (/^[\w-]{46}$/.test(code)) return upgrade(decodeOld(code));
  if (!/^[\w-]{56}$/.test(code)) throw Error("Invalid flight code.");
  const raw = atob(code.replaceAll("-", "+").replaceAll("_", "/"));
  const read = (i) => raw.charCodeAt(2 * i) * 256 + raw.charCodeAt(2 * i + 1);
  const port = (i) => rule(choices.source[read(i)], read(i + 1), read(i + 2));
  const d = {
    contracts: unpack(choices.mission, read(1)),
    size: choices.size[read(2)],
    gas: choices.gas[read(3)],
    parts: unpack(choices.parts, read(4)),
    fill: read(5),
    water: read(6),
    count: read(7),
    goal: read(8),
    seed: read(9) * 65536 + read(10),
    drain: port(11),
    vent: port(14),
    site: choices.site[read(17)],
    date: new Date(epoch + read(18) * day).toISOString().slice(0, 10),
    clock: read(19) + (read(20) & 1) * 65536,
    profile: choices.profile[read(20) >>> 1],
  };
  if (read(0) !== 2 || !d.drain.source || !d.vent.source || encode(d) !== code)
    throw Error("Unsupported blueprint.");
  return d;
}
