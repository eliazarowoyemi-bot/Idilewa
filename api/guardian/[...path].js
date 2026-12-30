import requestGuardianAccess from '../../src/server/guardianRequestHandler.js';
import verifyGuardianCode from '../../src/server/guardianVerifyHandler.js';
import approveGuardianRequest from '../../src/server/guardianApproveHandler.js';
import { registerChildHandler } from '../../src/server/childRegistration.js';
import childCodeHandler from '../../src/server/childCodeHandler.js';
import contactHandler from '../../src/server/contactHandler.js';
import emailTestHandler from '../../src/server/emailTestHandler.js';
import familyTasksHandler from '../../src/server/familyTasksHandler.js';
import broadcastHandler from '../../src/server/broadcastDispatch.js';
import guardianConnectionHandler from '../../src/server/guardianConnectionDecision.js';
import { sendGuardianJson } from '../../src/server/guardianConsent.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

const handlers = {
  request: requestGuardianAccess,
  verify: verifyGuardianCode,
  approve: approveGuardianRequest,
  children: registerChildHandler,
  'child-code': childCodeHandler,
  contact: contactHandler,
  'family-tasks': familyTasksHandler,
  broadcast: broadcastHandler,
  connection: guardianConnectionHandler,
  'email-test': emailTestHandler,
};

export const config = { maxDuration: 15 };

function getRoute(req) {
  const { pathname } = new URL(req.url || '/', 'https://idilewa.local');
  const prefix = '/api/guardian';
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return '';
  return pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '');
}

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST', 'DELETE'],
    scope: 'guardian',
    limit: 60,
    windowSeconds: 60,
    maxBodyBytes: 256 * 1024,
  });
  if (guard === undefined) return;
  const route = getRoute(req);
  const endpoint = typeof route === 'string' && Object.hasOwn(handlers, route)
    ? handlers[route]
    : null;

  if (!endpoint) {
    return sendGuardianJson(res, 404, { error: 'Guardian endpoint not found.' });
  }

  return endpoint(req, res);
}
