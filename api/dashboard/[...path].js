import educatorDashboardHandler from '../../src/server/dashboardEducator.js';
import parentDashboardHandler from '../../src/server/dashboardParent.js';
import childDashboardHandler from '../../src/server/dashboardChild.js';
import learningCreditsHandler from '../../src/server/learningCreditsHandler.js';
import lessonRoomHandler from '../../src/server/lessonRoom.js';
import zoomSessionHandler from '../../src/server/zoomSessionHandler.js';
import zoomControlHandler from '../../src/server/zoomControl.js';
import activityHandler from '../../src/server/activityHandler.js';
import safeguardingHandler from '../../src/server/safeguardingMonitor.js';
import zoomReadinessHandler from '../../src/server/zoomReadiness.js';
import tutorMarketplaceHandler from '../../src/server/tutorMarketplace.js';
import tutorVerificationHandler from '../../src/server/tutorVerification.js';
import { getApiRoutePath } from '../../src/server/apiRoutePath.js';
import { sendApiJson } from '../../src/server/authenticatedRequest.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

const handlers = {
  educator: educatorDashboardHandler,
  parent: parentDashboardHandler,
  child: childDashboardHandler,
  'lesson-room': lessonRoomHandler,
  zoom: zoomSessionHandler,
  'zoom-control': zoomControlHandler,
  activity: activityHandler,
  monitor: safeguardingHandler,
  'zoom-ready': zoomReadinessHandler,
};

function queryValue(req, key) {
  const value = req.query?.[key];
  if (Array.isArray(value)) return value[0] ?? '';
  if (typeof value === 'string') return value;
  return new URL(req.url || '/', 'https://idilewa.local').searchParams.get(key) ?? '';
}

/**
 * The Hobby plan allows 12 serverless functions per deployment and this
 * catch-all matches one segment only, so the public marketplace and
 * verification URLs are rewritten onto a single segment here.
 */
export function resolveRoute(req) {
  const route = getApiRoutePath(req, '/api/dashboard');
  if (route) return route;
  const pathname = new URL(req.url || '/', 'https://idilewa.local').pathname;
  if (pathname === '/api/marketplace/tutors') return 'marketplace';
  if (pathname.startsWith('/api/verification/')) return 'verification';
  if (pathname.startsWith('/api/credits/')) return 'credits';
  return '';
}

export const config = { maxDuration: 15 };

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST'],
    scope: 'dashboard',
    limit: 60,
    windowSeconds: 60,
    maxBodyBytes: 64 * 1024,
  });
  if (guard === undefined) return;

  const route = resolveRoute(req);
  if (route === 'marketplace') return tutorMarketplaceHandler(req, res);
  if (route === 'verification') return tutorVerificationHandler(req, res, queryValue(req, 'action'));
  if (route === 'credits') return learningCreditsHandler(req, res, queryValue(req, 'action'));

  const routeHandler = handlers[route];
  if (!routeHandler) return sendApiJson(res, 404, { error: 'Dashboard endpoint not found.' });
  return routeHandler(req, res);
}
