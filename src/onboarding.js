import {
  getCurrentUser,
  signUp,
  signIn,
  updateUserProfile,
  getRoleDashboard,
  isSupabaseConfigured,
} from './supabaseClient.js';

const ONBOARDING_KEY = 'idilewa_onboarding_complete';
const ROLE_KEY = 'idilewa_selected_role';
const main = document.querySelector('#main');
const toastRoot = document.querySelector('#toast-root');

const asset = (path) => `/assets/${path}`;
const icons = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
  learn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16M8 7h8M8 11h7"/></svg>',
  culture: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function toast(message) {
  toastRoot.innerHTML = `<div class="toast">${escapeHtml(message)}</div>`;
  window.setTimeout(() => { toastRoot.innerHTML = ''; }, 2800);
}

function navigate(path) {
  history.pushState({}, '', path);
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function selectedRole() {
  return localStorage.getItem(ROLE_KEY) || 'child';
}

function roleName(role) {
  return role === 'educator' || role === 'tutor' ? 'Tutor' : role === 'parent' ? 'Parent' : 'Child';
}

function statusBar() {
  return `<div class="status-bar" aria-hidden="true"><span>9:41</span><span></span><span class="status-icons"><i class="signal"></i><i class="wifi"></i><i class="battery"></i></span></div>`;
}

function topbar(title = '', back = '') {
  return `${statusBar()}<div class="topbar">${back
    ? `<button type="button" class="icon-button" data-back="${escapeHtml(back)}" aria-label="Go back">←</button>`
    : '<span></span>'}<span class="brand-mark"><img src="${asset('idilewa-mark.png')}" alt="">${escapeHtml(title)}</span>${title ? '<span></span>' : '<button type="button" class="skip" data-route="/onboarding/role">Skip</button>'}</div>`;
}

function splashScreen() {
  document.title = 'Ìdíléwa';
  main.innerHTML = `<section class="splash" aria-label="Ìdíléwa splash screen">
    <div class="splash-inner">
      <img class="splash-logo" src="${asset('idilewa-mark.png')}" alt="Ìdíléwa mark">
      <h1>Ìdílẹ́wà</h1>
      <p>Preserving and Promoting African Voice</p>
      <img class="splash-art" src="${asset('landing-journey-learners.webp')}" alt="African children learning together">
    </div>
  </section>`;
  window.setTimeout(() => navigate('/onboarding/welcome'), 2600);
}

function welcomeScreen() {
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage">
    ${topbar('', '')}
    <div class="welcome-art"><img src="${asset('landing-journey-learners.webp')}" alt="African children smiling and learning together"></div>
    <div class="welcome-copy">
      <h1>Welcome to Ìdílẹ́wà!</h1>
      <p>Learn Yorùbá, Igbo, Hausa and Swahili through culture, stories, games and code.</p>
      <div class="actions"><button class="primary-button" type="button" data-route="/onboarding/role">Get Started <span aria-hidden="true">→</span></button><button class="secondary-button" type="button" data-route="/onboarding/role">Skip</button></div>
      <div class="dots" aria-hidden="true"><i class="active"></i><i></i><i></i></div>
    </div>
  </div></div></section>`;
}

function roleScreen() {
  const role = selectedRole();
  const cards = [
    ['child', 'As a Child', 'Sign up on your own and start learning.', 'landing-journey-learners.webp'],
    ['parent', 'As a Parent', "Follow your child's progress and manage their plan.", 'idilewa-family-view.png'],
    ['tutor', 'As a Tutor', 'Teach lessons and share cultural knowledge.', 'tutor-signup-happy-toon.webp'],
  ];
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${topbar('', '/onboarding/welcome')}
    <div class="screen-pad">
      <div class="screen-title"><h1>How would you like to join Idilewa?</h1></div>
      <div class="role-list">${cards.map(([key, title, description, image]) => `
        <button class="role-card ${role === key ? 'selected' : ''}" type="button" data-role="${key}">
          <img src="${asset(image)}" alt="">
          <span><strong>${title}</strong><small>${description}</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>`).join('')}</div>
      <div class="login-link">Already have an account? <button type="button" data-login="true">Log in</button></div>
    </div>
  </div></div></section>`;
}

function profileScreen() {
  const role = selectedRole();
  if (role === 'parent') return parentProfileScreen();
  if (role === 'tutor') return tutorProfileScreen();
  return childProfileScreen();
}

function childProfileScreen() {
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${topbar('', '/onboarding/role')}
    <div class="screen-pad">
      <div class="profile-layout">
        <aside class="profile-hero">
          <img id="avatar-preview" src="${asset('landing-journey-learners.webp')}" alt="Selected child avatar">
          <div><h2>Create Your Profile</h2><p>Let’s set up your learning profile.</p></div>
        </aside>
        <form id="child-profile-form" novalidate>
          <div class="form-grid">
            <div class="field"><label for="child-name">Nickname</label><input id="child-name" name="name" autocomplete="nickname" maxlength="80" required></div>
            <div class="field"><label for="child-password">Password or PIN</label><input id="child-password" name="password" type="password" autocomplete="new-password" minlength="12" required></div>
            <div class="field"><label for="child-age">Age group</label><select id="child-age" name="age" required><option value="">Choose age</option><option>3–5 years</option><option>6–10 years</option><option>11–14 years</option><option>15+ years</option></select></div>
            <div class="field"><label for="child-language">Language to learn</label><select id="child-language" name="language" required><option value="">Choose language</option><option>Yorùbá</option><option>Igbo</option><option>Hausa</option><option>Swahili</option></select></div>
            <div class="field full"><label for="child-email">Account email</label><input id="child-email" name="email" type="email" autocomplete="email" required></div>
            <div class="field full"><label for="guardian-code">Parent linking or guardian approval code</label><input id="guardian-code" name="guardianCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" aria-describedby="guardian-help" required><small id="guardian-help" class="muted">A six-digit verified guardian code is required.</small></div>
            <div class="field full"><label>Avatar</label><div class="avatar-grid">
              ${['child-language-yoruba.jpg','child-language-igbo.jpg','child-language-hausa.jpg','child-language-swahili.jpg','yoruba-kids-culture.jpg'].map((image, index) => `<button type="button" class="avatar-choice ${index === 0 ? 'selected' : ''}" data-avatar="${asset(image)}" aria-label="Choose avatar ${index + 1}"><img src="${asset(image)}" alt=""></button>`).join('')}
            </div></div>
          </div>
          <p class="form-error" id="child-error" role="alert"></p>
          <div class="profile-actions"><button class="primary-button" type="submit">Continue <span aria-hidden="true">→</span></button></div>
        </form>
      </div>
    </div>
  </div></div></section>`;
  bindAvatarPicker();
}

function parentProfileScreen() {
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${topbar('', '/onboarding/role')}
    <div class="screen-pad">
      <div class="profile-layout">
        <aside class="profile-hero"><img src="${asset('idilewa-family-view.png')}" alt="Idilewa family learning"><div><h2>Parent Profile</h2><p>Create your family account.</p></div></aside>
        <form id="parent-profile-form" novalidate>
          <div class="form-grid">
            <div class="field full"><label for="parent-name">Full name</label><input id="parent-name" name="name" autocomplete="name" required></div>
            <div class="field full"><label for="parent-email">Email address</label><input id="parent-email" name="email" type="email" autocomplete="email" required></div>
            <div class="field"><label for="parent-phone">Phone number</label><input id="parent-phone" name="phone" type="tel" autocomplete="tel"></div>
            <div class="field"><label for="parent-password">Password</label><input id="parent-password" name="password" type="password" autocomplete="new-password" minlength="12" required></div>
            <div class="field full"><label for="parent-goal">Learning goal</label><select id="parent-goal" name="goal"><option>Build a consistent learning habit</option><option>Support school learning</option><option>Preserve family language</option><option>Prepare for cultural events</option></select></div>
          </div>
          <p class="form-error" id="parent-error" role="alert"></p>
          <div class="profile-actions"><button class="primary-button" type="submit">Create Parent Account <span aria-hidden="true">→</span></button></div>
        </form>
      </div>
    </div>
  </div></div></section>`;
}

function tutorProfileScreen() {
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${topbar('', '/onboarding/role')}
    <div class="screen-pad">
      <div class="profile-layout">
        <aside class="profile-hero"><img src="${asset('tutor-signup-happy-toon.webp')}" alt="Idilewa tutor"><div><h2>Tutor Profile</h2><p>Share your language knowledge.</p></div></aside>
        <form id="tutor-profile-form" novalidate>
          <div class="form-grid">
            <div class="field"><label for="tutor-first">First name</label><input id="tutor-first" name="firstName" autocomplete="given-name" required></div>
            <div class="field"><label for="tutor-last">Last name</label><input id="tutor-last" name="lastName" autocomplete="family-name" required></div>
            <div class="field full"><label for="tutor-email">Email address</label><input id="tutor-email" name="email" type="email" autocomplete="email" required></div>
            <div class="field"><label for="tutor-language">Language taught</label><select id="tutor-language" name="language" required><option value="">Choose language</option><option>Yorùbá</option><option>Igbo</option><option>Hausa</option><option>Swahili</option></select></div>
            <div class="field"><label for="tutor-level">Teaching level</label><select id="tutor-level" name="level"><option>Beginner</option><option>Primary</option><option>Secondary</option><option>Adult learners</option></select></div>
            <div class="field"><label for="tutor-password">Password</label><input id="tutor-password" name="password" type="password" autocomplete="new-password" minlength="12" required></div>
            <div class="field"><label for="tutor-country">Country</label><input id="tutor-country" name="country" autocomplete="country-name" required></div>
            <div class="field full"><label for="tutor-bio">Short biography</label><textarea id="tutor-bio" name="bio" maxlength="500" required></textarea></div>
          </div>
          <p class="form-error" id="tutor-error" role="alert"></p>
          <div class="profile-actions"><button class="primary-button" type="submit">Submit for Verification <span aria-hidden="true">→</span></button></div>
        </form>
      </div>
    </div>
  </div></div></section>`;
}

function bindAvatarPicker() {
  document.querySelectorAll('[data-avatar]').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('[data-avatar]').forEach((item) => item.classList.remove('selected'));
      button.classList.add('selected');
      document.querySelector('#avatar-preview').src = button.dataset.avatar;
    });
  });
}

function bottomNav(active) {
  return `<nav class="bottom-nav" aria-label="Main navigation">
    <a class="${active === 'home' ? 'active' : ''}" href="/dashboard/child">${icons.home}<span>Home</span></a>
    <a class="${active === 'learn' ? 'active' : ''}" href="/learn">${icons.learn}<span>Learn</span></a>
    <a class="${active === 'culture' ? 'active' : ''}" href="/explore">${icons.culture}<span>Culture</span></a>
    <a class="${active === 'profile' ? 'active' : ''}" href="/profile">${icons.profile}<span>Profile</span></a>
  </nav>`;
}

function dashboardApp(role) {
  const user = getCurrentUser() || {};
  const name = escapeHtml(user.name || (role === 'child' ? 'SuperStar' : roleName(role)));
  const roleLabel = roleName(role);
  if (role === 'parent') {
    return `<div class="app-content">
      <h1>Family learning</h1>
      <div class="app-grid">
        <section class="content-card"><h2>Linked children</h2><p>No child profiles linked yet.</p><a class="primary-button" href="/parents.html#/parent-children">Manage children</a></section>
        <section class="content-card"><h2>Learning progress</h2><p>Child lesson history will appear here.</p></section>
        <section class="content-card plan-card"><h2>My plan</h2><p>Manage your subscription and billing.</p><a class="primary-button" href="/pricing.html">View plans</a></section>
      </div>
    </div>`;
  }
  if (role === 'tutor') {
    return `<div class="app-content">
      <h1>Tutor dashboard</h1>
      <div class="app-grid">
        <section class="content-card"><h2>Verification</h2><p>Your tutor profile is pending review until approval is confirmed.</p></section>
        <section class="content-card"><h2>Upcoming sessions</h2><p>No sessions scheduled.</p></section>
        <section class="content-card"><h2>Teaching content</h2><a class="primary-button" href="/course.html">Open learning content</a></section>
      </div>
    </div>`;
  }
  return `<div class="app-content">
    <h1>Hello, ${name}!</h1>
    <div class="app-grid">
      <section class="stat-card"><div><small>Day streak</small><strong>7</strong></div><span aria-hidden="true">🔥</span></section>
      <section class="stat-card"><div><small>Points</small><strong>120</strong></div><span aria-hidden="true">⭐</span></section>
      <section class="continue-card"><div><small>Continue lesson</small><h2>Yorùbá Course</h2><a class="primary-button" href="/learn">Continue lesson</a></div><img src="${asset('yoruba-educator-woman.jpg')}" alt="Yorùbá teacher"></section>
      <section class="category-grid">
        <a class="category-card" href="/kids.html"><span>🎮</span><strong>Games</strong></a>
        <a class="category-card" href="/heritage-library.html"><span>📖</span><strong>Stories</strong></a>
        <a class="category-card" href="/explore"><span>🏛️</span><strong>Culture</strong></a>
        <a class="category-card" href="/development-center.html"><span>💻</span><strong>Code</strong></a>
      </section>
    </div>
  </div>`;
}

function appShell(path, active, content) {
  const user = getCurrentUser() || {};
  const role = user.role || selectedRole();
  const name = escapeHtml(user.name || roleName(role));
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${statusBar()}
    <header class="app-header"><div class="brand-mark"><img src="${asset('idilewa-mark.png')}" alt="">Ìdíléwa</div><div class="profile-mini"><span><strong>${name}</strong><br><small>${roleName(role)} account</small></span><img src="${asset(role === 'tutor' ? 'tutor-signup-happy-toon.webp' : 'child-language-yoruba.jpg')}" alt=""></div></header>
    ${content}
    ${bottomNav(active)}
  </div></div></section>`;
}

async function dashboardScreen(role) {
  if (isSupabaseConfigured) {
    try {
      const endpoint = role === 'parent' ? '/api/dashboard/parent' : role === 'tutor' ? '/api/dashboard/educator' : '/api/dashboard/child';
      await getRoleDashboard(endpoint);
    } catch (error) {
      // Local UI remains available if a session is not present or a test account has no server dashboard yet.
    }
  }
  appShell(`/dashboard/${role}`, 'home', dashboardApp(role));
}

function learnScreen() {
  const teacher = asset('teacher-guides/yoruba-iya-aduke.png');
  const lessons = [
    ['1', 'Greetings and Introductions', '7 min · 10 XP'],
    ['2', 'Family and Friends', '7 min · 15 XP'],
    ['3', 'Daily Life', '10 min · 20 XP'],
  ];
  appShell('/learn', 'learn', `<div class="app-content">
    <div class="lesson-banner"><div><small>Yorùbá Course</small><h1>Learn with Ìyá Adùkẹ́</h1></div><img src="${teacher}" alt="Ìyá Adùkẹ́, Yorùbá teacher"></div>
    <div class="progress-card" style="margin-top:12px"><div style="display:flex;justify-content:space-between"><strong>Your progress</strong><strong>35%</strong></div><div class="progress-line" style="margin-top:8px"><i style="width:35%"></i></div></div>
    <div class="lesson-list">${lessons.map(([number, title, meta]) => `<article class="lesson-row"><span class="number">${number}</span><span><strong>${title}</strong><small>${meta}</small></span><button type="button" data-route="/course.html">Start</button></article>`).join('')}</div>
  </div>`);
}

function exploreScreen() {
  const cards = [
    ['Oríkì', 'heritage-library/entry-yo-01.jpg', 'heritage-library.html', true],
    ['Proverbs', 'heritage-library/collection-proverbs.jpg', '/owe.html', false],
    ['Traditions', 'heritage-library/collection-history.jpg', '/heritage-library.html', false],
    ['Ifá', 'page-ifa-1.jpg', '/oral.html', false],
    ['Oral Traditions', 'heritage-library/collection-lullabies.jpg', '/oral.html', false],
    ['Native Voices', 'voice-lessons-welcome.jpg', '/voice_lessons.html', false],
    ['Games', 'african-kids-friends.jpg', '/kids.html', false],
  ];
  appShell('/explore', 'culture', `<div class="app-content"><h1>Explore Culture</h1><div class="culture-grid">${cards.map(([title, image, href, featured]) => `<a class="${featured ? 'culture-card featured' : 'culture-card'}" href="${href}"><img src="${asset(image)}" alt=""><strong>${title}</strong></a>`).join('')}</div></div>`);
}

function profileScreenApp() {
  const user = getCurrentUser() || {};
  const role = user.role || selectedRole();
  appShell('/profile', 'profile', `<div class="app-content">
    <section class="profile-mini" style="justify-content:center;margin:4px 0 18px"><img src="${asset(role === 'tutor' ? 'tutor-signup-happy-toon.webp' : 'child-language-yoruba.jpg')}" alt=""><span><strong>${escapeHtml(user.name || roleName(role))}</strong><br><small>${roleName(role)} account</small></span></section>
    <div class="progress-card"><strong>Your Progress</strong><div class="profile-progress" style="margin-top:10px"><i style="width:35%"></i></div></div>
    <section class="plan-card content-card" style="margin-top:12px"><h2>My Plan</h2><p>Free learner plan</p><a class="primary-button" href="/pricing.html">Upgrade Plan</a></section>
    <section class="menu-card" style="margin-top:12px"><a href="/profile.html">Settings <span>›</span></a><a href="/parents.html#/parent-children">Parent linking <span>›</span></a><a href="/faq.html">Help & Support <span>›</span></a><a href="/about.html">About Ìdíléwa <span>›</span></a></section>
  </div>`);
}

async function handleProfileSubmit(event, role) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  submit.textContent = 'Creating account…';
  const data = new FormData(form);
  try {
    if (!isSupabaseConfigured) throw new Error('Account storage is not configured on this deployment.');
    let result;
    if (role === 'child') {
      const code = String(data.get('guardianCode') || '').trim();
      const approvalResponse = await fetch('/api/guardian/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: String(data.get('email')).trim(), code }),
      });
      const approval = await approvalResponse.json().catch(() => null);
      if (!approvalResponse.ok || !approval?.approvalId) throw new Error(approval?.error || 'The guardian approval code is invalid or expired.');
      result = await signUp({
        email: String(data.get('email')),
        password: String(data.get('password')),
        name: String(data.get('name')),
        role: 'child',
        guardianAccessRequestId: approval.approvalId,
        redirectRoute: 'profile',
      });
    } else if (role === 'parent') {
      result = await signUp({
        email: String(data.get('email')),
        password: String(data.get('password')),
        name: String(data.get('name')),
        phone: String(data.get('phone') || ''),
        role: 'parent',
        redirectRoute: 'parent-dashboard',
      });
    } else {
      result = await signUp({
        email: String(data.get('email')),
        password: String(data.get('password')),
        name: `${String(data.get('firstName')).trim()} ${String(data.get('lastName')).trim()}`.trim(),
        role: 'educator',
        educatorProfile: {
          country: String(data.get('country')),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          teachingSubject: String(data.get('language')),
          teachingExperience: String(data.get('level')),
          qualifications: String(data.get('bio')),
        },
        redirectRoute: 'tutor-profile',
      });
    }
    if (!result.session) {
      toast('Account created. Confirm your email before signing in.');
      window.setTimeout(() => navigate(role === 'parent' ? '/parents.html#/parent-login' : role === 'tutor' ? '/login.html' : '/login.html'), 900);
      return;
    }
    localStorage.setItem(ONBOARDING_KEY, 'true');
    await updateUserProfile({
      onboarding_complete: true,
      selected_language: role === 'child' ? String(data.get('language') || '') : undefined,
      age_group: role === 'child' ? String(data.get('age') || '') : undefined,
      learning_goal: role === 'parent' ? String(data.get('goal') || '') : undefined,
      teaching_language: role === 'tutor' ? String(data.get('language') || '') : undefined,
    }).catch(() => null);
    window.location.assign(role === 'child'
      ? '/profile.html'
      : role === 'parent'
        ? '/parents.html#/parent-dashboard'
        : '/educator-portal.html#/tutor-profile');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Your profile could not be created.';
    const alert = form.querySelector('.form-error');
    if (alert) alert.textContent = message;
  } finally {
    submit.disabled = false;
  }
}

function bindGlobalEvents() {
  document.querySelectorAll('[data-route]').forEach((element) => {
    element.addEventListener('click', () => navigate(element.dataset.route));
  });
  document.querySelectorAll('[data-back]').forEach((element) => {
    element.addEventListener('click', () => navigate(element.dataset.back));
  });
  document.querySelectorAll('[data-role]').forEach((button) => {
    button.addEventListener('click', () => {
      localStorage.setItem(ROLE_KEY, button.dataset.role);
      navigate('/onboarding/profile');
    });
  });
  document.querySelector('[data-login]')?.addEventListener('click', () => {
    window.location.assign('/login.html');
  });
  document.querySelector('#child-profile-form')?.addEventListener('submit', (event) => handleProfileSubmit(event, 'child'));
  document.querySelector('#parent-profile-form')?.addEventListener('submit', (event) => handleProfileSubmit(event, 'parent'));
  document.querySelector('#tutor-profile-form')?.addEventListener('submit', (event) => handleProfileSubmit(event, 'tutor'));
  document.querySelectorAll('a[href^="/"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const href = link.getAttribute('href');
      if (href && ['/onboarding/', '/dashboard/', '/learn', '/explore', '/profile'].some((prefix) => href.startsWith(prefix))) {
        event.preventDefault();
        navigate(href);
      }
    });
  });
}

async function render() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/onboarding/splash') splashScreen();
  else if (path === '/onboarding/welcome') welcomeScreen();
  else if (path === '/onboarding/role') roleScreen();
  else if (path === '/onboarding/profile') profileScreen();
  else if (path === '/dashboard/child') await dashboardScreen('child');
  else if (path === '/dashboard/parent') await dashboardScreen('parent');
  else if (path === '/dashboard/tutor') await dashboardScreen('tutor');
  else if (path === '/learn') learnScreen();
  else if (path === '/explore') exploreScreen();
  else if (path === '/profile') profileScreenApp();
  else navigate('/onboarding/welcome');
  bindGlobalEvents();
  main.focus({ preventScroll: true });
}

window.addEventListener('popstate', render);
render();
