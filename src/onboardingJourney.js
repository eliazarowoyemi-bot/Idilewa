const ASSETS = {
  children: '/assets/african-kids-friends.jpg',
  childCulture: '/assets/yoruba-kids-culture.jpg',
  childAvatar: '/assets/child-avatar-kente.png',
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

const AVATARS = [
  { value: 'a1', image: ASSETS.childAvatar, alt: 'Smiling child in a green top' },
  { value: 'a2', image: ASSETS.childCulture, alt: 'Learner in traditional clothing' },
  { value: 'a3', image: ASSETS.children, alt: 'Children learning together' },
  { value: 'a4', image: ASSETS.family, alt: 'Child learning with a parent' },
];

const CATEGORIES = [
  { title: 'Oríkì', description: 'Praise poetry and names', image: '/assets/page-oriki-1.jpg', route: 'oriki' },
  { title: 'Proverbs', description: 'Words of wisdom in context', image: '/assets/page-owe-1.jpg', route: 'owe' },
  { title: 'Oral traditions', description: 'Listen to community voices', image: '/assets/page-oral_genre-1.jpg', route: 'oral' },
  { title: 'Ifá & Games', description: 'Play and discover', image: '/assets/page-ifa-1.jpg', route: 'kids' },
  { title: 'Native voices', description: 'Listen and learn from speakers', image: '/assets/listening-reader.jpg', route: 'voices' },
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function statusBar() {
  return `<div class="journey-statusbar" aria-hidden="true"><span>9:41</span><span class="journey-status-icons"><i></i><i></i><b></b></span></div>`;
}

function avatarFor(value) {
  return AVATARS.find((avatar) => avatar.value === value)?.image || ASSETS.childAvatar;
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
    ${statusBar()}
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
    ${statusBar()}
    <a class="journey-skip" href="/onboarding/role" data-route="onboarding-role">Skip</a>
    <section class="journey-welcome-copy">
      <h1>Welcome to <em>Ìdílẹ́wà!</em></h1>
      <p>Learn Yorùbá, Igbo, Hausa and Swahili through culture, stories, games and code.</p>
    </section>
    <figure class="journey-welcome-art"><img src="${ASSETS.children}" alt="Children discovering language and culture together" fetchpriority="high" /></figure>
    <div class="journey-welcome-footer">
      ${button('Get started <span aria-hidden="true">→</span>', 'onboarding-role')}
      <div class="journey-dots" aria-label="Step 1 of 4"><span class="is-active"></span><span></span><span></span><span></span></div>
    </div>
  </main>`;
}

function rolePicker(icon, selectedRole) {
  const roles = [
    { value: 'child', title: 'As a Child', copy: 'Sign up on your own and start learning', image: ASSETS.childAvatar, alt: 'Smiling child learner' },
    { value: 'parent', title: 'As a Parent', copy: 'Follow your child’s progress and manage their plan', image: ASSETS.family, alt: 'Parent supporting a child’s learning' },
    { value: 'tutor', title: 'As a Tutor', copy: 'Teach lessons and share cultural knowledge', image: ASSETS.tutor, alt: 'Idilewa language educator' },
  ];
  return `<main class="journey-screen journey-flow-screen journey-role-screen">
    ${statusBar()}
    <header class="journey-step-header"><a href="/onboarding/welcome" data-route="onboarding-welcome" aria-label="Back to welcome">${icon('arrow-left', 20)}</a></header>
    <section class="journey-narrow-content"><h1>How would you like to join Idilewa?</h1>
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
  const selectedAvatar = values.avatar || 'a1';
  return `<form class="journey-form" data-onboarding-form="child" novalidate>
    <div class="journey-avatar-preview">
      <img src="${avatarFor(selectedAvatar)}" alt="Selected learner avatar" />
      <div class="journey-avatar-picker"><button class="journey-avatar-trigger" type="button" data-action="toggle-avatar-picker" aria-label="Change learner avatar" aria-expanded="false" aria-controls="journey-avatar-choices">${icon('camera', 18)}</button><fieldset id="journey-avatar-choices" hidden><legend>Choose an avatar</legend><div>${AVATARS.map((avatar) => `<label class="journey-avatar-choice"><input type="radio" name="avatar" data-onboarding-field="avatar" data-avatar-image="${avatar.image}" value="${avatar.value}" ${selectedAvatar === avatar.value ? 'checked' : ''} /><img src="${avatar.image}" alt="${avatar.alt}" /><span class="sr-only">${avatar.alt}</span></label>`).join('')}</div></fieldset></div>
    </div>
    <div class="journey-form-grid">
      <label>Nickname<input name="childName" data-onboarding-field="childName" value="${escapeHtml(values.childName)}" maxlength="80" autocomplete="off" required placeholder="SuperStar" /></label>
      <label>Age group<select name="ageGroup" data-onboarding-field="ageGroup" required><option value="">Choose an age group</option>${ageOptions.map(([value, label]) => `<option value="${value}" ${values.ageGroup === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>Language to learn<select name="language" data-onboarding-field="language" required>${languageOptions(values.language || 'yoruba')}</select></label>
      <label>Parent or guardian email <span class="journey-optional">(optional)</span><input name="parentEmail" data-onboarding-field="parentEmail" type="email" autocomplete="email" value="${escapeHtml(values.parentEmail || user?.email || '')}" placeholder="Enter email or link code" ${signedInParent ? 'readonly' : ''} /></label>
      ${signedInParent ? `<label>Parent or guardian name<input name="parentName" data-onboarding-field="parentName" value="${escapeHtml(values.parentName || user.name || '')}" maxlength="100" autocomplete="name" required /></label><label>Relationship<select name="relationship" data-onboarding-field="relationship" required><option value="parent">Parent</option><option value="legal_guardian">Legal guardian</option><option value="authorized_caregiver">Authorized caregiver</option></select></label><label class="journey-consent"><input type="checkbox" name="consent" required /><span>I confirm I am authorized to create this profile and approve the collection of this information. I have reviewed the <a href="/?view=privacy">privacy information</a>.</span></label>` : `<div class="journey-guardian-note">${icon('lock', 18)} A parent or guardian creates and protects each child profile.</div>`}
    </div>
    <p class="journey-form-error" data-onboarding-feedback role="alert" aria-live="polite" hidden></p>
    <button class="journey-button journey-button-primary journey-form-submit" type="submit">${signedInParent ? 'Continue' : 'Continue with a parent or guardian'} <span aria-hidden="true">→</span></button>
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
      : 'Let’s set up your learning profile.';
  return `<main class="journey-screen journey-flow-screen journey-profile-setup">
    ${statusBar()}
    <header class="journey-step-header"><a href="/onboarding/role" data-route="onboarding-role" aria-label="Back to role selection">${icon('arrow-left', 20)}</a></header>
    <section class="journey-setup-content"><div class="journey-setup-heading"><div class="journey-setup-progress"><span class="is-active">${icon('user', 15)}</span><i></i><span>${icon('lock', 15)}</span><i></i><span>${icon('globe', 15)}</span><i></i><span>${icon('check', 15)}</span></div><h1>${role === 'child' ? 'Create Your Profile' : role === 'parent' ? 'Create your family account' : 'Set up your tutor profile'}</h1><p>${description}</p></div>${setup}</section>
  </main>`;
}

function learnerDashboard({ user, progressRecords, icon }) {
  const name = escapeHtml(user?.name || 'Learner');
  const completed = progressRecords.filter((entry) => entry.lessonType === 'lesson' && entry.completedAt).length;
  const languageId = normalizeLanguageId(user?.learning_language);
  const languageName = languageNameFor(languageId);
  return `<main class="journey-screen journey-app-screen journey-dashboard">
    ${statusBar()}
    <header class="journey-app-header"><div class="journey-user-greeting"><img src="${avatarFor(user?.avatar)}" alt="${name}’s profile" /><div><h1>Hello, ${name}!</h1><p>Keep learning!</p></div></div><button class="journey-icon-button journey-notification-button" type="button" aria-label="Notifications">${icon('bell', 20)}<i></i></button></header>
    <div class="journey-app-content"><div class="journey-stat-row"><article><span class="journey-stat-fire">${icon('flame', 21)}</span><strong>${Number(user?.streak) || 0}</strong><small>Day streak</small></article><article><span class="journey-stat-star">${icon('star', 21)}</span><strong>${Number(user?.points) || 0}</strong><small>Points</small></article></div>
      <section class="journey-continue-card"><img src="${ASSETS.children}" alt="Children learning together" loading="lazy" /><div><h2>Continue Lesson</h2><p>${escapeHtml(languageName)} Lesson ${completed ? Math.min(completed + 1, 3) : 1}</p><a href="/course.html#/course?lang=${languageId}&level=beginner" data-route="course" data-lang="${languageId}" data-level="beginner" class="journey-button journey-button-light">${icon('play', 16)} ${completed ? 'Continue learning' : 'Start learning'}</a></div></section>
      <div class="journey-shortcut-grid">${[['Games', 'kids', 'game'], ['Stories', 'heritage-library', 'book'], ['Culture', 'explore', 'compass'], ['Code', 'development-center', 'code']].map(([label, route, glyph]) => `<a href="/${route}" data-route="${route}">${icon(glyph, 23)}<span>${label}</span></a>`).join('')}</div>
      <section class="journey-explore-more"><div class="journey-section-heading"><h2>Explore More</h2><a href="/explore" data-route="explore">See all ${icon('arrow', 14)}</a></div><div class="journey-mini-cards"><a href="/oriki" data-route="oriki"><img src="/assets/page-oriki-1.jpg" alt="Oríkì cultural storytelling" loading="lazy" /><strong>Our Culture</strong></a><a href="/owe" data-route="owe"><img src="/assets/page-owe-1.jpg" alt="A proverb from the Idilewa library" loading="lazy" /><strong>Proverbs</strong></a><a href="/kids" data-route="kids"><img src="/assets/page-ifa-1.jpg" alt="A cultural learning game" loading="lazy" /><strong>Ifá & Games</strong></a></div></section>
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
  const progress = Math.round((finished / lessons.length) * 100);
  const teacherImage = activeLanguage === 'yoruba'
    ? '<img src="/assets/yoruba-educator-woman.jpg" alt="Ìyá Adùkẹ́, Idilewa Yorùbá educator" />'
    : `<span class="journey-teacher-unavailable">${escapeHtml(languageName)} course</span>`;
  const teacherHeading = activeLanguage === 'yoruba' ? 'Learn with Ìyá Adùkẹ́' : `Your ${languageName} course`;
  return `<main class="journey-screen journey-app-screen journey-learn-screen">
    ${statusBar()}
    <header class="journey-app-bar"><a href="/dashboard/child" data-route="child-dashboard" aria-label="Back to home">${icon('arrow-left', 20)}</a><h1>Learn</h1><a href="/profile" data-route="profile" aria-label="Achievements and profile">${icon('trophy', 20)}</a></header>
    <div class="journey-app-content"><label class="journey-language-select"><span>Learning language</span><select aria-label="Learning language" data-onboarding-language>${LANGUAGES.map(([id, label]) => `<option value="${id}" ${id === activeLanguage ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <section class="journey-course-card">${teacherImage}<div><span>${languageName} Course</span><h2>${teacherHeading}</h2><p>${activeLanguage === 'yoruba' ? 'Learn with Ìyá Adùkẹ́' : 'Language, practice and culture together.'}</p></div></section>
      <div class="journey-section-heading"><h2>Lessons</h2><span class="journey-progress-pill">${finished} of ${lessons.length} complete</span></div>
      <ol class="journey-lesson-list">${lessons.map((lesson, index) => { const done = completedIds.has(lesson.id); const lessonUrl = `/lesson.html#/lesson?lang=${activeLanguage}&level=beginner&module=${lesson.module}&lesson=${lesson.courseId}`; return `<li class="journey-lesson-item"><span class="journey-lesson-number ${done ? 'is-complete' : ''}">${done ? icon('check', 18) : index + 1}</span><div><h3>${lesson.title}</h3><p>${lesson.duration} · ${lesson.xp} XP</p></div><a href="${lessonUrl}" data-route="lesson" data-lang="${activeLanguage}" data-level="beginner" data-module="${lesson.module}" data-lesson="${lesson.courseId}" aria-label="${done ? 'Review' : 'Start'} ${lesson.title}">${icon(done ? 'check' : 'play', 18)}</a></li>`; }).join('')}</ol>
      <div class="journey-progress-panel"><div><strong>Your Progress</strong><span>${progress}%</span></div><div class="journey-progress-track" role="progressbar" aria-label="Course progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div></div>
      <section class="journey-motivation-card"><img src="${ASSETS.childCulture}" alt="Colorful cultural patterns" loading="lazy" /><div><strong>You&apos;re doing great!</strong><span>Keep your learning streak going.</span></div></section>
      <p class="journey-progress-note">${user ? 'Lesson completion is read from your saved account progress.' : 'Sign in to save learning progress to your account.'}</p>
    </div>${bottomNav('learn', icon)}
  </main>`;
}

function explore({ icon }) {
  const filters = [
    ['Oríkì', 'oriki'], ['Proverbs', 'owe'], ['Traditions', 'heritage-library'], ['Ifá', 'kids'],
  ];
  const tiles = CATEGORIES.filter((category) => category.title !== 'Oríkì');
  return `<main class="journey-screen journey-app-screen journey-explore-screen">
    ${statusBar()}
    <header class="journey-app-bar"><a href="/dashboard/child" data-route="child-dashboard" aria-label="Back to home">${icon('arrow-left', 20)}</a><h1>Explore Culture</h1><a href="/heritage-library" data-route="heritage-library" aria-label="Search culture stories">${icon('search', 20)}</a></header>
    <div class="journey-app-content"><nav class="journey-culture-filters" aria-label="Culture topics">${filters.map(([label, route], index) => `<a class="${index === 0 ? 'is-active' : ''}" href="/${route}" data-route="${route}">${label}</a>`).join('')}</nav>
      <a class="journey-culture-feature" href="/oriki" data-route="oriki"><img src="/assets/page-oriki-1.jpg" alt="An elder sharing cultural knowledge with a community" /><span class="journey-culture-feature-shade"></span><span class="journey-culture-feature-copy"><strong>Oríkì</strong><small>Celebrate our heritage with powerful oríkì.</small><span class="journey-listen-button">Listen ${icon('play', 13)}</span></span></a>
      <div class="journey-culture-grid">${tiles.map((category) => `<a class="journey-culture-tile" href="/${category.route}" data-route="${category.route}"><img src="${category.image}" alt="" loading="lazy" /><strong>${category.title}</strong></a>`).join('')}</div>
    </div>${bottomNav('explore', icon)}
  </main>`;
}

function profileAndPlans({ user, progressRecords, icon }) {
  const name = escapeHtml(user?.name || user?.email?.split('@')[0] || 'Learner');
  const role = user?.role === 'parent' ? 'Parent account' : ['educator', 'tutor'].includes(user?.role) ? 'Tutor account' : user?.role === 'child' ? 'Child account' : 'Guest profile';
  const completed = progressRecords.filter((entry) => entry.lessonType === 'lesson' && entry.completedAt).length;
  const progress = Math.min(100, Math.round((completed / 3) * 100));
  const roleLink = user?.role === 'parent'
    ? `<a href="/parents.html#/parent-dashboard">${icon('users', 18)}<span>Family dashboard</span>${icon('arrow', 15)}</a>`
    : ['educator', 'tutor'].includes(user?.role)
      ? `<a href="/educator-portal.html#/tutor-dashboard">${icon('book', 18)}<span>Tutor dashboard</span>${icon('arrow', 15)}</a>`
      : `<a href="/parents.html#/parent-signup" data-auth-role="parent" data-auth-mode="signup">${icon('users', 18)}<span>Link a Parent</span>${icon('arrow', 15)}</a>`;
  return `<main class="journey-screen journey-app-screen journey-profile-screen">
    ${statusBar()}
    <header class="journey-app-header"><div class="journey-user-greeting"><img src="${avatarFor(user?.avatar)}" alt="${name}’s profile" /><div><h1>${name}</h1><span class="journey-account-badge">${role}</span></div></div><a class="journey-icon-button" href="/profile.html" aria-label="Profile settings">${icon('settings', 19)}</a></header>
    <div class="journey-app-content"><section class="journey-profile-progress"><div><strong>Your Progress</strong>${icon('chart', 23)}</div><div class="journey-progress-track" role="progressbar" aria-label="Saved lesson progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div><small>${progress}%</small></section>
      <section class="journey-plan-card"><div class="journey-plan-heading">${icon('crown', 21)}<strong>My Plan</strong></div><h2>Free Learner Plan</h2><p>Upgrade for more features</p><a class="journey-button journey-button-primary" href="/pricing.html">Upgrade Plan <span aria-hidden="true">→</span></a></section>
      <section class="journey-profile-links" aria-label="Account options">${`<a href="/profile.html">${icon('settings', 18)}<span>Settings</span>${icon('arrow', 15)}</a>`}${roleLink}<a href="/about.html">${icon('help', 18)}<span>Help &amp; Support</span>${icon('arrow', 15)}</a><a href="/about.html">${icon('info', 18)}<span>About Idilewa</span>${icon('arrow', 15)}</a></section>
    </div>${bottomNav('profile', icon)}
  </main>`;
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
