# PGPuzzles

Animated puzzles about how Postgres behaves. You step through a real run, predict what happens next, then watch your prediction play out next to what Postgres did.

The site is plain static files. It has no server, accounts or tracking. Your progress stays in your browser.

## Run it

You need [Bun](https://bun.sh).

```sh
bun install
bun run build     # writes dist/
bun run preview   # serves dist/ on http://127.0.0.1:4173
bun test
```

`dist/` uses relative links only, so it works at the root of a domain and in a sub-folder.

## How a puzzle is made

Each folder in `puzzles/` holds one puzzle:

- `puzzle.yaml`: the scene, question, options and explanations
- `proof/`: the script, its real output, and `run.sh` to repeat it
- `*.scenario.sql` and `*.trace.json`: the scenario and its recording

The animation is built from the recording, and the tests check that the two agree. To record a scenario you need Docker. See [tools/recorder](tools/recorder/README.md).

## Credits

- The recorder is adapted from [pgtrace](https://github.com/harshpreet931/select-from-everything/tree/main/tools/pgtrace) by Harshpreet Singh and contributors, under the [MIT licence](tools/recorder/LICENSE).
- The fonts are [Martian Mono](https://github.com/evilmartians/mono) and [Tektur](https://github.com/hyvyys/Tektur), both under the SIL Open Font License.

PGPuzzles isn't affiliated with the PostgreSQL project.
