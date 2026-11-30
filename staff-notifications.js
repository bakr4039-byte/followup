/* Manager broadcasts use a single immutable Firestore record per message. */
(function (root) {
  'use strict';
  const send = document.getElementById('sendStaffNotification');
  const collection = 'staffNotifications';
  let auth;
  let db;
  let stop;
  let generation = 0;

  const dialog = document.createElement('dialog');
  dialog.dir = 'rtl';
  dialog.style.cssText = 'width:min(32rem,calc(100% - 2rem));max-height:85vh;border:1px solid #bedaD0;border-radius:16px;padding:20px;color:#123e36';
  dialog.innerHTML = '<div data-notification-content></div><button type="button" data-close-notification>إغلاق</button>';
  dialog.querySelector('[data-close-notification]').onclick = () => dialog.close();
  const content = dialog.querySelector('[data-notification-content]');
  (document.getElementById('acClose')?.closest('#acDrawer') && !send
    ? document.getElementById('acDrawer') : document.body).append(dialog);

  function show(title) {
    content.replaceChildren();
    const heading = document.createElement('h2');
    heading.id = 'staffNotificationTitle';
    heading.textContent = title;
    content.append(heading);
    dialog.setAttribute('aria-labelledby', heading.id);
    if (!dialog.open) dialog.showModal();
  }

  function openMessage(message) {
    show(message.title);
    const body = document.createElement('p');
    body.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere';
    body.textContent = message.body;
    content.append(body);
  }

  function compose() {
    const user = auth.currentUser;
    if (!user) return;
    show('إرسال إشعار لجميع المنسوبين');
    const form = document.createElement('form');
    form.innerHTML = '<p>سيظهر الإشعار في حسابات المعلمين والإداريين وبقية المنسوبين المفعّلين.</p>' +
      '<label>عنوان الإشعار<input name="title" required maxlength="120" style="display:block;width:100%"></label>' +
      '<label>نص الإشعار<textarea name="body" required maxlength="1000" rows="5" style="display:block;width:100%"></textarea></label>' +
      '<button type="submit">إرسال للجميع</button><p role="status"></p>';
    content.append(form);
    const submit = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    // Reuse the same ID if a failed acknowledgement causes the manager to retry.
    let pending;
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled || auth.currentUser?.uid !== user.uid) return;
      const values = new FormData(form);
      const title = values.get('title').trim();
      const body = values.get('body').trim();
      if (!title || !body) {
        status.textContent = 'اكتب عنوان الإشعار ونصه.';
        return;
      }
      if (!pending || pending.title !== title || pending.body !== body) {
        pending = {title, body, ref:db.collection(collection).doc()};
      }
      submit.disabled = true;
      status.textContent = 'جارٍ إرسال الإشعار…';
      try {
        await pending.ref.set({title, body, sender: user.uid, sentAt: firebase.firestore.FieldValue.serverTimestamp()});
        status.textContent = 'تم إرسال الإشعار لجميع المنسوبين.';
        form.elements.title.disabled = true;
        form.elements.body.disabled = true;
      } catch (error) {
        const saved = await pending.ref.get({source:'server'}).catch(() => null);
        if (saved?.exists && saved.data().sender === user.uid) {
          status.textContent = 'تم إرسال الإشعار لجميع المنسوبين.';
          form.elements.title.disabled = true;
          form.elements.body.disabled = true;
        } else {
          status.textContent = 'تعذّر إرسال الإشعار. تحقق من الاتصال وصلاحية حساب المدير.';
          submit.disabled = false;
        }
      }
    };
  }

  function start() {
    if (!root.firebase?.apps.length) {
      setTimeout(start, 300);
      return;
    }
    auth = firebase.auth();
    db = firebase.firestore();
    if (send) send.onclick = compose;
    auth.onAuthStateChanged(async user => {
      const turn = ++generation;
      stop?.();
      stop = null;
      if (dialog.open) dialog.close();
      content.replaceChildren();
      if (send) send.hidden = true;
      root.ActionReminders.set('staff-broadcasts', []);
      if (!user) return;
      const deliveredKey = 'staff-broadcasts:' + user.uid;
      let delivered;
      try { delivered = new Set(JSON.parse(localStorage.getItem(deliveredKey) || '[]')); }
      catch (error) { delivered = new Set(); }
      stop = db.collection(collection).orderBy('sentAt', 'desc').limit(40).onSnapshot({includeMetadataChanges:true}, snapshot => {
        if (turn !== generation || snapshot.metadata.fromCache) return;
        root.ActionReminders.set('staff-broadcasts', snapshot.docs.filter(entry => !entry.metadata.hasPendingWrites).map(entry => {
          const message = entry.data();
          return {
            key: user.uid + ':broadcast:' + entry.id,
            label: message.title,
            deviceText: 'لديك إشعار من إدارة المدرسة. افتح المنصة للاطلاع عليه.',
            broadcast: true,
            delivered: delivered.has(entry.id),
            onDelivered: () => {
              delivered.add(entry.id);
              try { localStorage.setItem(deliveredKey, JSON.stringify([...delivered].slice(-40))); }
              catch (error) { /* Device storage is optional. */ }
            },
            open: () => openMessage(message)
          };
        }));
      }, () => {
        if (turn === generation) root.ActionReminders.set('staff-broadcasts', []);
      });
      if (!send) return;
      const access = await db.doc('staffAccess/' + user.uid).get().catch(() => null);
      if (turn === generation && access?.data()?.active === true && access.data().role === -1) send.hidden = false;
    });
  }
  start();
})(window);
