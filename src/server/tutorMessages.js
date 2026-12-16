/**
 * Stage 8: professional messages between a learner and an approved tutor.
 * A child's message is created as `pending_guardian` and reaches the tutor only
 * after a guardian approves it. An adult's message is sent immediately.
 */
import { isMissingTable } from './lessonBooking.js';

export { isMissingTable };

export const MESSAGE_TOPICS = {
  objectives: 'Learning objectives',
  availability: 'Availability',
  booking: 'Booking a lesson',
  other: 'Something else',
};

/** Prewritten, professional starting points so learners are never left guessing. */
export const MESSAGE_TEMPLATES = [
  {
    topic: 'objectives',
    label: 'Share my learning objectives',
    body: 'Hello, my current learning objectives are to build confidence speaking and to practise reading short passages. Could we focus the next lessons on those?',
  },
  {
    topic: 'availability',
    label: 'Ask about availability',
    body: 'Hello, could you let me know which times you have free this week? I would like to book a regular slot if possible.',
  },
  {
    topic: 'booking',
    label: 'Change a booking',
    body: 'Hello, I would like to move my next lesson to a different time. Could you suggest an alternative that suits you?',
  },
];

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

export function messageStatusFor(category) {
  return category === 'child' ? 'pending_guardian' : 'sent';
}

export function normalizeMessage(input = {}) {
  const errors = {};
  const topic = clean(input.topic).toLowerCase();
  const body = clean(input.body).slice(0, 600);

  if (!Object.hasOwn(MESSAGE_TOPICS, topic)) errors.topic = 'Choose what your message is about.';
  if (body.length < 10) errors.body = 'Write at least a short sentence so your tutor can help.';

  return { ok: Object.keys(errors).length === 0, errors, value: { topic, body } };
}

export function mapMessage(row, tutorsById = new Map()) {
  return {
    id: row.id,
    tutorId: row.educator_id,
    tutorName: tutorsById.get(row.educator_id)?.name || 'Your tutor',
    topic: row.topic,
    topicLabel: MESSAGE_TOPICS[row.topic] || 'Message',
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    awaitingGuardian: row.status === 'pending_guardian',
  };
}
