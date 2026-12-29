import { signOut, supabase, isSupabaseConfigured } from './supabaseClient.js';
import { applyPending } from './optimisticUi.js';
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
  accessDenied: false,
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
  if (!value) return 'No due date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No due date' : date.toLocaleString();
}

function taskStatus(task) {
  if (task.status === 'assigned' && task.due_at && new Date(task.due_at) < new Date()) return 'Overdue';
  return {
    assigned: 'Assigned',
    in_progress: 'In progress',
    submitted: 'Awaiting approval',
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
  if (!('indexedDB' in window)) return Promise.reject(new Error('Offline storage is unavailable.'));
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(offlineCacheName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('snapshots')) {
        request.result.createObjectStore('snapshots', { keyPath: 'userId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Offline storage could not be opened.'));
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
      transaction.onerror = () => reject(transaction.error || new Error('Offline snapshot could not be saved.'));
      transaction.onabort = () => reject(transaction.error || new Error('Offline snapshot could not be saved.'));
    });
  } catch (error) {
    console.warn('[family-tasks] Offline snapshot could not be saved.', error);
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
      request.onerror = () => reject(request.error || new Error('Offline snapshot could not be read.'));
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
      transaction.onerror = () => reject(transaction.error || new Error('Offline data could not be cleared.'));
      transaction.onabort = () => reject(transaction.error || new Error('Offline data could not be cleared.'));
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
    throw new Error('Account storage is not configured. Please contact Idilewa support.');
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error('Your sign-in session could not be checked. Refresh and try again.');
  const token = sessionData.session?.access_token;
  if (!token) {
    const error = new Error('Sign in to open family tasks.');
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
    throw new Error('The family task service returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    const apiError = new Error(typeof result.error === 'string'
      ? result.error
      : 'The family task request could not be completed.');
    apiError.authRequired = response.status === 401;
    apiError.accessDenied = response.status === 403;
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
    console.warn('[family-tasks] Device notification status could not be checked.', error);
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
    setMessage(result.message || 'Reminder snoozed for 10 minutes.');
  } else {
    const result = await requestApi('PATCH', { action: 'read-notification', notificationId });
    setMessage(result.message || 'Notification marked as read.');
  }
  return true;
}

function decodeApplicationServerKey(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Uint8Array.from(window.atob(padded), (character) => character.charCodeAt(0));
}

async function enableDeviceNotifications() {
  if (state.offline) throw new Error('Reconnect to enable notifications on this device.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Background notifications are not supported by this browser.');
  }
  if (!state.data?.pushPublicKey) {
    throw new Error('Background notifications are not configured yet. Please try again later.');
  }
  await unlockAlarmAudio();
  const registration = await registerTaskServiceWorker();
  const permission = Notification.permission === 'default'
    ? await Notification.requestPermission()
    : Notification.permission;
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications are blocked. Allow them in this site’s browser settings.'
      : 'Allow notifications to receive reminders on this device.');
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
  if (state.offline) throw new Error('Reconnect before removing this device’s notification subscription.');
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
  if (!unsubscribed) throw new Error('This device notification subscription could not be removed.');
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
  if (state.data?.role === 'parent' || state.data?.role === 'adult') links.push(['create', 'Create task']);
  if (state.data?.role !== 'adult') links.push(['rewards', 'Rewards']);
  navigation.innerHTML = links.map(([view, label]) => `
    <button class="ft-nav-button" type="button" data-view="${view}" ${state.view === view ? 'aria-current="page"' : ''}>
      ${label}
    </button>`).join('');
  const unread = (state.data.notifications || []).filter((item) => !item.read_at).length;
  unreadCount.textContent = unread ? String(Math.min(unread, 99)) : '';
  notificationButton.setAttribute('aria-label', unread
    ? `Open notifications, ${unread} unread`
    : 'Open notifications');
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
    buttons.push(`<button class="ft-button" type="button" data-action="approve" data-id="${escapeHtml(task.id)}">Approve and award ${Number(task.points) || 0} points</button>`);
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
      <label class="ft-field">Feedback for the learner<textarea name="feedback" maxlength="500" required placeholder="What should they review?"></textarea></label>
      <div class="ft-actions"><button class="ft-button" type="submit">Send feedback</button><button class="ft-button ft-button-quiet" type="button" data-action="cancel-revision">Cancel</button></div>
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
    ['none', 'Does not repeat'],
    ['daily', 'Every day'],
    ['weekdays', 'Weekdays'],
    ['weekends', 'Weekends'],
    ['weekly', 'Every week'],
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
  const title = enabled ? `Reminder set · ${escapeHtml(formatDate(alarm.alarm_at))}` : 'Set a reminder';
  return `<details class="ft-alarm-details" ${state.view === 'reminders' ? 'open' : ''}>
    <summary>${title}</summary>
    <form class="ft-form ft-alarm-form" data-form="alarm" data-id="${escapeHtml(task.id)}">
      <div class="ft-fields">
        <label class="ft-field">Date and time<input name="alarmAt" type="datetime-local" min="${escapeHtml(dateTimeLocal(new Date(Date.now() + 60_000)))}" value="${escapeHtml(dateTimeLocal(alarm?.enabled ? alarm.alarm_at : taskDueAt))}" required /></label>
        <label class="ft-field">Repeat<select name="repeatRule">${repeatOptions}</select></label>
        <label class="ft-field">Remind me<select name="advanceMinutes">${advanceOptions}</select></label>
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
  const title = role === 'parent' ? 'Keep family routines moving.' : role === 'adult' ? 'Make room for your own goals.' : 'Small steps add up.';
  const description = role === 'parent'
    ? 'Create a task, follow submissions, and approve points only when you are ready.'
    : role === 'adult'
      ? 'Keep personal learning tasks together and track the time you spend.'
      : 'Work through your tasks at your own pace. Points arrive after your parent approves completed work.';
  const pending = state.data.tasks.filter((task) => task.status === 'submitted').length;
  const statusText = role === 'parent'
    ? `${state.data.children.length} linked learner${state.data.children.length === 1 ? '' : 's'} · ${pending} task${pending === 1 ? '' : 's'} awaiting your review`
    : `${state.data.tasks.length} task${state.data.tasks.length === 1 ? '' : 's'} in your family space`;
  const filters = [
    ['all', 'All tasks'],
    ['open', 'In progress'],
    ['submitted', 'Awaiting approval'],
    ['completed', 'Completed'],
  ].map(([filter, label]) => `<button class="ft-filter" type="button" data-filter="${filter}" aria-pressed="${state.filter === filter}">${label}</button>`).join('');
  const tasks = filteredTasks();
  const taskContent = tasks.length ? tasks.map(renderTask).join('') : emptyState(
    state.data.tasks.length ? 'No tasks in this view' : 'No tasks yet',
    role === 'parent' ? 'Create the first task for a linked learner.' : 'Your parent or guardian can add a task for you here.',
  );
  const stranded = parentsStrandedChildren();
  const childrenMarkup = role === 'parent'
    ? `<section class="ft-section"><h2>Linked learners</h2>${state.data.children.length
      ? state.data.children.map((child) => `<div class="ft-child-row"><span><strong>${escapeHtml(child.name)}</strong><small>Family points</small></span><strong>${Number(child.points) || 0}</strong></div>`).join('')
      : emptyState('No linked learners yet',
        stranded.length
          ? `${strandedLabel(stranded)} on your dashboard without a working sign-in, so a task cannot reach ${stranded.length > 1 ? 'them' : 'this child'} yet. Delete the profile in My Children and add it again.`
          : 'Add a child in the family portal, then set their first task here.')}</section>`
    : `<section class="ft-section"><h2>Your points</h2><p><strong>${Number(state.data.points) || 0}</strong> points are available. Points for a task are added only after parent approval.</p></section>`;
  const aside = role === 'parent'
    ? `${childrenMarkup}<section class="ft-section"><h2>Family approvals</h2><p>Submitted tasks appear here for your review. Approving a task awards its points once; requesting changes returns it to the learner’s task list.</p></section>`
    : `${childrenMarkup}<section class="ft-section"><h2>Need help?</h2><p>Ask your parent or guardian if a task needs to change. Only your approved family account can see these tasks.</p></section>`;
  return `${noticeMarkup()}${pageHeading(title, description, role !== 'child' ? '<button class="ft-button" type="button" data-view="create">Create a task</button>' : '')}
    <div class="ft-layout-grid"><section class="ft-section"><p class="ft-summary">${escapeHtml(statusText)}</p>
      <div class="ft-filter-row" aria-label="Filter family tasks">${filters}</div>
      <div class="ft-task-list">${taskContent}</div>
    </section><aside>${aside}</aside></div>`;
}

function parentsStrandedChildren() {
  const list = state.data?.unlinkedChildren;
  return Array.isArray(list) ? list : [];
}

function strandedLabel(children) {
  const names = children.map((child) => child?.name).filter(Boolean);
  if (!names.length) return 'A child';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function taskFormMarkup(task = null) {
  const role = state.data.role;
  const editing = Boolean(task);
  const children = state.data.children || [];
  const stranded = parentsStrandedChildren();
  const assignedChildId = editing ? task.child_id : children[0]?.id || '';
  const childSelector = role === 'parent'
    ? `<label class="ft-field">Assign to<select name="childId" required>${children.map((child) => `<option value="${escapeHtml(child.id)}" ${child.id === assignedChildId ? 'selected' : ''}>${escapeHtml(child.name)}</option>`).join('')}</select></label>`
    : '';
  const dueAt = task?.due_at ? dateTimeLocal(task.due_at) : '';
  return `${noticeMarkup()}${pageHeading(editing ? 'Update this task.' : 'Create a family task.', 'Give the task a clear name, a language, and a point value. Child tasks always require parent approval.')}
    ${role === 'parent' && !children.length ? `<section class="ft-section">${emptyState(
      stranded.length ? 'That child has no working sign-in' : 'Add a child first',
      stranded.length
        ? `${strandedLabel(stranded)} on your dashboard without a working sign-in, so a task cannot reach ${stranded.length > 1 ? 'them' : 'this child'} yet.`
        : 'A child profile created in the family portal can be given work straight away.')}<p><a class="ft-button" href="/parents.html#/parent-children">Open My Children</a></p></section>` : `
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
      <div class="ft-actions"><button class="ft-button" type="submit">${editing ? 'Save changes' : 'Send task'}</button><button class="ft-button ft-button-quiet" type="button" data-view="tasks">Cancel</button></div>
    </form></section>`}`;
}

function renderRewardsPage() {
  const role = state.data.role;
  if (role === 'parent') {
    const settings = state.data.settings || { points_per_minute: 5, daily_limit: 30 };
    const requests = state.data.rewards || [];
    return `${noticeMarkup()}${pageHeading('Rewards stay in your hands.', 'Review requests and set the family’s daily extra-time allowance. Approving a request does not change device controls.')}
      <div class="ft-layout-grid"><section class="ft-section"><h2>Reward requests</h2>${requests.length
        ? requests.map((reward) => `<article class="ft-reward-row"><span><strong>${escapeHtml(reward.name)}</strong><small>${escapeHtml(reward.child_name)} · ${Number(reward.points)} points${Number(reward.extra_minutes) ? ` · ${Number(reward.extra_minutes)} minutes` : ''} · ${escapeHtml(reward.status)}</small></span>${reward.status === 'pending' ? `<span class="ft-actions"><button class="ft-button" type="button" data-action="decide-reward" data-id="${escapeHtml(reward.id)}" data-decision="approve">Approve</button><button class="ft-button ft-button-quiet" type="button" data-action="decide-reward" data-id="${escapeHtml(reward.id)}" data-decision="reject">Decline</button></span>` : ''}</article>`).join('')
        : emptyState('No reward requests', 'Requests from linked learners will appear here.')}
      </section><aside class="ft-section"><h2>Reward rules</h2><form class="ft-form" data-form="settings">
        <label class="ft-field">Points per minute<input name="pointsPerMinute" type="number" min="1" max="100" value="${Number(settings.points_per_minute) || 5}" required /></label>
        <label class="ft-field">Maximum extra minutes per day<input name="dailyLimit" type="number" min="0" max="240" value="${Number(settings.daily_limit) || 0}" required /></label>
        <p class="ft-helper">The limit is enforced when you approve extra-time requests. Ìdíléwa does not control devices or screen-time settings.</p>
        <button class="ft-button" type="submit">Save reward rules</button>
      </form></aside></div>`;
  }
  const rewards = state.data.availableRewards || [];
  const requests = state.data.rewards || [];
  return `${noticeMarkup()}${pageHeading('Choose a reward to request.', `You have ${Number(state.data.points) || 0} available points. Your parent or guardian must approve each request.`)}
    <div class="ft-layout-grid"><section class="ft-section"><h2>Available rewards</h2>${rewards.map((reward) => `<div class="ft-reward-row"><span><strong>${escapeHtml(reward.name)}</strong><small>${Number(reward.points)} points${Number(reward.minutes) ? ` · ${Number(reward.minutes)} extra minutes` : ''}</small></span><button class="ft-button" type="button" data-action="redeem" data-code="${escapeHtml(reward.code)}" ${Number(state.data.points) < Number(reward.points) ? 'disabled' : ''}>Request</button></div>`).join('')}
      <p class="ft-helper">Points are reserved when you ask. If a parent declines, they are returned to your balance. Extra-time rewards are requests only and do not change a device setting.</p>
    </section><aside class="ft-section"><h2>Your reward history</h2>${requests.length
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
    ? 'This browser does not support background notifications.'
    : permission === 'denied'
      ? 'Notifications are blocked in this browser. Allow them in this site’s browser settings to continue.'
      : state.pushEnabled
        ? 'This device is set to receive task reminders and family updates.'
        : 'Allow notifications on this device to receive reminders when Idilewa is closed.';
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
    : emptyState('You’re all caught up', 'New tasks, reminders, and reward decisions will appear here.');
  return `${noticeMarkup()}${pageHeading('Family notifications.', 'Keep up with task reminders, learner progress, and reward requests.')}
    <div class="ft-layout-grid"><section class="ft-section"><h2>Recent updates</h2>${content}</section>
      <aside class="ft-section"><h2>This device</h2><p>${escapeHtml(deviceStatus)}</p>${pushButton}
        <p class="ft-helper">Background alerts work only after permission is granted and this device is registered. Repeat reminders are scheduled on Idilewa’s server, not by a page timer.</p>
        <p class="ft-helper">Snoozing sends one new reminder after 10 minutes. A reminder can be snoozed up to three times.</p>
      </aside></div>`;
}

function renderNetworkStatus() {
  if (!networkStatus) return;
  networkStatus.hidden = !state.offline;
  networkStatus.classList.toggle('is-offline', state.offline);
  networkStatus.textContent = state.offline
    ? `You’re offline. Showing the saved copy from ${new Date(state.offlineSavedAt || Date.now()).toLocaleString()}. Changes are paused until you reconnect.`
    : '';
}

function renderLoggedOut(message) {
  roleLabel.textContent = 'Sign in required';
  navigation.replaceChildren();
  notificationButton.hidden = true;
  main.innerHTML = `<section class="ft-auth-panel"><h1>Sign in to open family tasks.</h1><p>${escapeHtml(message || 'Use your existing Ìdíléwa account. Parents can manage tasks; linked learners can complete them.')}</p>
    <div class="ft-auth-links"><a href="/parents.html#/parent-login">Sign in to your account</a><a href="/parents.html#/parent-signup">Create a parent account</a></div></section>`;
}

function disableOfflineControls() {
  if (!state.offline) return;
  for (const control of main.querySelectorAll('button, input, select, textarea')) {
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
      main.innerHTML = '<p class="ft-loading" role="status">Loading your family tasks…</p>';
      return;
    }
    if (state.authRequired) {
      renderLoggedOut(state.message);
      return;
    }
    if (state.accessDenied) {
      roleLabel.textContent = 'Family task service';
      navigation.replaceChildren();
      main.innerHTML = `<section class="ft-auth-panel"><h1>Tasks are not open for this account yet.</h1><p>${escapeHtml(state.message || 'A parent, adult learner or approved tutor opens family tasks. If you are a parent, sign in with the account that added your children.')}</p><div class="ft-auth-links"><a href="/parents.html#/parent-dashboard">Back to your dashboard</a><a href="/educator-portal.html">Tutor workspace</a></div></section>`;
      return;
    }
    roleLabel.textContent = 'Family task service';
    navigation.replaceChildren();
    main.innerHTML = `${noticeMarkup()}<section class="ft-auth-panel"><h1>Family tasks are temporarily unavailable.</h1><p>Try again in a moment. If the problem continues, contact Idilewa support.</p><button class="ft-button" type="button" data-action="retry">Try again</button></section>`;
    return;
  }
  roleLabel.textContent = state.data.role === 'parent' ? 'Parent account'
    : state.data.role === 'child' ? 'Learner account'
      : state.data.role === 'educator' ? 'Tutor account' : 'Adult account';
  renderNavigation();
  if (state.loading) {
    main.innerHTML = '<p class="ft-loading" role="status">Refreshing family tasks…</p>';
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
    if (!['parent', 'child', 'adult', 'educator'].includes(data.role)) {
      throw new Error('This account cannot open family tasks.');
    }
    state.authRequired = false;
    state.accessDenied = false;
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
      state.accessDenied = false;
      state.offline = false;
    } else if (error.accessDenied) {
      state.data = null;
      state.authRequired = false;
      state.accessDenied = true;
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
        console.warn('[family-tasks] Offline snapshot could not be restored.', cacheError);
      }
    }
    setMessage(error instanceof Error ? error.message : 'Family tasks could not be loaded.', true);
    render();
    return false;
  }
}

function applyTaskOptimism(action, id) {
  const tasks = state.data?.tasks;
  if (!Array.isArray(tasks)) return () => {};
  const index = tasks.findIndex((task) => task.id === id);
  if (index === -1) return () => {};
  const previous = { ...tasks[index] };
  if (action === 'delete') {
    tasks.splice(index, 1);
  } else {
    const nextStatus = {
      start: 'in_progress',
      pause: 'assigned',
      submit: 'submitted',
      complete: 'completed',
      approve: 'completed',
    }[action];
    if (nextStatus) tasks[index].status = nextStatus;
  }
  return () => {
    const current = state.data?.tasks;
    if (!Array.isArray(current)) return;
    const at = current.findIndex((task) => task.id === id);
    if (action === 'delete') {
      if (at === -1) current.splice(Math.min(index, current.length), 0, previous);
      return;
    }
    if (at !== -1) current[at] = previous;
  };
}

async function performAction(action, id, options = {}, element = null) {
  if (state.offline) throw new Error('Reconnect to save changes to family tasks.');
  const { success, pendingLabel, ...payload } = options;
  const restoreTask = applyTaskOptimism(action, id);
  const restoreButton = applyPending(element, { label: pendingLabel || '' });
  render();
  try {
    await requestApi('PATCH', { action, taskId: id, ...payload });
    state.revisingId = '';
    state.editTaskId = '';
    if (await refresh()) {
      setMessage(success || 'Your change has been saved.');
      render();
    }
  } catch (error) {
    restoreTask();
    setMessage(error instanceof Error ? error.message : 'The request could not be completed.', true);
    render();
    throw error;
  } finally {
    restoreButton();
  }
}

main?.addEventListener('click', async (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-action], [data-view], [data-filter]') : null;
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
      if (!result?.signedOut) throw new Error('You could not be signed out. Please try again.');
      await clearOfflineSnapshot(state.data?.userId);
      // Signing out returns to the homepage with the account card open.
      window.location.assign('/?role=parent&mode=signin');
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
      if (state.offline) throw new Error('Reconnect to change family tasks.');
      if (window.confirm('Delete this assigned task? Completed work cannot be deleted.')) {
        await performAction('delete', id, { success: 'Task deleted.', pendingLabel: 'Deleting…' }, target);
      }
    } else if (action === 'approve') {
      await performAction('approve', id, { success: 'Task approved and points awarded.', pendingLabel: 'Approving…' }, target);
    } else if (['start', 'pause', 'submit', 'complete'].includes(action)) {
      await performAction(action, id, {
        success: action === 'submit' ? 'Task submitted for parent approval.' : 'Task updated.',
        pendingLabel: action === 'submit' ? 'Submitting…' : 'Saving…',
      }, target);
    } else if (action === 'redeem') {
      const restore = applyPending(target, { label: 'Requesting…' });
      try {
        await requestApi('POST', { type: 'reward', code: target.dataset.code });
        if (await refresh()) {
          setMessage('Reward request sent to your parent.');
          render();
        }
      } catch (error) {
        restore();
        throw error;
      } finally {
        restore();
      }
    } else if (action === 'decide-reward') {
      const restore = applyPending(target, {
        label: target.dataset.decision === 'approve' ? 'Approving…' : 'Declining…',
      });
      try {
        await requestApi('PATCH', { action: 'decide-reward', rewardId: id, decision: target.dataset.decision });
        if (await refresh()) {
          setMessage(target.dataset.decision === 'approve' ? 'Reward approved.' : 'Reward declined and points returned.');
          render();
        }
      } catch (error) {
        restore();
        throw error;
      } finally {
        restore();
      }
    } else if (action === 'disable-alarm') {
      const alarm = (state.data?.alarms || []).find((item) => item.task_id === id);
      const previous = alarm?.enabled;
      if (alarm) alarm.enabled = false;
      render();
      try {
        await requestApi('POST', { type: 'task-alarm', taskId: id, enabled: false });
        if (await refresh()) setMessage('Reminder turned off.');
        render();
      } catch (error) {
        if (alarm) alarm.enabled = previous;
        render();
        throw error;
      }
    } else if (action === 'read-notification') {
      const notification = (state.data?.notifications || []).find((item) => item.id === id);
      const previous = notification?.read_at;
      if (notification) notification.read_at = new Date().toISOString();
      render();
      try {
        await requestApi('PATCH', { action: 'read-notification', notificationId: id });
        if (await refresh()) setMessage('Notification marked as read.');
        render();
      } catch (error) {
        if (notification) notification.read_at = previous;
        render();
        throw error;
      }
    } else if (action === 'snooze') {
      const notification = (state.data?.notifications || []).find((item) => item.id === id);
      const previous = notification?.snooze_count;
      if (notification) notification.snooze_count = Number(notification.snooze_count || 0) + 1;
      render();
      try {
        const result = await requestApi('POST', { type: 'snooze-notification', notificationId: id });
        if (await refresh()) setMessage(result.message || 'Reminder snoozed for 10 minutes.');
        render();
      } catch (error) {
        if (notification) notification.snooze_count = previous;
        render();
        throw error;
      }
    } else if (action === 'enable-notifications') {
      await enableDeviceNotifications();
      if (await refresh()) setMessage('Notifications are enabled on this device.');
      render();
    } else if (action === 'disable-notifications') {
      await disableDeviceNotifications();
      if (await refresh()) setMessage('Notifications are turned off on this device.');
      render();
    }
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'The request could not be completed.', true);
    render();
  }
});

main?.addEventListener('submit', async (event) => {
  const form = event.target instanceof HTMLFormElement ? event.target : null;
  if (!form) return;
  event.preventDefault();
  try {
    if (state.offline) throw new Error('Reconnect to save changes to family tasks.');
    const values = new FormData(form);
    if (form.dataset.form === 'alarm') {
      const localValue = String(values.get('alarmAt') || '');
      const alarmDate = new Date(localValue);
      if (!Number.isFinite(alarmDate.getTime())) throw new Error('Choose a valid reminder date and time.');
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
      if (await refresh()) setMessage('Reminder saved.');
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
        setMessage('Task updated.');
      } else {
        const result = await requestApi('POST', payload);
        setMessage(typeof result?.message === 'string' ? result.message : 'Task sent.');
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
      setMessage('Reward rules saved.');
    } else if (form.dataset.form === 'revision') {
      const id = form.dataset.id;
      const feedback = String(values.get('feedback') || '').trim();
      await performAction('revise', id, { feedback, success: 'Feedback sent to the learner.' });
    }
    render();
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'The form could not be saved.', true);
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
    if (!result?.signedOut) throw new Error('You could not be signed out. Please try again.');
    await clearOfflineSnapshot(state.data?.userId);
    window.location.assign('/?role=parent&mode=signin');
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'Sign out could not be completed.', true);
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
        console.warn('[family-tasks] Offline account data could not be cleared.', error);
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
    console.warn('[family-tasks] Offline page support could not be enabled.', error);
  });
}

void refresh();
window.setInterval(() => {
  if (state.view === 'tasks' && state.data?.tasks.some((task) => task.started_at) && !document.hidden) render();
  if (state.data && !state.offline && !document.hidden) {
    void refresh({ keepMessage: true, quiet: true });
  }
}, 60_000);
