import familyTaskPushDispatchHandler from '../../src/server/familyTaskPush.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

export const config = { maxDuration: 15 };

const originalFamilyTaskDispatchHandler = familyTaskPushDispatchHandler;

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST'],
    scope: 'family-task-dispatch',
    limit: 30,
    windowSeconds: 60,
    maxBodyBytes: 64 * 1024,
  });
  if (guard === undefined) return;
  return originalFamilyTaskDispatchHandler(req, res);
}
