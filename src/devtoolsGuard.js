// Client-side deterrent only. It cannot stop a determined attacker.
// It may also trigger for some legitimate window sizes.
(function () {
  let redirected = false;
  function guard() {
    if (redirected) return;
    const widthGap = window.outerWidth - window.innerWidth;
    const heightGap = window.outerHeight - window.innerHeight;
    if (widthGap > 160 || heightGap > 160) {
      redirected = true;
      window.location.replace('/support.html');
    }
  }
  window.addEventListener('resize', guard);
  setInterval(guard, 1000);
})();
