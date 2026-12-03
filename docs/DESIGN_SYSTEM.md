# Design System — Apple Standard

## Tokens & Surfaces

Colors live at the top of `client/src/app/globals.css` in one `:root` (light) block and one `html[data-theme="dark"]` (dark) block, registered with Tailwind v4 `@theme`:

- **Light**: `--bg: #FFFFFF`, `--surface: #F5F5F7`, `--surface-2: #EBEBED`, `--ink: #1D1D1F`, `--muted: #6E6E73`, `--accent: #0071E3`, `--link: #0066CC`, `--focus: #0071E3`.
- **Dark**: `--bg: #000000`, `--surface: #161617`, `--surface-2: #1D1D1F`, `--ink: #F5F5F7`, `--muted: #A1A1A6`, `--accent: #0071E3`, `--link: #2997FF`, `--focus: #0071E3`.
- Never hardcode hex values inside components or secondary CSS rules; always reference tokens so light, dark, and `prefers-contrast: more` respond uniformly.
- Keep `--muted` (`#6E6E73`) strictly on `#FFFFFF` or `#F5F5F7` in light mode (`>= 4.66:1` WCAG AA contrast); use `--muted-strong` (`#515154`, `6.98:1`) on `--surface-2`.

## Buttons & Controls

Every primary conversion action uses the Apple pill system (`border-radius: 980px`, `min-height: 44px`, `38px` for `.button-sm`, `30px` for `.button-xs`):

| Class | Use |
| --- | --- |
| `button button-primary` | Main conversion CTAs (`Browse courses`, `Continue`, `Submit`, `Mark complete`) — `#0071E3` fill, `#FFFFFF` text |
| `button button-secondary` | Secondary blue outline action — `1px solid var(--link)`, `var(--link)` text, fills `#0076DF` on hover |
| `button button-ghost` | Neutral secondary actions (`All courses`, `Previous`, `Next`, `GitHub`) — hairline border, `--ink` text |
| `button button-neutral` | High-contrast monochrome fill (`--ink` / `--bg`) where neutral emphasis is desired |
| `button button-quiet` | Low-emphasis text action |
| `button button-danger` | Destructive confirmations |

Do not build one-off buttons with ad-hoc utility classes.

## Typography

- **Display (`--font-display`)**: `"SF Pro Display", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif` — weight `600`, calm line-heights (`1.05–1.18`) and subtle tracking (`-0.015em` to `0.007em`).
- **Body & UI (`--font-sans`)**: `"SF Pro Text", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif` — `17px` base body (`1.47` line-height, `-0.022em` tracking); `12px` nav/footer (`1.333` line-height).
- **Code (`--font-code`)**: `"JetBrains Mono", ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace`.

## Radii & Cards

- `--radius-tile: 24px` (course cards, showcase tiles, resume banner)
- `--radius-card: 18px` (community threads, contribute cards, admin panels)
- `--radius-control: 12px` (inputs, fields, nested blocks)
- `--radius-pill: 980px` (buttons, segmented switches, chips)
- In dark mode, every card uses a `1px` hairline border (`var(--line-soft)` or `var(--line)`) so surfaces never blend into `#000000`.

## Course Finishes & Reader

- `client/src/lib/finishes.ts` assigns each course slug one curated Apple-calibrated finish (`FINISHES`), maintaining `>= 8:1` primary text contrast and `>= 4.5:1` secondary text contrast.
- `CourseIndex.tsx` draws `CourseCard` on the home and `/courses` pages, with high-contrast `#0071E3` focus rings (dual-ring offset) visible across both light and dark finishes.
- The course page (`.cv-bleed`) uses `finishStyle(slug)` and glass surfaces (`.cv-side`, `.cv-stage`), while the written lesson reader (`reader.css`) uses `@container reader` queries and flat hairline typography.

## Layout, Navigation & Accessibility

- `Navbar.tsx` preserves its custom 3-mode scroll animation (`top`, `hidden`, `card`) and Liquid Glass controls, themed strictly through CSS tokens.
- Base resets live inside `@layer base` in `globals.css` so Tailwind v4 `@layer utilities` always composes cleanly without `!important` overrides.
- Breakpoints align to `1440px`, `1068px`, `833px`, and `734px`.
- Global `:focus-visible` uses `2px solid var(--focus)` (`#0071E3`). Touch targets expand to `44px` via `@media (pointer: coarse)`, and `prefers-reduced-motion`, `prefers-reduced-transparency`, and `prefers-contrast: more` are respected globally.

## CSS Guardrail

`--w` is registered as a typed number (`@property --w`) for the mascot animation. Never use `--w` or `--h` for lengths. The staircase uses `--stairs-w`, `--stairs-h`, and `--stairs-gap`.
