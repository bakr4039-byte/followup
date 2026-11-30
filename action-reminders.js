/* In-account reminders reuse the same authorized records and signature states.
   Also powers the sidebar notification bell (count, list, open, WhatsApp share) and shows a
   device notification for new requests while the platform is in the background, if allowed. */
(function (root) {
  'use strict';
  const groups = new Map();
  let host = null, bell = null, panel = null, expanded = false;
  let notificationDialog = null;
  let notificationView = 'actions';
  const messageDate = new Intl.DateTimeFormat('ar-SA', {calendar:'gregory',dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'});
  let permissionPrompt = null;
  const PROMPT_DISMISSED = 'followup-notification-prompt-dismissed';
  const SEEN = 'reminderSeen';
  // Open the sidebar section that holds the request before opening it, so it is visible.
  function reveal(label) {
    const key = /مساءل/.test(label) ? 'accountability' : /تكليف/.test(label) ? 'assignments' : /إقرار|اطلاع|توقيع/.test(label) ? 'signatures' : '';
    if (!key) return;
    const ids = { assignments: 'vAssignments', signatures: 'vSignatures', accountability: 'vAcc' };
    const b = document.querySelector('.school-sidebar-links [data-workspace-key="' + key + '"]') || document.getElementById(ids[key]);
    if (b && b.closest('.school-sidebar-links')) b.click();
  }
  function act(item, event) { if (!item.broadcast) reveal(item.label); if (item.open) item.open(event); }
  function seen() { try { return new Set(JSON.parse(sessionStorage.getItem(SEEN) || '[]')); } catch (e) { return new Set(); } }
  let notifying = false;
  const actionHash=()=>/^#request-(accountability|signature|assignment)-([A-Za-z0-9_-]{1,128})$/.exec(root.location.hash)?.[0];
  let handledHash=null;
  function openLinkedRequest(items) {
    const hash=actionHash();
    if (!hash || hash===handledHash) return;
    const item=items.find(entry=>entry.route===hash);
    if (!item) return;
    handledHash=hash;
    queueMicrotask(()=>{
      if(actionHash()!==hash)return;
      root.history.replaceState(root.history.state,'',root.location.pathname+root.location.search);
      item.open?.();
    });
  }
  root.addEventListener('hashchange',()=>{handledHash=null;openLinkedRequest(Array.from(groups.values()).flat());});
  async function showDeviceNotification(title, body, tag, route) {
    const options = {
      body, tag, icon: 'assets/icon-192.png', badge: 'assets/icon-192.png',
      lang: 'ar', dir: 'rtl', data: { url: root.location.pathname + (route || '') }
    };
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active) {
      await registration.showNotification(title, options);
    } else {
      const notification = new Notification(title, options);
      notification.onclick = () => { if(route)root.location.hash=route;root.focus(); };
    }
  }
  async function notifyNew(items) {
    if (notifying || root.Notification?.permission !== 'granted') return;
    const known = seen();
    const fresh = items.filter(item => !item.delivered && !(item.broadcast && root.StaffPush?.enabled) && !known.has(item.key || item.label));
    if (!fresh.length) return;
    notifying = true;
    try {
      const body = fresh.length === 1 && fresh[0].deviceText
        ? fresh[0].deviceText
        : 'افتح حسابك في المنصة للاطلاع على الإشعارات.';
      const specific=fresh.filter(item=>/^#request-(accountability|signature|assignment)-[A-Za-z0-9_-]{1,128}$/.test(item.route||''));
      for(const item of specific){
        await showDeviceNotification('ثانوية الصحافة · إشعارات المتابعة',
          'لديك طلب يحتاج إجراء. افتح الإشعار للانتقال إلى الطلب.',item.route.slice(1),item.route);
        known.add(item.key||item.label);
        item.onDelivered?.();
      }
      const general=fresh.filter(item=>!specific.includes(item));
      if(general.length)await showDeviceNotification('ثانوية الصحافة · إشعارات المتابعة', body, 'reminders');
      general.forEach(item => { known.add(item.key || item.label); item.onDelivered?.(); });
      try { sessionStorage.setItem(SEEN, JSON.stringify(Array.from(known).slice(-200))); } catch (e) {}
    } catch (e) {
      // Leave reminders unread so a later refresh can retry delivery.
    } finally {
      notifying = false;
      if (items.length && Array.from(groups.values()).flat().some(item => !items.includes(item) && !item.delivered && !(item.broadcast && root.StaffPush?.enabled) && !known.has(item.key || item.label))) {
        notifyNew(Array.from(groups.values()).flat());
      }
    }
  }
  function showNotificationDialog() {
    if (!panel || notificationDialog?.open) return;
    if (!notificationDialog) {
      notificationDialog = document.createElement('dialog');
      notificationDialog.dir = 'rtl';
      notificationDialog.setAttribute('aria-label', 'الإشعارات');
      notificationDialog.style.cssText = 'box-sizing:border-box;width:min(34rem,calc(100% - 24px));max-height:80vh;overflow:auto;padding:16px;border:1px solid #568176;border-radius:16px;background:#123e36;color:#fff;z-index:2000';
      const heading = document.createElement('h2');
      heading.textContent = 'الإشعارات';
      heading.style.margin = '0 0 12px';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'nc-enable';
      close.textContent = 'إغلاق';
      close.onclick = () => notificationDialog.close();
      notificationDialog.append(heading, close);
      notificationDialog.addEventListener('close', () => {
        setExpanded(false);
        bell.after(panel);
        document.querySelector('.school-bottom-bar [data-bell]')?.focus();
      });
      document.body.append(notificationDialog);
    }
    notificationDialog.insertBefore(panel, notificationDialog.lastElementChild);
    setExpanded(true);
    notificationDialog.showModal();
  }

  function setExpanded(value) {
    expanded = value;
    panel.hidden = !value;
    bell.setAttribute('aria-expanded', String(value));
  }

  function paintPermissionPrompt() {
    const signedIn = root.firebase?.apps?.length && root.firebase.auth().currentUser;
    let dismissed = false;
    try { dismissed = localStorage.getItem(PROMPT_DISMISSED) === '1'; } catch (error) {}
    if (!signedIn || dismissed || root.StaffPush?.enabled) {
      permissionPrompt?.remove();
      permissionPrompt = null;
      return;
    }
    if (permissionPrompt?.isConnected) return;
    permissionPrompt = document.createElement('section');
    permissionPrompt.dir = 'rtl';
    permissionPrompt.setAttribute('aria-label', 'تفعيل تنبيهات المنصة');
    permissionPrompt.style.cssText = 'max-width:1100px;margin:12px auto;padding:12px 16px;border:1px solid #8bb9a6;border-radius:12px;background:#e9f7ef;color:#123e36';
    const text = document.createElement('p');
    text.style.margin = '0 0 8px';
    text.textContent = 'فعّل تنبيهات المنصة على هذا الجهاز لتصلك إشعارات المدرسة حتى بعد إغلاق الصفحة.';
    const enable = document.createElement('button');
    enable.type = 'button';
    enable.textContent = 'إعداد تنبيهات الجهاز';
    enable.onclick = showNotificationDialog;
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.style.marginInlineStart = '8px';
    dismiss.textContent = 'لاحقًا';
    dismiss.onclick = () => {
      try { localStorage.setItem(PROMPT_DISMISSED, '1'); } catch (error) {}
      permissionPrompt?.remove();
    };
    permissionPrompt.append(text, enable, dismiss);
    const current=permissionPrompt;
    root.setTimeout(()=>{if(current.isConnected)dismiss.click();},18000);
    const account = document.getElementById('account');
    (account || document.body).prepend(permissionPrompt);
  }

  function ensureBell() {
    const links = document.querySelector('.school-sidebar-links');
    const recorderHeader = root.AccountabilityRecorder
      ? document.getElementById('acClose')?.closest('.drawer-head')
      : null;
    if (!links && !recorderHeader) return false;
    if (bell && bell.isConnected) return true;
    let shortcut = document.getElementById('managerNotificationShortcut');
    if (document.getElementById('sendStaffNotification') && !shortcut) {
      shortcut = document.createElement('button');
      shortcut.type = 'button';
      shortcut.id = 'managerNotificationShortcut';
      shortcut.textContent = 'الإشعارات';
      shortcut.setAttribute('aria-controls', 'notifyPanel');
      shortcut.onclick = showNotificationDialog;
      const primary = document.getElementById('sendStaffNotification');
      shortcut.hidden = primary.hidden;
      new MutationObserver(() => {
        shortcut.hidden = primary.hidden;
      }).observe(primary,{attributes:true,attributeFilter:['hidden']});
      document.body.append(shortcut);
    }
    bell = document.createElement('button');
    bell.type = 'button'; bell.id = 'notifyBell'; bell.className = 'nc-bell';
    bell.setAttribute('aria-controls', 'notifyPanel'); bell.setAttribute('aria-expanded', 'false');
    panel = document.createElement('div');
    panel.id = 'notifyPanel'; panel.className = 'nc-panel'; panel.hidden = true;
    bell.addEventListener('click', event => {
      event.stopPropagation();
      if (root.matchMedia('(max-width: 760px)').matches) showNotificationDialog();
      else setExpanded(!expanded);
    });
    panel.addEventListener('click', (e) => e.stopPropagation());
    const home = document.getElementById('schoolHomeLink');
    if (links && home?.parentElement === links) home.after(bell, panel);
    else (links || recorderHeader).prepend(bell, panel);
    return true;
  }
  function paintBell(items) {
    if (!ensureBell()) return;
    const n = items.filter(item => !item.broadcast).length;
    bell.replaceChildren();
    const label = document.createElement('span'); label.textContent = 'الإشعارات'; bell.appendChild(label);
    if (n) { const c = document.createElement('b'); c.className = 'nc-count'; c.textContent = String(n); bell.appendChild(c); }
    bell.setAttribute('aria-label', 'الإشعارات' + (n ? '، ' + n + ' تحتاج إجراء' : ''));
    const toggle = document.getElementById('schoolSidebarToggle');
    if (toggle) { if (n) toggle.dataset.count = String(n); else delete toggle.dataset.count; }
    panel.replaceChildren();
    const views = document.createElement('div');
    views.className = 'nc-actions';
    for (const [key, title] of [['actions','إجراءاتي'],['inbox','الرسائل الواردة']]) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.textContent = title;
      tab.setAttribute('aria-pressed', String(notificationView === key));
      tab.onclick = () => {
        notificationView = key;
        paintBell(items);
        panel.querySelector('[aria-pressed="true"]')?.focus();
      };
      views.append(tab);
    }
    panel.append(views);
    const visible = items.filter(item => Boolean(item.broadcast) === (notificationView === 'inbox'));
    if (!visible.length) { const p = document.createElement('p'); p.className = 'nc-empty'; p.textContent = notificationView === 'inbox' ? 'لا توجد رسائل واردة.' : 'لا توجد إشعارات تحتاج إجراء.'; panel.appendChild(p); }
    for (const item of visible) {
      const row = document.createElement('div'); row.className = 'nc-item';
      const text = document.createElement('p'); text.textContent = item.label; row.appendChild(text);
      if (item.sentAt instanceof Date && Number.isFinite(item.sentAt.getTime())) {
        const time = document.createElement('time');
        time.dateTime = item.sentAt.toISOString();
        time.textContent = messageDate.format(item.sentAt);
        row.append(time);
      }
      const actions = document.createElement('div'); actions.className = 'nc-actions';
      const go = document.createElement('button'); go.type = 'button'; go.textContent = 'فتح';
      go.onclick = event => {
        if (notificationDialog?.open) notificationDialog.close();
        setExpanded(false);
        act(item, event);
      };
      const wa = document.createElement('a'); wa.textContent = 'واتساب'; wa.target = '_blank'; wa.rel = 'noopener';
      wa.href = 'https://wa.me/?text=' + encodeURIComponent(item.label + '\n' + root.location.origin + root.location.pathname);
      actions.append(go); if (!item.broadcast && !item.lessonManager) actions.append(wa); row.appendChild(actions); panel.appendChild(row);
    }
    const en = document.createElement('button');
    en.type = 'button'; en.className = 'nc-enable';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    if (!root.Notification) {
      status.textContent = 'لتلقي تنبيهات الآيفون، أضف المنصة إلى الشاشة الرئيسية وافتحها من هناك.';
    } else if (Notification.permission === 'denied') {
      status.textContent = 'تنبيهات الجهاز محظورة. اسمح بالإشعارات في إعدادات الموقع.';
    } else {
      en.textContent = root.StaffPush?.enabled ? 'اختبار تنبيهات الجهاز' : 'تفعيل تنبيهات الجهاز';
      en.onclick = async () => {
        try {
          en.disabled = true;
          if (!root.StaffPush?.enabled) await root.StaffPush.enable();
          await showDeviceNotification('اختبار تنبيهات المنصة', 'تم تفعيل تنبيهات الجهاز.', 'followup-test');
          en.textContent = 'اختبار تنبيهات الجهاز';
          paintPermissionPrompt();
          status.textContent = 'سُجّل هذا الجهاز لتنبيهات المنصة. أُرسل تنبيه محلي للتأكد من إمكانية عرضها.';
          notifyNew(Array.from(groups.values()).flat());
        } catch (e) {
          status.textContent = e.message || 'تعذّر تفعيل تنبيهات الجهاز.';
        } finally {
          en.disabled = false;
        }
      };
      panel.appendChild(en);
    }
    panel.appendChild(status);
  }
  function paint() {
    const items = Array.from(groups.values()).flat();
    paintBell(items);
    paintPermissionPrompt();
    notifyNew(items);
    openLinkedRequest(items);
    const requests = items.filter(item => !item.broadcast);
    if (!host && !requests.length) return;
    if (!host) {
      host = document.createElement('section');
      host.id = 'actionReminders';
      host.dir = 'rtl';
      host.setAttribute('aria-label', 'طلبات تحتاج إجراء منك');
      host.style.cssText = 'margin:16px auto;padding:18px;max-width:1100px;background:#fff6df;color:#573b09;border:2px solid #c7922d;border-radius:16px;position:relative;z-index:20';
      const account = document.getElementById('account');
      const upcoming = document.getElementById('teacherUpcoming');
      if (upcoming) upcoming.after(host);
      else (account || document.body).prepend(host);
    }
    host.hidden = !requests.length;
    host.replaceChildren();
    if (!requests.length) return;
    const title = document.createElement('h3');
    title.style.margin = '0 0 10px';
    title.textContent = 'لديك ' + requests.length + ' طلب يحتاج إجراء منك';
    title.setAttribute('role', 'status');
    host.appendChild(title);
    const note = document.createElement('p');
    note.textContent = 'تظهر الطلبات حتى إتمام الرد أو التوقيع أو الإجراء المطلوب.';
    host.appendChild(note);
    for (const item of requests) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.style.cssText = 'display:block;text-align:right;width:100%;margin:8px 0;padding:12px;white-space:normal';
      button.textContent = item.label + ' — فتح الطلب';
      button.onclick = (event) => act(item, event);
      host.appendChild(button);
    }
  }
  root.ActionReminders = {
    set(group, items) { groups.set(group, items); paint(); },
    clear() { groups.clear(); paint(); },
    items() { return Array.from(groups.values()).flat(); }
  };
  if (root.document) new MutationObserver(() => { if ((!bell || !bell.isConnected) && document.querySelector('.school-sidebar-links')) paint(); }).observe(document.documentElement, { childList: true, subtree: true });
})(window);
