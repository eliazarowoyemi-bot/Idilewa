import educatorDashboardHandler from '../../src/server/dashboardEducator.js';
import parentDashboardHandler from '../../src/server/dashboardParent.js';
import childDashboardHandler from '../../src/server/dashboardChild.js';
import lessonRoomHandler from '../../src/server/lessonRoom.js';
import { getApiRoutePath } from '../../src/server/apiRoutePath.js';
import { sendApiJson } from '../../src/server/authenticatedRequest.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

const handlers = {
  educator: educatorDashboardHandler,
  parent: parentDashboardHandler,
  child: childDashboardHandler,
  'lesson-room': lessonRoomHandler,
};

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
  const routeHandler = handlers[getApiRoutePath(req, '/api/dashboard')];
  if (!routeHandler) return sendApiJson(res, 404, { error: 'Dashboard endpoint not found.' });
  return routeHandler(req, res);
}
