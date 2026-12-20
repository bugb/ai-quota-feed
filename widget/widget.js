// AI quota: percent left for each tool in the feed (agy, codex, claude).
// Set FEED to your read address. Keep the real address out of git.
const FEED = "https://ai-quota-feed.example.workers.dev/replace-with-READ_PATH";
const LOW = 15, STALE = 45 * 60000;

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
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, args, o) => Button({ action, args, hidden: o?.hidden }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o, hidden: undefined })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const { t, second, round, root, accent: ACC, gray: GRAY } = system({ ground: { light: "#930660", dark: "#61073F" }, well: { light: "#79014E", dark: "#49022E" }, ink: { light: "#FFFFFF", dark: "#FFFFFF" }, gray: { light: "#FFFFFFC7", dark: "#FFFFFFB8" }, accent: { light: "#FED2A0", dark: "#FED2A0" }, muted: { light: "#FFFFFFBF", dark: "#FFFFFF9E" } });
const OFF = { color: "#FFFFFF", opacity: 0.2 }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };

// The motif: a level meter. Lit segments are the percent that is left.
const meter = (left, w, h, n) => { const lit = !(left > 0) ? 0 : Math.max(1, Math.round(left / 100 * n)), sw = (w - 2 * (n - 1)) / n;
  return HStack({ spacing: 2, width: w, height: h, label: left == null ? "No value" : left + " percent left" }, Array.from({ length: n }, (_, i) => RoundedRectangle({ radius: Math.min(3, sw / 2), fill: i < lit ? ACC : OFF, width: sw, height: h, accentable: i < lit }))); };
const pct = m => (m && m.left != null ? m.left + "%" : "\u2013");
const short = w => (w === "week" ? "wk" : String(w).slice(0, 3)), long = w => (w === "5h" ? "5 hours" : String(w).slice(0, 8));
const nameOf = m => (m.tool + (m.group ? " " + m.group : "")).slice(0, 18);
const clock = (ms, ctx) => formatOf(ctx.locale, { hour: "numeric", minute: "2-digit", hour12: ctx.units?.hours === 12, timeZone: ctx.timeZone }).format(new Date(ms));
const weekday = (ms, ctx) => formatOf(ctx.locale, { weekday: "short", timeZone: ctx.timeZone }).format(new Date(ms));
// When a window resets: the time if it is today, else the weekday (with the time if full).
const reset = (m, ctx, full) => { if (!m || m.resets == null) return "\u2013"; if (m.resets <= ctx.now) return "due";
  const today = dayOf(m.resets, ctx.timeZone) === dayOf(ctx.now, ctx.timeZone); return today ? clock(m.resets, ctx) : weekday(m.resets, ctx) + (full ? " " + clock(m.resets, ctx) : ""); };
const lowest = ms => ms.filter(m => m.left != null).reduce((a, m) => (!a || m.left < a.left ? m : a), null);
const groups = ms => { const out = []; for (const m of ms) { const k = nameOf(m); let g = out.find(x => x.name === k); if (!g) out.push(g = { name: k, list: [] }); g.list.push(m); } return out; };
const warn = (on, font) => Icon("warning", { label: "Low", font, style: "fill", color: ACC, hidden: !on });
const age = (ctx) => { const min = Math.round((ctx.now - ctx.state.updated) / 60000); return min < 120 ? min + " min" : min < 2880 ? Math.round(min / 60) + " h" : Math.round(min / 1440) + " days"; };
const title = ctx => (ctx.state.updated && ctx.now - ctx.state.updated > STALE ? "Data " + age(ctx) + " old" : "Quota left");

// Rows
const smallRow = (g, ctx, h, w) => { const m = lowest(g.list) || g.list[0];
  return VStack({ align: "leading", spacing: 0, height: h, maxWidth: "infinity" }, t(m.group || m.tool, 13, "semibold", LEFT), t(pct(m), 28, "bold", { contentTransition: "numericText", accentable: true, ...LEFT }),
    Spacer({ minLength: 4 }), meter(m.left, w, 10, 10), Spacer({ minLength: 4 }), second((m.group ? m.tool + " \u00B7 " : "") + long(m.window), 13, LEFT)); };
const half = (m, w) => HStack({ spacing: 4, width: w }, second(m ? short(m.window) : "", 13, { width: 20, frameAlign: "leading" }), meter(m ? m.left : null, w - 66, 8, 10), t(pct(m), 13, "semibold", { width: 38, frameAlign: "trailing", monospacedDigit: true }));
const groupRow = (g, ctx, h, w) => { const [a, b] = g.list, hw = (w - 12) / 2;
  return VStack({ align: "leading", spacing: 6, height: h, maxWidth: "infinity" }, HStack({ spacing: 8, maxWidth: "infinity" }, t(g.name, 13, "semibold", LEFT), second("resets " + reset(a, ctx) + (b ? " \u00B7 " + reset(b, ctx) : ""), 13, { fixedSize: true })),
    HStack({ spacing: 12 }, half(a, hw), b ? half(b, hw) : Spacer({ minLength: 0 }))); };
const meterRow = (m, ctx, h, w) => VStack({ align: "leading", spacing: 2, height: h, maxWidth: "infinity" },
  HStack({ spacing: 6, maxWidth: "infinity" }, t(nameOf(m) + " \u00B7 " + long(m.window), 13, "semibold", { minScale: 0.7, ...LEFT }), warn(m.left != null && m.left <= LOW, 17), t(pct(m), 13, "bold", { width: 40, frameAlign: "trailing", monospacedDigit: true })),
  HStack({ spacing: 8, maxWidth: "infinity" }, meter(m.left, w - 92, 8, 12), second(reset(m, ctx, true), 13, { width: 84, frameAlign: "trailing", minScale: 0.7 })));

// The hero: the window with the least left. 94 pt tall, 142 when big.
const hero = (ctx, w, again, big) => { const m = lowest(ctx.state.meters), stale = title(ctx) !== "Quota left";
  return VStack({ align: "leading", spacing: 0, height: big ? 142 : 94, maxWidth: "infinity" },
    HStack({ align: "top", spacing: 8, maxWidth: "infinity" }, VStack({ align: "leading", spacing: 2, ...LEFT }, second(m ? "Lowest: " + nameOf(m) + ", " + long(m.window) : "Quota left", 15, { minScale: 0.7, ...LEFT }), t(m ? m.left + "% left" : "No values", big ? 48 : 28, "bold", { contentTransition: "numericText", accentable: true })), again),
    Spacer({ minLength: 6 }), meter(m ? m.left : null, w, big ? 28 : 12, 20), Spacer({ minLength: 6 }), second(m ? "Resets " + reset(m, ctx, true) + (stale ? " \u00B7 " + title(ctx).toLowerCase() : "") : "Waiting for the feed", 13, LEFT)); };
// Extra block: the next resets in order, and a reader error if there is one.
const nextResets = (ctx, lines) => { const up = ctx.state.meters.filter(m => m.resets > ctx.now).sort((a, b) => a.resets - b.resets), err = ctx.state.error, n = err ? lines - 1 : lines;
  const lineOf = m => HStack({ spacing: 8, height: 18, maxWidth: "infinity", hidden: !m }, t(m ? reset(m, ctx, true) : "", 13, "semibold", { width: 84, frameAlign: "leading", monospacedDigit: true, minScale: 0.7 }), second(m ? nameOf(m) + " \u00B7 " + short(m.window) : "", 13, { minScale: 0.7, ...LEFT }));
  return VStack({ align: "leading", spacing: 4, height: 22 + lines * 22, maxWidth: "infinity" }, t("Next resets", 15, "semibold", { height: 22, frameAlign: "top" }), Array.from({ length: n }, (_, i) => lineOf(up[i])),
    err ? HStack({ spacing: 6, height: 18, maxWidth: "infinity" }, warn(true, 17), second(err, 13, { minScale: 0.7, ...LEFT })) : null); };

widget = {
  layout: 2,
  initialState: { updated: 0, meters: [], error: "" }, refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(FEED);
    if (!r.ok) throw new Error("HTTP " + r.status + " for the quota feed: " + (await r.text()).slice(0, 200));
    const j = await r.json();
    if (!j || !Array.isArray(j.meters)) throw new Error("the quota feed has no meters");
    ctx.state.meters = j.meters.filter(m => m && m.tool).slice(0, 12).map(m => ({ tool: String(m.tool).slice(0, 10), group: String(m.group || "").replace(/ models?$/i, "").replace(/ and /i, " + ").slice(0, 16), window: String(m.window || ""),
      left: typeof m.left === "number" ? Math.max(0, Math.min(100, Math.round(m.left))) : null, resets: typeof m.resets === "number" ? m.resets : null }));
    ctx.state.updated = typeof j.updated === "number" ? j.updated : ctx.now;
    const e = Object.entries(j.errors || {})[0]; ctx.state.error = e ? (e[0] + ": " + e[1]).slice(0, 38) : "";
  },
  leftOut: { small: ["refresh"] },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  render(ctx) { const f = ctx.family, cw = ctx.width - 40, ch = ctx.height - 40, ms = ctx.state.meters, col = { ...root, design: "rounded", align: "leading", spacing: 0 };
    const again = side => round("arrow-clockwise", "Refresh", "refresh", undefined, { frameAlign: side });
    if (!ms.length) return VStack({ ...col, align: "center", spacing: 12 }, Spacer({ minLength: 0 }), meter(null, Math.min(cw, 180), 14, 12), t(ctx.loadError ? "No quota data" : "Getting quota", 17, "semibold"), second("agy and codex", 13), Spacer({ minLength: 0 }));
    const gs = groups(ms), head = (s, o) => t(s, 17, "semibold", { minScale: 0.7, ...LEFT, ...o });
    if (f === "small") return VStack({ ...col, padding: { horizontal: 4, bottom: 4 } }, List({ id: "quota", spacing: 0 }, Header({ height: 32 }, head("Quota")), [...gs].sort((a, b) => (lowest(a.list)?.left ?? 101) - (lowest(b.list)?.left ?? 101)).map(g => smallRow(g, ctx, ctx.height - 68, cw))));
    if (f === "medium") return ZStack({ ...col, padding: { horizontal: 4, bottom: 4 }, align: "topTrailing" }, List({ id: "quota", spacing: 0 }, Header({ height: 32, padding: { trailing: 64 } }, head(title(ctx))), gs.map(g => groupRow(g, ctx, (ctx.height - 68) / 2, cw))),
      HStack({ spacing: 0, height: 32 }, warn(!!ctx.state.error, 17), again("trailing")));
    const pitch = (room, pagerBelow) => { let n = ms.length; if (n * 48 > room) { room -= pagerBelow ? 24 : 0; n = Math.max(1, Math.floor(room / 48)); } return Math.max(48, Math.min(56, Math.floor(room / n))); };
    if (f === "extraWide") { const w = (cw - 32) / 2;
      return HStack({ ...root, design: "rounded", spacing: 32, align: "top" }, VStack({ align: "leading", spacing: 0, width: w, maxHeight: "infinity" }, hero(ctx, w, null, true), Spacer({ minLength: 12 }), nextResets(ctx, 5)),
        ZStack({ align: "topTrailing", width: w, maxHeight: "infinity" }, List({ id: "quota", spacing: 0 }, Header({ height: 32, padding: { trailing: 40 } }, head("All limits")), ms.map(m => meterRow(m, ctx, pitch(ch - 32, false), w))), again("trailing"))); }
    const xl = f === "extraLarge", room = ch - 94 - 8 - (xl ? 96 : 0);
    return VStack(col, hero(ctx, cw, again("topTrailing")), Spacer({ minLength: 8 }), xl ? nextResets(ctx, 3) : null, xl ? Spacer({ minLength: 8 }) : null,
      List({ id: "quota", spacing: 0 }, ms.map(m => meterRow(m, ctx, pitch(room, true), cw))));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const m = lowest(ctx.state.meters); return Gauge({ value: m ? m.left : 0, min: 0, max: 100, valueLabel: m ? String(m.left) : "\u2013", label: "Quota", style: "circularCapacity" }); },
    rectangular: ctx => { const m = lowest(ctx.state.meters);
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" }, Text("Quota left", { font: 15, weight: "semibold" }),
        Text(m ? nameOf(m) + " " + short(m.window) + " " + m.left + "%" : "No values yet", { font: 15, lineLimit: 1, minScale: 0.6 }), Progress({ value: m ? m.left : 0, total: 100 })); },
    inline: ctx => { const m = lowest(ctx.state.meters); return Text(m ? "Lowest quota " + m.left + "%" : "Quota: no values"); },
  },
};
