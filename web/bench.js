// Draw the current hardware directly from the editable design. No flight needed.
export function drawBench(canvas, d) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const pixel = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * pixel);
  canvas.height = Math.round(h * pixel);
  const c = canvas.getContext("2d");
  c.scale(pixel, pixel);
  function line(x, y, u, v, color, width = 1) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  function box(x, y, width, height, col, r = 2) {
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fillStyle = col;
    c.fill();
  }
  function disc(x, y, r, color) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#202644");
  bg.addColorStop(0.65, "#395375");
  bg.addColorStop(1, "#a17d81");
  box(0, 0, w, h, bg, 0);
  const cx = w / 2;
  for (let i = -Math.ceil(w / 48); i <= w / 48; i++)
    line(cx + i * 24, 0, cx + i * 24, h, "#aac7e41b");
  for (let i = 0; i < h; i += 24) line(0, i, w, i, "#aac7e41b");
  for (let i = 20; i < h - 22; i += 6) {
    const n = (i - 20) % 30 ? 4 : 10;
    line(0, i, n, i, "#bedadc70");
    line(w - n, i, w, i, "#bedadc70");
  }
  // Foothills and pines seen beyond the launch field.
  for (let j = 0; j < 3; j++) {
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w + 2; x += 2) {
      const y =
        h *
        (0.84 +
          j * 0.055 -
          0.06 * Math.cos((6 * x) / w + j) -
          0.028 * Math.sin((20 * x) / w + j * 0.84) -
          0.01 * Math.cos((74 * x) / w + j));
      c.lineTo(x, y - Math.sin(x * 46 + j) * 1.8);
    }
    c.lineTo(w, h);
    c.closePath();
    c.fillStyle = ["#58607c", "#383d60", "#242943"][j];
    c.fill();
  }
  const size = Math.min(h / 273, w / 355);
  c.save();
  c.translate(cx, h * 0.5);
  c.scale(size, size);
  if (!d.size) {
    // Outline the empty attachment point, leaving the center open for the button.
    c.setLineDash([5, 6]);
    c.strokeStyle = "#bad8e488";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 0, 100, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    for (const sign of [-1, 1]) {
      line(0, sign * 86, 0, sign * 111, "#c4e2ff99");
      line(sign * 86, 0, sign * 123, 0, "#c4e2ff99");
    }
    c.restore();
    return;
  }
  const n = Math.max(1, Math.min(12, Math.round(d.count || 1)));
  const cols = Math.min(n, 4);
  const rows = Math.ceil(n / cols);
  const radius = Math.min(63, 136 / cols, 75 / rows);
  const anchors = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const width = Math.min(n - row * cols, cols);
    const x = ((i % cols) - (width - 1) / 2) * radius * 1.76;
    const y = -115 + radius * 1.04 + row * radius * 1.38 + Math.abs(x) * 0.13;
    anchors.push([x, y]);
    line(x, y + radius, x * 0.08, 67, "#fff4d3c9", 1.2);
  }
  anchors.forEach(([x, y], i) => {
    c.save();
    c.translate(x, y);
    c.scale(radius / 60, radius / 60);
    const grad = c.createRadialGradient(-26, -32, 5, 8, 3, 76);
    const shades = [
      ["#ffe5a9", "#fb804e", "#ac3855"],
      ["#fff7bc", "#f9b45d", "#cc5a47"],
      ["#bcffe4", "#52b6b7", "#326482"],
    ][i % 3];
    shades.forEach((tone, i) => grad.addColorStop(i * 0.5, tone));
    c.beginPath();
    c.moveTo(0, 73);
    c.bezierCurveTo(-79, 22, -80, -60, 0, -60);
    c.bezierCurveTo(80, -60, 79, 22, 0, 73);
    c.fillStyle = grad;
    c.fill();
    for (let k = -2; k <= 2; k++) {
      c.beginPath();
      c.moveTo(0, -60);
      c.bezierCurveTo(k * 32, -51, k * 26, 29, 0, 73);
      c.strokeStyle = "#fff8de55";
      c.lineWidth = 1.2;
      c.stroke();
    }
    box(-4, 69, 8, 7, "#ffba75");
    c.restore();
  });
  const has = (id) => d.parts.includes(id);
  if (has("valve")) box(-8, 45, 16, 10, "#e6cd87");
  box(-12, 66, 24, 6, "#ffe2a4");
  if (d.parts.length || d.water) {
    line(-8, 70, -15, 81, "#faf5da");
    line(8, 70, 15, 81, "#faf5da");
    box(-19, 78, 38, 23, "#121e36");
    box(-16, 81, 32, 16, "#6a7e94");
  }
  if (has("battery")) box(-11, 99, 22, 6, "#ffb250");
  if (has("camera")) {
    disc(0, 89, 11, "#172036");
    disc(0, 89, 8, "#dbe9e4");
    disc(0, 89, 6, "#24395e");
    disc(-2, 87, 2, "#98e5ec");
  }
  if (has("weather_sensor")) {
    line(16, 83, 23, 60, "#fff4da", 2);
    disc(23, 60, 4, "#f7b162");
  }
  if (has("light")) disc(-14, 80, 4, "#feff96");
  if (has("electric_heater")) box(-5, 59, 10, 6, "#ff8141");
  if (has("quadcopter"))
    for (const k of [-1, 1]) {
      line(k * 18, 87, k * 37, 81, "#f9e8c6", 4);
      line(k * 21, 77, k * 54, 77, "#c8f4ef", 3);
    }
  if (d.water) {
    line(-12, 97, -21, 108, "#ddd3bb");
    box(-29, 105, 16, 23, "#e4f4f5", 4);
    box(-27, 111, 12, 15, "#65c4d7");
  }
  c.restore();
}
