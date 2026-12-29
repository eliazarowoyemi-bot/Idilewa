import { timingSafeEqual } from 'node:crypto';
import * as webPush from 'web-push';
import {
  createGuardianAdmin,
  GuardianConsentError,
} from './guardianConsent.js';
import {
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';

const DISPATCH_BATCH_SIZE = 10;

function isAuthorized(req) {
  const expected = process.env.FAMILY_TASK_CRON_SECRET;
  const authorization = req.headers?.authorization || req.headers?.Authorization;
  if (!expected || expected.length < 32 || typeof authorization !== 'string') return false;
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]+)$/);
  if (!match) return false;
  const provided = Buffer.from(match[1]);
  const configured = Buffer.from(expected);
  return provided.length === configured.length && timingSafeEqual(provided, configured);
}

function configureWebPush() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    throw new GuardianConsentError(503, 'Background notifications are not configured yet.');
  }
  webPush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:support@idilewa.com',
    publicKey,
    privateKey,
  );
}

async function dispatchPendingNotifications(admin) {
  const { data: notifications, error: notificationError } = await admin.rpc(
    'claim_family_task_notifications',
    { p_limit: DISPATCH_BATCH_SIZE },
  );
  if (notificationError) {
    throw new GuardianConsentError(503, 'Background notifications could not be loaded.');
  }
  if (!notifications?.length) return { notifications: 0, delivered: 0 };

  const recipientIds = [...new Set(notifications.map((item) => item.recipient_id))];
  const { data: subscriptions, error: subscriptionError } = await admin
    .from('family_task_push_subscriptions')
    .select('id,profile_id,subscription')
    .in('profile_id', recipientIds);
  if (subscriptionError) {
    throw new GuardianConsentError(503, 'Device notification settings could not be loaded.');
  }

  const subscriptionsByProfile = new Map();
  for (const subscription of subscriptions || []) {
    const userSubscriptions = subscriptionsByProfile.get(subscription.profile_id) || [];
    userSubscriptions.push(subscription);
    subscriptionsByProfile.set(subscription.profile_id, userSubscriptions);
  }

  const completedNotificationIds = [];
  const failedNotificationIds = [];
  const expiredSubscriptionIds = new Set();
  let delivered = 0;
  for (const notification of notifications) {
    let deliveryFailed = false;
    const userSubscriptions = subscriptionsByProfile.get(notification.recipient_id) || [];
    await Promise.all(userSubscriptions.map(async (subscription) => {
      try {
        await webPush.sendNotification(subscription.subscription, JSON.stringify({
          id: notification.id,
          title: notification.title,
          body: notification.body,
          url: notification.url,
          category: notification.category,
          sound: notification.sound,
          snoozeCount: notification.snooze_count,
        }), { TTL: 60, urgency: 'high' });
        delivered += 1;
      } catch (error) {
        const statusCode = Number(error?.statusCode);
        if (statusCode === 404 || statusCode === 410) {
          expiredSubscriptionIds.add(subscription.id);
          return;
        }
        deliveryFailed = true;
        console.error('[family-task-push] A notification could not be delivered.', {
          statusCode: Number.isInteger(statusCode) ? statusCode : undefined,
        });
      }
    }));
    if (deliveryFailed) failedNotificationIds.push(notification.id);
    else completedNotificationIds.push(notification.id);
  }

  // One delete for every expired device, not one round trip per device.
  if (expiredSubscriptionIds.size) {
    const { error: deleteError } = await admin
      .from('family_task_push_subscriptions')
      .delete()
      .in('id', [...expiredSubscriptionIds]);
    if (deleteError) {
      console.error('[family-task-push] Expired subscription cleanup failed.');
    }
  }

  if (completedNotificationIds.length) {
    const { error: updateError } = await admin
      .from('family_task_notifications')
      .update({ push_sent_at: new Date().toISOString(), push_claimed_at: null })
      .in('id', completedNotificationIds);
    if (updateError) {
      throw new GuardianConsentError(503, 'Notification delivery status could not be saved.');
    }
  }
  if (failedNotificationIds.length) {
    const { error: releaseError } = await admin
      .from('family_task_notifications')
      .update({ push_claimed_at: null })
      .in('id', failedNotificationIds);
    if (releaseError) {
      throw new GuardianConsentError(503, 'Notification delivery could not be retried.');
    }
  }
  return { notifications: notifications.length, delivered };
}

export default async function familyTaskPushDispatchHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }
  if (!isAuthorized(req)) {
    return sendApiJson(res, 401, { error: 'Unauthorized.' });
  }

  try {
    configureWebPush();
    const admin = createGuardianAdmin();
    const { error: alarmError } = await admin.rpc('claim_due_family_task_alarms', {
      p_limit: 100,
    });
    if (alarmError) {
      throw new GuardianConsentError(503, 'Scheduled reminders could not be processed.');
    }
    const result = await dispatchPendingNotifications(admin);
    return sendApiJson(res, 200, { ok: true, ...result });
  } catch (error) {
    return sendApiFailure(res, error, 'family-task-push');
  }
}
