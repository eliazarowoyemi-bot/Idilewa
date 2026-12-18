/* Scroll reveal: fades and lifts page blocks as they enter the viewport.
   Only transform and opacity are animated. Content stays visible without JS. */

const SELECTOR = [
  'main > section',
  '.homeBlock',
  '.discover',
  '.experienceBlock',
  '.storyShow',
  '.featureTile',
  '.about-section',
  '.about-features',
  '.about-two',
  '.about-pillars',
  '.about-closing',
].join(', ');

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function boot() {
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) return;
  const blocks = [...document.querySelectorAll(SELECTOR)].filter((el) => {
    if (el.closest('.why-splash')) return false;
    if (el.dataset.reveal === 'off') return false;
    const rect = el.getBoundingClientRect();
    // Never hide content that is already on screen or above the fold.
    return rect.top > window.innerHeight * 0.82;
  });
  if (!blocks.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-revealed');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

  blocks.forEach((el, index) => {
    el.classList.add('id-reveal');
    el.style.setProperty('--id-reveal-delay', `${Math.min(index % 4, 3) * 70}ms`);
    observer.observe(el);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
