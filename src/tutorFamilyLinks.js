/*
 * Registered families, made openable. A tutor can tap a family to see the
 * guardian and every learner, and tap a learner to jump straight to their
 * record when that learner has been approved for lessons.
 */

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export function foldName(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** The approved teaching relationship for a family learner, if there is one. */
export function findApprovedLearner(learners, name) {
  const needle = foldName(name);
  if (!needle) return null;
  return (Array.isArray(learners) ? learners : []).find((learner) => foldName(learner?.name) === needle) || null;
}

export function learnerStatus(approved) {
  return approved
    ? 'Approved · Ready To Book A Lesson'
    : 'Awaiting Guardian Approval Before Lessons Can Be Arranged';
}

export function initials(name) {
  const parts = String(name || 'T').trim().split(/\s+/).slice(0, 2);
  return (parts.map((part) => part[0]).join('') || 'T').toUpperCase();
}

function avatar(name, url) {
  if (url) {
    return '<div class="avatar avatar-photo"><img src="' + esc(url) + '" alt="" aria-hidden="true" loading="lazy" referrerpolicy="no-referrer"></div>';
  }
  return '<div class="avatar">' + esc(initials(name)) + '</div>';
}

function familyPill() {
  return '<span class="pill">Registered Family</span>';
}

export function renderFamilyCard(family, approvedLearners = []) {
  const learners = Array.isArray(family?.learners) ? family.learners : [];
  const id = esc(family?.id || '');
  const name = family?.name || 'Family';
  const chips = learners.map((learner) => {
    const approved = findApprovedLearner(approvedLearners, learner.name);
    return '<button type="button" class="child-chip child-chip--button' + (approved ? ' is-approved' : '') + '"'
      + ' data-action="family-learner" data-id="' + id + '" data-name="' + esc(learner.name) + '"'
      + ' aria-label="' + esc((approved ? 'Open ' : 'View ') + learner.name) + '">'
      + esc(learner.name)
      + (approved ? '<span class="chip-dot" aria-hidden="true"></span>' : '')
      + '</button>';
  }).join('');

  return '<section class="card card--interactive" data-action="family" data-id="' + id + '">'
    + '<h3><button type="button" class="family-open" data-action="family" data-id="' + id + '">' + esc(name) + '</button></h3>'
    + '<div class="person">' + avatar(name, family?.avatarUrl) + '<div>' + familyPill()
    + '<br><small>' + esc(learners.length + (learners.length === 1 ? ' learner' : ' learners')) + '</small></div></div>'
    + (family?.bio ? '<p class="muted family-bio">' + esc(family.bio) + '</p>' : '')
    + (chips ? '<div class="child-chips">' + chips + '</div>' : '<p class="muted">No Learner Added Yet.</p>')
    + '<div class="actions"><button type="button" data-action="family" data-id="' + id + '">View family →</button></div>'
    + '</section>';
}

export function renderFamilyDetail(family, approvedLearners = []) {
  const learners = Array.isArray(family?.learners) ? family.learners : [];
  const id = esc(family?.id || '');
  const name = family?.name || 'Family';

  const rows = learners.length
    ? learners.map((learner) => {
      const approved = findApprovedLearner(approvedLearners, learner.name);
      const actions = approved
        ? '<div class="actions">'
          + '<button type="button" class="primary" data-action="book" data-id="' + esc(approved.childId || '') + '">Book lesson</button>'
          + '<button type="button" data-action="progress" data-id="' + esc(approved.childId || '') + '">View progress</button>'
          + '</div>'
        : '<div class="actions"><button type="button" data-action="family-approve-help" data-id="' + id + '" data-name="'
          + esc(learner.name) + '">Ask the guardian to approve</button></div>';
      return '<div class="learner-row">'
        + avatar(learner.name, learner.avatarUrl)
        + '<div class="learner-row__body"><strong>' + esc(learner.name) + '</strong>'
        + '<small>' + esc(learnerStatus(Boolean(approved))) + '</small>'
        + (learner.ageGroup ? '<small class="muted"> · ' + esc(learner.ageGroup) + '</small>' : '')
        + (learner.bio ? '<p class="muted">' + esc(learner.bio) + '</p>' : '')
        + '</div>' + actions + '</div>';
    }).join('')
    : '<p class="muted">No Learner Added Yet.</p>';

  return '<section class="card"><h3>Guardian</h3>'
    + '<div class="person">' + avatar(name, family?.avatarUrl) + '<div>' + familyPill()
    + '<br><small>' + esc(learners.length + (learners.length === 1 ? ' learner' : ' learners')) + '</small></div></div>'
    + (family?.bio ? '<p class="muted family-bio">' + esc(family.bio) + '</p>' : '')
    + '</section>'
    + '<section class="card"><h3>Learners</h3>' + rows + '</section>';
}
