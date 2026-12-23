import { sendApiJson } from './authenticatedRequest.js';
import {
  CREDIT_COSTS,
  creditChildId,
  creditExhaustedBody,
  readLearningCredits,
  spendLearningCredits,
} from './learningCredits.js';

function readBody(req) {
  const body = req?.body;
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof body === 'object' ? body : {};
}

/**
 * The action is read from the rewrite (`?action=status`) or from the public
 * path, so `/api/credits/status` and `/api/dashboard/credits?action=status`
 * both land here. The deployment has a twelve-function budget, which is why
 * this lives on the dashboard function rather than its own file.
 */
export function creditActionFor(req, action = '') {
  if (typeof action === 'string' && action.trim()) return action.trim();
  const pathname = new URL(req.url || '/', 'https://idilewa.local').pathname;
  const prefix = '/api/credits/';
  return pathname.startsWith(prefix) ? pathname.slice(prefix.length).replace(/\/+$/, '') : '';
}

/**
 * The learner's daily credits. `status` powers the meter, and `spend` is how the
 * game centre and the development centre pay for an activity that never reaches
 * the server otherwise.
 */
export default async function learningCreditsHandler(req, res, action = '', {
  resolveChild = creditChildId,
  readStatus = readLearningCredits,
  spend = spendLearningCredits,
} = {}) {
  const route = creditActionFor(req, action);

  if (route === 'status') {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendApiJson(res, 405, { error: 'Method not allowed.' });
    }
    const childId = await resolveChild(req);
    if (!childId) return sendApiJson(res, 200, { applies: false });
    const status = await readStatus(childId);
    if (!status) return sendApiJson(res, 200, { applies: false });
    return sendApiJson(res, 200, { applies: true, ...status });
  }

  if (route === 'spend') {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendApiJson(res, 405, { error: 'Method not allowed.' });
    }
    const body = readBody(req);
    const feature = typeof body.feature === 'string' ? body.feature.trim() : '';
    if (!Object.hasOwn(CREDIT_COSTS, feature)) {
      return sendApiJson(res, 400, { error: 'Choose a learning feature to spend credits on.' });
    }

    const childId = await resolveChild(req);
    // Guardians and tutors browse these pages too; credits belong to learners.
    if (!childId) return sendApiJson(res, 200, { applies: false, exhausted: false });

    const result = await spend(childId, feature);
    if (!result) return sendApiJson(res, 200, { applies: false, exhausted: false });
    if (result.exhausted) {
      return sendApiJson(res, 402, { applies: true, ...creditExhaustedBody(result) });
    }
    return sendApiJson(res, 200, { applies: true, exhausted: false, spent: result.cost, ...result.status });
  }

  return sendApiJson(res, 404, { error: 'Credit endpoint not found.' });
}
