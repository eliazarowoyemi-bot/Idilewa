/* "Why Idilewa" splash shown on the About Us page before the page opens.
   The overlay markup lives in about.html; this module drives the 3 steps,
   keyboard support, focus handling and the reveal of the About page. */

const STEPS = [
  {
    label: 'Step By Step',
    metric: 'Unlimited',
    unit: 'Stages',
    heading: 'A Path That Meets You Where You Are',
    copy: 'Every Language Path Has Unlimited Stages Across Four Modules. Choose Your Level And Move One Step At A Time.',
    icon: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="7" y="30" width="9" height="10" rx="3"/><rect x="19.5" y="23" width="9" height="17" rx="3"/><rect x="32" y="15" width="9" height="25" rx="3"/><path d="M10 14.5 20.5 9 31 12l7.5-5" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  {
    label: 'Our Languages',
    metric: '4',
    unit: 'Languages',
    heading: 'Built For Our Languages And Stories',
    copy: 'Learn Greetings, Family Words And Everyday Phrases With Sound, Culture And Reviewed Examples.',
    icon: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="16" fill="none" stroke-width="3"/><path d="M8.5 24h31M24 8c5 4.5 7.5 10 7.5 16S29 35.5 24 40c-5-4.5-7.5-10-7.5-16S21 12.5 24 8Z" fill="none" stroke-width="3"/></svg>',
  },
  {
    label: 'Every Day',
    metric: '5',
    unit: 'Min A Day',
    heading: 'Made For Busy Families',
    copy: 'Short Lessons Fit Around School And Work. Progress Saves On This Device, Or Syncs When You Sign In.',
    icon: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="16" fill="none" stroke-width="3"/><path d="M24 14v10l7 4" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
];

function boot() {
  const overlay = document.getElementById('whySplash');
  if (!overlay) {
    document.documentElement.classList.remove('why-splash-open');
    return;
  }

  const root = document.documentElement;
  const metricEl = document.getElementById('whySplashMetric');
  const unitEl = document.getElementById('whySplashUnit');
  const labelEl = document.getElementById('whySplashLabel');
  const headingEl = document.getElementById('whySplashHeading');
  const copyEl = document.getElementById('whySplashCopy');
  const iconEl = document.getElementById('whySplashIcon');
  const stageEl = document.getElementById('whySplashStage');
  const nextBtn = document.getElementById('whySplashNext');
  const skipBtn = document.getElementById('whySplashSkip');
  const countEl = document.getElementById('whySplashCount');
  const barEl = document.getElementById('whySplashBar');
  const dots = [...overlay.querySelectorAll('[data-why-dot]')];
  const sheet = overlay.querySelector('.why-splash__sheet');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let index = 0;
  let closed = false;

  function replayStage() {
    if (!stageEl || reduceMotion) return;
    stageEl.classList.remove('is-entering');
    // Restart the entrance animation for the new step.
    void stageEl.offsetWidth;
    stageEl.classList.add('is-entering');
  }

  function render() {
    const step = STEPS[index];
    if (metricEl) {
      metricEl.textContent = step.metric;
      const row = document.getElementById('whySplashMetricRow');
      if (row) row.dataset.word = /^\d/.test(step.metric) ? 'false' : 'true';
    }
    if (unitEl) unitEl.textContent = step.unit;
    if (labelEl) labelEl.textContent = step.label;
    if (headingEl) headingEl.textContent = step.heading;
    if (copyEl) copyEl.textContent = step.copy;
    if (iconEl) iconEl.innerHTML = step.icon;
    if (countEl) countEl.textContent = `Step ${index + 1} Of ${STEPS.length}`;
    if (barEl) barEl.style.transform = `scaleX(${(index + 1) / STEPS.length})`;
    dots.forEach((dot, i) => {
      const active = i === index;
      dot.classList.toggle('is-current', active);
      if (active) dot.setAttribute('aria-current', 'step');
      else dot.removeAttribute('aria-current');
    });
    if (nextBtn) nextBtn.textContent = index === STEPS.length - 1 ? 'Open About Us' : 'Next';
    replayStage();
  }

  function focusables() {
    return [...overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.disabled && el.offsetParent !== null);
  }

  function closeSplash() {
    if (closed) return;
    closed = true;
    overlay.classList.remove('is-open');
    overlay.classList.add('is-leaving');
    overlay.setAttribute('aria-hidden', 'true');
    root.classList.remove('why-splash-open');
    window.removeEventListener('keydown', onKeydown, true);
    window.setTimeout(() => {
      overlay.hidden = true;
      overlay.classList.remove('is-leaving');
      const main = document.getElementById('about');
      if (main) {
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
        main.focus({ preventScroll: true });
      }
      window.scrollTo(0, 0);
    }, reduceMotion ? 0 : 480);
  }

  function onKeydown(event) {
    if (closed) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSplash();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (index < STEPS.length - 1) {
        index += 1;
        render();
      }
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (index > 0) {
        index -= 1;
        render();
      }
      return;
    }
    if (event.key === 'Tab') {
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !overlay.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  nextBtn?.addEventListener('click', () => {
    if (index === STEPS.length - 1) {
      closeSplash();
      return;
    }
    index += 1;
    render();
  });
  skipBtn?.addEventListener('click', closeSplash);
  dots.forEach((dot) => {
    dot.addEventListener('click', () => {
      index = Number(dot.dataset.whyDot);
      render();
    });
  });

  window.addEventListener('keydown', onKeydown, true);
  render();
  overlay.classList.add('is-open');
  root.classList.add('why-splash-open');

  // Move focus into the dialog without scrolling.
  window.requestAnimationFrame(() => {
    if (sheet) sheet.focus({ preventScroll: true });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
