// One options menu for a part (pass 19, B10): a button that opens a panel holding the part's settings, so the part itself
// shows only its content. On a laptop the panel is a popover under the button (Esc, a tap outside or Tab away closes it); on a
// phone (a viewport of 600 px or less) it is a modal sheet at the bottom: a backdrop, focus kept inside, Esc, the close button,
// the backdrop or the browser's Back closes it. The sheet is drawn into the document's own root (where the theme's variables
// live and no size container clips a fixed box), the way the gallery's full-screen view is.
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useExpandedHistory } from "./expanded-history";

const PHONE = "(max-width: 600px)";
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** close(false) closes without moving focus back to the button (for an action that puts focus somewhere else) */
export interface MenuApi { close: (refocus?: boolean) => void; phone: boolean }

export function OptionsMenu({ label, title, closeLabel = "Close", badge = 0, badgeLabel, className, children }: {
  /** the button's words */
  label: string;
  /** the panel's name (its heading and its accessible name) */
  title: string;
  closeLabel?: string;
  /** how many settings differ from the defaults: shown as a count on the button */
  badge?: number;
  badgeLabel?: string;
  className?: string;
  children: (api: MenuApi) => React.ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(false);
  const host = useRef<HTMLSpanElement>(null), btn = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const back = useRef(false);               // true when the close should return focus to the button (a keyboard or button close, not a tap elsewhere)
  const hist = useExpandedHistory(() => { setOpen(false); if (back.current) { back.current = false; setTimeout(() => btn.current?.focus(), 0); } });
  const close = useCallback((refocus = true) => { back.current = refocus; hist.close(); }, [hist]);
  const show = () => {
    const p = typeof matchMedia === "function" && matchMedia(PHONE).matches;
    setPhone(p); if (p) hist.open(); setOpen(true);
  };
  // the panel takes focus when it opens
  useEffect(() => { if (!open) return; panel.current?.focus({ preventScroll: true }); if (!phone) panel.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [open]);  // eslint-disable-line react-hooks/exhaustive-deps
  // Esc, and a press outside a popover
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(true); } };
    const down = (e: PointerEvent) => { if (phone) return; const t = e.target as Node; if (host.current?.contains(t)) return; close(false); };
    document.addEventListener("keydown", key, true); document.addEventListener("pointerdown", down, true);
    return () => { document.removeEventListener("keydown", key, true); document.removeEventListener("pointerdown", down, true); };
  }, [open, phone, close]);
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !panel.current) return;
    const f = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]; if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (phone) {   // modal: Tab stays in the sheet
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  };
  // a popover closes when focus leaves it (Tab away); a sheet is modal and keeps it
  const blur = (e: React.FocusEvent) => { if (phone || !open) return; const to = e.relatedTarget as Node | null; if (to && !host.current?.contains(to)) close(false); };
  const body = (
    <div ref={panel} id={id} className={`dh-menu${phone ? " dh-menu-sheet" : ""}${className ? ` ${className}` : ""}`} data-dh-slot="options" role="dialog" aria-modal={phone || undefined} aria-label={title} tabIndex={-1} onKeyDown={trap}>
      <div className="dh-menu-top">
        <span className="dh-menu-title">{title}</span>
        <button type="button" className="dh-menu-x" aria-label={closeLabel} onClick={() => close(true)}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></button>
      </div>
      <div className="dh-menu-body">{children({ close: (refocus = true) => close(refocus), phone })}</div>
    </div>
  );
  const root = open && phone ? (btn.current?.closest(".dh-doc") ?? document.body) : null;
  return (
    <span ref={host} className="dh-menu-host" onBlur={blur}>
      <button ref={btn} type="button" className="dh-menu-btn" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => (open ? close(true) : show())}>
        <svg className="dh-menu-i" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M2 4h7M12 4h2M2 8h2M7 8h7M2 12h9M14 12h0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="10.5" cy="4" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" /><circle cx="5.5" cy="8" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" /><circle cx="12.5" cy="12" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
        <span className="dh-menu-lab">{label}</span>
        {badge > 0 ? <span className="dh-menu-badge" aria-label={badgeLabel ?? `${badge} changed`}>{badge}</span> : null}
      </button>
      {open && !phone ? body : null}
      {root ? createPortal(<div className="dh-menu-layer"><div className="dh-menu-back" onClick={() => close(true)} aria-hidden="true" />{body}</div>, root) : null}
    </span>
  );
}
