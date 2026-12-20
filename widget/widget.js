const URL_FEED = "https://ai-quota-feed.example.workers.dev/replace-with-READ_PATH";

const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const P = (light, dark) => ({ light, dark });
const GROUND = P("#03642B", "#01421A"), INK = "#FFFFFF", SOFT = P("#FFFFFFC7", "#FFFFFFB8"), GOLD = "#EFDD71";
const TRACK = { color: INK, opacity: 0.18 };
const ROOT = { containerBackground: { linear: [GROUND, GROUND] }, tint: GOLD, color: INK, design: "rounded", padding: 4, ...FULL };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, lineLimit: 1, ...o });

const NAMES = { agy: "agy", codex: "Codex", claude: "Claude" };
const label = g => g.group === "Claude and GPT" ? "agy 3rd" : g.group === "Gemini" ? "Gemini" : g.group === "Fable" ? "Fable" : NAMES[g.tool] || g.tool;

// One group for each tool and model group. A window whose reset time passed is full again only after the next run.
function groups(state) {
  const out = [];
  for (const m of state.meters || []) {
    let g = out.find(x => x.tool === m.tool && x.group === m.group);
    if (!g) out.push(g = { tool: m.tool, group: m.group, error: !!(state.errors || {})[m.tool] });
    g[m.window] = m;
  }
  for (const tool of Object.keys(state.errors || {}))
    if (!out.some(g => g.tool === tool)) out.push({ tool, group: "", error: true });
  const low = g => Math.min(g["5h"] ? g["5h"].left : 101, g.week ? g.week.left : 101);
  return out.sort((a, b) => (b.error - a.error) || low(a) - low(b));
}

function when(ctx, ms) {
  if (!ms) return "not started";
  if (ms <= ctx.now) return "due";
  const same = new Date(ms).toDateString() === new Date(ctx.now).toDateString();
  return new Intl.DateTimeFormat(ctx.locale, same ? { hour: "numeric", minute: "2-digit", timeZone: ctx.timeZone }
    : { weekday: "short", hour: "numeric", timeZone: ctx.timeZone }).format(ms);
}

const nextReset = (ctx, g) => [g["5h"], g.week].filter(m => m && m.resets > ctx.now).sort((a, b) => a.resets - b.resets)[0];
const old = ctx => ctx.state.updated && ctx.now - ctx.state.updated > 45 * 60000;

function ring(m, name, size, font) {
  const share = m ? m.left / 100 : 0, low = m && m.left < 20;
  return ZStack({ width: size, height: size, label: name + (m ? " " + m.left + " percent left" : " no limit") },
    Circle({ stroke: TRACK, lineWidth: 3, width: size - 3, height: size - 3 }),
    share > 0 ? Circle({ stroke: low ? "#FF9F80" : GOLD, lineWidth: 3, lineCap: "round", trim: [0, share], rotation: -90, width: size - 3, height: size - 3, accentable: true }) : null,
    t(m ? m.left : "–", font, "bold", { monospacedDigit: true, width: size - 11, textAlign: "center", minScale: 0.9 }));
}

function row(ctx, g, height, font) {
  const next = nextReset(ctx, g);
  const sub = g.error ? "⚠ read failed" : next ? "resets " + when(ctx, next.resets) : "not started";
  return HStack({ spacing: 8, height, maxWidth: "infinity" },
    VStack({ align: "leading", spacing: font > 13 ? 6 : 4, ...LEFT },
      t(label(g), font, "semibold"),
      t(sub, font, "regular", { color: g.error ? GOLD : SOFT })),
    ring(g["5h"], label(g) + " 5 hours", 44, font), ring(g.week, label(g) + " week", 44, font));
}

const refresh = () => Button({ action: "refresh", style: "plain" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: SOFT, width: 32, height: 32, frameAlign: "trailing" }));

function panel(ctx, title, rows) {
  const stale = old(ctx);
  return ZStack({ align: "topTrailing", maxWidth: "infinity" },
    List({ id: "quota", spacing: 0 },
      Header({ height: 32, spacing: 8, padding: { trailing: 32 } },
        stale ? HStack({ spacing: 4, ...LEFT }, t("Old", 15, "semibold", { color: GOLD }), Text({ date: ctx.state.updated, style: "relative" }, { font: 15, color: GOLD, lineLimit: 1 }))
          : t(title, 15, "semibold", { ...LEFT, minScale: 0.9 })),
      rows),
    refresh());
}

function empty(ctx) {
  return VStack({ spacing: 8, ...FULL },
    t("AI quota", 17, "semibold"), t("No numbers yet", 13, "regular", { color: SOFT }), refresh());
}

// The window with the least left, of all tools.
function lowest(state) {
  const all = state.meters || [];
  return all.length ? all.reduce((a, b) => b.left < a.left ? b : a) : null;
}
const nameOf = m => label(m) + (m.window === "5h" ? " · 5h" : " · week");

function small(ctx) {
  const m = lowest(ctx.state);
  if (!m) return VStack(ROOT, empty(ctx));
  const failed = Object.keys(ctx.state.errors || {}).length;
  return VStack({ ...ROOT, align: "leading", spacing: 4 },
    HStack({ spacing: 4, height: 32, maxWidth: "infinity" }, t("Lowest", 15, "regular", { color: SOFT, ...LEFT }), refresh()),
    t(m.left + "%", 34, "bold", { color: GOLD, accentable: true, contentTransition: "numericText" }),
    t(nameOf(m), 15, "semibold", { ...LEFT, minScale: 0.9 }),
    t(failed ? "⚠ read failed" : old(ctx) ? "old numbers" : m.resets ? when(ctx, m.resets) : "not started", 13, "regular", { color: failed || old(ctx) ? GOLD : SOFT, ...LEFT }));
}

widget = {
  layout: 2,
  initialState: { meters: [], errors: {}, updated: 0 },
  refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(URL_FEED);
    if (r.status === 404) return {};
    if (!r.ok) throw new Error("HTTP " + r.status + " for the quota feed");
    const doc = await r.json();
    if (!Array.isArray(doc.meters)) throw new Error("bad quota feed");
    return { meters: doc.meters, errors: doc.errors || {}, updated: doc.updated };
  },
  timeline(ctx) {
    const later = [ctx.state.updated + 46 * 60000, ...(ctx.state.meters || []).map(m => m.resets)];
    return [...new Set(later.filter(at => at > ctx.now))].sort((a, b) => a - b).slice(0, 6).map(at => ({ at, state: {} }));
  },
  actions: { async refresh(ctx) { Object.assign(ctx.state, await widget.load(ctx)); } },
  render(ctx) {
    const f = ctx.family, list = groups(ctx.state);
    if (f === "small") return small(ctx);
    if (!list.length) return VStack(ROOT, empty(ctx));
    const col = { ...ROOT, align: "leading", spacing: 0, frameAlign: "topLeading" };
    if (f === "medium") return VStack({ ...col, padding: { horizontal: 4 } },
      panel(ctx, "Left: 5h, week", list.map(g => row(ctx, g, (ctx.height - 64) / 2, 13))));
    const rows = list.map(g => row(ctx, g, 56, 15));
    const main = panel(ctx, "Quota left: 5h, week", rows);
    if (f === "large") return VStack(col, main);
    const all = [...(ctx.state.meters || [])].sort((a, b) => (a.resets || Infinity) - (b.resets || Infinity));
    const table = n => VStack({ align: "leading", spacing: 8, maxWidth: "infinity" },
      t("Next resets", 17, "semibold"),
      all.slice(0, n).map(m => HStack({ spacing: 8, maxWidth: "infinity" },
        t(nameOf(m), 15, "regular", LEFT), t(when(ctx, m.resets), 15, "semibold", { fixedSize: true, color: GOLD }))));
    if (f === "extraWide") return HStack({ ...ROOT, spacing: 32, align: "top" }, table(8), VStack({ width: (ctx.width - 72) / 2 }, main));
    return VStack({ ...col, spacing: 16 }, VStack({ height: 312 }, main), table(6));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => {
      const m = lowest(ctx.state);
      return m ? Gauge({ value: m.left, min: 0, max: 100, label: "Quota", valueLabel: String(m.left), style: "circularCapacity" }) : Icon("gauge", { font: 28, label: "No quota numbers" });
    },
    rectangular: ctx => {
      const m = lowest(ctx.state);
      return VStack({ align: "leading", spacing: 0, ...LEFT },
        t(m ? nameOf(m) : "AI quota", 15, "semibold"),
        t(m ? m.left + "% left" : "No numbers yet", 15),
        m ? Progress({ value: m.left, total: 100 }) : null);
    },
    inline: ctx => {
      const m = lowest(ctx.state);
      return Text(m ? label(m) + " quota " + m.left + "%" : "AI quota: no data", { lineLimit: 1 });
    },
  },
};
