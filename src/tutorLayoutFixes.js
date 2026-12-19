// Shared by both tutor workspace pages (educator-portal and tutor-workspace).
// Each click rebuilds the sidebar, so browsers get a fresh chance to re-inflate
// text (text-size-adjust), re-arm double-tap zoom (touch-action), paint a tap
// highlight or a user-agent focus ring. Any of those makes the item just tapped
// look bigger than its neighbours. One row height, one line of text and one
// inset focus treatment keep every item identical on desktop and on phones,
// where the sidebar becomes a single horizontal row instead of a tall column.
export const LAYOUT_FIX_CSS = `
html{-webkit-text-size-adjust:none;text-size-adjust:none}
body{-webkit-text-size-adjust:none;text-size-adjust:none;-webkit-tap-highlight-color:transparent}
.side button,.main button,.main summary,.tabs button,.day,summary{
  -webkit-tap-highlight-color:transparent;
  touch-action:manipulation;
}
.side{display:flex!important;flex-direction:column!important;align-items:stretch!important;align-content:flex-start!important;justify-content:flex-start!important;gap:0!important}
.side button{
  height:42px!important;min-height:42px!important;max-height:42px!important;
  flex:0 0 42px!important;overflow:hidden!important;white-space:nowrap!important;
  font-size:15px!important;line-height:1.3!important;font-weight:650!important;
  letter-spacing:normal!important;padding:9px 14px!important;box-sizing:border-box;
  border-width:0!important;-webkit-appearance:none!important;appearance:none!important;
  transform:none!important;zoom:1!important;
  -webkit-text-size-adjust:none;text-size-adjust:none;
}
.side button:hover,.side button:active,.side button:focus,.side button.active{
  height:42px!important;min-height:42px!important;max-height:42px!important;
  flex:0 0 42px!important;overflow:hidden!important;
  font-size:15px!important;line-height:1.3!important;font-weight:650!important;
  padding:9px 14px!important;border-width:0!important;
  transform:none!important;zoom:1!important;
}
.side button .lbl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.side button:focus{outline:none!important}
.side button:focus-visible{outline:none!important;box-shadow:inset 0 0 0 2px #45b873}
@media(max-width:850px){
  /* The shell keeps a min-height of one screen. With default auto rows the
     grid shares the spare height between the sidebar and the main panel, so
     the nav row turns into a tall white band above the content whenever the
     open tab has little on it. Pin the nav row to its own height and give all
     the spare height to the main panel instead. */
  .shell{grid-template-rows:auto 1fr!important;align-content:start!important;align-items:start!important}
  /* Only the static sidebar becomes a row. The open drawer keeps the column
     layout its own stylesheet gives it. */
  .side:not(.open){flex-direction:row!important;align-items:center!important;gap:5px!important;padding:8px!important;border-right:0!important;border-bottom:1px solid var(--line)!important;height:auto!important;min-height:0!important;max-height:none!important;flex:0 0 auto!important;align-self:start!important;overflow-x:auto!important;overflow-y:hidden!important}
  .side:not(.open) .eyebrow{display:none!important}
  .side button,.side button:hover,.side button:active,.side button:focus,.side button.active{
    flex:0 0 auto!important;width:auto!important;min-width:0!important;max-width:100%!important;margin:0!important;
    height:42px!important;min-height:42px!important;max-height:42px!important;
  }
  .main{align-self:stretch!important}
}
.side.open{gap:2px!important}
`;

export function installLayoutFixes() {
  if (typeof document === 'undefined' || document.getElementById('idilewa-tutor-layout-fixes')) return;
  const style = document.createElement('style');
  style.id = 'idilewa-tutor-layout-fixes';
  style.textContent = LAYOUT_FIX_CSS;
  document.head.appendChild(style);
}
