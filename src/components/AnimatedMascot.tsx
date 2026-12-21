import React from 'react';

export type AnimatedMascotState = 'idle' | 'walk' | 'jump' | 'celebrate' | 'encourage';
export type AnimatedMascotSize = 'sm' | 'md' | 'lg';
export type AnimatedMascotLayout = 'row' | 'stack';

export interface AnimatedMascotProps {
  state?: AnimatedMascotState;
  size?: AnimatedMascotSize;
  layout?: AnimatedMascotLayout;
  message?: string;
  src?: string;
  label?: string;
  className?: string;
  variant?: 'portrait' | 'mark';
}

const DEFAULT_V5_MASCOT_SRC = '/assets/aistudio/v5-m-journey-800_994f92af.webp';

/**
 * <AnimatedMascot /> — animates Idilewa's v5 3D character artwork
 * with GPU-accelerated Duolingo-style states and a token-derived confetti burst.
 * Zero hardcoded colors: uses only CSS variables from /styles/phase1-system.css.
 */
export function AnimatedMascot({
  state = 'idle',
  size = 'md',
  layout = 'row',
  message = '',
  src = DEFAULT_V5_MASCOT_SRC,
  label = 'Ìdíléwa animated companion',
  className = '',
  variant = 'portrait',
}: AnimatedMascotProps) {
  const sizeClass =
    size === 'sm' ? 'p1-anim-mascot--sm' : size === 'lg' ? 'p1-anim-mascot--lg' : 'p1-anim-mascot--md';
  const layoutClass = layout === 'stack' ? ' p1-anim-mascot--stack' : '';
  const stageClass = variant === 'portrait' ? ' p1-anim-mascot__stage--portrait' : '';

  return (
    <div
      className={`p1-anim-mascot ${sizeClass}${layoutClass}${className ? ` ${className}` : ''}`}
      data-animated-mascot
      data-state={state}
    >
      <div className={`p1-anim-mascot__stage${stageClass}`}>
        <img className="p1-anim-mascot__img" src={src} alt={label} loading="lazy" decoding="async" draggable={false} />
        <span className="p1-anim-mascot__blink" aria-hidden="true" />
        <span className="p1-anim-mascot__confetti" aria-hidden="true">
          <span className="p1-anim-mascot__piece p1-anim-mascot__piece--1" />
          <span className="p1-anim-mascot__piece p1-anim-mascot__piece--2" />
          <span className="p1-anim-mascot__piece p1-anim-mascot__piece--3" />
          <span className="p1-anim-mascot__piece p1-anim-mascot__piece--4" />
          <span className="p1-anim-mascot__piece p1-anim-mascot__piece--5" />
          <span className="p1-anim-mascot__piece p1-anim-mascot__piece--6" />
        </span>
      </div>
      {message ? (
        <div className="p1-mascot__bubble" role="status" aria-live="polite">
          {message}
        </div>
      ) : null}
    </div>
  );
}

export default AnimatedMascot;
