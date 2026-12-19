// The video part (format version 11): our own controls over the browser's video element. A big play button on the poster,
// a seek bar with the chapters as segments (hover shows the chapter and, with thumbs:, a still), time, volume, speed,
// captions drawn by us from WebVTT, picture in picture and full screen. Keys as on the big sites; on a phone a double
// tap on the left or right third jumps 10 s. `clip` is a short silent loop that plays only while in view.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Budget, partLimitsOf } from "../../core/budget";
import type { PartViewProps } from "../types";
import { extOf, fmtTime } from "../downloads/media";
import { Icon, Menu, STR, clamp, onButton, pct, typing, useDrag, useMediaUrl, useNear, useReducedMotion } from "../downloads/media-ui";
import { mediaText } from "../downloads/media-fetch";
import { refusedText, useHasLoader, useMediaSrcs, useMediaVia, useSeen } from "../../react/media-loader";
import { cssUrl, spriteOk } from "../../media-loader";
import { Transcript } from "../audio/transcript";
import { parseVtt, speakerOf, type VttCue } from "../audio/timed";
import type { VideoSpec } from "./part";
import { useExpandedHistory } from "../kit/expanded-history";
import { playStream } from "./stream";

const MIME: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", ogv: "video/ogg", mov: "video/quicktime", m3u8: "application/vnd.apple.mpegurl" };
type Thumb = { src: string; x: number; y: number; w: number; h: number } | null;
/** "sprite.jpg#xywh=0,0,160,90" to the file and [x, y, w, h] (160 by 90 when there is none): one scan, no regular expression */
function splitXywh(t: string): [string, [number, number, number, number]] {
  const k = t.indexOf("#xywh=");
  const dflt: [number, number, number, number] = [0, 0, 160, 90];
  if (k < 0) return [t, dflt];
  const nums = t.slice(k + 6).split(",");
  if (nums.length !== 4) return [t, dflt];
  const v = nums.map((n) => (n.length > 0 && n.length < 6 && [...n].every((c) => c >= "0" && c <= "9") ? +n : NaN));
  return v.some((n) => Number.isNaN(n)) ? [t, dflt] : [t.slice(0, k), [v[0], v[1], v[2], v[3]]];
}

/** a budget of its own for reading one file in the browser (the page's budget was spent when the page was parsed) */
const scratch = () => new Budget(partLimitsOf(), null, null, "the video part");

export default function VideoView({ data: spec }: PartViewProps<VideoSpec>) {
  const url = useMediaUrl();
  const via = useMediaVia("video"), hasLoader = useHasLoader();
  const caps = spec.caps;
  const root = useRef<HTMLDivElement>(null);
  // with a loader: the poster and the small files are asked for once the part is near the viewport; the video itself (a clip: once near) when the reader presses Play
  const seen = useSeen(root), [want, setWant] = useState(false), [ready, setReady] = useState(false), pend = useRef(false);
  const streamFile = spec.clip ? "" : spec.stream || (extOf(spec.src) === "m3u8" ? spec.src : "");
  const [streamFailed, setStreamFailed] = useState(false), streamAttached = useRef(false), resume = useRef<number | null>(null);
  const all = [spec.src, ...spec.sources];
  const [posterState] = useMediaSrcs("video", [{ url: spec.poster || null, kind: "image", role: "poster" }], seen);
  const sourceStates = useMediaSrcs("video", all.map((s, k) => ({ url: s, kind: "video" as const, role: k ? "source" : undefined })), seen && (spec.clip || want) && (!streamFile || streamFailed));
  const [streamState] = useMediaSrcs("video", [{ url: streamFile || null, kind: "video", role: "stream" }], seen && want && !streamFailed);
  // HLS does not resolve the MP4 playback source. Ask separately for the download, without attaching or fetching it.
  // Without a loader the MP4 address is a media address, so the host's image policy judges it (as before 0.10.0), not the link policy.
  const [downloadState] = useMediaSrcs("video", [{ url: spec.download && streamFile ? spec.src : null, kind: "video", role: "download" }], seen && spec.download && !!streamFile);
  const pending = sourceStates.some((x) => x.status === "idle" || x.status === "loading");
  const posterUrl = spec.poster && posterState.status === "ready" ? posterState.src : null;
  const sourceUrls = streamFile && !streamFailed ? [] : all.map((s, k) => ({ s, st: sourceStates[k] })).filter((x): x is { s: string; st: { status: "ready"; src: string } } => x.st.status === "ready").map(({ s, st }) => ({ s, u: st.src }));
  const src = sourceStates[0].status === "ready" ? sourceStates[0].src : "";
  const downloadSrc = src || (streamFile && downloadState.status === "ready" ? downloadState.src : hasLoader ? null : url(spec.src, "image"));
  const vid = useRef<HTMLVideoElement>(null), bar = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(spec.start), [dur, setDur] = useState(spec.duration ?? 0), [playing, setPlaying] = useState(false), [started, setStarted] = useState(false), [buffered, setBuffered] = useState(0);
  const [rate, setRate] = useState(1), [muted, setMuted] = useState(spec.clip), [vol, setVol] = useState(1), [cc, setCc] = useState(-1), [tracks, setTracks] = useState<Record<number, VttCue[]>>({});
  const [thumbs, setThumbs] = useState<{ start: number; end: number; text: string }[]>([]), [hover, setHover] = useState<{ x: number; t: number } | null>(null), [idle, setIdle] = useState(false);
  // the sprite files of the thumbnail track: with a loader each is asked for (at most 8 distinct); without one the urlPolicy answers when a thumbnail is shown
  const thumbFiles = useMemo(() => { const out: string[] = []; for (const c of thumbs) { const f = splitXywh(c.text)[0]; if (f && !out.includes(f)) { out.push(f); if (out.length >= 8) break; } } return out; }, [thumbs]);
  const thumbStates = useMediaSrcs("video", thumbFiles.map((f) => ({ url: f, kind: "image" as const, role: "thumbs" })), seen);
  const [full, setFull] = useState(false), [err, setErr] = useState(""), [flash, setFlash] = useState<{ side: "l" | "r"; n: number } | null>(null), [open, setOpen] = useState(spec.transcript === "open");
  const [pageFull, setPageFull] = useState(false), [fullNote, setFullNote] = useState("");
  const fullWaiting = useRef(false);
  const nativeFull = useRef(false);
  const { open: openExpanded, close: closeExpanded } = useExpandedHistory(() => {
    setPageFull(false); setFull(false);
    if (document.fullscreenElement === root.current) void document.exitFullscreen().catch(() => {});
    if (nativeFull.current) { nativeFull.current = false; try { (vid.current as HTMLVideoElement & { webkitExitFullscreen?: () => void })?.webkitExitFullscreen?.(); } catch {} }
  });
  const [cues, setCues] = useState(spec.cues), [pipOk, setPipOk] = useState(false);
  const reduced = useReducedMotion(), near = useNear(root, 120);
  const dragging = useRef(false), tref = useRef(spec.start), idleT = useRef<any>(0), tap = useRef<{ at: number; side: string; timer: any } | null>(null);
  const D = dur || spec.duration || 0;

  const seek = useCallback((to: number) => { const v = vid.current, d = (v && Number.isFinite(v.duration) && v.duration) || D; const x = clamp(to, 0, d || to); tref.current = x; if (v) v.currentTime = x; setT(x); }, [D]);
  // a browser that wants play() inside the click itself (not after the loader's answer) refuses it: the reader presses Play again, now with the file at hand
  const playFailed = useCallback((e: any) => { if (e?.name === "NotAllowedError") { setStarted(false); setReady(true); } else setErr(`${STR.loadFail}: ${spec.src}`); }, [spec.src]);
  const toggle = useCallback(() => {
    const v = vid.current; if (!v) return;
    if (streamFile && !streamFailed) {
      if (!want) { setFullNote(""); setWant(true); setStarted(true); return; }
      if (!streamAttached.current) return;
    }
    // the loader has not given the file yet: ask for it now, and play when it arrives
    if ((!streamFile || streamFailed) && hasLoader && !sourceUrls.length && pending) { pend.current = true; setWant(true); setStarted(true); return; }
    if (v.paused) { setStarted(true); void v.play().catch(playFailed); } else v.pause();
  }, [spec.src, hasLoader, pending, sourceUrls.length, playFailed, streamFile, streamFailed, want]);
  useEffect(() => { if (!pend.current || !sourceUrls.length) return; pend.current = false; const v = vid.current; if (!v) return; v.load(); void v.play().catch(playFailed); }, [sourceUrls.length, spec.src, playFailed]);
  const failStream = useCallback(() => { streamAttached.current = false; if (vid.current) vid.current.dataset.stream = "file"; resume.current = vid.current?.currentTime ?? 0; pend.current = true; setErr(""); setStreamFailed(true); }, []);
  const streamSrc = streamState.status === "ready" ? streamState.src : "";
  useEffect(() => {
    if (!streamFile || !want || streamFailed) return;
    if (streamState.status === "refused") { failStream(); return; }
    const v = vid.current; if (!v || !streamSrc) return;
    let stopped = false;
    const stop = playStream(v, streamSrc, {
      attached: (mode) => { streamAttached.current = true; v.dataset.stream = mode; },
      play: () => { void v.play().catch((e) => { if (!stopped) { if (e?.name === "NotSupportedError") failStream(); else playFailed(e); } }); },
      failed: failStream,
    });
    return () => { stopped = true; streamAttached.current = false; stop(); };
  }, [streamFile, streamSrc, streamState.status, want, streamFailed, failStream, playFailed]);

  useEffect(() => {
    const v = vid.current; if (!v) return;
    const meta = () => { if (Number.isFinite(v.duration)) setDur(v.duration); if (resume.current !== null) { const at = resume.current; resume.current = null; if (at > 0) v.currentTime = at; } if (spec.start && v.currentTime < 0.01) v.currentTime = spec.start; if (fullWaiting.current) { fullWaiting.current = false; setFullNote("Ready: press full screen"); } };
    const time = () => { if (!dragging.current) { tref.current = v.currentTime; setT(v.currentTime); } };
    const prog = () => { try { setBuffered(v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0); } catch {} };
    const pl = () => { setPlaying(true); setStarted(true); setReady(false); }, pa = () => setPlaying(false), er = () => setErr(`${STR.loadFail}: ${spec.src}`);
    const evs: [string, any][] = [["loadedmetadata", meta], ["durationchange", meta], ["timeupdate", time], ["progress", prog], ["play", pl], ["pause", pa], ["ended", pa], ["error", er]];
    for (const [n, f] of evs) v.addEventListener(n, f);
    if (v.readyState >= 1) meta();
    setPipOk(!!(document as any).pictureInPictureEnabled && !!v.requestPictureInPicture);
    return () => { for (const [n, f] of evs) v.removeEventListener(n, f); };
  }, [spec.src, spec.start]);
  // a speed picked before Play: v.load() (when the file arrives) puts the rate back to the element's default, so the default is set too
  // and the rate is set again when the new load starts and when the data arrives (the same fix as the audio part's, pass 19 S20)
  const rateRef = useRef(rate); rateRef.current = rate;
  useEffect(() => {
    const v = vid.current; if (!v) return;
    const apply = () => { if (v.defaultPlaybackRate !== rateRef.current) v.defaultPlaybackRate = rateRef.current; if (v.playbackRate !== rateRef.current) v.playbackRate = rateRef.current; };
    apply(); const ev = ["loadstart", "loadedmetadata", "play", "playing"]; ev.forEach((n) => v.addEventListener(n, apply));
    return () => ev.forEach((n) => v.removeEventListener(n, apply));
  }, [spec.src, sourceUrls.length]);
  useEffect(() => { const v = vid.current; if (v) { v.defaultPlaybackRate = rate; v.playbackRate = rate; v.muted = muted; v.volume = vol; } }, [rate, muted, vol]);
  useEffect(() => {
    const f = () => { if (document.fullscreenElement === root.current) { setFull(true); } else if (!pageFull) { setFull(false); closeExpanded(); } };
    const begin = () => { nativeFull.current = true; openExpanded(); setFull(true); };
    const end = () => { nativeFull.current = false; setFull(false); closeExpanded(); };
    const v = vid.current;
    document.addEventListener("fullscreenchange", f);
    v?.addEventListener("webkitbeginfullscreen", begin); v?.addEventListener("webkitendfullscreen", end);
    return () => { document.removeEventListener("fullscreenchange", f); v?.removeEventListener("webkitbeginfullscreen", begin); v?.removeEventListener("webkitendfullscreen", end); };
  }, [pageFull, openExpanded, closeExpanded]);
  // iPhone has no element fullscreen. A manual popover puts the same player in the top layer without remounting the
  // video, so time, captions and controls survive. It expands within the page; the browser's bars remain its own.
  useEffect(() => {
    if (!pageFull) return;
    const r = root.current!, overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); closeExpanded(); }
      if (e.key === "Tab") {
        const controls = [...r.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]')].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight && getComputedStyle(el).visibility !== "hidden"; });
        const end = e.shiftKey ? controls[0] : controls[controls.length - 1];
        if (document.activeElement === end || !r.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? controls[controls.length - 1] : controls[0])?.focus(); }
      }
    };
    document.addEventListener("keydown", esc, true);
    r.querySelector<HTMLButtonElement>('[data-dh-slot="fullscreen"]')?.focus();
    return () => { document.removeEventListener("keydown", esc, true); document.body.style.overflow = overflow; try { r.hidePopover?.(); } catch {} r.removeAttribute("popover"); };
  }, [pageFull, closeExpanded]);
  // a clip plays while it is in view, and stops off screen or with reduced motion
  useEffect(() => { const v = vid.current; if (!v || !spec.clip) return; if (near && !reduced) void v.play().catch(() => {}); else v.pause(); }, [near, reduced, spec.clip, sourceUrls.length]);
  // a transcript file
  useEffect(() => {
    if (!spec.transcriptFile || spec.cues.length || !seen) return; let dead = false;
    const tu = url(spec.transcriptFile, "image"); if (!tu) return;
    const controller = new AbortController();
    mediaText(tu, caps.transcriptBytes, controller.signal, via(spec.transcriptFile, "text", "transcript")).then((txt) => { if (dead) return; const l = parseVtt(txt, scratch(), caps.vttCues).map((c) => { const [sp, text] = speakerOf(c.text); return { t: c.start, speaker: sp, text: text.split("\n").join(" "), line: 0 }; }); setCues(l.slice(0, caps.transcriptLines)); }).catch(() => {});
    return () => { dead = true; controller.abort(); };
  }, [spec.transcriptFile, spec.cues.length, url, caps, seen]);
  // captions: the chosen track is fetched once, and drawn by us
  useEffect(() => {
    if (cc < 0 || tracks[cc]) return; let dead = false;
    const cu = url(spec.captions[cc].src, "image");
    if (!cu) { setTracks((x) => ({ ...x, [cc]: [] })); return; }
    const controller = new AbortController();
    mediaText(cu, caps.vttBytes, controller.signal, via(spec.captions[cc].src, "text", "captions")).then((txt) => { if (!dead) setTracks((x) => ({ ...x, [cc]: parseVtt(txt, scratch(), caps.vttCues) })); }).catch(() => { if (!dead) setTracks((x) => ({ ...x, [cc]: [] })); });
    return () => { dead = true; controller.abort(); };
  }, [cc, spec.captions, url, caps, tracks]);
  useEffect(() => { const d = spec.captions.findIndex((c) => c.default); if (d >= 0) setCc(d); }, [spec.captions]);
  // thumbnails
  useEffect(() => {
    if (!spec.thumbs || !seen) return; let dead = false;
    const th = url(spec.thumbs, "image"); if (!th) return;
    const controller = new AbortController();
    mediaText(th, caps.thumbsBytes, controller.signal, via(spec.thumbs, "text", "thumbs")).then((txt) => { if (!dead) setThumbs(parseVtt(txt, scratch(), caps.vttCues).map((c) => ({ start: c.start, end: c.end, text: c.text.trim() }))); }).catch(() => {});
    return () => { dead = true; controller.abort(); };
  }, [spec.thumbs, url, caps, seen]);

  // controls hide after a while of a playing video with no pointer movement
  const wake = useCallback(() => { setIdle(false); clearTimeout(idleT.current); idleT.current = setTimeout(() => { if (!root.current?.contains(document.activeElement) || document.activeElement === stage.current) setIdle(true); }, 2600); }, []);
  useEffect(() => { if (!playing) { clearTimeout(idleT.current); setIdle(false); } else wake(); return () => clearTimeout(idleT.current); }, [playing, wake]);

  const segs = useMemo(() => {
    const ch = spec.chapters; const total = D || 1;
    if (!ch.length) return [{ a: 0, b: total, title: "" }];
    const starts = ch[0].t > 0 ? [{ t: 0, title: "" }, ...ch] : ch;
    return starts.map((c, i) => ({ a: c.t, b: starts[i + 1]?.t ?? total, title: c.title }));
  }, [spec.chapters, D]);
  const drag = useDrag((f, phase) => { dragging.current = phase !== "up"; const to = f * (D || 0); tref.current = to; setT(to); if (phase === "up") seek(to); }, (cx) => { const r = bar.current!.getBoundingClientRect(); return clamp((cx - r.left) / r.width, 0, 1); }, () => { dragging.current = false; const now = vid.current?.currentTime ?? tref.current; tref.current = now; setT(now); });
  const segAt = (tm: number) => segs.find((s) => tm >= s.a && tm < s.b) ?? segs[segs.length - 1];
  const thumbAt = (tm: number): Thumb => {
    const c = thumbs.find((x) => tm >= x.start && tm < x.end) ?? null; if (!c) return null;
    const [file, xywh] = splitXywh(c.text);
    const ts = thumbStates[thumbFiles.indexOf(file)];
    const u = hasLoader ? (ts && ts.status === "ready" ? ts.src : null) : url(file, "image"); if (!u) return null;
    // the name is the author's text and the policy saw one string: nothing in it may end the CSS string or start another url() (SECURITY.md)
    if (!spriteOk(u)) return null;
    return { src: u, x: xywh[0], y: xywh[1], w: xywh[2], h: xywh[3] };
  };

  const fullscreen = () => {
    const r = root.current; if (!r) return;
    setFullNote("");
    if (full || pageFull || document.fullscreenElement === r) { closeExpanded(); return; }
    const fallback = () => {
      if (r.showPopover) {
        r.setAttribute("popover", "manual");
        try { r.showPopover(); if (!openExpanded()) { r.hidePopover(); return; } setPageFull(true); setFull(true); wake(); return; }
        catch { r.removeAttribute("popover"); }
      }
      // Older Safari: its video-only native player needs metadata and a fresh user gesture.
      const v = vid.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void; webkitSupportsFullscreen?: boolean }) | null;
      if (v?.webkitEnterFullscreen) {
        if (v.readyState < 1) {
          // A stream (and its optional player library) starts only on Play, even in this older native-player path.
          if (streamFile && !streamFailed && !want) { closeExpanded(); setFullNote("Press Play before opening full screen."); return; }
          closeExpanded(); fullWaiting.current = true; setWant(true); setFullNote("Loading video. Press full screen again when it is ready."); return;
        }
        try { if (v.webkitSupportsFullscreen !== false) { if (!openExpanded()) return; v.webkitEnterFullscreen(); return; } } catch { /* show a clear answer below */ }
      }
      closeExpanded();
      setFullNote("Full screen is not available in this browser.");
    };
    if (r.requestFullscreen && document.fullscreenEnabled !== false) {
      // Fullscreen consumes user activation. Record the Back entry synchronously before asking for it.
      if (!openExpanded()) return;
      try { void r.requestFullscreen().catch(fallback); } catch { fallback(); }
    }
    else fallback();
  };
  const pip = () => { const v = vid.current as any; if ((document as any).pictureInPictureElement) void (document as any).exitPictureInPicture(); else void v?.requestPictureInPicture?.().catch(() => {}); };

  const key = (e: React.KeyboardEvent) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key, step = (s: number) => { e.preventDefault(); seek(tref.current + s); wake(); };
    if ((k === " " || k === "Enter") && onButton(e)) return;
    if (k === " " || k === "k") { e.preventDefault(); toggle(); }
    else if (k === "j") step(-10); else if (k === "l") step(10);
    else if (k === "ArrowLeft") step(-5); else if (k === "ArrowRight") step(5);
    else if (k === "ArrowUp") { e.preventDefault(); setVol((v) => clamp(v + 0.1, 0, 1)); setMuted(false); } else if (k === "ArrowDown") { e.preventDefault(); setVol((v) => clamp(v - 0.1, 0, 1)); }
    else if (k === "f") { e.preventDefault(); fullscreen(); } else if (k === "c" && spec.captions.length) { e.preventDefault(); setCc((c) => (c < 0 ? Math.max(0, spec.captions.findIndex((x) => x.default)) : -1)); }
    else if (k === "i" && pipOk) { e.preventDefault(); pip(); } else if (k === "m") setMuted((m) => !m);
    else if ((k === "," || k === ".") && vid.current?.paused) { e.preventDefault(); seek(tref.current + (k === "." ? 1 : -1) / 30); }
    else if (k.length === 1 && k >= "0" && k <= "9") { e.preventDefault(); seek((+k / 10) * D); }
    else if (k === "Home") { e.preventDefault(); seek(0); } else if (k === "End") { e.preventDefault(); seek(D); }
  };
  // a tap on the picture: play or pause; a double tap on the left or right third jumps 10 s (a mouse double click is full screen)
  const stageUp = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a, input, .vm-bar")) return;
    const r = stage.current!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, side = x < 1 / 3 ? "l" : x > 2 / 3 ? "r" : "m", now = performance.now();
    if (e.pointerType === "mouse") { if (tap.current && now - tap.current.at < 320) { clearTimeout(tap.current.timer); tap.current = null; fullscreen(); } else { tap.current = { at: now, side, timer: setTimeout(() => { tap.current = null; toggle(); }, 300) }; } wake(); return; }
    if (tap.current && now - tap.current.at < 320 && side !== "m" && tap.current.side === side) {
      clearTimeout(tap.current.timer); tap.current = null; seek(tref.current + (side === "l" ? -10 : 10)); setFlash({ side, n: Math.random() }); window.setTimeout(() => setFlash(null), 700);
    } else { if (tap.current) clearTimeout(tap.current.timer); tap.current = { at: now, side, timer: setTimeout(() => { tap.current = null; if (idle || !playing) toggle(); else wake(); }, 300) }; }
  };

  const capCue = cc >= 0 ? (tracks[cc] ?? []).find((c) => t >= c.start && t < c.end) : undefined;
  const title = spec.title || spec.src.split("/").pop() || "";
  const ctl = !playing || !idle;
  const skip = spec.skip;
  const chapterNow = segAt(t)?.title;
  const fracT = D ? t / D : 0;
  const hoverSeg = hover ? segAt(hover.t) : null, hoverThumb = hover ? thumbAt(hover.t) : null;

  if (spec.clip) {
    return (
      <div ref={root} className={`vm vm-clip dh-media${playing ? " is-playing" : ""}`} data-clip="1" data-h={spec.height}>
        <div className="vm-stage" data-dh-slot="poster">
          <video ref={vid} muted loop playsInline preload="metadata" poster={posterUrl ?? undefined} aria-label={title}>{sourceUrls.map(({ s, u }) => <source key={s} src={u} type={MIME[extOf(s)]} />)}</video>
          <button type="button" className="vm-clipbtn m-ctl" onClick={toggle} aria-label={playing ? STR.pause : STR.play}><Icon n={playing ? "pause" : "play"} size={20} /></button>
          {!reduced ? null : <span className="vm-cliphint">{STR.stillFrame}</span>}
        </div>
      </div>
    );
  }
  return (
    <div ref={root} className={`vm dh-media${playing ? " is-playing" : ""}${started ? " is-started" : ""}${ctl ? " has-ctl" : " no-ctl"}${full ? " is-full" : ""}${pageFull ? " is-page-full" : ""}`} data-full-mode={pageFull ? "page" : full ? "element" : undefined} role={pageFull ? "dialog" : undefined} aria-modal={pageFull || undefined} aria-label={pageFull ? title : undefined} data-h={spec.height} onKeyDown={key} onPointerMove={() => playing && wake()}>
      <div ref={stage} className="vm-stage" tabIndex={0} role="group" aria-label={title} onPointerUp={stageUp}>
        <video ref={vid} playsInline preload="metadata" loop={spec.loop} poster={posterUrl ?? undefined} data-dh-slot="poster">
          {sourceUrls.map(({ s, u }) => <source key={s} src={u} type={MIME[extOf(s)]} />)}
        </video>
        {!started && !playing ? <button type="button" className="vm-bigplay" data-dh-slot="big-play" onClick={toggle} aria-label={`${STR.play}: ${title}`}><svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true" focusable="false"><path d="M6 4.5v15L18 12z" transform="translate(2 0)" fill="currentColor" /></svg></button> : null}
        {flash ? <span className={`vm-flash vm-flash-${flash.side}`} key={flash.n}>{flash.side === "l" ? "−10" : "+10"}</span> : null}
        {capCue ? <div className="vm-cc" data-dh-slot="captions" aria-live="off">{capCue.text.split("\n").map((l, i) => <span key={i}>{l}</span>)}</div> : null}
        <div className="vm-bar" data-dh-slot="bar">
          <div className="vm-seek" ref={bar} role="slider" tabIndex={0} aria-label={`${STR.seek}: ${title}`} aria-valuemin={0} aria-valuemax={Math.round(D)} aria-valuenow={Math.round(t)} aria-valuetext={`${fmtTime(t)} ${STR.of} ${fmtTime(D)}${chapterNow ? `, ${chapterNow}` : ""}`}
            {...drag} onPointerMove={(e) => { const r = bar.current!.getBoundingClientRect(); const f = clamp((e.clientX - r.left) / r.width, 0, 1); setHover({ x: f, t: f * D }); drag.onPointerMove(e); }} onPointerLeave={() => setHover(null)}>
            <div className="vm-track">
              {segs.map((s, i) => {
                const len = Math.max(1e-6, s.b - s.a), p = clamp((t - s.a) / len, 0, 1), b = clamp((buffered - s.a) / len, 0, 1);
                return <div key={i} className="vm-seg" data-dh-slot="chapter" style={{ flex: `${len} 1 0` }}><i className="vm-buf" style={{ width: pct(b) }} /><i className="vm-played" style={{ width: pct(p) }} /></div>;
              })}
              <i className="vm-knob" style={{ left: pct(fracT) }} />
            </div>
            {hover && D ? (
              <div className="vm-tip" data-dh-slot="thumb" style={{ left: `clamp(60px, ${pct(hover.x)}, calc(100% - 60px))` }}>
                {hoverThumb ? <span className="vm-thumb" style={{ width: hoverThumb.w, height: hoverThumb.h, backgroundImage: cssUrl(hoverThumb.src), backgroundPosition: `-${hoverThumb.x}px -${hoverThumb.y}px` }} /> : null}
                {hoverSeg?.title ? <b>{hoverSeg.title}</b> : null}<span>{fmtTime(hover.t)}</span>
              </div>
            ) : null}
          </div>
          <div className="m-row">
            <button type="button" className="m-ctl" onClick={toggle} aria-label={playing ? STR.pause : STR.play} title={playing ? STR.pause : STR.play}><Icon n={playing ? "pause" : "play"} /></button>
            {skip ? <button type="button" className="m-ctl vm-skip" onClick={() => seek(tref.current - skip)} aria-label={`${STR.back} ${skip} ${STR.seconds}`}><Icon n="back" /><span className="m-ctl-n">{skip}</span></button> : null}
            <span className="m-vol vm-vol" data-dh-slot="volume">
              <button type="button" className="m-ctl" onClick={() => setMuted((m) => !m)} aria-label={muted ? STR.unmute : STR.mute} aria-pressed={muted}><Icon n={muted || vol === 0 ? "mute" : "vol"} /></button>
              <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : vol} style={{ "--p": muted ? 0 : vol } as React.CSSProperties} aria-label={STR.volume} onChange={(e) => { setVol(+e.target.value); setMuted(+e.target.value === 0); }} />
            </span>
            <span className="vm-time" data-dh-slot="time">{fmtTime(t)} / {fmtTime(D)}</span>
            <span className="m-grow" />
            {spec.speed ? <Menu label={STR.speed} value={`${rate}×`} slot="speed" wide icon="speed" items={spec.speeds.map((s) => ({ key: String(s), label: `${s}×` }))} onPick={(k) => setRate(+k)} /> : null}
            {spec.captions.length ? <Menu label={STR.captions} value={cc < 0 ? STR.captionsOff : spec.captions[cc].label} slot="captions-menu" icon="cc" items={[{ key: "-1", label: STR.captionsOff }, ...spec.captions.map((c, i) => ({ key: String(i), label: c.label }))]} onPick={(k) => setCc(+k)} /> : null}
            {cues.length && spec.transcript !== "off" ? <button type="button" className="m-ctl" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={STR.transcript} title={STR.transcript}><Icon n="text" /></button> : null}
            {spec.download && downloadSrc ? <a className="m-ctl" href={downloadSrc} download aria-label={STR.download}><Icon n="dl" /></a> : null}
            {pipOk ? <button type="button" className="m-ctl" data-dh-slot="pip" onClick={pip} aria-label={STR.pip} title={STR.pip}><Icon n="pip" /></button> : null}
            <button type="button" className="m-ctl" data-dh-slot="fullscreen" onClick={fullscreen} aria-label={pageFull ? "Close expanded video" : full ? STR.exitFullscreen : STR.fullscreen} title={pageFull ? "Close expanded video" : full ? STR.exitFullscreen : STR.fullscreen}><Icon n={full ? "unfull" : "full"} /></button>
          </div>
        </div>
      </div>
      {fullNote ? <p className="m-note" role="status">{fullNote}</p> : null}
      {open && cues.length ? <Transcript cues={cues} t={t} onSeek={seek} reduced={reduced} /> : null}
      {ready && !playing ? <p className="m-note" role="status">{STR.ready}</p> : sourceStates.every((x) => x.status === "loading") ? <p className="m-note" role="status">{STR.loading}</p> : sourceStates.every((x) => x.status === "idle") ? null : !sourceUrls.length ? <p className="m-err" role="note">{refusedText(STR.addressRefused, sourceStates[0])}</p> : err ? <p className="m-err" role="alert">{err}</p> : null}
    </div>
  );
}
