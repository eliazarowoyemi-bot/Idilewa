const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const TIERS = {
  premium: {
    name: 'Premium',
    detail: 'Unlimited learners · 3+ languages',
    benefits: ['Unlimited child profiles', 'All Free features', 'Access to 3+ languages', 'Advanced activities', 'Progress tracking'],
  },
  family: {
    name: 'Family',
    detail: 'Unlimited learners · family dashboard',
    benefits: ['Unlimited child profiles', 'All Premium features', 'Family dashboard', 'Priority support'],
  },
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function init() {
  const switcher = document.getElementById('tierSwitcher');
  const planSelect = document.getElementById('planSelect');
  const card = document.getElementById('tierCard');
  const benefitsList = document.getElementById('tierBenefits');
  if (!switcher || !planSelect || !card || !benefitsList) return;

  const cardName = card.querySelector('.tier-card-name');
  const cardDetail = card.querySelector('.tier-card-detail');
  const cardPrice = card.querySelector('.tier-card-price');
  const summaryPrice = document.getElementById('summaryPrice');
  const billingText = document.getElementById('billingText');
  const tabs = Array.from(switcher.querySelectorAll('.tier-tab'));

  function currentTierFromDom() {
    return TIERS[planSelect.value] ? planSelect.value : 'premium';
  }

  let renderedTier = '';

  function renderCard(tier) {
    const meta = TIERS[tier];
    if (cardName) cardName.textContent = meta.name;
    if (cardDetail) cardDetail.textContent = meta.detail;
    if (cardPrice) {
      const price = summaryPrice?.textContent?.trim() || '';
      const period = billingText?.textContent?.trim() || '';
      cardPrice.textContent = price ? `${price} ${period}`.trim() : '';
    }
    // Rebuild the benefit rows only when the tier changes, so a price update
    // never replaces the list and makes the card jump.
    if (renderedTier !== tier) {
      renderedTier = tier;
      benefitsList.replaceChildren(...meta.benefits.map((item) => el('li', '', item)));
    }
  }

  function animateChange(tier) {
    if (reducedMotion) return;
    // Card scales and slides into place (springy overshoot via cubic-bezier).
    card.animate(
      [
        { opacity: 0, transform: 'translateX(28px) scale(0.9)' },
        { opacity: 1, transform: 'translateX(0) scale(1)' },
      ],
      { duration: 420, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'both' },
    );
    // Benefit rows crossfade and slide up in a staggered sequence.
    Array.from(benefitsList.children).forEach((item, index) => {
      item.animate(
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 320, delay: 70 * index, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' },
      );
    });
  }

  function syncTier(tier, animate) {
    const next = TIERS[tier] ? tier : 'premium';
    const changed = switcher.dataset.tier !== next;
    switcher.dataset.tier = next;
    tabs.forEach((tab) => {
      const active = tab.dataset.tier === next;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    renderCard(next);
    if (animate && changed) animateChange(next);
  }

  // Tab taps update the underlying plan select and reuse the existing quote flow.
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      if (planSelect.disabled) return;
      const tier = tab.dataset.tier;
      if (!TIERS[tier] || planSelect.value === tier) return;
      planSelect.value = tier;
      planSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });

  planSelect.addEventListener('change', () => syncTier(currentTierFromDom(), true));

  // Keep the card price aligned with the server quote.
  if (summaryPrice || billingText) {
    const observer = new MutationObserver(() => {
      const tier = switcher.dataset.tier || currentTierFromDom();
      renderCard(TIERS[tier] ? tier : 'premium');
    });
    if (summaryPrice) observer.observe(summaryPrice, { childList: true, characterData: true, subtree: true });
    if (billingText) observer.observe(billingText, { childList: true, characterData: true, subtree: true });
  }

  syncTier(currentTierFromDom(), false);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
