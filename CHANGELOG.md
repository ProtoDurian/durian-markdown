# Changelog

This package follows [semantic versioning](https://semver.org). Before 1.0.0 a minor version may change the API;
every such change is listed here. The `Document` shape has its own number (`doc.ast`) and the format its own
(`doc.format`, SPEC.md).

## 0.14.0

Format version 14, as 0.13.5. The animations of all pages in this repository draw as they did, only their small words are stronger (below). On a `format: 12` page two things can change: a `light` line that names a box's line and has words after a colon (`light a.1: words`) now shows these words, and an arrow drawn anew after `clear` or `hide` in another form (`a -> b`, later `a --> b`) now has that form.

### New: two directions, and what changed

SPEC.md section 6.16.

- **`phone: columns`** keeps the columns of a picture beside each other on a phone. A picture with one arrow to the right and one down keeps both directions there; before, each column became a row and the two changed places. The gap between the columns is as wide as the words on its arrows, so they no longer overlap. Words of an arrow that still find no place are a number with a key, and doccheck warns; the columns stay as long as each word of a box fits. With `align: top` the rows of all columns start at one height.
- **Arrows under `phone: columns`** go from the box they name to the box they name, also from inside a group to a band. They run behind no other box, and where the picture has room two between the same boxes run apart and the words of each stand at its own middle.
- **`light a.1: changed`** is a second, stronger mark on one line of a box: a dark ground, and the word in a tag right of it. `light a.1,b.1` without words stays the soft mark. Both can stand in one step. A mark, its word and the new words of its box come together, at the `then` they are written after.
- **`a -> b (quiet): same`** draws an arrow of a step thin and pale, with no dot, beside a loud one.
- **`focus a, b`** draws the named things as usual and the rest of the picture quiet, until the next `focus`; `focus all` ends it. Nothing is hidden and nothing moves.
- **`frame: Name`** draws a border with a name round all the columns; a band under or above them stands outside. `First..Last` in a band's line means the outer columns.
- **`words: stay`** keeps the words of every arrow beside it, pale, until `clear` or until the arrow says something else. Without it they show in their own step only, as before.

### Changed: words that read on every colour

- The small words of a drawing (a box's lines, the words on an arrow) have a contrast of at least 7 to 1 on every role colour and tone, in light and dark; before, the lowest was 4.7 to 1, on the dark amber, teal and purple. They are weight 400 now, not 300. A role's own words on its own fill keep 7 to 1 as well. The colours of boxes and borders stay. Regular letters are a little wider than light ones, so a line that would touch the border of its box breaks one word earlier, and where the line more needs room the box grows with it. Of the 230 drawings in this repository 25 (ten of them copies for tests) break a line at some of the 14 widths a browser draws at; some of these pictures get one line higher (16 px), one long picture up to 80 px. No word is lost, and all other drawings keep every box and line in its place.

### Fixed

- A box's line in a tone (`(warn) words`) can be lit. Before, `light` showed nothing on it.
- The line "Swipe the table to see all of it" stands directly under its table, wherever the table is. Before, it could lie on the text below it.

## 0.13.5

Format version 14, as 0.13.4.

### Fixed

- Removing a wide table clears its swipe hint and size observers. Moving one keeps a single hint beside its new position.

## 0.13.4

Format version 14, as 0.13.3. Every page draws as it did, except where a `camera` line in a flat picture (`format: 12`) cuts a box.

### Changed

- A custom `Frame` caption placed before its children stays visible while the part is held; place the caption after the children to hold it with the drawing.

### Fixed

- Pending-part selectors no longer make a surrounding chat restyle unrelated replies during structural updates.
- **A box the camera cuts keeps its words.** A box that is wholly in view shows all of them; before, a line near the edge vanished. In a box that is cut, the name and the lines under it stay where they are, and are broken or shortened only at the edge; before, the lines vanished and the name moved to the side.
- **On a phone, an animation whose start has no words shows its whole picture.** The empty caption covered the lower part while the page scrolled; now only the buttons do.
- A word that begins a line before and after a step stays, also when the lines are broken in another way (`money` / `reserved` to `money taken`). Words that change places with each other fade.
- **After a reload the players show the speed the tab remembers.** They could stay at 1× until the button was pressed.
- A document without a player reads no storage and runs no effect for the players' speed (a chat draws one document for every reply).

## 0.13.3

Format version 14, as 0.13.2. Every page draws as it did, with one exception on `format: 12` pages: the name of a box whose lines change is now set the same way in every step.

### Fixed

- **In a line that changes, only the words that change do so.** From `flow 35` to `flow 60` the whole line faded out and in; now `flow` stands still and the number changes. A word that stays but stands elsewhere after the step glides there.
- **A box's name keeps its size, its lines and its place through all steps** (`format: 12`), however many lines stand under it. On a phone, a name in one line broke into two when the box had fewer lines to show.

## 0.13.2

Format version 14, as 0.13.1. Every page draws as it did.

### New: one picture in several places of a page

- **`continue=<id>` on an animation** (`format: 12`) goes on from the last picture of the animation above it with that id, and holds only its own steps: the boxes are written once. The lines before its first `@step` say how it begins (a changed line, a `camera` on a part). SPEC.md section 6.16.
- **`text list.1: words` changes one line of a box** and leaves the others: by its number, or by its word before a colon (`text web.port: 443` keeps `port:`). Before, this was refused.

### Fixed

- **Words that do not change stay still.** When one line of a box lit up or changed, all words of the box faded out and in again. Now only that line changes, in its place; the others do not fade, and a line that moves up or down glides there. The same for a bubble or a message that says the same words as in the step before.

## 0.13.1

Format version 14, as 0.13.0. Every page draws as it did, with two exceptions, both on `format: 12` pages: a `camera` line in a flat picture had no effect and now has one, and in columns the words of an arrow that stood by another arrow move to their own.

### New: one picture for a whole story

- **`camera a b [close]` works in flat pictures** (graph, columns, layers and the rest), not only in 3D. The view glides to these boxes, the rest goes pale and looks in at the edge, and `camera all` goes back to the whole. `camera a b far` keeps the whole in view and only makes the rest pale. The first frame is always the whole picture; no word is cut or gets smaller; print, a page with no script and `static` show the whole at full strength. With reduced motion the player stays and each step stands at its part at once. SPEC section 6.16.
- **`light list.1` marks one line inside a box:** by its number (`list.0` is the name) or by its word before a colon (`list.port` for `port: 80`). Before, this was refused. The mark is a soft field behind bold words; the box does not move.

### Fixed

- A static drawing with one `@step` says its sentence once: under it stood the same words again as a list of one step.
- The words of an arrow never stand nearer to another arrow than to their own where there is room (a `format: 12` page in columns): on a phone, the number of a short arrow between two boxes stood beside the arrow under the row.
- The step slider of an animation whose start has no words tells a screen reader "Start", not "Start: <title>: the starting point."

## 0.13.0

Format version 14. Every version 13 page is a valid version 14 page and draws with no change to its source; what looks different is listed below.

### Changed: a stepped part begins at its start, and Play moves at once

- **The start frame** (the owner: "when I press play, nothing happens for 2 seconds"). The first picture of an animation (2D, 3D, scenes), a state, class or ER diagram and a sequence is now the starting point: the setup, before anything has moved. Each `@step` is the movement from the frame before it to its own, and its words show while it moves. Before, the first picture was already the first step, so Play had nothing to move and only waited.
- **Play reads the start, then moves.** A start with words of its author is read first: heard whole with the voice on, else for as long as it takes to read. A start with no words does not hold Play, and from every other frame Play moves in the next frame. After a movement it stays about 0.3 s for each word, at least 1.7 s, counted from the moment the words appear, so the movement is reading time too; the speed button scales it. At the end the button says **Replay**: it does the same from the start. The last line of the voice is heard to its end first. The parts whose steps are states (code walk, terminal, editor, file tree, map, charts) keep their frames, and their Play moves at once too.
- **New line `@start <words>`**, before the first `@step`: what the reader sees before anything moves. Without it the start shows no words and doccheck warns. When the setup shows nothing, or the first step changes nothing, that first step is the start and there is no extra frame.
- **The count says movements:** "Start", then "1 / 7". `static=start` draws the start; `static=2` is still the second `@step`. "All steps", the print and reduced-motion views, narration, the LLM view (a line `Start: ...`, only when the page has `@start`), step links and the document diff all know the start.
- **The words stand between the picture and the control row**, directly above the row: centred, bold, 18 px (17 on a phone), with air above and below, at most about 65 characters a line, at the same place for short and long words. No step moves the row.
- **The hint** ("Drag to move ...") is small and quiet under the row. It goes when the player starts or the reader moves the picture, and does not come back while the page is open. Its place stays, so nothing jumps.
- **Voice** is a named button in the control row, on phones too. One press turns the voice on and the player plays: at the start it reads the start's words, then moves, and waits for the end of each line. **The voice says the sentence only:** a step's short title before the colon ("Queue: ...") is shown, not spoken. A line that was refused late no longer ends the next one, so Pause always stops the sound. The voice is off until it is pressed, and the choice is kept.
- **Audio for every stepped part:** `narrate(doc, { all: true })` and `dh-narrate --all` read every part with steps; `narrate=off` on a fence leaves one out. The example site does it.

### Changed: diffs and code walks

- **A diff is split in an article column** (`diff`). It splits from 620 px of its own width (it was 760 px, which a 736 px column never reached) and stays unified on a phone. `view=` still wins, and the two buttons still switch it.
- **The halves of a split diff scroll together.** A long line runs on at every width (before, a wide part wrapped it) and the part scrolls inside its own box: each half shows the same columns of its text, the numbers, the signs and the hunk heads stand still, and a soft edge says there is more. `wrap=on` and the Wrap button still wrap the lines; a static part, print and a page with no script always do. Below 900 px the number and sign columns are slimmer, the code is 13 px as the part asks (a page's table size made it 15), the buttons share the title's row, and a diff of one file says its counts once.
- **Less noise in a diff.** The `@@ -1,6 +1,10 @@` line is left out when it says nothing (one hunk that starts at line 1) and is grey otherwise. A pair of lines that shares few words is no longer marked word by word: from 60 percent new words, in 3 places or more, the colour of the line says it. When the changed words of a line lie beside the view, the soft edge on that side has their colour.
- The `+` and `−` of a diff are quiet: the colour, the side and the marked words say what changed. In print and in forced colours the signs are as strong as the text.
- **A code walk reads on a phone.** At 560 px and below, a long line wraps, its next rows 2 characters in and its number at the top; before, the reader had to scroll sideways at every step. The box is as tall as the fullest step's wrapped rows (at most 24), so no step moves the page. A long comment wraps as text, not as a block beside its line, and a host page's own hanging indent no longer shifts every piece of a line. Laptops are unchanged.

### Faster

- **A page that only shows a document loads about a fifth less script.** The Markdown reader and KaTeX (650 KB, 200 KB gzipped) came with every page, though the server had already read the document: one import from `markdown.ts` brought them, and in `dist/` so did any name taken from the package's root (`defineBlock`, `defaultUrlPolicy` ...). Now only a page that calls `parse()` loads them. Nothing to change for a host; the drawn pages are the same byte for byte. `react/document` and `react/containers` go from 1.1 MB to about 100 KB.

### Fixed: cards and conflict marks

- Glossary cards measure their compact layout before desktop placement, including after a phone sheet is closed or resized, so they stay beside the term without waiting for a scroll.
- Reference cards remeasure their compact layout when an open phone sheet becomes a desktop card, keeping the card beside its citation without a corrective scroll.
- **Conflict marks stay plain in every language.** A `<<<<<<<`, `=======` or `>>>>>>>` line in a code block, code walk, editor or diff was coloured as an error of the language (pink on green in a YAML diff), and could spoil the colours after it.

### Fixed: the drawing engine

- A part with one step has no Play and no "All steps (0)" any more.
- A thing's state chip keeps one place in all steps, free of the thing's name, of every arrow (its head too) and of the frame's edge, counted with the chip's own width.
- The camera's buttons (minus, plus, Show everything) show only where the picture does not fit, or where the fence asks for `zoom` or `3d`. When the reader has moved another picture they come over its corner, so nothing jumps.
- A card is as high as the words it draws; some were far too high for them.
- Three short columns stay side by side on a phone when their words fit; else all three stand below each other at the same width (before: two, and a wide third under them).
- The lines of a picture with no steps stay inside its frame on a phone.
- A part's title has more room above it.
- A server that has drawn many parts no longer runs out of a shared work budget and draws a later part differently from the browser: each part draws on a budget of its own.

### What looks different in an old page

- One more frame in front of every part named above, with no words until the page says `@start`.
- What the first step brings, lights or says is not there at the start: it comes with the first movement.
- Long words (over 100 characters) moved from under the control row to above it.
- A page's audio is made again once: the first line of a part's list is now the start's.

### For hosts

- A narration manifest made by 0.12 has no line for the start, so its slots are one off. Run the build's `narrate()` again after the update: unchanged captions keep their files, only the start's lines are made.
- `Ui` has the words `start`, `startPoint`, `again` and `voice` (all with a default).

## 0.12.0

Format version 13. One release for everything since 0.10.0: the review fixes and new options (planned as 0.11.0, which was never published) and the document diff.

### Fixed: the owner's test of 0.12.0

- **An animation or 3D scene no longer jumps when it wakes (the owner: "it always jumps when we first see it").** The page now has the stage's final height from the first paint, at every width: the server writes the height of the plan the browser will pick for the box's width (one number per width band, picked by a CSS container query) and the box keeps it when the stage wakes. Before, a tablet or a fold saw a tall phone plan until the stage woke and it shrank by 65 to 1175 px. The server's wide plan now shows from 500 px of box width (where the browser's own plan turns wide), a scene that opens in 3D holds the 3D box's height and draws its 3D hint and its 2D/3D button from the start, and the shared mechanism (`src/ui/hold.ts`, `hold.css`: a block's height is `a + b * width` on a ladder of container widths) is there for every other part.
- A page can wake the parts near the reader ahead of time, in the browser's idle moments (`HydrationOrder.IDLE`, off by default): within 2 screens above and 3 below, 3 at a time with a 1.5 s rest, after 2.5 s of quiet, never while scrolling, touching or typing. It is off because on a slow phone it made the slider about 10 ms slower per change; the reserved heights alone stop the jump.
- A caption's place (in the band inside the frame, or below it) no longer depends on measuring: it is a plain rule of its length (over 100 characters: below), the same on the server and in the browser, so a caption never moves from one place to the other when its part wakes. A 3D scene on a page that asks for reduced motion holds the flat drawing's height, as the browser shows it flat. A weather part draws its swipe hint the same on the server and in the browser. The stage's chip placement is about 40 percent cheaper to lay out, with the same result.
- A 3D scene on a browser with no WebGL (or where the 3D view fails to start) no longer shrinks when it wakes. It draws the flat picture inside the box the page already holds for the 3D scene, at the top, with the blank under it (a few hundred pixels on a wide screen; a flat picture taller than the box is drawn smaller to fit). The rows around it keep their size too. A reader who asks for reduced motion still gets the flat picture's own height, as before.
- State, class and ER diagrams, and any phone-wide part inside a host's bordered box, no longer change size when the page loads at 360 to 480 px. On a phone these parts reach from edge to edge of the box they are in; the server cannot see the host's box, so it drew them page-wide and the browser then pulled them in (a state diagram's caption took a second line, a class diagram was 62 to 89 px shorter). A host that frames its documents now says how far the part reaches in its own CSS, where the browser reads it before the first paint: on the framed element `--dh-bleed-l` (how far left of the column the part starts, the frame's padding less 4 px) and `--dh-bleed-w` (the column plus both sides, for example `calc(100% + 16px)` for a 12 px padding). The browser's own measure still runs and gives the same numbers. With no frame there is nothing to declare.
- Charts, sankeys, traces, wardley maps, comparison matrices, alignment grids, calendars, log trace links and interactive parts no longer jump when they wake where you stopped scrolling. Each block's height is now known from the first paint (a chart's canvas, a sankey's and a trace's drawing and a wardley map by the width of their box, in bands on one ladder of widths: `src/ui/hold.ts`), the rows that only the browser drew (the notes key under a narrow chart, the All | One row of a comparison, the swipe line of an alignment grid, a calendar's time-zone label and its phone all-day band, a log line's Show span button, a part's readout slot, which is the tallest card laid out by the browser) are in the server's HTML and shown by the part's own width, a sankey measures its labels with the data face's table on the server and in the browser alike, and an interactive part keeps its declared height (a frame that wants more scrolls inside it). Visible changes: a comparison matrix opens on one option at a time on a phone when its criteria column (the longest name) plus 112 px for each option is wider than the part, a fixed rule on the server and in the browser (it was decided by measuring the table once the part was awake, so some matrices that scrolled sideways now switch and some that switched no longer do); a sankey's label plates are about 3 percent wider (the data face's table instead of a canvas measure); a calendar always shows its "Times in" zone label, a one-option select for a reader in the calendar's own zone (it appeared only for readers in another zone); an interactive part keeps its declared height (or the default) and a frame that wants more scrolls inside it instead of growing the page; a part's readout slot is as tall as the tallest card, laid out by the browser.
- **Hold, then show.** A part whose drawing depends on its width (a chart at the reader's width, a phone's calendar or compare view, a graph's folds, a diagram's layout) no longer draws a first picture that changes once it is live. Its box has its final size from the first paint, and the drawing in it (or the whole part, for the kinds drawn anew once live) shows once the part is live and drawn at its real width, with one short fade (none under reduced motion): nothing is redrawn in view. Parts wake well ahead of the reader, so a normal scroll meets no empty frame; a fling that stops on a sleeping part shows its frame for a moment. A part the reader has seen for 3 s that is still not live shows the server's drawing and keeps it while in view; with no script at all the server's drawings show after 8 s; print, static pages and pages without script show the server's drawing at once. The page search finds a hidden drawing's words only once its part is live. The stage's zoom buttons look live from the first paint. The 8 s net works per document (a second document on the page that never hydrates keeps it) and reduced motion, motion="off" or a static part do not cancel it; the diff's no-React `hydrate()` shows its parts' drawings at once, as they never go live.
- A scene whose plan draws its own notes (a sheet in its narrow wrap, a grid, lanes) or has a different label key at the reader's width no longer changes height when it wakes: the server hides the caption's notes and shows the key row of the plan the browser will pick at that width.
- Nothing moves for a moment while a part wakes either: a chart's box and its notes key wait for the chart's own width (the first live drawing, at a default width, made the box 40 px taller for a frame on a phone), and a scene that opens in 3D keeps its 3D box and hint until the browser's 3D check has run (up to 400 px for a frame). The jump test now watches every frame of the wake.
- A first visit no longer re-wraps when the page fonts arrive: the package adds fallback faces with the measures of Poppins, IBM Plex Mono and the data face (Arial, Roboto, Liberation or DejaVu, Menlo, Consolas), and the example and the docs site load their fonts with font-display: optional (preloaded; a font that is not there at once waits for the next page). A host chooses optional or swap in its own @font-face (ADOPT.md).
- A first tap on a part that is still waking up now does what the reader tapped. On a phone a funnel's slices are taller once it is live than in the page's first drawing, so the finger's tap landed on another slice once the part woke (8 of 10 taps on a phone opened the slice above, or none); a tap's click now goes to the control the finger pressed when the part has moved under it, and while a part sleeps a legend item's tap area no longer reaches into the drawing. The reserved heights are read at the width table's own scale on the server and in the browser alike, so the first render in the browser is the server's even when the page's font probe finds another scale (before, a page with several charts could fail to hydrate).
- A mouse click on a full-screen picture now zooms it. The pointer showed a magnifying glass, but a click (and a double click) did nothing. One click zooms to 2.5 times, where you clicked; the next click fits the picture again; a drag still pans. The **+** and **-** buttons now go in steps of 2 times (they were 1.5).
- **Fit** in the full-screen viewer shows the whole picture. A picture taller than the space ran off the bottom (268 px of a 1280 by 900 picture in a 1280 by 800 window).
- Stepped samples no longer disappear while a page wakes up. A caption that needed 3 lines under the controls but 4 in the band inside the frame moved in and out of the band without end, until React removed the whole document (3 of the Format page's samples on a phone, 1 on a laptop). The caption now settles under the controls. And a part that fails once it is live keeps the drawing it already had on the page, while the rest of the document works on.
- Numbered chart notes and the small numbers used when a diagram label has no room now explain themselves on hover, keyboard focus or tap. Their words appear beside the number in the shared tooltip look; the matching **Notes:** or **Labels:** key lights up, and a key row lights its number back. The tooltip floats without moving the drawing or key, and Escape or a tap elsewhere closes it. The key stays in static and print output.
- Citation numbers open their reference on focus as well as hover or tap, and highlight the matching reference; its number highlights the citation back. Step counters say which step they mean, with its caption when available, in the same tooltip look.
- Temporary tooltips preserve existing screen-reader descriptions. Escape closes an open label tooltip before resetting a diagram's camera; long notes scroll inside the viewport, and a clipped mark leaves its tooltip beside the visible key.
- Parts that grow past their column on a narrow window (a phone's edge-to-edge animation, a phone's calculator and a wide table) grow only to the inside of the nearest bordered box around the document, such as a card or a framed section. They had stuck out of such a frame by 3 to 25 px at fold and small-tablet widths. With no frame they still use the page.
- Rows of chips, segments and tabs no longer show a grey scrollbar (they still scroll by finger, wheel and arrow keys, with the faded edge). The Log options panel wraps its chips instead of scrolling them, and its own bar is thin. Every two-way switch (Raw/Rich, Before/After, Waterfall/Flame, All/One, Focus, units) is now the same round sliding pill as Bars/Funnel, whole inside its track. A chart's readout card on a phone never scrolls sideways.
- **A funnel reads on a phone, and the calculator is less tight (the owner, a 360 px phone).** In a part narrower than 560 px each funnel stage is two rows: the name on the left (it wraps to a second line, it is never cut with an ellipsis) and "count · share · drop-off" on the right as one line, then the bar (or, in the Funnel style, the band) across the whole width, with the faint lost part after the bar. The laptop layout is unchanged. On a phone the stage card under the chart is short (the stage name and one line of numbers, since each row already shows them), so the reserved readout slot shrinks with it (about 53 px instead of 121); the laptop card is unchanged. Numbers that are too wide for the row, or a wider fallback font, put the drop-off on its own line and never past the edge. On a phone the calculator card has 20 px of padding at its sides, more space between its rows, the numbers and their units in two columns (the units left-aligned after the number boxes, with a gap), and sits 12 px inside its section's frame instead of nearly on its border.
- Chart annotations on a phone (a chart part under 560 px): each annotation is drawn as its mark only (the line, the band, the ring) with one small numbered pin on it; no more floating tags, crossing leader lines or slanted pointers. All the words, for every annotation, are in the "Notes:" key under the chart with the same numbers in the same order (a histogram's or box plot's `marks:` come first); a tap on a pin or its key entry opens the same note. A pin sits whole inside the chart, at least 4 px from every other pin, and beside the bar, dot or cell it marks instead of on it (a marked heatmap or calendar cell keeps its outline); the pins of vertical lines and bands share one row over the plot. The key says the same words as the laptop tag ("Team target · 20", "Busy · Tue: 22", units kept), never "y = 20". A pin also keeps a little air off a curve, a polar note's pin sits just outside its wedge, and a step caption under a narrow chart reads "Step 2 of 2: ..." in words (a circled number there looked like a lost pin). Every chart kind that takes annotations does this; at 560 px and wider the drawing is unchanged
- **Long pages do less work for what is off the screen.** One watcher pauses the animations away from the screen for the whole page; before, every document on the page had its own, and each looked through every animation of the page every 2 seconds. A globe away from the screen no longer asks for 60 empty frames a second. A part wakes up (hydrates) when the reader comes within two screens of it; one further away stays the server's HTML, and still prints whole. Every part of the page woke up at load before, 200 of them on the Format page. When the window changes size, or a slider moves, every part's sizes are read first and the changes written after, so the browser lays the page out a few times, not once per part. A host that needs every part awake (a recording, a check of the whole page) sends the event `dh-wake-all` to `window`, or calls `all()` on its `HydrationOrder`. The browser skips the content of a part that sleeps far away, at its exact height, so a slider or a scroll no longer makes it walk through the whole page. A fast scroll wakes nothing on its way: the parts wake where it slows down (an animation that flies past can be empty for that moment).
- A step player (back, play, speed, the step count, next) that does not fit a narrow phone wraps: Next goes under the row, at its right edge, instead of past the edge of a row that scrolled sideways under a fade. At 360 px that was 56 of the 77 players of the Format page. Every button stays whole, with its 44 px touch target; a row that fits is unchanged.

### Changed: the owner's look review

- **Reader controls are one quiet family** (`src/ui/controls.css`). A slider has a slim 4 px track filled to its value, a small round thumb and its number in a chip beside it; on a phone the name and number sit on one line and the slider under them. A dropdown has a quiet border and its own chevron. **Reset** is a quiet text button with a small arrow icon (no dashed outline). A checkbox is a box in the accent colour with a check mark, and the Annotations switch a small toggle; both are still real inputs, so the keyboard and screen readers work as before. The step player's slider and the explore, calendar and options-menu dropdowns share the look.
- **The Linear / Log and Bars / Funnel switches are segmented controls**: equal columns and one pill that slides to the pressed button (it jumps under reduced motion). The markup is unchanged: `data-dh-slot="funnel-style"` and `aria-pressed` buttons.
- **`:mouse[...]` has room.** The mouse icon is smaller (2.1em, was 2.6em), with space before the action, and each row of a list has its own space, so icons never touch. The count badge of a double click sits clear of the mouse and inside the icon's box.
- **One tooltip look.** Every hover, focus or tap card (chart tooltips of every kind, the venn, numbered notes, glossary words, references, places, flame, gantt, trace, sankey, the audio flag, the sparkline) is one compact card: 13 px type, 8 px corners, a 1 px edge and a soft shadow, 8 by 10 px padding, as wide as its words (at most 280 px, so a long card wraps instead of leaving empty space). A light card on a light page and a raised dark card in dark mode, so it reads as part of the page. A host still restyles all of them with the `--tip-*` tokens.
- **Chart cards list each series as a row:** a colour dot, the name on the left and the value on the right in tabular numbers, under a muted small title (the place on the axis). Before, the series ran together in one line ("This year: 1,040 Last year: 930"). A pie, doughnut or polar slice is one row in its own colour. Bar, line, area, stacked, candle and histogram cards all do this; the text of the card, the table and the LLM view are unchanged.
- **One shape for every card (second look round).** A muted title, then rows: a colour dot, the name on the left, the value on the right in tabular numbers. The funnel stage, tree tile and sunburst arc, calendar day, histogram bin, box plot, waterfall step, flame frame, gantt bar, sankey flow and node, trace span, venn region and radar corner read this way now (the words of each card are unchanged: the table, the LLM view and the screen reader still read them). A pie, doughnut or polar slice shows a Value row and a Share row; the share is the key's own whole percent (the card said 35% where the key said 36%). A numbered note and a box note have a muted title over their words. The sparkline's card and the audio marker's tip are the same card (a sparkline card shows the last, lowest and highest value, and the values under them).
- **A sankey's flow and node open their card on a mouse hover** (the part's own hover handler had replaced the card's; a tap and the keyboard worked, a laptop's pointer did not).
- **Fourth look round: one rule for a phone, one for a laptop.** On a phone or a touch screen (a part under 560 px, or a coarse pointer) the card is read in a **slot in the part's own flow, directly under its drawing, inside its box**, with the height of the chart's own tallest card kept (no border; an empty slot is one quiet line, "Tap a mark for its numbers"), so it opens without moving anything and can never cover a mark, label, legend, control or text (charts, funnel and the other kinds, sankey, venn, flame, gantt, trace; a part with no slot yet keeps the card docked in its box). On a laptop the card floats beside, above or under the mark and keeps off the legend, the axis tick labels, the sankey's node plates, the map pins and every control (`data-pop-avoid` marks a control that is not a button). Flame and trace dots are the frame's and the span's colour. A sankey's flow and node open their card on a mouse hover (the part's own hover handler had replaced the card's).
- **Fifth look round (review of the fourth).** (1) A card's dot is the colour the chart paints that series with (`--cN-mark`; the light turquoise and amber are not the family colours), so a darker teal no longer reads as another series. (2) A trace span's card: every row has a dot, and a sentence ("On the critical path: the end waited for it") is a muted line under the rows, not a row. (3) On a phone a note (a numbered key, a note mark) reads in the same slot as a mark's card, so nothing floats over the plot while the slot says "Tap a mark"; a venn's slot has the same side margins as the other cards; a citation's sheet goes to the top or the bottom of the screen, whichever covers neither the tapped mark nor the reference entry it points to. (4) On a laptop a card slides along the mark's side to a place clear of a control, a legend or a tick label (the flame's search box was under it). (5) A browser test now guards a sankey's names on a phone (360 to 412 px): each name inside its own plate and no two plates of a row touching.
- **The phone's slot is in the page before the script starts.** The server's markup holds the readout slot at the height of the part's tallest card (worked out from its words: a title and a row of 21 px each), hidden by the stylesheet above 560 px, so hydration moves the page by a few px at most (a flame moved 127 px when the slot was measured only after the script ran). Without the script the slot shows no hint line. A slot under a plot taller than the screen sticks to the bottom of the screen while the chart is on screen (solid, a soft edge on top), so a tap never moves the page and the card is never out of sight.
- **Sixth look round (small).** The phone slot keeps 10 px of air under a legend or control above it (a test); a stuck slot has 8 px of its own solid space above the card; the tapped calendar day keeps a 2 px ring while its card is open; the slot sticks to the screen's bottom only when it would otherwise open below the screen (judged as the card opens), so a short plot's legend is never covered; a sparkline's card is the same title and rows on a phone as on a laptop (it was a one-line chip).
- **Third look round (card review).** A row's dot is the colour of what you point at (the funnel stage's bar, a histogram bin, a calendar day, a tile or arc, a gantt bar, a flame frame, a sankey flow or node, a trace span's service, a candle's up or down colour); row names start with a capital ("Hours", "Self"; a name with a capital inside, such as "iOS", stays). The title of every card that has words under it is the muted one, citation, glossary and map-place cards included. A phone's card now sits in or against the part's own box (inside it at the top or bottom, or just above or under it), never over the page's controls far from the chart, and keeps off the mark you tapped and off the part's own controls (a part marks them with `data-pop-avoid`; the trace's filter chips and its Fold, Unfold and zoom buttons do). The sparkline's card (data face) is one short line on a phone, under the line; the audio marker's tip is the same card with a Time row.
- **The cards no longer read the older `--pop-*` tokens** (`--pop-radius`, `--pop-bg`, `--pop-border`, `--pop-shadow`, `--pop-ink`). A host that set them (the showcase set a 14 px radius and the page colour) gave the cards a second look and, in dark mode, a card the colour of the chart. Set the `--tip-*` tokens instead. The corner is 8 px everywhere; a dark card is raised: a lighter surface, a visible edge, a deeper shadow.
- **A phone's card has a 44 px close button in its title row (no separate Close row),** and on a laptop a big mark (a row, a column over the whole plot) opens its card at the pointer, so the card no longer covers the words round the mark. (Where a phone's card sits is the readout slot of the fourth look round below; a part with no slot yet docks it in its own box.)
- **A thin guide line on line and area charts:** hovering, focusing or tapping a place draws a 1 px vertical line at that x in place of the tinted column, and the card lists every series there. Keyboard and touch open and close the cards as before, and the one-second touch guard still stops a finger's mouse events from swapping the card.
- Diagram and animation connectors stay square: grown queues connect through their facing borders, small port drift snaps straight, and a route without a shared span keeps rounded right-angle elbows. State, class and ER use the same port snapping. The dot is a travelling send token; it disappears from a completed headed arrow, including static and reduced-motion output. Second pass (from the picture review): router → shard 3 ("sharding, then rebalancing", steps 2 to 4) no longer runs inside shard 2: it goes down from the router and into shard 3's side with one corner. The dashed Order → Clock line of "Class: types and how they relate" on phones leaves Order's bottom and enters Clock's top, stepping through the gap beside Line (it went round both left sides). In the router scene's flat drawing on phones, host A's arrowhead keeps clear of the word "router", and the line to host B leaves the middle of port 2's bottom. The still architecture scene's dashed "publishes" line takes two turns, not three, and leaves the middle of Orders' side, 8 px from the orders → orders database line, which steps aside (it ran 3 px beside the database, from Orders' corner). A word at a line's end (a class or ER multiplicity such as "0..*") sits nearer its own line than any other, so it reads as that line's.
- **Light chart colours are livelier** ("it feels v gloomy"). The eight family colours keep the same hues, at a higher lightness and strength where the checks allow: the gold is an amber, the orchid a vivid magenta (and in a chart the turquoise is #00A3AD and the amber #D17A00: a chart mark has its own colour token `--c1-mark` to `--c8-mark`, 3:1 on the white card it sits on, while the animations keep the family colours), the pink hotter, the first colour a clear azure blue (the accent stays indigo). Every mark is still 3:1 on the page, the card and the stage, every word colour 4.5:1, and the colours stay 15 apart (8 for red-blind and green-blind readers); the red, the deep blue and the green stay deep because eight colours cannot all be light and still be told apart. Dark is unchanged. The animations and every chart kind follow, since they read the same tokens.
- The percentage inside a pie or doughnut slice has its own colour per family (`--c1-on` to `--c8-on`): white on the deep families, the page ink on the lighter ones, 4.5:1 on its slice in both themes (the old white label was 4.3:1 on three light slices; now it is the page ink only on the turquoise and the pink).
- **Text and numbers are set in a quieter face** ("text and numbers look very ugly"). Data text (chart words, cards, keys and notes, reader controls, tables, compare, calculators, the data viewer) now uses a **data face**, Inter by default (variable, latin, tabular figures, SIL OFL 1.1; `--font-data`, one `@font-face` named "DMD Data" in `example/site.css` and `theme.css`, so a swap is one line plus `bun scripts/gen-data-widths.ts`), in place of the round Poppins that made numbers wide and clumsy. One **data scale** `--fs-d1` to `--fs-d4` (12, 13, 14 and 16 px, the same on a phone, no 11 px) at the weights the face has (400 plain, 500 labels and percents, 600 values; no 300, no 700); every number uses tabular figures and big numbers are a touch tight (`--ls-data`, `--ls-data-xl`); percents are smaller and muted. Calculator and compare numbers that were monospace use the data face too. Headings and page prose stay Poppins (`--font-head` keeps a chart's or compare's own title). A funnel's stage name is **one line**: its column gets its room first, a name still too long ends with an ellipsis, and the full name stays in the card and the table (no more ragged wrapped labels next to a bar). Charts measure their words with a width table made from the face (`src/core/data-face.ts`, one entry per character and weight, the same on the server and in the browser), so boxes fit the words they hold. The stage's own funnel (in animations) draws its words in the same face and sizes because it shares the funnel builder; the other diagrams and animations are unchanged. The type rules sit in one last sheet, `src/styles/data-type.css`.
- **Lines are thinner and slicker.** A series line is 1.75 px with round ends and joins (dashed 1.5 px, dotted 2 px); it was 2.5 px. A reference or band line is 1.25 px. The curve is a monotone cubic: it never leaves the band of the two points it joins, and runs flat through a peak or a dip (a log axis, as before, is drawn straight). Every dot is 6 px across (a series-coloured disc with a thin ring), and a line of more than 12 points keeps a dot on its last point only. A lone area fades down from its line in a soft vertical gradient; a stack is drawn straight (smoothed edges of a stack can cross).

### Added: split diff for diagrams and animations

- **A changed part is drawn old left, new right in Split** when the diff view is at least 1024 px wide (option `partSplitMin`), with ONE control row under both. Steps are matched by title, so an old and a new animation (or state, class or ER diagram) with a different number of steps still step together: where a side has no step it holds its last one, dimmed, with "No step here (added in new)". Each side is labelled "Old" or "New" in words, and the step caption shows once (in each frame). A diagram that would turn top to bottom in half the width stays stacked. Cameras stay separate, with one "Reset both"; 3D stays off in a pair. Unified, a narrow view and a phone stay stacked, each part with its own controls. New: `alignSteps`, `heldOf` and `stepTitlesOf` in `src/diff/steps.ts`.
- Why it was stacked before (the owner's question): a scope choice in pass 22, not a limit. Half of a view under 1024 px is a phone-sized stage, and nothing kept two separate players in step; the shared timeline now does.

### Added: narration made at build time

- **A voice can read each step aloud** (animation, state, class and ER diagrams, sequence). Write `narrate` (and `voice=bf_emma`) on a fence, or `narrate: true` and `voice:` in the front matter. A speaker button ("Read aloud") sits in a thin strip under the caption, inside the frame (a phone's control row has no room for it), **muted until a reader presses it**; then each step plays its line, Play waits for the longer of the motion and the line (+ 400 ms), the line beside the button shows how far the voice is, and the speed button sets its rate. Static, print and reduced motion play no audio (SPEC 4.2).
- **The audio is made at build time, not in the reader's browser.** New node entry `durian-markdown/narrate` (`collectNarration`, `narrate`) and the `dh-narrate` command make one Opus file (32 kbps) and one MP3 fallback (48 kbps) per distinct caption, named by a hash of the words, voice, model and kokoro-js version, so an unchanged caption is never made twice. `DocumentView` takes the result as the new `narration` prop. A reader fetches one file (about 21 KB) per step played, and nothing before pressing the button.
- **`kokoro-js` is an optional build-time peer** (Apache-2.0; the model Kokoro-82M is Apache-2.0). Its phonemizer is eSpeak NG (GPL-3.0): it runs on the dev box that makes the audio and **never ships to a reader**. THIRD-PARTY-NOTICES.md says so. Without kokoro-js, `narrate()` still returns the files already made, and says once what is missing.
- **doccheck** refuses an unknown voice (it lists the voices) and `narrate` on a page that is not English, and warns on `narrate` on a part with no steps. The LLM view drops `narrate` and `voice`.

### Added: captions inside the frame

- **A step's caption sits in a band under the picture, inside the frame** (animation, state, class and ER diagrams, sequence; the other stepped parts follow). Before, the control row stood between the picture and its words, and on a phone the words were often off screen. Now the caption is real text (selectable, translatable, one live region) in a band under the picture with its own room: it never covers the drawing, and stepping never changes the size (the tallest caption sets it). It holds up to 3 lines; a longer caption stays under the control row, so no word is cut. On a phone the band of a tall stage stays in view above the sticky control row. Static, print and reduced motion draw the chosen step's caption in it, with "All steps" under it. `doccheck` warns over 90 characters (more than 2 lines on a phone).
- **`src/ui/step-link.ts`: one outside row can drive a stepped player.** `useStepLink` is called by the animation, state/class/ER and sequence players; with no `StepLinkProvider` above them nothing changes. The diff's split view uses it (pass 21g, item 10).

### Added

- `:::columns` layout words, in the words of CSS grid and flex: `gap=none|small|medium|large` (or pixels, `gap=24`), `align=start|center|end|stretch`, `justify=start|center|end|between`, `wrap=no` (never stack), `min=14rem` (columns wrap by themselves when narrower than this) and `max=20rem`. `widths=` stays and is the span of each column. A page that writes none draws as before. doccheck names a wrong value and the words that do not go together.
- One tooltip look: the tokens `--tip-bg`, `--tip-ink`, `--tip-border`, `--tip-radius`, `--tip-shadow`, `--tip-max-w`, `--tip-arrow` and `--tip-dur` (they follow the older `--pop-*` tokens). A host sets them once for every tooltip.
- A plain Markdown image (not in a gallery) opens full screen in the same viewer when it is clicked or tapped. An image inside a link still follows the link, and a small one (an icon or badge) does not open.
- **Animation: the writer sets a step's time.** `pace 1.5s` (or `800ms`) on a step line is that step's motion time itself, from 0.2s to 20s. ```` ```animation pace=1.2s ```` on the fence is the default of every step that has no pace of its own. The words `slow`, `normal` and `fast` still work. The reader's Speed control (0.5×, 1×, 1.5×, 2×) divides either one. A time out of range, or not a time, is an error that says how to write it.
- Comparison: a legend under the table names every mark the table uses (tick, half, cross, star, bar, note, dash), and only those. `legend=off` hides it.
- Citations: `style=ieee` (short numbered marks) is now the default.
- **Sparkline words:** after the numbers, `last`, `min` and `max` mark the last, lowest and highest value (a dot on a line, a stressed bar on bars); `ref=5` draws one dashed line at 5; `band=3..6` draws a soft strip from 3 to 6. A reference or band widens the scale so it always shows. Example: `:spark[3,5,2,8,9 bar good max ref=5]`. A sparkline with none of these looks as before. doccheck names a wrong `ref=` or `band=` and the fix.
- **Chart framework (P2):** histogram, box plot, violin, waterfall and heatmap are now presets of the one chart core. They draw as before. A histogram with more than one series now has the same clickable key as the other charts: click a name to hide that series (its bars and its line in the card go). The `marks:` of a histogram, box plot and violin (p50, p95, mean, a number) are now annotations: a line with a tag, a card, and the Annotations switch. A heatmap takes a point, label or note on a cell.
- CSV tables get an **SQL** box. Ask the table a question with one read-only `SELECT` (WHERE, ORDER BY, LIMIT, GROUP BY, COUNT, SUM, AVG, MIN, MAX, DISTINCT, LIKE, IN, BETWEEN). The table is called `data`; starter chips are made from its columns; Run or Enter shows the answer in the same table (sort, columns and filters still work); Reset returns to the CSV. Anything that writes or reaches outside the table is refused with a plain message. It runs on the reader's own small work budget, so a heavy query shows "Too much work" and the page stays live. No library: a small own engine (6.9 KB gzipped), no eval, no WebAssembly.
- New CSV option `sql="SELECT ..."`: the box opens with that query already run. It is checked when the page is read, and the LLM view shows the query and its first rows.
- Diff: `wrap=on|off` sets whether long lines wrap. By default lines wrap on a wide part and do not wrap on a narrow one. A **Wrap: on/off** button in the bar switches it for the reader. With wrap on, the line number and the sign stay at the top of a wrapped line.
- Log view: `time=as-written|time|datetime|relative` and `zone=local|utc|<zone name>` set how each line's time is shown and in which zone (default: as written; zone local, the reader's own). A bare clock with no date cannot change zone. The reader changes both in the new options menu. A bad value is refused by doccheck; the LLM view says which display was set.
- Structured data explorer: each row has a copy button that opens a small card with **Copy path** and **Copy value**, and **Copy all** copies the whole object (the whole source in the raw view).
- **Charts, overlays (one chart framework):** a bar, line or area chart can take lines, areas, bars, points and floating bars on top; a candlestick chart an average line, volume bars on a second axis and a soft band; a scatter a trend line and a second scatter. Every layer shares one set of axes. A step may switch a layer between bars and a line, or take a layer away, and nothing else moves. (The `layers:` words are described under the chart part.)
- **Annotations, one model on every chart.** An annotation is a place plus words. Five kinds: a line (`at` or `x`, `y`), a band (`x: [a, b]`, `y: [a, b]`), a point (`at: [x, y]` or `on: <name>`), a label (`kind: label`, words with a leader line) and a note (a point with `text:`, a small numbered pin that opens its words). Old `at`, `from`/`to`, `y` and `goal` mean what they meant.
- Annotations now work on horizontal bar charts, bubble charts and charts with a number x axis, and the reader gets an **Annotations** switch (on by default; `annotations-on: false` starts it off). Off hides the drawn annotations; "Show the annotations as a list" stays, and a note's number is the same in the list and on the pin.
- Every annotation is a mark with a card (and a 44 px tap area for a small one). Errors name the fix: a kind that does not match its place, a name that is not on the chart, a word the chart cannot take.
- **Charts: one legend.** Every legend item is a button that hides or shows its series; the legend is one tab stop (arrow keys move between items) and each item has a 44 px tap area. When something is hidden, **Show all** appears at the end. `legend: off` hides the legend; `legend: { hidden: [Volume] }` starts those items hidden. A colour ramp is a key, not buttons.
- **Charts: round charts on the one chart core.** Pie, doughnut, polar area, radar and sunburst now draw through the shared polar frame (the same slices, wedges, outlines and arcs as 0.10.0). Their key is a row of buttons (tap or press Space or Enter to hide or show a slice, wedge, outline or top-level group; **Show all** ends it). A hidden pie or doughnut slice leaves and the shares are over what shows ("38% of the shown" in the card); a hidden polar wedge or radar outline leaves but the rings stay where they were; a hidden sunburst group leaves and the rest fill the circle. They take `annotations:` too: a point, label or note `on: <slice, wedge, axis or arc name>`, and on polar and radar a ring (`y: 4`) or ring band (`y: [2, 4]`).
- **Format version 13: one chart framework.** A chart fence takes a `layers:` list: each layer is a kind with its data (`- { kind: line, name: Margin, axis: y2, data: [...] }`), drawn over the first on shared scales. Drawn in 0.12.0: bar, line, area and scatter in any mix on a bar, line or area chart; line, volume bars and a band on candles; scatter, bubble and a trend line on a scatter or bubble chart. Other mixes say they are not drawn yet. A layer of another frame (a pie on a bar chart), a third value axis, or a layer that does not fit says what to change. Old chart fences still read and render: axis, scatter and candle charts draw as before, while round, sunburst, funnel and two-series histogram charts gain a clickable legend, so their size changes a little. A 12 page is a valid 13 page.
- Charts: `legend: off`, or `legend: { at: top | bottom | right, hidden: [Volume] }` (the names that start hidden; in a pie, the slices). A step may set `hidden: [names]`, and `off: [2]` (a layer's number or one of its series' names) takes a layer off for that step without moving the scales. `annotations-on: false` starts the chart's "Annotations" switch off.
- The eight chart kinds (histogram, box plot, violin, funnel, waterfall, treemap, sunburst, calendar) take `legend`, `annotations-on`, `annotations:` and a step's `hidden:` too: a note can sit on a funnel stage, a tree node, a calendar day or a box. A heatmap takes a point, label or note on a cell. The LLM view lists the annotations.
- PDF: a reader can highlight the words they select (four colours), add text notes, and fill in a PDF's form fields (text boxes, check boxes, radio buttons, drop-downs). The edits stay in this browser, under the file's fingerprint, until the reader presses Reset (a question in the page: "Reset all edits? Yes / No"). **Download my copy** writes the answers, highlights and notes into a new PDF (pdf.js's own saveDocument; no second library). A file with form fields opens the Edit row by itself.
- PDF: zoom by two fingers on a phone and Ctrl+wheel (or a trackpad pinch) on a laptop, 25% to 400%, beside the plus, minus and fit buttons. The page zooms around the point under the fingers.
- A fillable sample, `scripts/make-form-pdf.ts` (4 KB, no PDF library), for the Format page.

### Fixed

- **The globe has contrast, in light and in dark.** Land is now at least 3:1 against ocean (light: white land on a mid blue ocean; dark: a slate land on a deep navy sea, a mix of the theme's `--c1` into `--bg`, not black), where it was about 1.1:1 and the lighting made it worse. Every value colour is at least 3:1 against the land, in both schemes: the globe's dark value ramp is now a pale sand low end rising to a saturated amber top (it was brown to yellow, too dark against land; a near-white top looked like snow, not data), the two ends told apart by saturation and hue as well as lightness and its light diverging centre is a little deeper. This is the globe only: it has its own ramp tokens `--map-globe-heat-lo`, `-mid`, `-hi` and `-neg`, and its legend shows those colours. The flat maps keep exactly their own ramp `--map-heat-*` (they sit on light map tiles even in dark mode, where the new dark ramp would be light on light). The sphere is lit gently (97 to 100% of a colour, was 49 to 84%), so a colour looks like its token. Pins and arcs carry an outline (`--map-globe-casing`) so they are seen on land and ocean; the arc line is solid on the globe. A line round the sphere keeps its edge visible against the page, a filled region is outlined so its coast shows on the ocean, and the legend's "No data" swatch on a globe is the globe's own land colour. New tokens: `--map-globe-heat-lo`, `--map-globe-heat-mid`, `--map-globe-heat-hi`, `--map-globe-heat-neg`, `--map-globe-ocean`, `--map-globe-land`, `--map-globe-border`, `--map-globe-graticule`, `--map-globe-limb`, `--map-globe-casing`.
- **A globe's arcs stay inside its stage.** An arc is lifted off the sphere; a long one (San Francisco to Frankfurt on the Format page) ran off the top edge of the stage and was cut. Its lift is now lowered just enough that its highest point and its outline stay inside the stage with at least 3 px to spare, at every size, zoom and turn (`arcOnScreen` in `globe.ts`); where the ground under an arc leaves the stage in a close zoom, the arc leaves with it.

- **The map zooms like a web map, without redrawing.** A Ctrl + wheel zoom, a pinch, `+` / `-`, a double click, a drag, the arrows, the eased camera (a step's focus, "Show on map") and a window resize now move and scale the map's drawing (base tiles, still picture, coloured regions, routes, areas, arcs) with one css transform per frame; pins and their labels move at their own size. About 150 ms after the last move, once the fingers or the mouse button are up (or at the end of an eased move), the map is drawn once and the base map asked for the new view once; before, every wheel tick or finger move drew the whole map again and asked for new tiles. `+` / `-` and a double click now ease over a quarter second (a jump under reduced motion). The image tile layer (`map-tiles`) keeps what was on screen as one picture under the new level's tiles until they load (no blank map between zoom levels), and keeps the tiles of the level it just left in memory, so zooming back asks the server for nothing. Once the view's tiles have loaded it also loads a small backdrop under them (the tiles two levels up, the view and one ring: about 9 to 16 small images, never during a gesture), so a zoom out shows the land around the old view instead of an empty edge. The scale bar tells the live distance while the map moves.
- **Nothing else wakes up while the reader works a map.** `hydrateDocument()` hydrated the parts off screen one after another (each a long task: an animation lays out its scene) while the reader zoomed or pinched a map in the first seconds after load. Off-screen parts now wait until 400 ms after the reader's last wheel, touch, drag, key or scroll; parts on screen and the part the reader touches still go at once.
- **No part leaves its column.** A calculator and a stage no longer break out of the text column on a wide screen (they lay over the side nav, and past the border of the card that holds the section). From 768 px up they use their column's width at every width; a calculator's two-column band follows its box's own width. Under 768 px (phones) nothing changes: a calculator still takes the page's width. A wide Markdown table keeps its old breakout in the package (`--dh-table-max` caps it, `100%` turns it off); the example host's `.page` sets `100%` from 768 px up, so a wide table scrolls in its own box, with the shaded edge.

- Swimlane captions, card notes and speech bubbles keep room around their words. Bin addition counts stay clear of the first row of items, and viewport edge arrows move clear of nearby labels.
- A spoken line label can use two lines when its full bold text cannot fit beside a node; its words stay whole and clear of meters.

- Calculator inputs keep their labels readable beside aligned number boxes: a second input column appears only when each field has enough room for its name and unit.

- PDF fit and highlight controls and audio chapters stay together on their own scrolling row, with touch targets and keyboard scrolling.

- Selector chips keep each choice set on its own horizontal row. Long sets swipe or scroll sideways, show a faded edge when more choices are hidden, and remain reachable with the keyboard.
- Slim selector chips, player buttons and data controls keep their 32 px appearance with an invisible 44 px touch area. Search fields accept edge taps too; nearby controls and data keep their own space.
- Printed tab panels hide the tab bar again, including when scripts are off.
- Engine footers and legacy player headers reserve their full touch area; a narrow log pane wraps its controls without the search field overlapping Clear.
- Step players stay on one row without the counter covering Speed or Next. The slider stays available whenever at least 80 px fits beside the buttons and counter.
- Data viewers open on Raw, with Rich one tap away. JSON, YAML, TOML, CSV, SQL, diffs and log fields use syntax colours that follow the page theme. Search fields and selector chips are slimmer, with 32 px touch targets.

### Fixed: the owner's test of 0.12.0

- Pie, doughnut and polar area: a click or tap on a slice opens that slice's card. Each slice's button was its bounding box, and the boxes overlap, so a press often opened a neighbour (a doughnut's inner ring could not be pressed at all). Now a slice takes a press only on its own shape, as a sunburst arc does; a slice too thin for a finger also takes a press just outside the ring, never inside another slice. Its card points at the spot pressed (it pointed at the top of the box, up to 140 px away) and never covers it, on a phone too.
- Pie and doughnut legends stay still when an item hides: a hidden slice's words drop their share and got shorter, so the items after it moved sideways (on a phone the whole row moved). A slice's tag above the chart ("Quick") took its row away when the slice hid, and the whole chart moved up. Now each item keeps the room of its words at a 100% share and a hidden slice's tag keeps its row, so a second press on the same spot shows the slice again.

### Changed: light mode colours

- **Light mode has a new palette** (dark is unchanged). The old light colours were uneven: an electric indigo, two near-grey ones (the second chart colour was almost black-green) and two near-black ones. The eight family colours now take dark mode's hues (indigo, teal, gold, orchid, orange-red, blue, pink, green) at one even strength, with calm pale fills. Charts, lines, arrows, the data viewers, HTTP badges, the sparklines and the animations all follow. The status colours (good, warn, bad) are a little deeper so they hold 3:1 on a white page (the old orange was 2.7:1). The accent, the strike-then-replace chip and the progress bar follow.
- Contrast is now a test: `test/stage/light-contrast.test.ts` pairs every light word colour (4.5:1) and every mark, line and edge colour (3:1) the way the renderer does, and keeps the chart colours 15 apart (8 for red-blind and green-blind readers). Light fills are now 6 apart (they were 10, which forced loud pastels).
- Light mode, what is painted (not just the swatches): `test/stage/light-renderer-pairs.test.ts` composites the real marks over their real backgrounds. An error line in the code widget is a brighter red on its dark panel (4.5:1; dark unchanged). Heatmap numbers pick their ink per cell colour so every number is 4.5:1 (the 9 and the top cell of the documented heatmap were 2.3 and 4.2). Stage connectors are drawn at full opacity in light, so one over a tinted fill keeps 3:1. A hovered Sankey band is stronger, and an idle band is never fainter than in 0.10.0. Treemap tiles get an edge in their own colour, their value words use the page ink, and a group header is stronger.
- Light mode, error words and sunburst rings: the error message of a data viewer query, the log and the stack trace is the bad ink colour (8.6:1 on white; it was the mark colour, 4.4:1). Neighbouring sunburst segments of one family are separated by a dark line that is 3:1 against their fill (white was 2.2:1 on the outer ring). Dark is unchanged.
- Light mode, words in the accent and good tones: links in the data viewer and the log, the stack-trace code link and its expanded source line, a link's hover colour, the current step of a 3D scene's text list and the conflict badge now use ink colours that are 4.5:1 on every surface (some were 3.4 to 4.3:1), and the plus of an added line on its dark code panel is a light green (4.5:1 also on the green row tint). Dark is unchanged.
- Light mode, map value colours: the low end of a map's value ramp is a quiet khaki and the high end a deeper brick, so every band is 3:1 on the sea and the land and the ends are told apart (the new gold made the lowest band too strong and the ends too close). Dark is unchanged.

### Fixed: the owner's test of 0.12.0

- **Funnel numbers are easier to read.** Bars have right-aligned stage names, one shared bar origin and thin leaders to a single right column: bold count over percent. Funnel uses the same names and number column, with taller, evenly spaced bands (no percent circles). The owner's look review: **Funnel is a true funnel**, with the bands centred on one vertical axis (each band as wide as its count), a symmetric drop-off shape between each band and the next, and the thin horizontal guide to each number kept. **Bars show the drop-off**: each stage after the first has an outline (ghost) bar the length of the stage before, behind its filled bar, and its percent from the stage before ("−74%") sits in the number column (beside the share on a wide page, under it on a phone). A real drop always shows a ghost tail of at least 6 px, even on the smallest bars; the share and drop-off percents follow the page's percent rule (no stray ".0"); no leader shorter than 12 px is drawn; a note's pin sits just above its bar's end (beside the first stage's bar), clear of the ghost's dashed edge. The LLM view has a "drop-off from the one before" column. Counts and percents keep the page’s body and small sizes on phones too; long names wrap clear of the numbers. Short names still reserve the full count width, and long counts share one phone-width budget with names, bars and note space; they wrap whole when needed. The Bars / Funnel switch, legend, notes and changing steps still work. Each stage’s card still explains conversion and loss, and the numbers table keeps all stages, without competing number rows between bars.
- A map with arcs but no filled region (the Format page's "Arcs between places") starts its globe again: the Globe button showed on it, but the world's boundaries were decoded only for a map with regions or `view=globe`, so the globe got no land, never started and stayed an empty stage. Switching to the globe now decodes the land (once; the flat map still draws it only for regions), and a globe with no land would still start, ocean only, instead of staying empty. Test: `test/map-globe-switch-browser.test.ts` (real Chrome: every map with a Globe button starts its globe, paints it with the land, and again after the flat map).

### Fixed: the owner's review of 0.10.0

- Gantt arrows enter a bar straight: the last 20 px (the head's 10 and 10 of line) never bend, the corners are round, and a bar that starts right where the one before it ends is entered from above (it was a 7 px stub that turned back on itself). The heads are the stage's own triangle.
- On a phone a gantt's task names slide along their row to clear the arrows and the today line, and the grid lines stop behind a name and a section's band, so no name has a line through it ("API", "QA", "Launch" had).
- The words on a state, ER or class connector ("places", "holds", "ship", "card accepted") sit beside their line, never on it; the same for the label of an arrow that plays along a connector.
- The graph's still picture (before the graph loads, with no script, and `static`) draws each line straight into its group's box with the count beside the line, not on it. A small picture is laid out in rows with right-angled lines; the 120-service shop (34 lines among 8 groups) stays a graph too: the 8 groups sit on a ring and every line is straight, 20 px or more into its target, with its count beside it (it was a tangle of counts on lines).
- A sequence diagram's lifeline stops at a note and at the words of a `loop` or `else` that cross it, so no line runs behind a word.
- A Wardley note's words end 6 px before the edge of its box (the edge ran across the last letter of "Compute is rented" on a phone), and a flame frame's word ends 5 px before the frame's edge (a 5-letter word touched it) and on a phone the flame chart no longer slides from the wide layout into the column one when it first draws (a wide frame ran over the words of the column for a moment); its frames ease only from the first settled layout on, and a column's word moves with its frame.
- On a phone the waterfall shows every bar's value again (the Refunds "−2.3k" was left out): a value with no room over or under its bar slides sideways, sits beside the bar or takes a free row further up or down its column, never on a bar, a dashed link or another value. A waterfall's Rise / Fall / Total key and the key of a `layers:` chart (such as a scatter with its trend line) make the chart taller, so the plot keeps 0.10.0's height.
- Wardley component names keep clear of their highlight rings and connecting lines, also after a component moves. Notes move aside to keep their boxes off the lines too.
- **The funnel is drawn as bars.** Each stage is a bar as wide as its count (a stage of a few people is still a visible bar), the loss from the stage before is a faint dashed ghost out to the width the stage before had, and the step between two stages says how much left (in red) and how much went on. Names are never cut short and never sit on a bar; counts and shares line up at one edge. On a phone the name is over its bar; on a wide page each stage is one row, name, bar, count and share, left-aligned with the page text. A stage that grows is the longer bar and its step reads +25% in a plain colour (no ghost). Hide a stage with the legend and the words under the bars and the stage cards use the same share. Notes keep off the bars as before, and steps still glide.
- On a phone the Sankey keeps its 0.10.0 look: each name sits at its node, over a flow band when need be, with no numbered key below. A thin line joins a name that sits away from its node, and it never runs through another name at any width (the names wrap to more lines, and as a last resort stack on shelves with the chart growing taller, so a line can never meet a name). A funnel name wraps to a second and third line before anything is cut.
- A treemap `legend: { hidden: [Backups] }` hides Backups, not the group that sat at that place in the data (the legend is sorted by size). Sunburst and funnel already matched; tests now cover all three.
- A note on a waterfall (`y: 90000`, `on: New customers`) is drawn; a fence test keeps it so.
- **A funnel has two looks, and the reader can switch.** `style: bars` (the default) is the bars look above; `style: funnel` centres the same bars into one funnel with a soft neck from each bar to the next. In both, names and numbers sit off the bars and the necks, names are never cut, and a stage of a few people is still a visible bar. A small **Bars / Funnel** switch under the chart (one row that never wraps, keyboard and screen-reader labelled) lets the reader change the look, and the stages glide from one to the other (a word that must move fades out and in, so it is never seen over a moving bar). A note sits beside its own stage's row and its pointer ends at that stage's bar. Names wrap onto as many lines as they need (at any width), between letters as a person sees them (never inside an emoji or an accented letter), and are never cut. The funnel's bars and edges, light good and warn included, are at least 3:1 on the page. doccheck names a `style` that is neither word; a step cannot change it.
- A note's pin keeps off words: on a funnel stage, a heatmap cell and a sunburst arc it moves to a free spot in the same shape.
- The y2 axis title keeps a 3 px margin at the right edge ("Volume" was cut to "Volum" at 390 px).

- Notes on a box plot, violin, histogram or waterfall are now drawn (they passed doccheck before but never showed).
- A heatmap note `at: [Tue, Night]` now lands on the Night row, not the middle of the chart.
- A calendar band `x: [day, day]` is now drawn (it was read and dropped).
- The eight chart kinds list their notes under the chart, and the list stays when the Annotations switch is off.
- A note placed at a huge number (`x: 1e308`) is skipped instead of writing a broken path into the drawing.
- `legend.hidden` is checked against the chart's own legend items for a histogram, funnel, treemap, sunburst and waterfall (and a box plot, violin or calendar, which have no legend); a typo is an error that names the nearest item ("did you mean Pay?"), also on the `chart` part.

- Charts: hiding a series with its legend button no longer changes the axis. The scale stays fitted to every series, so the other bars and lines keep their place (before, the axis refitted and every mark jumped).
- Charts: an annotation on a scatter or bubble chart sits at its x value, where the points of that x sit.
- Charts: a waterfall has a legend now: **Rise**, **Fall** and **Total**. Each is a button; hide one and its bars, links and numbers go while the scale stays still. `legend: { hidden: [Rise] }` works (before, it did nothing).
- Charts: on a phone, a legend that wraps into rows gives each row a 44 px slot, so every button has a 44 px tap height (the rows were 18 px apart, so each button was only 18 to 31 px tall). A legend of one row, and a legend on a laptop, look as before. The same goes for a right-hand column on a phone.
- Charts: when a step turns a layer off (`off: [Cost]`), its legend button goes too (before, the button stayed and did nothing). The room of the legend stays, so the plot does not move.
- Charts: a legend lists at most 60 items; the rest are the word **+N more**. A column on the right that is taller than its chart does the same, so no button sits outside the chart's box where only the keyboard can reach it. Fixed items (a bubble chart's size key, a candlestick's Up and Down, the word +N more) have their own numbers, far above any slice or series, so every slice of a big pie can still be hidden.
- Charts: a very long name in a legend is cut to about 80 characters before it is measured (a 20,000-character name took 4.5 seconds to build).
- Charts: a candlestick's Up and Down and a bubble chart's size key no longer say `aria-pressed` (they are not switches). A round chart's right-hand column no longer moves when the first slice is hidden (the "Show all" row is counted from the start).
- **Calculators take less room.** Each slider is two lines (name and number on one, the slider under it), a choice or a switch is one line, Reset sits on the Inputs heading, and from 640 px wide the working sits beside the inputs, which go in two columns. The storage calculator on the Format page is about 20% shorter on a phone and a laptop. Touch targets stay (44 px number boxes on a touch screen).
- **Every tooltip and hover card looks the same:** one surface, edge, corner, shadow, text size, arrow that points at the thing, and a short fade. This covers the popover of the charts, maps, flame, gantt, trace, Venn, Sankey and comparison, the citation and glossary cards, the audio flag tip, the video thumbnail tip and a sparkline's values. Dark mode lifts the card off the page. Reduced motion and static pages show no motion.
- **Flame chart and graph, turned (down):** the words turn with the bars, so a name runs along its column and stays inside it. The Turn button is on the same row as the crumbs and the search, and has its own icon (a bent arrow) instead of the circular arrow of a refresh.
- Gallery full screen: the Previous and Next arrows now work with a mouse (a press on an arrow was taken as the start of a drag, so the click never reached it). On a phone they already worked.
- Gallery full screen: the caption has one fixed height for every picture, so the picture and the arrows no longer jump from one picture to the next.
- Gallery full screen: the reset button was the same circle arrow as Replay. It now says **Fit**. The zoom buttons show their key.
- Audio: a speed picked before Play now plays at that speed. It showed 2× but played at 1×, because loading the file put the speed back.
- Audio and video: the volume bar is filled up to the volume with the player's colour, like the seek bar.
- Zoomed picture (gallery and a plain image) on a laptop: **Cmd or Ctrl with + - 0** (also = and the numpad keys) and **Ctrl with the wheel or a trackpad pinch** now zoom the picture, not the page, and work wherever the focus is. Ctrl with the wheel also works over the bar and caption, not only over the picture. A pinch or Ctrl+wheel step is about one button step. Outside the viewer these keys stay the browser's. The button hints say "+ or Cmd/Ctrl +". (The buttons and the plain keys + - 0 already worked, and pinch on a phone is unchanged.)
- Animation: a label on an arrow (the "30 crates" or "12 each" on a line) no longer sits on its line. It stands beside the line and keeps clear of every other line, so the arrow is not cut in two. On the stage's scenes, 178 of 564 frames had a label on a line; 45 do now (dense phone scenes where no place by the line is free).
- 3D animation: the faces of a box read apart. The top, the front, the left and the right each have their own shade (before, the four sides were one flat colour), in the light and the dark theme, and a box reads apart from the container it stands on. The name on the top keeps a contrast of at least 7 to 1.
- Citations (B15): the text shows short numbers, `[1]`, numbered in order of first cite, in place of author and year. Hover (laptop) or tap (phone) opens the card with the full source; the list is at the end. **A references block that names no `style=` now shows numbers** (before it showed author and year): add `style=apa` (or `chicago`) to keep the old look. Pages that name a style are unchanged and every old page still passes doccheck.
- Comparison on a phone (B21, B23): when all the columns do not fit, the matrix opens on one option at a time (before it scrolled sideways inside its box); the reader can press All to get the full matrix back. `view=table` or `view=single` in the fence still decides for the author. The All | One switch is now a squared control with the short words "All" and "One", clearly unlike the option chips, and the chips are one row that slides sideways (a fade shows where more is hidden) instead of wrapping into several lines. The switch is offered for two options too.
- Comparison (B16): a legend for every symbol (see Added).
- Replay (B5): the Replay button of a one-step terminal animation and the Lottie Replay button no longer use a circular arrow, which read as refresh. Both show a play triangle with a bar ("play it again from the start") and the word Replay.
- Animation: two arrows no longer run on top of each other. When the stage's router put two lines in one gap between cards a pixel or two apart (the merge sort and the cache scene on a phone, where the gap is 10 px), the later line now moves 3 to 10 px to a free place, so each line reads on its own. Lines that meet at one card, and a line and its reverse, are left as they were.
- Animation, bar chart in a scene: the words of a `peak:` line ("busiest 1.4×") no longer sit on a grid line, a reference line or the limit line. They rise to just over the nearest line above them, or stay put when there is no room.
- Sequence diagram: a frame's label ("loop until ...") no longer has a life line running through it, and an open activation bar no longer paints over its last words. The label has a halo of the frame's colour, and it wraps before the first open bar (up to three lines).
- Animation: a `say` bubble (the speech bubble by a thing) keeps off the lines of its frame when a free place is near, so a line is not cut in two behind it. Of 46 bubbles in the fixtures at 356 and 700 px, 10 had a line through them; 2 do now (where the line runs into the very card the bubble stands by).
- Animation (lanes scenes): the words on a line and the speech bubbles never sit on a line. A bubble a line ran under moves a little, still under its card, and the line keeps its short way. On a phone, words that have no free spot beside their line become a small number beside the line, and the words are listed under the picture by that number ("1  lock home:feed"); the list shows the current step's words, as text a screen reader reads in order, and keeps its height from step to step. A wider stage keeps the words beside their line, looking further for room first. Of 564 lanes pictures in the fixtures at 356, 700 and 1178 px, 45 still had words or a bubble on a line; none do now.
- Animation (lanes scenes): a card's tag (its state chip, such as "expired") never sits on a line or an arrow. A line no longer runs along the gap just over a card through its tag; a tag a line would cross moves along its card's top edge; and where a line leaves the card through the tag with no room beside it, the tag shows a number and its words go to the list under the picture ("1  the pass: 3 of 3 plates"). In the fixtures, 24 of 564 pictures had a line through a tag; none do now. The number beside a line keeps 2 px or more off the cards.
- Charts: a line whose values go past the axis range the writer set (`y: { min: 10 }` and a value of 7) stops at the edge of the plot. It no longer runs out over the axis words (the greenhouse example's "Outside" line crossed "08:00" and "Dec 2 00:00"), and a point past the range has no marker.
- Charts: a goal's or limit's name tag ("Growing range", "Capacity") never sits on a data line or a marker. When it would, it slides along its band (over the top line, inside it, or under the bottom line) to the nearest free spot; with none it stays. On the Format page's charts, 15 tags sat on a line at some width; none do now.
- Charts: an annotation's tag never sits on the data. A goal's, an event's or a ring's tag, a point's tag, a label's words and a note's numbered pin keep off bars, candles, bins, cells, points, series lines, radar outlines and grid rings, and other annotations' lines and tags. Each tries a short list of spots along its line or round its place; with none free it goes to a row of tags above the plot, and the chart grows by that row (a radar too) instead of the tag covering data; a chart in steps keeps one height in every step. Seen on the Format page: "Team target" on the Thu bar, "Our limit" on a sideways bar, "Close call" on the radar's lines, the scatter's note hiding its point, "Weekend target" on the 260 line, the heatmap's pin across two cells. A chart with event or range tags above its plot is now that much taller, so the plot keeps its 0.10.0 height.
- HTTP request and response is about a fifth shorter on a phone and 17% shorter on a desktop. The Copy button sits beside the method on a phone, the note is one line, a header keeps its value beside its name, and the arrow between the request and the response is gone. Nothing it does was removed. On a phone the section buttons, Copy and Reset are 44 px.
- Diff: on a phone the Unified and Split buttons are 44 px high (they were 28 px). The bar is the same height.
- CSV: "allow SQL query, column sorting and all those": the SQL box is added (see Added). Sorting by tapping a heading already worked on touch (checked in both phone emulations) and is kept; it now also works on SQL results.
- Log view: every setting now lives in one **Options** menu beside the search box (a popover on a laptop, a bottom sheet on a phone): levels, times and zone, wrap, the highlight list and the key. The page shows only the search and the lines. The level chips are smaller. A count on the button shows how many settings differ from the author's; **Reset settings** puts them back.
- Structured data explorer: rows are tighter (a row is 22 px on a laptop and 26 px on a phone, from 32 px; the page's list margin no longer shows between rows), the empty gaps between the controls are gone, and "Copied" is a small note over the corner instead of a row of its own. A tap on a folder row folds it.
- PDF: words could not be selected, copied or found. pdf.js 6.5 sizes the text layer with `--scale-round-x`, which the style sheet never defined, so the layer was 0 px wide, every word was clipped away and the picture sat on top. It is defined now; the found word in a search is drawn again, too.
- PDF is faster to open: the viewer fetches nothing until it is within 1500 px of the screen (a page with a PDF far down no longer loads about 514 KB of pdf.js on open), and the file, pdf.js and its worker are fetched at the same time, not one after the other. A zoom draws the new picture on the side and swaps it in, so the page never goes blank.
- PDF: a very large page is drawn with fewer pixels per point, so a 400% zoom stays under the phone canvas limit.
- Comparison on a phone: the All | One switch and the option chips are 44 px high on a phone and on a touch screen (they were 32 and 36). With a mouse, the chip row of a narrow box (a comparison inside `:::columns`) now slides sideways with the wheel; at its start or end the wheel scrolls the page again.
- Log: the LogQL help is in the Options menu now, so the page shows just the lines and the search. The level chips keep their small size (28 px on a laptop, 36 px with a 44 px tap box on a phone), and a test now measures them.
- PDF edits are kept under every fingerprint of the file **and its size in bytes**, not the first fingerprint alone. Before, opening the `-edited.pdf` copy this part wrote showed every highlight twice, and a revised file got highlights in the old places. The spec says so.
- PDF edit storage has limits: one file keeps at most 500 marks and 200 KB; the newest 20 files are kept and older ones are dropped; and before each write the part reads what the browser holds and merges it, so two viewers of one file (or two tabs) no longer erase each other's edits. Past the limit the Edit row says the edits are too big to keep and tells the reader to download the copy.
- PDF: the Edit row has an id of its own per viewer (`useId`), so two PDFs on one page no longer share `pv-edit-row` and `aria-controls` points to the right row.
- SQL: the number test (`NUMERIC`) no longer backs off in quadratic time on a long run of digits that ends in a letter (50 cells of 30,000 digits took 105 s), and the length of every text read as a number is charged on the query's budget.
- Video: a speed picked before Play now plays at that speed (loading the file put it back to 1×), the same fix as audio.
- Data explorer on a touch screen: a tap anywhere on a value row opens that row's card, where Copy path and Copy value are 44 px buttons (the 22 px icon stays for a mouse). A row that holds more rows still folds on a tap; its copy icon sits on a 44 px row.
- Proofs made real: a real popover (not a hand-made one) is checked for the shared tooltip look in light and dark; the six face colours a 3D box really has are read from the stage (`dh3corners` now reports them); the volume bar's fill is sampled from a screenshot; the copied text of an explorer row is checked exactly; and the comparison test that was titled "view=single kept" now checks the view.
- Note: a plain Markdown image of 120 × 80 px or more is a tab stop with `role="button"` (it opens full screen), so keyboard users reach it with Tab.
- On a phone, charts are as big as in 0.10.0 again. The legend's 44 px rows and its "Show all" room no longer shrink the plot: the chart grows by that room instead, so axis ranges stay the same (grouped bars: 0 to 60, not 0 to 50). Pie, polar area and sunburst rings keep their size; treemap blocks keep theirs.
- "Show all" shares the legend's last row whenever its words fit. When it does not, an axis chart puts it in a free spot (the end of the axis-title row under the legend, or the start of the one at the foot), so no empty row is kept for it; its name for screen readers is "Show all series". A legend under a round chart gets its "Show all" row only after the first hide; nothing in the chart moves.
- A funnel with `legend: off` keeps no empty band under it. A note's pin on a funnel stays on its stage's band.
- A histogram's p50, p95 and p99 tags sit on their lines again, in one row when they fit, with no empty band above the plot.
- On round charts, a ring's tag ("Target") and a point's tag ("Quick") keep off the scale's numbers and the slice percentages.
- Arrowheads sit on a straight end of their line. An arrow between two cards side by side at different heights now ends with 20 px of straight line, so its head points along the line (it was drawn up to 44 degrees off it, as if bent). On routed lines in diagrams, layer diagrams, phase strips and animation scenes, the last turn moves back where the gap is clear, so the last 20 px before a head run straight.
- A moving dot follows a curved line instead of cutting across its bend, and a line's words and speech bubbles keep off the curve itself, not just off its corners.
- A line's words beside an upright line sit in the middle of their pill (they had twice the room on one side).
- An arrowhead touches the box it points at, at both ends of a two-headed arrow (in diagrams and layer diagrams it stopped 3 px short), and stays smooth while the scene glides between steps.
- A thing's state chip ("open", "waiting", "ready") or a token that a line ran through slides along its box's top edge, to its foot or beside it, to a place clear of the lines.
- A name under a time row (a bar too short for it, tied to the bar by a short line) never has another name's line running through it.
- A time marker's line breaks where a row's name or a bar's word lies across it; on a phone, dense tick numbers standing on end keep inside their header, and a header cell narrower than its number drops its outline (the number stood on it).
- A short line from a time bar to its name stops just above the name instead of touching its letters.
- A line's words never sit in their pill on top of a line (a spot next to a box could land on the line itself), and a send's bold words fit inside their pill.
- A time row's words that move to the key under the row name the segment's range ("30–45: checking"); a time without `cells:` showed "NaN–NaN".

### Changed: every annotation points at its value

- An annotation's tag now says which part of the chart it means: the author's words, a middle dot, then the value or range it is pinned to. A goal says its value ("Team target · 20", "SLO · 250 ms"), a band its two ends ("Comfortable range · 200–260"), an event its place ("Deploy v1.4 · 10:08"), a range its two ends ("Release week · Wed–Thu"), a point its category and value ("Busy · Tue: 22"), a ring its value ("Good enough · 4") and a point on a slice or axis its name ("Quick · Ask"). The value uses the axis's own words: a small number keeps its figures ("Target · 0.004"), a chart of dates says dates ("Start · Nov 16", never "00:00"), and a range always shows both ends ("Rollout · Nov 17–Nov 18", "Outage · Nov 17 09:00–15:00"); a long label is shortened first, then the words of each end of a long range ("Setup · Copy an…–Follow…"; two ends that start alike keep what differs: "Rollout · …cluster A–…B"), never a number, a date or a time, and never an end. Words that already hold the value as a whole number stay as written ("Goal 20"; "Goal 120" still gets "· 20", and a sign counts, even touching a word: "Goal +20" or "Goal−20" on the other side of zero gets its value; only the words still shown after shortening count); long numbers are cut to three figures (the popover has them in full). No new words to write.
- A tag that sits away from its value (moved off the data, or in the row of tags above the chart) has a short pointer in its own colour: to its line (a dot marks the spot), to its band's edge, to its point's ring, or to the cell a note marks (that cell gets an outline). A pointer never runs under another tag or through the data's marks (a candle's body, a bar): the tags are placed again with that tag first, then the tag drops its value ("Stop loss"), never its words: words are never cut with "…". Where a phone's narrow chart is still too full (the bar chart's "Team target"), the tag keeps its words in the row above the chart, as in the first preview, and the dot in its colour marks its value on the line, in the open between the bars.
- On a phone held upright a pointer is drawn only when it is short and clean: one that would cross or run beside another annotation's line (a band's dashed edge, a goal line, an event's dashed marker) or another pointer, or pass through a bar, a candle's body or a dot, is left out. The tag keeps its whole words and the dot or ring in its colour marks the value, as in the first preview. Landscape and desktop keep every pointer.
- A tag in the rows above a chart keeps 3 px off the plot (the lowest row read as resting on a bar that reached the plot's top).
- A phone's radar is as tall as what it draws: before, it kept the chart's own 300 px (more with its tags' rows) and left a blank band of up to 120 px under its legend.
- A chart drawn again for a new width or once the fonts are in (the first layout in the browser, a turned phone) changes in place; it glides only when its numbers change. Before, a phone's chart glided in from the server's wider layout, and its x-axis title came in from off the right edge.
- Tags sit closer to what they mean: one with no room by its place takes the free spot nearest its value (a calendar's note pin sits by its day, in the gap over its month, instead of a row above the calendar), the rows above a chart fill from the plot upwards, and a chart keeps no empty row of tags.
- The editor part keeps the open file's name in view on a phone (the folders before it are cut first, then the words "pinned at", each with "…"; the commit id stays whole), and a deep file tree indents less past three levels so names keep more room; the full name is its hover title.
- A calculator's number boxes line up when their units differ (GB, USD per GB, million). A narrow calendar event card never breaks a word ("Vend|or" before): a word too long for the card is cut with "…" (the popover has the whole title).
- A trace's time lines never run through words: on a phone they run only through each row's bar band (a span's name line runs the whole width), and they break around a span's length beside its bar.
- A radar's and a polar area chart's scale numbers (2, 4, 6; 20, 40) sit just inside their rings instead of on the ring line, and slide along their spoke off a goal ring. On a phone, where a radar's rings are too close for a number between them, only the outermost shows, just outside the outer ring; a number with no place clear of the data's outline is left out. A pointer starts at its tag's edge and, when a straight one would run under another tag, slants from the tag's corner instead.
- A waterfall's values keep off the grid lines when a spot by their bar allows it (a few px up or down, never at the cost of another value).
- A label's words (which have no chip behind them) keep off the chart's grid lines where a spot allows.
- A step glides an annotation's tag or label to its new place and value (its words change half way), never a fade, and its pointer keeps its shape between steps.
- On a pie, a ring or a polar area chart a point's tag (and a note's pin) sits on its own slice or off the chart, never across a slice's edge or on another slice. With no room there (a pie on a phone) it takes a row above the chart, with a short pointer to its point.

### Changed: one chart core (partition and calendar)

- Treemap, funnel, counted units and the calendar chart now draw through the shared chart core (a partition frame and a calendar frame, one paint order, one list of popover places). Nothing looks different: every drawing and popover place is the same as in 0.10.0.
- Treemap and funnel get a legend: one button per top-level group (treemap) or stage (funnel) that hides or shows it, with "Show all". The rest of the chart refills the room, and the funnel keeps its widths.

### Added: diff two documents

- **Diff two documents.** A format capability with two entry points. `durian-markdown/diff` is a pure engine: `diffDocuments(oldText, newText, opts?)` returns a `DiffModel` (plain data, no DOM, safe as JSON) with both documents parsed (id prefixes `dh-o-` and `dh-n-`), their top-level blocks paired, and a list of rows: `same`, `changed` (words marked inside the block, per line for code, per cell for a table), `moved`, `stacked` (a changed part, old above new), `added`, `removed`. Rows that differ only in white space carry `ws: true`. Every row and block has its source lines (`sourceLines: { old: [a, b] | null, new: [c, d] | null }`), and `blockForLine(model, side, line)`, `linesForBlock(model, id)` and `rowForBlock(model, blockId)` map between a line, a block and a row. The raw line diff is `model.raw`. Caps (`limits: "trusted" | "untrusted"`) set `model.capped` instead of hanging.
- **`durian-markdown/diff/view`** draws a model: `renderDiff(model, opts)` (one React root), `renderDiffHtml(model, opts)` (static HTML) with `hydrate(el)` (folds, Raw / Rendered, White space, no React) and `hydrateReact(el, model, opts)` (live parts, Split / Unified), and `lineForSelection(range)` (a text selection to `{ side, line, block }`, for a line comment). Split is one grid row per pair, so heights match with no script, and falls back to one column under 768 px of the view's own width. Raw is the `diff` part's own view with a line anchor on every row. Parts inside are drawn still at step 1 (`partStatic: false` for live). The sheet is part of `styles.css`, scoped under `.dh-doc.dh-diff`.
- Docs: a live demo and an embedding guide on the docs site (`/diff/`, `/diff/embed/`), with the host's needs, every part that makes a network request, and the API changes from durian-hypermedia 0.6.2. README and SPEC.md have a Diff section.

### Changed: one text diff for the part and the document diff

- The `diff` part and the document diff share one line and word diff, `src/core/textdiff.ts`, so they agree on what a changed line and a changed word are. The part's output is byte for byte what it was.
- Two documents on one page no longer share state. The editor drawer has its own id per editor; the speed buttons, weather units and open glossary / citation cards are scoped to their document; a table in a dehydrated part waits for hydration; `hydrateDocument` takes an `identifierPrefix` for separate React roots. A page with one document draws as before.

### Not in this version (the document diff)

- A block that moved and changed (shown as removed plus added), a column-level table diff, a diff inside a part (shown old above new), and the renumbering cascade of footnotes and citations (shown as changed blocks).

## 0.10.0

The owner's phone review of 0.9.0 (19 items), found and checked with WebKit iPhone emulation and Chromium Android emulation
(touch taps and swipes) and real Chrome, plus new author options for the flame chart, the CSV explorer, the log view, video
streaming and the PDF reader. Every page written for 0.9.0 still reads; a CSV explorer now opens as a table, and its old `query=`
still runs, with a warning. A page using the new options needs 0.10.0. The format stays version 12.

### Added

- Flame chart and flame graph: `orient=across|down` and `phone=across|down` set the layout on a desktop-sized box and on a phone-sized box (under 560 px). The defaults are across on desktop and down on a phone. Down runs time (or share) top to bottom, so the chart fits a phone with no sideways scroll. A Turn button in the part flips the layout; it is not remembered. The LLM view says both defaults.
- CSV explorer: table controls replace jq. Readers pick columns, filter each column and tap a heading to sort. Authors set `columns=`, `sort=` and `where=`; the LLM sees the resulting table. A CSV `query=` still runs, with a doccheck warning that names the new options.
- Log view: `wrap=on|off` sets whether lines wrap (default on); a reader toggle in the header switches it.
- **Video streaming:** `stream=` names an HLS playlist beside an MP4 fallback and download in `src=`. Native HLS is used where supported. Other browsers load hls.js 1.7.4 (Apache-2.0, light build) only after Play, with its worker disabled. `THIRD-PARTY-NOTICES.md` carries its copyright notices and full licence. A silent clip keeps its short MP4; doccheck explains why `stream=` cannot be used on a clip.
- Hosts can set `history={false}` on the document renderer to manage expanded media with their own router.
- PDF: optional `ratio=210:297` (width:height) reserves the paper's shape before it loads. Without a hint the loading shape stays US Letter.

### Fixed: phone review

- Flame chart on a phone: the Turn button is a 44 px target. A deep stack (too many levels for a 44 px column each) is drawn across, not as thin stripes. The chart holds its height before the page loads, so the text below no longer jumps when it wakes up.
- Wardley map: pressing Next or Back while a glide is still running now starts from where the dot is on screen. It no longer snaps forward first.
- Log view: the key now starts with the H tags and says each reason ("H1 every failure is the same timeout"). H tags are numbered in line order. The H tag stays small with a 44 px tap area that does not make lines taller.
- Rows that scroll sideways (log options, log key, log levels, data explorer chips) fade at the cut edge, so they read as "scroll".
- Flame, down layout: the root is always the left column (chart and graph), so it reads left to right. `dir=` now only matters for the across layout.
- Graph: on a phone the group areas and labels are redrawn once a frame while you drag, not on every touch move.
- **Data controls on a phone:** CSV filters, column choices and sort headings, search chips, and log highlight buttons have room for a finger tap. CSV, search, flame and log inputs use larger text on touch screens to avoid focus zoom.
- **CSV filters:** a blank cell keeps a number column numeric. The comparison shown in the menu always matches the author's filter, including text contains on numbers.
- **Data search:** start with a double quote to find a name such as `".env"`. Input that cannot parse as jq also searches the original text and says how many matches it found.
- **Log highlights:** opening a reason card moves focus to its heading; closing it returns focus to the line or button. The card no longer counts as an extra log line for screen readers.
- Flame chart on a phone no longer scrolls sideways: it always fits the width of its box (this also holds for the trace part's Flame view).
- Data explorers have one search and jq input. Plain words search keys and values; a leading dot or pipe runs jq. Starter queries stay on one sideways-scrolling row.
- Logs use short highlight markers. Tap a highlighted line for its reason and a show-only action. Highlight options, the key and level filters each stay on one sideways-scrolling row.
- **Wardley map:** when a step moves a component, it now glides to its new place (the arrow, the needs, the group areas and the label follow). With reduce-motion or `motion="off"` it moves at once, as before.
- **Graph (service-call and dependency graphs):** dragging the background no longer paints a grey disc under the finger, and the group areas and names move in the same frame as the nodes instead of a frame behind.
- **Timeline, phone:** the date no longer has a column of its own; it sits above its card, on the same side as the item, and the card gets the width.
- **Gantt, Month:** a short plan on Month fills the width instead of shrinking to a few dozen pixels; the date labels are spaced by the room they have (never two on top of each other); a task name near the right edge ends at the edge, whole.
- **Map, areas coloured by a value (flat and globe):** the colour scale is orange to dark red in light, orange to gold in dark, and every band is at least 3:1 against the sea and the land (the old pale blue to dark green blended into the blue). A diverging scale goes blue, pale yellow, dark red.
- **Gantt, Month is a month view:** the months are named at their starts ("Nov", "Dec", "Jan 2027") and the weeks are light lines with no names, so it no longer looks like Week. A name is drawn only when its month has room for it. Day and Week are unchanged.
- **Map, light mode:** the low end of the colour scale is a quiet warm grey and the high end the dark red, so low-value countries no longer shout; every band is still 3:1 or better against the sea and the land. Dark mode is unchanged.
- **Weather, rain chance:** the number sits under the gauge, not on the fill, so it is easy to read at every percentage in light and dark (4.5:1 or better).
- **Weather, light mode:** a warm orange sun and heat, blue cold and rain, in place of the brown-grey sun and dark-brown heat. Dark mode keeps its colours.
- **Calculators:** a calculator with no chart under it now updates its rows, result, verdict and tiles when the reader moves a slider, picks an option, flips a toggle or presses a preset. Before, they stayed at the start values.
- **Video play button:** the circle sits in the centre of the picture on a phone, and the triangle looks centred inside it.
- **Video play button, phone:** the circle is centred in the picture above the controls strip, so it keeps clear of the seek bar (it was centred on the whole box and touched the bar).
- **Full screen:** Back closes video players and gallery lightboxes while keeping the reader on the page. Close and Escape consume the same history entry, so the next Back works normally.
- **Full screen and host pages:** string, number, boolean and array history state stays intact while expanded. Element full screen records its Back entry before requesting full screen, and removes it if no expanded view can open.
- **Video downloads with streaming:** a host media loader resolves the MP4 download before its link appears.
- **PDF, page view:** the box fits the paper on a phone, up to the chosen height. Zoom and scroll view keep their reading windows.
- **PDF loading:** page view reserves its fitted paper height before the file arrives; an accurate `ratio=` keeps the loading and final heights close.
- **Downloads:** copying a checksum keeps the card's height. The extra verification line is gone. A check and a spoken status confirm each Download tap, including downloads that keep the reader on the page.

## 0.9.0

A new part, `:::columns`, and the owner's phone review of 0.8.1: fixes found with WebKit iPhone emulation and Chromium Android
emulation (touch taps and swipes), tested there and in real Chrome. Every page that reads in 0.8.1 reads the same; a page
with `:::columns` needs 0.9.0 (0.8.1 reports it as an unknown container). The format stays version 12.

### Fixed: phone review

- **Comparison matrix, phone:** the option names no longer slide over the fixed criterion column when you scroll the matrix sideways. The empty corner cell now stays fixed too, and covers them.
- **Calendar, phone:** a tap anywhere in a month cell now picks that day, not only on the day number.
- **Sunburst chart, phone:** a tap now lands on the ring under the finger, not on a neighbour. Every ring can be tapped, also the thin ones that had no tap at all. A ring too thin for a finger takes a tap just beside it. A tap on the centre goes up one level. No double-tap zoom on the chart marks.
- **Cards on a tap (charts, comparison notes, flame, Sankey, Gantt and others):** a press held a little long, or a browser that sends the click late, no longer closes the card the same tap opened ("every second tap works"). The next tap closes it; Enter on a card open a while still closes it.
- **Download button, phone:** the button keeps its text visible after a tap and while hovered.
- **Audio, phone:** the skip buttons keep the seconds inside the arrow, with room to tap.
- **Video, phone:** seeking has a larger touch target and space above the home bar in full screen. Browsers without element full screen expand the same player within the page; older Safari can use its native video player after the file is ready.
- **PDF:** a dropped load gets one automatic retry. If it still fails, a Try again button lets the reader reload it.
- **Carousel in full screen kept only a "3 / 4" counter.** The dots are back beside it (up to 24 pictures; more, and the counter alone). A dot goes to its picture. A grid opened full screen has them too.
- **Carousel: the slide now moves in full screen, too.** In the page the slide already followed the finger. In full screen the picture changed at once; now it follows the finger, settles on a long or quick swipe, and snaps back on a short slow one. The arrow keys, Back and Next, and the dots slide in both views. A mostly vertical swipe is left to the page's scroll. At the first or last picture (no `loop`) the slide pulls back a little. `motion="off"` and the reader's reduce-motion setting change at once.
- **Carousel slides sat flush against each other.** There is a small gap now: the new token `--gallery-slide-gap` (follows `--gallery-gap`; `0` is flush again).
- **Full screen: a double tap on a phone zoomed in and straight out again** (the tap's own events zoomed, then the browser's double-click event zoomed back). It zooms once now.
- **Full screen: Esc and the arrow keys stopped working after a tap on the picture** (the focus fell to the page). The dialog holds the focus now.
- **Touch review before release:** in the page a video's seek band stays as in 0.8.1 (28 px, a vertical swipe on it scrolls the page); only full screen has the 44 px band. A tapped day or chart mark keeps no hover tint. The sunburst's bigger tap shapes are for touch only. The full-screen control row wraps on a narrow phone instead of cutting the last button. Map, calendar-chip and Venn cards get the late-click fix too.

### Added: columns

- **`:::columns`**: free content side by side, not a table. A line `---` starts the next column (2 to 4); `widths=2:1`
  gives the shares. On a narrow box (a phone, a narrow pane) the columns stack in order, full width; 3 or 4 columns go to
  2 a row first. CSS only (a size container), so nothing moves on load. The LLM reads each column's content in order,
  with a line `---` between columns. doccheck names fewer than 2 or more than 4 columns, an empty column, a wrong
  `widths=` and an unknown attribute. New: `ColumnsBlock`, `ColumnsPart` (`durian-markdown/react/containers`), the
  tokens `--cols-gap` and `--cols-stack-gap`. Format stays 12: an older parser reports `:::columns` as an unknown container.

## 0.8.1

Fixes found while putting real pages on 0.8.0. No new author word: every page that reads in 0.8.0 reads the same.
One new host option (`animation3d="available"`) and one new option of `documentJson` (`{ render: true }`); both are off by default.

### Fixed: migrate and format 12

- **`dh migrate` walked an animation inside tabs or an accordion twice**, so its step tails were written twice. Each block is migrated once.
- **An animation inside tabs or an accordion was read without format 12** (`engine.format12=false`), so it hydrated with the old reader and showed error boxes while `check()` said 0. Nested blocks read the page's format in parse, check, the server render and hydration alike.
- **`set id label=` migrated to a second text line** under the stale title. Migrate now writes the documented `set id label="..."` step key and the renderer draws it as the title (a label holding a double quote keeps the old text line). A page not yet migrated reads the same way: the label is the title from that step, and the LLM view still says "id now reads: words" and names the thing by its current words.
- **Migrated key/value table rows drew as empty boxes.** A row draws its cells in its box, a table draws its header under its heading, and the fallback layout sizes a row by its cells.
- **A chart value of `-0.00`** printed `-0` in the server render while `documentJson` sent `0`, so hydration did not match. `-0` is read as `0` once, where the chart data is read.

### Fixed: drawing, camera and phone

- **The lost-message cross (`-x`)** showed while the message travelled but was gone at rest; it now stays.
- **A `[box closed]` thing drew its inner words** although it is closed; its inner words and the labels of relations inside it stay hidden until a zoom (as `[array closed]` already did). Edges to a closed box are faint.
- **A chart's server render could overflow its canvas** before the client measured it, which inflated a phone's layout viewport. Charts are contained from the first paint.
- **The camera follow scrolled only up and down**, so wide scenes cropped at phone width. Once the motion of a step the reader asked for (Next, Back, a step in the list) is done, the page follows the things the step touched, inside the visual viewport and above the sticky player, never past the stage. A subject wider than the window is framed at its touched part or its heading edge at the normal word size (never under 11 px); separate subjects frame the first whole one, not the empty middle. The same frame on every run.
- **The step follow now runs at every width**, not only on phones: on a desktop page a reader's step scrolls the page when what it changed is out of view. Play never scrolls the page (a follow still pending when Play starts, or on a resize, is dropped).
- **On a phone, the player cut a box.** A graph whose columns already fit keeps them; only a layout whose boxes are wider than the phone is compacted (a note's words reaching past the edge do not count: the camera shows them).
- **The one engine's player had no "All steps" list** (the classic player has one). It has it now, at every width, under the player.
- **On a phone, a code walk of deeply indented code** opened on blank highlighted bars. The pane scrolls to the first focused word and keeps its line numbers in view.
- **zh-Hans pages showed the stage hints in English** (drag, zoom, reset): the Chinese strings were overwritten. They show in Chinese.

### Added: 3D on demand

- **`animation3d="available"`** (a `DhDocument` / `DocumentView` option, ADOPT.md): every animation the 3D view can draw (its layouts are graph, free, layers, array or list) starts flat with a "Show in 3D" button, and an authored `3d` scene starts flat too. The WebGL context is made only when the reader presses the button; switching back to 2D or leaving releases it. A page of 30 scenes holds at most the contexts the reader has open. Scenes that are 3D only stay 3D only; with reduced motion an explicit 3D scene is still. A timeline, sheet, lanes, grid, tree, map or track scene gets no button (the 3D view does not draw their items).

### Fixed: 3D labels

- **3D layer names jumped up to 75 px** at the start of some steps (format 67 step 12, 73 step 8): their target was held while the step played and released at its end. One placer now owns a layer's row and eases to it from the step's start.
- **A few 3D labels made one late move of 7 to 16 px** about 2 s into a step, when names that had been hidden came back. Their places are reserved while they are hidden, against where the other words come to rest, at their full width.

### Changed: lighter pages (same pixels)

- **Stage drawings name their repeated paints, fonts and stroke widths with classes** of the package stylesheet instead of a style attribute on every shape; a value outside the table stays inline. Computed styles are unchanged. **Hosts: serve `durian-markdown/styles.css` of the same version as the JavaScript and the server HTML** (a stylesheet from 0.8.0, or one cached from another version, leaves shapes without their paints: the class names are numbered per release).
- **Map land paths are written as steps from the point before** (about 37% smaller). Edge pixels may differ by 2 to 7 of 255.
- **`documentJson(doc, { render: true })`** sends only what the browser draws (blocks and front matter), without the source, the LLM view and the headings; the default call is unchanged.
- On the Format sample page these make the page 33% smaller raw and 24% smaller gzipped.

### Checks

- `bun run typecheck` is clean (12 errors in 0.8.0).
- `scripts/names3d-check.ts` measures format 12 scenes (it measured 0 on them). Two browser checks are new: `bun run names3d-motion` records 3D steps frame by frame and reports jumps and late moves (items 11 and 12), and `bun run three-available` checks a page of 30 flat scenes makes no WebGL context until a reader opens 3D (item 6). They need Chrome and are not part of `bun test`.

## 0.8.0

One engine draws every animation, and the page format is 12 (from the "Changed: the one engine is the default" section below). Also host features asked for by a host that runs every page under a strict policy (`script-src 'self'`, `require-trusted-types-for 'script'`). Each is off until the host turns it on; without it, nothing changes.

### Changed: the format number is 12

- **The format number is now 12** (`FORMAT_VERSION`, `doc.format`, SPEC.md): a page that says `format: 12` is read by the one engine, and `dh migrate` writes it.

### Security

- **Video thumbnail sprites could load an address the host's `urlPolicy` never checked.** A sprite name from a video's thumbnails file (VTT, written by the page author) was checked as one string and then written into a CSS `url("...")`; a crafted name could add a second `url()`, so the browser made one extra GET (an image request, no script). Affected: 0.7.0-rc.1 to 0.7.0 (the releases with the video part). Fixed in 0.8.0: sprite addresses with quotes, brackets, backslashes, white space or control characters are refused, and the CSS value is escaped. Upgrade to 0.8.0; until then, a host CSP `img-src` that lists only the origins you allow blocks the extra request. A sweep of the same kind of fault found and fixed three more: colour words written into CSS `var(--...)` (the kit colours, the stage paints, sparklines and compare) now take plain words only, and a reference's link (list and card) now goes through the host's `urlPolicy` as a `link`.

### Added

- **A host media loader.** New document option `loadMedia` (and `mediaPrefixes`, with the matching `parse(text, { mediaPrefixes })` and `checkLocalFiles` option): every media part (Markdown images, gallery, compare-image, video with its poster, captions, transcript and thumbnails, audio with its peaks and transcript, pdf, lottie) asks the host's loader first, and the loader answers `{ bytes }`, `{ objectUrl }` (a `blob:` URL, accepted only from the loader), `{ refused: reason }` or `{ useDefault: true }`. The loader is told each file's cap (`maxBytes`); byte caps apply to what it returns, one page holds at most 256 MiB of loader bytes, bytes never become an svg blob, and a blob a part makes from bytes is revoked when the part unmounts. An author-written `blob:` is still refused. An address form the loader claims (`media:`, `@path`) reaches only the loader, never the `urlPolicy` or a `src`. A part far from the screen does not ask (a printed or static page asks for every image); a video and an audio file are asked for on Play, and when the browser refuses to start it after the answer the part says "Ready: press play". The byte total is kept per document. Types `LoadMedia`, `MediaKind`, `MediaRequest` and `MediaResult` are exported from `durian-markdown` and `durian-markdown/react[/strict]`. Without `loadMedia` nothing changes. See ADOPT.md "The host media loader", SPEC.md section 8b and SECURITY.md.
- **Interactive parts in a frame the host serves.** `InteractivePart` takes `frameSrc`: the host serves the reference frame page (`interactiveFrame()` returns its HTML and the response CSP it must be sent with, including `sandbox allow-scripts` and `frame-ancestors 'self'`) from its own origin, and the part's content goes in by `postMessage` after the frame says it is ready. The parent page needs no `'unsafe-inline'` script and no Trusted Types policy. The frame stays `sandbox="allow-scripts"` without `allow-same-origin`; only a ready signal and a height are accepted, from that frame and the host's own origin; the 5 s and 10 minute limits, the stop on a second load and the code checks are unchanged. `InteractiveProps` types what `components.interactive` receives. See ADOPT.md, SPEC.md section 8a.2 and SECURITY.md (the response headers a host must send, exact frame paths, and what a frame can still do).
- **Zoomable maps under strict Trusted Types.** `durian-markdown/react/map-tiles` exports `tileProvider({ tiles, attribution })`: a base map of `<img>` tiles placed with DOM calls only (no HTML strings), following the map part's own pan and zoom. Every tile URL goes through the host's image `urlPolicy`; the attribution is required and drawn as text; there is no default tile server. At most 64 tiles are on the page and 8 requests open at once (a tile that left the view keeps its slot until its request ends); loads wait for the camera to rest 100 ms; a failed tile is retried once and then left blank; a tile that does not answer in 12 s (`TILE_TIMEOUT_MS`) counts as failed; a refused URL, or a view where every tile failed, shows the still picture with the reason. Options: `referrerPolicy`, `crossOrigin`, `timeoutMs`; a template without `{z}`, `{x}` and `{y}` is refused. See ADOPT.md and SECURITY.md (what a tile server learns).

### Docs

- SPEC.md section 7 describes the chart time axis the code draws (`x: { scale: time }`); ADOPT.md no longer names a stale latest release in its install lines; README.md states the MIT licence.

### Added: format 12 and `dh migrate` (SPEC.md 6.16, ENGINE.md)

- **Format 12.** A page whose front matter holds `format: 12` writes every ```` ```animation ```` block in the engine's own words: thing lines with a role, flags and `|` lines; relations with labels; `role name cN: words` for a block's own colours and colour key; `@step Title: caption` (`\:` is a colon of the words); step words (`show`, `hide`, `at`, `in`, `is`, `text`, `tone`, `dim`, `light`, `say`, `split`, `merge`, `drop`, `focus`, `zoom`, `lift`, `enter`, `leave`, `then`, `pace` ...). Pages without it read as before and draw through the same engine. SPEC.md 6.16 lists every word.
- **`dh migrate <file> [--write]`** (`bun run migrate`) rewrites a file to format 12 and prints the difference; it writes only with `--write`, exits 1 when the old reader refuses a block (naming the line) and 2 for wrong arguments. A migrated page compiles with the same states. It keeps a graph scene's colour key (the families become roles of the block, with their words), every step's whole caption, a line's label (written hidden in the setup and shown by its step), `then` between a relay's hops, a state word as `is`, head blocks above the lanes as `lanes-at: N`, and `columns`, `bars` and `units` as chart things.
- **A step's title leads its caption** in bold ("**Title.** caption"; no extra full stop after a title that ends in . ! ? : ; or …), and the step control names each step by its title (the slider's value text and tooltip; Back and Next name the step they go to). The LLM view keeps `Title: caption`.
- **`look=stage|classic`** on an animation fence now reaches the engine; the page dropped it, so a graph-engine block was always drawn classic and a format 12 block always in the stage look.
- **The adapters are named** (SPEC.md 6.16, ENGINE.md section 4): graph and free geometry, the lanes' replay of stage source (chips on a card, head blocks, step panels, stage charts), the items of a timeline, grid and sheet, and the time words still draw through the older code.

### Changed: a gone word is refused, and doccheck checks the layout (SPEC.md 6.16 and 9)

- **A gone word in a format 12 block is refused with its new spelling** (`add remove move swap push pop send join highlight spotlight tag state hush keep off fill dashed cross mark inside peak limit bars units counts calc chips grid rows map list cells`); so is a word of a layout the scene does not use (`unwrap` in a graph), naming the layout. An unowned word in an older block stays a warning. `set id k=v` and `set box: a => b` (the wrap layout's) both read.
- **`check()` warns about layout faults** in what the layouts drew, at 1000 and 390 px, with the step's line: words under 11 px on the screen, two lines crossing away from the thing they share, a thing a step does not move that sits elsewhere than in the step before, and words over words. It never refuses, runs in `check()` only, and says a finding once when the next step repeats it.
- **doccheck, the page's LLM view and translation texts read the engine** when it draws the block (a format 12 page always; others by the page's `engine` option).

### Changed: charts of every kind on the one engine (SPEC.md 7)

- **No chart library.** `chart.js` and `chartjs-chart-matrix` are no longer dependencies; every `chart` and every chart-kinds fence (histogram, boxplot, violin, funnel, waterfall, treemap, sunburst, calendar) is drawn as SVG with the page's tokens. The first load fetches no chart chunk (the 73 KB gzip "later" chunk of `react/chart` is gone). The old canvas `aria-label` is gone (the SVG has `role="img"` and the same label), and the candlestick `words:` option in another language is not read.
- **Every kind glides.** A slider, a dropdown, a toggle or a step that sets new numbers moves each bar, line, point, slice, radar corner, box, stage, block, arc and day to its new place. Reduced motion, static and print draw the end state.
- **One popover per mark** (hover, tap, focus); the arrow keys walk the marks, Esc closes; a series' key item is a button that hides or shows it; annotations are marks.
- **A calendar never scrolls sideways.** A year that does not fit wraps into strips of whole weeks, each with its weekday and month words; cells shrink to 15 px on a phone. Names under bars a little wider than their band sit on two staggered lines instead of being cut.
- **No hydration warning on a chart's table.**
- **A stage's bars draw in the chart system** as one bar chart whose bars, lines, tabs and arrows keep one key for the whole story, so a step glides them; `columns` is as tall as the most places any column holds in any step, so nothing moves between steps; an axis number and a unit that is a word have a space between them ("1500 dollars"). A wrapped category word on a horizontal bar chart has its lines 18 px apart.
- **A chart in a graph scene fits the stage:** as wide as the stage and as tall as its drawing (a dot plot, units, spans) or a chart's usual height, never a card's size.

### Changed: the composed stage and the worksheets on the one engine (SPEC.md 6.13)

- **Cards draw from the model.** The old stage gives only places and sizes; a card's title, lines, state, tone, pills, token chips, record keys, badges, lit border, crossed-out and dashed looks come from the model and the steps. A state word (`[+ open]`) is bold words at the card's top right in its tone; a tag is a chip on the strip above the card. A line's marks (`* ` `** ` `= ` `. ` `~ ` `> ` `(tone) `) give it its look.
- **A rows panel keeps its columns over the story:** every panel with the same head line gets the widest each column needs in any step, so a step that adds words to one column moves no column.
- **A timeline, a sheet, a wrap and a track are parts of the model.** A part shows, fades and is lit by the steps, so the camera frames what a step shows; a wrap's step notes are a strip under the last part that draws; a worksheet's outcome column sits right under the groups on a phone. Every refusal of the old blocks is reported once, with its line.
- **Data structures.** A cell keeps its own tone and dim (`tone a.3 good`); a token or a pointer may sit at a cell (`i at a.2`); a raised scene's array, list, stack and queue are as big as the data layout draws them, with their lines leaving at that border.
- **A step's `beside`** (a card and its counted squares) reaches the grid layout. A counted unit that remains is a lighter square; a time block inside a lanes scene keeps the stage's flat paints; a struck word has its own red line; an inset's range reads `Close-up (24–36)`, not `24..36`; a plot's line runs through no point label.

### Fixed: the one engine's drawing (SPEC.md 6.8, 6.9, 6.12)

- **Words on a line** sit by their own line and cover no card's title or tag, no other chip and none of the stage's words. Two lines that say the same words keep a label each (they were joined into one). A line a pair and its reverse share is drawn once. A finished send's dot is left out when it would sit on words.
- **A box's words never break badly** (two characters alone, a file's extension alone), and a graph scene's boxes share one title size.
- **A format 12 graph scene sits where its old form sat** at 1280 and at 390 (rows of groups, the phone's form, the slots the lines take); a page with more than 8 roles raises its scenes too, naming only the roles each uses.
- **A small graph scene fills its stage** on a wide screen (up to 1.5 times natural size, one frame for every step that shows all things), not a strip in a big box.
- **A scene wider than a phone shrinks to fit** only when every step fits, in one frame for the whole story; a view that cuts only a thing's outer border (6 px or less a side) shades no edge; a step's smallest words count a line's words and speech.
- **A step's glide never starts from a point:** a step asked for before the stage measured its width glides from the view on screen, or from the step's own frame (the stage used to grow from nothing at 390 px).
- **A graph scene's members never cover each other:** a member drawn larger than the old scene's box (a data structure sized by its cells) pushes the members after it in its row, or below it in its column, by what it grew, and its group grows to hold them; lines end at the drawn boxes. Data structures side by side in one group are ranked, and on a phone a row wider than the stage is a column.
- **A lit box in the grid is drawn lit** (a bin taking items, a matrix cell): the stage's thick border and shadow; the class it had was not styled.
- **The colour key shows each role's lines as well as its boxes** (a short stroke in the line colour beside the soft fill with its 2 px edge), in an engine stage's key and a composed stage's own; in light, the yellow role's lines are a dark amber-grey, so a key of the fill alone read yellow beside lines that are not.
- **A send whose words become an item draws them once** (`send "seg 1" app -> buf as s1`).
- **A scene inside a scene** draws from its own plan: a step inside it moves only its things, each scene keeps its own size and is frozen while the story is elsewhere, the leave step frames where the story left off, and doccheck reads each step against the scene it is in. Its LLM view names the scenes and indents their steps.
- **The phone's foot is one row** (560 px and under): back, play, speed, the step count, next; the stage's colour key shows each role's line colour beside its box swatch.
- **3D words sit still.** A label (a line's words, a packet's chip, a token's chip, speech) picks its place once per step when the camera has arrived and keeps it, a layer's name keeps its row while the step plays, layers together show the top layer's words and what the step touches (a name with no clear spot is left out, layer names stay), the Speed control sets the 3D move (760 ms divided by the speed), and a camera held while a step plays reads where the things will rest. A chip that lies on a word that settled after it was placed is picked afresh once the step is over, a layer's name stays on its own row with layers together, and the rows are held 6 px in from the stage's bottom (three tokens' pills no longer stack at 390 px).
### Fixed: a long page of animations works on a phone in far less time (hydrate)

- The browser no longer lays out or hydrates the server's plans of a stage (one per screen width and one for print: 15 in all). They sit in a Suspense boundary that stays as the server drew it until the stage has measured its width and drawn its own one plan in their place; nothing flashes, and print and a page with no script are as before. A stage with no width when it first measures (hidden) draws the server's plans itself, as before. On the 87-stage sample page at 390 px, 4x CPU slowdown and fast 3G, every stage now works after 187 s instead of 314 s (long tasks 97 s instead of 195 s, the longest 11 s instead of 38 s).
- The server draws a stage of the one engine at 6 screen widths and print, not 14 and print: the widths the stage picks for itself on a 320, 375, 390 and 414 to 430 px phone, a 768 px tablet and a desktop page (286, 341, 356, 380, 730 and 1178; `ENG_SSR_W` in render/svg.tsx, shown by engine.css with `data-ew`). On those screens the server's drawing is the one the stage keeps; between them the nearest narrower one shows until the stage has drawn its own. The 87-stage sample page is 12 MB of HTML instead of 19 MB.
- The server draws a stage's camera buttons (zoom out, zoom in, show everything) too, off until the stage has its own plan: the stage's bar no longer grows a row when it hydrates, so the drawing stays where it was (at 390 px, 85 of the 87 stages move 0 px; they moved 32 to 36 px).
- A part off the screen keeps its CSS animations still (a weather icon's rain, a terminal's cursor, a map's flowing arc): each running one made the browser work out the page's styles and layout again every frame. They are paused while their figure is more than 300 px off the screen and played again when it comes back (Web Animations; the markup is not touched). A 3D stage's frame loop stops while it is off the screen (it drew nothing there) and starts again when it comes back. On the 87-stage sample page at 390 px and 4x CPU slowdown, an idle page draws 60 frames a second instead of about 25, with no layout at all instead of one every frame.
- Before a stage has its plan (the server, a page with no script) it draws both hints, and the CSS shows the phone's short one where the plan will be a phone plan: the hint line no longer changes length when the stage hydrates.

### Fixed: the one engine's LLM view says what the old one said (llm3)

- The LLM view of an animation the one engine draws had lost the facts only a layout holds: a nested packet's fields (a `nest:` beside lanes), a step's card, rows and chips panels, a bar or column block's axis, values, peak and limit, a lanes key, crossed-out and dashed cards, badges, and the "not shown: about N things on the stage" cap note (the rough things cap now holds before the engine compiles too). Each layout adds its own lines through `LayoutPlugin.llm`; a `Step k: ` line now sits under step k's caption, other lines with the setup. The core's lines also say a tone's meaning (`turns bad (in trouble)`, `tone cleared, back to normal`), a send on a dashed line, a group, a pointer at a cell and what a lit cell holds, a tree node's place, a map's buckets, a band's place over the lanes, and a family only lines use.

### Fixed: the 3D camera frames each step's things whole (owner point 2)

- A framed shot is whole with its words: the fit gives each labelled thing's label room (half its width each side, a line above), so a box and its name are no longer cut at the stage's edge, most on a phone.
- A close-up no longer fills the stage: `camera <ids> close` fills 78% of it (was 96%), a plain framed look 70% (was 84%); the whole view fills 90%.
- A step that sends something frames the packet's two ends with the thing the author framed, so its line is whole (format 67, steps 3 to 5).
- A focused layer's plane is seen from at least 0.55 rad up: a `tilt=low` kept from an earlier step drew it edge on (format 70, step 6).
- Zooming out all the way is the whole stage on a phone too (format 65, step 8).
- What the step touches is checked in the shot the stage will draw (after the camera is kept above the planes) and pulled back or slid until it is whole.
- A stack of five layers or more on a wide stage is pulled in and seen from higher up, the floor is the room the things take, an auto close-up keeps its distance from the whole view, and on a phone the least scale is 9.5 px (from the framing work of the labels lane).

### Fixed: the motion sweep (owner point 28)

- **Zoom in, then Next.** The step's camera glide starts from the view on screen; it used to jump back to the story's frame and glide from there.
- **2D zoom limit.** Zooming in again and again stopped at 4x of the view the reader already had (16x, 64x, ...); it stops at 4x the stage's natural size.
- **3D zoom.** The + button and key zoomed the 3D stage out; they zoom in. A step the reader asks for returns the 3D camera to the story, as the old stage did.
- **Riding headings.** A container's heading that rides with the view is blended between the views a step starts and ends in, so it no longer flies across and back inside one step.
- **Hydration.** The stage's drawn numbers are rounded to 0.01, so the server's markup and the browser's agree (React warned "Prop cx did not match" on four fixtures).
- `scripts/sweep.ts` (with `sweep-film.ts`, `sweep-sum.ts`, `sweep-report.ts`, `sweep-build.ts`) plays every step of every animation fence in a browser, samples every frame and reports shaking words, a jumping camera, the starting view and zoom-in breakage.

### Changed: the one engine is the default

- **Every animation is drawn by the one engine** unless the host passes `engine: "old"` (to `parse()`, `check()` and `<DhDocument engine>`), while the old engines exist. `"auto"` still falls back to the old engines for a block the engine cannot draw.
- **A block the engine refuses shows the engine's refusal**, with its line (`line 7: ...`), in an error box. It is no longer drawn by the old engine instead. The page's LLM view, translation texts and doccheck read the same engine.
- **Sizes**: ADOPT.md section 6 is measured again; the charts no longer load a chart library, and SPEC.md and ADOPT.md no longer name one.
- Three 3D fixtures (64, 67, 68 in `fixtures/format`) carry an `:::llm` block: the engine's own LLM view of them is over the 400-token limit doccheck sets.

### Changed: one 2D stage draws every animation (src/engine/render)

- **One renderer.** Graph and composed-stage animations are drawn by one SVG stage from the engine's plan: things glide by
  key between steps (positions only, nothing is laid out again mid-glide), a send is a dot along its line with its words
  in a chip of its colour, a lost send is crossed out and fades, a stream flows, speech sits on a free side of its thing.
  Reduced motion shows each step's end at once. The server draws step 1 whole.
- **The camera.** A scene that fits the stage is shown whole at its natural size. A wider one (a phone) is shrunk to
  fit, down to the size where its smallest words are 11 px, when every step fits that way (one frame for the whole story,
  no zoom between steps); else it is a window at natural size on what the step touches, with shaded edges where the
  scene goes on, and it moves only when the step needs it. Words are never drawn under 11 px. The reader can drag, pinch, Ctrl+wheel, use + / - / 0 / Esc, "Show everything"
  and "Back to the story". A scene inside a scene is drawn from its own plan, with an "Inside · <name>" chip.
- **Lines.** Fanned ports, right angles, around things and container headings, clear of lines already drawn; a pair both
  ways between two things runs as two parallel lines. A line's words sit beside it in a chip, clear of words and things.
- **Words.** Captions, notes and speech draw `code`, **bold** and *italic*. A path too long for a line breaks after a "/",
  never inside a file name. A cut title keeps its whole words as a tip. Tokens at one thing sit side by side.
- **Width.** A graph-engine page (look classic) keeps the article's width; the composed stage still goes full width.

### Added: a raw view on every data explorer, and TOML explore (SPEC.md, explore)

- **Rich | Raw.** The JSON, YAML, TOML and CSV explorers have a two-button switch in their header. Raw is the source as plain read-only text with line numbers: no search, no query box. JSON is pretty-printed with 2 spaces; YAML, TOML and CSV are as written. Rich stays the default and is unchanged. Works at 390 px (the lines scroll sideways).
- **`toml explore` works.** A small built-in TOML reader (tables, arrays of tables, dotted and quoted keys, strings, numbers, booleans, arrays, inline tables; dates kept as text) replaces the old refusal. A plain `toml` fence without `explore` stays ordinary code.

### Changed: the http view is shorter, editable and copies the curl you edited (SPEC.md, http)

- **Sections.** The request's headers and body, the response's headers and body, and a new *curl* section each open and close. A short one starts open (up to 6 headers, a body of up to 10 rows), a long one closed. The old "N more headers" fold is gone; a section shows all its headers.
- **Edit in place.** A query parameter's value and a request header's value are text fields. The address and the curl follow what you type; **Reset edits** restores the author's request. Nothing is sent.
- **Copy as curl is right for the edited request**, and now also: `-g` for an address with `[ ] { }`, `--head` for HEAD, `-X GET` for a GET with a body, `Name;` for an empty header, `--request-target '*'` for `OPTIONS *`, `--http1.0` and `--http2`.

### Added: a key under every log (SPEC.md, log)

- Readers did not know what the highlights meant. A **Key** under the lines now names what is drawn, and only what occurs in that log: each level that has a line (the coloured level word and what it means), each author `@highlight` (its colour edge and its reason), the mark on words the search matched, and the ×N chip when repeats are folded. A static log has the key too, without the search mark.

### Changed: the editor sample is a whole made-up project (fixtures/format/42-editor.dh.md)

- The sample was two files of three lines. It is now `pantry`, a made-up command line tool: 14 files in folders up to four levels deep (`src/cli/commands/`, `src/core/`, `src/util/`, `test/`), four of them 60 to 121 lines, and eleven edits in six folders that add a best-before day from the data type to the tests and the README. Code lines are at most 58 characters, so the file reads on a phone. Its LLM view is a short `:::llm` summary. test/editor-sample.test.ts keeps it that big and checks that every edit applies exactly.

### Fixed: a big editor keeps its panes inside their box (src/ui/parts.css)

- An editor whose file tree or file was taller than its box (14 files, a 120-line file) grew its grid row past the box, so the step bar was drawn over the tree and the code on a desktop. The row is now fixed to the box: the tree and the file scroll inside it, and the step bar stays below.

### Changed: a chart with controls glides between states (SPEC.md, chart)

- Moving a slider, a choice, a toggle or a step redrew the whole chart. When the kind and the series are the same, the new numbers now go into the datasets the chart already has, so bars, points, lines, pie slices and radar corners slide from where they were (0.35 s). Reduced motion still jumps. A chart whose kind or series changed is drawn afresh, as before.
- New samples: `fixtures/format/82-chart-pie-radar-controls.dh.md` (a pie and a radar, each with a slider and a choice; made-up numbers).

### Changed: the funnel is drawn as a designed chart (SPEC.md, chart-kinds)

- Centred tapered bands (at most 760 px wide) with an even gap, the name and count inside each band when they fit and beside it (name over count) when not, the share of the first stage on a wide chart, and the drop between stages as a quiet `−82%` in the gap. The colour steps from strong to light down the funnel and uses the page's tokens only; it works at 390 px.
- A share is written with at most one decimal and no trailing zero (`18%`, not `18.0%`) in the funnel's cards and in the numbers table and LLM view of the chart kinds.

### Changed: compact value axes on a phone (SPEC.md, chart and chart-kinds)

- Under 480 px a plain number on a value axis is written 1k, 1.5k, 2M (Chart.js charts: bar, line, area, scatter, bubble, candlestick, the second axis, a log axis, radar and polar rings, a declared `format: number`; chart kinds: histogram counts and values, box plot, violin, waterfall), and the room kept at the left of the plot shrinks to match. Money, percent, bytes and times keep their words; tooltips and tables keep the whole number; a wide chart is unchanged.
- New sample: `fixtures/format/83-chart-large-numbers-on-a-phone.dh.md`.
Fixes from the owner's look at the showcase page (the parts lane).

### Fixed: audio can be skipped ahead (SPEC.md, audio; example server)

- **The example server did not answer byte-range requests** (it sent the whole file, `200`, with no `Accept-Ranges`, as `application/octet-stream`). Browsers seek in audio and video by asking for a range; Safari on an iPhone cannot seek at all without a `206`. `example/serve.ts` now answers `Range` (`206` with `Content-Range`, `416` past the end), says `Accept-Ranges: bytes` and names audio, video, image, PDF and caption types. A host serving the file must do the same (SPEC audio, Seeking).
- **A touch that turned into a page scroll froze the wave.** The finger started on the wave, the page took it (a pointer cancel) and the part never left its dragging state: the wave stopped following the sound until the next tap. A cancelled drag now puts the wave back on the sound (`useDrag` takes an optional cancel callback; video is unchanged).
- **A jump that did not land is said.** When the sound lands over 1.5 s from where a click or a skip asked (a server with no ranges, a file not loaded yet), the wave goes back to where the sound is and a line under the player says the server must answer byte-range requests. Before, the wave jumped and silently went back.
- Click and drag on the wave, the skip buttons, the arrow keys and a finger drag are pinned in a real browser at 1280 and 390 px (`test/audio-seek.test.tsx`); the server's ranges in `test/serve-range.test.ts`.
### Fixed: the swipe hint sat on top of the drawing (animation, class, state, ER)

- The line under a stage that scrolls sideways ("↔ Swipe to see all of it") carries the class `.table-more`, which takes a line out of the flow (a table's line is placed by script under its table). Nothing placed this one, so on a phone it lay over the top of the drawing and covered words ("Customer account profile" in an ER at 390 px). It is now back in the flow, under the stage. The sequence, wardley and grid lines were already plain in-flow lines; a table's line is placed under its table by script and was never over it. CSS only (`parts.css`); the animation engine is untouched.

### Fixed: sankey on a phone drew the wrong shape first (SPEC.md, sankey)

- The server's first drawing was always the wide one (726 px), so on a 390 px phone the reader saw a drawing wider than its card until the page's script reached it. Measured at 390 px with the CPU 4 times slower: on the Sankey example page the first drawing that fit the card came at about 510 ms (the wide one was on screen from about 180 ms); on a page with many parts, at 8.8 to 10.1 s (wide one from 1.3 s). The server now writes a wide and a phone-width drawing and the style shows the one that fits the card, so the first paint is already the right one: 165 to 178 ms on the example page, 1.38 s on the many-parts page (when the page first paints it). Layout itself was never the cost (1 to 3 ms for 20 nodes, 3 ms for 40 nodes and 70 flows); a step click (about 25 ms), a tap (about 30 ms) and a resize (about 30 ms) at 4x are unchanged.

### Fixed: timeline has no coloured edge on its cards (SPEC.md, timeline)

- The thick coloured bar down the left of each event card is gone. The line (now running from dot to dot, a little stronger in dark) and the colour dots carry the structure; dates stay right-aligned and readable, down and across.

### Fixed: fishbone on a phone (SPEC.md, fishbone)

- Under 600 px the bones were thin, slanted and close to the spine, and the words sat in two squeezed columns. The phone shape is now one column: the spine down the left edge, each category a thick bone out to its name, its causes listed under the name on a rail of the category's colour, every word level and left to right, the effect at the bottom. Pinned at 390 and 360 px. The wide shape is unchanged.

### Fixed: charts (showcase review)

- **A chart with a dropdown or toggle draws each view on its own scale.** The value scale stays still while a slider moves, over the slider positions that keep the same categories; "per call" bars of 0 to 6 were drawn on the 0 to 250 axis of "running total" at 20 questions.
- **Funnel.** One continuous shape: each band narrows to the next stage's width, and a stage's width is the square root of its share, so a stage of 2.8% is a readable band, not a 10 px sliver. The share of the first stage shows on a phone when it fits.
- **Pie and doughnut shares add up to 100%** (largest remainder), in the key, in the slices and in the LLM text.
- **Radar ring numbers** sit between the first two spokes, over the outlines; on the first spoke they hid under the data points.
- **A chart of lines only fits its value axis to its numbers** (no steps or controls): loans of 760 to 1,000 no longer sit in the top quarter of a 0 to 1,000 axis. Bars, areas, stacks and charts that move still start at 0.
- **Event and range tags of a time chart** sit in their own band above the plot; they covered the peak.
- **An area's key swatch** is its faint fill inside its line, as the area is drawn (it was the line colour alone).
- **A bubble chart has a size key**: a small and a large circle with the smallest and largest size (`Size: 60 to 900`).
- **A log axis** no longer adds an empty decade below data that starts on a power of ten (points from 1 drew an axis from 0.1).
- **A funnel stage name** in a full-width band goes over its count instead of being cut ("Visited the si…" at 390 px).
- **Names under a waterfall or box plot** stay inside the chart: a staggered last name slides in from the edge ("Novembe" at 390 px).
- **Halos round chart words now show**: sunburst names and radar and polar ring numbers have an outline of the page colour (a general `.chart-svg text { stroke: none }` rule hid it), so they read on light rings and wedges in dark mode.
- **Chart kinds.** A waterfall whose totals stay high starts its axis under its lowest total (start and total bars carry a break mark) and keeps every step value; a histogram keeps its round x ticks (50, 100, 150 ms, not one); duration axes step on round units of time and write short ticks, and a millisecond axis on a phone names its unit in the title; a box plot's axis starts a little under its smallest value; a sunburst shares its rings by the levels the tree really has and is as tall as it is wide; a calendar's squares grow in a wide card and the grid is centred.

## 0.7.0

<!-- rename:changelog-sub:begin -->
### Changed

- **The package is now `durian-markdown`** (display name DurianMarkdown; the repository is renamed to match). Change the name in
  `package.json` and in every import path (`durian-hypermedia/react` becomes `durian-markdown/react`); nothing after the name changes. See
  "Moving from durian-hypermedia" in ADOPT.md.
<!-- rename:changelog-sub:end -->

0.7.0 is the five release candidates listed below made final; they hold every detail. One more thing comes with 0.7.0
itself:

- **The format number is now 11** (`FORMAT_VERSION`, `doc.format`, SPEC.md): the additions marked "format version 11"
  in the release candidates and in SPEC.md are the format 11 additions.

In short, the release candidates bring:

- **Added:** one folder per part, each with its own sample and browser check, and new parts in that shape: the
  composed stage, the graph, state, class and ER diagrams, maps and calendars, stat tiles, HTTP, diff, weather, maths
  and citations; references to parts the host keeps; an inline sparkline and a glossary; a Node-only entry that checks
  the local files media parts name.
- **Changed:** the graph engine's animation is calm (one focus per step, one held view between zooms, nothing moves
  that takes no part in a step); the eight role colours are measured for contrast in light and dark; new pinned
  dependencies: lottie-web, pdfjs-dist, chartjs-chart-matrix, cytoscape, KaTeX and jsdiff.
- **Removed (breaking):** the `mermaid` part. A mermaid block is a plain code block, and `check()` names the part to
  use instead.
- **Fixed:** words stay whole and readable on phones and tablets (stage text at least 11 px, chart labels that never
  overlap, rows and tables that fit or say to swipe); parts keep their room while a page loads, and print draws every
  part; budgets and caps cover parts, references and media reads.

## 0.7.0-rc.5

The fifth release candidate of 0.7.0. The format number stays 10.

### Fixed: sankey labels on a phone and its dark bands (SPEC.md, sankey)

- On a phone "Cache lookup" sat over the Response assembly node and "Response assembly" was pushed below it: labels named the wrong nodes. A label that cannot sit right over its node is now tied to it by a thin dashed line, and no line crosses another label.
- In the dark theme the bands of a yellow family read as a muddy olive. The dark bands are drawn at 0.62 (were 0.42), so they read gold. (A family has different colours in the light and dark themes by the palette's design; that is not changed here.)

### Fixed

- The example self-hosts KaTeX WOFF2 faces and their OFL notice, so MathML roots and exponents use the intended face at phone widths. Host setup is documented; the published package still bundles no fonts.

- The example build serves the gallery, comparison images, Lottie, PDF and video sample files alongside audio, so those samples load from the same origin.

### Fixed: sunburst words on a phone (SPEC.md, chart-kinds)

- Ring names were cut on a phone ("Produc", "latform": the end of the word lay behind the centre or the next arc). A name is now laid along the ring, else along the arc, else cut with an ellipsis, else left out; whatever is drawn lies wholly on its own arc. `scripts/label-check.ts` checks that.

### Fixed: the Venn legend at every width (venn)

- The Venn legend flows under the drawing at every width, so no membership is cut off.

### Fixed: the graph's first sample names every node on a laptop and on a phone (SPEC.md, graph)

- **The first sample is a graph a reader can take in** (the rc.3 and rc.4 reviews: a 40-node tangle, then 8 px
  names on a laptop and 11 of 16 names missing on a phone): it is 14 nodes in 4 groups and 17 edges, every node
  named, one line crossing, narrow enough that on a laptop the canvas draws every name at 13 px (it was 8), and
  its LLM view is the graph itself, with no `:::llm`. The graph is framed in the room left of the zoom buttons
  (a 56 px margin at the right edge, on fit and on focus), so no name sits under a button.
- **A graph that would draw its names too small starts with its groups folded** (SPEC.md, graph): the limit
  was a third of its size, which suits touching a node but not reading one; it is now 0.65 of its size (13 px
  names at 8.5 px or more), counted in the room left of the zoom buttons. On a 390 px phone the first sample
  opens as four named group pills (with a count each) and its two libraries, at 12 px or more, and the reader
  opens the groups; on a laptop it opens whole.
- **The graph's box is as tall as its first view needs** (the rc.4 review: a small graph in a tall, mostly empty
  frame): the part works the height out from the sample (the whole graph at full size on a wide box, the folded
  pills on one under 480 px) and writes it into the page, so it does not move when the graph loads; the box
  never grows past its size's height (`size=s|m|l`) nor goes under 260 px. The first sample's empty height in the
  box went from 142 to 90 px at 1280 and from 174 to 90 px at 390. A force layout is placed in the browser, so it
  keeps its size's height.

### Fixed: kube-proxy lights conntrack when it writes the rewrite down (fixture 66)

- The step that said "conntrack writes the rewrite down" lit only the rules box; conntrack was lit only on the way back. The rule's rewrite and conntrack's note are now two steps, each lighting the thing it names (23 steps).

### Fixed: the router's segments have names (Format, 3D: a message through a router, in segments)

- A step about no token (a zoom, a lit table row) muted every token's name, and so did a step whose last line named a token that had left (drop msg.4): segments 1 to 4 were nameless on steps 3 to 5. Such a step now keeps every token's name.
- A token the step is not about keeps its number in its pill, in 2D and 3D (seg 3 shows 3), so the story's 'segment 3 waits its turn' can be followed; before, it was an empty capsule.
- While a step plays in 3D, the things its caption names keep their names next to who takes part: 'the routing table says host B is behind port 2' names the routing table and port 2 in the close-up.

### Fixed: a row of things wider than a phone runs on in rows (SPEC.md 6.14)

- **Eight colours on a phone shows step 2's subject** (the rc.4 review, MUST 4: the region's five things side by side
  were 590 units wide, so on a phone web, the cache and the region were cut on both sides and the worker, the step's
  subject, was below the edge). In the narrow layout a container's row of things wider than a 294 px stage (less the
  scene's margins) now runs on in rows, in reading order, each centred under the one before; a data structure's cells
  keep their row, and a row the phone turned from a column keeps its row (its words wrap instead). The region is now
  248 units wide, and on a 390, 360 and 321 px stage every step shows the whole scene, the worker with it. On a phone
  only that fixture changes, and between 448 and 640 px layout widths too; at 1280 nothing changes. Left: on a 294 px
  stage (a page's column on a 360 px phone) the scene is taller than the stage's least aspect allows, and the worker
  is below the edge.

- **Eight colours' step 2 lights the worker** (the same review item, on a short phone): on a 320 x 568 phone the
  stage is held to 82% of the window (466 px), shorter than the whole scene at the least word size, and step 2, which
  touched nothing, framed the top of the scene with the worker below the edge. The step is about the worker reading
  its queue, so it now lights it (`highlight k1`), and the camera keeps it in view; there the reader at the top is
  above the edge instead, on both steps (one held view). On a 360 x 640 phone and up both steps show the whole scene.

- **The array, map and tree shows its whole-scene steps on a phone** (the rc.5 re-check: at 390 px step 1, "the
  service keeps three structures in memory", showed two, and the last step, "answered from memory, not the
  database", had the database below the edge). The three structures side by side were 563 units wide at the least
  word size. In the narrow layout a row of data structures, which the story reads one at a time, now runs on in rows
  that fit a 360 px phone (no line runs between them, so the rows keep the plain gap), and the phone takes the narrow
  layout where, cutting as many steps' subjects as the phone layout, it shows more of the steps about the whole scene
  whole. The sample is trimmed to fit a 360 px phone, its words true of the drawing: three ids (index 2 is 34), a
  tree of three (find 50), Ana's words to her right, and the tree before the map (on a laptop: array, tree, map). On
  a 390 x 844 and a 360 x 780 phone its first and last steps show Ana, the three structures and the database whole.
  Over every fixture only this one changes its phone layout. Left: on a 320 x 568 phone the scene is still taller
  than the stage at the least word size.

### Fixed: the layers example's section 6 routing tables are step tables

- Routing tables T3 and T4 are step tables (prefix | learned from | next hop | out) with the chosen row lit, as in
  sections 5 and 8, not card lines of prose; routers A and B no longer hold room for them from step 1.

### Fixed: stage text on tablets (SPEC.md, stage)

- Stage text stays at least 11 px at tablet viewports from 768 to 1024 px.

### Fixed: on a phone, the step scroll keeps a step's lit fields and its table's chosen row on one screen where it can

- After a step the reader asks for, the chosen row of the step's own table counts as lit, and when the lit items do
  not fit one screen the page scrolls to the screenful that holds the most of them.

## 0.7.0-rc.4

The fourth release candidate of 0.7.0. The format number stays 10.

### Fixed: the choropleth's first view and sample (SPEC.md, map)

- The "Daily flow" sample coloured Germany, France and California, so the first view framed the whole Atlantic: Germany and France were squeezed against the right edge under the zoom buttons and the arc was tiny. The sample now shows Germany and France (the arc fills the view) and a second map shows western US states.
- The first view of a map of regions or arcs keeps 52 px at the right clear of the coloured places, where the zoom buttons sit.

### Fixed: the weather sample and the hourly frame (SPEC.md, weather)

- The Sydney sample forecast said sleet and an ice warning in November, which is spring there: a wrong fact. It is now an example spring forecast (rain, "Showers later"), and the samples are introduced as examples, not current conditions.
- The hourly view drew its columns at a fixed width and left a third of a wide frame empty. The hours now share the frame (the line and the rain bars stretch with them); a still forecast wraps whole day cards instead of swiping.

### Fixed: clean example printing and captions kept with drawings

- The example's style controls, navigation breadcrumb and Source/LLM inspection panels stay on screen only. Printed part figures avoid internal page breaks, keeping a scene's caption with its drawing whenever the figure fits on one sheet.

### Fixed: readable file-type badges

- The shared file-type badge in file trees, marked trees and the editor now draws its letters at 11 px in a 20 px box. The two-letter file type stays readable and inside its badge on phones and larger screens.

### Fixed: the story camera on a phone (SPEC.md 6.14)

- **A row of containers stacks on a phone** (SPEC.md 6.14; the rc.3 review: pods, nodes and a service at 390, node 3
  cut at every step): the narrow layout turned the scene's own row into a column but kept every row inside it, so a
  cluster's three nodes side by side were wider than a phone at the least word size. A row whose children are all
  containers (not linked to each other, and not a stage the story runs into and on out of) now stacks into a column
  there, and so do those containers' own rows of things; what links into the
  column from outside (the service) stands beside it, so its lines reach each node from the side and none runs down
  through the nodes above. A 3D scene keeps its rows. On a phone only the two fixtures with that cluster change; on a
  laptop nothing changes at 1280, and between 448 and 640 px layout widths the same two take the stacked layout where
  the wide one was cut.

- **A container's heading rides with the view** (SPEC.md 6.14; the rc.3 review: on a phone a close view inside the
  hash table, eight colours' region, the orders service cut their headings at the top): the heading is drawn just
  inside the view's edge, inside its container, off every word and thing. In a browser, the fixtures with steps on a
  390 px phone: steps whose view cuts a thing, a heading or a container that would fit 25 to 21, steps with a cut
  heading 15 to 6 (360 px: 23 to 19, 17 to 11); the hash table and eight colours have none. Left: the cluster of
  three nodes (a row of containers stacks on a phone), and in the array, map and tree two whole-view steps at 390 px
  (the price index at the right edge); its close-ups crop only their neighbours, by design.

- **The camera leaves a box out whole rather than cut it** (SPEC.md 6.14; the rc.3 review: the array, map and tree at
  390 px, its whole view cut the price index at the right edge): where a container sits just inside the stage's edge
  with its far side past it, and the scene's margin held the view back from leaving it out, the view may now slide up
  to 12 px past that margin, only when that cuts fewer. On a phone a few views move by a few pixels (and two phone
  stages are a little shorter, where that slide now does what a taller stage did); at 1280 no view changes.

- **A row a phone turns from a column fits a page's column** (SPEC.md 6.14; the rc.4 review: one question becomes
  three in a page's column at 390 px, its third branch cut at every step): on a phone a column whose things link
  outside it turns into a row, so their lines leave side by side, and three branch catalogues side by side were 342
  units wide: whole on a stage as wide as the phone, cut on a narrower one. Their words now wrap tighter, never inside
  a word, so the row fits a 294 px stage (a 360 px window's page column), where the scene's other things then fit too
  (elsewhere tighter words would only move the camera). On a phone two fixtures change (one question becomes three:
  342 to 249 units wide; streams, meters and colours), and the same two between 448 and 640 px layout widths; at 1280
  nothing changes. In a browser on a 321 and a 294 px stage both are whole at every step (one question becomes three
  was cut at every step).

### Fixed: a [bad] time cell never draws an X over or above its words (SPEC.md)

- A worded `[bad]` cell draws its corner cross only beside its words (30 px or more of room) or in a cell without
  words; on a phone's narrow cell it is its thick border alone, as on the wide stage.

### Fixed: a line between side-by-side cards never runs through the card between them (SPEC.md)

- In the narrow form, two cards side by side in one row with a card between them are joined over the row (else under
  it), 14 to 30 px clear of every card, never straight through the card between or its pills.
- One line "a, b -> c: words" shares one label; where the first card's line hops over the row, the label sits on
  that hop, the line it names.

### Fixed: a card line is measured as Poppins draws it and never runs past its card's border (SPEC.md)

- The stage now has the browser widths of its font (per character, weight and stage size, the larger of the hinted
  and the font's own widths). A card line whose drawn width would reach its border breaks again; other lines, sizes
  and layout choices keep their place. Hosts must map the stage font to Poppins.

### Fixed: the graph's first sample reads at a glance (SPEC.md, graph)

- **The first sample is a graph a reader can take in** (the rc.3 review: a 40-node tangle, many unnamed pills,
  crossing lines, a name under the zoom buttons): it is now 16 nodes in 4 groups and 23 edges, every node
  named, 7 line crossings (it was 80 edges), and its LLM view is the graph itself, with no `:::llm`. The graph
  is also framed in the room left of the zoom buttons (a 56 px margin at the right edge, on fit, focus and
  zoom to a group), so no name sits under a button.

### Fixed: sankey colours and sample words (SPEC.md, sankey)

- A node with no colour word now skips the family colours that other nodes of the same sankey were given by word: on the parts page `auth` and `Redis` both drew in `c2` (and `handler` and `Postgres` in `c3`). Nothing changes when no node is given a colour word.
- The sample's first step said "the big three" over four targets; it now reads "The money in and where it goes". A test checks that a step caption that counts (two to six) counts the targets its flows add.

### Fixed: trace length words stay clear of event diamonds and inside the plot (SPEC.md, trace)

- On the parts page the event diamond of `UPDATE stock` sat on top of its `109 ms`, and `20 ms` after the last bar ran past the plot's edge and was cut. A span's length word now takes the first of four places (inside left, inside right, after the bar, before the bar) that is inside the plot and clear of every diamond of its row.
- `bun scripts/label-check.ts` now counts a trace's event diamonds as things a word must not cover.

### Fixed: the trace waterfall fits its box, no sideways scroll (SPEC.md, trace)

- The waterfall was drawn for a width guessed from the stage and, on a phone, never narrower than 570 px, so inside a narrow box it was a sideways scroller and the bars started off to the right until swiped. It is now as wide as its measured box at every width; on a phone the name sits on a line above each bar and the bars use the whole width.
- New `bun scripts/fit-check.ts --part <name> [--widths 1280,390,360] [--column N] [<page>]`: draws a part's page in a browser and fails when anything inside the part scrolls sideways or a drawing is wider than the part.

### Fixed: calendar week titles stay whole

- Short and overlapping appointments wrap their complete titles at readable sizes; all-day titles wrap too. Label height participates in overlap placement. An appointment crossing the opening hour, including one converted from another time zone, opens whole instead of as a clipped sliver.

## 0.7.0-rc.3

The third release candidate of 0.7.0. The format number stays 10.

### Fixed: chart labels never overlap, at any width (SPEC.md, chart-kinds)

- A waterfall at 390 px drew the values over its bars on top of each other (`−€9.1K` over `−€2.3K`, `€85.1K` over `+€4.8K`), and tilted names under the bars could touch. The words are now measured: names stay level when they all fit, else upright and thinned; a value over a bar is drawn only where it has room (totals first); a histogram keeps only the number ticks that clear each other. Every name and value stays in the card and the LLM view.
- New `bun scripts/label-check.ts [--widths 390,360] <page>...`: draws pages in a browser and fails when any two words of a chart (svg text, calendar months, Chart.js canvas text) overlap.

### Added: layer 1 as a signal; no cut words in stage cards (SPEC.md)

- **A plain plot line.** `plot: a..b | unit | line` draws a role's points as one line, a signal: no dots, words only on
  labelled points, a grid line at every level of a few whole-number levels, labels kept off the line; the LLM view says
  the line as runs of one value. The layers example draws layer 1 three ways under its signal scene: copper's voltage
  levels on pair A, fibre's light for two 8b/10b codes, radio's phase for QPSK.
- **No clamp drops a fact.** A card line broken again by its drawn width takes the lines it needs instead of cutting a
  word; a grid card's lines and a card's second line (up to 8 lines) are no longer cut with "…" off a phone.
- **Labels and table cells keep every word.** A connector's label with no clear place by its line takes the nearest
  place that covers no words; a plain table's cell takes the lines it needs and a column is at least its longest word.
- **The phone footer.** On a phone a stage's step buttons and caption stay at the foot of the screen while a tall stage
  scrolls under them; the stage keeps its height. After a step the reader asks for (not Play's own), the page scrolls the step's lit items above it, never within 800 ms of the reader moving the page.

### Changed: the graph engine's animation is calm (SPEC.md 6.14)

- **No jitter.** A thing that takes no part in a step keeps its place: only items that pass another item of their row
  travel on an arc (a queue moving up goes straight); a step's first frame is its start (no back step, no flash of a
  beat's end); in 3D a thing that moves to another parent or floor rises along its way (no hop).
- **One held view from zoom to zoom.** The steps between two camera words share one view of all they touch, so the
  camera moves only at a zoom in or out (2D and 3D); a zoomed step says so under its caption. On a phone the stage grows
  a little (at most 680 px) where that keeps the camera still.
- **One focus at a time.** At rest only the tokens a step is about keep their words; the others keep their pills. Inside
  a 3D zoom what is outside it and untouched leaves the stage, the layer plane too.
- **The reader's camera only when asked.** An animation shows the 3D button, zoom, show everything and drag or wheel to
  move only when its fence says `zoom` (new bare fence word) or `3d`. The story's camera, the player and its keys stay.
- **Words are cut whole or not at all.** An arrow's label counts in a scene's bounds and in what a view cuts (one was
  clipped to a letter at 1180 wide). A story cut by its frame says so in words at that edge.

### Added

- **The `graph` part (SPEC.md 3.2 Graph): an explorable network graph.** `group`, `node` and `a -> b "label"` lines
  (lists, chains and numbered ranges such as `api-{1..8}` keep a 120-service graph short), with `layers`, `force` and
  `radial centre=` layouts. A reader searches (the match is framed and lit), focuses a node one or two steps out (the
  rest fades), folds and opens groups, pans and zooms (pinch on a phone) and reads a side list of the focused node's
  links in and out; over 300 nodes every group starts folded, and a phone starts folded where the open graph would
  draw under a third of its size. The look is ours, filled from the base tokens, light and dark; Tab, Enter, arrows
  and Escape work. The canvas library loads only when the part scrolls near; before that, and with no script, a still
  picture of the groups and their counts is drawn (it is also the `static` form). It has an LLM view of its own (the
  nodes by group, the edges, the most connected). Caps `graphNodes` 2000, `graphEdges` 5000, `graphGroups` 300,
  `graphDepth` 6 and `graphFoldFirst` 300, each lower in the chat preset; the force layout has a fixed iteration cap.
- **cytoscape 3.34.4 is a dependency** (MIT), used only by the graph part and loaded in its own chunk. It is the newest release more than 14 days old (published 15 October 2026); 3.34.5 and 3.35.0 came out on 10 November and are held back until they have aged.
- **The graph's still picture draws its counts at 13 px,** so on a phone (where the picture is never drawn under 11/13 of its size) every word in it stays 11 px or more; it was 12 px, 10.2 px on a 390 px screen.

- Map and routes, country/state choropleths, directed flow arcs and an optional globe; bounded calendar repeats with time zones, overlap packing and narrow layouts. Both parts include static output, LLM summaries, checks and host-lowerable caps. Optional base-map providers are an explicit host entry; source text cannot select them or a router.
- **`state`, `class` and `er` parts (SPEC.md 3.3, 6.15).** Three diagrams, each in a small language of its own, drawn by
  the animation engine instead of a diagram library: a state machine that its steps walk (`at`, `fire`), a class
  diagram from members and relations written in words (`extends`, `implements`, `owns`, `has`, `uses`, `->`), and an
  ER diagram with crow's-foot lines from key to key (`highlight` lights a table or a column). Each has its own LLM
  view and its own doccheck rules (every refusal names its line and the fix); a diagram that cannot be drawn shows its
  reason and its source as text. Caps: 60 boxes, 120 lines, 40 steps, 1500 lines of source, 300 characters a line; the
  layout is charged to the page's animation budget. Three Format fixtures (live and `static=true`) and a hostile one.
- **The graph engine gains records, line ends and end labels:** a box with a row per field where a line may end
  (`record order "Order" as=entity: id: uuid [pk]`), UML and crow's-foot shapes at either end (`start=`, `end=`), a
  word by an end (`start-label=`, `end-label=`), a second line between two things or a loop (`also=yes`), and the
  `initial` and `final` shapes.

- **Inline marks in an animation's prose (SPEC.md 6.15).** Captions, `say` and `note=` take `code`, **bold** and
  *italic*, in 2D, in 3D and in the "All steps" list; a translation must keep a caption's code spans, and an unclosed
  backtick is a doccheck error with its line. The scan is one pass with no pattern that can backtrack. The state,
  class and ER parts use it for their captions and notes.
- **Long paths in labels (SPEC.md 6.15).** A path breaks only after a `/` and keeps its file's name on a laptop and on a
  phone (no more `registry/…` with the file lost); a one-line chip keeps the end of a path.
- **A token sent into a queue, stack or list is an item there (SPEC.md 6.15).** `send ... as <id>` joins the container
  like a push, so `pop`, `move`, `split` and `drop` work on it; a line that needs a sent token that kept nothing says to
  give the send an id. The static step list of every part draws a caption's inline marks.
- **The example site shows each fixture's source and LLM view:** every fixture page (the hand-written ones, the
  Format page samples, the composed stage samples, the folder parts and the hostile pages) opens with two closed
  toggles, `Source` (the fixture as written) and `LLM view` (what `llmView` returns, or a line saying an LLM reads
  nothing). They need no script, and they sit above the part, so a part that grows as it loads moves nothing it did
  not move before.
- **Still scenes** (SPEC.md 6.14): an `animation` with no `@step` is its setup, drawn once: no player, no toolbar, pan or
  zoom unless the fence says `zoom` or `3d`; it shows whole (top to bottom when too wide, sideways scrolling in its box
  when still too wide for 11 px words); a tall one is as tall as it is. Before, it was refused ("needs at least 2 @step
  lines"). Its LLM view is its setup. `src/core/whole.ts`, `src/core/calm.ts`.
- **Static on the graph engine's animation** (SPEC.md 4.1): the fence's `static`, or the page's or host's, draws one step
  whole and flat with its step list and `data-dh-static`; print and reduced motion switch it on.

- **Stat tiles** (`stats`): the row of big numbers at the top of a dashboard: a figure, its change with a colour word (the colour says good or bad, never the sign), a note, a sparkline, a glyph, a trend and a sub-line; a static form. Caps `statsTiles` 12 (8 untrusted), `statsSpark` 60 (40), `statsText` 60, `statsNote` 120 (80).
- **HTTP** (`http`): a request and its response: method chip, query split out, headers folded after 6, a JSON body as a foldable tree, a status chip, Copy as curl; a real-looking secret in a sensitive header is refused and never drawn; a static form. Caps `httpLines` 600 (300), `httpHeaders` 80 (40), `httpJsonDepth` 24 (16), `httpJsonNodes` 3,000 (1,500), `httpChars` 60,000 (30,000).
- **Diff** (`diff`): a unified diff: files, both line numbers, changed words marked by jsdiff 9.0.0 at parse time, folded runs, unified or split layout, sticky line numbers and sign on a phone (the body scrolls inside its own box); a static form. Caps `diffLines` 4,000 (2,000), `diffFiles` 40 (20), `diffWordLine` 1,200 (600), `diffWordTokens` 300 (150), `diffEditLength` 60 (40). New dependency: `diff` 9.0.0.
- **Weather** (`weather`): a forecast written in the source with a units switch (°C/°F, km/h, mph, m/s, knots, mm/in, hPa/inHg): real buttons, the default from the fence (or the host's `partOptions={{ weather: { units } }}` on the document: the new `DocumentProps.partOptions` / `DhSettings.partOptions`, options for the folder parts by part name), the reader's choice remembered in the browser and shared by every weather part on the page; a static form draws the fence's unit with no menu. Caps `weatherRows` 200 (100 untrusted), `weatherLineChars` 400, `weatherNoteChars` 160. The shared `kit/places.ts` (dates, zones, colour words, label scans) comes with it.
- **Maths** (`$...$`, `$$...$$` and a `math` fence), drawn by KaTeX 0.19.1 at parse time into a tree of elements (never an HTML string; the page runs no maths script). The marks are read from the Markdown source itself, so `\\`, `_` and `*` stay the author's TeX (`InlineDef.raw`, a new way for a part of a sentence to read the source before Markdown does). `trust` is off; `\href`, `\url`, `\htmlClass`, `\htmlData`, `\htmlId`, `\htmlStyle` and `\includegraphics` are refused by name; KaTeX writes MathML only, which the browser draws with its own maths font: no font file, no stylesheet and nothing for a host to set up (KaTeX's fonts are under the SIL Open Font Licence, so they are not bundled). Caps: `mathChars` 4,000 (1,500 untrusted), `mathFormulas` 600 (150), `mathNodes` 60,000 (20,000). New dependency: `katex` 0.19.1.
- **Citations** (`[@key]`, `[@key, p. 12]`, `[@a; @b]` and a `references` block), in apa, ieee and chicago, seven entry types, with a card on each mark and the list drawn with "cited N times" and links back. The formatter is the package's own. Caps: `referencesEntries` 400 (100 untrusted), `referencesAuthors` 30 (12), `referencesText` 600 (300), `referencesCites` 2,000 (500). `InlinePage.texts` and `PartContext.texts` give a part the page's Markdown text (to number cites over the whole page).
- Fishbone and Sankey lead the example index, with live and static examples in both themes. Source and LLM panels wrap long lines within the page.
- Sankey node labels keep every word on measured, theme-coloured backing plates; narrow layouts wrap labels without ellipsis and reserve their positions across steps.
- **The layers example** (`fixtures/stage/example-layers.dh.md`, SPEC.md 6.13): one request packet from a laptop's
  browser through a switch, a home router and two internet routers to a server, and the first packet of the answer
  back, on the composed stage: ten scenes, 67 steps, each layer a role of its own, the wrappers as boxes inside boxes,
  and a still last scene setting layer 2 against layer 3 hop by hop. `scripts/fixtures.ts` makes it from the source's
  `samples/layers.dh.md` with the Format page fixtures (`EXAMPLES`).

- **The composed stage's newest words** (SPEC.md 6.13): the short forms (`arrived 3 [dot]` is a dot at one time,
  `@2 only` the one-step spelling of `@2..2`, `count 0..31` a row of one state per unit, `keep units` the last
  step's panel again, a bare tone word after ids); `state ...: gone` dims a thing without printing a reserved word;
  `role id below time: title` is a band of one card under everything else on the stage; a thing can stay still while
  a wrapper comes or goes around it (`group layout=free`, `pos=`, `move ... after`). On a phone, time rows keep
  their words and big crosses stay inside their cells.

### Changed: the role palette is measured (SPEC.md 6.10)

- **The measured role palette** (SPEC.md 6.10): the eight family colours, light and dark, are new and measured. Any two
  families differ in border and fill, also with protanopia or deuteranopia simulated; every border is 3:1 on the stage,
  the surface and every other family's fill (one measured exception in light: the yellow family's border is 2.5:1 on
  the lilac, pink and green fills); every word 4.5:1. A family has one fill for its boxes and its containers
  (`--cN-plane` is new and names the same colour); in dark a family's words are a light tint of its hue. The stage's
  own borders are new tokens (`--scn-edge`, `--scn-frame-edge`, `--scn-band-edge`, `--scn-acc-edge`, `--scn-good-edge`,
  `--scn-warn-edge`, `--scn-hot-edge`, `--scn-muted-edge`), 3:1 on what they sit on, in 2D and 3D. A composed stage's
  column dots are the family colour in both themes. The middle dot (U+00B7) draws from IBM Plex Mono, so it shows at
  small sizes. No source changes: a page names roles and families, never a colour. A host that set `--c1` to `--c8`
  keeps its own colours.
- The stylesheet build loads `colours.css` after the other part sheets.
- The tone inks are 4.5:1 on every family fill too (a state pill's word or a lit count on a card): light `--acc-ink`,
  `--good-ink`, `--warn-ink`, `--hot-ink` and `--bad-ink` are a little darker, dark `--hot-ink` and `--bad-ink` a little
  lighter, each in its own hue.
- Faint states have an edge everyone can see: a counted unit of no group (remaining, gone), a bin's empty slot and its
  waiting chips, an idle stretch or soft dot on a time row, and a sheet's empty cell drew their edge in the page
  hairline (1.3:1 in dark, so they disappeared). They now draw it in `--scn-faint-edge`, 3:1 on the stage, the page and
  every family fill in both themes. Frames, cells with words and guides keep the hairline. A bin's empty slot has the
  class `stg-slot`.
- The layers example tells layer 3's things apart: packets and headers, routers, and the routing and NAT tables are
  three families (each labelled layer 3), so a router, its table and the packet are no longer one colour. The 3D router
  of "a message through a router, in segments" is a family of its own: zoomed in it shows that family's fill and border,
  and its input queue, routing table and port 2 carry its border, told apart from the two hosts.
- A composed stage's `rows` takes a role: `rows <role>` draws each row's box in that family's fill and border, `rows plain
  <role>` a plain row's words in its ink (SPEC 6.13); doccheck refuses a role the page does not declare. The layers example's
  routing tables are `rows table` and the switch's MAC table `rows link`, so they are told apart like the cards beside them.
- A composed stage's `list` takes a role after `|`: `list Title | <role>` draws its box in that family's fill and border
  (`roomy` and a role may go together; doccheck refuses a role the page does not declare). The layers example's NAT table
  list is `| table` and its neighbour cache list `| link`.

### Removed (breaking)

- **mermaid is gone from the package.** There is no `mermaid` part any more: a ```` ```mermaid ```` block is a plain code
  block, and `check()` refuses each one with one message that names the part to use instead (```` ```animation ```` for
  boxes and lines, with no `@step` lines for a still drawing; ```` ```sequence ```` for a sequence diagram). What leaves
  the API: the `MermaidBlock` type and `"mermaid"` in `PART_NAMES` and `BlockType`; `MermaidPart`, `HostMermaidPart`
  and the `durian-hypermedia/react/mermaid` and `durian-hypermedia/react/mermaid-host` entries; the `Mermaid` slot and
  `MermaidSlotProps`; the `maxMermaidChars` limit; the optional `mermaid` peer dependency and the `dompurify`
  dependency; the `.diagram`, `.dg`, `.mermaid-*` and `.dh-mermaid` classes. `durian-hypermedia/react/strict` stays
  and now holds the same parts as `durian-hypermedia/react`. The fixtures that drew with mermaid now use an
  `animation` (`format/07`, `format/09-still-scene`) or a stepped `sequence` (`format/10`); `hostile/06` is gone with
  the part it attacked. To move a page: rewrite each mermaid block as the part the message names (SPEC.md section 6).

### Fixed

- **"More beyond the edge" never covers a word** (SPEC.md 6.14; the rc.3 review: the service mesh at 390). The line
  under a story cut at its edge stood in the middle of that edge, over whatever was drawn there. It now takes the
  middle, else the edge's left end, else its right end, off every word the drawing has (its names, the numbers of
  cells and buckets, arrow labels, chips and speech); where each spot would cover one, only the shaded edge and its
  arrow say so. Over the fixtures with steps it lay on a word on 4 steps at 390 and 4 at 360; now on none.
- **The story camera cuts less of what it shows** (SPEC.md 6.14; the rc.3 review: the service mesh at 390, from step 7
  node 1's heading cut at the top). One held view for several steps now gives way where it would cut a thing or a
  container's heading that a step's own view shows whole; a phone stage grows a little where that lets every step show
  its things whole; and its heights are judged at the least height the stylesheet draws (360 px; they were judged from
  260 px). In a browser, the fixtures with steps on a 390 px phone: steps whose view cuts a thing or a heading 31 to
  24 (360 px: cut headings 48 to 26; laptop none before or after); the service mesh has none. Left: a row of three
  nodes wider than a phone at the least word size (two fixtures, 10 steps), and 14 steps of three others (the
  hash table, eight colours, the array, map and tree) whose view cuts a heading or a container larger than it.
- **Speech stands by the thing that says it** (SPEC.md 6.14; the rc.3 review: the service mesh at 1280). A bubble could
  take a free spot nearer another thing than its speaker, and read as that thing's words ("retries twice on failure"
  36 px from the other proxy, 72 px from its own). Such a spot now costs more than resting on a line, so it is taken
  only when every spot by the speaker covers a word or a thing. Over the fixtures (laptop, phone and narrow layouts, every
  step): bubbles nearer another thing than their speaker 8 to 0; none of the 8 moved bubbles covers a word, a thing
  or a line.
- **A card line of addresses stays inside its card** (SPEC.md 6.13; the rc.3 review: the layers example's routing table T3 at
  1280). Off a phone, a card line whose drawn width would cross the border (digits draw wider than the measure said) breaks
  again by its drawn width; lines that fit keep their places.
- **A class, state or ER diagram on a phone keeps readable words:** the server shapes its stage for the rows layout the
  browser draws, so a class diagram at 390 px draws 12.6 px words (they were squeezed to 4.3 px) in a stage of its true
  height.
- **The graph part's still sample is the live sample,** so its static form shows the same nodes and lines (it was a
  smaller graph); **the ER sample and its SPEC example light one column per step.**
- **The player's controls stay put when Play turns into Pause:** the button keeps room for both labels, and on a phone
  Pause drops its icon so the controls fit beside the title as before; the button's accessible name is Play or Pause.
- **A '~' on a stage still reads as a tilde:** only the fixed-width rows are drawn with geometric precision; other stage
  text keeps the browser's normal rendering, so a tilde is not flattened to look like a hyphen at 1x.
- **A stage drawn smaller or larger than its plan keeps its words inside their boxes:** stage text is drawn with
  geometric precision, so the browser no longer rounds some glyphs at their native width while the box around them
  scales (fixed-width field rows spilled out of their highlights near a 732 px box).
- **Words on a phone stay readable at every width:** two more screen plans (286 and 312 px) serve viewports from 320
  to 359 px, so a composed stage keeps its words at 11 px or more on every phone width from 320 to 430 px.
- **A composed stage is drawn near its own size at every screen width** (SPEC.md 6.13): the server draws ten plans
  (326, 341, 356, 380, 458, 551, 664, 800, 971 and 1178 px) instead of seven, and hydration and print choose among them by
  the same CSS rule, so between 320 and 1280 px a stage is drawn at 0.90 to 1.10 times its plan (it could be stretched
  1.92 times, a 380 px plan in a 731 px box) and keeps its height when it hydrates (it shrank up to 22 px at 800 px).
- **The example draws in the faces the composed stage measures with:** it self-hosts Poppins (300 to 600) and IBM Plex
  Mono (SIL OFL 1.1, licences beside them), preloads the regular faces and holds the page column hidden until they load,
  1 s at most, so stage lines no longer run past their boxes on a machine without Poppins. The package still loads no
  font; SPEC 6.13, ADOPT.md and THEME.md say the stage measures with Poppins metrics and a host maps `--font-sans` to it.
- **A fishbone paints its causes in the step they belong to** on a desktop: a nested group no longer fades in a step
  late (its opacity was animated); the causes of the current step are drawn at once, in both themes.
- **Parts keep their room when the page loads:** the server reserves a gantt's rows and a venn's or map's list and
  caption, so nothing moves when the part hydrates; a map's pins and globe move inside its transforms; audio markers
  sit at a share of the width, and the example ships the audio sample's media.
- **A connector's chip slides off an upright line** (SPEC.md 6.13). In the stacked form at 480 px and wider, a chip
  that an upright line ran through moves along its row to the nearest place 6 px clear of every upright, where there
  is one.
- **A graph whose groups start folded draws light lines that do not overlap** (SPEC.md 3.2): a folded group's line is
  at most 2.2 times as wide as one line and a little fainter, and the folded groups' pills alternate left and right in
  one column.
- **A graph-engine scene wider than its laptop stage is no longer cut at the right** (SPEC.md 6.14). Without `zoom`
  on its fence the reader had no way to see the rest (a word 110 px past the stage's edge). At the least size it now
  lays out top to bottom when that fits, else it can be dragged sideways, with the shaded edge saying so. The server
  writes the stage's shape for each laptop width, so it does not move on load.
- **Tabs and accordions print every panel.** A sheet cannot be clicked, so a scene or table in a tab the reader never
  opened, or in a closed accordion row, did not print at all. In print every tab panel shows under its own title (the
  tab bar is not printed) and every accordion row is open: CSS only for the tabs (each panel carries its title in
  `data-title`); the rows open by `::details-content` where the browser has it, and `AccordionPart` opens the closed
  rows on `beforeprint` and closes them again after. The screen is unchanged.
- **A graph-engine scene with steps does not move on load on a phone** (SPEC.md 6.14). Its phone layout and its calm
  height came from the script (the height from the window's), so the stage grew or shrank when it ran (96 to 134 px on
  two fixtures). The calm height is now worked out for a fixed phone window and the server writes each phone width's
  shape; one phone rule, min(680px, 82svh), holds every stage. A 3D-only scene's control row and hint are in the
  server's page (they appeared when the script ran; they leave only if the browser cannot draw in 3D).
- **A stage printed before it hydrated prints whole.** A stage waiting for its turn to hydrate, or on a page with
  scripts off, had no print height: the print rule held it to one sheet and its drawing ran over the text below it
  (on a long page, most of its stages). The server now also draws each stage at the print width (`PRINT_W`), shown
  only on paper, and writes that drawing's print sizes and shape into the stage's `style` attribute as custom
  properties (`cssVars`, `src/ui/css-vars.ts`; no style element, so strict Trusted Types holds). A stage's server
  markup grows by one plan (8 instead of 7).
- **A still or static graph-engine scene does not move on load** (SPEC.md 6.14). Its stage height was set by the script,
  so the server's page drew it at the default shape and the page below jumped when the script ran (4 to 11 px on a
  laptop, up to 287 px on a phone); its heights are now custom properties in the part's `style` attribute, picked by
  container queries. On a phone every animation is edge to edge before the script runs (it was its column's width).
- **3D names no longer crowd, touch dots or float** (SPEC.md 6.14). Names keep 4 px from each other, from every
  token's dot and from other things' outlines; a name is nearest its own box; pills stay by their cube; two names on
  one line keep 16 px apart; a layer plane is whole or left out, its name kept. Over the eight 3D fixtures at 1280 and
  390 (every step at rest): words under 4 px apart 106 to 7, words on a token's dot 32 to 1, two names read as one
  phrase 29 to 1, words on an outline 1523 to 249, words on a line 213 to 108, names nearer another box than their own
  658 to 490. No name is hidden that was shown before (62 not shown, before and after).
- **A sent token's label pill no longer touches the moving dot** (SPEC.md 6.14). It was placed off the dot's own
  size, 0.5 px from the halo drawn around it; it now keeps 3 px off the halo.
- **Speech beside a thing points at it** (SPEC.md 6.14). Only speech above or below had a tail; on a phone, where speech
  often sits beside the thing, it pointed at nothing.
- **An issue in Markdown that follows a plain code block points at the Markdown's first line**, as every Markdown issue
  does, not at the line after the code block (a code reference above a ```` ```ts ```` block was reported 30 lines
  below itself).
- **Stepping a composed stage never moves the page:** the caption under the steps keeps the room of the tallest
  step's caption from the first step (every caption sits in one grid cell, the others hidden and `aria-hidden`), so
  on a phone a caption that wraps to one more line no longer makes the stage 18 px taller on that step.
- **A composed stage's LLM view reads as words, not source** (rc.2 reviews): a time row's look is said in words in
  its brackets (`hold 1 to 2 (step 1 only, warning)`, not `(steps 1 to 1) [warn]`; `[plain]` reads `neutral`); a row
  label's `|` reads as a comma (`(a) Draft, writes`); a row drawn without a label is named by its id when that is a
  word, else as `the server row`; an unlabelled dot is `Dot 5.`; `cells: 1` reads `One state cell per shift.`; a
  grid item whose chip is its own state says it once (`kept.`, not `kept, kept.`); a sheet's `sum` card names its
  group once; a `say` with a `|` reads with `;`. The drawing does not change.
- **doccheck wording:** a colour or pixel size in a stage reads `no colour value (#ff0000): ...` (it read `no a colour
  value`); a composed stage with one `@step` is refused once, in the stage's own words (it was refused twice).
- SPEC 6.13 names the package's stage files (`src/ui/stage.tsx`, `src/core/stage.ts`, `src/core/stage-core.ts`), not
  the prototype's, and says the tick label's later-step reveal once.
- **SPEC 6.13 opens with the stage's core words:** one table of fourteen rows (roles, lanes, cards, cards inside cards,
  steps, lines, show, hide and light, tones, tags and says, keys, the head blocks, `static`), each with a real example;
  the long tail follows as before. A test builds a page from the examples and checks it clean.

### Added: static on the terminal, file tree, editor and code walk; a static page; print draws every part (SPEC 4.1)

- `static` (the bare word), `static=<number>`, `static="<step title>"` and `static=false` on a terminal, file tree,
  editor or code walk draw one state whole on the server: every command typed (a terminal), the last tree, the file
  after the last edit, the last step of a walk (or the step named), with no control row. The bare word `static` now
  reaches every fenced part (before, only folder parts read it) and is never an animation's kind.
- Front matter `static: true` makes every part of the page static. `DocumentView`'s `static` prop (the host's option)
  wins over it; a fence's own `static` wins over both.
- Print: `hydrateDocument` adds `printUnseen` (also exported from `react/hydrate`): before the page prints, a part still
  waiting for its turn to hydrate is drawn at once, static, where the server's HTML stood; after printing it goes back.
  Print CSS for these parts: no control row, panes grow to what they hold.
- doccheck: `static=<number>` outside the part's steps and `static=<title>` that names no step are errors (a terminal's
  steps are its commands); a value on a part with one state is a warning; a front matter `static:` that is not true
  or false is an error. `static="<title>"` reaches the renderer as its step number.
- Every fixture renders the same HTML as in 0.7.0-rc.2 (none asks for static on these parts); one new fixture,
  `fixtures/format/81-static-live-and-still.dh.md`, shows the same parts live and static.

### Fixed: static drops the media controls; the Wardley map fits a phone (SPEC 4.1, wardley)

- **Static media.** Under a page's `static: true` (or the host's, print, or the fence's own `static`) the carousel shows
  every image as a grid, the PDF one page with no toolbar, and the Lottie its still frame with no control row. Before,
  all three kept their arrows, page buttons and scrubber. Audio and video keep their players.
- **Wardley map on a phone.** The map is laid out at the width it has (300 px at least), so "Customer" and the
  evolution words are whole at 390 and no sideways swipe is needed. A wide stage and the server's HTML are unchanged.

### Changed: the composed stage samples: stories first, edge cases apart

- **Eighteen stage samples that check one edge case of the layout are titled `Test: ...`** (their fixtures are
  `fixtures/stage/NN-test-*.dh.md`; the first says what the group is). The example index lists them after the stories,
  under "The composed stage: tests and edge cases" (rc.2 reviews: about half the samples read like fixtures).
- **The swimlane matrix sample's chips come in when the story makes them** (fixture 04): the API's `202` at the step
  it answers, the stored `original` and `3 sizes` at the step the worker writes them (`+ [id] words` and `show id`).

### Changed: kube-proxy and the Kubernetes samples; a wide table says to swipe

- **kube-proxy takes the real path** (Format fixture 66, now `Animation: a packet through kube-proxy`): a flat scene
  in one fixed view; the packet goes from the frontend's veth into node 1's kernel (a rule kube-proxy wrote rewrites
  the service IP to web-2's), out of node 1's network card, through the VPC (its route shown) into node 2's card and
  kernel, then web-2's veth; the reply comes back the same hops and node 1's conntrack undoes the rewrite. The old
  3D-only scene ("goes straight to web-2: pod to pod") is kept as a test fixture of the 3D engine.
- **The other Kubernetes and service-mesh samples say the same:** a service is a stable name and address whose calls
  rules on every node spread over its pods (fixtures 52 and 72).
- **The service mesh draws the real hop too** (fixture 53), laid out as kube-proxy: node 1 (the control plane's pod,
  pod orders, its network card), the network under the cluster, node 2 (its card, pod payments); on a phone they stack.
  The encrypted call leaves the orders proxy, goes out of node 1's card, across the network and into node 2's card
  before the payments proxy decrypts it, and the retry takes the same hops. No line runs proxy to proxy any more, and
  the camera no longer moves.
- **One focus per step** in both scenes: kube-proxy's opening steps light one thing (kube-proxy, not its rules too),
  and the mesh moves one token per step; its control plane pushes the retry rule to the orders proxy, the one that retries.
- **One focus per step in the array, map and tree scene too** (fixture 63): finding 40 in the tree lights 50, then 40,
  in steps of their own (it lit both in one step).
- **Two lit things in a step only when the words name one relation** (compare, collide, talk to, an even load):
  fixture 70 lights Paris, then Mumbai, in steps of their own, and the captions of fixtures 47, 57, 67 and 94 now say
  the relation; `test/rc3-one-focus.test.ts` lists every step that may light two or more.
- **A lookup in a hash table is one focus.** `get <map> <key>` lights the entry only; its bucket is framed (a thin
  grey outline, about 3:1 where the lit accent ring is 4.7:1 or more; its fill, words and border stay) and still kept in view, in 2D and 3D. It lit both.
- **A table wider than its box** fades on the side that has more of it and says `↔ Swipe the table to see all of it`
  under it, both following the scroll (`DocumentView`; `src/react/table-more.ts`); neither shows in print.
- **A table wider than the text column leaves it on a wide screen** (a Markdown table of the document itself, not one
  in a list, a quote or a part): as wide as its columns need, at most the page less 16 px each side, centred on the
  column, so a wide screen shows every column (at 1680 px a 6-column table had lost its last 3). A table that fits
  keeps the column exactly; one still wider than the page scrolls with the fade and the swipe line. CSS only
  (`src/styles/dh.css`): it paints at its final width, so nothing moves on load; print keeps the column. A host whose
  text column is not centred on the page caps it with `--dh-table-max` (`100%` turns it off).

## 0.7.0-rc.2

The second release candidate of 0.7.0 adds one new part: the composed stage. The format number stays 10 in this
candidate, as in 0.7.0-rc.1. Every page, fixture and sample that parsed in 0.7.0-rc.1 parses, checks and renders the
same: an `animation` whose setup reads like a graph (boxes, pills, groups and their lines) stays the graph engine's, and
none of the package's own animations changes (checked on every fixture and the example).

### Added

- **The composed stage** (`animation`, SPEC.md 3.12 to 3.14): a scene laid out once for every step, so nothing moves
  between steps. An `animation` is a composed stage unless its fence asks for the graph engine (`layout=graph` or
  another engine layout, `3d`, a kind) or its setup reads like a graph. Its words, by group:
  - **Scene and steps:** `title:`, lanes (`## Lane`, left to right), bands under or over lanes (`## Band under A..B`,
    `## X above A..B`), `@step Title: caption`; per step `show`, `hide` (cards, and `hide ## Title` for a heading),
    `light` (`light none` for no card), `dim`, `dashed`, `cross` (and `cross ids corner`), `text id:`, `state id:`,
    `tone ids`, a key (`key role [tone]: words`, `[dashed]` for a state not reached yet); `notes: above`, `flow: off`, `lines: straight`, `layout: row`.
  - **Cards and panels:** a card `role ids: title | line | line` (a box tone after the role: `card job [bad]: title`),
    cards inside a card (one level), pills that move,
    token chips, records, badges (`+ (a) words`, `badges: stacked`), lines in a tone or role (`(good) words`) and the
    panel marks (`. `, `> `, `~ `, `= `); panels shown in one step in one region: `grid N`, `rows` (`_` an empty cell,
    `- words` a dropped one, ` [chip]` boxed cells), `list Title` (`| roomy`), `cells a: 32, +4 new` with `labels:`.
  - **Connectors:** `a, b -> c: label` (`-->` dashed, `<-` from the right side), ends at a pill or a badge (`id.a`),
    a label in a tone (`(bad)`), `keep a -> b: words` (the words stay while the line does), `x2` (two per pair;
    `x2: first | second` labels each copy), a chain `a1, a2 --> b --> c` (each hop as if on its own line).
  - **Head blocks:** a phase track (`track:`, `at phase`; `form: chips`, `form: chips | arrows`, `form: chips | roles`,
    `place: beside where`; only the current phase is drawn as current), a worksheet (`sheet:`, `fill`, `mark`, `sum`, `pass`, an outcome column), bins, counted columns and a
    bar chart in a scene (`columns`, `bars`: a `peak:` bar keeps its highlight, and a bar is drawn over a
    `limit` only when it is above it), and a swimlane matrix (`matrix:`).
  - **Time block:** `time: a..b | unit`, rows of states (`row role id "Label": a 0..3; b 3..7`), a state in its own
    role (`b 3..7 (server)`), `[soft]`, `[dot]` and `[dot] [plain]`, markers (`at`, `keep at`, `[beside]`, `[below]`,
    `[tick]`, `[caption]`), `ticks:` with words, a reveal step (`@3`) and a tone, `zoom:` (`| below`, `| bracket`),
    `window:` with `height: N lines`, `axis: First..Last` under the lanes, `band role id "Title": first..last`, `span
    row a..b [bar]`, `tag row a..b: words`, `hush at`, `hush span`, `dot row a..b [tone]`, `fill row`, arrows between
    rows (`arrow a -> b at 1.5`) with one tone, counted units, a row label as a chip (`row ... [chip]:`), span words
    `[above]` the stroke or `[bare]` without one, `[dashed]` with a tone (a faded preview), a band's `| compact`, and
    the caption on the tick-number line (`time: a..b | caption | beside`); a marker's words sit above the rows by their
    own line.
  - **Roles and colours:** `roles:` in the front matter names each role's colour (`c0` the neutral, `c1` to `c8`);
    several roles may share a colour on a page, never in one scene; `theme: { fill-c1: "#RRGGBB #RRGGBB" }` sets a
    colour's fill on the page's stages, light then dark.
  - **On a phone:** lanes stack and stacked lanes never on screen together share a place; a line that would cross a
    card takes the side channel, and a gap whose lines fall back to the right edge grows (4 px at a time, at most 12 a
    gap and 24 a stage); numbers in narrow cells stay level, or stand on end only inside their own cell, or stagger,
    and every cell keeps its number; a word too wide for its cell gets a key and a caption row; staggered words keep
    10 px from their neighbours on a page-coloured backing, each with a leader from its own cell; a carried chip and a
    token's remark stay inside their frame; no word is ever under 11 px.
  - **doccheck:** a composed scene is exempt from the 400-token rule and warns over 2,000 tokens in the LLM view; it
    refuses, naming the line and the fix: a coordinate, pixel size, colour value or millisecond option in the source,
    a role the page does not declare (it lists those it does), two roles of one colour in one scene, an unknown card,
    lane, phase, pill, token, key, sheet row or column, or time row (each lists the known ones), ids that do not match
    their titles or appear twice, a time axis, tick, zoom, window, band, span, tag or marker that does not read
    (SPEC.md section 9 lists them all), and a scene over its caps or over the page's stage budget.
  - **LLM view:** a stage's words follow its drawing: a `[dot]` interval is a dot, a row drawn only in the zoom inset
    is listed under the inset, a bar chart names its tabs and every lit bar and why it is lit (the peak, over the
    limit, gives, takes, marked, lit), and a counted column lit again is "lit", with its change since the step before,
    not "new".
- **`AnimationBlock.stage`** (additive): a composed stage's block carries `stage: { src, roles }` beside `anim`, which
  every animation block still has; `animationTexts(block)` reads either. The React `AnimationPart` draws a stage with
  the stage's own view, and `dist/styles.css` holds its rules (`.stg*`).
- **Theme tokens:** `--c0`, `--c0-fill`, `--c0-soft`, `--c0-plane`, `--c0-ink` (the neutral role, light and dark), and
  in dark `--c1-dot` to `--c8-dot`, `--acc-dot` and their `-dot-new` (a column's plain and lit dots); a stage's own
  `--stg-*` tokens live in its stylesheet.
- **A budget for each stage:** each stage's compile, and each of its plans (one width), runs on a budget of its own
  (38,000,000 units of work, four times the heaviest real plan); every part of a layout counts, the connector router's
  search included, so a page of many stages, laid out again on every resize, never runs out, and a scene of a few
  hundred connectors is refused in about a second and a half instead of keeping a page busy. A stage over it is never
  blank: it shows its title, a message that names the budget and the fix, and every step in
  words; every other stage draws. In a parse, a stage over the page's budget is an error block and a problem, like any
  part over its budget.
## 0.7.0-rc.1

A release candidate of 0.7.0. It holds what has passed review so far; 0.7.0 itself may still change before it is final,
and the package's new name comes with 0.7.0, not with this candidate. The format number (`FORMAT_VERSION`,
`doc.format`) stays 10 in this candidate; it becomes 11 with 0.7.0, when SPEC.md is renumbered (the additions marked
"format version 11" below and in SPEC.md are already here). Every format 10 page, fixture
and sample parses, checks and renders as in 0.6.2, apart from the parts that moved into folders (listed below), which
read the same text and draw the same things.

### Added

- **One folder per part.** A part is a folder under `src/parts/<name>/` with its parser, its view, its LLM view, its
  doccheck rules, its tests and its own sample; `bun run parts` generates the lists that load them, and `bun run
  part-check <name>` builds its sample and checks it in a browser (1280 and 390, light and dark, strict Trusted Types).
  A part's parse context carries the page's front matter (read-only); a part may claim more fences, chart kinds and
  bare-word flags, may name the local files its data refers to, and may be exempt from the 400-token rule. The
  generator refuses a folder named `svg` or `interactive` (they exist only as references).
- **Parts in folders:** fishbone, sankey, timeline, venn, sequence, gantt, wardley, flame, trace, stacktrace, log,
  explore, compare, compare-image, gallery, downloads, audio, video, lottie, pdf, and `chart-kinds` (histogram,
  boxplot, violin, funnel, waterfall, treemap, sunburst, calendar). The core chart gains steps, a time axis with time
  zones, annotations, number formats, a heatmap, line styles, a scale switch and a calculator.
- **Inline parts** on one hook in the Markdown core: the `:spark` sparkline in a sentence, and the **glossary**
  (a block of terms; each term's first use in a section is marked and opens its card; `ParseOptions.glossary` lets a
  host hand in a word list, which the page's own definition overrides).
- **A Node-only entry** `durian-hypermedia/node` that checks the local files media parts name: sizes, checksums,
  Lottie contents, PDF pages and that every path exists. `parse` and the browser never call it.
- **A part budget can carry the part's name**, so a refusal says which part ran out; without a name the words stay the
  same.
- **References** (format version 11, SPEC.md section 8a): `[[<type>:<name> "label"]]` stands for a part the host keeps.
  On its own paragraph it is a block, in a sentence a chip, in code text. `parse(text, { resolveReference })` asks the
  host, which answers pending, ready (the part's source, read with the same caps and budgets as an inline part and drawn
  by the same part dispatch) or failed. No resolver: the label as a chip. The LLM view keeps the reference as written.
- **`svg` and `interactive` exist only as references.** An SVG is drawn only through an `<img>`. An interactive part
  runs in a sandboxed frame with an empty origin, no network and no storage, only when the host turns it on
  (`interactive="on"` and `InteractivePart` from the new entry `durian-hypermedia/react/interactive`, the only module
  with a Trusted Types policy, `dh-interactive`). A fenced ```` ```svg ```` or ```` ```interactive ```` is refused, naming the
  reference form.
- **Caps** `maxReferences` (500; 100 in `UNTRUSTED_LIMITS`), `maxReferenceBytes` (1,000,000; 400,000),
  `maxSvgBytes` (200,000; 100,000), `maxInteractiveBytes` (204,800). Each reference charges the page budget.
- **Block types** `ReferenceBlock`, `SvgBlock`, `InteractiveBlock`; inline `{ t: "reference" }`; tokens `--ref-*`, `--ix-*`.

### Changed

- **New dependencies**, pinned: `lottie-web` 5.13.0 (light build), `pdfjs-dist` 6.5.438 and `chartjs-chart-matrix`
  3.1.0. Each is loaded only by the part that needs it; the Markdown renderer loads only the inline parts' views.
- The sankey fits its card, keeps room for its end labels and no longer changes height when it loads.

### Fixed

- A gantt in a named time zone charges its zone work to the part's budget.
- The built `dist/` uses production JSX (`react/jsx-runtime`), so it imports under `NODE_ENV=production`.
- The Node entry checks the paths it is given more strictly, and its checksum message says only that the checksum differs.
- A glossary meaning's links go through the host's `urlPolicy`.
- Media parts cap the bytes they read while reading and ask the host's `image` policy for their addresses (download cards use its `link` policy); new caps for captions, thumbnails and transcripts (SECURITY.md, Media).
- A Lottie file is kept inside its part (SECURITY.md, Media).
- A backslash-quote inside a double-quoted attribute is a quote, read by one linear scan.
- The CSP check and part-check serve on a port the system says is free, stop when their page server did not start, and
  their headless browser never outlives its runner and removes its own profile and temporary folders.
- An interactive frame reports its body's height, so it also shrinks to fit.
- explore and log: the query languages and their regular expressions are charged for every step and every character
  they read or make, before the work is done; a log keeps at most `logLines` lines and a CSV table at most
  `exploreCsvCols` columns in the parsed page. A long chain of alternatives in a query is charged for the work it does
  (a page of them stays within the explore figures in SECURITY.md), and a text tool that cannot make its text
  is refused as a query error that `try` can catch.

## 0.6.2

A security fix: the text of a page is read in time linear in its length, and the work that cannot be (a YAML parser's,
an animation's layout) has caps. Format version 10 is unchanged; every fixture, sample and the Format page parse, check
and render exactly as in 0.6.1. Of about 2,400 other real pages compared with 0.6.1, all but 26 read exactly the same:
18 differ only as listed under Changed, and 8 drafts with an animation over `maxAnimWork` show it as an error block.

### Fixed

- **Markdown is read by markdown-it, in linear time.** marked (0.6.1 and before) backtracks on some ordinary-looking
  text, so a short message could keep a page busy for seconds. markdown-it 15.0.3 (MIT) reads CommonMark in time
  linear in the text; its library build is vendored in `src/vendor/` (src/vendor/README.md says why and what). GFM
  tables, strikethrough, task items and autolink literals are rules of this package, each one pass over the text. The
  tree keeps 0.6.1's choices where a page could tell: a list item's paragraphs are text, white space at the start of a
  line stays, character references other than the five it always decoded stay as written, a link's address and title
  are as written.
- The LLM view's rewrites of keys, mouse actions, code spans and links to other pages are one pass each (same results).
- **Long ordinary text is much faster.** Every part and plain Markdown now take time and memory linear in the input. `test/linear.test.ts` checks it; `bun run bench` holds time and memory per KB to a budget; a CI workflow
  runs both.
- A long code block renders in linear time (one text token per line for Code Hike).
- The parts' own syntax (fences, containers, steps, file tree rows, `@file` lines, terminal prompts, tab headings,
  tier lists, alignment grids) and `check()`'s scans of prose and code references are read in one pass. A code
  reference's symbol is matched as text (one with `[` used to stop `check()`).
- **YAML is sized before any parser reads it.** A parser's work grows with the keys and values it builds, in some
  parsers with the square of one map's keys. Front matter and each chart may have at most `maxYamlChars` characters
  and `maxYamlNodes` nodes, and a page `maxPageYamlChars` and `maxPageYamlNodes` in all, counted from the text for
  any parser; over them, front matter is ignored with a problem and a chart is an error block. The default caps
  (`LIMITS`) give the largest real pages measured about twice the room they need; a chart with more data written out
  than the caps is an error block (compute it, or raise the caps).
- **Animations are laid out on a work budget.** Layout and line routing are counted as they are done, up to
  `maxAnimWork` for one animation and `maxPageAnimWork` for a page; over them the animation is an error block and the
  rest of the page draws. Each animation is compiled once per `parse()` (it was compiled about five times), and label
  wrapping, kept slots and the line router's search no longer rescan; what is drawn is the same.

### Changed

- Markdown edge cases follow CommonMark and GFM where marked did not (on the CommonMark spec's examples: 20 now match
  the spec that did not, 1 white-space-only case matched before and not now; on GFM's: 19 and 1; the full list is in
  the 0.6.2 pull request). What real pages showed, checked against commonmark.js and GFM:
  - one-tilde strikethrough follows the same flanking rules as `~~`: text such as "about ~5 of ~10 (~50%)" stays as
    written (marked struck through the words between two of the tildes);
  - white space at the end of a paragraph, and at the start of its continuation lines, is not kept (the page looks the
    same);
  - a tab in a fenced code block inside a list item stays a tab (marked turned it into spaces);
  - `<` followed by something that is not an HTML tag (`<file_name>`) is plain text in one piece (the same text);
  - a bare `www.` starts at a line start, after white space or after `*`, `_`, `~`, `(` (GFM); a bare `http://`,
    `https://` or `ftp://` after any character that is not a letter or a digit, as in 0.6.1 (`url=https://...`,
    `"https://..."`), but not after a letter or a digit, nor after a `<` that opens no autolink; a domain is judged
    without the punctuation after it, so `_https://example.com_` and `www.example` are links;
  - an ordered list that does not start at 1 does not interrupt a paragraph (inside a list item it still nests, as
    before).
- New output caps far past real pages: a part's steps carry at most 1,000,000 characters (2,000,000 a page), an
  alignment grid at most 400 cells and 400 regions, a page's tables of contents at most 2,000 headings; past them, an
  error block with the source as plain code.
- `Limits` (and `parse(text, { limits })`) has six new caps: `maxYamlChars`, `maxPageYamlChars`, `maxYamlNodes`,
  `maxPageYamlNodes`, `maxAnimWork`, `maxPageAnimWork` (SECURITY.md).
- New export `UNTRUSTED_LIMITS`: `LIMITS` with smaller YAML and animation caps, for text nobody reviewed (a chat reply,
  a streamed message): its slowest pages parse about three to five times quicker. `LIMITS` stays the default
  and is sized for authored pages (SECURITY.md has both sets and their measured worst cases).
- Dependencies: `marked` is gone; markdown-it's runtime imports `entities`, `linkify-it`, `mdurl`, `punycode.js`
  and `uc.micro` are added (MIT, BSD-2-Clause).

## 0.6.1

A security fix: chart expressions now run on a real work budget. Format version 10 is unchanged; every fixture and the
Format page parse, check and render exactly as in 0.6.0.

### Fixed

- **One evaluation budget per `parse()` call** (SECURITY.md, "The evaluation budget"). The expression language
  promised its limits, but the step count started again in every evaluation (per definition, per series, per chart),
  operators and built-ins visited values without counting them, and only the outer length of a built-in's result was
  checked. Now steps, value slots and characters of text are charged before the work, from one page budget that every
  chart draws a part from; nested lists count what they hold. Over a cap: an error block and a problem for that chart,
  the rest of the page still draws, and no later chart restarts the spend.
- `check()` evaluates all control cases from one budget of its own; the LLM view reuses the page's evaluation; a reader
  moving a control gets a fresh budget of its own.
- Deep expressions, long chains of definitions and deeply nested lists give an error, never a stack overflow.
- Error messages that quote a value are short (text cut to 60 characters; a list is "a list of n"); a chart reports at
  most 10 definition errors (the rest are counted) in at most 2,000 characters.
- **YAML anchors and aliases**, whatever the anchors are named (front matter and charts, Bun's parser or one given to
  `setYamlParser`): at most 16 aliases per YAML text, checked before parsing; a parsed value may pass its text's length
  by at most one part's caps (an aliased string counts each time it is held); what aliases add is charged to the page,
  so many parts share one allowance. Front matter over it is ignored with a problem; a chart over it is refused.
- Everything a chart returns (`vars`, `x`, series and their names) is sized against its YAML text plus one part's caps,
  and what it repeats beyond what it paid for is charged to the page.
- Comparing two texts with `==` or `!=` pays for the characters compared; a definition key is read in one pass.
- Two regular expressions that could backtrack on author text are replaced by one-pass code with the same results.
- `check()` of a page over `maxInputBytes` returns its problems instead of throwing.

### Added

- `LIMITS` (and `parse(text, { limits })`): `maxEvalSteps` (100,000), `maxEvalValues` (50,000), `maxEvalChars`
  (50,000) for one part, and `maxPageEvalSteps` (300,000), `maxPageEvalValues` (400,000), `maxPageEvalChars` (400,000)
  for the whole page.
- `check()` has a budget of its own, eight times the page's; when it is spent the rest is a warning ("not every control
  value was checked"), not an error.

### Changed (the expression language, for input that was already broken)

- `range()` needs finite numbers; `fill()` of a count that is not a number is an error (it was an empty list);
  `text()` digits must be a whole number from 0 to 100 (an engine error before); `round()` digits must be finite.
- `constructor`, `toString`, `__proto__` and other names an object inherits are unknown names and unknown functions
  (they reached the engine's own objects before); `__proto__` may be an author's own definition.
- A chart result over a budget carries `limit: "part"` or `limit: "page"` next to `error`.
- A name has at most 64 characters, a definition key at most 256, a user function at most 16 parameters; a chart has at
  most 100 controls and a select at most 1,000 options. A control name over 64 characters is an error (it could not be
  used in an expression).
- A series name is shown to at most 200 characters, a series tone or kind to 20 (longer ones are cut with "…").
- **YAML merge keys** (`<<`), **tags** (`!`) and **directives** (`%`) are not read in a YAML text that also uses an
  alias: the front matter or chart is refused with a message saying so. Without an alias they are read as before.
  An alias counts wherever it is written, but only when an anchor with the same name start exists, so Markdown in
  values is never one. Next to a real alias, a "!" after a blank in a value (as in "x !y") is taken for a tag.
- `LIMITS.maxYamlAliases` (16): aliases one YAML text may use.

## 0.6.0

Format version 10 (SPEC.md section 11): a scene inside a scene, depth, lines that never cross, words never under 11 pixels,
candlesticks, free alignment grids, your own marks and prompts, and a banner that is gone. `FORMAT_VERSION` is 10;
`Document.format` says 10. A page that was valid in version 9 reads and draws as before, except one with a front matter
`banner:`, which `check()` now refuses.

### Removed (API change)

- **The banner.** Front matter `banner:` and the old `:::banner` are refused by `check()` (*banner was removed in format
  version 10: put the note in a callout under the title (> **Note:** ...), or drop it*); `parse()` ignores them and draws
  nothing. Removed from the API:
  - `Document.banner` (the field) and the exported `Banner` type;
  - the `Banner` slot (`Slots.Banner`, `DEFAULT_SLOTS.Banner`) of `DhDocument` / `DocumentView`;
  - `Ui.bannerKind` (the banner's words, in every language);
  - the CSS `.banner`, `.banner-<kind>`, `.banner-icon`, `.banner-kind`; a note about the whole page is a callout under
    the title.
  To move: drop `Banner` from your `slots`, and write `> **Note:** ...` under the title instead of `banner:`.

### Added (one bullet per new author word or part)

- **A scene inside a scene** (SPEC.md 6.12): `scene <id> "label" ... end` in the setup, `enter <scene> from <thing>`, `leave`.
  The caption shows the chip `Inside · <label>` (`Ui.inScene`, 6 languages); "All steps" nests under the step that enters.
- **Data structures** (SPEC.md 6.12): `map <id>: key: value, ...`, `buckets=<n>` (a hash table), `put <map> <key>: <value>`,
  `get <map> <key>` and `get <array> <index>`.
- **3D only** (SPEC.md 6.11): ```` ```animation 3d only ````, a scene with no flat form (a list of steps without WebGL).
- **`closed=hidden`** (SPEC.md 6.11): an inside not drawn until the story zooms in; zooms nest: `zoom into n1 n2`, `zoom out`
  (one level), `zoom out all`.
- **`lift <ids>` and `put back [ids]`** (SPEC.md 6.11, 3D only): a box rises with what it holds, the rest fades.
- **`labels=all`** on the fence (SPEC.md 6.11): keep every 3D label showing while a step plays.
- **`kind: candlestick`** (SPEC.md 3 and 7): `data: [[open, high, low, close], ...]`, lines on top, `y2`, controls; up and down
  take the theme's good and bad; the LLM view is `period | open | high | low | close`. New UI strings: `candleUp`, `candleDown`,
  `candlePeriod`, `candleWords`, `marksKey`.
- **Alignment grids of any size** (SPEC.md 3): 2 to 6 names on an axis, the axes may differ; `[colour]` on a cell;
  `region: <columns> / <rows> "label" [colour]`; `arrows: on`. The 2x2 and 3x3 refusals are replaced by *an axis may have 2
  to 6 names*.
- **Tier lists** say plainly that `tiers:` takes any names and any count (SPEC.md 3).
- **Own marks and prefixes** (SPEC.md 3.1): front matter `marks:` for a file tree and `prefixes:` for a terminal, each with a
  label, a theme colour and an optional `means`; only what a part uses shows. For every page of a host: the new `marks` and
  `prefixes` options of `parse()` (same shape; the page's own entry wins). `FileTreeBlock.marks`, `TerminalBlock.prefixes`
  and the `MarkDef` type carry them to the renderer; the LLM view reads a mark as its label and lists a custom prompt under
  the terminal. doccheck refuses an undefined mark, naming where to define it.
- **New CSS class** `.dh-turn`: a block with no height at the top of a part, where the hydration queue finds it.
- **Checks:** `src/core/readable.ts` (the story camera's focus), `src/core/route.ts` (line routes) and the line counts used
  by `test/animation-v10.test.ts`.

### Changed

- **Lines** (SPEC.md 6.8): lines on one side of a thing fan out from their own points; a line is straight where it can be, else
  at right angles with rounded corners, around what is in the way; none crosses another or doubles back; sends travel their
  connector; in 3D a line on one layer runs on the floor. doccheck warns when two lines must cross.
- **Words never under 11 px** (SPEC.md 6.8): the story camera never draws words under 11 pixels on any screen (version 9:
  a phone only); when what a step touches does not fit at that size, it frames the step's focus. Shaded edges on every
  screen; the narrow layout on a phone also when it keeps more steps whole.
- **3D labels** (SPEC.md 6.11): while a step plays only who takes part shows a label; the rest come back at rest.
- **Play starts at once** (SPEC.md 4) in the terminal and the animation, 2D and 3D.
- **The editor on a phone** (SPEC.md 4): the tree above the file (a closed drawer when long), code at 14 px, a pane of at
  least 8 lines, rows of 36 px.
- **Hydration order** (SPEC.md 11, ADOPT.md section 4): `hydrateDocument()` hydrates the heavy parts on screen first, one per
  task, the one scrolled to next, then in page order; a part the reader touches works at once. It also puts the class `js` on
  `<html>`, which the phone's first-paint rule needs: under 560 px an animation shows an empty stage until it has measured
  itself, instead of the server's wide drawing. On a slow phone the first drawing used to stay 12 to 15 seconds, now about
  one. A host that calls `hydrateRoot` itself gets the old behaviour (everything at once) and adds the class itself.
- `check()` reports a bad `marks:` or `prefixes:` definition, a front matter `banner:` and a mark nobody defined.

### Fixed

- A long name breaks after its own `-`, `_`, `.`, `/` or `:`, with no hyphen added; chips are sized from the measured width of
  their words (`seq 2001` fits); a token sent along a connector travels beside it, clear of its label and arrowhead; an
  arrow alone on a connector with no label draws on it, not as a second line.
- A line never dips under a box to come back into a side, and runs in the middle of the gap between two nested boxes.
- A chart's crowded category axis sets each label on one line, cut with "…", turned up to 90 degrees.
- 3D: meters (`level=`) are drawn; the gap between stacked layers grows on a phone; a floor line climbs over container slabs
  instead of through their walls; layer planes fade during a move into or out of a scene; moving chips step aside from words
  and other chips; no 3D word is under 11 px; labels of who takes part show inside a scene inside the scene.
- The code walk's fold bar is not dimmed with the lines out of focus, and its border shows on dark.
- 3D stages stay drawn: a page asks for WebGL once and gives the test context back at once, and a 3D stage holds its WebGL
  context only near the screen (before, about 45 test contexts at load pushed out the one on screen: a blank stage with
  floating words after a jump straight to a 3D scene). A lost context is taken again and redrawn.
- 3D on a phone: when the whole view would draw words under 11 px, the camera frames what the step touches; layer names
  keep their order and their plane; words hide while the camera flies into or out of a scene inside the scene; a 3D name at
  rest keeps off lines that do not end at its own thing; the 3D fit fills the stage (a turned scene used a third of it).
- 2D: the view slides to cut the fewest things, and every side where it cuts one is shaded; a tag rests nearer its dot.
- Meters are 7 units tall in an outlined track (a full one read as a line); in 3D they stand on the front face.
- A closed array, map or tree says what it holds in its title (`sorted ids · 4 items`) when it fits.
- The code walk's note keeps inline code in its sentence; the editor's step badge counts from 1; a walk or editor pane is
  as tall as its code (no floor of 6 or 8 rows; the phone editor keeps 8).
- Alignment grids: columns wide enough for two-line chips, labels kept inside their own cell, a swipe hint when a grid is
  wider than the page.
- Charts: whole-number ticks for counts, log axes ending on powers of ten, radar and polar grids that show on dark; the
  candlestick key wraps between items.
- A file tree row removed in its first step is tinted as removed, not as added.
- 3D "Show everything" pressed before the 3D stage is up (right after a jump, while three.js loads) is kept and done
  once the stage mounts; before, it was lost and the story's crop stayed (seven layers on a phone: the lower four layers
  below the stage). On a phone, a 3D story view cut to what the step touches slides to keep within the scene: no empty band
  on one side while the other is cut. Only the nearest layer off each edge keeps its name, with an arrow pointing off the
  stage (the others piled at the edge, away from their planes). A 3D name on the stage is not cut at its side.
- 3D labels: a `camera` line makes its targets take part only in a step that does nothing else (before, a camera target
  kept its label in every later step), and a connector's label needs a send along it or both ends taking part (one end was
  enough). Lifts nest: a thing inside a lifted one may rise again; only the innermost lifted things stay strong. The
  Kubernetes sample lifts each box it zooms into and puts each back on the way out; the kube-proxy sample opens with the
  nodes only and adds the service at the step that calls it.

## 0.5.1

- Licence: MIT. Adds the `LICENSE` file; `package.json` `license` is `MIT`. No code or format change.

## 0.5.0

Format version 9 (SPEC.md section 11): more control over animation for the author, and fixes to how scenes move.
`FORMAT_VERSION` is 9; `Document.format` says 9.

### Added (animation words; SPEC.md 6.5, one example each)

- **Beats:** a line `then` in a step starts the next beat; what comes after it waits for what came before. A thing
  added in one beat can move in the next. At most 6 beats. `Compiled.beats[k]` holds the frames at the end of each
  beat but the last; `Fx.beats`, `Fx.sendBeat`, `Fx.sayBeat`.
- **Pace:** `pace slow` / `pace fast` in a step, ```` ```animation pace=slow ```` for a whole scene.
- **Emphasis and placement:** `spotlight <id> ...` dims everything else for one step; `say <id> above: text` (below,
  left, right); `move <id> to <c> path=arc`.
- **Camera:** `camera <id> close` / `far`, `turn=front|left|right|back`, `tilt=low|mid|high|top` (3D; 2D uses close and
  far). The camera glides between steps; it is clamped above the planes and outside blocks, never refused for that.
- **Tokens:** a token can wait in a container (`token t "x" in q`, `move t into q`); `split msg into 4 "seg"` and
  `merge msg`; several ids in one move are one hop (`move a b c to x`); `drop <token> [at <thing>]`;
  `send ... as <id>` keeps the sent token; `pop q to x` takes a token from a queue.
- **Insides:** `closed=yes` on a container draws its inside faint and without words; `zoom into <id>` flies in and
  opens it, `zoom out` closes it (a semantic zoom: nothing around it moves).
- **LLM view:** what tokens do is listed under each caption (`msg splits into: seg 1, ...`, `ha -> q: seg 4, dropped
  there (lost)`, `zoom into r`); a closed thing says `closed` in the setup line. Scenes that move tokens now show those
  moves in their LLM view.
- **Checks:** `src/core/still9.ts` `stillCheck(compiled)` lists things that move although their step did not change
  them. doccheck refuses the new words used wrongly, each with the fix (SPEC.md 6.7).

### Changed (how scenes are drawn; SPEC.md 6.8)

- **Things a step does not change stay still.** In a group, a grid, a graph and the stage, a thing that leaves keeps
  its place empty; two things never there together share one place. Layouts change for every scene where something
  came or went (positions of untouched things no longer close up). Data structures and trees still close up.
- **Lines have room:** at least 32 units of line; things a line joins are laid out 38 apart (was the size's gap, 18
  for size m), lists and buckets 38. Scenes with joined neighbours get wider.
- **The laptop view never cuts a thing in half** at the stage's edge (nor a container that would fit, a heading or a layer's
  name; a close-up may cut its neighbours), and never runs past the scene on one side while it cuts it on the other.
  `close` draws things at most 2 times natural size.
- **One-line hint:** the line under the stage is one line (short on a phone) with a `?` button for the whole text.
  New UI strings: `hintShort`, `hintShortOn`, `hintShort3d`, `hintShortOn3d`, `howTo` (6 languages).
- **3D:** the camera stays above every shown plane and layers in the way fade; a scene with no declared layers stands
  on one floor in 3D (its contents no longer hang under their container); a lit container lifts its contents; a
  moving token's label keeps its offset while it moves (no jumps or flicker); 3D names take their spots in order and
  fade to a ghost when there is no room. A 2D scene opened in 3D is seen from nearly in front. A lit thing's name is
  underlined (it was boxed) and its ring hugs its own foot (it lay on the floor, offset). A speech bubble keeps the
  spot it appeared in.

### Fixed

- The fence's `fill=` was never passed to the scene (it is now, with `pace=`).
- A token's `split` and `merge` put the pieces into the stage's own row.

## 0.4.0

### Changed

- **Changed: anchors follow GitHub's slug rule.** A heading's id (`doc.headings[].id`, the `id` of a Markdown `h`
  block, the table of contents' links, the `id` and the `#` link in the rendered HTML, the `Heading` slot's `id`) is now
  what github.com gives the heading (`github-slugger` 2.0.0, SPEC.md section 1): lower case, punctuation dropped, each
  space becomes `-`, unicode letters kept. Before, any run of non-letters became one `-`, the slug was cut at 80
  characters, and a repeat got `-2`, `-2-2`. **Rendered anchors that change** (the old one stops working):
  - A heading with punctuation inside a word: `cyan.yaml` is `#dh-cyanyaml` (was `#dh-cyan-yaml`); `A host's own block`
    is `#dh-a-hosts-own-block` (was `#dh-a-host-s-own-block`); `v1.2` is `v12` (was `v1-2`).
  - A heading with punctuation and a space: `Case: big file` is `case-big-file` (same as before), but `C++ / C#` is
    `c--c` (was `c-c`), and a run of spaces is a run of dashes.
  - A repeated heading: `x`, `x-1`, `x-2` (was `x`, `x-2`, `x-2-2`). The numbering counts every heading of any level, and
    a tab or accordion title (it has no id) counts too, as on GitHub.
  - A heading over 80 characters is no longer cut.
  - Anchors that do not change: a heading of plain words (`Why this way` is `why-this-way`), the `dh-` prefix, a
    unicode heading without punctuation.
  - The text read: an image in a heading adds nothing to the id (its alt is still the shown text); raw HTML tags add
    nothing; `:kbd[]`, `:mouse[]` and host inline references read as their source text; numeric character references
    and `&amp; &lt; &gt; &quot; &apos; &nbsp;` are decoded; a code span is its source text.
  - A heading with no slug characters (`!!!`) gets the id `S` when `idPrefix` is empty (the prefix alone otherwise).
  - **Links**: a prose link `[x](#frag)` is treated as before (the `idPrefix` is put before the fragment unless the
    fragment already begins with it). Write the GitHub anchor (`#cyanyaml`). A link to an old anchor
    (`#dh-cyan-yaml`, `#dh-a-host-s-own-block`) now points nowhere, and an old repeat link such as `#dh-x-2` (the
    second repeat) now reaches the third `x`: check every link to a repeated heading; and a stored link to `#dh-cyan-yaml` in a
    page's own text must be edited. Persisted `Document` JSON keeps its old ids until the page is parsed again.
  - **Fixtures**: of the example site only the pages of two fixtures change, `#dh-a-host-s-own-block` becomes
    `#dh-a-hosts-own-block` (host-block) and `#dh-3d-not-only-code-a-building-s-floors` becomes
    `#dh-3d-not-only-code-a-buildings-floors` (format 61).
  - A heading in a code walk step note or in the banner no longer takes an id or a number from the page's counter
    (before it could shift the numbers of the repeats on the page).
  - **New warning**: when a heading and a part (or a tab or accordion item) get the same id, `problems` has a `warn`
    naming both. `cyan.yaml` and a part `#cyanyaml` now clash, which they did not before.
  - **Known differences from github.com** are listed in SPEC.md section 1 (named references beyond six, emoji shortcodes,
    reference links defined elsewhere, `:::llm` headings, two letters `github-slugger` lower-cases differently).
  Nothing else changes: on every fixture the LLM view (it prints no ids), the checks, `format` (still 8) and every other
  field of the parse tree are byte-equal to 0.3.0.

### Added

- **`slug(text)`** exported from `durian-hypermedia`: the one anchor rule (GitHub's), for a tool that links to or checks a
  heading anchor. SPEC.md section 1 states it.
- Dependency `github-slugger` 2.0.0 (exact version, the one doccheck pins).

## 0.3.0 (git tag v0.3.0)

A host can draw the Markdown elements itself, and the renderer runs under Trusted Types
(`require-trusted-types-for 'script'`). No change to the format (still version 8) or to the `Document` shape's number
(`ast: 1`; one optional field added).

### Added

- **Markdown slots** on `DocumentView` / `DhDocument` `slots`. They have no default: without one the renderer draws
  the element exactly as in 0.1.0.
  - `Code` gets `{ lang, text, meta, hl }` for a fenced code block (not a part): the host's colours, Copy button, references.
  - `InlineCode` gets `{ text }`.
  - `Link` gets `{ href, title, external, children }` for every link the URL policy let through. With the slot given,
    nothing sets `target`; the default renderer still opens external links in a new tab.
  - `Table` gets `{ align, head, rows, headText }`: the parsed header and rows, each cell drawn as React children (no
    HTML), and the header as plain text for phone row labels.
  - `Heading` gets `{ depth, level, id, text, children }` (`level` is after `demoteHeadings`).
  - `Mermaid` gets `{ src, title, step, active }` and draws one step of a mermaid diagram. With it given, the mermaid
    part never loads mermaid or DOMPurify.
- **`demoteHeadings`** on `DocumentView` / `DhDocument`: adds n to every Markdown heading's level (at most h6), so a
  message's `#` sits below the host's own headings.
- **`parse(text, { frontMatter: false })`**: a leading `---` block is Markdown (a rule and the text after it), not
  front matter; line numbers stay the same. `llmView` and `check` take the same option.
- **`durian-hypermedia/react/strict`**: every part, for pages under Trusted Types. Its mermaid part is
  `HostMermaidPart`: it imports neither mermaid nor DOMPurify, draws each step with the host's `Mermaid` slot, and
  without one shows the diagram's source as text.
- **`durian-hypermedia/react/mermaid-host`**: `HostMermaidPart` alone.
- **`meta` on Markdown code blocks** in the tree (`{ t: "code", lang, meta?, text }`): the info string after the
  language, only when there is one.
- **`inlineText(c)`**: the plain text of an inline tree.
- **Tests.** `test/slots.test.tsx`: each slot, heading demotion, front matter off, code walk notes, mermaid drawn by the
  host, and every fixture through the strict entry. `test/trusted-types.test.ts`: the strict entry's whole import
  graph (dependencies included, React left out) holds no mermaid, no DOMPurify and no HTML-string sink
  (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `createContextualFragment`,
  `document.write`, `srcdoc`), with a control on the full entry. `bun run tt`: every fixture (85 pages) rendered in
  headless Chrome by the strict entry, in the browser only, under `require-trusted-types-for 'script'`: 0 violations;
  a control page whose plain-string `innerHTML` must be refused proves the check sees violations.

### Changed

- **Code walk notes are React children**: the parsed inline tree, drawn by the renderer, so the `Link` and
  `InlineCode` slots reach notes too. They no longer go through `dangerouslySetInnerHTML`. A note's external link now
  opens in a new tab like every other link (in 0.1.0 it did not).

### Removed

- The legacy `Tabs` component with an `html` prop (`src/ui/parts.tsx`). No entry used it; `TabsPart` draws parsed
  blocks. Nothing under `src/` sets an HTML string any more.
- The internal `inlineHtml` helper (`src/markdown.ts`; it was never exported from an entry).

### Known limits

- The full entry (`durian-hypermedia/react`) still draws mermaid in the page when no `Mermaid` slot is given. Under
  Trusted Types the browser refuses mermaid's own `innerHTML` (4 fixture pages; see
  `bun scripts/csp-check.ts --trusted-types --full`): the diagram's source stays on the page. Use the strict entry or
  the slot there.
- Licence: still to be decided; no LICENSE file in this release (README, "Licence").
## 0.2.0

### Added

- **`texts` on every animation block** of the parse tree (`Document`, the JSON that `dh json` prints): an array of strings,
  the labels, captions, say texts and note texts the scene compiler reads, in story order (SPEC.md section 6.11).
  A scene with none has `[]`. Additive: no field is renamed or removed, and every other part of the output is
  byte-equal to 0.1.0 (`ast` stays 1).
- **`animationTexts(block)`** exported from `durian-hypermedia`: the same list for an `AnimationBlock`, compiled from
  `block.anim`, so a tool never reaches into scene internals and a block from older JSON still works.

### Changed

- `AnimationBlock` now has a required `texts: string[]` (type level: code that builds an `AnimationBlock` by hand must add it;
  `parse()` always fills it). `animationTexts` takes any block with an `anim`, so a block read from 0.1.0 JSON still works.
- This package is now the source of `src/core`, `src/ui` and `SPEC.md`. The file headers say so; `scripts/sync.ts`
  (a copy from the first private prototype) is frozen and no longer to be run.

## 0.1.0 (first public version; git tag v0.1.0)

### Added

- **The format**: SPEC.md (format version 8): plain Markdown plus fenced parts (terminal, file tree, editor, code walk,
  chart, mermaid, animation, tier list, alignment grid) and `:::` containers (tabs, accordion, human, llm).
- **The parser**: `parse(text, options)` to a typed `Document` (`ast: 1`), pure: no DOM, no files, no network; runs in
  Bun, Node, a browser or a worker (outside Bun, set a YAML parser once with `setYamlParser`).
- **The LLM view** `llmView(doc)` and **the checks** `check(doc)` as functions.
- **Safety**: raw HTML shown as text; a URL policy hook for every link and image; caps on input size, block count,
  nesting depth, animation things and steps, chart points and items, each giving an error block; mermaid drawn strict
  and cleaned; ids prefixed. A hostile fixture set with a test per attack.
- **Colours for code** on the server: `highlight(doc)` from `durian-hypermedia/server`.
- **The React renderer** (React 18 and 19): `DhDocument`, `DocumentView` with only the parts you pass, one entry per
  part, hydration helpers. No eval, no WebAssembly, no network in the browser; proved under a strict CSP.
- **Theming**: every token documented in THEME.md, scoped under `.dh-doc`; `variant` (with `flat` and `bold` as
  examples), `slots` for the chrome, `theme`, `motion="off"`; `prefers-reduced-motion` honoured everywhere.
- **Host extensions**: `defineBlock` / `registerBlock` for the host's own fenced blocks (parse, LLM text, check,
  component) and `defineInline` for its own inline references.
- **Pinning**: `VERSION` export; releases are git tags `v<version>` (ADOPT.md section 0).
- **Mermaid labels** are plain SVG text (`htmlLabels: false`), so the cleaned SVG keeps them and holds no foreignObject;
  a browser test checks that a flowchart's labels survive.
- **Fixtures**: one page per part and option, made from the format's samples, plus hand-written and hostile pages.
- **An example site**: every fixture, server-rendered and hydrated, with a style and theme switch.
