const SVG = "http://www.w3.org/2000/svg";
const COLORS = ["#8ae234", "#f6a34a", "#62b5f6", "#f28ab2", "#d4b8ff", "#f4e077", "#56d9c5", "#ff8c69"];

function element(name, attributes, text) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function appendFinanceBreakdown(container, items, date, options, format) {
  const left = 250, width = 450, rowHeight = 38, top = 70;
  const height = top + items.length * rowHeight + 20;
  const maximum = Math.max(...items.map(({ value }) => Math.abs(value)), 1e-300);
  const values = items.map(({ value }) => value / maximum);
  const minimum = Math.min(0, ...values), upper = Math.max(0, ...values);
  const scale = upper - minimum || 1;
  const x = (value) => left + width * (value - minimum) / scale;
  const zero = x(0);
  const title = options.title ?? "First-pay-period breakdown";
  const svg = element("svg", {
    viewBox: `0 0 960 ${height}`,
    class: `simulation-image simulation-size-${options.size}`,
    role: "img",
    "aria-label": `${title} for ${date}. ${items.map(({ name, change, value }) =>
      `${name}${change ? " net change" : ""}: ${format(value)}`).join("; ")}.`
  });
  svg.append(element("rect", { width: 960, height, fill: "#1c1b1c" }));
  svg.append(element("text", { x: 20, y: 35, fill: "#eeeeec", "font-family": "monospace", "font-size": 24 }, `${title.toUpperCase()}: ${date}`));
  if (options.note) svg.append(element("text", { x: 20, y: 56, fill: "#c4c0c3", "font-family": "monospace", "font-size": 13 }, options.note));
  svg.append(element("line", { x1: zero, y1: top - 8, x2: zero, y2: height - 15, stroke: "#c4c0c3" }));
  items.forEach(({ name, change, value }, index) => {
    const y = top + index * rowHeight;
    const nameText = `${name}${change ? " (change)" : ""}`;
    const valueText = format(value);
    const end = x(values[index]);
    svg.append(element("text", {
      x: 20, y: y + 18, fill: "#eeeeec", "font-family": "monospace", "font-size": 16,
      ...(nameText.length > 22 ? { textLength: 210, lengthAdjust: "spacingAndGlyphs" } : {})
    }, nameText));
    svg.append(element("rect", {
      x: Math.min(zero, end), y, width: Math.abs(end - zero), height: 22,
      fill: COLORS[index] ?? `hsl(${(index * 137.508) % 360} 75% 70%)`
    }));
    svg.append(element("text", {
      x: 940, y: y + 18, fill: "#eeeeec", "font-family": "monospace", "font-size": 16,
      "text-anchor": "end",
      ...(valueText.length > 22 ? { textLength: 215, lengthAdjust: "spacingAndGlyphs" } : {})
    }, valueText));
  });
  container.append(svg);
}

export function appendFinanceChart(container, simulation, values, options) {
  const { points } = simulation.calculate(values);
  const { series, time, historyLength } = simulation.chart;
  let minimum = 0, maximum = 0;
  for (const point of points) {
    for (const [key] of series) {
      if (point[key] == null) continue;
      minimum = Math.min(minimum, point[key]);
      maximum = Math.max(maximum, point[key]);
    }
  }
  if (maximum === minimum) maximum = minimum + 1;
  const scale = maximum - minimum;
  if (!Number.isFinite(scale)) throw new Error("Values are too large to display in a chart.");
  const top = 100 + Math.ceil(series.length / 2) * 28 + (historyLength ? 26 : 0);
  const bottom = top + 285;
  const svg = element("svg", {
    viewBox: `0 0 960 ${bottom + 90}`,
    class: `simulation-image simulation-size-${options.size}`,
    role: "img",
    "aria-label": `${simulation.label} chart. Lines: ${series.map(([, name]) => name).join(", ")}. ${simulation.summary(values)}`
  });
  svg.append(element("rect", { width: 960, height: bottom + 90, fill: "#1c1b1c" }));
  const label = (x, y, text, attributes = {}) => svg.append(element("text", {
    x, y, fill: "#eeeeec", "font-family": "monospace", "font-size": 18, ...attributes
  }, text));
  label(32, 38, simulation.label.toUpperCase(), { "font-size": 24 });
  series.forEach(([, name, dashed], index) => {
    const x = 32 + (index % 2) * 460;
    const y = 70 + Math.floor(index / 2) * 28;
    const color = COLORS[index] ?? `hsl(${(index * 137.508) % 360} 75% 70%)`;
    svg.append(element("line", {
      x1: x, y1: y, x2: x + 33, y2: y, stroke: color, "stroke-width": 4,
      ...(dashed ? { "stroke-dasharray": "9 6" } : {})
    }));
    label(x + 43, y + 6, name, name.length > 35 ? { textLength: 405, lengthAdjust: "spacingAndGlyphs" } : {});
  });
  if (historyLength) label(32, top - 22, "Solid: historical  |  Dashed: projected", { "font-size": 15, fill: "#c4c0c3" });
  const left = 140, width = 780, height = 285;
  for (let tick = 0; tick <= 4; tick++) {
    const y = top + height * tick / 4;
    svg.append(element("line", { x1: left, y1: y, x2: left + width, y2: y, stroke: "#555052" }));
    const amount = maximum - scale * tick / 4;
    const magnitude = Math.abs(amount);
    const formatted = simulation.chart.formatTick ? simulation.chart.formatTick(amount) : `${amount < 0 ? "-" : ""}$${magnitude.toLocaleString("en-US", {
      notation: magnitude >= 1000000 ? "compact" : "standard", maximumFractionDigits: magnitude >= 1000000 ? 1 : 0
    })}`;
    label(left - 12, y + 6, formatted, {
      "text-anchor": "end", "font-size": 15, fill: "#c4c0c3"
    });
  }
  series.forEach(([key, , dashed], index) => {
    const draw = (start, end, isDashed) => {
      const coordinates = points.slice(start, end).flatMap((point, offset) => point[key] == null ? [] : [
        `${left + (start + offset) * width / Math.max(1, points.length - 1)},${top + height * (maximum - point[key]) / scale}`
      ]);
      const color = COLORS[index] ?? `hsl(${(index * 137.508) % 360} 75% 70%)`;
      if (coordinates.length === 1) {
        const [cx, cy] = coordinates[0].split(",");
        svg.append(element("circle", { cx, cy, r: 4, fill: color }));
      } else if (coordinates.length) {
        svg.append(element("polyline", {
          points: coordinates.join(" "), fill: "none", stroke: color, "stroke-width": 3,
          ...(isDashed ? { "stroke-dasharray": "9 6" } : {})
        }));
      }
    };
    if (historyLength) {
      draw(0, historyLength, false);
      if (historyLength < points.length) draw(historyLength - 1, points.length, true);
    } else {
      draw(0, points.length, dashed);
    }
  });
  label(left, bottom + 35, simulation.chart.start ?? "0", { "text-anchor": "middle" });
  label(left + width, bottom + 35, simulation.chart.end ?? String(points.length - 1), { "text-anchor": "middle" });
  label(left + width / 2, bottom + 70, time, { "text-anchor": "middle", fill: "#c4c0c3" });
  container.append(svg);
}
