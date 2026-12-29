/**
 * Pure mapping from the educator dashboard payload to the Tutor Workspace V3
 * state shape. Kept free of DOM and network code so it can be tested directly.
 */

export const DEFAULT_PROFILE = {
  subjects: 'Yorùbá, Igbo, Hausa',
  rate: 15,
  zone: 'Europe/London',
  hours: 'Monday–Saturday, 09:00–19:00',
};

function levelFor(completedLessons) {
  const count = Number(completedLessons) || 0;
  if (count >= 30) return 'Advanced';
  if (count >= 15) return 'Intermediate';
  if (count >= 5) return 'Elementary';
  return 'Beginner';
}

/**
 * The database stores UTC instants. Slicing the ISO string would print the UTC
 * wall clock and label it UTC, which reads an hour wrong for a London tutor in
 * winter. Convert into the tutor's own zone and label it with that zone.
 */
export function splitStart(startsAt, timeZone) {
  const at = new Date(String(startsAt || ''));
  if (Number.isNaN(at.getTime())) return { date: '', time: '' };
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(at).reduce((acc, part) => ({ ...acc, [part.type]: part.value }), {});
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${hour}:${parts.minute}` };
}

function tutorZone(source) {
  const declared = source.profile?.zone || source.tutor?.zone || source.educator?.zone;
  if (typeof declared === 'string' && declared.includes('/')) return declared;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_PROFILE.zone;
  } catch (_) {
    return DEFAULT_PROFILE.zone;
  }
}

/** Pure mapping from the educator dashboard payload to the page's state shape. */
export function mapTutorDashboard(payload, notes = {}, options = {}) {
  const source = payload || {};
  const timeZone = options.timeZone || tutorZone(source);
  const analytics = new Map((Array.isArray(source.learners) ? source.learners : []).map((item) => [item.id, item]));
  const requests = Array.isArray(source.requests) ? source.requests : [];

  const learners = requests
    .filter((request) => request.status === 'approved' || request.status === 'pending' || request.status === 'pending_guardian')
    .map((request) => {
      const extra = analytics.get(request.childId) || {};
      const completed = Number(request.completedLessons) || Number(extra.completedLessons) || 0;
      return {
        id: request.childId,
        name: request.learner || extra.name || 'Learner',
        type: 'Child',
        subject: extra.subject || 'Language',
        level: levelFor(completed),
        guardian: true,
        status: request.status === 'approved' ? 'Approved' : 'Pending',
        initiatedBy: request.initiatedBy || '',
        guardianApprovalPending: request.status === 'pending_guardian' || request.guardianApprovalPending === true,
        learnerMessage: request.learnerMessage || '',
        progress: Math.max(0, Math.min(100, completed * 10)),
        connectionId: request.id,
        completedLessons: completed,
        // Family detail arrives only for approved connections; a pending request
        // stays name-only, exactly as the consent copy promises.
        avatarUrl: request.status === 'approved' ? (extra.avatarUrl || null) : null,
        bio: request.status === 'approved' ? (extra.bio || '') : '',
        guardianName: request.status === 'approved' ? (extra.parentName || '') : '',
        guardianAvatarUrl: request.status === 'approved' ? (extra.parentAvatarUrl || null) : null,
        guardianBio: request.status === 'approved' ? (extra.parentBio || '') : '',
      };
    });

  const learnerByName = new Map(learners.map((learner) => [String(learner.name).toLowerCase(), learner.id]));
  const learnerById = new Map(learners.map((learner) => [learner.id, learner]));
  const meetingCutoff = Date.now() - 45 * 60 * 1000;
  const meetings = (Array.isArray(source.meetings) ? source.meetings : [])
    .filter(Boolean)
    .filter((meeting) => {
      const start = Date.parse(meeting?.startsAt || meeting?.startAt);
      return !Number.isFinite(start) || start > meetingCutoff;
    });

  const bookings = [];
  for (const meeting of meetings) {
    // A meeting whose learner name no longer matches a connection still belongs
    // to this tutor; dropping it hides a lesson they actually taught.
    const learnerId = learnerByName.get(String(meeting.learnerName || '').toLowerCase()) || null;
    const { date, time } = splitStart(meeting.startsAt, timeZone);
    if (!date || !time) continue;
    const price = Number(meeting.price ?? meeting.fee ?? meeting.amount);
    bookings.push({
      id: meeting.id,
      learner: learnerId,
      learnerName: meeting.learnerName || 'Learner',
      date,
      time,
      zone: timeZone,
      duration: Number(meeting.durationMinutes) || 60,
      // No price is recorded against a meeting, so none is shown. A zero would
      // read as "this lesson was free".
      price: Number.isFinite(price) && price > 0 ? price : null,
      goal: meeting.topic || 'Lesson',
      status: meeting.endedAt ? 'Completed' : meeting.startedAt ? 'In progress' : 'Confirmed',
      invite: 'Approved',
    });
  }

  const bookingById = new Map(bookings.map((booking) => [booking.id, booking]));
  const history = {};
  for (const entry of Array.isArray(source.feedback) ? source.feedback : []) {
    const booking = bookingById.get(entry.meetingId);
    if (!booking) continue;
    const meeting = meetings.find((item) => item.id === entry.meetingId);
    const { date } = splitStart(meeting?.startsAt);
    if (!history[booking.learner]) history[booking.learner] = [];
    history[booking.learner].push({
      date: date || String(entry.createdAt || '').slice(0, 10),
      topic: meeting?.topic || 'Lesson',
      score: null,
      homework: entry.hasHomework ? 'Assigned' : 'Not assigned',
      attendance: entry.attendance === 'missed' ? 'Missed' : 'Attended',
    });
  }

  const messages = {};
  for (const message of Array.isArray(source.messages) ? source.messages : []) {
    const learnerId = learnerById.has(message.learnerId)
      ? message.learnerId
      : learnerByName.get(String(message.learner || '').toLowerCase());
    if (!learnerId) continue;
    if (!messages[learnerId]) messages[learnerId] = [];
    messages[learnerId].push({ by: 'Learner', text: message.body || '', topic: message.topic || '' });
  }

  return {
    reportVersion: 3,
    history,
    learners,
    // Every child a parent created, so the tutor can pick who a meeting is for.
    children: (Array.isArray(source.children) ? source.children : [])
      .filter((child) => child && typeof child.id === 'string' && child.id)
      .map((child) => ({
        id: child.id,
        name: child.name || 'Learner',
        ageGroup: child.ageGroup || '',
        guardianName: child.guardianName || '',
        connectionStatus: child.connectionStatus || 'none',
        connected: child.connected === true,
        deliveryHint: child.deliveryHint || '',
        canEmail: child.canEmail !== false,
      })),
    families: Array.isArray(source.families) ? source.families : [],
    messages,
    bookings,
    plans: Array.isArray(notes.plans) ? notes.plans : [],
    events: ['Tutor workspace opened'],
    profile: notes.profile && typeof notes.profile === 'object' ? { ...DEFAULT_PROFILE, ...notes.profile } : { ...DEFAULT_PROFILE },
    slots: Array.isArray(notes.slots) ? notes.slots : [],
  };
}
