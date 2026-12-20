#### Citations (`[@key]` and `references`)

- **Reading a numbered mark:** hover, focus or tap opens its reference. A screen reader gets the reference through the mark's description. The mark highlights its reference row; hover, focus or tap on the reference number highlights the citations back and shows the entry in a floating tooltip. The key keeps the same bracketed number. Escape or a tap elsewhere closes the card or tooltip; no page content moves.
- A temporary tooltip appends its description ID to the citation's permanent reference description and restores the original attribute exactly when it closes.

````
Marks make a study easier to read [@smith2020, p. 12], and two together [@smith2020; @lee2019].

```references
- id: smith2020
  author: Smith, Jane; Lee, Kim
  title: A study of marks
  in: Journal of Studies
  year: 2020
  volume: 12
  pages: 10-20
- id: lee2019
  author: Lee, Kim
  title: Notes on lists
  type: web
  publisher: Example Press
  year: 2019
  url: https://example.com/notes
```
````

- **In the text:** `[@key]`, `[@key, p. 12]` (a locator after a comma) and `[@a; @b]` (several). By default a mark is short and numbered, `[1]`, in order of first cite (the style called `ieee`); in apa and chicago it reads `(Smith & Lee, 2020)`. Never inside inline code, a code block, a link or a heading.
- **The list** is a ```` ```references ```` block (small YAML, one entry per `- id:`); `style=ieee|apa|chicago` (`ieee`, the numbered `[1]` style, is the default; before 0.12.0 the default was apa, so a block that names no style now shows numbers: add `style=apa` to keep the old look). Entry types: `article`, `book`, `chapter`, `web`, `report`, `talk`, `software`. Fields: `id`, `type`, `author` and `editor` (names joined by `;`, "Family, Given" or "Given Family"), `title`, `in`, `year` (four digits, or `2020a`), `volume`, `issue`, `pages`, `doi` (bare), `url` (http or https), `accessed` (`2026-11-20`), `publisher`, `place`, `edition`, `version`, `number`, `note`. Every value is read as text, so `10-20` and `2020` stay as written. The list is drawn where the block is, in order of first cite for the numbered default and sorted for apa and chicago, each entry with "cited N times" and a link back to each mark.
- **A mark** is a button: hover (after a short wait), focus or tap opens one card with the full entry, "Open source" (its DOI or url) and Copy; Esc closes it. On a phone the card is a sheet at the bottom.
- **The card** is the package's one compact card (13 px, as wide as its entry up to 300 px, 8 px corners, a 1 px edge, a soft shadow), the same look as every chart, venn, note and glossary card.
- **The formatter is the package's own** (the three styles, seven types, nothing else); a citation-style engine is not bundled.
- **LLM view:** the marks as written, and the list as `References:` then `- [id] formatted entry`.
- **Caps:** `referencesEntries` (400; 100 in UNTRUSTED_LIMITS) entries, `referencesAuthors` (30; 12) authors in one entry, `referencesText` (600; 300) characters in a title, publisher or note, `referencesCites` (2,000; 500) cites on a page.
- **doccheck refuses:** a cite of a key not in the list (it names the nearest key), a cite with no `references` block, a reference with no `title` or no `author` (a `web` one may give a `publisher`), a duplicate id, an unknown type, key or style, a year that is not four digits, a DOI that is a link, a URL that is not http or https (no `data:`, `blob:`, `javascript:`), two `references` blocks. **Warns:** a reference never cited; a missing `year` (it shows "n.d."). A refused mark stays as written.
