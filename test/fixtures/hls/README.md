Six seconds of a generated 64 × 64 colour test pattern, H.264 at 12 fps. Three independent two-second MPEG-TS segments.
The `.bin` names keep TypeScript from reading transport streams as source files; the browser test serves them as `video/mp2t`.
No external content or service is used. Generated with ffmpeg 8.1.2:

```sh
ffmpeg -nostdin -hide_banner -loglevel error -y -f lavfi -i testsrc=size=64x64:rate=12 -t 6 -c:v libx264 -threads 2 -pix_fmt yuv420p -force_key_frames 'expr:gte(t,n_forced*2)' -sc_threshold 0 -f hls -hls_time 2 -hls_playlist_type vod -hls_flags independent_segments -hls_segment_filename test/fixtures/hls/segment-%03d.bin test/fixtures/hls/index.m3u8
```
