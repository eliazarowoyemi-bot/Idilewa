import { signOut, supabase, isSupabaseConfigured } from './supabaseClient.js';
import './familyTasks.css';

const main = document.getElementById('familyTaskMain');
const navigation = document.getElementById('familyTaskNavigation');
const roleLabel = document.getElementById('familyTaskRole');
const signOutButton = document.querySelector('[data-action="sign-out"]');
const notificationButton = document.querySelector('[data-action="notifications"]');
const unreadCount = document.querySelector('.ft-unread-count');
const networkStatus = document.getElementById('familyTaskNetworkStatus');
const offlineCacheName = 'idilewa-family-task-snapshots';
let realtimeChannel = null;
let realtimeUserId = '';
let realtimeRefreshTimer = 0;
let audioContext = null;
const state = {
  data: null,
  view: 'tasks',
  filter: 'all',
  editTaskId: '',
  revisingId: '',
  message: '',
  messageIsError: false,
  authRequired: false,
  planRequired: false,
  loading: true,
  offline: false,
  pushEnabled: false,
  offlineSavedAt: 0,
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character]);

function formatDate(value) {
  if (!value) return 'No Due Date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No Due Date' : date.toLocaleString();
}

function taskStatus(task) {
  if (task.status === 'assigned' && task.due_at && new Date(task.due_at) < new Date()) return 'Overdue';
  return {
    assigned: 'Assigned',
    in_progress: 'In Progress',
    submitted: 'Awaiting Approval',
    completed: 'Completed',
  }[task.status] || 'Assigned';
}

function trackedMinutes(task) {
  const elapsed = task.started_at
    ? Math.max(0, Math.floor((Date.now() - new Date(task.started_at).getTime()) / 60_000))
    : 0;
  return (Number(task.minutes_tracked) || 0) + elapsed;
}

function setMessage(message, isError = false) {
  state.message = message;
  state.messageIsError = isError;
}

function openOfflineDatabase() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('Offline Storage Is Unavailable.'));
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(offlineCacheName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('snapshots')) {
        request.result.createObjectStore('snapshots', { keyPath: 'userId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Offline Storage Could Not Be Opened.'));
  });
}

function cachedSnapshotData(data) {
  return {
    userId: data.userId,
    role: data.role,
    children: data.children,
    points: data.points,
    tasks: data.tasks,
    alarms: data.alarms,
    rewards: data.rewards,
    notifications: data.notifications,
    settings: data.settings,
    availableRewards: data.availableRewards,
    pushPublicKey: data.pushPublicKey,
  };
}

async function saveOfflineSnapshot(data) {
  if (!data.userId || !('indexedDB' in window)) return;
  let database;
  try {
    database = await openOfflineDatabase();
    const transaction = database.transaction('snapshots', 'readwrite');
    transaction.objectStore('snapshots').put({
      userId: data.userId,
      savedAt: Date.now(),
      data: cachedSnapshotData(data),
    });
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Offline Snapshot Could Not Be Saved.'));
      transaction.onabort = () => reject(transaction.error || new Error('Offline Snapshot Could Not Be Saved.'));
    });
  } catch (error) {
    console.warn('[Family-Tasks] Offline Snapshot Could Not Be Saved.', error);
  } finally {
    database?.close();
  }
}

async function readOfflineSnapshot(userId) {
  if (!userId || !('indexedDB' in window)) return null;
  const database = await openOfflineDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction('snapshots', 'readonly')
        .objectStore('snapshots')
        .get(userId);
      request.onsuccess = () => {
        const snapshot = request.result;
        resolve(snapshot && Date.now() - snapshot.savedAt < 30 * 24 * 60 * 60_000
          ? snapshot
          : null);
      };
      request.onerror = () => reject(request.error || new Error('Offline Snapshot Could Not Be Read.'));
    });
  } finally {
    database.close();
  }
}

async function clearOfflineSnapshot(userId) {
  if (!userId || !('indexedDB' in window)) return;
  const database = await openOfflineDatabase();
  try {
    const transaction = database.transaction('snapshots', 'readwrite');
    transaction.objectStore('snapshots').delete(userId);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Offline Data Could Not Be Cleared.'));
      transaction.onabort = () => reject(transaction.error || new Error('Offline Data Could Not Be Cleared.'));
    });
  } finally {
    database.close();
  }
}

async function registerTaskServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return null;
  return navigator.serviceWorker.register('/family-tasks-sw.js', { scope: '/' });
}

function dateTimeLocal(value) {
  const date = value ? new Date(value) : new Date(Date.now() + 60 * 60_000);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

async function unlockAlarmAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return false;
  audioContext ||= new AudioContextClass();
  if (audioContext.state === 'suspended') await audioContext.resume();
  return audioContext.state === 'running';
}

function playAlarmTone(sound) {
  if (!audioContext || audioContext.state !== 'running' || document.hidden || sound === 'none') return;
  const frequencies = sound === 'soft' ? [523.25] : sound === 'bright' ? [784, 988] : [659.25, 784];
  const startAt = audioContext.currentTime;
  frequencies.forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const begin = startAt + index * 0.18;
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, begin);
    gain.gain.exponentialRampToValueAtTime(0.12, begin + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, begin + 0.16);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(begin);
    oscillator.stop(begin + 0.17);
  });
}

async function requestApi(method = 'GET', body) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Account Storage Is Not Configured. Please Contact Idilewa Support.');
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error('Your Sign-In Session Could Not Be Checked. Refresh And Try Again.');
  const token = sessionData.session?.access_token;
  if (!token) {
    const error = new Error('Sign In To Open Family Tasks.');
    error.authRequired = true;
    throw error;
  }

  const response = await fetch('/api/guardian/family-tasks', {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The Family Task Service Returned An Invalid Response.', { cause: error });
  }
  if (!response.ok) {
    const apiError = new Error(typeof result.error === 'string'
      ? result.error
      : 'The Family Task Request Could Not Be Completed.');
    apiError.authRequired = response.status === 401;
    apiError.planRequired = response.status === 403;
    throw apiError;
  }
  return result;
}

function connectRealtime(userId) {
  if (!supabase || !userId || realtimeUserId === userId) return;
  if (realtimeChannel) void supabase.removeChannel(realtimeChannel);
  realtimeUserId = userId;
  realtimeChannel = supabase.channel(`family-task-notifications:${userId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'family_task_notifications',
      filter: `recipient_id=eq.${userId}`,
    }, () => {
      window.clearTimeout(realtimeRefreshTimer);
      realtimeRefreshTimer = window.setTimeout(() => {
        if (!document.hidden && !state.offline) void refresh({ keepMessage: true, quiet: true });
      }, 350);
    })
    .subscribe();
}

async function updatePushSubscriptionState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)
    || !('Notification' in window) || Notification.permission !== 'granted') {
    state.pushEnabled = false;
    return;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration('/')
      || await registerTaskServiceWorker();
    const subscription = await registration?.pushManager.getSubscription();
    state.pushEnabled = Boolean(subscription);
  } catch (error) {
    state.pushEnabled = false;
    console.warn('[Family-Tasks] Device Notification Status Could Not Be Checked.', error);
  }
}

async function processIncomingNotificationAction() {
  const url = new URL(window.location.href);
  const notificationId = url.searchParams.get('notification');
  const action = url.searchParams.get('notificationAction');
  if (!notificationId || !['snooze', 'dismiss', 'read'].includes(action)) return false;
  url.searchParams.delete('notification');
  url.searchParams.delete('notificationAction');
  window.history.replaceState(null, '', url);
  if (action === 'snooze') {
    const result = await requestApi('POST', { type: 'snooze-notification', notificationId });
    setMessage(result.message || 'Reminder Snoozed For 10 Minutes.');
  } else {
    const result = await requestApi('PATCH', { action: 'read-notification', notificationId });
    setMessage(result.message || 'Notification Marked As Read.');
  }
  return true;
}

function decodeApplicationServerKey(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Uint8Array.from(window.atob(padded), (character) => character.charCodeAt(0));
}

async function enableDeviceNotifications() {
  if (state.offline) throw new Error('Reconnect To Enable Notifications On This Device.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Background Notifications Are Not Supported By This Browser.');
  }
  if (!state.data?.pushPublicKey) {
    throw new Error('Background Notifications Are Not Configured Yet. Please Try Again Later.');
  }
  await unlockAlarmAudio();
  const registration = await registerTaskServiceWorker();
  const permission = Notification.permission === 'default'
    ? await Notification.requestPermission()
    : Notification.permission;
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications Are Blocked. Allow Them In This Site’s Browser Settings.'
      : 'Allow Notifications To Receive Reminders On This Device.');
  }
  const subscription = await registration.pushManager.getSubscription()
    || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeApplicationServerKey(state.data.pushPublicKey),
    });
  await requestApi('POST', {
    type: 'push-subscription',
    subscription: subscription.toJSON(),
  });
  state.pushEnabled = true;
}

async function disableDeviceNotifications() {
  if (state.offline) throw new Error('Reconnect Before Removing This Device’s Notification Subscription.');
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) {
    state.pushEnabled = false;
    return;
  }
  await requestApi('POST', {
    type: 'push-unsubscribe',
    endpoint: subscription.endpoint,
  });
  const unsubscribed = await subscription.unsubscribe();
  if (!unsubscribed) throw new Error('This Device Notification Subscription Could Not Be Removed.');
  state.pushEnabled = false;
}

function noticeMarkup() {
  if (!state.message) return '';
  return `<p class="ft-notice${state.messageIsError ? ' is-error' : ''}" role="${state.messageIsError ? 'alert' : 'status'}">${escapeHtml(state.message)}</p>`;
}

function renderNavigation() {
  const isAuthenticated = Boolean(state.data);
  navigation.hidden = !isAuthenticated;
  signOutButton.hidden = !isAuthenticated;
  notificationButton.hidden = !isAuthenticated;
  if (!isAuthenticated) return;

  const links = [['tasks', 'Tasks'], ['reminders', 'Reminders'], ['notifications', 'Notifications']];
  if (state.data?.role === 'parent' || state.data?.role === 'adult') links.push(['create', 'Create Task']);
  if (state.data?.role !== 'adult') links.push(['rewards', 'Rewards']);
  navigation.innerHTML = links.map(([view, label]) => `
    <button class="ft-nav-button" type="button" data-view="${view}" ${state.view === view ? 'aria-current="page"' : ''}>
      ${label}
    </button>`).join('');
  const unread = (state.data.notifications || []).filter((item) => !item.read_at).length;
  unreadCount.textContent = unread ? String(Math.min(unread, 99)) : '';
  notificationButton.setAttribute('aria-label', unread
    ? `Open notifications, ${unread} unread`
    : 'Open Notifications');
}

function pageHeading(title, description, action = '') {
  return `<header class="ft-page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</header>`;
}

function emptyState(title, description) {
  return `<div class="ft-empty"><strong>${escapeHtml(title)}</strong>${escapeHtml(description)}</div>`;
}

function taskActions(task) {
  const role = state.data.role;
  const buttons = [];
  if (role === 'parent' && task.status === 'submitted') {
    buttons.push(`<button class="ft-button" type="button" data-action="approve" data-id="${escapeHtml(task.id)}">Approve and award ${Number(task.points) || 0} Points</button>`);
    buttons.push(`<button class="ft-button ft-button-quiet" type="button" data-action="revise" data-id="${escapeHtml(task.id)}">Request changes</button>`);
  } else if (role === 'parent' && task.status === 'assigned') {
    buttons.push(`<button class="ft-button ft-button-quiet" type="button" data-action="edit" data-id="${escapeHtml(task.id)}">Edit</button>`);
    buttons.push(`<button class="ft-button ft-button-danger" type="button" data-action="delete" data-id="${escapeHtml(task.id)}">Delete</button>`);
  } else if (role === 'child' && ['assigned', 'in_progress'].includes(task.status)) {
    if (task.status === 'assigned' || !task.started_at) {
      buttons.push(`<button class="ft-button ft-button-quiet" type="button" data-action="start" data-id="${escapeHtml(task.id)}">${task.status === 'assigned' ? 'Start task' : 'Resume timer'}</button>`);
    } else {
      buttons.push(`<button class="ft-button ft-button-quiet" type="button" data-action="pause" data-id="${escapeHtml(task.id)}">Pause timer</button>`);
    }
    buttons.push(`<button class="ft-button" type="button" data-action="submit" data-id="${escapeHtml(task.id)}">Mark finished</button>`);
  } else if (role === 'adult' && ['assigned', 'in_progress'].includes(task.status)) {
    if (task.status === 'assigned') {
      buttons.push(`<button class="ft-button ft-button-quiet" type="button" data-action="start" data-id="${escapeHtml(task.id)}">Start task</button>`);
    }
    buttons.push(`<button class="ft-button" type="button" data-action="complete" data-id="${escapeHtml(task.id)}">Mark complete</button>`);
  }
  if (state.revisingId === task.id) {
    buttons.push(`<form class="ft-revision-form" data-form="revision" data-id="${escapeHtml(task.id)}">
      <label class="ft-field">Feedback For The Learner<textarea name="feedback" maxlength="500" required placeholder="What should they review?"></textarea></label>
      <div class="ft-actions"><button class="ft-button" type="submit">Send Feedback</button><button class="ft-button ft-button-quiet" type="button" data-action="cancel-revision">Cancel</button></div>
    </form>`);
  }
  return buttons.length ? `<div class="ft-actions">${buttons.join('')}</div>` : '';
}

function renderTask(task) {
  const status = taskStatus(task);
  const statusClass = task.status === 'submitted' ? 'is-submitted' : task.status === 'completed' ? 'is-completed' : '';
  const description = task.description
    ? `<p>${escapeHtml(task.description)}</p>`
    : '';
  const owner = state.data.role === 'parent' ? `<span>For ${escapeHtml(task.child_name)}</span> · ` : '';
  const due = task.due_at ? ` · Due ${escapeHtml(formatDate(task.due_at))}` : '';
  const repeat = task.repeat_rule && task.repeat_rule !== 'None' ? ` · ${escapeHtml(task.repeat_rule)}` : '';
  const feedback = task.feedback ? `<p class="ft-task-feedback"><strong>Feedback:</strong> ${escapeHtml(task.feedback)}</p>` : '';
  const alarm = (state.data.alarms || []).find((item) => item.task_id === task.id);
  const alarmForm = renderAlarmForm(task, alarm);
  return `<article class="ft-task">
    <div class="ft-task-heading"><h3>${escapeHtml(task.title)}</h3><span class="ft-task-status ${statusClass}">${status}</span></div>
    ${description}
    <p class="ft-task-details">${owner}${escapeHtml(task.language)} · ${trackedMinutes(task)} min tracked · ${Number(task.points) || 0} points${repeat}${due}</p>
    ${feedback}
    ${taskActions(task)}
    ${alarmForm}
  </article>`;
}

function renderAlarmForm(task, alarm) {
  const enabled = alarm?.enabled === true;
  const taskDueAt = task.due_at && new Date(task.due_at).getTime() > Date.now() ? task.due_at : '';
  const repeatOptions = [
    ['none', 'Does Not Repeat'],
    ['daily', 'Every Day'],
    ['weekdays', 'Weekdays'],
    ['weekends', 'Weekends'],
    ['weekly', 'Every Week'],
  ].map(([value, label]) => `<option value="${value}" ${alarm?.repeat_rule === value || (!alarm && value === 'none') ? 'selected' : ''}>${label}</option>`).join('');
  const advanceOptions = [0, 5, 10, 15, 30, 60]
    .map((minutes) => `<option value="${minutes}" ${Number(alarm?.advance_minutes || 0) === minutes ? 'selected' : ''}>${minutes ? `${minutes} minutes before` : 'At the scheduled time'}</option>`)
    .join('');
  const soundOptions = [
    ['chime', 'Chime'],
    ['soft', 'Soft'],
    ['bright', 'Bright'],
    ['none', 'Silent'],
  ].map(([value, label]) => `<option value="${value}" ${alarm?.sound === value || (!alarm && value === 'chime') ? 'selected' : ''}>${label}</option>`).join('');
  const title = enabled ? `Reminder set · ${escapeHtml(formatDate(alarm.alarm_at))}` : 'Set A Reminder';
  return `<details class="ft-alarm-details" ${state.view === 'reminders' ? 'open' : ''}>
    <summary>${title}</summary>
    <form class="ft-form ft-alarm-form" data-form="alarm" data-id="${escapeHtml(task.id)}">
      <div class="ft-fields">
        <label class="ft-field">Date and time<input name="alarmAt" type="datetime-local" min="${escapeHtml(dateTimeLocal(new Date(Date.now() + 60_000)))}" value="${escapeHtml(dateTimeLocal(alarm?.enabled ? alarm.alarm_at : taskDueAt))}" required /></label>
        <label class="ft-field">Repeat<select name="repeatRule">${repeatOptions}</select></label>
        <label class="ft-field">Remind Me<select name="advanceMinutes">${advanceOptions}</select></label>
        <label class="ft-field">Sound<select name="sound">${soundOptions}</select></label>
      </div>
      ${state.data.role !== 'adult' ? `<label class="ft-checkbox"><input type="checkbox" name="notifyParent" ${alarm?.notify_parent ? 'checked' : ''} /> Also send this reminder to the parent</label>` : ''}
      <p class="ft-helper">Turn on device notifications in Notifications for closed-tab reminders. Custom tones play while this page is open; closed-tab alerts use your device’s notification sound.</p>
      <div class="ft-actions"><button class="ft-button" type="submit">${enabled ? 'Update reminder' : 'Save reminder'}</button>
      ${enabled ? `<button class="ft-button ft-button-quiet" type="button" data-action="disable-alarm" data-id="${escapeHtml(task.id)}">Turn off</button>` : ''}</div>
    </form>
  </details>`;
}

function filteredTasks() {
  const tasks = state.data.tasks || [];
  if (state.filter === 'all') return tasks;
  if (state.filter === 'open') return tasks.filter((task) => ['assigned', 'in_progress'].includes(task.status));
  return tasks.filter((task) => task.status === state.filter);
}

function renderTaskPage() {
  const role = state.data.role;
  const title = role === 'parent' ? 'Keep Family Routines Moving.' : role === 'adult' ? 'Make Room For Your Own Goals.' : 'Small Steps Add Up.';
  const description = role === 'parent'
    ? 'Create A Task, Follow Submissions, And Approve Points Only When You Are Ready.'
    : role === 'adult'
      ? 'Keep Personal Learning Tasks Together And Track The Time You Spend.'
      : 'Work Through Your Tasks At Your Own Pace. Points Arrive After Your Parent Approves Completed Work.';
  const pending = state.data.tasks.filter((task) => task.status === 'submitted').length;
  const statusText = role === 'parent'
    ? `${state.data.children.length} linked learner${state.data.children.length === 1 ? '' : 's'} · ${pending} task${pending === 1 ? '' : 's'} awaiting your review`
    : `${state.data.tasks.length} task${state.data.tasks.length === 1 ? '' : 's'} in your family space`;
  const filters = [
    ['all', 'All Tasks'],
    ['open', 'In Progress'],
    ['submitted', 'Awaiting Approval'],
    ['completed', 'Completed'],
  ].map(([filter, label]) => `<button class="ft-filter" type="button" data-filter="${filter}" aria-pressed="${state.filter === filter}">${label}</button>`).join('');
  const tasks = filteredTasks();
  const taskContent = tasks.length ? tasks.map(renderTask).join('') : emptyState(
    state.data.tasks.length ? 'No Tasks In This View' : 'No Tasks Yet',
    role === 'parent' ? 'Create The First Task For A Linked Learner.' : 'Your Parent Or Guardian Can Add A Task For You Here.',
  );
  const childrenMarkup = role === 'parent'
    ? `<section class="ft-section"><h2>Linked Learners</h2>${state.data.children.length
      ? state.data.children.map((child) => `<div class="ft-child-row"><span><strong>${escapeHtml(child.name)}</strong><small>Family points</small></span><strong>${Number(child.points) || 0}</strong></div>`).join('')
      : emptyState('No linked learners yet', 'Complete family approval in the parent portal before assigning tasks.')}</section>`
    : `<section class="ft-section"><h2>Your Points</h2><p><strong>${Number(state.data.points) || 0}</strong> Points Are Available. Points For A Task Are Added Only After Parent Approval.</p></section>`;
  const aside = role === 'parent'
    ? `${childrenMarkup}<section class="ft-section"><h2>Family Approvals</h2><p>Submitted tasks appear here for your review. Approving a task awards its points once; requesting changes returns it to the learner’s task list.</p></section>`
    : `${childrenMarkup}<section class="ft-section"><h2>Need Help?</h2><p>Ask Your Parent Or Guardian If A Task Needs To Change. Only Your Approved Family Account Can See These Tasks.</p></section>`;
  return `${noticeMarkup()}${pageHeading(title, description, role !== 'child' ? '<button class="ft-button" type="button" data-view="create">Create a task</button>' : '')}
    <div class="ft-layout-grid"><section class="ft-section"><p class="ft-summary">${escapeHtml(statusText)}</p>
      <div class="ft-filter-row" aria-label="Filter Family Tasks">${filters}</div>
      <div class="ft-task-list">${taskContent}</div>
    </section><aside>${aside}</aside></div>`;
}

function taskFormMarkup(task = null) {
  const role = state.data.role;
  const editing = Boolean(task);
  const children = state.data.children || [];
  const assignedChildId = editing ? task.child_id : children[0]?.id || '';
  const childSelector = role === 'parent'
    ? `<label class="ft-field">Assign To<select name="childId" required>${children.map((child) => `<option value="${escapeHtml(child.id)}" ${child.id === assignedChildId ? 'selected' : ''}>${escapeHtml(child.name)}</option>`).join('')}</select></label>`
    : '';
  const dueAt = task?.due_at ? dateTimeLocal(task.due_at) : '';
  return `${noticeMarkup()}${pageHeading(editing ? 'Update this task.' : 'Create a family task.', 'Give the task a clear name, a language, and a point value. Child tasks always require parent approval.')}
    ${role === 'parent' && !children.length ? `<section class="ft-section">${emptyState('Family approval is needed first', 'Link a learner in the parent portal before creating tasks.')}<p><a class="ft-button" href="/parents.html#/parent-children">Open family portal</a></p></section>` : `
    <section class="ft-section"><form class="ft-form" data-form="task">
      <input type="hidden" name="taskId" value="${escapeHtml(task?.id || '')}" />
      <div class="ft-fields">
        <label class="ft-field ft-field-full">Task title<input name="title" maxlength="120" required value="${escapeHtml(task?.title || '')}" placeholder="Read a story together" /></label>
        ${childSelector}
        <label class="ft-field">Language<select name="language" required>${['Yorùbá', 'Igbo', 'Hausa', 'Kiswahili', 'Nigerian Pidgin', 'English'].map((language) => `<option ${task?.language === language || (!task && language === 'Yorùbá') ? 'selected' : ''}>${language}</option>`).join('')}</select></label>
        <label class="ft-field">Reward points<input name="points" type="number" min="0" max="500" required value="${Number(task?.points ?? 20)}" /></label>
        <label class="ft-field">Due date and time<input name="dueAt" type="datetime-local" value="${escapeHtml(dueAt)}" /></label>
        <label class="ft-field">Repeat<select name="repeat">${['None', 'Daily', 'Weekly'].map((repeat) => `<option ${task?.repeat_rule === repeat || (!task && repeat === 'None') ? 'selected' : ''}>${repeat}</option>`).join('')}</select></label>
        <label class="ft-field ft-field-full">Task details (optional)<textarea name="description" maxlength="500" placeholder="Add a short, helpful note.">${escapeHtml(task?.description || '')}</textarea></label>
      </div>
      <p class="ft-helper">Repeat schedules are saved as a preference; they do not automatically create future tasks. No screen-time limit is changed by a reward.</p>
      <div class="ft-actions"><button class="ft-button" type="submit">${editing ? 'Save changes' : 'Save task'}</button><button class="ft-button ft-button-quiet" type="button" data-view="tasks">Cancel</button></div>
    </form></section>`}`;
}

function renderRewardsPage() {
  const role = state.data.role;
  if (role === 'parent') {
    const settings = state.data.settings || { points_per_minute: 5, daily_limit: 30 };
    const requests = state.data.rewards || [];
    return `${noticeMarkup()}${pageHeading('Rewards stay in your hands.', 'Review requests and set the family’s daily extra-time allowance. Approving a request does not change device controls.')}
      <div class="ft-layout-grid"><section class="ft-section"><h2>Reward Requests</h2>${requests.length
        ? requests.map((reward) => `<article class="ft-reward-row"><span><strong>${escapeHtml(reward.name)}</strong><small>${escapeHtml(reward.child_name)} · ${Number(reward.points)} points${Number(reward.extra_minutes) ? ` · ${Number(reward.extra_minutes)} minutes` : ''} · ${escapeHtml(reward.status)}</small></span>${reward.status === 'pending' ? `<span class="ft-actions"><button class="ft-button" type="button" data-action="decide-reward" data-id="${escapeHtml(reward.id)}" data-decision="approve">Approve</button><button class="ft-button ft-button-quiet" type="button" data-action="decide-reward" data-id="${escapeHtml(reward.id)}" data-decision="reject">Decline</button></span>` : ''}</article>`).join('')
        : emptyState('No reward requests', 'Requests from linked learners will appear here.')}
      </section><aside class="ft-section"><h2>Reward Rules</h2><form class="ft-form" data-form="settings">
        <label class="ft-field">Points per minute<input name="pointsPerMinute" type="number" min="1" max="100" value="${Number(settings.points_per_minute) || 5}" required /></label>
        <label class="ft-field">Maximum extra minutes per day<input name="dailyLimit" type="number" min="0" max="240" value="${Number(settings.daily_limit) || 0}" required /></label>
        <p class="ft-helper">The Limit Is Enforced When You Approve Extra-Time Requests. Ìdíléwa Does Not Control Devices Or Screen-Time Settings.</p>
        <button class="ft-button" type="submit">Save Reward Rules</button>
      </form></aside></div>`;
  }
  const rewards = state.data.availableRewards || [];
  const requests = state.data.rewards || [];
  return `${noticeMarkup()}${pageHeading('Choose a reward to request.', `You have ${Number(state.data.points) || 0} available points. Your parent or guardian must approve each request.`)}
    <div class="ft-layout-grid"><section class="ft-section"><h2>Available Rewards</h2>${rewards.map((reward) => `<div class="ft-reward-row"><span><strong>${escapeHtml(reward.name)}</strong><small>${Number(reward.points)} points${Number(reward.minutes) ? ` · ${Number(reward.minutes)} extra minutes` : ''}</small></span><button class="ft-button" type="button" data-action="redeem" data-code="${escapeHtml(reward.code)}" ${Number(state.data.points) < Number(reward.points) ? 'disabled' : ''}>Request</button></div>`).join('')}
      <p class="ft-helper">Points Are Reserved When You Ask. If A Parent Declines, They Are Returned To Your Balance. Extra-Time Rewards Are Requests Only And Do Not Change A Device Setting.</p>
    </section><aside class="ft-section"><h2>Your Reward History</h2>${requests.length
      ? requests.map((reward) => `<div class="ft-reward-row"><span><strong>${escapeHtml(reward.name)}</strong><small>${Number(reward.points)} points · ${escapeHtml(reward.status)} · ${escapeHtml(formatDate(reward.created_at))}</small></span></div>`).join('')
      : emptyState('No requests yet', 'Your requests and their decisions will appear here.')}</aside></div>`;
}

function renderRemindersPage() {
  const tasks = (state.data.tasks || []).filter((task) => ['assigned', 'in_progress'].includes(task.status));
  const enabledCount = (state.data.alarms || []).filter((alarm) => alarm.enabled).length;
  return `${noticeMarkup()}${pageHeading('Reminders that fit your routine.', `${enabledCount} active reminder${enabledCount === 1 ? '' : 's'}. Choose a task below to set a one-time or repeating alarm.`)}
    <section class="ft-section"><div class="ft-task-list">${tasks.length
      ? tasks.map(renderTask).join('')
      : emptyState('No tasks need reminders', 'Active family tasks will appear here when they are ready.')}</div></section>`;
}

function renderNotificationsPage() {
  const notifications = state.data.notifications || [];
  const pushSupported = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  const permission = pushSupported ? Notification.permission : 'unsupported';
  const deviceStatus = !pushSupported
    ? 'This Browser Does Not Support Background Notifications.'
    : permission === 'denied'
      ? 'Notifications Are Blocked In This Browser. Allow Them In This Site’s Browser Settings To Continue.'
      : state.pushEnabled
        ? 'This Device Is Set To Receive Task Reminders And Family Updates.'
        : 'Allow Notifications On This Device To Receive Reminders When Idilewa Is Closed.';
  const pushButton = !pushSupported || permission === 'denied' ? ''
    : `<button class="ft-button ${state.pushEnabled ? 'ft-button-quiet' : ''}" type="button" data-action="${state.pushEnabled ? 'disable-notifications' : 'enable-notifications'}" ${state.offline ? 'disabled' : ''}>
      ${state.pushEnabled ? 'Turn off on this device' : 'Enable notifications on this device'}
    </button>`;
  const content = notifications.length
    ? notifications.map((item) => `<article class="ft-notification-row ${item.read_at ? '' : 'is-unread'}">
        <span><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.body)}</p><time datetime="${escapeHtml(item.created_at)}">${escapeHtml(formatDate(item.created_at))}</time></span>
        <span class="ft-notification-actions">
          ${item.category === 'alarm' && Number(item.snooze_count) < 3 ? `<button class="ft-button ft-button-quiet ft-button-small" type="button" data-action="snooze" data-id="${escapeHtml(item.id)}">Snooze 10 min</button>` : ''}
          ${item.read_at ? '' : `<button class="ft-button ft-button-quiet ft-button-small" type="button" data-action="read-notification" data-id="${escapeHtml(item.id)}">Mark read</button>`}
        </span>
      </article>`).join('')
    : emptyState('You’re All Caught Up', 'New Tasks, Reminders, And Reward Decisions Will Appear Here.');
  return `${noticeMarkup()}${pageHeading('Family notifications.', 'Keep up with task reminders, learner progress, and reward requests.')}
    <div class="ft-layout-grid"><section class="ft-section"><h2>Recent Updates</h2>${content}</section>
      <aside class="ft-section"><h2>This Device</h2><p>${escapeHtml(deviceStatus)}</p>${pushButton}
        <p class="ft-helper">Background Alerts Work Only After Permission Is Granted And This Device Is Registered. Repeat Reminders Are Scheduled On Idilewa’s Server, Not By A Page Timer.</p>
        <p class="ft-helper">Snoozing Sends One New Reminder After 10 Minutes. A Reminder Can Be Snoozed Up To Three Times.</p>
      </aside></div>`;
}

function renderNetworkStatus() {
  if (!networkStatus) return;
  networkStatus.hidden = !state.offline;
  networkStatus.classList.toggle('is-offline', state.offline);
  networkStatus.textContent = state.offline
    ? `You’re offline. Showing the saved copy from ${new Date(state.offlineSavedAt || Date.now()).toLocaleString()}. Changes Are Paused Until You Reconnect.`
    : '';
}

function renderLoggedOut(message) {
  roleLabel.textContent = 'Sign In Required';
  navigation.replaceChildren();
  notificationButton.hidden = true;
  main.innerHTML = `<section class="ft-auth-panel"><h1>Sign In To Open Family Tasks.</h1><p>${escapeHtml(message || 'Use your existing Ìdíléwa account. Parents can manage tasks; linked learners can complete them.')}</p>
    <div class="ft-auth-links"><a href="/parents.html#/parent-login">Sign In To Your Account</a><a href="/parents.html#/parent-signup">Create A Parent Account</a></div></section>`;
}

function disableOfflineControls() {
  if (!state.offline) return;
  for (const control of main.querySelectorAll('Button, Input, Select, Textarea')) {
    if (control.matches('[data-action="retry"], [data-action="refresh"], [data-view], [data-filter]')) continue;
    control.disabled = true;
  }
}

function render() {
  if (!main) return;
  renderNetworkStatus();
  const isAuthenticated = Boolean(state.data);
  navigation.hidden = !isAuthenticated;
  signOutButton.hidden = !isAuthenticated;
  notificationButton.hidden = !isAuthenticated;
  if (!state.data) {
    if (state.loading) {
      main.innerHTML = '<p class="ft-loading" role="status">Loading Your Family Tasks…</p>';
      return;
    }
    if (state.authRequired) {
      renderLoggedOut(state.message);
      return;
    }
    if (state.planRequired) {
      roleLabel.textContent = 'Family Task Service';
      navigation.replaceChildren();
      main.innerHTML = `<section class="ft-auth-panel"><h1>Family Tasks Come With The Family Plan.</h1><p>${escapeHtml(state.message || 'Your account is set up, but family tasks are part of the Family plan.')}</p><div class="ft-auth-links"><a href="/pricing">Compare The Plans</a><a href="/parents.html#/parent-dashboard">Back To Your Dashboard</a></div></section>`;
      return;
    }
    roleLabel.textContent = 'Family Task Service';
    navigation.replaceChildren();
    main.innerHTML = `${noticeMarkup()}<section class="ft-auth-panel"><h1>Family Tasks Are Temporarily Unavailable.</h1><p>Try Again In A Moment. If The Problem Continues, Contact Idilewa Support.</p><button class="ft-button" type="button" data-action="retry">Try Again</button></section>`;
    return;
  }
  roleLabel.textContent = state.data.role === 'parent' ? 'Parent Account'
    : state.data.role === 'child' ? 'Learner Account' : 'Adult Account';
  renderNavigation();
  if (state.loading) {
    main.innerHTML = '<p class="ft-loading" role="status">Refreshing Family Tasks…</p>';
  } else if (state.view === 'create') {
    const task = state.editTaskId ? state.data.tasks.find((item) => item.id === state.editTaskId) : null;
    main.innerHTML = taskFormMarkup(task);
  } else if (state.view === 'rewards') {
    main.innerHTML = renderRewardsPage();
  } else if (state.view === 'reminders') {
    main.innerHTML = renderRemindersPage();
  } else if (state.view === 'notifications') {
    main.innerHTML = renderNotificationsPage();
  } else {
    main.innerHTML = renderTaskPage();
  }
  disableOfflineControls();
}

navigation?.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-view]') : null;
  if (!target) return;
  state.view = target.dataset.view;
  state.editTaskId = '';
  setMessage('');
  render();
});

async function refresh({ keepMessage = false, quiet = false } = {}) {
  if (!quiet) state.loading = true;
  if (!keepMessage) setMessage('');
  if (!quiet) render();
  try {
    const data = await requestApi();
    state.loading = false;
    if (!['parent', 'child', 'adult'].includes(data.role)) {
      throw new Error('This Account Cannot Open Family Tasks.');
    }
    state.authRequired = false;
    state.planRequired = false;
    state.data = data;
    state.offline = false;
    await saveOfflineSnapshot(data);
    state.offlineSavedAt = Date.now();
    connectRealtime(data.userId);
    await updatePushSubscriptionState();
    if (state.view === 'create' && state.data.role === 'child') state.view = 'tasks';
    const notificationActionHandled = await processIncomingNotificationAction();
    if (notificationActionHandled) {
      state.data = await requestApi();
      await saveOfflineSnapshot(state.data);
    }
    render();
    return true;
  } catch (error) {
    state.loading = false;
    if (error.authRequired) {
      state.data = null;
      state.authRequired = true;
      state.planRequired = false;
      state.offline = false;
    } else if (error.planRequired) {
      state.data = null;
      state.authRequired = false;
      state.planRequired = true;
      state.offline = false;
    } else if (!navigator.onLine || error instanceof TypeError) {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const snapshot = await readOfflineSnapshot(sessionData.session?.user?.id);
        if (snapshot) {
          state.data = snapshot.data;
          state.offline = true;
          state.offlineSavedAt = snapshot.savedAt;
          state.authRequired = false;
          setMessage('');
          render();
          return false;
        }
      } catch (cacheError) {
        console.warn('[Family-Tasks] Offline Snapshot Could Not Be Restored.', cacheError);
      }
    }
    setMessage(error instanceof Error ? error.message : 'Family Tasks Could Not Be Loaded.', true);
    render();
    return false;
  }
}

async function performAction(action, id, options = {}) {
  if (state.offline) throw new Error('Reconnect To Save Changes To Family Tasks.');
  const { success, ...payload } = options;
  const body = { action, taskId: id, ...payload };
  await requestApi('PATCH', body);
  state.revisingId = '';
  state.editTaskId = '';
  if (await refresh()) {
    setMessage(success || 'Your Change Has Been Saved.');
    render();
  }
}

main?.addEventListener('click', async (event) => {
  const target = event.target instanceof Element ? event.target.closest('[Data-Action], [Data-View], [Data-Filter]') : null;
  if (!target) return;
  try {
    if (target.dataset.view) {
      state.view = target.dataset.view;
      state.editTaskId = '';
      setMessage('');
      render();
      return;
    }
    if (target.dataset.filter) {
      state.filter = target.dataset.filter;
      render();
      return;
    }
    const { action, id } = target.dataset;
    if (action === 'refresh' || action === 'retry') {
      await refresh();
    } else if (action === 'notifications') {
      state.view = 'notifications';
      setMessage('');
      render();
    } else if (action === 'sign-out') {
      const result = await signOut();
      if (!result?.signedOut) throw new Error('You Could Not Be Signed Out. Please Try Again.');
      await clearOfflineSnapshot(state.data?.userId);
      window.location.assign('/');
    } else if (action === 'edit') {
      state.editTaskId = id;
      state.view = 'create';
      render();
    } else if (action === 'cancel-revision') {
      state.revisingId = '';
      render();
    } else if (action === 'revise') {
      state.revisingId = id;
      render();
      main.querySelector('[data-form="revision"] textarea')?.focus();
    } else if (action === 'delete') {
      if (state.offline) throw new Error('Reconnect To Change Family Tasks.');
      if (window.confirm('Delete This Assigned Task? Completed Work Cannot Be Deleted.')) {
        await performAction('delete', id, { success: 'Task Deleted.' });
      }
    } else if (action === 'approve') {
      await performAction('approve', id, { success: 'Task Approved And Points Awarded.' });
    } else if (['start', 'pause', 'submit', 'complete'].includes(action)) {
      await performAction(action, id, { success: action === 'submit' ? 'Task Submitted For Parent Approval.' : 'Task Updated.' });
    } else if (action === 'redeem') {
      await requestApi('POST', { type: 'reward', code: target.dataset.code });
      if (await refresh()) {
        setMessage('Reward Request Sent To Your Parent.');
        render();
      }
    } else if (action === 'decide-reward') {
      await requestApi('PATCH', { action: 'decide-reward', rewardId: id, decision: target.dataset.decision });
      if (await refresh()) {
        setMessage(target.dataset.decision === 'approve' ? 'Reward Approved.' : 'Reward Declined And Points Returned.');
        render();
      }
    } else if (action === 'disable-alarm') {
      await requestApi('POST', { type: 'task-alarm', taskId: id, enabled: false });
      if (await refresh()) setMessage('Reminder Turned Off.');
      render();
    } else if (action === 'read-notification') {
      await requestApi('PATCH', { action: 'read-notification', notificationId: id });
      if (await refresh()) setMessage('Notification Marked As Read.');
      render();
    } else if (action === 'snooze') {
      const result = await requestApi('POST', { type: 'snooze-notification', notificationId: id });
      if (await refresh()) setMessage(result.message || 'Reminder Snoozed For 10 Minutes.');
      render();
    } else if (action === 'enable-notifications') {
      await enableDeviceNotifications();
      if (await refresh()) setMessage('Notifications Are Enabled On This Device.');
      render();
    } else if (action === 'disable-notifications') {
      await disableDeviceNotifications();
      if (await refresh()) setMessage('Notifications Are Turned Off On This Device.');
      render();
    }
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'The Request Could Not Be Completed.', true);
    render();
  }
});

main?.addEventListener('submit', async (event) => {
  const form = event.target instanceof HTMLFormElement ? event.target : null;
  if (!form) return;
  event.preventDefault();
  try {
    if (state.offline) throw new Error('Reconnect To Save Changes To Family Tasks.');
    const values = new FormData(form);
    if (form.dataset.form === 'alarm') {
      const localValue = String(values.get('alarmAt') || '');
      const alarmDate = new Date(localValue);
      if (!Number.isFinite(alarmDate.getTime())) throw new Error('Choose A Valid Reminder Date And Time.');
      await requestApi('POST', {
        type: 'task-alarm',
        taskId: form.dataset.id,
        enabled: true,
        alarmAt: alarmDate.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        repeatRule: String(values.get('repeatRule') || 'none'),
        advanceMinutes: Number(values.get('advanceMinutes')),
        sound: String(values.get('sound') || 'chime'),
        notifyParent: values.get('notifyParent') === 'on',
      });
      if (await refresh()) setMessage('Reminder Saved.');
    } else if (form.dataset.form === 'task') {
      const dueValue = String(values.get('dueAt') || '');
      const payload = {
        type: 'task',
        taskId: String(values.get('taskId') || ''),
        childId: String(values.get('childId') || ''),
        title: String(values.get('title') || ''),
        description: String(values.get('description') || ''),
        language: String(values.get('language') || ''),
        points: Number(values.get('points')),
        dueAt: dueValue ? new Date(dueValue).toISOString() : '',
        repeat: String(values.get('repeat') || 'None'),
      };
      if (payload.taskId) {
        await requestApi('PATCH', { ...payload, action: 'edit' });
        setMessage('Task Updated.');
      } else {
        await requestApi('POST', payload);
        setMessage('Task Created.');
      }
      state.view = 'tasks';
      state.editTaskId = '';
      await refresh({ keepMessage: true });
    } else if (form.dataset.form === 'settings') {
      await requestApi('POST', {
        type: 'reward-settings',
        pointsPerMinute: Number(values.get('pointsPerMinute')),
        dailyLimit: Number(values.get('dailyLimit')),
      });
      await refresh();
      setMessage('Reward Rules Saved.');
    } else if (form.dataset.form === 'revision') {
      const id = form.dataset.id;
      const feedback = String(values.get('feedback') || '').trim();
      await performAction('revise', id, { feedback, success: 'Feedback Sent To The Learner.' });
    }
    render();
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'The Form Could Not Be Saved.', true);
    render();
  }
});

document.querySelector('[data-action="refresh"]')?.addEventListener('click', () => refresh());
notificationButton?.addEventListener('click', () => {
  state.view = 'notifications';
  setMessage('');
  render();
});
document.querySelector('[data-action="sign-out"]')?.addEventListener('click', async () => {
  try {
    const result = await signOut();
    if (!result?.signedOut) throw new Error('You Could Not Be Signed Out. Please Try Again.');
    await clearOfflineSnapshot(state.data?.userId);
    window.location.assign('/');
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'Sign Out Could Not Be Completed.', true);
    render();
  }
});

window.addEventListener('offline', () => {
  if (!state.data) return;
  state.offline = true;
  state.offlineSavedAt ||= Date.now();
  render();
});
window.addEventListener('online', () => {
  state.offline = false;
  void refresh();
});

if (supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      const previousUserId = state.data?.userId;
      state.data = null;
      state.offline = false;
      state.authRequired = true;
      state.loading = false;
      state.pushEnabled = false;
      realtimeUserId = '';
      if (realtimeChannel) void supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
      void clearOfflineSnapshot(previousUserId).catch((error) => {
        console.warn('[Family-Tasks] Offline Account Data Could Not Be Cleared.', error);
      });
      render();
    } else if (event === 'SIGNED_IN' && session?.user?.id !== state.data?.userId) {
      void refresh();
    }
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type !== 'family-task-push') return;
    playAlarmTone(event.data.payload?.sound);
    if (!document.hidden && !state.offline) {
      window.clearTimeout(realtimeRefreshTimer);
      realtimeRefreshTimer = window.setTimeout(() => {
        void refresh({ keepMessage: true, quiet: true });
      }, 350);
    }
  });
  void registerTaskServiceWorker().catch((error) => {
    console.warn('[Family-Tasks] Offline Page Support Could Not Be Enabled.', error);
  });
}

void refresh();
window.setInterval(() => {
  if (state.view === 'tasks' && state.data?.tasks.some((task) => task.started_at) && !document.hidden) render();
  if (state.data && !state.offline && !document.hidden) {
    void refresh({ keepMessage: true, quiet: true });
  }
}, 60_000);
