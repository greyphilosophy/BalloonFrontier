import { encode } from "./blueprint.js";

export const research = [
  {
    finding: "Weather profile",
    source: "wind",
    title: "Wind switch",
    hint: "Record conditions above 500 m with a powered weather sensor.",
    effect: "Open a valve when the east–west wind reaches your chosen speed.",
  },
  {
    finding: "Close to home",
    source: "descent",
    title: "Descent switch",
    hint: "Bring a flight down safely within 100 m of launch.",
    effect:
      "Respond to a fall using the weather sensor as a vertical speed switch.",
  },
];
export function openJournal(storage) {
  const key = "frontier-v1";
  const data = {
    saved: [],
    finds: [],
    wins: {},
    best: {},
    recent: [],
    inventions: [],
    records: {},
    flights: 0,
  };
  let persistent = true;
  try {
    const prior = JSON.parse(storage().getItem(key));
    if (prior) {
      for (const field of ["saved", "recent", "finds", "inventions"])
        if (Array.isArray(prior[field])) data[field] = prior[field];
      for (const field of ["wins", "best", "records", "setup"])
        if (prior[field] && typeof prior[field] === "object")
          data[field] = prior[field];
      data.flights = prior.flights ?? data.recent.length;
    }
  } catch {
    persistent = false;
  }
  function persist() {
    try {
      storage().setItem(key, JSON.stringify(data));
    } catch {
      persistent = false;
    }
  }
  function save(design, name) {
    const revision = data.saved.reduce(
      (next, item) =>
        item.label === name ? Math.max(next, (item.revision || 1) + 1) : next,
      1,
    );
    const entry = { label: name, code: encode(design), revision };
    data.saved.unshift(entry);
    persist();
    return entry;
  }
  function record(run, label) {
    const d = run.design;
    data.flights++;
    const entry = {
      label,
      code: encode(d),
      number: data.flights,
      frame: run.frame,
      finds: run.discoveries,
      inventions: run.inventions,
    };
    data.recent.unshift(entry);
    data.recent.length = Math.min(40, data.recent.length);
    const fresh = [];
    for (const [field, results] of [
      ["finds", run.discoveries],
      ["inventions", run.inventions],
    ]) {
      for (const name of results) {
        if (data[field].includes(name)) continue;
        data[field].push(name);
        fresh.push(name);
      }
    }
    for (const [id, outcome] of Object.entries(run.contracts)) {
      if (outcome.won) data.wins[id] = entry;
    }
    if (run.status !== "No liftoff") {
      for (const [key, score] of Object.entries({
        peak: run.peak,
        drift: run.drift,
        best: run.best,
      })) {
        if (score > (data.records[key]?.score || 0))
          data.records[key] = { ...entry, score };
      }
      if (run.best > (data.best[d.seed]?.seconds || 0))
        data.best[d.seed] = { ...entry, seconds: run.best };
    }
    persist();
    return fresh;
  }
  return {
    data,
    record,
    persist,
    save,
    get persistent() {
      return persistent;
    },
  };
}
