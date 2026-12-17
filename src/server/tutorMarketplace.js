/**
 * Public tutor marketplace.
 *
 * Verified tutors are returned first so the page can place them in the raised
 * top section. Only a verified tutor carries a badge string; every other card
 * comes back without one, so the badge always means something.
 */
import { listRegisteredTutors } from './profileDirectory.js';
import { verificationStatusMap } from './verificationStore.js';
import { createGuardianAdmin } from './guardianConsent.js';
import { sendApiJson } from './authenticatedRequest.js';

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export function buildMarketplace(tutors = [], statuses = new Map()) {
  const cards = (Array.isArray(tutors) ? tutors : []).map((tutor) => {
    const status = statuses?.get?.(tutor.id) || null;
    const verified = status?.verified === true;
    return {
      id: tutor.id,
      name: tutor.name || 'Tutor',
      bio: tutor.bio || '',
      teachingFocus: tutor.teachingFocus || '',
      teachingLanguage: tutor.teachingLanguage || '',
      avatarUrl: tutor.avatarUrl || null,
      verified,
      badge: verified ? 'Verified tutor' : '',
      permission: {
        child: verified && status?.permission?.child === true,
        adult: verified && status?.permission?.adult === true,
      },
    };
  });

  const verifiedTutors = cards.filter((card) => card.verified).sort(byName);
  const otherTutors = cards.filter((card) => !card.verified).sort(byName);
  return {
    verified: verifiedTutors,
    tutors: otherTutors,
    total: cards.length,
    verifiedCount: verifiedTutors.length,
  };
}

export default async function tutorMarketplaceHandler(req, res) {
  try {
    const admin = createGuardianAdmin();
    const tutors = await listRegisteredTutors(admin, { limit: 120 });
    const statuses = await verificationStatusMap(admin, tutors.map((tutor) => tutor.id));
    const payload = buildMarketplace(tutors, statuses);
    return sendApiJson(res, 200, { ...payload, generatedAt: new Date().toISOString() });
  } catch (error) {
    console.error('[marketplace]', error?.message);
    return sendApiJson(res, 503, { error: 'The tutor marketplace is unavailable right now.' });
  }
}
