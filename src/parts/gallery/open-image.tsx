// One picture in the full-screen viewer, for a plain image in prose (react/markdown.tsx). It is a separate file so the
// viewer is loaded only when a reader first opens a picture: nothing of it is fetched when the page opens.
import React from "react";
import { Lightbox, Portal } from "./lightbox";

const one = () => {};
export default function OpenImage({ anchor, href, alt, caption, onClose }: { anchor: React.RefObject<HTMLElement | null>; href: string; alt: string; caption?: string; onClose: () => void }) {
  return <Portal root={anchor}><Lightbox images={[{ alt, caption, href }]} index={0} onIndex={one} onClose={onClose} /></Portal>;
}
