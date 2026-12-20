const URL_FEED = "https://ai-quota-feed.example.workers.dev/replace-with-READ_PATH";
const FIRST = "claude";   // the tool that leads the widget

// from start.js, as they are
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};

const P = (light, dark) => ({ light, dark });
const GROUND = P("#FFFFFF", "#111318"), INK = P("#111827", "#EEF1F6"), GRAY = P("#111827B3", "#EEF1F6B3"), ACC = P("#33507A", "#9CBDEB");
const TRACK = { color: INK, opacity: 0.15 };
const ROOT = { containerBackground: { linear: [GROUND, GROUND] }, tint: ACC, color: INK, lineGap: 3, padding: 4, ...FULL };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 13, o = {}) => t(s, font, "regular", { color: GRAY, ...o });

const NAMES = { agy: "AGY", codex: "Codex", claude: "Claude" };
const label = g => g.group === "Claude and GPT" ? "AGY 3rd" : g.group === "Gemini" ? "AGY" : g.group === "Fable" ? "Fable" : NAMES[g.tool] || String(g.tool).slice(0, 8);
const pct = m => (m && typeof m.left === "number" ? Math.round(m.left) + "%" : "\u2013");
// Logos belong to Anthropic (Claude), Google (Antigravity) and OpenAI (Codex).
const icon = site => "https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://" + site + "&size=128";
const LOGOS = { claude: icon("claude.ai"), agy: icon("antigravity.google"), codex: icon("chatgpt.com") };
const mark = (g, font) => (LOGOS[g.tool] ? Image(LOGOS[g.tool], { mode: "fit", width: font + 1, height: font + 1, background: "#FFFFFF", cornerRadius: 3, label: NAMES[g.tool] + " logo" }) : null);
const longName = g => (label(g) === "AGY" ? "Antigravity" : label(g));
const named = (g, text, font, o = {}) => HStack({ spacing: 4, ...o }, mark(g, font), t(text, font, "semibold", LEFT));
const win = (m, long) => (m.window === "5h" ? (long ? "5 hours" : "5h") : "week");

// One group for each tool and model group, the leading tool first.
function groups(state) {
  const out = [];
  for (const m of state.meters || []) {
    let g = out.find(x => x.tool === m.tool && x.group === m.group);
    if (!g) out.push(g = { tool: m.tool, group: m.group, error: !!(state.errors || {})[m.tool] });
    g[m.window] = m;
  }
  for (const tool of Object.keys(state.errors || {}))
    if (!out.some(g => g.tool === tool)) out.push({ tool, group: "", error: true });
  const rank = g => (g.tool === FIRST ? (g.group ? 1 : 0) : 2);
  return out.map((g, i) => [g, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
}
const metersOf = g => [g["5h"], g.week].filter(Boolean);

// A short clock time: "22:40", or "10:40p" where the iPhone uses 12 hours.
function clock(ctx, ms) {
  const h12 = ctx.units?.hours === 12, p = {};
  for (const { type, value } of formatOf("en-US", { hour: "numeric", minute: "2-digit", hourCycle: h12 ? "h12" : "h23", timeZone: ctx.timeZone }).formatToParts(new Date(ms))) p[type] = value;
  return p.hour + ":" + p.minute + (h12 ? String(p.dayPeriod || "").slice(0, 1).toLowerCase() : "");
}
function when(ctx, m, full) {
  if (!m || !m.resets) return "\u2013";
  if (m.resets <= ctx.now) return "due";
  const day = formatOf(ctx.locale, { weekday: "short", timeZone: ctx.timeZone }).format(new Date(m.resets));
  return dayOf(m.resets, ctx.timeZone) === dayOf(ctx.now, ctx.timeZone) ? clock(ctx, m.resets) : full ? day + " " + clock(ctx, m.resets) : day;
}
const old = ctx => ctx.state.updated && ctx.now - ctx.state.updated > 45 * 60000;
const failed = ctx => Object.keys(ctx.state.errors || {}).length > 0;

const bar = (m, w, h = 6) => { const share = m && m.left > 0 ? Math.min(1, m.left / 100) : 0;
  return ZStack({ align: "leading", width: w, height: h, label: m ? Math.round(m.left) + " percent left" : "No value" }, Capsule({ fill: TRACK, width: w, height: h }), share > 0 ? Capsule({ fill: ACC, width: Math.max(h, w * share), height: h, accentable: true }) : null); };
const refresh = side => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: side }));
const warn = on => Icon("warning", { label: "A reader failed", font: 17, style: "fill", color: ACC, hidden: !on });

// What leads: the first group, its first window, and the other limits of the same tool.
function plan(ctx) {
  const gs = groups(ctx.state), main = gs[0], hm = main ? metersOf(main)[0] : null;
  const side = main ? [...metersOf(main).slice(1).map(m => ({ m, name: win(m) })), ...gs.filter(g => g !== main && g.tool === main.tool).flatMap(g => metersOf(g).map(m => ({ m, name: label(g) })))] : [];
  return { gs, main, hm, side, others: gs.filter(g => !main || g.tool !== main.tool) };
}
const heroLabel = (ctx, p, full) => label(p.main) + (p.hm ? " " + win(p.hm) : "") + " \u00B7 " + (old(ctx) ? "old numbers" : p.hm ? "resets " + when(ctx, p.hm, full) : "no numbers");

// Medium: the leading tool at the top, a table of the other tools below. No pages.
function medium(ctx, p) {
  const cols = p.others.slice(0, 3), n = Math.max(cols.length, 1), cw = (ctx.width - 40 - 34 - 6 * n) / n;
  const cell = m => HStack({ spacing: 4, width: cw }, t(pct(m), 13, "semibold", { monospacedDigit: true, fixedSize: true }), second(m ? when(ctx, m) : "", 13, LEFT));
  const line = (name, key) => HStack({ spacing: 6, height: 16, maxWidth: "infinity" }, second(name, 13, { width: 34, frameAlign: "leading" }), cols.map(g => cell(g[key])));
  const sideLine = (name, value, time) => HStack({ spacing: 6, height: 16, width: 150 }, second(name, 13, LEFT), t(value, 13, "semibold", { monospacedDigit: true, fixedSize: true }), second(time, 13, { width: 46, frameAlign: "trailing" }));
  return VStack({ ...ROOT, design: "rounded", align: "leading", spacing: 0 },
    HStack({ align: "top", spacing: 8, height: 58, maxWidth: "infinity" },
      VStack({ align: "leading", spacing: 0, width: 144 }, HStack({ spacing: 4, height: 18, ...LEFT }, mark(p.main, 15), second(label(p.main) + (old(ctx) ? " \u00B7 old" : p.hm ? " " + win(p.hm) : ""), 15, LEFT)),
        t(pct(p.hm), 28, "bold", { color: ACC, accentable: true, contentTransition: "numericText", height: 34, ...LEFT }), bar(p.hm, 144, 6)),
      VStack({ align: "leading", spacing: 4, width: 150 }, sideLine("resets", "", when(ctx, p.hm)), p.side.slice(0, 2).map(s => sideLine(s.name, pct(s.m), when(ctx, s.m))))),
    Spacer({ minLength: 8 }),
    VStack({ align: "leading", spacing: 4, height: 56, maxWidth: "infinity" },
      HStack({ spacing: 6, height: 16, maxWidth: "infinity" }, t(failed(ctx) ? "fail" : "", 13, "semibold", { color: ACC, width: 34, frameAlign: "leading" }), cols.map(g => named(g, label(g), 13, { width: cw }))),
      line("5h", "5h"), line("week", "week")));
}

// One limit in a row: name, bar, percent, reset time.
const limitRow = (ctx, g, m, h, w) => HStack({ spacing: 8, height: h, maxWidth: "infinity" }, named(g, label(g) + " \u00B7 " + win(m), 13, LEFT), bar(m, w - 272), t(pct(m), 13, "semibold", { width: 42, frameAlign: "trailing", monospacedDigit: true }), second(when(ctx, m, true), 13, { width: 66, minScale: 0.7, frameAlign: "trailing" }));
const rowsOf = (ctx, p, h, w) => p.gs.flatMap(g => metersOf(g).filter(m => m !== p.hm).map(m => limitRow(ctx, g, m, h, w)));
const hero = (ctx, p, big, extra) => ZStack({ align: "topTrailing", height: big ? 84 : 62, maxWidth: "infinity" }, VStack({ align: "leading", spacing: 0, ...FULL, frameAlign: "topLeading" }, HStack({ spacing: 4, height: 18, ...LEFT }, mark(p.main, 15), second(heroLabel(ctx, p, true), 15, LEFT)),
  HStack({ align: "center", spacing: 8 }, t(pct(p.hm) + " left", big ? 48 : 34, "bold", { color: ACC, accentable: true, contentTransition: "numericText" }), failed(ctx) ? warn(true) : null)), extra);
function nextResets(ctx, lines) {
  const up = groups(ctx.state).flatMap(g => metersOf(g).map(m => ({ g, m }))).filter(x => x.m.resets > ctx.now).sort((a, b) => a.m.resets - b.m.resets);
  const lineOf = x => HStack({ spacing: 8, height: 18, maxWidth: "infinity", hidden: !x }, t(x ? when(ctx, x.m, true) : "", 13, "semibold", { width: 84, frameAlign: "leading", monospacedDigit: true }), second(x ? label(x.g) + " \u00B7 " + win(x.m) + " \u00B7 now " + pct(x.m) : "", 13, LEFT));
  return VStack({ align: "leading", spacing: 4, height: 22 + lines * 22, maxWidth: "infinity" }, t("Next resets", 15, "semibold", { height: 22, frameAlign: "top" }), Array.from({ length: lines }, (_, i) => lineOf(up[i])));
}
const smallRow = (ctx, g, h) => { const [a, b] = metersOf(g);
  return VStack({ align: "leading", spacing: 4, height: h, maxWidth: "infinity" }, named(g, longName(g), 13, LEFT), t(pct(a), 28, "bold", { color: ACC, accentable: true, contentTransition: "numericText", ...LEFT }), Spacer({ minLength: 0 }),
    second(g.error && !a ? "read failed" : a ? win(a, true) + " \u00B7 " + when(ctx, a) : "no numbers", 13, LEFT), b ? second(win(b) + " " + pct(b) + " \u00B7 " + when(ctx, b), 13, LEFT) : null); };
const empty = ctx => VStack({ ...ROOT, design: "rounded", spacing: 8 }, Spacer({ minLength: 0 }), bar(null, 120, 8), t("AI quota", 17, "semibold"), second("No numbers yet", 13), Spacer({ minLength: 0 }));

// The window with the least left, of all tools.
function lowest(state) {
  const all = state.meters || [];
  return all.length ? all.reduce((a, b) => b.left < a.left ? b : a) : null;
}
const nameOf = m => label(m) + (m.window === "5h" ? " \u00B7 5h" : " \u00B7 week");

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
    // agy also has a group for Claude and GPT models. The owner does not want it.
    return { meters: doc.meters.filter(m => m.group !== "Claude and GPT"), errors: doc.errors || {}, updated: doc.updated };
  },
  timeline(ctx) {
    const later = [ctx.state.updated + 46 * 60000, ...(ctx.state.meters || []).map(m => m.resets)];
    return [...new Set(later.filter(at => at > ctx.now))].sort((a, b) => a - b).slice(0, 6).map(at => ({ at, state: {} }));
  },
  leftOut: { small: ["refresh"], medium: ["refresh"] },
  actions: { async refresh(ctx) { Object.assign(ctx.state, await widget.load(ctx)); } },
  render(ctx) {
    const f = ctx.family, p = plan(ctx), cw = ctx.width - 40, ch = ctx.height - 40;
    if (!p.gs.length) return empty(ctx);
    const col = { ...ROOT, design: "rounded", align: "leading", spacing: 0 };
    if (f === "small") return VStack({ ...col, padding: { horizontal: 4, bottom: 4 } }, List({ id: "quota", spacing: 0 }, Header({ height: 32 }, t("Quota", 17, "semibold", LEFT)), p.gs.map(g => smallRow(ctx, g, ctx.height - 68))));
    if (f === "medium") return medium(ctx, p);
    const count = p.gs.reduce((n, g) => n + metersOf(g).length, 0) - 1, pitch = (room, top) => Math.max(32, Math.min(top, Math.floor(room / Math.max(count, 1))));
    if (f === "extraWide") { const w = (cw - 32) / 2;
      return HStack({ ...ROOT, design: "rounded", spacing: 32, align: "top" }, VStack({ align: "leading", spacing: 0, width: w, maxHeight: "infinity" }, hero(ctx, p, true), Spacer({ minLength: 12 }), nextResets(ctx, 6)),
        ZStack({ align: "topTrailing", width: w, maxHeight: "infinity" }, List({ id: "quota", spacing: 0 }, Header({ height: 32, padding: { trailing: 40 } }, t("All limits", 17, "semibold", LEFT)), rowsOf(ctx, p, pitch(ch - 32, 40), w)), refresh("trailing"))); }
    const xl = f === "extraLarge", room = ch - 62 - (xl ? 126 : 0);
    return VStack(col, hero(ctx, p, false, refresh("topTrailing")), xl ? Spacer({ minLength: 8 }) : null, xl ? nextResets(ctx, 4) : null, xl ? Spacer({ minLength: 8 }) : null,
      List({ id: "quota", spacing: 0 }, rowsOf(ctx, p, pitch(room, 44), cw)));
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
        Text(m ? nameOf(m).replace(/^AGY(?= \u00B7)/, "Antigravity") : "AI quota", { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(m ? m.left + "% left" : "No numbers yet", { font: 15, lineLimit: 1 }),
        m ? Progress({ value: m.left, total: 100 }) : null);
    },
    inline: ctx => {
      const m = lowest(ctx.state);
      return Text(m ? label(m) + " quota " + m.left + "%" : "AI quota: no data", { lineLimit: 1 });
    },
  },
};
