# Design system

The people using this are holding a tray, a pan or a phone. A screen should look like a
well-kept order slip: plain, dense and easy to read from arm's length. If an element
doesn't help someone take an order, cook it, charge for it or check the day, leave it out.

Tokens live in `apps/web/src/app/globals.css`; components in `apps/web/src/components/ui`.
Change the look there, not in a screen.

## Colour

| Role | Token | Use |
|---|---|---|
| Accent | `brand-700` `#155c37` | The one main action on a screen, the current tab or page |
| Ink | `stone-900` / `700` / `600` | Text; `600` is the lightest for anything worth reading |
| Rules | `stone-200` / `300` | Dividers, field borders |
| Page | white, `stone-100` | `stone-100` marks a band or a quiet area, not every block |
| Waiting | `amber-*` | Unpaid, late, needs a look |
| Wrong | `red-*` | Failed, overdue, destructive |
| Done / info | `emerald-*` / `sky-*` | State only |

A selected choice (filter, day, discount) is `stone-900`, so the green keeps meaning "do this".
Never use a status colour as decoration, and never colour alone: say it in words too.

Pages the restaurant's own customers see (QR menu, member area) use the shop's theme
(`--brand-*` variables, `packages/platform/src/tenancy`), not the green.

Chart series use `CATEGORICAL` in `components/charts/scale.ts`. The order is checked for
colour-blind readers; don't pick your own.

## Type

Anuphan for Thai and Latin. Sizes: 14 for tables and secondary text, 16 for body and
controls, 20 for section headings, 24 for page titles, 30 and up for a figure someone must
read across a counter. Weight 600 is for headings, totals and names; 400 for the rest.
Numbers in columns are `tabular-nums` and right-aligned. No letter-spacing and no capitals
as style: they break Thai. Codes are monospaced.

## Shape and space

Corners are 3 to 8px. Round only what is round: avatars, status dots, switches, PIN dots.
Spacing steps are 4, 8, 12, 16, 24, 40; more space goes between groups than inside them.
Shadows belong to things above the page (menus, dialogs, toasts), nothing else.

Reach for these in order: space, then a rule, then a `Panel`. A `Panel` holds something
that stands on its own (a form, a chart). A list is ruled rows, not a stack of panels.

## Components

- `PageHeader`: title, one line saying what the page is for, the main action.
- `Button`: `primary` once per view, `secondary` for the rest, `ghost` for the least. `themed` is
  the primary on customer pages.
- `StatRow` + `Stat`: figures side by side in one ruled strip.
- `Tabs`: switching views or filters. `tone="dark"` in the kitchen, `"themed"` for customers.
- `Badge`: one per row at most. If every row has the same badge, it isn't telling anyone
  anything: put it in the text.
- `EmptyState`: what will appear here and how to make it appear.
- `Icon`: beside a word it helps you find, or alone on a control everyone knows (close,
  back). Not above headings.

## Words

Thai, the way staff say it. Name the action on the button ("ส่งเข้าครัว", not "ยืนยัน").
Say what a page does instead of praising it. An error says what happened and what to do next.

## POS, floor and kitchen

Density comes first: more dishes on screen beats bigger tiles. Touch targets stay at least
44px on touch screens. No entrance animation; a press answers at once.

The floor plan: free tables are white, tables in use are the light green, and amber, red and dark are
kept for "time is nearly up", "over time" and "paying". Fixtures are grey with an icon and a name, so
they never compete with tables. New kinds go in `ui/plan/element-kinds.ts` and `fixture-art.tsx`.
Dropping a table on another always asks before anything changes.
