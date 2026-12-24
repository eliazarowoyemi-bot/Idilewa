import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLearnerAnalytics, mergeParentChildren } from '../src/server/dashboardData.js';

test('learner analytics aggregates only approved learner activity and omits submissions', () => {
  const result = buildLearnerAnalytics({
    learners: [
      { id: 'learner-1', name: 'Ayo', points: 45, streak: 3, created_at: '2026-10-18T08:00:00Z' },
      { id: 'learner-2', name: 'Tomi', points: 0, streak: 0, created_at: '2026-10-17T08:00:00Z' },
    ],
    progress: [
      { user_id: 'learner-1', lesson_type: 'voice', lesson_id: 'greetings', completed_at: '2026-10-18T09:00:00Z' },
      { user_id: 'learner-1', lesson_type: 'coding', lesson_id: 'sequence', completed_at: '2026-10-18T10:00:00Z' },
      { user_id: 'unlinked-learner', lesson_type: 'lesson', lesson_id: 'private', completed_at: '2026-10-18T11:00:00Z' },
    ],
    codeSubmissions: [
      { user_id: 'learner-1', created_at: '2026-10-18T10:00:00Z' },
      { user_id: 'learner-1', created_at: '2026-10-18T10:01:00Z' },
    ],
    voiceSubmissions: [
      { user_id: 'learner-1', audio_score: 80 },
      { user_id: 'learner-1', audio_score: 92 },
      { user_id: 'learner-2', audio_score: null },
    ],
    now: new Date('2026-10-18T12:00:00Z'),
  });

  assert.equal(result.length, 2);
  assert.deepEqual(result[0], {
    id: 'learner-1',
    name: 'Ayo',
    points: 45,
    streak: 3,
    joinedAt: '2026-10-18T08:00:00Z',
    completedLessons: 2,
    codingSessions: 2,
    voicePractices: 2,
    averageVoiceScore: 86,
    recentActivity: [
      { lessonType: 'voice', lessonId: 'greetings', completedAt: '2026-10-18T09:00:00Z' },
      { lessonType: 'coding', lessonId: 'sequence', completedAt: '2026-10-18T10:00:00Z' },
    ],
    weeklyActivity: [
      { date: '2026-10-12', completedLessons: 0 },
      { date: '2026-10-13', completedLessons: 0 },
      { date: '2026-10-14', completedLessons: 0 },
      { date: '2026-10-15', completedLessons: 0 },
      { date: '2026-10-16', completedLessons: 0 },
      { date: '2026-10-17', completedLessons: 0 },
      { date: '2026-10-18', completedLessons: 2 },
    ],
  });
  assert.equal(result[1].averageVoiceScore, null);
  assert.equal('email' in result[0], false);
  assert.equal('code' in result[0], false);
});

test('weekly learner activity counts only valid completions in the latest seven UTC days', () => {
  const [learner] = buildLearnerAnalytics({
    learners: [{ id: 'learner-1' }],
    progress: [
      { user_id: 'learner-1', completed_at: '2026-10-12T23:59:59Z' },
      { user_id: 'learner-1', completed_at: '2026-10-18T00:00:00Z' },
      { user_id: 'learner-1', completed_at: '2026-10-11T23:59:59Z' },
      { user_id: 'learner-1', completed_at: 'not-a-date' },
    ],
    codeSubmissions: [],
    voiceSubmissions: [],
    now: new Date('2026-10-18T12:00:00Z'),
  });

  assert.deepEqual(learner.weeklyActivity, [
    { date: '2026-10-12', completedLessons: 1 },
    { date: '2026-10-13', completedLessons: 0 },
    { date: '2026-10-14', completedLessons: 0 },
    { date: '2026-10-15', completedLessons: 0 },
    { date: '2026-10-16', completedLessons: 0 },
    { date: '2026-10-17', completedLessons: 0 },
    { date: '2026-10-18', completedLessons: 1 },
  ]);
});

test('a child created from the family dashboard appears once, with its learning data', () => {
  const merged = mergeParentChildren({
    learners: [
      {
        id: 'signin-1',
        name: 'Ayo',
        points: 42,
        streak: 4,
        joinedAt: '2026-12-01T09:00:00Z',
        completedLessons: 7,
        codingSessions: 2,
        voicePractices: 3,
        averageVoiceScore: 88,
        recentActivity: [],
        weeklyActivity: [{ date: '2026-12-15', completedLessons: 2 }],
      },
      {
        id: 'signin-2',
        name: 'Tomi',
        points: 5,
        streak: 1,
        joinedAt: '2026-11-01T09:00:00Z',
        completedLessons: 1,
        codingSessions: 0,
        voicePractices: 0,
        averageVoiceScore: null,
        recentActivity: [],
        weeklyActivity: [],
      },
    ],
    managedChildren: [
      {
        id: 'profile-1',
        name: 'Ayo Adeyemi',
        ageGroup: '9_12',
        preferredLanguages: ['yoruba'],
        learningInterests: ['stories'],
        profileStatus: 'active',
        managedProfile: true,
        points: 0,
        streak: 0,
        completedLessons: 0,
        codingSessions: 0,
        voicePractices: 0,
        averageVoiceScore: null,
      },
      {
        id: 'profile-3',
        name: 'Sade',
        ageGroup: '6_8',
        preferredLanguages: ['igbo'],
        learningInterests: [],
        profileStatus: 'active',
        managedProfile: true,
        points: 0,
        streak: 0,
        completedLessons: 0,
        codingSessions: 0,
        voicePractices: 0,
        averageVoiceScore: null,
      },
    ],
    childIdByLearner: new Map([['signin-1', 'profile-1']]),
  });

  assert.equal(merged.length, 3, 'each child is listed exactly once');
  assert.equal(merged.filter((child) => child.name === 'Ayo Adeyemi').length, 1, 'the guardian profile name wins over the alias');
  assert.deepEqual(
    merged.find((child) => child.id === 'profile-1'),
    {
      id: 'profile-1',
      name: 'Ayo Adeyemi',
      ageGroup: '9_12',
      preferredLanguages: ['yoruba'],
      learningInterests: ['stories'],
      profileStatus: 'active',
      managedProfile: true,
      learnerId: 'signin-1',
      points: 42,
      streak: 4,
      joinedAt: '2026-12-01T09:00:00Z',
      completedLessons: 7,
      codingSessions: 2,
      voicePractices: 3,
      averageVoiceScore: 88,
      recentActivity: [],
      weeklyActivity: [{ date: '2026-12-15', completedLessons: 2 }],
    },
  );
  assert.ok(merged.some((child) => child.id === 'signin-2'), 'a learner without a guardian profile still shows');
  assert.ok(merged.some((child) => child.id === 'profile-3'), 'a profile without a sign-in still shows');
});
