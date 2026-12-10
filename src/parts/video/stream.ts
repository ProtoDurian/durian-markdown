import type Hls from "hls.js";

type StreamCallbacks = { attached: (mode: "native" | "hls") => void; play: () => void; failed: () => void };

/** Called only after Play. Native HLS first (Safari, and Chrome builds that advertise it), otherwise the pinned
 * hls.js light build over MSE. No Worker/blob script, eval, remote script or Trusted Types policy is needed. */
export function playStream(video: HTMLVideoElement, src: string, callbacks: StreamCallbacks): () => void {
  let dead = false, hls: Hls | null = null, failed = false;
  const fail = () => { if (!dead && !failed) { failed = true; callbacks.failed(); } };
  const native = !!(video.canPlayType("application/vnd.apple.mpegurl") || video.canPlayType("application/x-mpegURL"));
  if (native) {
    video.addEventListener("error", fail);
    video.src = src; video.load(); callbacks.attached("native"); callbacks.play();
  } else {
    void import("./hls-light").then(({ default: Hls }) => {
      if (dead) return;
      if (!Hls.isSupported()) { fail(); return; }
      hls = new Hls({ enableWorker: false, maxBufferLength: 10, maxMaxBufferLength: 20, backBufferLength: 30 });
      hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) fail(); });
      hls.on(Hls.Events.MANIFEST_PARSED, () => { if (!dead && !failed) { callbacks.attached("hls"); callbacks.play(); } });
      hls.attachMedia(video); hls.loadSource(src);
    }).catch(fail);
  }
  return () => {
    dead = true; video.removeEventListener("error", fail);
    hls?.destroy();
    if (native && video.getAttribute("src") === src) { video.removeAttribute("src"); video.load(); }
  };
}
