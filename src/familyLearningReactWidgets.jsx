import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import './family-learning-widgets.css';

function MathematicsPromo({ context }) {
  const isParent = context === 'parent';
  return (
    <section className="family-math-promo" aria-labelledby={`${context}-math-promo-title`}>
      <span className="family-math-promo-mark" aria-hidden="true">Σ</span>
      <div className="family-math-promo-copy">
        <p>{isParent ? 'A new learning adventure' : 'Take a learning break'}</p>
        <h2 id={`${context}-math-promo-title`}>Mathematics Champions</h2>
        <span>{isParent ? 'Explore illustrated, step-by-step maths challenges.' : 'Try an illustrated maths challenge with step-by-step explanations.'}</span>
      </div>
      <a href="/mathematics-champions.html">Open maths studio<span aria-hidden="true"> →</span></a>
    </section>
  );
}

const mounts = [
  ['parentMathPromoRoot', 'parent'],
  ['familyMathPromoRoot', 'family'],
];
const mounted = new Map();

function synchronizeWidgets() {
  for (const [id, context] of mounts) {
    const element = document.getElementById(id);
    const previous = mounted.get(id);
    if (previous?.element === element) continue;
    previous?.root.unmount();
    mounted.delete(id);
    if (!element) continue;
    const root = createRoot(element);
    root.render(createElement(MathematicsPromo, { context }));
    mounted.set(id, { element, root });
  }
}

const observerTarget = document.querySelector('#main')
  || document.querySelector('.ft-workspace')
  || document.body;

if (observerTarget) {
  synchronizeWidgets();
  const observer = new MutationObserver(synchronizeWidgets);
  observer.observe(observerTarget, { childList: true, subtree: true });
  window.addEventListener('pagehide', () => {
    observer.disconnect();
    for (const { root } of mounted.values()) root.unmount();
    mounted.clear();
  }, { once: true });
}
