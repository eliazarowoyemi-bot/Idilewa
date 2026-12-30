import { V5_ASSETS } from './v5Assets.js';
import { AUTH_STATE_CHANGED_EVENT, AUTH_USER_STORAGE_KEY, getCachedAuthUser } from './authState.js';
import { signOut as signOutAccount } from './supabaseClient.js';
import { bindPhoneAlertControls, bindPhoneCaptureControls, createPhoneAlertsButton, createPhoneCaptureForm } from './broadcastPush.js';

const landingHomeHeroUrl = V5_ASSETS.journey.full;
const landingFeatureVoiceUrl = V5_ASSETS.vocabulary.sm;
const landingFeatureCodeUrl = V5_ASSETS.coding.sm;
const landingFeatureAiUrl = V5_ASSETS.conversation.sm;
const landingFeatureHeritageUrl = V5_ASSETS.heritage.sm;

/**
 * Ìdíléwa site chrome: navigation popovers, contextual "More" popover
 * and scroll reveal.
 *
 * Vanilla ES module - the app is plain HTML/CSS/JS (no React), so the motion
 * layer lives in CSS (see design-system.css) and this file keeps navigation
 * popover state and its non-Popover fallback in sync.
 */

const nav = document.querySelector('[data-id-nav]');
let accountMenuListenersBound = false;
let accountActionStatus = '';
let accountSignOutInProgress = false;

const NAVIGATION_DESTINATIONS = [
  ['Your learning', [
    ['/learner-portal.html', 'My Learning'],
    ['/learner-login.html', 'Learner Sign In'],
    ['/heritage-library', 'Heritage Library'],
    ['/ai-conversation.html', 'AI Conversation'],
    ['/milestone-achievement.html', 'Moral Champions'],
    ['/mathematics-champions.html', 'Mathematics Champions'],
  ]],
  ['Family', [
    ['/parents.html', 'For Families'],
    ['/family-tasks.html', 'Family Tasks'],
    ['/tutor-login.html', 'Tutorship'],
  ]],
];

const NAVIGATION_HREFS = {
  academy: '/?view=academy',
  studio: '/?view=studio',
  tutors: '/tutor-login.html',
  aiChat: '/ai-conversation.html',
  codeLab: '/development-center.html',
  heritageLab: '/heritage-library',
};

const FEATURE_ARTWORK = {
  voice: landingFeatureVoiceUrl,
  code: landingFeatureCodeUrl,
  ai: landingFeatureAiUrl,
  heritage: landingFeatureHeritageUrl,
};

function normalizeSiteNavigation() {
  const links = document.querySelectorAll('.id-nav__links button[onclick], .id-nav__menu button[onclick], .id-popover button[onclick]');

  links.forEach((button) => {
    const route = button.getAttribute('onclick')?.match(/go\(['"]([^'"]+)['"]\)/)?.[1];
    const href = NAVIGATION_HREFS[route];
    if (!href) return;

    const link = document.createElement('a');
    link.className = button.className;
    link.href = href;
    link.dataset.idilewaRoute = route;
    link.innerHTML = button.innerHTML;
    button.replaceWith(link);
  });

  document.querySelectorAll('.id-nav__menu[role="menu"], .id-popover[role="menu"]').forEach((menu) => {
    menu.removeAttribute('role');
  });
  document.querySelectorAll('.id-nav__menu [role="menuitem"], .id-popover [role="menuitem"]').forEach((item) => {
    item.removeAttribute('role');
  });
}

function setupHomepageArtwork() {
  const heroIllustration = document.querySelector('.heroIllustration');
  if (heroIllustration) {
    heroIllustration.src = landingHomeHeroUrl;
    heroIllustration.width = 1446;
    heroIllustration.height = 463;
    heroIllustration.loading = 'eager';
    heroIllustration.decoding = 'async';
    heroIllustration.fetchPriority = 'high';
  }

  document.querySelectorAll('.featureTile').forEach((tile) => {
    const imagePath = FEATURE_ARTWORK[tile.classList.contains('voice')
      ? 'voice'
      : tile.classList.contains('code')
        ? 'code'
        : tile.classList.contains('ai')
          ? 'ai'
          : tile.classList.contains('heritage')
            ? 'heritage'
            : ''];
    const icon = tile.querySelector('.featureIcon');
    if (!imagePath || !icon || icon.querySelector('img')) return;

    const image = document.createElement('img');
    image.src = imagePath;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.setAttribute('aria-hidden', 'true');
    icon.replaceChildren(image);
    icon.setAttribute('aria-hidden', 'true');
  });
}

function updateCurrentNavigation() {
  const view = new URLSearchParams(window.location.search).get('view') || 'home';
  const pathname = window.location.pathname.replace(/\.html$/i, '');
  const voiceViews = new Set(['academy', 'learning', 'studio']);
  const codeViews = new Set(['codeLab']);
  const activeCategory = view === 'home' && pathname === '/'
    ? 'home'
    : voiceViews.has(view) || ['/voice_lessons', '/voices', '/trainer', '/languages'].includes(pathname)
      ? 'voiceLessons'
      : codeViews.has(view) || ['/development-center', '/creative-studio'].includes(pathname)
        ? 'code'
        : '';

  document.querySelectorAll('.id-nav__links [data-id-primary]').forEach((link) => {
    if (link.dataset.idPrimary === activeCategory) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function renderNavigationLinks(drawer, user = null) {
  if (!drawer) return;
  const region = drawer.querySelector('.id-drawer__links');
  if (!region) return;

  const destinations = NAVIGATION_DESTINATIONS.map(([label, links]) => [
    label,
    user ? links : links.filter(([href]) => href !== '/learner-portal.html'),
  ]).filter(([, links]) => links.length > 0);

  region.replaceChildren(...destinations.map(([label, links]) => {
    const group = document.createElement('div');
    group.className = 'id-popover__group';

    const heading = document.createElement('p');
    heading.className = 'id-popover__label';
    heading.textContent = label;
    group.append(heading);

    links.forEach(([href, text]) => {
      const link = document.createElement('a');
      link.className = 'id-popover__item';
      link.href = href;
      link.textContent = text;
      group.append(link);
    });

    return group;
  }));
}

function setupDropdown() {
  const dropdowns = [...document.querySelectorAll('[data-id-dropdown]')];
  if (!dropdowns.length) return;

  const setOpen = (dropdown, open) => {
    const trigger = dropdown.querySelector('.id-nav__trigger');
    const menu = dropdown.querySelector('.id-nav__menu');
    if (!trigger || !menu) return;

    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    trigger.setAttribute(
      'aria-label',
      `${open ? 'Close' : 'Open'} ${dropdown.querySelector('[data-id-primary]')?.textContent.trim()} pages`,
    );
    menu.dataset.open = open ? 'true' : 'false';
  };

  dropdowns.forEach((dropdown) => {
    const trigger = dropdown.querySelector('.id-nav__trigger');
    const menu = dropdown.querySelector('.id-nav__menu');
    if (!trigger || !menu) return;

    setOpen(dropdown, false);
    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      const shouldOpen = trigger.getAttribute('aria-expanded') !== 'true';
      dropdowns.forEach((item) => setOpen(item, item === dropdown && shouldOpen));
    });

    menu.addEventListener('click', (event) => {
      if (event.target.closest('a')) setOpen(dropdown, false);
    });

    dropdown.addEventListener('focusout', (event) => {
      if (!dropdown.contains(event.relatedTarget)) setOpen(dropdown, false);
    });
  });

  document.addEventListener('click', (event) => {
    if (dropdowns.some((dropdown) => dropdown.contains(event.target))) return;
    dropdowns.forEach((dropdown) => setOpen(dropdown, false));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const openDropdown = dropdowns.find((dropdown) => (
      dropdown.querySelector('.id-nav__trigger')?.getAttribute('aria-expanded') === 'true'
    ));
    if (!openDropdown) return;
    setOpen(openDropdown, false);
    openDropdown.querySelector('.id-nav__trigger')?.focus();
  });
}

function setupNavigationPopover() {
  const drawer = document.getElementById('idDrawer');
  const openButton = document.querySelector('[data-id-menu-open]');
  if (!drawer || !openButton) return;

  renderNavigationLinks(drawer);
  const drawerHead = drawer.querySelector('.id-drawer__head');
  if (drawerHead && !drawer.querySelector('.id-drawer__close')) {
    const handle = document.createElement('div');
    handle.className = 'id-drawer__handle';
    handle.setAttribute('aria-hidden', 'true');
    drawer.prepend(handle);

    const closeButton = document.createElement('button');
    closeButton.className = 'id-drawer__close';
    closeButton.type = 'button';
    closeButton.dataset.idMenuClose = 'true';
    closeButton.setAttribute('aria-label', 'Close navigation menu');
    closeButton.textContent = '×';
    drawerHead.append(closeButton);

    let pointerStartY = null;
    let pointerId = null;
    handle.addEventListener('pointerdown', (event) => {
      pointerStartY = event.clientY;
      pointerId = event.pointerId;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointerup', (event) => {
      if (pointerId === event.pointerId && pointerStartY !== null && event.clientY - pointerStartY > 56) {
        close({ restoreFocus: true });
      }
      pointerStartY = null;
      pointerId = null;
    });
    handle.addEventListener('pointercancel', () => {
      pointerStartY = null;
      pointerId = null;
    });
  }

  if (!openButton.querySelector('.id-menu-btn__label')) {
    const label = document.createElement('span');
    label.className = 'id-menu-btn__label';
    label.textContent = 'Menu';
    openButton.append(label);
  }

  const supportsPopover = typeof drawer.showPopover === 'function'
    && typeof drawer.hidePopover === 'function';
  const supportsAnchorPositioning = typeof CSS !== 'undefined'
    && CSS.supports?.('position-area: block-end');

  const isOpen = () => supportsPopover
    ? drawer.matches(':popover-open')
    : drawer.dataset.open === 'true';

  const syncState = (open) => {
    openButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    openButton.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    drawer.dataset.open = open ? 'true' : 'false';
  };

  const placeFallback = () => {
    if (supportsAnchorPositioning || !isOpen()) return;
    const triggerBox = openButton.getBoundingClientRect();
    const width = drawer.offsetWidth || Math.min(360, window.innerWidth - 24);
    const height = drawer.offsetHeight;
    const left = Math.max(12, Math.min(triggerBox.right - width, window.innerWidth - width - 12));
    const top = Math.max(12, Math.min(triggerBox.bottom + 8, window.innerHeight - height - 12));
    drawer.style.insetBlockStart = `${Math.round(top)}px`;
    drawer.style.insetInlineStart = `${Math.round(left)}px`;
    drawer.style.insetInlineEnd = 'auto';
  };

  const close = ({ restoreFocus = false } = {}) => {
    if (supportsPopover) {
      if (isOpen()) drawer.hidePopover();
      if (restoreFocus) openButton.focus();
      return;
    }
    drawer.hidden = true;
    syncState(false);
    if (restoreFocus) openButton.focus();
  };

  if (!supportsPopover) {
    drawer.hidden = true;
  }
  syncState(false);

  if (supportsPopover) {
    drawer.addEventListener('toggle', () => {
      const open = isOpen();
      syncState(open);
      if (open) placeFallback();
    });
  } else {
    openButton.addEventListener('click', () => {
      const open = drawer.hidden;
      drawer.hidden = !open;
      syncState(open);
      if (open) placeFallback();
    });

    document.addEventListener('click', (event) => {
      if (!isOpen() || drawer.contains(event.target) || openButton.contains(event.target)) return;
      close();
    });

  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    event.preventDefault();
    close({ restoreFocus: true });
  });

  drawer.addEventListener('click', (event) => {
    if (event.target.closest('[data-id-menu-close]')) {
      close({ restoreFocus: true });
      return;
    }
    if (event.target.closest('.id-drawer__links a, .id-drawer__foot a, .id-drawer__foot button')) {
      close();
    }
  });

  window.addEventListener('resize', placeFallback, { passive: true });
  window.addEventListener('scroll', placeFallback, { passive: true });
}

function getAccountDestination(user) {
  if (user?.role === 'parent') {
    return {
      role: 'Parent',
      dashboard: { href: '/parents.html#/parent-dashboard', label: 'Parent dashboard' },
      secondary: { href: '/parents.html#/parent-settings', label: 'Account settings' },
    };
  }
  if (user?.role === 'educator' || user?.role === 'tutor') {
    return {
      role: 'Tutor',
      dashboard: { href: '/educator-portal.html#/tutor-dashboard', label: 'Tutor dashboard' },
      secondary: { href: '/educator-portal.html#/tutor-profile', label: 'My tutor profile' },
    };
  }
  if (user?.role === 'child') {
    return {
      role: 'Learner',
      dashboard: { href: '/learner-portal.html', label: 'Learning workspace' },
      secondary: { href: '/kids.html', label: 'Start learning' },
    };
  }
  return {
    role: 'Learner',
    dashboard: { href: '/learner-portal.html', label: 'My learning workspace' },
  };
}

function getAccountName(user) {
  const name = typeof user?.name === 'string' ? user.name.trim() : '';
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  return name || email || 'Your account';
}

function createAccountIdentity(name, role) {
  const identity = document.createElement('div');
  identity.className = 'id-account__identity';

  const avatar = document.createElement('span');
  avatar.className = 'id-account__avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = name.charAt(0).toUpperCase() || 'I';

  const copy = document.createElement('span');
  copy.className = 'id-account__identity-copy';

  const displayName = document.createElement('strong');
  displayName.textContent = name;
  const roleLabel = document.createElement('small');
  roleLabel.textContent = role;
  copy.append(displayName, roleLabel);
  identity.append(avatar, copy);
  return identity;
}

function createAccountLink(destination, className) {
  const link = document.createElement('a');
  link.className = className;
  link.href = destination.href;
  link.textContent = destination.label;
  return link;
}

function createAccountSignOutButton(className = 'id-account__link id-account__sign-out') {
  const button = document.createElement('button');
  button.className = className;
  button.type = 'button';
  button.dataset.idAccountSignOut = 'true';
  button.textContent = 'Sign out';
  return button;
}

function accountNeedsPhone(user) {
  return Boolean(user && !user.phone && ['parent', 'educator', 'adult'].includes(user.role));
}

function createAccountStatus() {
  if (!accountActionStatus) return null;
  const status = document.createElement('p');
  status.className = 'id-account__status';
  status.setAttribute('role', 'status');
  status.textContent = accountActionStatus;
  return status;
}

function createAccountMenu(user) {
  const destination = getAccountDestination(user);
  const name = getAccountName(user);
  const root = document.createElement('div');
  root.className = 'id-account';
  root.dataset.idAccountRoot = 'true';

  const trigger = document.createElement('button');
  trigger.id = 'idAccountTrigger';
  trigger.className = 'id-account__trigger';
  trigger.type = 'button';
  trigger.setAttribute('aria-label', `Open account menu for ${name}`);
  trigger.setAttribute('aria-controls', 'idAccountMenu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('popovertarget', 'idAccountMenu');
  trigger.append(createAccountIdentity(name, destination.role));

  const menu = document.createElement('div');
  menu.id = 'idAccountMenu';
  menu.className = 'id-account__menu';
  menu.dataset.idAccountMenu = 'true';
  menu.dataset.open = 'false';
  menu.setAttribute('popover', 'auto');
  menu.setAttribute('aria-labelledby', trigger.id);
  menu.append(createAccountIdentity(name, destination.role));
  menu.append(createAccountLink(destination.dashboard, 'id-account__link'));
  if (destination.secondary) {
    menu.append(createAccountLink(destination.secondary, 'id-account__link'));
  }
  menu.append(createPhoneAlertsButton());
  if (accountNeedsPhone(user)) menu.append(createPhoneCaptureForm());
  const status = createAccountStatus();
  if (status) menu.append(status);
  menu.append(createAccountSignOutButton());
  root.append(trigger, menu);
  return root;
}

function accountMenuIsOpen(root) {
  const menu = root.querySelector('[data-id-account-menu]');
  if (!menu) return false;
  return typeof menu.showPopover === 'function'
    ? menu.matches(':popover-open')
    : menu.dataset.open === 'true';
}

function positionAccountMenu(root) {
  const trigger = root.querySelector('#idAccountTrigger');
  const menu = root.querySelector('[data-id-account-menu]');
  if (!trigger || !menu || !accountMenuIsOpen(root)) return;
  const supportsPopover = typeof menu.showPopover === 'function';
  const supportsAnchorPositioning = typeof CSS !== 'undefined'
    && CSS.supports?.('position-area: block-end');
  if (supportsPopover && supportsAnchorPositioning) return;

  const triggerBox = trigger.getBoundingClientRect();
  const width = menu.offsetWidth || Math.min(250, window.innerWidth - 24);
  const height = menu.offsetHeight;
  const left = Math.max(12, Math.min(triggerBox.right - width, window.innerWidth - width - 12));
  const top = Math.max(12, Math.min(triggerBox.bottom + 8, window.innerHeight - height - 12));
  menu.style.position = 'fixed';
  menu.style.margin = '0';
  menu.style.insetBlockStart = `${Math.round(top)}px`;
  menu.style.insetInlineStart = `${Math.round(left)}px`;
  menu.style.insetInlineEnd = 'auto';
}

function closeAccountMenu(root, restoreFocus = false) {
  const trigger = root.querySelector('#idAccountTrigger');
  const menu = root.querySelector('[data-id-account-menu]');
  if (!trigger || !menu) return;
  if (typeof menu.hidePopover === 'function') {
    if (accountMenuIsOpen(root)) menu.hidePopover();
  } else {
    menu.hidden = true;
    menu.dataset.open = 'false';
  }
  trigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger.focus();
}

function setupAccountMenu(root) {
  const trigger = root.querySelector('#idAccountTrigger');
  const menu = root.querySelector('[data-id-account-menu]');
  if (!trigger || !menu) return;
  const supportsPopover = typeof menu.showPopover === 'function'
    && typeof menu.hidePopover === 'function';
  const syncExpanded = (open) => trigger.setAttribute('aria-expanded', open ? 'true' : 'false');

  if (supportsPopover) {
    menu.addEventListener('toggle', (event) => {
      const open = event.newState === 'open';
      syncExpanded(open);
      if (open) positionAccountMenu(root);
    });
  } else {
    menu.hidden = true;
    trigger.addEventListener('click', (event) => {
      event.preventDefault();
      const open = menu.hidden;
      menu.hidden = !open;
      menu.dataset.open = String(open);
      syncExpanded(open);
      if (open) positionAccountMenu(root);
    });
  }

  root.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) {
      closeAccountMenu(root);
    }
  });

  if (accountMenuListenersBound) return;
  document.addEventListener('click', (event) => {
    const activeRoot = document.querySelector('[data-id-account-root]');
    const activeMenu = activeRoot?.querySelector('[data-id-account-menu]');
    if (!activeRoot || !activeMenu || typeof activeMenu.showPopover === 'function'
      || !accountMenuIsOpen(activeRoot) || activeRoot.contains(event.target)) return;
    closeAccountMenu(activeRoot);
  });
  document.addEventListener('keydown', (event) => {
    const activeRoot = document.querySelector('[data-id-account-root]');
    const activeMenu = activeRoot?.querySelector('[data-id-account-menu]');
    if (event.key !== 'Escape' || !activeRoot || !activeMenu || !accountMenuIsOpen(activeRoot)) return;
    event.preventDefault();
    closeAccountMenu(activeRoot, true);
  });
  const reposition = () => {
    const activeRoot = document.querySelector('[data-id-account-root]');
    if (activeRoot && accountMenuIsOpen(activeRoot)) positionAccountMenu(activeRoot);
  };
  window.addEventListener('resize', reposition, { passive: true });
  window.addEventListener('scroll', reposition, { passive: true });
  accountMenuListenersBound = true;
}

function setupAccountNavigation() {
  const desktopAuth = document.querySelector('.id-nav__auth');
  const menuButton = desktopAuth?.querySelector('[data-id-menu-open]');
  const drawer = document.getElementById('idDrawer');
  const drawerFoot = document.querySelector('.id-drawer__foot');
  if (!desktopAuth || !menuButton || !drawerFoot) return;

  const guestDesktopActions = Array.from(desktopAuth.children)
    .filter((child) => child !== menuButton)
    .map((child) => child.cloneNode(true));
  const guestDrawerActions = Array.from(drawerFoot.children).map((child) => child.cloneNode(true));

  bindPhoneAlertControls();
  bindPhoneCaptureControls();

  const handleAccountSignOut = async (event) => {
    const button = event.target.closest('[data-id-account-sign-out]');
    if (!button) return;
    event.preventDefault();
    if (accountSignOutInProgress) return;

    accountSignOutInProgress = true;
    accountActionStatus = '';
    button.disabled = true;
    button.textContent = 'Signing out…';
    try {
      const result = await signOutAccount();
      accountActionStatus = result.activityEmailError
        ? `You are signed out. ${result.activityEmailError}`
        : '';
    } catch (error) {
      accountActionStatus = error instanceof Error
        ? error.message
        : 'You could not be fully signed out. Please try again.';
      console.error('Could not fully confirm account sign-out.', error);
    } finally {
      accountSignOutInProgress = false;
      render();
    }
  };

  desktopAuth.addEventListener('click', handleAccountSignOut);
  drawerFoot.addEventListener('click', handleAccountSignOut);

  const render = () => {
    let user;
    try {
      user = getCachedAuthUser();
    } catch (error) {
      console.error('Could not read the saved account profile for homepage navigation.', error);
      return;
    }
    renderNavigationLinks(drawer, user);
    const accountRoot = user ? createAccountMenu(user) : null;
    const desktopActions = accountRoot
      ? [accountRoot]
      : guestDesktopActions.map((child) => child.cloneNode(true));
    const desktopStatus = createAccountStatus();
    desktopAuth.replaceChildren(...desktopActions, ...(desktopStatus ? [desktopStatus] : []), menuButton);

    if (user) {
      const destination = getAccountDestination(user);
      const mobileIdentity = createAccountIdentity(getAccountName(user), destination.role);
      mobileIdentity.classList.add('id-account__mobile-identity');
      const mobileActions = [
        mobileIdentity,
        createAccountLink(destination.dashboard, 'id-btn id-btn--primary id-account__mobile-dashboard'),
      ];
      if (destination.secondary) {
        mobileActions.push(createAccountLink(destination.secondary, 'id-btn id-btn--secondary id-account__mobile-dashboard'));
      }
      mobileActions.push(createPhoneAlertsButton('id-btn id-btn--secondary id-account__mobile-dashboard'));
      if (accountNeedsPhone(user)) mobileActions.push(createPhoneCaptureForm());
      const mobileStatus = createAccountStatus();
      if (mobileStatus) mobileActions.push(mobileStatus);
      mobileActions.push(createAccountSignOutButton('id-btn id-btn--secondary id-account__mobile-sign-out'));
      drawerFoot.replaceChildren(...mobileActions);
      setupAccountMenu(accountRoot);
    } else {
      const mobileStatus = createAccountStatus();
      drawerFoot.replaceChildren(
        ...guestDrawerActions.map((child) => child.cloneNode(true)),
        ...(mobileStatus ? [mobileStatus] : []),
      );
    }
  };

  render();
  window.addEventListener(AUTH_STATE_CHANGED_EVENT, render);
  window.addEventListener('storage', (event) => {
    if (event.key === AUTH_USER_STORAGE_KEY) render();
  });
}

function setupActionPopover() {
  const trigger = document.querySelector('[data-id-more-trigger]');
  const menu = document.getElementById('idMoreMenu');
  if (!trigger || !menu) return;

  const supportsPopover = typeof menu.showPopover === 'function' && menu.hasAttribute('popover');

  // Browsers without CSS anchor positioning get a measured position instead.
  const place = () => {
    if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('anchor-name: --id-anchor')) return;
    const box = trigger.getBoundingClientRect();
    const width = menu.offsetWidth || 240;
    const left = Math.max(12, Math.min(box.left, window.innerWidth - width - 12));
    menu.style.insetBlockStart = `${Math.round(box.bottom + 10)}px`;
    menu.style.insetInlineStart = `${Math.round(left)}px`;
  };

  const syncExpanded = () => {
    const open = supportsPopover ? menu.matches(':popover-open') : menu.dataset.open === 'true';
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  if (supportsPopover) {
    menu.addEventListener('toggle', (event) => {
      if (event.newState === 'open') place();
      syncExpanded();
    });
  } else {
    menu.hidden = true;

    const setOpen = (open) => {
      menu.hidden = !open;
      menu.dataset.open = open ? 'true' : 'false';
      if (open) place();
      syncExpanded();
    };

    trigger.addEventListener('click', () => setOpen(menu.hidden));
    document.addEventListener('click', (event) => {
      if (menu.hidden) return;
      if (menu.contains(event.target) || trigger.contains(event.target)) return;
      setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || menu.hidden) return;
      setOpen(false);
      trigger.focus();
    });
  }

  menu.addEventListener('click', (event) => {
    if (!event.target.closest('.id-popover__item')) return;
    if (supportsPopover && menu.matches(':popover-open')) menu.hidePopover();
    else menu.dataset.open = 'false';
  });

  window.addEventListener('resize', () => {
    const open = supportsPopover ? menu.matches(':popover-open') : menu.dataset.open === 'true';
    if (open) place();
  }, { passive: true });

  syncExpanded();
}

function setupStickyHeader() {
  if (!nav) return;

  const sync = () => {
    nav.dataset.idScrolled = window.scrollY > 8 ? 'true' : 'false';
  };

  sync();
  window.addEventListener('scroll', sync, { passive: true });
}

function setupReveal() {
  // Reveal cards stay visible at all times. A missed reveal left them at
  // opacity 0, so the page looked like the cards were gone.
  const items = Array.from(document.querySelectorAll('.featureTile, .id-card'));
  items.forEach((item, index) => {
    item.classList.add('id-reveal');
    if (!item.style.getPropertyValue('--id-delay')) {
      item.style.setProperty('--id-delay', String(index % 4));
    }
  });

  if (!items.length) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion || typeof IntersectionObserver !== 'function') {
    items.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });

  items.forEach((item) => observer.observe(item));

  // Safety net: no reveal card may stay hidden while it is on screen.
  window.setTimeout(() => {
    document.querySelectorAll('.id-reveal:not(.is-visible)').forEach((item) => {
      const rect = item.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) item.classList.add('is-visible');
    });
  }, 1200);
}

function setupSlideshowControl() {
  const control = document.getElementById('testPause');
  if (!control) return;

  const sync = () => {
    const label = control.textContent.trim().toLowerCase();
    control.dataset.state = label.startsWith('play') ? 'paused' : 'running';
  };

  sync();
  new MutationObserver(sync).observe(control, { childList: true, characterData: true, subtree: true });
}

function setupFooterFaq() {
  if (typeof window.openFooterInfo !== 'function') return;
  const openFooterInfo = window.openFooterInfo;
  window.openFooterInfo = (kind, ...args) => {
    if (kind === 'faq') {
      window.location.assign('/faq.html');
      return;
    }
    return openFooterInfo(kind, ...args);
  };
}

function init() {
  normalizeSiteNavigation();
  setupHomepageArtwork();
  updateCurrentNavigation();
  window.addEventListener('hashchange', updateCurrentNavigation);
  window.addEventListener('popstate', updateCurrentNavigation);
  if (nav) nav.dataset.idReady = 'true';
  setupDropdown();
  setupNavigationPopover();
  setupActionPopover();
  setupStickyHeader();
  setupReveal();
  setupSlideshowControl();
  setupFooterFaq();
  setupAccountNavigation();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}