/* The journey front door: "I want to learn" opens the child sign-in popup
   instead of sending a new visitor to a separate sign-in page. */

const CHILD_SIGN_IN = { role: 'child', mode: 'signin' };
let dialogPromise;

function openChildSignIn(fallbackHref = '') {
  if (!dialogPromise) dialogPromise = import('./authDialog.js');
  dialogPromise
    .then(({ openAuthDialog }) => openAuthDialog(CHILD_SIGN_IN))
    .catch((error) => {
      console.error('The sign-in dialog could not be loaded.', error);
      if (fallbackHref) window.location.assign(fallbackHref);
    });
}

document.querySelectorAll('[data-journey-learn]').forEach((control) => {
  control.addEventListener('click', (event) => {
    event.preventDefault();
    openChildSignIn(control.getAttribute('href') || '/?role=child&mode=signin');
  });
});

const search = new URLSearchParams(window.location.search);
if (search.get('role') === 'child' && search.get('mode') === 'signin') {
  window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  openChildSignIn('/?role=child&mode=signin');
}
