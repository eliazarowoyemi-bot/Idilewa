import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getCurrentUser, saveProgress } from './supabaseClient.js';
import './mathematics-champions.css';

function completedCountFrom(value) {
  try {
    const state = JSON.parse(value);
    const completed = state?.done ?? state?.completed ?? state?.solved ?? state?.answered;
    return Array.isArray(completed) ? completed.length : null;
  } catch {
    return null;
  }
}

function MathematicsChampionsApp() {
  const frameRef = useRef(null);
  const lastSavedCount = useRef(-1);
  const [progressStatus, setProgressStatus] = useState('Sign in to sync completed questions to your learning progress.');

  function saveAccountProgress(completedQuestions) {
    if (!Number.isInteger(completedQuestions) || completedQuestions < 1 || completedQuestions > 5000
      || completedQuestions === lastSavedCount.current) return;
    const user = getCurrentUser();
    if (!user?.id || user.id === 'anonymous' || user.id.startsWith('usr_')) {
      setProgressStatus('Sign in to save your mathematics progress to your account.');
      return;
    }
    lastSavedCount.current = completedQuestions;
    void saveProgress({
      userId: user.id,
      lessonType: 'mathematics',
      lessonId: 'mathematics-champions',
      meta: { completedQuestions },
    }).then(() => {
      setProgressStatus('Your mathematics progress is saved to your account.');
    }).catch(() => {
      lastSavedCount.current = -1;
      setProgressStatus('Your game is still available, but progress could not sync. Try again after signing in.');
    });
  }

  function connectFrameStorage() {
    try {
      const frameWindow = frameRef.current?.contentWindow;
      const storagePrototype = frameWindow?.Storage?.prototype;
      if (!storagePrototype || storagePrototype.__idilewaMathBridge) return;
      const originalSetItem = storagePrototype.setItem;
      Object.defineProperty(storagePrototype, '__idilewaMathBridge', { value: true });
      storagePrototype.setItem = function setItemWithProgressBridge(key, value) {
        const result = originalSetItem.call(this, key, value);
        const completedQuestions = completedCountFrom(value);
        if (completedQuestions !== null) saveAccountProgress(completedQuestions);
        return result;
      };
    } catch {
      setProgressStatus('The game loaded, but account progress sync is unavailable in this browser.');
    }
  }

  return (
    <div className="math-champions-page">
      <header className="math-champions-header">
        <a className="math-champions-brand" href="/" aria-label="Ìdíléwa home">Ìdíléwa</a>
        <div className="math-champions-heading">
          <span>Learning studio</span>
          <strong>Mathematics Champions</strong>
        </div>
        <a className="math-champions-back" href="/parents.html#/parent-dashboard">Family dashboard</a>
      </header>
      <p className="math-champions-status" role="status" aria-live="polite">{progressStatus}</p>
      <iframe
        ref={frameRef}
        className="math-champions-frame"
        src="/math-champions-reference.html"
        onLoad={connectFrameStorage}
        title="Ìdíléwa Mathematics Champions learning game"
        allow="fullscreen"
      />
    </div>
  );
}

const rootElement = document.getElementById('math-champions-root');
if (rootElement) createRoot(rootElement).render(<MathematicsChampionsApp />);
