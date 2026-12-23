# candidate-selection — which search result is read

The four keyword lanes — `--web`, `--gh`, `--x`, `--topic` — share this rule; their own files give only how they search and what a candidate looks like.

- **Take the first.** The pick is the first candidate under the lane's own order that has a `url`, read in the same turn through the lane's handoff. Say it before fetching: 「此處採預設：取第 1 名 — {title}」. When it cannot be read, say so and take the next one.
- **Never re-rank.** No scoring and no local reordering（搬運不審判）: the order is the search's own, so the user can see why this one was taken.
- **List the rest.** After the content, or after the save report, list the candidates that were not read, in order, seven at most, one line each: the title, a few words from `description`, and `$baransu:read <url>` to fetch it. A single candidate needs no list.
- **The user chooses first when they asked to**（「列給我挑」「先給我看有哪些」）: show the list, fetch nothing, and end the run there.
- **Nothing found** — the lane's own message, and nothing is written.

Only a candidate that was read becomes material; the search page and the other candidates are never written to disk.
