# Idilewa Design Rulebook (AGENTS.md)

All future changes must follow these rules. The design system lives in `design-system.css` and `styles.css`.

## Color Architecture (60-30-10)

- Surfaces (60%): page canvas `#FAFAF9`, elevated cards `#FFFFFF`, inset wells `#F3F4F6`.
- Typography and borders (30%): primary ink `#0F172A`, secondary copy `#475569`, hairline borders `1px solid rgba(15, 23, 42, 0.08)`. Never use pure `#000000`.
- Brand accent (10%): primary `--id-forest` `#1b4332`, secondary `--id-clay` `#b08968`. No loud neon colors on non-interactive badges.

## Tokens

- Radius: major cards `16px`-`20px`, nested `12px`, controls `12px`-`9999px` pills.
- Shadows: ambient `0 1px 2px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.03)`.
- Spacing: cards `20px` mobile / `24px` desktop. Sections generous vertical rhythm.
- Typography: headings letter-spacing `-0.02em`; body line-height `1.5`; numbers use `tabular-nums`.
- Touch targets: buttons and inputs minimum `44px`-`48px` height. Input font size at least `16px`.

## Components

- Buttons: Primary, Secondary, Ghost, Destructive. Active press `scale(0.98)`. Transitions `150ms cubic-bezier(0.2, 0, 0, 1)`. Loading spinners lock width.
- Inputs: `46px`-`48px` height, `12px` radius, focus ring `2px` primary/20.
- Cards: `1px` hairline border, soft multi-layer shadow, `16px`/`20px` radius, no heavy shadows.
- Icons: single library, stroke `1.75px`-`2px`, `16px` in buttons, `20px` in nav.
- Badges: subtle, muted, never overpower CTAs.

## Motion

- Easing `cubic-bezier(0.22, 1, 0.36, 1)`. Spring for popovers. Respect `prefers-reduced-motion`.

## Mobile

- No horizontal scroll at `375px`/`390px`. `-webkit-tap-highlight-color: transparent`. Respect `env(safe-area-inset-bottom)`.

## Accessibility

- WCAG AA contrast. Visible `:focus-visible` rings. Dark ink on light accents.

## Microcopy

- Warm, parent-friendly language. No cold technical jargon.

## UI System (Phase A, live)

`design-system.css` is the single source of truth. New work extends it; it does not add a parallel stylesheet.

- Tokens: `--id-*` only. Scales: `--id-s-1…16` (4px base), `--id-fs-2xs…4xl`, `--id-r-sm…pill`, `--id-e-1…3`, `--id-dur-1…4`, `--id-ease-out|in-out|tap`, `--id-ring`.
- Brand ramp: `--id-forest-900/800/600`, `--id-leaf`, `--id-leaf-soft`, `--id-clay-soft`. No new greens.
- Primitives: `.id-btn` (`--primary/--secondary/--ghost/--danger`, `--block`, `--sm`, `.is-loading`), `.id-field` (`.is-invalid`, `__hint`, `__error`), `.id-card`, `.id-alert`, `.id-badge`, `.id-skeleton`, `.id-empty`, `.id-toast`, `.id-stack`, `.id-well`, `.id-summary`.
- Legacy `.card`/`.btn` rules stay untouched. Adopting a page is a markup change, never a cascade override.
- Motion lives in `src/motion.js` (zero deps, Web Animations API + rAF springs). Hooks: `data-press`, `data-stagger`, `data-tilt`, `data-countup`, `data-sheet`. Feedback helpers live in `src/uiSystem.js` (`toast`, `setFieldError`, `clearFieldError`, `setButtonLoading`).
- Performance rule: animate `transform`/`opacity` only. `tests/uiSystem.test.js` fails the build if any keyframe animates width, height, top, left, margin, padding, box-shadow or filter.
- Every interactive control is 44–48px minimum, inputs are 16px minimum, and `prefers-reduced-motion` is honoured by CSS and by every motion export.
- Emoji are not icons. Use stroked SVG at 1.75px.

## Security Invariants

These are load-bearing. Do not remove them to make a change easier.

- **Every endpoint that spends money or touches data runs through `src/server/requestGuard.js`.** It rejects foreign origins, unlisted methods and oversized bodies, and throttles each caller. Add a new endpoint → add a guard call with its own `scope`.
- **Never call `guardian_rate_limit` outside guardian flows.** It whitelists five guardian action names and answers `false` for anything else, which throttles every caller. Use `consume_ai_conversation_rate_limit` with a 64-hex bucket hash that already contains the scope.
- **Client code is public.** No secret, service key or server token may reach `dist/`. `tests/securityHardening.test.js` scans the bundle and fails the build.
- **RLS is the data boundary.** `scripts/audit-public-data.mjs` probes every table with the public anon key; it must print PASS before any deploy that touches the schema.
- **`vercel.json` owns the headers.** `/(.*)` carries HSTS, a full CSP, `frame-ancestors 'self'`, `nosniff`, CORP and the permissions policy. A new third-party script or API origin must be added to the CSP or it will be blocked.
- **Browser deterrents must never navigate.** `src/devtoolsGuard.js` only swallows shortcut keys and the context menu. Window-size heuristics misfire on sidebars, zoom and tablets.
