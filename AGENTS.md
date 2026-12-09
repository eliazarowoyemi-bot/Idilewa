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

## Wiring (mandatory for every page)

Every page loads the layers in this order:

```html
<link rel="stylesheet" href="styles/tokens.css">      <!-- tokens only -->
... existing page stylesheet(s) ...
<link rel="stylesheet" href="styles/primitives.css">  <!-- components, last -->
```

`/pricing` and `/payment` also load `styles/subscription-polish.css`.

- `styles/tokens.css` - the only place colour, radius, elevation, spacing and motion are defined.
- `styles/primitives.css` - `.id-btn` (`--primary/--secondary/--ghost/--destructive`), `.id-card`, `.id-input`, `.id-select`, `.id-badge`, plus the compatibility upgrade for legacy `.btn / .card / .panel / .field / .toggle / .site-header`.
- Retired brand greens `#0E4D34 #136443 #078647 #078744 #029A5B #22C55E` are remapped to `var(--id-brand-primary)` site-wide. Reintroducing one fails this rule.

### Contrast budget (measured)

| Pair | Ratio | Verdict |
|---|---|---|
| ink `#0F172A` on canvas `#FAFAF9` | 17.09 | AA |
| secondary `#475569` on card `#FFFFFF` | 7.58 | AA |
| white on brand `#1B4332` | 11.08 | AA |
| ink on clay `#B08968` | 5.63 | AA |
| white on clay `#B08968` | 3.17 | never - clay is a fill behind ink only |

### Motion + interaction

`150ms cubic-bezier(.2,0,0,1)` for state, `220ms cubic-bezier(.22,1,.36,1)` for entrances. `active:scale(.98)` on every control. `.is-loading` keeps button text in flow so width never collapses. Every control keeps a visible `:focus-visible` ring.
