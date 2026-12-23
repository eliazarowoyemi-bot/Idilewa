/** Shared display helpers for tutor cards on the homepage and /tutors. */

const LANGUAGE_LABELS = {
  yoruba: 'Yorùbá',
  igbo: 'Igbo',
  hausa: 'Hausa',
  kiswahili: 'Kiswahili',
  swahili: 'Kiswahili',
  arabic: 'Arabic',
  english: 'English',
  french: 'French',
  twi: 'Twi',
  zulu: 'Zulu',
  pidgin: 'Pidgin',
};

export function languageSlug(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z-]/g, '');
}

export function languageLabel(value) {
  const slug = languageSlug(value);
  if (!slug) return '';
  return LANGUAGE_LABELS[slug] || slug.charAt(0).toUpperCase() + slug.slice(1);
}

export function tutorInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const initials = parts.map((part) => part.charAt(0)).join('').toUpperCase();
  return initials || 'T';
}
