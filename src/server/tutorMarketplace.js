/**
 * Public tutor marketplace.
 *
 * Two rungs: verified means the paperwork is done, badged means verified and
 * paid the £5 fee. Tutors who did both come first, then the rest of the verified
 * tutors, so the raised top section always reads strongest first. Only a
 * badged tutor carries a badge string, so the badge always means something.
 */
import { listRegisteredTutors } from './profileDirectory.js';
import { verificationStatusMap } from './verificationStore.js';
import { createGuardianAdmin } from './guardianConsent.js';
import { sendApiJson } from './authenticatedRequest.js';
import { cachedValue } from './ttlCache.js';

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export const MARKETPLACE_CACHE_MS = 60_000;
export const MARKETPLACE_CACHE_CONTROL = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';

export function buildMarketplace(tutors = [], statuses = new Map()) {
  const cards = (Array.isArray(tutors) ? tutors : []).map((tutor) => {
    const status = statuses?.get?.(tutor.id) || null;
    const verified = status?.verified === true;
    const badged = verified && status?.badged === true;
    return {
      id: tutor.id,
      name: tutor.name || 'Tutor',
      bio: tutor.bio || '',
      teachingFocus: tutor.teachingFocus || '',
      teachingLanguage: tutor.teachingLanguage || '',
      avatarUrl: tutor.avatarUrl || null,
      verified,
      badged,
      badge: badged ? 'Blue tick' : '',
      statusLabel: badged ? 'Documents approved and fee paid' : verified ? 'Documents approved' : '',
      permission: {
        child: verified && status?.permission?.child === true,
        adult: verified && status?.permission?.adult === true,
      },
    };
  });

  const verifiedTutors = cards.filter((card) => card.verified)
    .sort((a, b) => (Number(b.badged) - Number(a.badged)) || byName(a, b));
  const otherTutors = cards.filter((card) => !card.verified).sort(byName);
  return {
    verified: verifiedTutors,
    tutors: otherTutors,
    total: cards.length,
    verifiedCount: verifiedTutors.length,
    badgedCount: verifiedTutors.filter((card) => card.badged).length,
  };
}

export default async function tutorMarketplaceHandler(req, res) {
  try {
    const payload = await cachedValue('marketplace:tutors', MARKETPLACE_CACHE_MS, async () => {
      const admin = createGuardianAdmin();
      const tutors = await listRegisteredTutors(admin, { limit: 120 });
      const statuses = await verificationStatusMap(
        admin,
        tutors.map((tutor) => tutor.id),
        { cacheMs: MARKETPLACE_CACHE_MS },
      );
      return buildMarketplace(tutors, statuses);
    });
    return sendApiJson(res, 200, { ...payload, generatedAt: new Date().toISOString() }, {
      cacheControl: MARKETPLACE_CACHE_CONTROL,
    });
  } catch (error) {
    console.error('[marketplace]', error?.message);
    return sendApiJson(res, 503, { error: 'The tutor marketplace is unavailable right now.' });
  }
}
