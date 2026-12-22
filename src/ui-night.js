/*
 * Night skin behaviour: turns the skin on, builds the mobile tab bar and
 * reveals blocks as they scroll in. Loading this file is the opt-in.
 */

const ICONS = {
  home: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  learn: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H19"/>',
  create: '<path d="M12 5v14M5 12h14"/>',
  code: '<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>',
  tutors: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 20a5 5 0 0 0-2-4"/>',
};

const TABS = [
  { label: 'Home', href: '/', icon: 'home', match: (p) => p === '/' || p.endsWith('/index.html') },
  { label: 'Learn', href: '/?view=academy', icon: 'learn', match: (p, s) => s.includes('view=academy') },
  { label: 'Create', href: '/creative-studio.html', icon: 'create', match: (p) => p.includes('creative-studio') },
  { label: 'Code', href: '/development-center.html', icon: 'code', match: (p) => p.includes('development-center') },
  { label: 'Tutors', href: '/tutors.html', icon: 'tutors', match: (p) => p.includes('tutors') },
];

function svg(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
}

function buildTabBar() {
  if (document.querySelector('.id-tabbar')) return;
  const path = location.pathname;
  const search = location.search;
  const nav = document.createElement('nav');
  nav.className = 'id-tabbar';
  nav.setAttribute('aria-label', 'Quick Navigation');
  nav.innerHTML = TABS.map((tab) => {
    const current = tab.match(path, search) ? ' aria-current="page"' : '';
    return `<a class="id-tabbar__item" href="${tab.href}"${current}>${svg(tab.icon)}<span>${tab.label}</span></a>`;
  }).join('');
  document.body.append(nav);
}

function reveal() {
  const targets = document.querySelectorAll(
    '#home > .sectionTitle, #homeLanguages, .homeBlock, .tutorCard, .homeHeading'
  );
  if (!targets.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('id-reveal', 'is-in'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry, index) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        el.style.transitionDelay = `${Math.min(index * 60, 240)}ms`;
        el.classList.add('is-in');
        observer.unobserve(el);
      });
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.08 }
  );
  targets.forEach((el) => {
    el.classList.add('id-reveal');
    observer.observe(el);
  });
  // never leave content hidden if the observer never fires
  setTimeout(() => targets.forEach((el) => el.classList.add('is-in')), 1400);
}

document.documentElement.classList.add('id-night');

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    buildTabBar();
    reveal();
  });
} else {
  buildTabBar();
  reveal();
}
