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

  const profileCollections = ['employeeProfiles', 'teacherProfiles', 'staffAccess', 'accountabilityRecorders'];
  const dateFormat = new Intl.DateTimeFormat('ar-SA', {
    calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh'
  });

  function action(label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = handler;
    return button;
  }

  const printStyle = document.createElement('style');
  printStyle.textContent = '#staffNotificationPrint{display:none}@media print{body>*{display:none!important}body>#staffNotificationPrint{display:block!important;color:#111;background:#fff}html,body{overflow:visible!important;height:auto!important}#staffNotificationPrint article{break-inside:avoid}}';
  document.head.append(printStyle);

  function printHistory(report) {
    const copy = report.cloneNode(true);
    copy.id = 'staffNotificationPrint';
    copy.dir = 'rtl';
    document.getElementById(copy.id)?.remove();
    document.body.append(copy);
    root.addEventListener('afterprint', () => copy.remove(), {once:true});
    root.print();
  }

  async function readHistory(path, recipient, turn) {
    const query = db.collection(path).orderBy('sentAt', 'desc').limit(40);
    const records = [];
    let cursor;
    while (turn === generation) {
      const page = await (cursor ? query.startAfter(cursor) : query).get({source:'server'});
      records.push(...page.docs.map(doc => ({...doc.data(), recipient})));
      if (page.size < 40) break;
      cursor = page.docs.at(-1);
    }
    return records;
  }

  async function history(manager) {
    const user = auth.currentUser;
    if (!user || (manager && (!send || send.hidden))) return;
    const turn = generation;
    const heading = manager ? 'تقرير الإشعارات المرسلة' : 'سجل الإشعارات الواردة';
    show(heading);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'جارٍ تحميل الإشعارات…';
    content.append(status);

    try {
      const recipients = new Map();
      if (manager) {
        const profiles = await Promise.all(profileCollections.map(path => db.collection(path).get({source:'server'})));
        for (const list of profiles) {
          for (const doc of list.docs) {
            const profile = doc.data();
            const name = profile.name || profile.displayName || profile.username;
            if (name || !recipients.has(doc.id)) recipients.set(doc.id, name || 'حساب منسوب');
          }
        }
        if (!recipients.has(user.uid)) recipients.set(user.uid, 'مدير المدرسة');
      } else {
        recipients.set(user.uid, 'إشعار خاص لك');
      }
      const records = await readHistory(collection, 'جميع المنسوبين', turn);
      const accounts = [...recipients];
      for (let offset = 0; offset < accounts.length; offset += 8) {
        if (turn !== generation || !status.isConnected || !dialog.open) return;
        const batch = await Promise.all(accounts.slice(offset, offset + 8).map(([uid, name]) =>
          readHistory('staffInbox/' + uid + '/messages', name, turn)));
        for (const messages of batch) records.push(...messages);
      }
      if (turn !== generation || !status.isConnected || !dialog.open) return;
      records.sort((a, b) => (b.sentAt?.toMillis() || 0) - (a.sentAt?.toMillis() || 0));
      if (!records.length) {
        status.textContent = 'لا توجد رسائل محفوظة.';
        return;
      }
      const report = document.createElement('section');
      const title = document.createElement('h2');
      title.textContent = heading;
      report.append(title);
      for (const message of records) {
        const entry = document.createElement('article');
        entry.style.cssText = 'border-block-end:1px solid #bedad0;padding:10px 0;overflow-wrap:anywhere';
        const subject = document.createElement('h3');
        subject.textContent = message.title;
        const details = document.createElement('p');
        const date = message.sentAt?.toDate();
        details.textContent = message.recipient + (date ? ' · ' + dateFormat.format(date) : '');
        const body = document.createElement('p');
        body.style.whiteSpace = 'pre-wrap';
        body.textContent = message.body;
        entry.append(subject, details, body);
        report.append(entry);
      }
      status.textContent = 'عدد الرسائل: ' + records.length;
      if (manager) content.append(action('طباعة التقرير', () => printHistory(report)));
      content.append(report);
    } catch (error) {
      if (turn === generation && status.isConnected) {
        status.textContent = 'تعذّر تحميل السجل. تحقق من الاتصال وحاول مرة أخرى.';
      }
    }
  }

  const reportButton = send && action('تقرير الإشعارات المرسلة', () => history(true));
  if (reportButton) {
    reportButton.className = send.className;
    reportButton.hidden = true;
    send.after(reportButton);
  }

  const inboxButton = action('سجل الرسائل الواردة', () => {
    const mobileDialog = inboxButton.closest('dialog');
    if (mobileDialog?.open) mobileDialog.close();
    history(false);
  });
  inboxButton.className = 'nc-enable';
  new MutationObserver(() => {
    const panel = document.getElementById('notifyPanel');
    if (panel && auth?.currentUser && inboxButton.parentElement !== panel) panel.prepend(inboxButton);
    if (!auth?.currentUser && inboxButton.isConnected) inboxButton.remove();
  }).observe(document.body, {childList:true, subtree:true});

  function normalizeWhatsAppNumber(value) {
    const digits = String(value || '')
      .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[\s().-]/g, '');
    if (/^05\d{8}$/.test(digits)) return '966' + digits.slice(1);
    if (/^5\d{8}$/.test(digits)) return '966' + digits;
    const international = digits.replace(/^(?:\+|00)/, '');
    return /^9665\d{8}$/.test(international) || /^(?:\+|00)[1-9]\d{7,14}$/.test(digits)
      ? international : '';
  }

  function composeWhatsApp() {
    if (!auth.currentUser || !send || send.hidden) return;
    show('إرسال واتساب يدوي');
    const form = document.createElement('form');
    form.innerHTML = '<label>المنسوب<select name="recipient" required style="display:block;width:100%"><option value="">اختر المنسوب</option></select></label>' +
      '<label>نص الرسالة<textarea name="message" required rows="5" maxlength="4000" style="display:block;width:100%"></textarea></label>' +
      '<p>يفتح واتساب بالنص جاهزًا. راجع حساب الإرسال واضغط إرسال في واتساب أعمال.</p>' +
      '<button type="submit" disabled>فتح المحادثة</button><p role="status">جارٍ تحميل المنسوبين…</p>';
    content.append(form);
    const recipient = form.elements.recipient;
    const status = form.querySelector('[role="status"]');
    const open = form.querySelector('button');
    loadRecipients(recipient, true).then(() => {
      status.textContent = recipient.options.length > 1 ? '' : 'لا توجد أرقام جوال مسجلة للمنسوبين.';
      open.disabled = recipient.options.length <= 1;
    }).catch(() => { status.textContent = 'تعذّر تحميل المنسوبين. حاول مرة أخرى.'; });
    form.onsubmit = event => {
      event.preventDefault();
      if (!auth.currentUser || send.hidden) return;
      const number = recipient.selectedOptions[0]?.dataset.phone;
      const message = form.elements.message.value.trim();
      if (!number || !message) {
        status.textContent = 'اختر المنسوب واكتب نص الرسالة.';
        return;
      }
      root.open('https://wa.me/' + number + '?text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
    };
  }

  const whatsappButton = send && action('إرسال واتساب يدوي', composeWhatsApp);
  if (whatsappButton) {
    whatsappButton.className = send.className;
    whatsappButton.hidden = true;
    send.after(whatsappButton);
  }

  async function loadRecipients(select, whatsappOnly = false) {
    const sources = profileCollections;
    const lists = await Promise.all(sources.map(path => db.collection(path).where('active', '==', true).get()));
    const recipients = new Map();
    const disabled = new Set();
    const phones = new Map();
    for (const list of lists) {
      for (const profile of list.docs) {
        const data = profile.data();
        if (data.loginDisabled) disabled.add(profile.id);
        if (whatsappOnly && !phones.has(profile.id)) {
          const phone = [data.phone, data.mobile, data.phoneNumber, data.whatsapp].map(normalizeWhatsAppNumber).find(Boolean);
          if (phone) phones.set(profile.id, phone);
        }
        const name = data.name || data.displayName || data.username;
        if (name && !recipients.has(profile.id)) recipients.set(profile.id, name);
      }
    }
    for (const [uid, name] of [...recipients].sort((a, b) => a[1].localeCompare(b[1], 'ar'))) {
      if (disabled.has(uid) || (whatsappOnly && !phones.has(uid))) continue;
      const option = new Option(name, uid);
      if (whatsappOnly) option.dataset.phone = phones.get(uid);
      select.add(option);
    }
  }

  function compose() {
    const user = auth.currentUser;
    if (!user) return;
    show('إرسال إشعار للمنسوبين');
    const form = document.createElement('form');
    form.innerHTML = '<label>المستلم<select name="recipient" style="display:block;width:100%"><option value="">جميع المنسوبين</option></select></label>' +
      '<label>عنوان الإشعار<input name="title" required maxlength="120" style="display:block;width:100%"></label>' +
      '<label>نص الإشعار<textarea name="body" required maxlength="1000" rows="5" style="display:block;width:100%"></textarea></label>' +
      '<button type="submit">إرسال الإشعار</button><p role="status"></p>';
    content.append(form);
    const submit = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    const recipientField = form.elements.recipient;
    loadRecipients(recipientField).catch(() => {
      if (!status.textContent) status.textContent = 'تعذّر تحميل قائمة المنسوبين. يمكنك الإرسال للجميع.';
    });
    // Reuse the same ID if a failed acknowledgement causes the manager to retry.
    let pending;
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled || auth.currentUser?.uid !== user.uid) return;
      const values = new FormData(form);
      const title = values.get('title').trim();
      const body = values.get('body').trim();
      const recipient = values.get('recipient');
      if (!title || !body) {
        status.textContent = 'اكتب عنوان الإشعار ونصه.';
        return;
      }
      if (!pending || pending.title !== title || pending.body !== body || pending.recipient !== recipient) {
        const path = recipient ? 'staffInbox/' + recipient + '/messages' : collection;
        pending = {title, body, recipient, ref: db.collection(path).doc()};
      }
      submit.disabled = true;
      status.textContent = 'جارٍ إرسال الإشعار…';
      try {
        await pending.ref.set({title, body, sender: user.uid, sentAt: firebase.firestore.FieldValue.serverTimestamp()});
        status.textContent = recipient ? 'تم إرسال الإشعار إلى المنسوب المحدد.' : 'تم إرسال الإشعار لجميع المنسوبين.';
        form.elements.title.disabled = true;
        form.elements.body.disabled = true;
        recipientField.disabled = true;
      } catch (error) {
        const saved = await pending.ref.get({source:'server'}).catch(() => null);
        if (saved?.exists && saved.data().sender === user.uid) {
          status.textContent = recipient ? 'تم إرسال الإشعار إلى المنسوب المحدد.' : 'تم إرسال الإشعار لجميع المنسوبين.';
          form.elements.title.disabled = true;
          form.elements.body.disabled = true;
          recipientField.disabled = true;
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
      if (send) { send.hidden = true; reportButton.hidden = true; whatsappButton.hidden = true; }
      root.ActionReminders.set('staff-broadcasts', []);
      root.ActionReminders.set('staff-inbox', []);
      await root.StaffPush.accountChanged(user).catch(() => {});
      if (turn !== generation || !user) return;
      const deliveredKey = 'staff-broadcasts:' + user.uid;
      let delivered;
      try { delivered = new Set(JSON.parse(localStorage.getItem(deliveredKey) || '[]')); }
      catch (error) { delivered = new Set(); }
      const subscribe = (path, group) => db.collection(path).orderBy('sentAt', 'desc').limit(40).onSnapshot({includeMetadataChanges:true}, snapshot => {
        if (turn !== generation || snapshot.metadata.fromCache) return;
        root.ActionReminders.set(group, snapshot.docs.filter(entry => !entry.metadata.hasPendingWrites).map(entry => {
          const message = entry.data();
          return {
            key: user.uid + ':' + group + ':' + entry.id,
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
        if (turn === generation) root.ActionReminders.set(group, []);
      });
      const unsubscribeBroadcasts = subscribe(collection, 'staff-broadcasts');
      const unsubscribeInbox = subscribe('staffInbox/' + user.uid + '/messages', 'staff-inbox');
      stop = () => { unsubscribeBroadcasts(); unsubscribeInbox(); };
      if (!send) return;
      const access = await db.doc('staffAccess/' + user.uid).get().catch(() => null);
      if (turn === generation && access?.data()?.active === true && access.data().role === -1) { send.hidden = false; reportButton.hidden = false; whatsappButton.hidden = false; }
    });
  }
  start();
})(window);
