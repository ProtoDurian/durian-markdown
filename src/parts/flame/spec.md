#### Flame chart and flame graph

```flame title="One request, traced" unit=ms
0 120 request
  2 14 auth.check
  15 95 handler.order
    16 70 db.query
```

```flame title="CPU, 30 seconds" unit=samples colour=heat
main;serve;handle;parse 120
main;serve;handle;db.query 300
main;serve;gc 45
```

Indented `start end name` lines are a **flame chart** (time left to right, nesting downward, like a trace); folded stacks `a;b;c count` (Brendan Gregg's format) are a **flame graph** (merged stacks, width is the share of samples). `orient=across|down` and `phone=across|down` choose the layout on a desktop-sized box and on a phone-sized box (under 560 px, the part's own box, not the window); the defaults are `orient=across` and `phone=down`. Across runs time or share left to right and nesting downward; down runs it top to bottom and nesting sideways, one column per level, so it fits a phone's width with no sideways scroll (both layouts always fit the part's width). Down gives every level a column of at least 44 px, so a reader can read and tap it; when `(levels) x 44 px` is wider than the part's box, that chart is drawn across instead (the Turn button is then left out, because down would be unreadable stripes). A **Turn** button, on the same row as the crumbs and the search, with its own bent-arrow icon, flips the layout the reader sees (the names turn with the bars: down, each name runs along its column); it is not remembered anywhere, so the next visit starts from the author's choice. `dir=up|down` (a chart defaults to down, a graph to up) is the nesting direction of the across layout only: down puts the root on the top row and up on the bottom row. The down layout always reads left to right, with the root in the left column, for a chart and a graph alike, so `dir=` changes nothing there. Arrow keys follow what is on screen: along the axis they go to the next or previous frame, across it to the parent or the first child. `colour=group|heat` (group: the text before the first dot picks a family colour; heat: self time on the `--flame-heat-*` ramp), `unit=`. Click or tap a frame to zoom it to the full width (a crumb row zooms out); a search lights matching frames and says their share; hover, tap or focus shows name, self, total and share; arrow keys walk the frames, Enter zooms, Esc zooms out. The LLM view also says how it is laid out ("Laid out across on desktop, down on phones."). An LLM reads a chart as its lines with each frame's length (`db.query 16–70 (54 ms)`), a graph as a table of the top stacks and top self-time functions (all rows when under 400 tokens). doccheck refuses mixing the two forms, a child outside its parent's time, an end before its start, a count of 0 or less, an empty frame name, and more than 2,000 frames (it says to aggregate).

Caps in LIMITS and UNTRUSTED_LIMITS: `flameFrames` 2000, `flameLines` 6000, `flameDepth` 80, `flameName` 120. Hosts can lower these. Folded frame names are cut to the name cap. Also refused: unknown options, invalid dir, colour, orient or phone, tabs, an indented first frame, excessive depth or chart name length, no frames, @step lines, non-finite times or counts, and a spent work budget. Static draws the complete chart without search or zoom controls.
