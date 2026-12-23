/**
 * Illustrated avatars a tutor can pick instead of uploading a photo.
 *
 * The files live in public/assets/avatars and are stored on the profile as a
 * plain avatar_url, so the marketplace can show them without signing a private
 * storage object.
 */

export const TUTOR_AVATAR_PRESETS = Object.freeze(
  Array.from({ length: 12 }, (_, index) => `/assets/avatars/tutor-${String(index + 1).padStart(2, '0')}.svg`),
);

export function isTutorAvatarPreset(value) {
  return typeof value === 'string' && TUTOR_AVATAR_PRESETS.includes(value);
}
