import conversationHandler from '../../src/server/aiConversationHandler.js';
import knowledgeHandler from '../../src/server/aiKnowledgeHandler.js';
import { getApiRoutePath } from '../../src/server/apiRoutePath.js';
import { sendApiJson } from '../../src/server/authenticatedRequest.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

const handlers = {
  conversation: conversationHandler,
  knowledge: knowledgeHandler,
};

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST'],
    scope: 'ai',
    limit: 30,
    windowSeconds: 60,
    maxBodyBytes: 64 * 1024,
    skipRateLimit: true,
  });
  if (guard === undefined) return;
  const routeHandler = handlers[getApiRoutePath(req, '/api/ai')];
  if (!routeHandler) return sendApiJson(res, 404, { error: 'AI endpoint not found.' });
  return routeHandler(req, res);
}
