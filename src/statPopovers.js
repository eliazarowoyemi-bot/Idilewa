/* Fun info popovers for the streak, XP, stage and heart counters.
 *
 * Any element with [data-stat-pop] opens a small sheet with details for that
 * counter. The shell provides the content through buildPanel(kind) so the
 * numbers always match the live learner stats.
 */
import { playTapPop } from './uiSoundEffects.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[char]));

let panel = null;
let activeTrigger = null;
let provider = null;
let actionHandler = null;
let bound = false;

function buildMarkup(info) {
  const tone = escapeHtml(info.tone || 'streak');
  const rows = Array.isArray(info.rows) ? info.rows : [];
  const meter = info.meter && Number(info.meter.max) > 0 ? info.meter : null;
  const cta = info.cta && info.cta.label ? info.cta : null;
  const meterPct = meter ? Math.max(0, Math.min(1, Number(meter.value) / Number(meter.max))) : 0;
  return `
    <span class="id-stat-pop__spark id-stat-pop__spark--a" aria-hidden="true">✨</span>
    <span class="id-stat-pop__spark id-stat-pop__spark--b" aria-hidden="true">⭐</span>
    <div class="id-stat-pop__head">
      <span class="id-stat-pop__emoji" aria-hidden="true">${escapeHtml(info.emoji || '✨')}</span>
      <div class="id-stat-pop__headline">
        <p class="id-stat-pop__kicker">${escapeHtml(info.title || '')}</p>
        <p class="id-stat-pop__value">${escapeHtml(info.value ?? '')}${info.unit ? ` <span>${escapeHtml(info.unit)}</span>` : ''}</p>
      </div>
    </div>
    ${info.blurb ? `<p class="id-stat-pop__blurb">${escapeHtml(info.blurb)}</p>` : ''}
    ${rows.length ? `<ul class="id-stat-pop__rows">${rows.map((row) => `
      <li class="id-stat-pop__row">
        <span class="id-stat-pop__row-label">${row.emoji ? `<span aria-hidden="true">${escapeHtml(row.emoji)}</span> ` : ''}${escapeHtml(row.label)}</span>
        <strong class="id-stat-pop__row-value">${escapeHtml(row.value)}</strong>
      </li>`).join('')}</ul>` : ''}
    ${meter ? `
      <div class="id-stat-pop__meter" role="progressbar" aria-label="${escapeHtml(meter.label || 'Progress')}" aria-valuemin="0" aria-valuemax="${Number(meter.max)}" aria-valuenow="${Number(meter.value)}">
        <div class="id-stat-pop__meter-head">
          <span>${escapeHtml(meter.label || 'Progress')}</span>
          <strong>${escapeHtml(meter.note || `${meter.value} / ${meter.max}`)}</strong>
        </div>
        <div class="id-stat-pop__track"><span style="transform:scaleX(${meterPct.toFixed(3)})"></span></div>
      </div>` : ''}
    ${cta ? `<button type="button" class="id-stat-pop__cta" data-stat-action="${escapeHtml(cta.action || '')}">${escapeHtml(cta.label)}</button>` : ''}
    <span class="id-stat-pop__tone" data-tone="${tone}" hidden></span>
  `;
}

function ensurePanel() {
  if (panel && panel.isConnected) return panel;
  panel = document.createElement('div');
  panel.id = 'idStatPopover';
  panel.className = 'id-stat-pop';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.hidden = true;
  document.body.append(panel);
  return panel;
}

function setExpanded(trigger, open) {
  if (!trigger) return;
  if (trigger.tagName === 'BUTTON' || trigger.hasAttribute('aria-expanded')) {
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  trigger.classList.toggle('is-open', open);
}

function positionPanel(trigger) {
  const rect = trigger.getBoundingClientRect();
  const viewportW = window.innerWidth || 360;
  const viewportH = window.innerHeight || 640;
  const gap = 10;
  const margin = 8;
  const sheet = panel.getBoundingClientRect();
  const width = sheet.width || Math.min(300, viewportW - margin * 2);
  const height = sheet.height || 0;
  let top = rect.bottom + gap;
  if (top + height > viewportH - margin) {
    const above = rect.top - height - gap;
    top = above >= margin ? above : Math.max(margin, viewportH - height - margin);
  }
  let left = rect.left + rect.width / 2 - width / 2;
  left = Math.max(margin, Math.min(left, viewportW - width - margin));
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
}

function closePopover({ restoreFocus = false } = {}) {
  if (!panel || panel.hidden) return;
  const trigger = activeTrigger;
  panel.hidden = true;
  panel.classList.remove('is-open');
  panel.innerHTML = '';
  setExpanded(trigger, false);
  activeTrigger = null;
  if (restoreFocus && trigger instanceof HTMLElement) trigger.focus();
}

function openPopover(trigger, kind) {
  if (!provider) return;
  let info = null;
  try {
    info = provider(kind);
  } catch {
    info = null;
  }
  if (!info) return;
  closePopover();
  const sheet = ensurePanel();
  sheet.dataset.tone = info.tone || 'streak';
  sheet.setAttribute('aria-label', info.title || 'Learning stat');
  sheet.innerHTML = buildMarkup(info);
  sheet.hidden = false;
  activeTrigger = trigger;
  setExpanded(trigger, true);
  positionPanel(trigger);
  sheet.classList.add('is-open');
  playTapPop();
}

function handleTriggerClick(trigger) {
  const kind = trigger.getAttribute('data-stat-pop') || '';
  if (!kind) return;
  if (activeTrigger === trigger && panel && !panel.hidden) {
    closePopover();
    return;
  }
  openPopover(trigger, kind);
}

function bindGlobalEvents() {
  if (bound) return;
  bound = true;

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const trigger = target.closest('[data-stat-pop]');
    if (trigger) {
      event.preventDefault();
      handleTriggerClick(trigger);
      return;
    }

    const action = target.closest('[data-stat-action]');
    if (action && panel && panel.contains(action)) {
      const name = action.getAttribute('data-stat-action') || '';
      closePopover();
      try {
        actionHandler?.(name);
      } catch {
        /* an action never leaves the sheet stuck open */
      }
      return;
    }

    if (panel && !panel.hidden && !panel.contains(target)) closePopover();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && panel && !panel.hidden) {
      event.preventDefault();
      closePopover({ restoreFocus: true });
      return;
    }
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const trigger = target.closest('[data-stat-pop]');
    if (!trigger || trigger.tagName === 'BUTTON') return;
    event.preventDefault();
    handleTriggerClick(trigger);
  });

  const dismiss = () => {
    if (panel && !panel.hidden) closePopover();
  };
  window.addEventListener('resize', dismiss);
  window.addEventListener('scroll', dismiss, true);
  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (panel && !panel.hidden && !panel.contains(target) && !target.closest('[data-stat-pop]')) closePopover();
  });
}

export function initStatPopovers({ buildPanel, onAction } = {}) {
  provider = typeof buildPanel === 'function' ? buildPanel : null;
  actionHandler = typeof onAction === 'function' ? onAction : null;
  bindGlobalEvents();
  return { close: () => closePopover() };
}
