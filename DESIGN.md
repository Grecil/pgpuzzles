---
name: PGPuzzles
colors:
  background: "oklch(0.195 0.042 272)"
  surface: "oklch(0.155 0.034 272)"
  well: "oklch(0.12 0.026 272)"
  pattern: "oklch(0.42 0.07 272)"
  border: "oklch(0.34 0.045 272)"
  border-strong: "oklch(0.6 0.05 272)"
  text: "oklch(0.97 0.003 270)"
  text-muted: "oklch(0.77 0.03 272)"
  primary: "oklch(0.97 0.003 270)"
  on-primary: "oklch(0.15 0.03 272)"
  session-one: "oklch(0.76 0.125 262)"
  session-two: "oklch(0.79 0.15 52)"
  session-three: "oklch(0.82 0.15 155)"
  gold: "oklch(0.91 0.17 102)"
typography:
  title:
    fontFamily: Tektur
    fontSize: 64px
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: -0.015em
  heading:
    fontFamily: Tektur
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.3
  lead:
    fontFamily: Martian Mono
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: Martian Mono
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.65
  control:
    fontFamily: Martian Mono
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1
  detail:
    fontFamily: Martian Mono
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  none: 0px
spacing:
  xs: 8px
  sm: 14px
  md: 28px
  lg: 64px
components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
  stage:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
  table:
    backgroundColor: "{colors.well}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.control}"
    rounded: "{rounded.none}"
    height: 44px
  check-passed:
    backgroundColor: "{colors.session-two}"
    textColor: "{colors.on-primary}"
    typography: "{typography.detail}"
  gold-badge:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.on-primary}"
    typography: "{typography.detail}"
---

## Overview

PGPuzzles is a free site of puzzles about how Postgres behaves. Its readers write SQL and like to see the machinery. The page should feel like a precise instrument: geometric, technical, sharp.

The memorable element is the **reticle**: four corner brackets that jump to the row version Postgres is checking, with a chip such as `80 >= 100 false`. The same brackets make the logo. Use them only for "Postgres is looking here", never as decoration around other things.

The code tokens live in [site/style.css](site/style.css). Change them and this file together.

## Colors

The site is dark only. Never add a light theme.

- One ink-blue ramp makes the page: `background` is the lightest layer, `surface` is the stage, and `well` holds the accounts table and controls. Never use plain black, because it looked flat.
- `session-one` (blue) is always T1, `session-two` (orange) is always T2 and `session-three` (green) is always T3. A fourth needs a new hue, chosen and added here first.
- The reticle, checks and waits take the colour of the session that causes them. "Why this doesn't happen" is always orange.
- `gold` belongs to this puzzle's gold status. Don't use it as a general accent.
- White fill marks the one main action, the chosen answer and the takeaway.
- `border` is for quiet dividers. `border-strong` is for anything the reader can press, and for the edge of the accounts table.
- Text must reach a contrast of 4.5:1 on the layer it sits on. The lowest measured is 5.1:1.
- Never let color carry meaning alone. Pair it with a shape, a line style or a word.

## Typography

- **Tektur** sets the logo, page title, section headings and the A–D keys. Its cut corners echo the reticle. Never set sentences in it.
- **Martian Mono** sets everything else, including buttons and the tables. Use its narrower widths (80 to 90%) for SQL and small text so lines fit.
- Explanations never go below 15px and details never below 12px.
- Balances and counters use tabular figures.
- Keep running text under about 70 characters a line.

## Layout

- Content is at most 1320px wide, with 24px side margins, or 16px at 860px and below.
- On a wide screen, the SQL statements and committed values are on the left. The accounts table and anything outside it are on the right. Aim to fit the stage and its controls in one 1440 by 900 screen. If the statements run longer, the table stays in view beside them.
- At 860px and below, everything stacks and the accounts table comes first. The sentence and controls stick to the bottom of the screen, except on screens shorter than 560px.
- The page must work at 320px wide with no sideways scrolling.

## Elevation & Depth

Depth comes from the ink ramp: things sink into the page. Never use shadows, glows, blur or gradients for depth.

The background carries two patterns, built in [site/build.ts](site/build.ts):

- Small corner marks run across the whole page, fainter on phones.
- Heap pages packed with row versions sit beside the title. They fade out before any text and are hidden at 860px and below.

## Shapes

- Corners are always square. The only round shape is T1's circle.
- T1 is a circle, T2 is a square and T3 is a triangle, wherever they appear.
- Lines are 1 to 1.5px. The reticle is 3px.
- Solid lines mean real or committed. Dashed lines mean waiting, not committed, or not real.
- Steps are small diamonds.

## Motion

- Motion only shows what changed in this step. One thing leads: the reticle.
- The reticle moves in 280ms, new log rows arrive in 240ms, and table rows slide down in 280ms to make room for a new version. All use `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Animate only position, scale, opacity and color.
- Playing takes 3 seconds a step, with 0.5× and 2× speeds. With one or two steps, Play, Speed and Reset are hidden.
- With reduced motion on, nothing animates and each step appears at once.
- Never add page-load effects or looping decoration.

## Voice & Content Strategy

- Use short sentences and everyday words. Explain a Postgres term where it first appears.
- Use sentence case everywhere. The logo is written `pgpuzzles`.
- Keep these names: "Step", "Play", "Your prediction", "What Postgres did", "Why this doesn’t happen".
- Don't write punchy one-liners, slogans or clipped contrasts such as "It was copied, not linked." Say it in one or two full sentences, and join them with "because", "so" or "but".
- After a wrong answer, first say why the idea seems right and what is correct about it. Then explain what Postgres does and why. Never blame, tease or sound clever.
- Many readers aren't native English speakers. Keep a sentence to 25 words or fewer, avoid idioms, and use the same word for the same thing.
- Give topics and puzzles their technical names, such as "Snapshots" and "Conditional UPDATE". The address uses the same words, as `/topic-name/puzzle-name/`. A name must not give away the answer.
- Don't write how many puzzles there are, or that one is the last, in fixed text. More will be added.
- Talk to the reader as "you", and tell them what they can do next.
- Never show later steps, the result or a hint of the answer before the reader has answered.

## Components

- **Stage** (`#stage`): the SQL statements, accounts table, committed values, sentence and controls. Every section has a heading, and a question mark beside it that explains it on hover, focus or a tap. Explanations never sit on the board itself: the only running text is the sentence above the controls. A line above the stage says which number each transaction has, as in "T1 is transaction 670". If a session ran several, or there's no table, each statement also says its own. Committed values appear only after the reader answers, because they often give the answer away. Leave out a panel that has nothing in it, and never fade a part the reader needs. Its drawing code is in [site/client.ts](site/client.ts).
- **Prediction**: a diagonal hatch behind the stage and a line that says it's the reader's prediction, not a real run. The last step outlines what wouldn't happen in orange, without crossing out the value, and explains what Postgres does instead.
- **Tabs**: only "Your prediction" and "What Postgres did", and only after a wrong answer.
- **Outside the table**: small boxes without a shared heading, for what isn't stored in the table, such as a snapshot, the running list or the commit log. Each entry is a chip with a number and a word.
- **Accounts table**: a real table with one line for each stored version, and the columns name, balance, xmin, xmax and status. Never draw versions as separate boxes. It was tried, and they didn't look like rows. Lines get shorter when there are more than six. At most four versions of a row show, with a count of the older ones.
- **What's next**: one white button that leads on. At most one quieter button beside it offers another way.
- **Home and topic pages**: the puzzles are a numbered list, like tuples on a page. Each shows its level and, once answered, "solved", "guessed right" or "missed".
- **Options**: four boxes with lettered keys, then "I can explain it" or "I'm guessing".
- **Proof**: every row that was checked, the script, its real output and a link to the docs.

## Do's and Don'ts

- Do keep one white main button in each view, so the next move is clear.
- Do test every option by keyboard, on a phone width and on a desktop width.
- Don't let readers play ideas they didn't pick. It was tried and was confusing.
- Don't run a pattern behind text at full strength. It was tried and was noisy.
- Don't use rounded cards, soft shadows or gradient washes. They make the page look generic.
- Don't repeat how the site is made on every page, such as credits, the Postgres version or a note about tracking. The licences page and the README hold the credits.
- Don't use all-caps labels, small labels above headings, or arrows after button text.
