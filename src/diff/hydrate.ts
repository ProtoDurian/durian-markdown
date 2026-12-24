// hydrate (package 0.12.0): wires the controls of the static HTML renderDiffHtml wrote, with no React. The state lives in
// attributes (data-view, data-ws on the root, data-open on a fold), and the style sheet shows what they say, so a click
// only moves an attribute. Wired: the fold buttons ("N unchanged blocks"), the Rendered / Raw switch, the White space
// toggle. A static page keeps the layout it was rendered with, and a part inside (animation, chart ...) stays at its
// first step: hydrateReact(root, model, opts) makes everything live (the parts' own controls, the layout switch).
import type { DiffModel } from "./model";
import type { DiffHtmlOptions } from "./html";

const rootOf = (el: Element): HTMLElement | null => (el.matches(".dh-diff") ? (el as HTMLElement) : el.querySelector<HTMLElement>(".dh-diff"));
function press(root: Element, act: string, on: boolean) { root.querySelectorAll(`[data-dh-act="${act}"]`).forEach((b) => b.setAttribute("aria-pressed", String(on))); }

/** Wire the controls under `el` (the element the HTML went into, or the .dh-diff root itself). Returns a function that unwires. */
export function hydrate(el: Element): () => void {
  const root = rootOf(el);
  if (!root) return () => {};
  const onClick = (e: Event) => {
    const btn = (e.target as Element | null)?.closest<HTMLElement>("[data-dh-act]");
    if (!btn || !root.contains(btn) || (btn as HTMLButtonElement).disabled) return;
    const act = btn.getAttribute("data-dh-act")!;
    if (act === "gap") {
      const gap = btn.closest<HTMLElement>(".dh-gap");
      if (!gap) return;
      const open = gap.getAttribute("data-open") !== "1";
      gap.setAttribute("data-open", open ? "1" : "0");
      btn.setAttribute("aria-expanded", String(open));
    } else if (act === "ws") {
      const on = root.getAttribute("data-ws") !== "on";
      root.setAttribute("data-ws", on ? "on" : "off");
      btn.setAttribute("aria-pressed", String(on));
      // a fold that holds white-space changes is open while White space is on
      for (const gap of root.querySelectorAll<HTMLElement>('.dh-gap[data-has-ws="1"]')) { gap.setAttribute("data-open", on ? "1" : "0"); gap.querySelector("[data-dh-act=gap]")?.setAttribute("aria-expanded", String(on)); }
    } else if (act.startsWith("view:")) {
      const v = act.slice(5);
      root.setAttribute("data-view", v);
      press(root, "view:rendered", v === "rendered"); press(root, "view:raw", v === "raw");
      root.querySelector(".dh-rendered")?.toggleAttribute("hidden", v !== "rendered");
      root.querySelector(".dh-rawview")?.toggleAttribute("hidden", v !== "raw");
    }
  };
  root.addEventListener("click", onClick);
  // 0.12.0 release review: no part here goes live (no React), so a held drawing ("hold, then show", parts.css) shows the server's at once
  for (const f of root.querySelectorAll("figure.part:not([data-dh-shown])")) if (f.querySelector(":scope > .dh-turn")) f.setAttribute("data-dh-shown", "late");
  root.setAttribute("data-hydrated", "1");
  return () => { root.removeEventListener("click", onClick); root.removeAttribute("data-hydrated"); };
}

/** Hydrate the same diff with React (pass the model and the options renderDiffHtml was given): every control and every part is live. Loads React when called. */
export async function hydrateReact(el: Element, model: DiffModel, opts: DiffHtmlOptions = {}): Promise<{ unmount(): void }> {
  const [dom, { renderDiff }] = await Promise.all([import("react-dom/client"), import("./view")]);
  // a bundler's split chunk can wrap this CommonJS module as a default export only
  const hydrateRoot = (dom as any).hydrateRoot ?? (dom as any).default?.hydrateRoot;
  const { identifierPrefix, ...view } = opts;
  const root = hydrateRoot(el, renderDiff(model, { modeToggle: false, ...view }), { identifierPrefix, onRecoverableError: () => {} });
  return { unmount: () => root.unmount() };
}
