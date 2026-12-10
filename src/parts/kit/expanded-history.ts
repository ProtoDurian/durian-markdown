import { useCallback, useEffect, useRef } from "react";
import { useDh } from "../../react/context";

const KEY = "__dhExpanded";
type Entry = { id: string; closing: boolean };

/** One same-URL history entry for an expanded view. Back (including a browser edge gesture) dismisses it. Button,
 * Escape and native-player exits consume that same entry. Opening happens in the interaction, not a mount effect,
 * so React's StrictMode effect replay never adds a second entry. Forward does not reopen a dismissed view. */
export function useExpandedHistory(onDismiss: () => void) {
  const enabled = useDh().history !== false;
  const dismiss = useRef(onDismiss); dismiss.current = onDismiss;
  const entry = useRef<Entry | null>(null);
  const open = useCallback(() => {
    if (entry.current) return !entry.current.closing;
    if (!enabled) return true;
    const id = `dh-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    const base = history.state;
    history.pushState(base !== null && typeof base === "object" && !Array.isArray(base)
      ? { ...base, [KEY]: id } : { [KEY]: id, __dhHostState: base }, "");
    entry.current = { id, closing: false };
    return true;
  }, [enabled]);
  const close = useCallback(() => {
    const own = entry.current;
    if (own?.closing) return;
    if (own && history.state?.[KEY] === own.id) { own.closing = true; history.back(); }
    else { entry.current = null; dismiss.current(); }
  }, []);
  useEffect(() => {
    const pop = () => {
      if (entry.current && history.state?.[KEY] !== entry.current.id) {
        entry.current = null;
        dismiss.current();
      }
    };
    addEventListener("popstate", pop);
    return () => {
      removeEventListener("popstate", pop);
      const own = entry.current;
      entry.current = null;
      if (own && !own.closing && history.state?.[KEY] === own.id) history.back();
    };
  }, []);
  return { open, close };
}
