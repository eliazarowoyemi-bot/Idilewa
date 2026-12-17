import lessonRecordingsHandler, { config as recordingsConfig } from '../src/server/lessonRecordings.js';
import { guardApiRequest } from '../src/server/requestGuard.js';

export const config = recordingsConfig;

const originalLessonRecordingsHandler = lessonRecordingsHandler;

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST', 'DELETE', 'PATCH'],
    scope: 'lesson-recordings',
    limit: 60,
    windowSeconds: 60,
    maxBodyBytes: 10 * 1024 * 1024,
  });
  if (guard === undefined) return;
  return originalLessonRecordingsHandler(req, res);
}
