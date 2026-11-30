/* Store this browser's Web Push subscription under the signed-in account. */
(function (root) {
  'use strict';
  let uid;
  let enabled = false;
  let transition = Promise.resolve();
  const ownerKey = 'followup-staff-push-owner';
  const supported = () => Boolean(root.Notification && root.PushManager && navigator.serviceWorker);
  const current = () => firebase.auth().currentUser?.uid;

  async function serviceWorker() {
    const registration = await navigator.serviceWorker.register('sw.js', {scope: './', updateViaCache: 'none'});
    if (registration.active) return registration;
    return navigator.serviceWorker.ready;
  }

  function remember(owner) {
    try {
      if (owner) localStorage.setItem(ownerKey, owner);
      else localStorage.removeItem(ownerKey);
    } catch (error) { /* Some browser modes disable storage. */ }
  }

  async function subscriptionId(endpoint) {
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
  }

  async function reportReadiness(owner, id, force = false) {
    if (!owner || current() !== owner) return;
    const key = 'followup-push-verified:' + owner + ':' + id;
    try {
      if (!force && Date.now() - Number(localStorage.getItem(key)) < 86400000) return;
    } catch (error) { /* Storage is optional. */ }
    await firebase.firestore().doc('staffPushReadiness/' + owner).set({
      deviceId:id,verifiedAt:firebase.firestore.FieldValue.serverTimestamp()
    });
    try { localStorage.setItem(key,String(Date.now())); } catch (error) {}
  }

  async function accountChanged(user) {
    if (!supported()) return;
    const next = user?.uid;
    if (next === uid) return transition;
    let owner = uid;
    try { owner ||= localStorage.getItem(ownerKey); } catch (error) { /* Optional storage. */ }
    uid = next;
    enabled = false;
    transition = transition.catch(() => {}).then(async () => {
      if (!owner) return;
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (owner === next) {
        enabled = uid === next && Boolean(subscription) && Notification.permission === 'granted';
        if (enabled) subscriptionId(subscription.endpoint).then(id => reportReadiness(next,id)).catch(() => {});
        return;
      }
      if (subscription) await subscription.unsubscribe();
      remember(null);
    });
    return transition;
  }

  async function enable() {
    if (!supported()) throw new Error('متصفح هذا الجهاز لا يدعم الإشعارات خارج التطبيق.');
    const owner = current();
    if (!owner) throw new Error('سجّل الدخول أولًا لتفعيل الإشعارات.');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('اسمح بالإشعارات في إعدادات الموقع.');
    await transition;
    const db = firebase.firestore();
    const config = await db.doc('config/staffWebPush').get({source: 'server'});
    const key = config.data()?.publicKey;
    if (!/^[A-Za-z0-9_-]{87}$/.test(key || '')) {
      throw new Error('خدمة الإشعارات خارج التطبيق لم تُفعّل على الخادم بعد.');
    }

    const registration = await serviceWorker();
    if (owner !== current()) throw new Error('تغيّر الحساب. أعد تفعيل الإشعارات.');
    const keyBytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && new Uint8Array(subscription.options.applicationServerKey || []).toString() !== keyBytes.toString()) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ||= await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes});
    try {
      const {endpoint, keys} = subscription.toJSON();
      const id = await subscriptionId(endpoint);
      if (owner !== current()) throw new Error('تغيّر الحساب. أعد تفعيل الإشعارات.');
      await db.doc('staffPushAccounts/' + owner + '/staffPushDevices/' + id).set({
        uid: owner, endpoint, auth: keys.auth.replace(/=+$/, ''), p256dh: keys.p256dh.replace(/=+$/, ''),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      if (owner !== current()) throw new Error('تغيّر الحساب. أعد تفعيل الإشعارات.');
      reportReadiness(owner,id,true).catch(() => {});
      remember(owner);
      enabled = true;
    } catch (error) {
      await subscription.unsubscribe().catch(() => {});
      throw new Error('تعذّر تسجيل هذا الجهاز لتنبيهات المنصة. حاول مجددًا.');
    }
  }

  root.StaffPush = {
    accountChanged, enable, supported,
    get enabled() { return enabled; }
  };
})(window);
