import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const supabaseClientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const authDialogSource = await readFile(new URL('../src/authDialog.js', import.meta.url), 'utf8');
const authDialogStylesSource = await readFile(new URL('../src/authDialog.css', import.meta.url), 'utf8');
const authDialogLoaderSource = await readFile(new URL('../src/authDialogLoader.js', import.meta.url), 'utf8');
const childSignupSource = await readFile(new URL('../kids-signup.html', import.meta.url), 'utf8');

test('the popup lets a child sign in only, never sign up', () => {
  assert.match(authDialogSource, /state\.mode = role === 'child' \? 'signin' : mode;/);
  assert.match(authDialogSource, /nextRole === 'child' \|\| mode === 'signin' \? 'signin' : 'signup'/);
  assert.doesNotMatch(authDialogSource, /childRoleButton\.hidden = state\.mode === 'signup'/);
  assert.match(authDialogSource, /roleButton\('child', 'Child profile', 'Parent-managed'\)/);
  assert.match(authDialogSource, /function switchMarkup\(signup\)/);
  assert.match(authDialogSource, /data-auth-mode="\$\{signup \? 'signin' : 'signup'\}"/);
  assert.doesNotMatch(authDialogSource, /id-auth-mode-picker/);
  assert.match(authDialogStylesSource, /\.id-auth-role\[hidden\],[\s\S]*?display: none;/);
});

test('the child signs in with the family code their email received', () => {
  assert.match(authDialogSource, /name="familyCode"/);
  assert.match(authDialogSource, /Family code/);
  assert.match(authDialogSource, /\/api\/guardian\/child-code/);
  assert.match(authDialogSource, /codeCheck\?\.required && !codeCheck\.valid/);
});

test('the learner sign-in route hands off to the child sign-in popup', async () => {
  const learnerLogin = await readFile(new URL('../learner-login.html', import.meta.url), 'utf8');
  assert.match(learnerLogin, /\/journey\?role=child(?:&amp;|&)mode=signin/);
  assert.doesNotMatch(learnerLogin, /Sign In To Your Learning Space/);
  assert.doesNotMatch(learnerLogin, /id="signInName"/);
  assert.match(authDialogSource, /name="familyCode"/);
  assert.match(authDialogSource, /\/api\/guardian\/child-code/);
  assert.match(authDialogSource, /codeCheck\?\.required && !codeCheck\.valid/);
});

test('parent, tutor, and child flows share the popup while child profiles remain guardian-managed', () => {
  assert.match(authDialogSource, /<dialog class="id-auth-dialog"/);
  assert.match(authDialogSource, /closedby="any"/);
  assert.match(authDialogSource, /currentDialog\.showModal\(\)/);
  assert.match(authDialogSource, /if \(!\('closedBy' in HTMLDialogElement\.prototype\)\)/);
  assert.match(authDialogSource, /dialog\.setAttribute\('closedby', state\.authRequired \? 'none' : 'any'\)/);
  assert.match(authDialogSource, /dialog\.addEventListener\('cancel', \(event\) => \{\s*if \(state\.authRequired\) event\.preventDefault\(\);/);
  assert.doesNotMatch(authDialogSource, /dialog\.show\(\)|dialog\.open\s*=|dialog\.setAttribute\(['"]open/);
  assert.doesNotMatch(authDialogSource, /dialog\.addEventListener\(['"]keydown['"]/);
  assert.match(authDialogSource, /data-auth-form="parent"/);
  assert.match(authDialogSource, /data-auth-form="tutor"/);
  assert.match(authDialogSource, /function childForm\(\)/);
  assert.match(authDialogSource, /Sign in to your child account/);
  assert.match(authDialogSource, /Children can’t sign up on their own/);
  assert.doesNotMatch(authDialogSource, /data-auth-form="child" data-mode="signup"/);
  assert.match(authDialogSource, /role === 'child'/);
  assert.match(authDialogSource, /A verified parent account manages the profile and confirms consent/);
  assert.match(authDialogSource, /\/api\/guardian\/children/);
  assert.doesNotMatch(authDialogSource, /consent: formData\.get\('consent'\) === 'on'/);
  assert.doesNotMatch(childSignupSource, /<form[^>]*action="\/api\/guardian\/children"/);
  assert.match(childSignupSource, /src="\/src\/authDialogLoader\.js"/);
  assert.match(authDialogSource, /if \(role === 'parent' && mode === 'signup'\)/);
  assert.match(authDialogSource, /redirectRoute: 'parent-dashboard'/);
  assert.doesNotMatch(appSource, /case 'consent-signup'/);
  assert.doesNotMatch(appSource, /data-form="parent-auth"/);
  assert.doesNotMatch(appSource, /function renderTutorAuth\(|data-form="tutor-(?:login|signup)"/);
  assert.doesNotMatch(appSource, /renderLogin\(|modern-auth/);
});

test('auth dialog is dynamically loaded only for auth links and direct auth routes', async () => {
  assert.match(authDialogLoaderSource, /import\('\.\/authDialog\.js'\)/);
  assert.match(authDialogLoaderSource, /if \(intentFromLocation\(\)\) void loadAuthDialog\(\)/);
  assert.match(authDialogLoaderSource, /document\.addEventListener\('click', handleAuthTrigger, true\)/);
  for (const file of ['siteFooter.js', 'pricingPage.js']) {
    const source = await readFile(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.match(source, /import '\.\/authDialogLoader\.js'/);
    assert.doesNotMatch(source, /import ['"]\.\/authDialog\.js['"]/);
  }
  // Payment is a standalone checkout: it is not allowed to pull the shared
  // account chunk just to open a modal. Its sign-in links go to the family page.
  const paymentSource = await readFile(new URL('../src/paymentPage.js', import.meta.url), 'utf8');
  assert.doesNotMatch(paymentSource, /authDialogLoader\.js/);
  assert.doesNotMatch(paymentSource, /import ['"]\.\/authDialog\.js['"]/);
});

test('signup handles both immediate sessions and confirmation-required accounts', async () => {
  assert.match(authDialogSource, /if \(!session\) \{\s*setConfirmation/);
  assert.doesNotMatch(appSource, /await signOutAccount\(\{ notify: false \}\)/);
  assert.match(supabaseClientSource, /confirmationRequired: !data\.session/);
  assert.match(supabaseClientSource, /emailRedirectTo: new URL\('\/auth-callback\.html\?next=index'/);
  assert.match(await readFile(new URL('../auth-callback.html', import.meta.url), 'utf8'), /src="\.\/src\/authCallback\.js"/);
  assert.match(await readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8'), /\[auth\.email\]\s*enable_confirmations = true/);
  assert.match(supabaseClientSource, /export async function resendSignupConfirmation\(email\)/);
  assert.doesNotMatch(appSource, /data-action="resend-signup-confirmation"/);
});

test('successful sign-ups send each role to its intended destination', async () => {
  const callbackSource = await readFile(new URL('../src/authCallback.js', import.meta.url), 'utf8');
  assert.match(authDialogSource, /redirectRoute: 'tutor-dashboard'/);
  assert.match(authDialogSource, /After confirmation, you’ll go straight to your tutor dashboard/);
  assert.match(authDialogSource, /beginMfaCheck\('tutor', user,[\s\S]*?'tutor-dashboard'\)/);
  assert.match(authDialogSource, /redirectRoute: 'parent-dashboard'/);
  assert.match(authDialogSource, /beginMfaCheck\('parent', user, message, 'parent-dashboard'\)/);
  assert.doesNotMatch(authDialogSource, /data-auth-form="child" data-mode="signup"/);
  assert.match(authDialogSource, /beginMfaCheck\('child', signedIn\.user, 'Welcome back\. Your child account is ready\.', 'child-dashboard'\)/);
  assert.match(authDialogSource, /route === 'child-dashboard'\s*\? '\/learner-portal\.html'/);
  assert.match(callbackSource, /destination === 'tutor-profile'[\s\S]*?\/educator-portal\.html#\/tutor-profile/);
  assert.match(callbackSource, /destination === 'tutor-dashboard'[\s\S]*?\/educator-portal\.html#\/tutor-dashboard/);
  assert.match(callbackSource, /destination === 'parent-dashboard'[\s\S]*?\/parents\.html#\/parent-dashboard/);
  assert.match(callbackSource, /destination === 'profile'[\s\S]*?\/learner-portal\.html/);
});

test('forgot-password action remains compact and matches the auth field shape', () => {
  assert.equal(
    authDialogSource.match(/class="id-auth-secondary id-auth-forgot(?: id-auth-span)?"[^>]*data-auth-action="forgot-password"/g)?.length,
    3,
  );
  assert.match(authDialogStylesSource, /\.id-auth-forgot\s*\{[^}]*align-self:\s*start;[^}]*border-radius:\s*999px;/);
  assert.match(authDialogSource, /class="id-auth-fields"[\s\S]*?class="id-auth-secondary id-auth-forgot id-auth-span"[^>]*data-auth-action="forgot-password"/);
});

test('auth submit buttons match the full width and shape of their input fields', () => {
  const sharedButtonStyles = authDialogStylesSource.match(/\.id-auth-submit,\s*#id-auth-dialog \.id-auth-secondary\s*\{([^}]+)\}/)?.[1];
  assert.ok(sharedButtonStyles);
  assert.match(sharedButtonStyles, /box-sizing:\s*border-box;/);
  assert.match(sharedButtonStyles, /width:\s*100%;/);
  assert.match(sharedButtonStyles, /min-height:\s*48px;/);
  assert.match(sharedButtonStyles, /border-radius:\s*16px;/);
  const submitStyles = authDialogStylesSource.match(/\n#id-auth-dialog \.id-auth-submit\s*\{([^}]+)\}/)?.[1];
  assert.ok(submitStyles);
  assert.match(submitStyles, /min-height:\s*54px;/, 'the primary button stands taller than a field');
  assert.match(submitStyles, /border-radius:\s*18px;/);
});

test('tutor sign-in keeps the submit button outside its field grid', () => {
  const tutorForm = authDialogSource.slice(
    authDialogSource.indexOf('function tutorForm()'),
    authDialogSource.indexOf('function childForm()'),
  );
  assert.ok(tutorForm.startsWith('function tutorForm()'));
  assert.match(tutorForm, /\$\{signup \? `<div class="id-auth-fields">/);
  const tutorSignInFields = tutorForm.match(/: `<div class="id-auth-fields">([\s\S]*?)<\/div>`\}/)?.[1];
  assert.ok(tutorSignInFields);
  assert.doesNotMatch(tutorSignInFields, /<div class="id-auth-fields">/);
  assert.match(tutorForm, /<\/div>`\}\s*\$\{feedbackMarkup\(\)\}\s*<button class="id-auth-submit"/);
});

test('successful role sign-ins route to the matching profile or dashboard', () => {
  assert.match(authDialogSource, /beginMfaCheck\('child', signedIn\.user, 'Welcome back\. Your child account is ready\.', 'child-dashboard'\)/);
  assert.match(authDialogSource, /beginMfaCheck\(role, user,[\s\S]*?'parent-dashboard'\)/);
  assert.match(authDialogSource, /span: !signup/);
});

test('auth callback exchanges confirmation sessions and safely routes recovery', async () => {
  const callbackSource = await readFile(new URL('../src/authCallback.js', import.meta.url), 'utf8');
  const viteConfigSource = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.match(supabaseClientSource, /exchangeCodeForSession\(code\)/);
  assert.match(supabaseClientSource, /export async function restoreAuthSession\(\)/);
  assert.match(callbackSource, /callback\?\.type === 'recovery'/);
  assert.match(callbackSource, /updateAccountPassword\(password\)/);
  assert.match(callbackSource, /includes\(next \|\| ''\)/);
  assert.match(callbackSource, /destination === 'tutor-login'\s*\? '\/educator-portal\.html#\/tutor-login'/);
  assert.match(viteConfigSource, /'auth-callback'/);
});

test('homepage remains public when account progress cannot be verified', async () => {
  const homepageSyncSource = await readFile(new URL('../src/homepageProgressSync.js', import.meta.url), 'utf8');
  assert.match(homepageSyncSource, /onAuthSessionChecked\(\{ user, error: null \}\)/);
  assert.doesNotMatch(homepageSyncSource, /openAuthDialog|required:\s*true/);
  assert.match(homepageSyncSource, /Your lesson remains saved on this device/);
});

test('homepage hero and language cards use the v5 artwork in language order', async () => {
  assert.match(appSource, /const landingHomeHeroUrl = V5_ASSETS\.journey\.full;/);
  assert.match(appSource, /<img src="\$\{landingHomeHeroUrl\}" alt="Illustrated African children exploring language learning with a phone"/);
  assert.match(appSource, /renderAcademyLanguageChoices\(\)/);
  assert.doesNotMatch(appSource, /home-hero-illustration\.svg|home-hero-art-label/);
  assert.match(appSource, /const supportedLanguages = LANGUAGES\.filter\(\(language\) => \['yoruba', 'igbo', 'hausa', 'swahili'\]\.includes\(language\.id\)\);/);
  assert.match(appSource, /class="academy-language-card" data-route="voice-grade" data-lang="\$\{language\.id\}"/);
  assert.match(appSource, /id: 'yoruba', name: 'Yorùbá'[^\n]*glyph: 'È'/);
  assert.match(appSource, /id: 'igbo', name: 'Igbo'[^\n]*glyph: 'Ị'/);
  assert.match(appSource, /id: 'hausa', name: 'Hausa'[^\n]*glyph: 'H'/);
  assert.match(appSource, /id: 'swahili', name: 'Swahili'[^\n]*glyph: 'S'/);
  for (const file of ['v5-m-journey_5862f440.webp', 'v5-m-journey-800_994f92af.webp']) {
    const photo = await readFile(new URL(`../public/assets/aistudio/${file}`, import.meta.url));
    assert.equal(photo.subarray(0, 4).toString(), 'RIFF');
    assert.equal(photo.subarray(8, 12).toString(), 'WEBP');
  }
});

test('parent sign-in is password-based on the family auth screen', () => {
  assert.doesNotMatch(appSource, /request-signin-otp|resend-signup-otp|signup-otp|request-child-signin-code/);
  assert.match(authDialogSource, /await signIn\(\{ email, password, expectedRole \}\)/);
  assert.match(supabaseClientSource, /accountRoleMatches\(expectedRole, userRecord\.role\)/);
  assert.match(supabaseClientSource, /use a different email address to create a separate tutor account/i);
  assert.doesNotMatch(authDialogSource, /const existingUser = await signIn\(\{ email, password, expectedRole: 'educator' \}\)/);
  assert.match(supabaseClientSource, /if \(expectedRole && !roleMatches\)/);
  assert.match(supabaseClientSource, /startsWith\('This email belongs to '\)/);
  assert.match(authDialogSource, /accountRole === 'adult'/);
  assert.match(authDialogSource, /: '\/learner-portal\.html'\);/);
  assert.match(supabaseClientSource, /Email codes are only available for password recovery/);
  assert.match(supabaseClientSource, /export async function requestPasswordReset\(email\)/);
  assert.match(supabaseClientSource, /export async function verifyPasswordRecoveryCode\(email, token\)/);
  assert.match(supabaseClientSource, /type: 'recovery'/);
  assert.match(authDialogSource, /data-auth-form="password-recovery"/);
  assert.match(authDialogSource, /autocomplete="one-time-code"/);
  assert.match(authDialogSource, /data-auth-action="retry-password-reset"/);
});

test('legacy login routes redirect to the family auth screens', () => {
  assert.match(appSource, /const entryPage = defaultPage === 'login' \? 'parent-login' : defaultPage;/);
  assert.match(appSource, /page = params\.mode === 'signup' \? 'parent-signup' : 'parent-login';/);
  assert.match(appSource, /if \(route === 'login'\) route = params\.mode === 'signup' \? 'parent-signup' : 'parent-login';/);
  assert.match(appSource, /import '\.\/src\/authDialogLoader\.js';/);
  assert.match(appSource, /if \(page === 'parent-login'\) return renderParentAccess\('signin'\);/);
  assert.match(appSource, /if \(page === 'tutor-login' \|\| page === 'tutor-signup'\) return renderTutorAuthFallback\(page\);/);
  assert.doesNotMatch(appSource, /renderAuthRoutePlaceholder/);
  assert.doesNotMatch(appSource, /case 'login':/);
});

test('family auth screens keep their heading, email label and form mode in sync', () => {
  assert.match(authDialogSource, /id-auth-dialog-title/);
  assert.match(authDialogSource, /id="id-auth-parent-email" name="email" type="email"/);
  const parentPhoneField = authDialogSource.match(/<input id="id-auth-parent-phone"[^>]+>/)?.[0] || '';
  assert.match(authDialogSource, /Phone number \(optional\)/);
  assert.ok(parentPhoneField);
  assert.doesNotMatch(parentPhoneField, /\brequired\b/);
  assert.match(authDialogSource, /if \(phone && !/);
  assert.match(authDialogSource, /data-auth-form="parent" data-mode="\$\{state\.mode\}"/);
  assert.doesNotMatch(appSource, /forgot-link|form-label-row|authPageHeading/);
});

test('family sign-in errors render inline above the submit button', () => {
  assert.match(authDialogSource, /data-auth-feedback role="\$\{feedback\?\.kind === 'error' \? 'alert' : 'status'\}"/);
  assert.match(authDialogSource, /Your account could not be verified\. Please try again\./);
  assert.doesNotMatch(appSource, /id="authInlineError"/);
});

test('sign-in and sign-out activity emails are sent without blocking local logout', () => {
  assert.match(authDialogSource, /void sendAuthActivityEmail\('sign-in'\)\.catch/);
  assert.match(supabaseClientSource, /await postAuthActivity\('sign-out', sessionData\.session\.access_token\)/);
  assert.match(supabaseClientSource, /supabase\.auth\.signOut\(\{ scope: 'local' \}\)/);
  assert.match(supabaseClientSource, /return \{\s*signedOut: true,\s*activityEmailError:/);
  assert.doesNotMatch(supabaseClientSource, /if \(activityEmailError\) \{\s*throw new Error\('You are signed out/);
});

test('sign-out clears pending verification and recovery steps before returning to family sign-in', () => {
  assert.match(appSource, /function clearPendingAuthFlow\(\) \{[\s\S]*?idilewa-pending-signup-email[\s\S]*?idilewa-pending-signin-otp[\s\S]*?idilewa-password-reset-verified[\s\S]*?idilewa-guardian-signup/);
  assert.match(appSource, /case 'account-sign-out':\s*case 'profile-sign-out':\s*const authStorageError = clearPendingAuthFlow\(\);\s*void signOutAccount\(\)\.then/);
  assert.match(appSource, /navigate\(parseLocation\(\)\.page\.startsWith\('tutor'\) \? 'tutor-login' : 'parent-login', \{\}, false\);/);
});

test('sign-out clears the current device session without relying on global logout', () => {
  assert.match(supabaseClientSource, /supabase\.auth\.signOut\(\{ scope: 'local' \}\)/);
});

test('the dialog title is announced without painting a focus ring around static text', () => {
  assert.match(authDialogSource, /<h2 id="id-auth-dialog-title" tabindex="-1">/);
  assert.match(authDialogSource, /querySelector\('#id-auth-dialog-title'\)\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(authDialogStylesSource, /#id-auth-dialog :focus-visible,\s*\.id-auth-route-placeholder a:focus-visible \{\s*outline: 3px solid #2d8a4e;/);
  assert.match(authDialogStylesSource, /#id-auth-dialog \[tabindex="-1"\]:focus,\s*#id-auth-dialog \[tabindex="-1"\]:focus-visible \{\s*outline: none;/);
});
