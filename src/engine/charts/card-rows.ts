// The card of a chart-kind mark (funnel stage, tree tile or arc, calendar day, histogram bin, box, waterfall step) as rows (p21g TIPS, review: "every card:
// muted title, rows of dot + name left, value right"). The kinds write their words once (title, meta, text: the table, the LLM view and the screen reader
// read those); this reads the same words back into rows for the card, so the words stay the single source. A card whose words do not match a known shape
// returns undefined and keeps its text.
export type CardRow = { label: string; value: string; role?: string };
type Words = { kind: string; title: string; meta?: string; text?: string };
const M = (re: RegExp, s?: string): RegExpExecArray | null => (s ? re.exec(s) : null);
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function cardRows(m: Words, role?: string): { rows?: CardRow[]; hint?: string } {
  const r = (label: string, value: string): CardRow => ({ label, value, ...(role ? { role } : {}) });
  switch (m.kind) {
    case "stage": { // a funnel stage: "19,600 · 40.7% of the first" and "40.7% of the stage before; 59.3% dropped out."
      const a = M(/^(.+?) · (.+?) of the first$/, m.meta); if (!a) return {};
      const rows = [r("Count", a[1]), r("Of the first", a[2])], b = M(/^(.+?) of the stage before; (.+?) (dropped out|more)\.$/, m.text);
      if (b) rows.push(r("Of the stage before", b[1]), r(b[3] === "more" ? "More" : "Dropped out", b[2]));
      return { rows };
    }
    case "tile": case "arc": { // a tree node: "173.2 GiB · 17.5% of the whole" and "In Media. 28.1% of Media. 3 inside; click to open."
      const a = M(/^(.+?) · (.+?) of (.+)$/, m.meta); if (!a) return {};
      const rows = [r("Size", a[1]), r(cap(`of ${a[3]}`), a[2])];
      let hint: string | undefined;
      for (const part of (m.text ?? "").split(/\.\s+|\.$/).map((x) => x.trim()).filter(Boolean)) {
        const inn = M(/^In (.+)$/, part), of = M(/^(.+?) of (.+)$/, part), kids = M(/^(\d+) inside; (click to open)$/, part);
        if (inn) rows.push(r("In", inn[1])); else if (kids) { rows.push(r("Inside", kids[1])); hint = cap(kids[2]); } else if (of) rows.push(r(cap(`of ${of[2]}`), of[1]));
      }
      return { rows, hint };
    }
    case "day": { // a calendar day: "commits: 10" or "No data"
      const a = M(/^(.+?): (.+)$/, m.meta); if (a) return { rows: [r(cap(a[1]), a[2])] };
      return m.meta === "No data" ? { rows: [r("Value", "No data")] } : {};
    }
    case "bin": { // a histogram bin of one series: "35 of 400 values · 8.8%"
      const a = M(/^(\d[\d,]*) of (\d[\d,]*) values · (.+)$/, m.meta); if (!a) return {};
      return { rows: [r("Values", `${a[1]} of ${a[2]}`), r("Share", a[3])] };
    }
    case "box": case "violin": { // "min 1 · p25 2 · median 3 · p75 4 · max 5 · 2 outliers"
      const rows: CardRow[] = [], n = M(/^(\d[\d,]*) values$/, m.meta);
      if (n) rows.push(r("Values", n[1]));
      for (const part of (m.text ?? "").split(" · ")) {
        const a = M(/^(min|p25|median|p75|max) (.+)$/, part), o = M(/^(\d+) outliers?$/, part);
        if (a) rows.push(r(a[1] === "p25" || a[1] === "p75" ? a[1] : cap(a[1]), a[2])); else if (o) rows.push(r("Outliers", o[1]));
      }
      return rows.length > 1 ? { rows } : {};
    }
    case "bar": { // a waterfall step: "Total 12", "Start 5" or "+3 → 8"
      const a = M(/^(Total|Start) (.+)$/, m.meta), b = M(/^([+-]?.+?) → (.+)$/, m.meta);
      if (a) return { rows: [r(a[1], a[2])] };
      if (b) { const f = M(/^Running total goes from (.+) to (.+)\.$/, m.text); return { rows: [r("Change", b[1]), ...(f ? [r("From", f[1])] : []), r("Running total", b[2])] }; }
      return {};
    }
    default: return {};
  }
}
