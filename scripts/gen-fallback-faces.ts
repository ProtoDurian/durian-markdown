// Pass 21k: prints the metric-matched fallback @font-face rules of src/ui/theme.css from the numbers scripts/measure-fallback-fonts.ts printed: bun scripts/gen-fallback-faces.ts out.json
const m = await Bun.file(process.argv[2]).json();
const pct = (x: number) => (Math.round(x * 10000) / 100).toFixed(2).replace(/\.?0+$/, "") + "%";
const out: string[] = [];
type Face = { fam: string; weight: number; web: string; local: string; local_names: string[]; vm: { asc: number; desc: number; gap: number } };
const poppinsVm = { asc: 1.05, desc: 0.35, gap: 0.1 }, interVm = { asc: 0.969, desc: 0.241, gap: 0 }, plexVm = { asc: 1.025, desc: 0.275, gap: 0 };
const face = (name: string, weight: number, locals: string[], s: number, vm: { asc: number; desc: number; gap: number }) =>
  `@font-face { font-family: "${name}"; font-style: normal; font-weight: ${weight}; src: ${locals.map((l) => `local("${l}")`).join(", ")}; size-adjust: ${pct(s)}; ascent-override: ${pct(vm.asc / s)}; descent-override: ${pct(vm.desc / s)}; line-gap-override: ${pct(vm.gap / s)}; }`;
// sans: Poppins 300/400/500/600 and DMD Data (Inter) 400/500/600 against Arial, Roboto, DejaVu Sans
const sans = [
  { n: "Arial", loc: { r: ["Arial", "ArialMT", "Helvetica", "Liberation Sans"], b: ["Arial Bold", "Arial-BoldMT", "Helvetica Bold", "Helvetica-Bold", "Liberation Sans Bold"] }, w: (w: number) => m[w >= 600 ? "lib-700" : "lib-400"].w },
  { n: "Roboto", loc: { r: ["Roboto", "Roboto-Regular"], b: ["Roboto Bold", "Roboto-Bold"], l: ["Roboto Light", "Roboto-Light", "Roboto"], mm: ["Roboto Medium", "Roboto-Medium", "Roboto"] }, w: (w: number) => m["roboto-" + (w >= 600 ? 700 : w)].w },
  { n: "DejaVu", loc: { r: ["DejaVu Sans", "DejaVuSans"], b: ["DejaVu Sans Bold", "DejaVuSans-Bold"] }, w: (w: number) => m[w >= 600 ? "DejaVu Sans-700" : "dejavu-400"].w },
] as const;
for (const [fam, key, weights, vm] of [["Poppins Fallback", "poppins", [300, 400, 500, 600], poppinsVm], ["DMD Data Fallback", "inter", [400, 500, 600], interVm]] as const) {
  for (const f of sans) for (const w of weights) {
    const web = m[`${key}-${w}`].w, s = web / (f.w(w) as number);
    const l: any = f.loc; const locals = w >= 600 ? l.b : w === 300 && l.l ? l.l : w === 500 && l.mm ? l.mm : l.r;
    out.push(face(`${fam} ${f.n}`, w, locals, s, vm));
  }
  out.push("");
}
// mono: Plex advance 0.6 em at every weight
const mono = [
  { n: "Consolas", s: 0.6 / (1126 / 2048), r: ["Consolas"], b: ["Consolas Bold", "Consolas-Bold"] },
  { n: "Menlo", s: 0.6 / (1233 / 2048), r: ["Menlo", "Menlo-Regular", "DejaVu Sans Mono", "DejaVuSansMono"], b: ["Menlo Bold", "Menlo-Bold", "DejaVu Sans Mono Bold", "DejaVuSansMono-Bold"] },
  { n: "Courier", s: 1, r: ["Liberation Mono", "Courier New", "CourierNewPSMT", "Droid Sans Mono", "Roboto Mono"], b: ["Liberation Mono Bold", "Courier New Bold", "CourierNewPS-BoldMT", "Droid Sans Mono", "Roboto Mono Bold"] },
];
for (const f of mono) for (const w of [400, 500, 600]) out.push(face(`Plex Mono Fallback ${f.n}`, w, w >= 600 ? f.b : f.r, f.s, plexVm));
console.log(out.join("\n"));
console.error(JSON.stringify({ plexW: m["plex-400"].w / 9286 }));
export {};
