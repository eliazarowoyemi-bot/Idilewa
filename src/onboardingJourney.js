const ASSETS = {
  children: '/assets/african-kids-friends.jpg',
  childCulture: '/assets/yoruba-kids-culture.jpg',
  family: '/assets/story-grandmother.jpg',
  tutor: '/assets/yoruba-educator-man.jpg',
  code: '/assets/code-kids.jpg',
};

const LANGUAGES = [
  ['yoruba', 'Yorùbá'],
  ['igbo', 'Igbo'],
  ['hausa', 'Hausa'],
  ['swahili', 'Swahili'],
];

const CATEGORIES = [
  { title: 'Oríkì', description: 'Praise poetry and names', image: '/assets/page-oriki-1.jpg', route: 'oriki' },
  { title: 'Proverbs', description: 'Words of wisdom in context', image: '/assets/page-owe-1.jpg', route: 'owe' },
  { title: 'Traditions', description: 'Stories, history and heritage', image: '/assets/page-oral-1.jpg', route: 'heritage-library' },
  { title: 'Ifá', description: 'A cultural collection', image: '', route: '' },
  { title: 'Oral traditions', description: 'Listen to community voices', image: '/assets/page-oral_genre-1.jpg', route: 'oral' },
  { title: 'Native voices', description: 'Listen and learn from speakers', image: '/assets/listening-reader.jpg', route: 'voices' },
  { title: 'Games', description: 'Practice through play', image: '/assets/page-ere_game-1.jpg', route: 'kids' },
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function normalizeLanguageId(value) {
  const languageId = value === 'kiswahili' ? 'swahili' : value;
  return LANGUAGES.some(([id]) => id === languageId) ? languageId : 'yoruba';
}

function languageNameFor(value) {
  const languageId = normalizeLanguageId(value);
  return LANGUAGES.find(([id]) => id === languageId)?.[1] || 'Yorùbá';
}

function button(label, route, className = 'journey-button journey-button-primary', extra = '') {
  return `<a class="${className}" href="/${route.replaceAll('-', '/') }" data-route="${route}" data-auth-ignore="true" ${extra}>${label}</a>`;
}

function bottomNav(active, icon) {
  const items = [
    ['child-dashboard', 'Home', 'home'],
    ['learn', 'Learn', 'book'],
    ['explore', 'Explore', 'compass'],
    ['profile', 'Profile', 'user'],
  ];
  return `<nav class="journey-bottom-nav" aria-label="Learning navigation">${items.map(([route, label, glyph]) => `<a href="/${route === 'child-dashboard' ? 'dashboard/child' : route}" data-route="${route}" class="${active === route ? 'is-active' : ''}" ${active === route ? 'aria-current="page"' : ''}>${icon(glyph, 19)}<span>${label}</span></a>`).join('')}</nav>`;
}

function splash() {
  return `<main class="journey-screen journey-splash" aria-label="Ìdílẹ́wà welcome">
    <div class="journey-splash-inner">
      <img class="journey-splash-mark" src="/assets/idilewa-mark.png" alt="Ìdílẹ́wà tree mark" />
      <p class="journey-splash-wordmark">Ìdílẹ́wà</p>
      <p class="journey-splash-tagline">Preserving and Promoting<br />African Voice</p>
      <img class="journey-splash-art" src="${ASSETS.childCulture}" alt="Children learning together in traditional clothing" fetchpriority="high" />
      <span class="journey-splash-loading" aria-hidden="true"></span>
    </div>
  </main>`;
}

function welcome() {
  return `<main class="journey-screen journey-welcome">
    <a class="journey-skip" href="/onboarding/role" data-route="onboarding-role">Skip</a>
    <section class="journey-welcome-copy">
      <span class="journey-eyebrow">Language · culture · creativity</span>
      <h1>Welcome to <em>Ìdílẹ́wà!</em></h1>
      <p>Learn Yorùbá, Igbo, Hausa and Swahili through culture, stories, games and code.</p>
      ${button('Get started <span aria-hidden="true">→</span>', 'onboarding-role')}
      <div class="journey-dots" aria-label="Step 1 of 3"><span class="is-active"></span><span></span><span></span></div>
    </section>
    <figure class="journey-welcome-art"><img src="${ASSETS.children}" alt="Children discovering language and culture together" fetchpriority="high" /></figure>
  </main>`;
}

function rolePicker(icon, selectedRole) {
  const roles = [
    { value: 'child', title: 'As a Child', copy: 'Learn with a parent or guardian by your side.', image: ASSETS.children, alt: 'Children learning together' },
    { value: 'parent', title: 'As a Parent', copy: 'Support your child’s progress and manage their plan.', image: ASSETS.family, alt: 'A family sharing a story' },
    { value: 'tutor', title: 'As a Tutor', copy: 'Teach lessons and share cultural knowledge.', image: ASSETS.tutor, alt: 'Idilewa language educator' },
  ];
  return `<main class="journey-screen journey-flow-screen">
    <header class="journey-step-header"><a href="/onboarding/welcome" data-route="onboarding-welcome" aria-label="Back to welcome">${icon('arrow', 20)}</a><span>02 <i></i> 03</span></header>
    <section class="journey-narrow-content"><span class="journey-eyebrow">Your Idilewa journey</span><h1>How would you like to join Idilewa?</h1>
      <div class="journey-role-list">${roles.map((role) => `<button class="journey-role-card ${selectedRole === role.value ? 'is-selected' : ''}" type="button" data-action="onboarding-select-role" data-role="${role.value}" aria-pressed="${selectedRole === role.value}"><img src="${role.image}" alt="${role.alt}" loading="lazy" /><span class="journey-role-copy"><strong>${role.title}</strong><small>${role.copy}</small></span><span class="journey-role-arrow" aria-hidden="true">${icon('arrow', 20)}</span></button>`).join('')}</div>
      <p class="journey-login-prompt">Already have an account? <a href="/parents.html#/parent-login" data-auth-role="parent" data-auth-mode="signin">Log in</a></p>
    </section>
  </main>`;
}

function languageOptions(selected) {
  return LANGUAGES.map(([value, label]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`).join('');
}

function childSetup(values, user, icon) {
  const ageOptions = [
    ['under_6', 'Under 6 years'], ['6_8', '6–8 years'], ['9_12', '9–12 years'], ['13_17', '13–17 years'],
  ];
  const signedInParent = user?.role === 'parent';
  return `<form class="journey-form" data-onboarding-form="child" novalidate>
    <div class="journey-form-grid">
      <label>Child’s nickname<input name="childName" data-onboarding-field="childName" value="${escapeHtml(values.childName)}" maxlength="80" autocomplete="off" required placeholder="What should we call your learner?" /></label>
      <label>Age group<select name="ageGroup" data-onboarding-field="ageGroup" required><option value="">Choose an age group</option>${ageOptions.map(([value, label]) => `<option value="${value}" ${values.ageGroup === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>Language to learn<select name="language" data-onboarding-field="language" required>${languageOptions(values.language || 'yoruba')}</select></label>
      <fieldset class="journey-avatar-options"><legend>Avatar choice</legend><p>Choose an approved profile ID. Artwork will appear when the original avatar files are available.</p><div>${['a1', 'a2', 'a3', 'a4'].map((value, index) => `<label class="journey-avatar-choice"><input type="radio" name="avatar" data-onboarding-field="avatar" value="${value}" ${values.avatar === value || (!values.avatar && index === 0) ? 'checked' : ''} /><span aria-hidden="true">${index + 1}</span><small>Avatar ${index + 1}</small></label>`).join('')}</div></fieldset>
      <label>Parent or guardian email<input name="parentEmail" data-onboarding-field="parentEmail" type="email" autocomplete="email" value="${escapeHtml(values.parentEmail || user?.email || '')}" placeholder="Optional link for a guardian" ${signedInParent ? 'readonly' : ''} /></label>
      ${signedInParent ? `<label>Parent or guardian name<input name="parentName" data-onboarding-field="parentName" value="${escapeHtml(values.parentName || user.name || '')}" maxlength="100" autocomplete="name" required /></label><label>Relationship<select name="relationship" data-onboarding-field="relationship" required><option value="parent">Parent</option><option value="legal_guardian">Legal guardian</option><option value="authorized_caregiver">Authorized caregiver</option></select></label><label class="journey-consent"><input type="checkbox" name="consent" required /><span>I confirm I am authorized to create this profile and approve the collection of this information. I have reviewed the <a href="/?view=privacy">privacy information</a>.</span></label>` : `<div class="journey-guardian-note">${icon('lock', 18)} Child profiles are created and protected by a parent or guardian.</div>`}
    </div>
    <p class="journey-form-error" data-onboarding-feedback role="alert" aria-live="polite" hidden></p>
    <button class="journey-button journey-button-primary journey-form-submit" type="submit">${signedInParent ? 'Create child profile' : 'Continue with a parent or guardian'} <span aria-hidden="true">→</span></button>
    ${signedInParent ? '' : '<a class="journey-account-link" href="/parents.html#/parent-signup" data-auth-role="parent" data-auth-mode="signup">Create a parent account first</a>'}
  </form>`;
}

function parentSetup(values) {
  return `<form class="journey-form" data-onboarding-form="parent" novalidate>
    <div class="journey-form-grid"><label>Full name<input name="name" data-onboarding-field="name" autocomplete="name" maxlength="80" required value="${escapeHtml(values.name)}" placeholder="Your name" /></label><label>Email address<input name="email" data-onboarding-field="email" type="email" autocomplete="email" required value="${escapeHtml(values.email)}" placeholder="you@example.com" /></label><label>Phone number <span class="journey-optional">(optional)</span><input name="phone" data-onboarding-field="phone" type="tel" autocomplete="tel" value="${escapeHtml(values.phone)}" placeholder="+234…" /></label><label>Password<input name="password" data-onboarding-field="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required placeholder="At least 12 characters" /></label></div>
    <p class="journey-password-hint">Use 12–128 characters with uppercase and lowercase letters, a number and a symbol.</p><p class="journey-form-error" data-onboarding-feedback role="alert" aria-live="polite" hidden></p>
    <button class="journey-button journey-button-primary journey-form-submit" type="submit">Create parent account <span aria-hidden="true">→</span></button>
    <p class="journey-secure-note">Your account uses Idilewa’s existing secure sign-up and email-confirmation flow.</p>
  </form>`;
}

function tutorSetup(values) {
  const select = (name, label, options) => `<label>${label}<select name="${name}" data-onboarding-field="${name}" required><option value="">Choose ${label.toLowerCase()}</option>${options.map((value) => `<option value="${escapeHtml(value)}" ${values[name] === value ? 'selected' : ''}>${escapeHtml(value)}</option>`).join('')}</select></label>`;
  return `<form class="journey-form" data-onboarding-form="tutor" novalidate>
    <div class="journey-form-grid"><label>Full name<input name="name" data-onboarding-field="name" autocomplete="name" maxlength="80" required value="${escapeHtml(values.name)}" placeholder="Your name" /></label><label>Email address<input name="email" data-onboarding-field="email" type="email" autocomplete="email" required value="${escapeHtml(values.email)}" placeholder="you@example.com" /></label><label>Password<input name="password" data-onboarding-field="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required placeholder="At least 12 characters" /></label>${select('teachingSubject', 'Primary language or subject', ['Yorùbá', 'Igbo', 'Hausa', 'Arabic', 'Kiswahili', 'Mathematics', 'English', 'Science', 'Coding', 'Other'])}${select('teachingExperience', 'Teaching experience', ['Less than 1 year', '1–3 years', '4–7 years', '8+ years'])}${select('country', 'Country', ['United Kingdom', 'Nigeria', 'Ghana', 'United States', 'Canada', 'Other'])}${select('timeZone', 'Time zone', ['Europe/London', 'Africa/Lagos', 'Africa/Accra', 'America/New_York', 'America/Los_Angeles', 'other'])}<label class="journey-field-wide">Biography / qualifications<textarea name="qualifications" data-onboarding-field="qualifications" rows="3" maxlength="600" placeholder="Share relevant experience (optional)">${escapeHtml(values.qualifications)}</textarea></label></div>
    <p class="journey-form-error" data-onboarding-feedback role="alert" aria-live="polite" hidden></p>
    <button class="journey-button journey-button-primary journey-form-submit" type="submit">Create tutor account <span aria-hidden="true">→</span></button>
    <p class="journey-secure-note">Tutor access remains subject to Idilewa’s existing verification and approval process.</p>
  </form>`;
}

function profileSetup(role, values, user, icon) {
  const setup = role === 'parent' ? parentSetup(values) : role === 'tutor' ? tutorSetup(values) : childSetup(values, user, icon);
  const description = role === 'parent'
    ? 'Create your family account to manage profiles, goals and plans.'
    : role === 'tutor'
      ? 'Tell us about your teaching focus. Tutor access is reviewed before learners can be managed.'
      : 'Create a safe learning profile with a parent or guardian.';
  return `<main class="journey-screen journey-flow-screen journey-profile-setup">
    <header class="journey-step-header"><a href="/onboarding/role" data-route="onboarding-role" aria-label="Back to role selection">${icon('arrow', 20)}</a><span>03 <i></i> 03</span></header>
    <section class="journey-setup-content"><div class="journey-setup-heading"><div class="journey-setup-progress"><span class="is-active">${icon('user', 15)}</span><i></i><span>${icon('lock', 15)}</span><i></i><span>${icon('check', 15)}</span></div><span class="journey-eyebrow">${role === 'child' ? 'Learner profile' : `${role} account`}</span><h1>${role === 'child' ? 'Create a child profile' : role === 'parent' ? 'Create your family account' : 'Set up your tutor profile'}</h1><p>${description}</p></div>${setup}</section>
  </main>`;
}

function learnerDashboard({ user, progressRecords, icon }) {
  const name = escapeHtml(user?.name || 'Learner');
  const completed = progressRecords.filter((entry) => entry.lessonType === 'lesson' && entry.completedAt).length;
  const languageId = normalizeLanguageId(user?.learning_language);
  const languageName = languageNameFor(languageId);
  const image = user?.avatar || ASSETS.childCulture;
  return `<main class="journey-screen journey-app-screen">
    <header class="journey-app-header"><div class="journey-user-greeting"><img src="${escapeHtml(image)}" alt="${name}’s profile" /><div><span class="journey-eyebrow">Your learning home</span><h1>Hello, ${name}</h1><p>Keep learning, one small step at a time.</p></div></div><button class="journey-icon-button" type="button" aria-label="Notifications">${icon('bell', 20)}</button></header>
    <div class="journey-app-content"><div class="journey-stat-row"><article><span>${icon('sparkles', 20)}</span><strong>${Number(user?.streak) || 0}</strong><small>Day streak</small></article><article><span>${icon('star', 20)}</span><strong>${Number(user?.points) || 0}</strong><small>Points</small></article></div>
      <section class="journey-continue-card"><img src="${ASSETS.children}" alt="Children exploring a lesson together" loading="lazy" /><div><span class="journey-eyebrow">Your next step</span><h2>${completed ? 'Continue learning' : 'Your first lesson is ready'}</h2><p>${escapeHtml(languageName)} · Greetings and introductions</p><a href="/course.html#/course?lang=${languageId}&level=beginner" data-route="course" data-lang="${languageId}" data-level="beginner" class="journey-button journey-button-light">${completed ? 'Continue lesson' : 'Start learning'} <span aria-hidden="true">→</span></a></div></section>
      <div class="journey-shortcut-grid">${[['Games', 'kids', 'game'], ['Stories', 'heritage-library', 'book'], ['Culture', 'explore', 'compass'], ['Code', 'development-center', 'code']].map(([label, route, glyph]) => `<a href="/${route}" data-route="${route}">${icon(glyph, 22)}<span>${label}</span></a>`).join('')}</div>
      <section class="journey-explore-more"><div class="journey-section-heading"><div><span class="journey-eyebrow">Explore more</span><h2>Culture and creativity</h2></div><a href="/explore" data-route="explore">See all ${icon('arrow', 14)}</a></div><div class="journey-mini-cards"><a href="/oriki" data-route="oriki"><img src="/assets/page-oriki-1.jpg" alt="Oríkì cultural storytelling" loading="lazy" /><strong>Oríkì</strong></a><a href="/owe" data-route="owe"><img src="/assets/page-owe-1.jpg" alt="A proverb from the Idilewa library" loading="lazy" /><strong>Proverbs</strong></a><a href="/kids" data-route="kids"><img src="${ASSETS.code}" alt="Children creating together" loading="lazy" /><strong>Games</strong></a></div></section>
      <p class="journey-progress-note">${completed ? `${completed} saved lesson${completed === 1 ? '' : 's'} in your account` : 'Your saved lesson progress will appear here after your first lesson.'}</p>
    </div>${bottomNav('child-dashboard', icon)}
  </main>`;
}

function learn({ user, language, progressRecords, icon }) {
  const activeLanguage = normalizeLanguageId(language);
  const languageName = languageNameFor(activeLanguage);
  const completedIds = new Set(progressRecords.filter((item) => item.lessonType === 'lesson' && item.completedAt).map((item) => item.lessonId));
  const lessons = [
    { id: `${activeLanguage}-beginner-01`, courseId: 'beginner-01', module: 'greetings', title: 'Greetings and introductions', duration: '5 min', xp: 10 },
    { id: `${activeLanguage}-beginner-06`, courseId: 'beginner-06', module: 'people', title: 'Family and friends', duration: '7 min', xp: 15 },
    { id: `${activeLanguage}-beginner-11`, courseId: 'beginner-11', module: 'everyday', title: 'Daily life', duration: '8 min', xp: 15 },
  ];
  const finished = lessons.filter((lesson) => completedIds.has(lesson.id)).length;
  const teacherImage = activeLanguage === 'yoruba'
    ? '<img src="/assets/yoruba-educator-woman.jpg" alt="Ìyá Adùkẹ́, Idilewa Yorùbá educator" />'
    : `<span class="journey-teacher-unavailable">Original approved ${escapeHtml(languageName)} educator artwork is not available.</span>`;
  const teacherHeading = activeLanguage === 'yoruba' ? 'Learn with Ìyá Adùkẹ́' : `Your ${languageName} course`;
  return `<main class="journey-screen journey-app-screen">
    <header class="journey-app-bar"><a href="/dashboard/child" data-route="child-dashboard" aria-label="Back to home">${icon('arrow', 20)}</a><h1>Learn</h1><a href="/profile" data-route="profile" aria-label="Your profile">${icon('user', 20)}</a></header>
    <div class="journey-app-content"><label class="journey-language-select">Learning language<select aria-label="Learning language" data-onboarding-language>${LANGUAGES.map(([id, label]) => `<option value="${id}" ${id === activeLanguage ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <section class="journey-course-card">${teacherImage}<div><span>${languageName} course</span><h2>${teacherHeading}</h2><p>${activeLanguage === 'yoruba' ? 'Language, practice and culture together.' : 'A language pathway from Idilewa’s existing course catalogue.'}</p></div></section>
      <div class="journey-section-heading"><div><span class="journey-eyebrow">Your course</span><h2>Lessons</h2></div><span class="journey-progress-pill">${finished} of ${lessons.length} complete</span></div>
      <ol class="journey-lesson-list">${lessons.map((lesson, index) => { const done = completedIds.has(lesson.id); const lessonUrl = `/lesson.html#/lesson?lang=${activeLanguage}&level=beginner&module=${lesson.module}&lesson=${lesson.courseId}`; return `<li class="journey-lesson-item"><span class="journey-lesson-number ${done ? 'is-complete' : ''}">${done ? icon('check', 18) : index + 1}</span><div><h3>${lesson.title}</h3><p>${lesson.duration} · ${lesson.xp} XP</p></div><a href="${lessonUrl}" data-route="lesson" data-lang="${activeLanguage}" data-level="beginner" data-module="${lesson.module}" data-lesson="${lesson.courseId}" aria-label="${done ? 'Review' : 'Start'} ${lesson.title}">${icon(done ? 'check' : 'play', 18)}</a></li>`; }).join('')}</ol>
      <div class="journey-progress-panel"><div><strong>Your progress</strong><span>${Math.round((finished / lessons.length) * 100)}%</span></div><div class="journey-progress-track" role="progressbar" aria-label="Course progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((finished / lessons.length) * 100)}"><span style="width:${Math.round((finished / lessons.length) * 100)}%"></span></div></div>
      <p class="journey-progress-note">${user ? 'Lesson completion is read from your saved account progress.' : 'Sign in to save learning progress to your account.'}</p>
    </div>${bottomNav('learn', icon)}
  </main>`;
}

function explore({ icon }) {
  return `<main class="journey-screen journey-app-screen">
    <header class="journey-app-bar"><a href="/dashboard/child" data-route="child-dashboard" aria-label="Back to home">${icon('arrow', 20)}</a><h1>Explore culture</h1><a href="/explore" aria-label="Search culture">${icon('search', 20)}</a></header>
    <div class="journey-app-content"><p class="journey-explore-intro">Explore language and heritage through living stories, thoughtful context and community voices.</p><div class="journey-culture-grid">${CATEGORIES.map((category) => category.route
      ? `<a class="journey-culture-card" href="/${category.route}" data-route="${category.route}"><img src="${category.image}" alt="" loading="lazy" /><span><strong>${category.title}</strong><small>${category.description}</small></span>${icon('arrow', 18)}</a>`
      : `<article class="journey-culture-card is-coming-soon"><span class="journey-coming-mark">${icon('book', 21)}</span><span><strong>${category.title}</strong><small>${category.description}</small></span><small class="journey-coming-label">Coming soon</small></article>`).join('')}</div></div>${bottomNav('explore', icon)}
  </main>`;
}

function profileAndPlans({ user, progressRecords, icon }) {
  const name = escapeHtml(user?.name || user?.email?.split('@')[0] || 'Learner');
  const role = user?.role === 'parent' ? 'Parent account' : ['educator', 'tutor'].includes(user?.role) ? 'Tutor account' : user?.role === 'child' ? 'Child account' : 'Guest profile';
  const completed = progressRecords.filter((entry) => entry.lessonType === 'lesson' && entry.completedAt).length;
  const roleLink = user?.role === 'parent'
    ? '<a href="/parents.html#/parent-dashboard">Family dashboard <span aria-hidden="true">→</span></a><a href="/parents.html#/parent-children">Manage child profiles <span aria-hidden="true">→</span></a>'
    : ['educator', 'tutor'].includes(user?.role)
      ? '<a href="/educator-portal.html#/tutor-dashboard">Tutor dashboard <span aria-hidden="true">→</span></a><a href="/educator-portal.html#/tutor-profile">Teaching profile <span aria-hidden="true">→</span></a>'
      : '<a href="/parents.html#/parent-signup" data-auth-role="parent" data-auth-mode="signup">Link a parent or guardian <span aria-hidden="true">→</span></a>';
  return `<main class="journey-screen journey-app-screen"><header class="journey-app-header"><div class="journey-user-greeting"><span class="journey-profile-initial" aria-hidden="true">${name.charAt(0).toUpperCase()}</span><div><span class="journey-eyebrow">${role}</span><h1>${name}</h1><p>${escapeHtml(user?.email || 'Your learning profile')}</p></div></div><a class="journey-icon-button" href="/profile.html" aria-label="Profile settings">${icon('settings', 19)}</a></header><div class="journey-app-content"><section class="journey-profile-progress"><div><span class="journey-eyebrow">Your progress</span><strong>${completed} saved lesson${completed === 1 ? '' : 's'}</strong></div><small>Only completed lessons saved to your Idilewa account are shown.</small></section><section class="journey-plan-card"><span class="journey-eyebrow">Plan and billing</span><h2>Manage your Idilewa plan</h2><p>View available plans and continue through the existing secure billing flow.</p><a class="journey-button journey-button-primary" href="/pricing.html">View plans <span aria-hidden="true">→</span></a></section><section class="journey-profile-links" aria-label="Account options">${roleLink}<a href="/profile.html">Settings and preferences <span aria-hidden="true">→</span></a><a href="/about.html">About Idilewa <span aria-hidden="true">→</span></a></section></div>${bottomNav('profile', icon)}</main>`;
}

export function renderOnboardingPage(page, context = {}) {
  const { user, role = 'child', values = {}, language, progressRecords = [], icon = () => '' } = context;
  const profileRole = ['child', 'parent', 'tutor'].includes(role) ? role : 'child';
  if (page === 'onboarding-splash') return splash();
  if (page === 'onboarding-welcome') return welcome();
  if (page === 'onboarding-role') return rolePicker(icon, role);
  if (page === 'onboarding-profile') return profileSetup(profileRole, values, user, icon);
  if (page === 'child-dashboard') return learnerDashboard({ user, progressRecords, icon });
  if (page === 'learn') return learn({ user, language, progressRecords, icon });
  if (page === 'explore') return explore({ icon });
  if (page === 'profile') return profileAndPlans({ user, progressRecords, icon });
  return '';
}
