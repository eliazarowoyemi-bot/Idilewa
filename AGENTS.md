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