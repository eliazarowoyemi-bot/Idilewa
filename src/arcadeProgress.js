import {
  getCurrentUser,
  isSupabaseConfigured,
  restoreAuthSession,
  saveProgress,
} from './supabaseClient.js';
import { verifyGameCompletionMessage } from './gameCompletion.js';

const progressStatus = document.getElementById('progressStatus');
const gameFrame = document.getElementById('gameFrame')
  || document.getElementById('arcade-merged-frame');

if (!progressStatus) throw new Error('The Arcade Progress Status Element Is Missing.');
if (!gameFrame) throw new Error('The Arcade Game Frame Is Missing.');

let sessionReady = Promise.resolve(true);
if (isSupabaseConfigured) {
  progressStatus.textContent = 'Checking Your Saved Sign-In…';
  sessionReady = restoreAuthSession().then(
    () => true,
    (error) => {
      console.error('The Arcade Could Not Restore The Saved Sign-In.', error);
      progressStatus.textContent = 'Your Sign-In Could Not Be Checked. Reload The Page Or Sign In Again Before Saving Account Progress.';
      return false;
    },
  );
}

window.addEventListener('message', async (event) => {
  const completion = verifyGameCompletionMessage(event, gameFrame, window.location.origin);
  if (!completion || !(await sessionReady)) return;

  try {
    const user = isSupabaseConfigured ? getCurrentUser() : null;
    progressStatus.textContent = 'Saving Completed Game Progress…';
    await saveProgress({
      userId: user?.id || null,
      lessonType: 'coding',
      lessonId: `kids-arcade-${completion.game}`,
      meta: {
        outcome: completion.outcome,
        score: completion.score,
        difficulty: completion.difficulty,
        language: completion.language,
      },
    });
    progressStatus.textContent = user?.id
      ? 'Game Progress Saved To Your Idilewa Account.'
      : 'Game Progress Saved On This Device. Sign In To Sync It Across Devices.';
  } catch (error) {
    console.error('Arcade Game Progress Could Not Be Saved.', error);
    progressStatus.textContent = 'Your Game Was Completed, But Progress Could Not Be Saved. Check Your Connection Or Browser Storage, Then Try Again.';
  }
});
