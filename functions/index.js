'use strict';

const {createHash} = require('node:crypto');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {onDocumentCreated} = require('firebase-functions/v2/firestore');
const {defineJsonSecret} = require('firebase-functions/params');
const webPush = require('web-push');

initializeApp();
const db = getFirestore();
const vapid = defineJsonSecret('FOLLOWUP_WEB_PUSH');
const options = {region: 'europe-west1', secrets: ['FOLLOWUP_WEB_PUSH']};
const pushHosts = new Set(['fcm.googleapis.com', 'web.push.apple.com', 'updates.push.services.mozilla.com']);

function allowedEndpoint(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      (pushHosts.has(url.hostname) || url.hostname.endsWith('.push.apple.com') ||
        url.hostname.endsWith('.notify.windows.com'));
  } catch {
    return false;
  }
}

async function activeRecipient(uid) {
  const profiles = await db.getAll(...['employeeProfiles', 'staffAccess', 'teacherProfiles',
    'accountabilityRecorders'].map(collection => db.doc(collection + '/' + uid)));
  const [employee, staff, teacher, recorder] = profiles.map(profile => profile.data());
  return employee?.loginDisabled !== true && (employee?.active === true || staff?.active === true ||
    recorder?.active === true || (teacher?.active === true && teacher.loginDisabled !== true));
}

async function deliver(event, uid) {
  if (!event.data) return;
  let subscriptions = db.collectionGroup('staffPushDevices');
  if (uid) subscriptions = subscriptions.where('uid', '==', uid);
  const keys = vapid.value();
  const tag = createHash('sha256').update(event.data.ref.path).digest('hex').slice(0, 24);
  const payload = JSON.stringify({tag});
  const active = new Map();
  let batch = [];
  let failures = 0;

  async function send(device) {
    const {uid: owner, endpoint, auth, p256dh, updatedAt} = device.data();
    if (!allowedEndpoint(endpoint) || updatedAt?.toMillis() > event.data.createTime.toMillis()) return;
    if (!active.has(owner)) active.set(owner, activeRecipient(owner));
    if (!await active.get(owner)) return;

    try {
      await webPush.sendNotification({endpoint, keys: {auth, p256dh}}, payload, {
        TTL: 3600,
        topic: tag,
        timeout: 8000,
        vapidDetails: keys
      });
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await device.ref.delete({lastUpdateTime: device.updateTime}).catch(() => {});
      } else {
        failures += 1;
      }
    }
  }

  for await (const device of subscriptions.stream()) {
    batch.push(send(device));
    if (batch.length === 20) {
      await Promise.all(batch);
      batch = [];
    }
  }
  await Promise.all(batch);
  if (failures) console.warn('Staff push deliveries failed', {count: failures});
}

exports.staffBroadcastPush = onDocumentCreated({...options, document: 'staffNotifications/{id}'},
  event => deliver(event));
exports.staffInboxPush = onDocumentCreated({...options, document: 'staffInbox/{uid}/messages/{id}'},
  event => deliver(event, event.params.uid));
