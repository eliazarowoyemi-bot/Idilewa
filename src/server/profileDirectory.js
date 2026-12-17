/**
 * Cross-role profile visibility.
 *
 * Tutors keep their photo in the private `tutor-profile-media` bucket, so a
 * dashboard cannot hand the browser a stored path. These helpers sign the
 * paths, and fall back to the plain avatar column that learners and parents use.
 */

export const TUTOR_ROLES = Object.freeze(['educator', 'tutor']);

const AVATAR_BUCKET = 'tutor-profile-media';
const AVATAR_TTL_SECONDS = 3_600;
const DIRECTORY_LIMIT = 60;

export function avatarUrlFor(row, signed = new Map()) {
  if (!row) return null;
  const signedUrl = row.profile_avatar_path ? signed.get(row.profile_avatar_path) : null;
  return signedUrl || row.avatar_url || null;
}

/**
 * A missing or unreadable object must not take a dashboard down; the card falls
 * back to initials, which is the same thing a tutor without a photo sees.
 */
export async function signProfileAvatars(admin, rows = []) {
  const paths = [...new Set(rows.map((row) => row?.profile_avatar_path).filter(Boolean))];
  if (!paths.length) return new Map();
  try {
    const { data, error } = await admin.storage.from(AVATAR_BUCKET).createSignedUrls(paths, AVATAR_TTL_SECONDS);
    if (error) throw error;
    return new Map(
      (data || [])
        .filter((item) => item?.path && item?.signedUrl)
        .map((item) => [item.path, item.signedUrl]),
    );
  } catch {
    console.error('[profile-directory] Tutor photos could not be signed; showing initials instead.');
    return new Map();
  }
}

export function publicTutorCard(tutor, signed = new Map()) {
  return {
    id: tutor.id,
    name: tutor.name || 'Tutor',
    bio: tutor.bio || '',
    teachingFocus: tutor.teaching_focus || '',
    teachingLanguage: tutor.teaching_language || '',
    avatarUrl: avatarUrlFor(tutor, signed),
  };
}

/**
 * Every registered tutor who has not hidden their profile from the directory.
 * `tutor_directory_listed` defaults to true, so this is "any tutor who joined"
 * minus the ones who asked to be left out.
 */
export async function listRegisteredTutors(admin, { excludeId = null, limit = DIRECTORY_LIMIT } = {}) {
  let query = admin
    .from('profiles')
    .select('id,name,bio,teaching_focus,teaching_language,profile_avatar_path,avatar_url,role')
    .in('role', TUTOR_ROLES)
    .eq('tutor_directory_listed', true)
    .order('name', { ascending: true })
    .limit(limit);
  if (excludeId) query = query.neq('id', excludeId);

  const { data, error } = await query;
  if (error || !Array.isArray(data)) return [];
  const rows = data;
  const signed = await signProfileAvatars(admin, rows);
  return rows.map((tutor) => publicTutorCard(tutor, signed));
}
