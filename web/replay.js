function mix(a, b, t) {
  return (
    "rgb(" + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",") + ")"
  );
}
function sunset(c, W, H, point) {
  const pi = Math.PI,
    radius = 1,
    lo = 0,
    now = point.t,
    clamp = (x) => Math.max(0, Math.min(1, x));
  if (!W || !H) return;
  const alt = point.z,
    top = alt + 1,
    day = clamp((alt - 1) / 12),
    night = clamp((-alt - 1) / 14),
    r = H * (0.207 - 0.115 * day),
    Y = Math.round(H * 0.67),
    X = W * 0.5,
    sy = Math.max(H * 0.2, Y - (alt * r) / radius);
  const light = clamp(0.67 + (top / radius) * 0.35),
    visible = clamp((top / radius) * 2.9),
    elapsed = (now - lo) / 60;
  let seed = 313;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function fill(a, b, w, l, col) {
    c.fillStyle = col;
    c.fillRect(a, b, w, l);
  }
  function disc(a, b, s, col) {
    c.beginPath();
    c.arc(a, b, s, 0, 2 * pi);
    c.fillStyle = col;
    c.fill();
  }
  const sky = c.createLinearGradient(0, 0, 0, Y);
  sky.addColorStop(0, mix([19, 25, 57], [65, 58, 111], light));
  sky.addColorStop(0.43, mix([50, 47, 85], [203, 94, 114], light));
  sky.addColorStop(0.8, mix([118, 63, 99], [255, 143, 73], light));
  sky.addColorStop(1, mix([210, 90, 88], [255, 206, 108], light));
  fill(0, 0, W, Y, sky);
  if (day || night) {
    const tint = c.createLinearGradient(0, 0, 0, Y);
    tint.addColorStop(0, day ? "#215382" : "#0d1635");
    tint.addColorStop(1, day ? "#a7deeb" : "#34416a");
    c.globalAlpha = day || night;
    fill(0, 0, W, Y, tint);
    c.globalAlpha = 1;
  }
  for (let i = 0; i < 80; i++) {
    let sx = rand() * W,
      sy = rand() * Y * 0.65;
    disc(
      sx,
      sy,
      rand() * 0.62 + 0.22,
      "rgba(248,237,207," + (0.64 * (1 - light) + 0.06) + ")",
    );
  }
  let glow = c.createRadialGradient(X, sy, 0, X, sy, r * 3.75);
  glow.addColorStop(0, "rgba(255,244,157,.97)");
  glow.addColorStop(0.31, "rgba(255,182,61,.51)");
  glow.addColorStop(1, "rgba(255,151,84,0)");
  fill(0, 0, W, Y, glow);
  for (let j = 0; j < 36; j++) {
    const length = (0.025 + rand() * 0.23) * W,
      side = j % 2 ? W * 0.69 : -W * 0.12,
      x = side + rand() * W * 0.23 + elapsed * 0.82,
      y = rand() * Y * 0.84;
    c.fillStyle =
      day > 0.5
        ? "rgba(255,255,255,.22)"
        : j % 3
          ? "rgba(255,172,138,.17)"
          : "rgba(64,38,91,.2)";
    c.beginPath();
    c.ellipse(x, y, length, rand() * 2.2 + 0.45, 0.015, 0, 2 * pi);
    c.fill();
  }
  const sun = c.createLinearGradient(0, sy - r, 0, sy + r);
  sun.addColorStop(0, "#fffed2");
  sun.addColorStop(0.6, "#ffed94");
  sun.addColorStop(1, "#ffad4d");
  c.save();
  c.beginPath();
  c.rect(0, 0, W, Y);
  c.clip();
  c.shadowBlur = 18;
  c.shadowColor = "#ffe06d";
  disc(X, sy, r, sun);
  c.restore();
  const sea = c.createLinearGradient(0, Y, 0, H);
  sea.addColorStop(0, mix([94, 55, 100], [217, 108, 92], light));
  sea.addColorStop(0.24, mix([49, 47, 93], [137, 78, 113], light));
  sea.addColorStop(1, "#131a37");
  fill(0, Y, W, H - Y, sea);
  c.globalAlpha = day || night;
  fill(0, Y, W, H - Y, day ? "#287197" : "#141a39");
  c.globalAlpha = 1;
  for (let i = 0; i < 1050; i++) {
    const q = rand(),
      u = rand(),
      xx = u * W,
      yy = Y + q * q * (H - Y),
      v = Math.sin(now * 0.018 + q * 46 + i) * 0.5 + 0.5;
    const sparkle =
      Math.exp(-Math.pow((xx - X) / (r * (0.52 + q * 0.45)), 2)) *
      (0.35 + 0.65 * visible) *
      (1 - night);
    let len = rand() * (4 + q * 17);
    c.globalAlpha = (1 - q * 0.66) * (0.16 + v * 0.78);
    fill(
      xx - len / 2 + v * 3,
      yy,
      len,
      0.35 + q * 1.1,
      sparkle > rand() ? "#ffda85" : i % 3 ? "#492f5a88" : "#ffc69468",
    );
  }
  c.globalAlpha = 1;
  for (let j = 0; j < 2; j++) {
    c.save();
    if (j) {
      c.translate(W, 0);
      c.scale(-1, 1);
    }
    for (let k = 0; k < 2; k++) {
      const extent = W * (0.29 - 0.095 * k - 0.065 * j),
        bottom = Y + 6 + k * 9;
      c.beginPath();
      c.moveTo(0, bottom);
      for (let x = 0; x <= extent; x += 2) {
        const rise =
          (1 - x / extent) *
          (22 + k * 10 + 5 * Math.sin(0.12 * x + 3 * j) + rand() * 7);
        c.lineTo(x, bottom - rise);
      }
      c.closePath();
      c.fillStyle = k ? "#27213c" : "#513455";
      c.fill();
    }
    c.restore();
  }
}
function landscape(c, w, h, point, run, prior) {
  const campus = run.design.contracts.includes("campus");
  const ground = h - 33;
  const range = Math.max(
    480,
    ...run.points.map((p) => Math.abs(p.x)),
    ...(prior?.points.map((p) => Math.abs(p.x)) || []),
  );
  const ceiling = Math.max(115, run.peak, prior?.peak || 0);
  const x = (m) => 26 + ((w - 52) * Math.abs(m)) / range,
    y = (m) => ground - (m * (ground - 74)) / ceiling;
  function rect(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function line(x1, y1, x2, y2, ink, wide = 1, dash = []) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.strokeStyle = ink;
    c.lineWidth = wide;
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  }
  function disc(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  function poly(pts, col) {
    c.fillStyle = col;
    c.beginPath();
    for (const [a, b] of pts) c.lineTo(a, b);
    c.closePath();
    c.fill();
  }
  function text(s, a, b, align = "left", size = 12, col = "#fff9ec") {
    c.font = "600 " + size + "px system-ui,sans-serif";
    c.textAlign = align;
    c.textBaseline = "middle";
    c.fillStyle = col;
    c.fillText(s, a, b);
  }

  const sky = c.createLinearGradient(0, 0, 0, ground);
  const light = Math.max(0, Math.min(1, (point.z + 3) / 6));
  sky.addColorStop(0, mix([16, 22, 56], [34, 86, 138], light));
  sky.addColorStop(0.5, mix([43, 53, 91], [104, 170, 202], light));
  sky.addColorStop(
    0.82,
    point.z > 3 ? "#a6d3e7" : mix([61, 67, 106], [217, 152, 130], light),
  );
  sky.addColorStop(
    1,
    point.z > 3 ? "#e8f1e8" : mix([100, 82, 119], [255, 211, 146], light),
  );
  rect(0, 0, w, h, sky);
  let seed = 457;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const sx = w * 0.842,
    sy = Math.max(h * 0.24, ground - 30 - 16 * point.z);
  let halo = c.createRadialGradient(sx, sy, 0, sx, sy, 82);
  halo.addColorStop(0, "#ffce78aa");
  halo.addColorStop(1, "#ffc27400");
  if (point.z > -1) {
    disc(sx, sy, 82, halo);
    disc(sx, sy, 16, "#ffe0a7");
  }
  for (let i = 0; i < 17; i++) {
    let a = rand() * w,
      b = ground - 23 - rand() * 68;
    rect(a, b, 10 + rand() * 55, 1 + rand() * 2, "#ffebcf33");
  }
  for (let i = 0; i < 46; i++) {
    disc(rand() * w, rand() * h * 0.36, 0.3 + rand() * 0.6, "#fff3d977");
  }
  for (let layer = 0; layer < 3; layer++) {
    const pts = [[0, h]];
    for (let a = 0; a <= w + 4; a += 4) {
      const b =
        ground -
        9 -
        (2 - layer) * 8 -
        ((Math.sin((9 * a) / w + layer * 4) + 1) * 0.28 +
          Math.cos((25 * a) / w + layer) * 0.12 +
          0.45) *
          (3 - layer) *
          9 -
        rand() * 3;
      pts.push([a, b]);
    }
    pts.push([w, h]);
    poly(pts, ["#6e6e89", "#415974", "#28485b"][layer]);
  }
  for (let i = 0; i < w / 12; i++) {
    let a = rand() * w,
      b = ground - 5 - rand() * 14;
    rect(a, b, 9 + rand() * 21, ground - b, "#243e51");
    for (let j = 0; j < 3; j++)
      rect(a + 3 + j * 5, b + 3, 2, 2, rand() > 0.5 ? "#f4bb78" : "#4b6476");
  }
  for (let a = 0; a < w; a += 6 + rand() * 10) {
    let b = ground - 7 - rand() * 16;
    for (let j = 0; j < 3; j++) {
      let n = 3 + j * 1.7;
      poly(
        [
          [a, b + 4 * j],
          [a - n, b + 4 * j + 10],
          [a + n, b + 4 * j + 10],
        ],
        "#183847",
      );
    }
    rect(a - 1, b + 6, 2, ground - b - 5, "#183847");
  }
  rect(1, ground - 11, 54, 11, "#91574d");
  rect(1, ground - 13, 54, 3, "#532f3a");
  rect(15, ground - 19, 18, 19, "#b56952");
  poly(
    [
      [13, ground - 18],
      [24, ground - 25],
      [35, ground - 18],
    ],
    "#f6c589",
  );
  rect(20, ground - 8, 8, 8, "#293246");
  for (const a of [4, 10, 17, 22, 27, 36, 42, 48])
    rect(a, ground - (a > 11 && a < 32 ? 15 : 8), 3, 4, "#ffdb94");
  line(24, ground - 25, 24, ground - 37, "#cfdddf");
  poly(
    [
      [24, ground - 37],
      [34, ground - 34],
      [24, ground - 31],
    ],
    "#ff8b60",
  );
  rect(0, ground, w, h - ground, "#132c38");
  if (campus) {
    rect(x(0), ground, x(350) - x(0), 3, "#8eeac5");
    rect(x(350), ground, w - x(350), 3, "#fa9c72");
    text("School", 12, ground + 17);
    text(
      "350 m limit",
      Math.max(122, x(350)),
      ground + 17,
      "center",
      12,
      "#aff5d9",
    );
    line(x(350), ground - 34, x(350), ground + 6, "#aff5d9", 1.5, [3, 3]);
    let py = y(60),
      edge = x(150);
    rect(x(0), 0, edge - x(0), py, "#79e3ba29");
    line(x(0), py, edge, py, "#b3f5d6", 1.3, [4, 3]);
    line(edge, 0, edge, py, "#b3f5d6", 1.3, [4, 3]);
    text("60 m photo zone", x(0) + 4, py - 11, "left", 11, "#ceffeb");
  } else text("Launch site", 12, ground + 17);
  function balloon(a, b) {
    c.save();
    c.translate(a, b);
    line(0, 0, -4, -10, "#fff2de");
    line(0, 0, 4, -10, "#fff2de");
    const grad = c.createLinearGradient(-10, 0, 10, 0);
    grad.addColorStop(0, "#d95440");
    grad.addColorStop(0.6, "#ff8d52");
    grad.addColorStop(1, "#ffca82");
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(0, -7);
    c.bezierCurveTo(-16, -20, -10, -30, 0, -30);
    c.bezierCurveTo(10, -30, 16, -20, 0, -7);
    c.fill();
    c.fillStyle = "#ffcf8a";
    c.beginPath();
    c.ellipse(3, -24, 2, 3, 0.45, 0, 7);
    c.fill();
    rect(-6, -3, 12, 7, "#192c3b");
    rect(-4, -4, 5, 1, "#ffdd9b");
    disc(1, 0.5, 2.5, "#ffe4ac");
    disc(1, 0.5, 1.5, "#1b3d4b");
    c.restore();
  }
  function path(points, ghost) {
    c.beginPath();
    c.moveTo(x(0), y(0));
    for (const p of points) {
      if (!ghost && p.t > point.t) break;
      c.lineTo(x(p.x), y(p.h));
    }
    c.strokeStyle = ghost ? "#fdeed7aa" : "#ffe689";
    c.setLineDash(ghost ? [5, 5] : []);
    c.lineWidth = 2.4;
    c.stroke();
    c.setLineDash([]);
  }
  if (prior) path(prior.points, true);
  path(run.points, false);
  const count = run.design.count;
  for (let i = 0; i < count; i++) {
    c.save();
    c.translate(x(point.x), y(point.h));
    if (count > 1) c.scale(0.7, 0.7);
    const u = (i - (count - 1) / 2) * Math.min(15, 64 / count);
    const v = -Math.abs(u) * 0.3;
    line(0, 0, u, v, "#ffdfad");
    balloon(u, v);
    c.restore();
  }
}
function surface(canvas) {
  const W = canvas.clientWidth,
    H = canvas.clientHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  const width = Math.round(W * dpr),
    height = Math.round(H * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const c = canvas.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [c, W, H];
}
export function render(canvas, plot, run, prior, index, sky) {
  const point = run.points[index];
  if (sky) sunset(...surface(canvas), point);
  else landscape(...surface(canvas), point, run, prior);
  const [c, w, h] = surface(plot);
  c.clearRect(0, 0, w, h);
  const maxT = Math.max(run.points.at(-1).t, prior?.points.at(-1).t || 0);
  const maxH = Math.max(1, run.peak, prior?.peak || 0);
  const x = (p) => (p.t / maxT) * w,
    y = (p) => h - 4 - (p.h / maxH) * (h - 10);
  function drawLine(points, ghost) {
    c.beginPath();
    c.moveTo(0, h - 4);
    for (const p of points) c.lineTo(x(p), y(p));
    c.setLineDash(ghost ? [4, 3] : []);
    c.strokeStyle = ghost ? "#b78568" : "#17756f";
    c.lineWidth = 2;
    c.stroke();
    c.setLineDash([]);
  }
  if (prior) drawLine(prior.points, true);
  drawLine(run.points, false);
  c.fillStyle = "#362541";
  c.fillRect(x(point) - 0.5, 0, 1, h);
  c.beginPath();
  c.arc(x(point), y(point), 4, 0, Math.PI * 2);
  c.fill();
}

export function renderPhoto(canvas, point) {
  sunset(...surface(canvas), point);
}
