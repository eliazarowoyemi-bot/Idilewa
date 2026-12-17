/**
 * Registered families, seen from a tutor's side.
 *
 * Parents and learners browse every registered tutor, so the same view is
 * offered in reverse. Only what a tutor would already see on an approved
 * connection leaves the server: display name, bio, photo, and each learner's
 * name, age group and bio. Email addresses are used to match a guardian to the
 * learner account they claimed, and are never returned.
 */

import { avatarUrlFor, signProfileAvatars } from './profileDirectory.js';

const FAMILY_LIMIT = 60;
const LEARNERS_PER_FAMILY = 6;

function text(value, max) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed ? trimmed.slice(0, max) : '';
}

function learnerEntry(row, { bio = '', avatarUrl = null } = {}) {
  return {
    id: row.id,
    name: text(row.name, 80) || 'Learner',
    ageGroup: text(row.age_group, 20),
    bio: text(bio, 300),
    avatarUrl,
  };
}

export async function listRegisteredFamilies(admin, { limit = FAMILY_LIMIT } = {}) {
  const { data: parents, error } = await admin
    .from('profiles')
    .select('id,name,email,bio,profile_avatar_path,avatar_url')
    .eq('role', 'parent')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !Array.isArray(parents) || !parents.length) return [];

  const parentIds = parents.map((parent) => parent.id);
  const emails = [...new Set(
    parents.map((parent) => String(parent.email || '').trim().toLowerCase()).filter(Boolean),
  )];

  const [{ data: managed }, { data: claims }] = await Promise.all([
    admin.from('children')
      .select('id,parent_user_id,name,age_group,status')
      .in('parent_user_id', parentIds)
      .in('status', ['pending_consent', 'active'])
      .order('created_at', { ascending: true })
      .limit(limit * LEARNERS_PER_FAMILY),
    emails.length
      ? admin.from('guardian_access_requests')
        .select('id,parent_email,claimed_by,learner_alias,status')
        .in('parent_email', emails)
        .eq('status', 'used')
        .limit(limit * LEARNERS_PER_FAMILY)
      : Promise.resolve({ data: [] }),
  ]);

  const managedRows = Array.isArray(managed) ? managed : [];
  const claimRows = Array.isArray(claims) ? claims : [];
  const claimedIds = [...new Set(claimRows.map((claim) => claim.claimed_by).filter(Boolean))];
  const { data: claimedProfiles } = claimedIds.length
    ? await admin.from('profiles')
      .select('id,name,bio,profile_avatar_path,avatar_url')
      .in('id', claimedIds)
      .eq('role', 'child')
    : { data: [] };
  const claimedRows = Array.isArray(claimedProfiles) ? claimedProfiles : [];
  const claimedById = new Map(claimedRows.map((row) => [row.id, row]));

  const signed = await signProfileAvatars(admin, [...parents, ...claimedRows]);

  const claimsByEmail = new Map();
  for (const claim of claimRows) {
    const email = String(claim.parent_email || '').trim().toLowerCase();
    const profile = claimedById.get(claim.claimed_by);
    if (!email || !profile) continue;
    if (!claimsByEmail.has(email)) claimsByEmail.set(email, []);
    claimsByEmail.get(email).push({ profile, alias: claim.learner_alias });
  }

  const families = parents.map((parent) => {
    const email = String(parent.email || '').trim().toLowerCase();
    const learners = [];
    const byName = new Map();
    // A managed child row and a claimed learner account can describe the same
    // learner; merge them so the photo and bio are not lost to the dedupe.
    const add = (entry) => {
      const key = entry.name.toLowerCase();
      const existing = byName.get(key);
      if (existing) {
        existing.bio = existing.bio || entry.bio;
        existing.avatarUrl = existing.avatarUrl || entry.avatarUrl;
        existing.ageGroup = existing.ageGroup || entry.ageGroup;
        return;
      }
      byName.set(key, entry);
      learners.push(entry);
    };
    for (const row of managedRows) {
      if (row.parent_user_id === parent.id) add(learnerEntry(row));
    }
    for (const { profile, alias } of claimsByEmail.get(email) || []) {
      add(learnerEntry({ ...profile, name: profile.name || alias }, {
        bio: profile.bio,
        avatarUrl: avatarUrlFor(profile, signed),
      }));
    }
    return {
      id: parent.id,
      name: text(parent.name, 80) || 'Family',
      bio: text(parent.bio, 400),
      avatarUrl: avatarUrlFor(parent, signed),
      learners: learners.slice(0, LEARNERS_PER_FAMILY),
    };
  });

  return families.sort((a, b) => a.name.localeCompare(b.name));
}
