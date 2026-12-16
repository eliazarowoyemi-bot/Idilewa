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

function splitStart(startsAt) {
  const raw = String(startsAt || '');
  return {
    date: /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : '',
    time: /T\d{2}:\d{2}/.test(raw) ? raw.slice(11, 16) : '',
  };
}

/** Pure mapping from the educator dashboard payload to the page's state shape. */
export function mapTutorDashboard(payload, notes = {}) {
  const source = payload || {};
  const analytics = new Map((Array.isArray(source.learners) ? source.learners : []).map((item) => [item.id, item]));
  const requests = Array.isArray(source.requests) ? source.requests : [];

  const learners = requests
    .filter((request) => request.status === 'approved' || request.status === 'pending')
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
        progress: Math.max(0, Math.min(100, completed * 10)),
        connectionId: request.id,
        completedLessons: completed,
      };
    });

  const learnerByName = new Map(learners.map((learner) => [String(learner.name).toLowerCase(), learner.id]));
  const learnerById = new Map(learners.map((learner) => [learner.id, learner]));
  const meetings = (Array.isArray(source.meetings) ? source.meetings : []).filter(Boolean);

  const bookings = [];
  for (const meeting of meetings) {
    const learnerId = learnerByName.get(String(meeting.learnerName || '').toLowerCase());
    if (!learnerId) continue;
    const { date, time } = splitStart(meeting.startsAt);
    if (!date || !time) continue;
    bookings.push({
      id: meeting.id,
      learner: learnerId,
      date,
      time,
      zone: 'UTC',
      duration: Number(meeting.durationMinutes) || 60,
      price: 0,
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
    messages,
    bookings,
    plans: Array.isArray(notes.plans) ? notes.plans : [],
    events: ['Tutor workspace opened'],
    profile: notes.profile && typeof notes.profile === 'object' ? { ...DEFAULT_PROFILE, ...notes.profile } : { ...DEFAULT_PROFILE },
    slots: Array.isArray(notes.slots) ? notes.slots : [],
  };
}
