# PGPuzzles

Puzzles about how Postgres behaves. You step through a real run, predict what happens next, then watch your prediction play out next to what Postgres did.

**[Open the puzzles at pgpuzzles.grecil.in](https://pgpuzzles.grecil.in)**

[![A puzzle with the SQL statements on the left and the stored rows on the right](docs/puzzle.png)](https://pgpuzzles.grecil.in)

The puzzles are grouped by topic, and each page has the address `/topic-name/puzzle-name/`. The topics so far are row versions, snapshots and concurrent updates. Their puzzles use the same small bank as an example.

The site is plain static files, with no server or accounts. Your progress stays in your browser. Visits, and how often each puzzle is started, solved or missed, are counted with [GoatCounter](https://www.goatcounter.com). It uses no cookies and stores no personal data.

## Where the puzzles come from

The puzzles are based on real chats I had while learning how Postgres works. I used AI to draft the text and to build the site. Every run was recorded on a real Postgres, and the build fails if a recording doesn't match its puzzle's answer. Each answer also links to the Postgres docs or source code.

If you find a mistake, please [open an issue](https://github.com/Grecil/pgpuzzles/issues).

## Run it

You need [Bun](https://bun.sh).

```sh
bun install
bun run build     # writes dist/
bun run preview   # serves dist/ on http://127.0.0.1:4173
bun test
bun run cards     # redraws the share pictures whose words changed (needs Edge or Chrome)
```

`dist/` uses relative links, so it works at the root of a domain and in a sub-folder. The one exception is `404.html`, because a host shows it for any address. It expects the root of a domain, unless `SITE_URL` names a sub-folder.

Three settings are optional when you build:

- `SITE_URL`: where the site will live, such as `https://example.org/puzzles`. It turns on the share pictures, which need a full address, and tells `404.html` where the site starts. It also adds what search engines and AI agents read: canonical links, structured data, `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt`. The last one holds every puzzle with its answer.
- `SOURCE_URL`: the public repository. It adds a link to the source code in the footer, and links for reporting a mistake that lead to its issues.
- `REPORT_URL`: another place where readers can report a mistake.

## Publish it

[.github/workflows/pages.yml](.github/workflows/pages.yml) tests, builds and publishes the site on GitHub Pages after every push to `main`. It needs one setting: under Settings → Pages, choose "GitHub Actions" as the source.

To use your own domain, enter it on the same settings page and point its DNS record at GitHub. The workflow reads the address from there and sets `SITE_URL` and `SOURCE_URL` itself. Run the workflow again after you change the domain or turn on HTTPS.

## How a puzzle is made

Each folder in `puzzles/` holds one puzzle:

- `puzzle.yaml`: the scene, question, options, explanations and docs links
- `*.scenario.sql`: the script that runs on a real Postgres
- `*.trace.json`: the recording of that run, which the steps are drawn from

To add one:

1. Write the scenario and record it with `bun run record <file>`. You need Docker. See [tools/recorder](tools/recorder/README.md).
2. Write `puzzle.yaml`. Copy an existing one, such as [four-versions](puzzles/four-versions/puzzle.yaml).
3. Add its id to a topic in [site/topics.yaml](site/topics.yaml). That file sets the order of the puzzles and the skills in each topic.
4. Run it 20 times with `bun run record <file> --repeat 20`. The count is kept in `puzzles/runs.json`.
5. Run `bun run build`, `bun run cards` and `bun test`.

### What goes in puzzle.yaml

- `at` is a step in the recording, and `do` lists the statements that ran since the last picture.
- `{T1}` becomes a transaction's number and `{Ben.2@7}` becomes the one that made Ben's second version at step 7. Never type these numbers by hand.
- `expect` says what the recording must show for the answer to be right. The build fails if it doesn't.
- `key` is the letter of the right option. Spread the letters evenly.
- Every wrong option needs the belief behind it, what's true in it, where it breaks, and a `replay` that plays it out up to that point.
- `next` on a wrong option names a puzzle about just that step. The site only offers it if it comes earlier in the order.
- `bridge` is the sentence that leads on to the next puzzle.
- `approved_by` and `checked_by` say who has looked at it.

### Which puzzle comes next

The rules are in [site/path.ts](site/path.ts). The puzzles run in order. After a wrong answer, a reader may be offered a smaller, earlier puzzle first. The topic page also shows how the reader is doing with each skill. A skill counts as known once two different puzzles were answered right and sure, at least one of them without a fresh explanation.

## Licence

PGPuzzles is under the [MIT licence](LICENSE). The recorder and the fonts keep their own licences, listed below.

## Credits

- The recorder is adapted from [pgtrace](https://github.com/harshpreet931/select-from-everything/tree/main/tools/pgtrace) by Harshpreet Singh and contributors, under the [MIT licence](tools/recorder/LICENSE).
- The fonts are [Martian Mono](https://github.com/evilmartians/mono) and [Tektur](https://github.com/hyvyys/Tektur), both under the SIL Open Font License.

PGPuzzles isn't affiliated with the PostgreSQL project.
