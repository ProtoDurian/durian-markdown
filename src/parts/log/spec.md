#### Log

Each author highlight has a short marker (`H1`, `H2`, …). The same marker appears on its lines, in the highlight options and in the key with its full reason. Tap the highlighted line or its marker (or focus the line and press Enter) to open a card with the full reason and **Show only these lines**. This action clears the other filters and keeps that highlight; **Show all lines** removes the highlight filter. Multiple markers remain available when highlights overlap. Full reasons are in the card and key, rather than repeated on every line.

**One options menu.** On the page a live log shows only its title and labels, the search box, the line count and the lines. An **Options** button beside the search opens everything else: the level chips (small, with their counts), the time display and zone, **Wrap long lines**, the highlight list (each with its reason; tap one to open its card) and the key. On a laptop it is a popover under the button (Esc, a click outside or Tab away closes it); on a phone (600 px or less) it is a modal sheet at the bottom (a backdrop, focus kept inside, Esc, the close button, the backdrop or Back closes it). The button shows a count of the settings that differ from the author's. **Reset settings** puts the author's back. A static log has no menu: the highlight list and the key stay on the page.

Opening a highlight moves keyboard focus to the card heading; **Close highlight** returns it to the line, marker or option that opened it. The card sits outside the numbered log list. Each highlighted line points to its marker's description for screen readers.

`wrap=on|off` sets the author's default for log lines; default `on`. **Wrap long lines** in the options menu lets a reader change it. With wrap off, the lines scroll sideways inside the log. The LLM view states an explicit wrap setting and keeps each highlight's marker and full reason.

`time=as-written|time|datetime|relative` sets how each line's time is shown (default `as-written`: the text the log wrote). `time` is the clock only (`18:09:03`), `datetime` is `2026-11-20 18:09:03`, `relative` counts from the first line (`+1.25s`). `zone=local|utc|<name>` is the zone for `time` and `datetime`: `local` is the reader's own zone (the default; the build and a static page use UTC), `utc`, or a zone name such as `America/Los_Angeles`. A stamp with no zone mark is read as UTC. A bare clock with no date (`10:09:03`) cannot move to another zone; it is shown as written, and `relative` still counts it. Fractions the log wrote are kept to the millisecond. The reader changes both in the options menu, which lists every zone the browser knows. The log's text and the LLM view stay as written; the LLM view says which display was set.

```log labels="app=shop" title="Checkout"
2026-11-20T10:00:00Z info request status=200
2026-11-20T10:00:01Z error timeout status=504
@highlight |= "timeout" [bad] "the request timed out"
```

Reads JSON, logfmt and time/level/message lines. Consecutive repeated lines fold (fold=off disables it). Level chips, as-written or relative times, matched-word marks, author highlights and a reader LogQL box are included. The **key** (in the options menu; under the lines in a static log) names what the colours and marks mean, and only what occurs in that log: each level that has a line (a coloured level word and what it means), each author highlight (its colour and its reason), the mark on words the search matched (not in a static log, which has no search) and the ×N chip when the log has folded repeats. @highlight accepts a LogQL filter or line 3-5, optional colour word and a quoted reason. llm=highlights keeps matching lines and two nearby lines; otherwise the LLM reads highlights first and the log as written, folding repeats.

The LogQL subset supports selectors, literal and non-backtracking regex line filters, json/logfmt parser stages and field comparisons (including durations and bytes), joined by and, or or comma. Metric queries and unsupported stages are refused by name. Every reader query receives a new budget.

Caps: logLines 5000 (2500 strict), logQueryChars 2000 (1000), logReaderQueryChars 500, logQueryDepth 100 (50), logQueryResults 10000 (5000), logRegexChars 2000, logRegexProgram 4000 (2000), logRegexRepeat 200, logQueryJsonChars 100000, logReaderSteps 200000 (100000), logReaderValues 400000 (200000), logReaderChars 1000000. Hosts may lower each. All author work shares the page budget.

Doccheck refuses an empty log, unknown option, too many lines, bad filter or unsupported query stage, invalid highlight, missing or empty reason, unknown colour, reversed or zero line range, highlight past the end, highlight matching no line, and work over the budget.

Rows expose data-span and optional data-trace, accept keyboard focus and show a Show span action when the trace marks them data-trace-linked=1. The action dispatches dh-trace-focus on document with span and trace.
