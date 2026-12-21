import React from 'react';

export type MascotState = 'flyIn' | 'idle' | 'celebrate' | 'encourage';
export type MascotSize = 'sm' | 'md' | 'lg';
export type MascotLayout = 'row' | 'stack';

export interface MascotCompanionProps {
  state?: MascotState;
  message?: string;
  size?: MascotSize;
  layout?: MascotLayout;
  label?: string;
  className?: string;
}

/**
 * Reusable React <MascotCompanion /> component.
 * Uses only inherited CSS custom properties from /styles/phase1-system.css
 * (zero hardcoded hex, rgb, hsl, or named colors) and GPU-accelerated
 * transform/opacity animations.
 */
export function MascotCompanion({
  state = 'idle',
  message = '',
  size = 'md',
  layout = 'row',
  label = 'Ìdíléwa companion mascot',
  className = '',
}: MascotCompanionProps) {
  const sizeClass =
    size === 'sm' ? 'p1-mascot--sm' : size === 'lg' ? 'p1-mascot--lg' : 'p1-mascot--md';
  const layoutClass = layout === 'stack' ? ' p1-mascot--stack' : '';

  return (
    <div
      className={`p1-mascot ${sizeClass}${layoutClass}${className ? ` ${className}` : ''}`}
      data-mascot
      data-state={state}
    >
      <div className="p1-mascot__actor">
        <svg
          className="p1-mascot__svg"
          viewBox="0 0 120 120"
          fill="none"
          role="img"
          aria-label={label}
        >
          <ellipse cx="60" cy="108" rx="30" ry="6" fill="var(--p1-scrim)" />
          <g className="p1-mascot__sprout">
            <path
              d="M60 28V16"
              stroke="var(--p1-primary-deep)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M60 21C51 21 46 14 46 7C54 7 60 13 60 21Z"
              fill="var(--p1-mascot-leaf)"
            />
            <path
              d="M60 17C60 10 66 4 74 4C74 12 68 17 60 17Z"
              fill="var(--p1-primary-bright)"
            />
          </g>
          <g className="p1-mascot__wing-l">
            <path
              d="M29 66C15 62 11 49 18 42C24 46 31 53 34 62Z"
              fill="var(--p1-mascot-wing)"
            />
            <path
              d="M27 72C16 74 13 84 20 88C26 85 32 79 34 73Z"
              fill="var(--p1-mascot-body-shade)"
            />
          </g>
          <g className="p1-mascot__wing-r">
            <path
              d="M91 66C105 62 109 49 102 42C96 46 89 53 86 62Z"
              fill="var(--p1-mascot-wing)"
            />
            <path
              d="M93 72C104 74 107 84 100 88C94 85 88 79 86 73Z"
              fill="var(--p1-mascot-body-shade)"
            />
          </g>
          <path
            d="M60 26C38 26 24 42 24 64C24 86 38 102 60 102C82 102 96 86 96 64C96 42 82 26 60 26Z"
            fill="var(--p1-mascot-body)"
          />
          <path
            d="M60 54C44 54 34 65 34 79C34 92 45 99 60 99C75 99 86 92 86 79C86 65 76 54 60 54Z"
            fill="var(--p1-mascot-belly)"
          />
          <path
            d="M47 36C41 36 37 40 36 45"
            stroke="var(--p1-mascot-glint)"
            strokeWidth="3.5"
            strokeLinecap="round"
            opacity="0.45"
          />
          <ellipse cx="44" cy="54" rx="7.5" ry="8.5" fill="var(--p1-mascot-glint)" />
          <ellipse cx="76" cy="54" rx="7.5" ry="8.5" fill="var(--p1-mascot-glint)" />
          <circle cx="45.5" cy="54.5" r="4.5" fill="var(--p1-mascot-eye)" />
          <circle cx="74.5" cy="54.5" r="4.5" fill="var(--p1-mascot-eye)" />
          <circle cx="47" cy="52.8" r="1.6" fill="var(--p1-mascot-glint)" />
          <circle cx="76" cy="52.8" r="1.6" fill="var(--p1-mascot-glint)" />
          <ellipse cx="36" cy="64" rx="5.5" ry="3.2" fill="var(--p1-mascot-cheek)" />
          <ellipse cx="84" cy="64" rx="5.5" ry="3.2" fill="var(--p1-mascot-cheek)" />
          <path d="M53 62L60 72L67 62C63 60 57 60 53 62Z" fill="var(--p1-mascot-beak)" />
          <path d="M49 99C46 99 44 102 44 105H54C54 102 52 99 49 99Z" fill="var(--p1-mascot-beak)" />
          <path d="M71 99C68 99 66 102 66 105H76C76 102 74 99 71 99Z" fill="var(--p1-mascot-beak)" />
        </svg>
      </div>
      {message ? (
        <div className="p1-mascot__bubble" role="status" aria-live="polite">
          {message}
        </div>
      ) : null}
    </div>
  );
}

export default MascotCompanion;
