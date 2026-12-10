import { expect, test } from "bun:test";
import { playStream } from "./stream";

test("native HLS is attached without importing a player, and releases its listeners and source on close", () => {
  const handlers = new Map<string, () => void>();
  const log: string[] = [];
  const video = {
    src: "", canPlayType: (type: string) => type === "application/vnd.apple.mpegurl" ? "maybe" : "",
    addEventListener: (key: string, fn: () => void) => handlers.set(key, fn),
    removeEventListener: (key: string) => handlers.delete(key), load: () => log.push("load"),
    getAttribute: () => video.src, removeAttribute: () => { video.src = ""; },
  };
  const stop = playStream(video as unknown as HTMLVideoElement, "/a.m3u8", {attached: mode=>log.push(mode),play:()=>log.push("play"),failed:()=>log.push("failed")});
  expect(log).toEqual(["load","native","play"]);
  expect(video.src).toBe("/a.m3u8");
  handlers.get("error")!(); handlers.get("error")!();
  expect(log.filter(x=>x==="failed")).toHaveLength(1);
  stop();expect(handlers.size).toBe(0);expect(video.src).toBe("");expect(log.at(-1)).toBe("load");
});

test("unmount during a lazy player import never attaches or reports an error afterwards", async () => {
  const log: string[] = [];
  const stop = playStream({canPlayType:()=>"",removeEventListener:()=>{}} as unknown as HTMLVideoElement, "/a.m3u8", {attached:mode=>log.push(mode),play:()=>log.push("play"),failed:()=>log.push("failed")});
  stop();await Bun.sleep(50);expect(log).toEqual([]);
});
