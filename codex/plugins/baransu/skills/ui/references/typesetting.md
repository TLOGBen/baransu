# Typesetting — text that gets read to the end

Read this before setting a page that has running text, or any Chinese. The numbers are where to start; the screenshot decides. Name the ones you settle on in the plan: for each role its size, weight, line height, letter spacing and line length.

## Space does the grouping

Shrink the page until no word is legible. Titles, paragraphs and sections must still be told apart, by the pattern of ink and gaps alone.

- The gap between two groups is at least twice the gap inside one: a setting's name and its description 4 px apart, two settings 24 px apart.
- A heading belongs to what follows it, so the space above it is about three times the space below it. With that done, a small heading can share the size and weight of bold body text and still read as a heading.
- Size, weight, colour, indent and distance each signal rank. One or two of them are enough for any step; all of them at once make everything shout.
- Reach for weight before colour when something needs to stand out in text.

## Line length, line height and density

These move together. A longer line needs more line height, because the eye travels further back; a larger size needs less, because the same ratio leaves a bigger hole.

| | Latin | Chinese |
|---|---|---|
| Line length, body | 45–80 characters (`max-width: 65ch`) | 35–45 characters (`max-width: 40ic`) |
| Line height, body | 1.45–1.6; a serif slightly more | 1.6–1.8 |
| Line height, display | 1.0–1.15 | 1.2–1.35 |
| Letter spacing, display | −0.02 to −0.04em | 0 |
| Smallest size | 11 px | 12 px; the strokes close up below it |

- `ch` and `ic` follow the font size, so the line keeps its length when the size changes. Tables, figures and code may run wider than the text column.
- Write line height without a unit. A fixed pixel value stays behind when the size changes, and a tight one inside `overflow: hidden` cuts off descenders.
- A block that looks too dark needs more line height or a lighter weight, not a paler colour. A variable font has the weights in between, such as 450.
- On a phone the text keeps 16–20 px of margin on both sides.

## Sizes

A page people read or look at wants steps far enough apart to see at a glance: 1.25 or more between neighbours, and a display size three to five times the body on a poster-like screen. 22 px over 16 px is no hierarchy.

An interface people work in wants the opposite: many small steps close together (11, 13, 14, 15 px, with Chinese starting at 12), each with a fixed job such as label, log line, panel title or answer. There weight, colour and position carry the rank.

The same `font-size` does not look the same in two typefaces, since each draws its letters at its own height inside the em box. When two sit on one line, match what the eye sees: inline code in a monospace face beside 16 px body is usually right near 14 px.

Figures that line up or change in place take `font-variant-numeric: tabular-nums`. In menus, codes and version numbers, check that `I`, `l` and `1` differ in the chosen face.

## Where lines break

- Headings: `text-wrap: balance`. On a landing page with fixed copy, break by meaning instead: one sentence or phrase per line, even when the lines come out uneven.
- Body: `text-wrap: pretty`, so the last line is not a single word or a single character.
- Keep a number with its unit (`128&nbsp;GB`). Never fix a break with `<br>` in text that reflows.
- Latin body is set ragged right; justified, a narrow column opens rivers. Chinese characters share one width, so justified Chinese is fine.
- Chinese breaks between any two characters, so a word can be cut in half. In fixed display copy, look at the wide, medium and phone widths in turn and wrap the words that get cut in `white-space: nowrap`, from the first line down, since each one moves the lines after it. In lists and user content leave the breaks to the browser.

## Chinese in Taiwan

- `lang="zh-Hant-TW"` on `<html>`, and `lang="en"` on runs of English. Han characters share code points across regions, and without the tag the browser may draw the Simplified or Japanese shapes.
- Name a Traditional Chinese face in every stack, after the Latin one: `"<Latin>", "<TC web font>", "PingFang TC", "Microsoft JhengHei", sans-serif`. A stack holding only a Latin or a Simplified face falls back character by character, and one line shows two weights.
- The Chinese face carries most of the page, so choose it for the subject as deliberately as the Latin one. Google Fonts serves these already sliced: Noto Sans TC, Noto Serif TC, LXGW WenKai TC, Huninn (rounded), Cactus Classical Serif, Chocolate Classical Sans, and Chiron Hei HK and Chiron Sung HK, whose shapes follow Hong Kong.
- Emphasis is weight. Chinese has no italic, and the browser's slanted one is a distortion: reset `em` and `i`.
- Punctuation is full width, and Traditional faces put 「，。」 in the middle of the square. A display line that ends in 「。」 therefore looks off centre: drop the mark, or leave it out of the width being centred.
- Between Chinese and Latin letters or figures there is a small gap, at most a quarter of a character. `text-autospace: normal` draws it without changing the text. Where the copy already has typed spaces, keep them; use one method across the page.
- Latin letters beside Chinese often look small, low or heavy. Enlarge them a little, and lower their weight if they then look dark.

## Font files

- A Latin face is tens of kilobytes; a Chinese one is megabytes. Fixed copy: subset it to the characters used. Changing copy: slices by `unicode-range`, as Google Fonts serves them. One character costs its whole slice, so the 「中」 on an English page's language switch takes a system font.
- A fallback with other widths rewraps the text when the web font arrives. Match it with `size-adjust`, `ascent-override` and `descent-override` in its own `@font-face`.
