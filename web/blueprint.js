// Stable v1 wire order. One blueprint fits in a Discord Activity custom_id.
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
  source: ["off", "launch", "timer", "altitude", "camera", "light", "pressure"],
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
    title: "Open skies",
    brief:
      "Choose a target altitude, build whatever you like and see where the winds take you.",
    settings: {},
  },
};
export function starter(mission) {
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
export function encode(d) {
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
export function decode(code) {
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
  if (read(0) !== 1 || encode(design) !== code)
    throw Error("Unsupported blueprint.");
  return design;
}
