// Browser deterrent only. This cannot stop a determined attacker.
// It only swallows common inspection shortcuts and the context menu.
(function () {
  document.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });

  document.addEventListener('keydown', (event) => {
    const key = String(event.key || '').toLowerCase();
    const isInspectShortcut = (event.ctrlKey || event.metaKey) && event.shiftKey
      && (key === 'i' || key === 'j' || key === 'c');
    const isDevtoolsKey = key === 'f12';
    if (isInspectShortcut || isDevtoolsKey) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
})();
