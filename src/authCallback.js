import {
  clearPendingEducatorGoogleSignup,
  completeEducatorGoogleSignup,
  completeParentGoogleSignup,
  completeAuthCallback,
  getMfaFactorState,
  getPendingEducatorGoogleSignup,
  isSignupPasswordValid,
  restoreAuthSession,
  sendAuthActivityEmail,
  signOut as signOutAccount,
  updateAccountPassword,
  verifyTotpCode,
} from './supabaseClient.js';

const status = document.getElementById('authCallbackStatus');
const recoveryForm = document.getElementById('authRecoveryForm');
const recoveryError = document.getElementById('authRecoveryError');
const loginLink = document.getElementById('authCallbackLogin');
const tutorSignupForm = document.getElementById('authTutorSignupForm');
const tutorSignupEmail = document.getElementById('authTutorSignupEmail');
const tutorSignupError = document.getElementById('authTutorSignupError');
const title = document.getElementById('authCallbackTitle');
let tutorSignupSession = null;

function showError(message) {
  status.textContent = message;
  loginLink.hidden = false;
}

function showTutorSignupLink(message) {
  status.textContent = message;
  loginLink.href = '/educator-portal.html#/tutor-signup';
  loginLink.textContent = 'Continue Tutor Sign-Up';
  loginLink.hidden = false;
}

function showTutorSignupForm(message, session, pendingSignup = null) {
  if (!session?.access_token) {
    showTutorSignupLink('Sign In With Google To Complete Tutor Registration.');
    return;
  }
  title.textContent = 'Complete Your Tutor Sign-Up';
  status.textContent = message;
  tutorSignupSession = session;
  tutorSignupEmail.textContent = session.user?.email || 'Verified Google Account';
  tutorSignupForm.hidden = false;
  loginLink.href = '/';
  loginLink.textContent = 'Return To Homepage';
  loginLink.hidden = false;

  const values = {
    firstName: pendingSignup?.firstName || '',
    lastName: pendingSignup?.lastName || '',
    country: pendingSignup?.profile?.country || '',
    timeZone: pendingSignup?.profile?.timeZone || '',
    teachingSubject: pendingSignup?.profile?.teachingSubject || '',
    teachingExperience: pendingSignup?.profile?.teachingExperience || '',
    qualifications: pendingSignup?.profile?.qualifications || '',
  };
  for (const [name, value] of Object.entries(values)) {
    tutorSignupForm.elements.namedItem(name).value = value;
  }
}

function showTutorLogin(message) {
  status.textContent = message;
  loginLink.href = '/educator-portal.html#/tutor-login';
  loginLink.textContent = 'Return To Tutor Sign In';
  loginLink.hidden = false;
}

function showParentSignup(message) {
  status.textContent = message;
  loginLink.href = '/parents.html#/parent-signup';
  loginLink.textContent = 'Return To Parent Sign-Up';
  loginLink.hidden = false;
}

async function ensureMfaForSession(session) {
  if (!session?.access_token) return true;
  try {
    const { verifiedFactorId } = await getMfaFactorState();
    if (!verifiedFactorId) return true;
    const code = window.prompt('Enter The 6-Digit Code From Your Authenticator App To Finish Signing In.');
    if (!code) {
      await signOutAccount({ notify: false }).catch(() => {});
      showError('Two-Step Verification Is Required To Sign In With This Account.');
      return false;
    }
    await verifyTotpCode(verifiedFactorId, code.trim());
    await restoreAuthSession().catch(() => {});
    return true;
  } catch (error) {
    try { await signOutAccount({ notify: false }); } catch {}
    showError(error instanceof Error ? error.message : 'Two-Step Verification Could Not Be Completed.');
    return false;
  }
}

async function initializeAuthCallback() {
  let callback;
  try {
    callback = await completeAuthCallback(window.location.href);
  } catch (error) {
    showError(error instanceof Error ? error.message : 'This Sign-In Link Could Not Be Verified.');
  }

  if (callback?.type === 'recovery') {
    status.textContent = 'Your Email Is Verified. Choose A New Password To Finish Recovery.';
    recoveryForm.hidden = false;
  } else if (callback) {
    if (callback.session?.access_token) {
      const mfaOk = await ensureMfaForSession(callback.session);
      if (!mfaOk) return;
      void sendAuthActivityEmail('sign-in').catch(() => {});
    }
    const callbackParams = new URLSearchParams(window.location.search);
    const next = callbackParams.get('next');
    const returnToHomepage = callbackParams.get('returnTo') === 'index';
    const destination = ['index', 'login', 'profile', 'tutor-login', 'tutor-dashboard', 'tutor-profile', 'parent-dashboard', 'parent-signup'].includes(next || '') ? next : 'index';
    if (destination === 'parent-signup') {
      try {
        const providers = callback.session.user.app_metadata?.providers;
        if (!Array.isArray(providers) || !providers.includes('google')) {
          throw new Error('Use A Verified Google Account To Complete Parent Registration.');
        }
        await completeParentGoogleSignup({ accessToken: callback.session.access_token });
        const user = await restoreAuthSession();
        if (user?.role !== 'parent') {
          throw new Error('Google Sign-In Succeeded, But The Parent Role Could Not Be Confirmed.');
        }
        window.location.replace(returnToHomepage ? '/' : '/parents.html#/parent-dashboard');
      } catch (error) {
        try {
          await signOutAccount({ notify: false });
        } catch {
          showParentSignup(`${error instanceof Error ? error.message : 'Google parent signup could not be completed.'} Your sign-in could not be cleared; contact Idilewa support.`);
          return;
        }
        showParentSignup(error instanceof Error ? error.message : 'Google Parent Signup Could Not Be Completed. Please Try Again.');
      }
      return;
    }
    if (destination === 'tutor-dashboard') {
      if (callback.user.role !== 'educator' && callback.user.role !== 'tutor') {
        showTutorLogin('Your Email Is Confirmed, But This Account Is Not Registered As A Tutor.');
        return;
      }
      window.location.replace('/educator-portal.html#/tutor-dashboard');
      return;
    }
    if (destination === 'tutor-profile') {
      if (callback.user.role !== 'educator' && callback.user.role !== 'tutor') {
        showTutorLogin('Your Email Is Confirmed, But This Account Is Not Registered As A Tutor.');
        return;
      }
      window.location.replace('/educator-portal.html#/tutor-profile');
      return;
    }
    if (destination === 'parent-dashboard') {
      window.location.replace('/parents.html#/parent-dashboard');
      return;
    }
    if (destination === 'profile') {
      window.location.replace('/profile.html');
      return;
    }
    if (destination === 'tutor-login') {
      const providers = callback.session.user.app_metadata?.providers;
      const isGoogleAccount = Array.isArray(providers) && providers.includes('google');
      let pendingSignup;
      try {
        pendingSignup = getPendingEducatorGoogleSignup();
      } catch (error) {
        showError(error instanceof Error ? error.message : 'Your Pending Google Tutor Signup Could Not Be Read.');
        return;
      }

      if (pendingSignup) {
        if (!isGoogleAccount) {
          showTutorSignupLink('This Tutor Signup Was Started With Google. Return To The Tutor Signup Page And Try Again.');
          return;
        }
        try {
          clearPendingEducatorGoogleSignup();
        } catch (error) {
          showTutorSignupForm(
            error instanceof Error ? error.message : 'Your Tutor Details Could Not Be Prepared For Completion.',
            callback.session,
            pendingSignup,
          );
          return;
        }
        let signupCompleted = false;
        try {
          await completeEducatorGoogleSignup({
            accessToken: callback.session.access_token,
            ...pendingSignup,
          });
          signupCompleted = true;
          const user = await restoreAuthSession();
          if (user?.role !== 'educator' && user?.role !== 'tutor') {
            throw new Error('Google Sign-In Succeeded, But The Educator Role Could Not Be Confirmed.');
          }
          window.location.replace('/educator-portal.html#/tutor-dashboard');
        } catch (error) {
          if (signupCompleted) {
            showTutorLogin(
              `${error instanceof Error ? error.message : 'Your tutor account is ready.'} Sign in again to continue.`,
            );
          } else {
            showTutorSignupForm(
              `${error instanceof Error ? error.message : 'Google tutor sign-up could not be completed.'} Review your details and try again.`,
              callback.session,
              pendingSignup,
            );
          }
        }
        return;
      }

      if (callback.user.role === 'educator' || callback.user.role === 'tutor') {
        window.location.replace(returnToHomepage
          ? '/'
          : '/educator-portal.html#/tutor-dashboard');
        return;
      }

      if (isGoogleAccount && callback.user.role === 'adult') {
        showTutorSignupForm(
          'Your Google Account Is Ready. Complete These Tutor Details To Finish Registration.',
          callback.session,
        );
        return;
      }

      try {
        await signOutAccount({ notify: false });
      } catch {
        showTutorLogin('This Google Account Is Not An Educator Account, And Its Sign-In Could Not Be Cleared. Contact Idilewa Support.');
        return;
      }
      showTutorLogin('This Account Is Not Registered As An Idilewa Tutor. Use A Tutor Account Or Complete Tutor Sign-Up.');
      return;
    }
    const redirectUrl = destination === 'tutor-login'
      ? '/educator-portal.html#/tutor-login'
      : destination === 'login'
        ? '/parents.html#/parent-login'
        : `/#/${destination}`;
    window.location.replace(redirectUrl);
  }
}

void initializeAuthCallback();

tutorSignupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  tutorSignupError.hidden = true;
  if (!tutorSignupSession?.access_token) {
    showTutorSignupLink('Your Google Session Expired. Sign In With Google Again To Complete Tutor Registration.');
    return;
  }
  if (!tutorSignupForm.reportValidity()) return;

  const formData = new FormData(tutorSignupForm);
  const submitButton = tutorSignupForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Completing Tutor Sign-Up…';
  let signupCompleted = false;
  try {
    await completeEducatorGoogleSignup({
      accessToken: tutorSignupSession.access_token,
      firstName: String(formData.get('firstName') || ''),
      lastName: String(formData.get('lastName') || ''),
      educatorProfile: {
        country: String(formData.get('country') || ''),
        timeZone: String(formData.get('timeZone') || ''),
        teachingSubject: String(formData.get('teachingSubject') || ''),
        teachingExperience: String(formData.get('teachingExperience') || ''),
        qualifications: String(formData.get('qualifications') || ''),
      },
    });
    signupCompleted = true;
    const user = await restoreAuthSession();
    if (user?.role !== 'educator' && user?.role !== 'tutor') {
      throw new Error('Your Tutor Account Is Ready, But Your Educator Profile Could Not Be Confirmed.');
    }
    window.location.replace('/educator-portal.html#/tutor-dashboard');
  } catch (error) {
    if (signupCompleted) {
      showTutorLogin(
        `${error instanceof Error ? error.message : 'Your tutor account is ready.'} Sign in again to continue.`,
      );
      return;
    }
    tutorSignupError.textContent = error instanceof Error
      ? error.message
      : 'Your Tutor Account Could Not Be Completed. Review Your Details And Try Again.';
    tutorSignupError.hidden = false;
    tutorSignupError.focus();
  } finally {
    if (submitButton.isConnected && !signupCompleted) {
      submitButton.disabled = false;
      submitButton.textContent = 'Complete Tutor Sign-Up';
    }
  }
});

recoveryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  recoveryError.hidden = true;
  const password = document.getElementById('authRecoveryPassword').value;
  const confirmation = document.getElementById('authRecoveryConfirm').value;
  if (!isSignupPasswordValid(password)) {
    recoveryError.textContent = 'Use 12–128 Characters With Uppercase And Lowercase Letters, A Number, And A Symbol.';
    recoveryError.hidden = false;
    return;
  }
  if (password !== confirmation) {
    recoveryError.textContent = 'The Passwords Do Not Match.';
    recoveryError.hidden = false;
    return;
  }

  const submitButton = recoveryForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    await updateAccountPassword(password);
    void sendAuthActivityEmail('password-reset').catch(() => {});
    status.textContent = 'Your Password Has Been Updated. Returning To Idilewa…';
    window.location.replace('/#/index');
  } catch (error) {
    recoveryError.textContent = error instanceof Error ? error.message : 'Your Password Could Not Be Updated.';
    recoveryError.hidden = false;
    submitButton.disabled = false;
  }
});
