#### Sparkline in a sentence (`:spark[...]`)

```
Sign-ups were :spark[120,135,128,160,182,171,205] this week, and errors fell to :spark[14,12,15,9,7,4,3 bar good].
```

- `:spark[3,5,2,8,9]` draws a tiny line the height of the text; `:spark[3,5,2,8,9 bar good]` makes bars and sets the colour. The numbers are joined by commas; then, optionally, `line` or `bar`, and one colour word (`c1` to `c8`, `acc`, `good`, `warn`, `bad`, `muted`). Optional words after them: `last`, `min`, `max` mark the last, lowest and highest value (a dot on a line, a stressed bar on bars; a line always shows its last dot), `ref=5` draws a dashed line at 5, `band=3..6` a soft strip from 3 to 6 (the scale widens to hold them). Example: `:spark[3,5,2,8,9 bar good max ref=5]`. Hover, focus or tap it for the numbers; it is plain inline SVG with the numbers in its label.
- It is a part of a sentence: it is read in a paragraph, a list item, a quote, a callout or a table cell, and never inside inline code, a link, an image, a heading or an HTML tag (there it stays as written).
- **LLM view:** `(3, 5, 2, 8, 9)`; with `ref=5` or `band=3..6`: `(3, 5, 2, 8, 9; reference 5; band 3 to 6)`. The points (`last`, `min`, `max`) are not in it: the numbers say them.
- **Caps:** `sparkValues` (200; 100 in UNTRUSTED_LIMITS) numbers in one sparkline.
- **doccheck refuses:** fewer than 2 numbers, a word that is not a number, a style, a colour or one of `last min max ref= band=`, a `ref=` that is not a number, a `band=` that is not two numbers like `3..6`, more numbers than the cap. A wrong sparkline stays as written text.
