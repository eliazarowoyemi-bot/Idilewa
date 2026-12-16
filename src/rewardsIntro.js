import { supabase } from './supabaseClient.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const LEARNER_ROLES = new Set(['child', 'adult']);
const EMPTY_STATS = { xp: 0, lessons: 0, streak: 0 };

function injectStyles() {
  if (document.getElementById('rewards-intro-style')) return;
  const style = document.createElement('style');
  style.id = 'rewards-intro-style';
  style.textContent = `
    .rewards-modal { position: fixed; inset: 0; z-index: 99999; background: rgba(8, 8, 14, 0.96); color: #f5f5f5; display: none; flex-direction: column; align-items: center; justify-content: center; padding: 24px; font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif; overflow: hidden; }
    .rewards-modal.open { display: flex; }
    .rewards-stage { position: relative; width: min(92vw, 420px); min-height: 360px; display: grid; place-items: center; }
    .rewards-step { position: absolute; inset: 0; display: grid; place-items: center; opacity: 0; }
    .rewards-step.active { opacity: 1; }
    .rewards-dots { display: flex; gap: 8px; margin-bottom: 16px; }
    .rewards-dots button { width: 8px; height: 8px; border-radius: 50%; border: 0; background: #3a3a4a; cursor: pointer; padding: 0; }
    .rewards-dots button.active { background: #d4af37; width: 22px; border-radius: 4px; }
    .reward-card { width: 260px; height: 150px; border-radius: 18px; background: linear-gradient(135deg, #1b4332, #0f2318); border: 1px solid rgba(212,175,55,0.3); padding: 18px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
    .reward-card .stat { font-size: 28px; font-weight: 800; color: #d4af37; }
    .reward-card .label { font-size: 12px; color: #b8c4bb; text-transform: uppercase; letter-spacing: .12em; }
    .card-stack { position: relative; width: 260px; height: 160px; perspective: 900px; }
    .stack-card { position: absolute; inset: 0; border-radius: 18px; background: linear-gradient(135deg, #2563eb, #1d4ed8); border: 1px solid rgba(255,255,255,0.15); display: grid; place-items: center; font-weight: 800; color: #fff; font-size: 20px; box-shadow: 0 12px 30px rgba(0,0,0,0.4); }
    .icon-row { display: flex; gap: 14px; overflow: hidden; width: 100%; justify-content: center; flex-wrap: wrap; }
    .icon-chip { width: 46px; height: 46px; border-radius: 12px; background: #1a1a2a; border: 1px solid #2a2a3a; display: grid; place-items: center; font-size: 22px; }
    .rewards-cta { margin-top: 20px; background: linear-gradient(130deg, #d4af37, #b08968); color: #0a0a0f; font-weight: 800; border: 0; border-radius: 999px; padding: 14px 28px; cursor: pointer; }
    .rewards-close { position: absolute; top: 18px; right: 18px; background: transparent; border: 1px solid #3a3a4a; color: #aaa; border-radius: 999px; padding: 6px 12px; cursor: pointer; font-size: 12px; }
    .rewards-title { font-size: 20px; font-weight: 800; margin-bottom: 8px; color: #d4af37; }
    .rewards-sub { font-size: 13px; color: #9aa; text-align: center; margin-bottom: 16px; max-width: 320px; }
    .achievement-list { display: grid; gap: 8px; margin-top: 10px; }
    .achievement { display: flex; align-items: center; gap: 10px; background: #14141f; border: 1px solid #2a2a3a; border-radius: 12px; padding: 10px 14px; font-size: 13px; color: #e8e8ef; }
  `;
  document.head.appendChild(style);
}

const LANGS = ['Yorùbá', 'Igbo', 'Hausa', 'Kiswahili', 'Pidgin'];

/** Badges come from the learner's own numbers, never from an assumption. */
function earnedAchievements(stats) {
  const list = [];
  if (stats.lessons >= 1) list.push(['🎯', 'First lesson completed']);
  if (stats.lessons >= 5) list.push(['📚', 'Five lessons completed']);
  if (stats.lessons >= 10) list.push(['🏆', 'Ten lessons completed']);
  if (stats.streak >= 7) list.push(['🔥', 'Seven-day learning streak']);
  return list;
}

function buildModal() {
  injectStyles();
  const modal = document.createElement('div');
  modal.className = 'rewards-modal';
  modal.innerHTML = `
    <button class="rewards-close" type="button">Close</button>
    <div class="rewards-dots">
      <button data-step="0" class="active"></button>
      <button data-step="1"></button>
      <button data-step="2"></button>
    </div>
    <div class="rewards-stage">
      <div class="rewards-step active" data-step="0">
        <div>
          <div class="rewards-title">Your reward stats</div>
          <div class="rewards-sub">Your own progress, earned by completing lessons</div>
          <div class="reward-card">
            <div class="label">Total XP</div>
            <div class="stat" data-stat="xp" data-count="0">0</div>
            <div style="display:flex;gap:16px;margin-top:12px">
              <div><div class="label">Lessons</div><div class="stat" style="font-size:18px" data-stat="lessons" data-count="0">0</div></div>
              <div><div class="label">Streak</div><div class="stat" style="font-size:18px" data-stat="streak" data-count="0">0</div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="rewards-step" data-step="1">
        <div>
          <div class="rewards-title">Language cards</div>
          <div class="rewards-sub">Your learning tracks, stacked and ready</div>
          <div class="card-stack">
            ${LANGS.map((l, i) => `<div class="stack-card" data-i="${i}">${l}</div>`).join('')}
          </div>
        </div>
      </div>
      <div class="rewards-step" data-step="2">
        <div>
          <div class="rewards-title">Achievements</div>
          <div class="rewards-sub">Badges you have earned so far</div>
          <div class="achievement-list" data-achievements></div>
          <button class="rewards-cta" type="button">Continue to dashboard</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let current = 0;
  const steps = modal.querySelectorAll('.rewards-step');
  const dots = modal.querySelectorAll('.rewards-dots button');

  function paintStats() {
    modal.querySelectorAll('[data-stat]').forEach((el) => {
      el.textContent = String(parseInt(el.dataset.count, 10) || 0);
    });
  }

  function applyStats(stats) {
    const safe = stats || EMPTY_STATS;
    modal.querySelector('[data-stat="xp"]').dataset.count = String(Math.max(0, Number(safe.xp) || 0));
    modal.querySelector('[data-stat="lessons"]').dataset.count = String(Math.max(0, Number(safe.lessons) || 0));
    modal.querySelector('[data-stat="streak"]').dataset.count = String(Math.max(0, Number(safe.streak) || 0));
    paintStats();
    modal.querySelector('[data-achievements]').innerHTML = earnedAchievements(safe)
      .map(([icon, label]) => `<div class="achievement"><span aria-hidden="true">${icon}</span><span>${label}</span></div>`)
      .join('');
  }

  function showStep(n) {
    current = Math.max(0, Math.min(steps.length - 1, n));
    steps.forEach((s, i) => s.classList.toggle('active', i === current));
    dots.forEach((d, i) => d.classList.toggle('active', i === current));
    animateStep(current);
  }

  function animateStep(n) {
    if (reducedMotion || typeof window.gsap === 'undefined') return;
    const gsap = window.gsap;
    if (n === 0) {
      modal.querySelectorAll('[data-stat]').forEach((el) => {
        const target = parseInt(el.dataset.count, 10) || 0;
        const obj = { v: 0 };
        gsap.to(obj, { v: target, duration: 1.2, ease: 'power2.out', onUpdate: () => { el.textContent = Math.floor(obj.v); } });
      });
    } else if (n === 1) {
      const cards = modal.querySelectorAll('.stack-card');
      cards.forEach((c) => { gsap.set(c, { x: 0, y: 0, rotationY: 0, z: 0, opacity: 0, scale: 0.85 }); });
      cards.forEach((c, i) => {
        const spread = (i - (cards.length - 1) / 2) * 18;
        const lift = Math.abs(i - (cards.length - 1) / 2) * 6;
        gsap.to(c, { x: spread * 4, y: -lift * 2, rotationY: (i - 2) * 8, z: i * 10, opacity: 1, scale: 1, duration: 0.9, delay: i * 0.08, ease: 'elastic.out(1, 0.6)' });
      });
    } else if (n === 2) {
      const rows = modal.querySelectorAll('.achievement');
      gsap.set(rows, { opacity: 0, y: 20, x: -30 });
      gsap.to(rows, { opacity: 1, y: 0, x: 0, duration: 0.5, stagger: { each: 0.06, from: 'start' }, ease: 'power3.out' });
    }
  }

  function open(stats) {
    applyStats(stats);
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    showStep(0);
  }
  function close() {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }

  modal.querySelector('.rewards-close').addEventListener('click', close);
  modal.querySelector('.rewards-cta').addEventListener('click', close);
  dots.forEach((d) => d.addEventListener('click', () => showStep(parseInt(d.dataset.step, 10))));

  let startX = 0;
  modal.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
  modal.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 40) {
      if (dx < 0) showStep(current + 1); else showStep(current - 1);
    }
  });

  return { open, close, modal };
}

let instance = null;
function getInstance() {
  if (!instance) instance = buildModal();
  return instance;
}

/**
 * The reward card belongs to a learner who has finished a lesson. Anonymous
 * visitors, tutors, guardians and learners with nothing completed all get null
 * here, and null means the card is never shown.
 */
export async function fetchLearnerRewardStats() {
  if (!supabase) return null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData?.session?.user?.id;
    if (!userId) return null;

    const [profileResult, progressResult] = await Promise.all([
      supabase.from('profiles').select('role,points,streak').eq('id', userId).maybeSingle(),
      supabase.from('progress').select('lesson_id').eq('user_id', userId).limit(500),
    ]);
    if (profileResult.error || progressResult.error || !profileResult.data) return null;

    const role = String(profileResult.data.role || '').toLowerCase();
    if (!LEARNER_ROLES.has(role)) return null;

    const lessons = new Set((progressResult.data || []).map((row) => row.lesson_id).filter(Boolean)).size;
    if (lessons < 1) return null;

    return {
      xp: Math.max(0, Number(profileResult.data.points) || 0),
      lessons,
      streak: Math.max(0, Number(profileResult.data.streak) || 0),
    };
  } catch (_) {
    return null;
  }
}

function ensureGsap() {
  return new Promise((resolve) => {
    if (window.gsap) return resolve();
    import('gsap').then((m) => { window.gsap = m.gsap || m.default; resolve(); }).catch(() => resolve());
  });
}

async function autoOpen() {
  if (sessionStorage.getItem('rewardsIntroShown')) return;
  const stats = await fetchLearnerRewardStats();
  if (!stats) return;
  sessionStorage.setItem('rewardsIntroShown', '1');
  await ensureGsap();
  getInstance().open(stats);
}

function boot() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { void autoOpen(); }, { once: true });
  } else {
    void autoOpen();
  }
}
boot();

window.openRewardsIntro = async () => {
  const stats = (await fetchLearnerRewardStats()) || EMPTY_STATS;
  getInstance().open(stats);
};
