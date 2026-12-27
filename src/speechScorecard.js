/**
 * The scorecard a learner sees after a recording is checked.
 *
 * Every number comes from `assessPronunciation`; nothing here invents a score.
 * A failed check names the exact words and tones to practise again, and a pass
 * is the only state that shows XP.
 */

const STATUS_COPY = Object.freeze({
  passed: { label: 'Pronunciation passed', icon: '✓', tone: 'pass' },
  needs_improvement: { label: 'Needs improvement', icon: '↻', tone: 'retry' },
  no_speech: { label: 'No speech detected', icon: '!', tone: 'retry' },
  unclear: { label: 'Record again', icon: '!', tone: 'retry' },
});

const defaultEscape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

function scoreValue(value) {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : null;
}

function metric(label, value, hint = '') {
  const score = scoreValue(value);
  if (score === null) {
    return `<div class="speech-score__metric is-empty"><dt>${defaultEscape(label)}</dt><dd><span class="speech-score__bar" aria-hidden="true"></span><b>Not scored</b>${hint ? `<small>${defaultEscape(hint)}</small>` : ''}</dd></div>`;
  }
  return `<div class="speech-score__metric"><dt>${defaultEscape(label)}</dt><dd><span class="speech-score__bar" aria-hidden="true"><span class="speech-score__fill" style="--score:${score}%"></span></span><b>${score}%</b>${hint ? `<small>${defaultEscape(hint)}</small>` : ''}</dd></div>`;
}

function toneTrace(trace) {
  if (!trace?.expected?.length || !trace?.heard?.length) return '';
  const width = 300;
  const height = 84;
  const pad = 8;
  const points = (values) => values.map((value, index) => {
    const x = pad + (index * (width - pad * 2)) / Math.max(1, values.length - 1);
    const y = height - pad - (Math.min(1, Math.max(0, value)) * (height - pad * 2));
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `
    <figure class="speech-score__trace">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Expected tone shape compared with the learner's tone shape">
        <line class="speech-score__trace-grid" x1="${pad}" y1="${height * 0.25}" x2="${width - pad}" y2="${height * 0.25}" />
        <line class="speech-score__trace-grid" x1="${pad}" y1="${height * 0.75}" x2="${width - pad}" y2="${height * 0.75}" />
        <polyline class="speech-score__trace-expected" points="${points(trace.expected)}" />
        <polyline class="speech-score__trace-heard" points="${points(trace.heard)}" />
      </svg>
      <figcaption><span><i class="speech-score__key speech-score__key--expected" aria-hidden="true"></i>Expected tone</span><span><i class="speech-score__key speech-score__key--heard" aria-hidden="true"></i>Your tone</span></figcaption>
    </figure>`;
}

export function renderSpeechScorecard(result, { escape = defaultEscape } = {}) {
  if (!result || typeof result !== 'object') return '';
  const status = STATUS_COPY[result.status] || STATUS_COPY.needs_improvement;
  const heard = String(result.recognised || '').trim();
  const translation = String(result.translation || '').trim();
  const overall = scoreValue(result.overall);
  const xp = result.xpAwarded
    ? `+${Number(result.xpAwarded)} XP`
    : String(result.xpNote || '').trim();
  const toneHint = result.toneVerified === false && result.toneAccuracy === null
    ? 'Record with a microphone so the rise and fall can be checked.'
    : '';
  return `
    <section class="speech-score" data-status="${status.tone}" aria-live="polite">
      <header class="speech-score__head">
        <span class="speech-score__status"><span aria-hidden="true">${status.icon}</span>${escape(status.label)}</span>
        ${overall !== null ? `<span class="speech-score__overall">Overall <b>${overall}%</b></span>` : ''}
        ${xp ? `<span class="speech-score__xp${result.xpAwarded ? '' : ' is-note'}">${escape(xp)}</span>` : ''}
      </header>
      <p class="speech-score__target"><span>Say</span> <strong lang="${escape(result.language || '')}">${escape(result.expected || '')}</strong>${translation ? ` <span>·</span> ${escape(translation)}` : ''}</p>
      <p class="speech-score__heard"><span>Heard</span> <strong>${heard ? `“${escape(heard)}”` : 'Nothing yet'}</strong></p>
      <dl class="speech-score__metrics">
        ${metric('Words', result.wordAccuracy)}
        ${metric('Tones', result.toneAccuracy, toneHint)}
        ${metric('Sounds', result.soundAccuracy)}
        ${metric('Flow', result.fluency)}
        ${metric('Clarity', result.clarity)}
      </dl>
      ${toneTrace(result.toneTrace)}
      <p class="speech-score__feedback">${escape(result.guidance || '')}</p>
    </section>`;
}
