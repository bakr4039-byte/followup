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

  function receiptFor(ref, uid, personal) {
    return ref.collection('receipts').doc(personal ? 'opened' : uid);
  }

  async function markOpened(message, uid) {
    const receipt = receiptFor(message.ref, uid, message.personal);
    await db.runTransaction(async transaction => {
      const saved = await transaction.get(receipt);
      if (auth.currentUser?.uid !== uid) throw Error('Account changed');
      if (!saved.exists) transaction.set(receipt,{openedAt:firebase.firestore.FieldValue.serverTimestamp()});
    });
  }

  const assignmentKind = ref => /^assignment-(duty|coverage)-/.exec(ref?.id||'')?.[1];

  async function addAssignmentActions(target,ref) {
    const kind=assignmentKind(ref), uid=auth.currentUser?.uid;
    if(!kind||!uid)return;
    const receipt=ref.collection('receipts').doc('accepted');
    const button=action('استلمت التكليف',async()=>{
      if(auth.currentUser?.uid!==uid)return;
      button.disabled=true;
      try {
        await db.runTransaction(async tx=>{
          const previous=await tx.get(receipt);
          if(auth.currentUser?.uid!==uid)throw Error('Account changed');
          if(!previous.exists)tx.set(receipt,{acceptedAt:firebase.firestore.FieldValue.serverTimestamp()});
        });
        button.textContent='تم تأكيد الاستلام';
      } catch(error) {
        button.textContent='تعذّر التأكيد. حاول مجددًا';
        button.disabled=false;
      }
    });
    button.disabled=true;
    const targetKey=/^assignment-(?:duty|coverage)-([A-Za-z0-9_-]{1,100})~/.exec(ref.id)?.[1];
    const link=document.createElement('a');
    link.href=kind==='duty'?'#myDutyPanel':'#lessons';
    link.textContent=targetKey?'فتح التكليف':kind==='duty'?'فتح المناوبات':'فتح الجدول';
    link.onclick=event=>{
      if(targetKey){
        const openExact=kind==='duty'?root.WrittenDuties?.openAssignment:root.openCoverageAssignment;
        if(openExact?.(targetKey)){event.preventDefault();dialog.close();return;}
      }
      const key=kind==='duty'?'duty':'schedule';
      const destination=document.querySelector('[data-workspace-key="'+key+'"]:not([hidden])')||
        document.getElementById(kind==='duty'?'myDutyPanel':'lessons');
      if(!destination)return;
      event.preventDefault();
      dialog.close();
      if(destination.matches('button'))destination.click();
      else destination.scrollIntoView({block:'start'});
    };
    target.append(button,document.createTextNode(' '),link);
    try{
      const saved=await receipt.get({source:'server'});
      if(saved.exists)button.textContent='تم تأكيد الاستلام';
      else button.disabled=false;
    }catch(error){button.disabled=false;}
  }

  function deviceConfirmation(entry, ref) {
    if (!/^device-test-/.test(ref?.id||'')) return;
    const receipt=ref.collection('receipts').doc('device-test-confirmed'), owner=auth.currentUser?.uid;
    if(!owner)return;
    const button=action('ظهر التنبيه على جهازي',async()=>{
      if(auth.currentUser?.uid!==owner)return;
      button.disabled=true;
      try{
        await db.runTransaction(async tx=>{
          const saved=await tx.get(receipt);
          if(auth.currentUser?.uid!==owner)throw Error('Account changed');
          if(!saved.exists)tx.set(receipt,{confirmedAt:firebase.firestore.FieldValue.serverTimestamp()});
        });
        button.textContent='تم تأكيد ظهور التنبيه';
      }catch(error){button.disabled=false;}
    });
    entry.append(button);
    receipt.get({source:'server'}).then(saved=>{
      if(saved.exists){button.disabled=true;button.textContent='تم تأكيد ظهور التنبيه';}
    }).catch(()=>{});
  }

  async function testDevice() {
    const owner=auth?.currentUser?.uid;
    if(!owner)return;
    show('اختبار إشعار الجهاز');
    const note=document.createElement('p');
    note.setAttribute('role','status');
    note.textContent='يُرسل الاختبار لحسابك فقط، وقد يظهر على أجهزتك المسجّلة.';
    const sendTest=action('إرسال إشعار اختبار',async()=>{
      if(sendTest.disabled||auth.currentUser?.uid!==owner)return;
      sendTest.disabled=true;
      try{
        const readiness=await db.doc('staffPushReadiness/'+owner).get({source:'server'});
        if(!readiness.exists)throw Error('فعّل إشعارات المنصة على جهازك أولًا.');
        const device=readiness.data();
        const inbox=db.collection('staffInbox/'+owner+'/messages');
        const ref=inbox.doc('device-test-'+inbox.doc().id);
        const test=db.doc('staffPushTests/'+owner);
        await db.runTransaction(async tx=>{
          const previous=await tx.get(test);
          if(auth.currentUser?.uid!==owner)throw Error('تغيّر الحساب.');
          if(previous.data()?.sentAt?.toMillis()>Date.now()-60000)throw Error('انتظر دقيقة بين كل اختبارين.');
          const at=firebase.firestore.FieldValue.serverTimestamp();
          tx.set(test,{messageId:ref.id,sentAt:at});
          tx.set(ref,{title:'اختبار إشعار الجهاز',body:'هذه رسالة اختبار خاصة بحسابك.',sender:owner,sentAt:at});
        });
        const saved=await ref.get({source:'server'});
        note.textContent='سُجّل الاختبار في الوارد '+dateFormat.format(saved.data().sentAt.toDate())+
          (device.verifiedAt?' · آخر تحقق من جهاز مسجّل '+dateFormat.format(device.verifiedAt.toDate()):'');
        deviceConfirmation(content,ref);
      }catch(error){
        note.textContent=error.code?'تعذّر إرسال الاختبار. تحقق من تفعيل الإشعارات ثم حاول بعد دقيقة.':error.message;
        sendTest.disabled=false;
      }
    });
    content.append(note,sendTest);
  }

  function openMessage(message, ref, personal = true) {
    if (ref && auth.currentUser) markOpened({...message,ref,personal}, auth.currentUser.uid).catch(() => {});
    show(message.title);
    const body = document.createElement('p');
    body.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere';
    body.textContent = message.body;
    content.append(body);
    if(personal){addAssignmentActions(content,ref);deviceConfirmation(content,ref);}
    if(personal&&/^request-(accountability|signature|assignment)-[A-Za-z0-9_-]{1,128}$/.test(ref?.id||'')){
      content.append(action('فتح الطلب',()=>{dialog.close();root.location.hash=ref.id;}));
    }
    const recording = /^record-(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)$/.exec(ref?.id || '');
    if (recording) {
      const url = new URL('index.html',root.location.href);
      url.searchParams.set('recordWeek',recording[1]);
      url.searchParams.set('recordLesson',recording[2]);
      const link = document.createElement('a');
      link.href = url.href;
      link.textContent = 'فتح الحصة للرصد';
      content.append(link);
    }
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
      records.push(...page.docs.map(doc => ({...doc.data(), recipient, ref:doc.ref, personal:path !== collection, lesson:doc.id.startsWith('lesson-')})));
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
      const filter = document.createElement('fieldset');
      filter.innerHTML = '<legend>فلترة التقرير</legend><label>من <input type="date" name="from"></label> <label>إلى <input type="date" name="to"></label> <label>المنسوب <select name="recipient"><option value="">الكل</option></select></label> <label>النوع <select name="type"><option value="">الكل</option><option value="lesson">تنبيه حصة</option><option value="personal">خاص</option><option value="general">عام</option></select></label>';
      if (!manager) {
        filter.querySelector('[name=recipient]').parentElement.hidden = true;
        const readLabel = document.createElement('label');
        readLabel.textContent = 'الاطلاع ';
        const readSelect = document.createElement('select');
        readSelect.name = 'read';
        readSelect.add(new Option('كل الرسائل',''));
        readSelect.add(new Option('غير مقروءة','unread'));
        readSelect.add(new Option('تم الاطلاع','read'));
        readLabel.append(readSelect);
        filter.append(readLabel);
        // Limit concurrency while checking saved receipts across devices.
        for (let offset = 0; offset < records.length; offset += 12) {
          if (turn !== generation || !status.isConnected || !dialog.open) return;
          await Promise.all(records.slice(offset,offset+12).map(async message => {
            try {
              message.read = (await receiptFor(message.ref,user.uid,message.personal).get({source:'server'})).exists;
            } catch (error) { message.read = null; }
          }));
        }
        if (turn !== generation || !status.isConnected || !dialog.open) return;
      }
      content.append(filter);
      if (manager) {
        const recipient = filter.querySelector('[name=recipient]');
        for (const name of [...new Set(records.map(item => item.recipient))].sort((a,b) => a.localeCompare(b,'ar'))) {
          recipient.add(new Option(name,name));
        }
      }
      const rows = [];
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
        entry.append(subject, details);
        rows.push({entry,message});
        report.append(entry);
        if (manager) {
          entry.append(body,action('تقرير التسليم والاطلاع',() => receiptReport(message)));
          continue;
        }
        const readStatus = document.createElement('p');
        const paintRead = () => { readStatus.textContent = message.read === null ? 'حالة الاطلاع غير متاحة' : message.read ? 'تم الاطلاع' : 'غير مقروءة'; };
        paintRead();
        body.hidden = !message.read;
        const open = action('فتح الرسالة وتسجيل الاطلاع', async () => {
          body.hidden = false;
          open.disabled = true;
          try {
            await markOpened(message,user.uid);
            message.read = true;
          } catch (error) { message.read = null; }
          if (turn !== generation || !entry.isConnected) return;
          paintRead();
          open.disabled = message.read === true;
          filtered();
        });
        open.hidden = message.read === true;
        entry.append(readStatus,body,open);
        if(message.personal){
          addAssignmentActions(entry,message.ref);
          deviceConfirmation(entry,message.ref);
          if(/^request-(accountability|signature|assignment)-[A-Za-z0-9_-]{1,128}$/.test(message.ref.id))
            entry.append(action('فتح الطلب',()=>{dialog.close();root.location.hash=message.ref.id;}));
        }
      }
      const tableDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
      function filtered() {
        const {value:from} = filter.querySelector('[name=from]');
        const {value:to} = filter.querySelector('[name=to]');
        const {value:recipient} = filter.querySelector('[name=recipient]');
        const {value:type} = filter.querySelector('[name=type]');
        const read = filter.querySelector('[name=read]')?.value;
        let total = 0;
        for (const {entry,message} of rows) {
          const date = message.sentAt?.toDate();
          const parts = date && tableDate.formatToParts(date);
          const key = parts ? ['year','month','day'].map(part => parts.find(item => item.type === part).value).join('-') : '';
          const category = message.lesson ? 'lesson' : message.personal ? 'personal' : 'general';
          entry.hidden = Boolean((from && (!key || key < from)) || (to && (!key || key > to)) ||
            (recipient && message.recipient !== recipient) || (type && type !== category) ||
            (read === 'read' && message.read !== true) || (read === 'unread' && message.read !== false));
          if (!entry.hidden) total++;
        }
        status.textContent = 'عدد الرسائل: ' + total;
      }
      filter.addEventListener('change',filtered);
      if (manager) {
        content.append(action('طباعة النتائج الظاهرة', () => {
          const copy = report.cloneNode(true);
          copy.querySelectorAll('article[hidden]').forEach(row => row.remove());
          printHistory(copy);
        }));
      }
      filtered();
      content.append(report);
    } catch (error) {
      if (turn === generation && status.isConnected) {
        status.textContent = 'تعذّر تحميل السجل. تحقق من الاتصال وحاول مرة أخرى.';
      }
    }
  }

  const confirmationMinutes=60;
  function confirmationDeadline(message){return new Date(message.sentAt.toMillis()+confirmationMinutes*60000);}
  async function loadUnconfirmed(since,until,alive,overdueOnly){
      const accounts=document.createElement('select');
      await loadRecipients(accounts);
      const rows=[];
      const users=[...accounts.options];
      for(let offset=0;offset<users.length;offset+=5){
        if(!alive())return;
        await Promise.all(users.slice(offset,offset+5).map(async account=>{
          let query=db.collection('staffInbox/'+account.value+'/messages').where('sentAt','>=',since);
          if(until)query=query.where('sentAt','<',until);
          const base=query.orderBy('sentAt','desc').limit(40);
          let cursor;
          while(alive()){
            const batch=await (cursor?base.startAfter(cursor):base).get({source:'server'});
            const overdue=batch.docs.filter(doc=>assignmentKind(doc.ref)&&(!overdueOnly||confirmationDeadline(doc.data())<=new Date()));
            await Promise.all(overdue.map(async doc=>{
              if(!(await doc.ref.collection('receipts').doc('accepted').get({source:'server'})).exists)rows.push({...doc.data(),ref:doc.ref,recipient:account.text,personal:true});
            }));
            if(batch.size<40)break;
            cursor=batch.docs.at(-1);
          }
        }));
      }
    return rows;
  }
  if(send)root.unconfirmedStaffAssignmentsForDate=async(date,alive)=>{
    const owner=auth.currentUser?.uid;
    if(!owner||send.hidden)throw Error('متاح للمدير فقط.');
    const since=new Date(date+'T00:00:00+03:00');
    const active=()=>alive()&&!send.hidden&&auth.currentUser?.uid===owner;
    const rows=await loadUnconfirmed(since,new Date(+since+86400000),active,false);
    if(!active())throw Error('تغيّر الحساب.');
    return rows;
  };
  async function overdueConfirmations() {
    const owner=auth.currentUser?.uid;
    if(!owner||send.hidden)return;
    show('تأكيدات التكليف المتأخرة');
    const status=document.createElement('p');
    status.textContent='جارٍ تحميل التكليفات غير المؤكدة خلال آخر ٧ أيام…';
    status.setAttribute('role','status');
    content.append(status);
    const policy=db.doc('config/assignmentEscalationPolicy');
    const settings=document.createElement('fieldset');
    settings.innerHTML='<legend>تصعيد التكليف المتأخر للمدير</legend>'+
      '<label><input type="checkbox" name="enabled"> تفعيل إشعار التصعيد</label> '+
      '<label>دقائق من إرسال التكليف <input name="minutes" type="number" min="61" max="4320" value="120"></label> ';
    const enabled=settings.querySelector('[name=enabled]'), minutes=settings.querySelector('[name=minutes]');
    const policyStatus=document.createElement('p');policyStatus.setAttribute('role','status');
    const save=action('حفظ إعداد التصعيد',async()=>{
      if(auth.currentUser?.uid!==owner||send.hidden)return;
      const value=minutes.valueAsNumber;
      if(!Number.isInteger(value)||value<61||value>4320){policyStatus.textContent='اختر مهلة من 61 إلى 4320 دقيقة.';return;}
      save.disabled=true;
      try{
        await policy.set({enabled:enabled.checked,minutes:value});
        policyStatus.textContent='تم حفظ إعداد التصعيد.';
      }catch(error){policyStatus.textContent='تعذّر حفظ الإعداد.';}
      finally{save.disabled=false;}
    });
    save.disabled=true;
    settings.append(save,policyStatus);content.append(settings);
    Promise.all([policy.get({source:'server'}),db.doc('config/assignmentEscalationService').get({source:'server'})]).then(([doc,service])=>{
      if(!settings.isConnected||auth.currentUser?.uid!==owner)return;
      enabled.checked=doc.data()?.enabled===true;
      minutes.value=String(doc.data()?.minutes||120);
      save.disabled=service.data()?.enabled!==true;
      if(save.disabled)policyStatus.textContent='خدمة التصعيد لم تصبح جاهزة بعد.';
    }).catch(()=>{policyStatus.textContent='تعذّر تحميل إعداد التصعيد.';});
    const alive=()=>status.isConnected&&dialog.open&&auth.currentUser?.uid===owner;
    try{
      const rows=await loadUnconfirmed(new Date(Date.now()-7*86400000),null,alive,true);
      if(!alive())return;
      rows.sort((a,b)=>a.sentAt.toMillis()-b.sentAt.toMillis());
      status.textContent=rows.length?'تكليفات بلا تأكيد بعد مهلة ٦٠ دقيقة: '+rows.length:'لا توجد تأكيدات متأخرة خلال آخر ٧ أيام.';
      for(const row of rows)content.append(action(row.recipient+' · '+row.title+' · '+dateFormat.format(confirmationDeadline(row)),()=>receiptReport(row)));
    }catch(error){if(alive())status.textContent='تعذّر تحميل التأكيدات المتأخرة.';}
  }

  async function receiptReport(message) {
    const owner = auth.currentUser?.uid;
    if (!owner || send.hidden) return;
    show('متابعة تسليم الإشعار والاطلاع');
    const status = document.createElement('p');
    status.textContent = 'جارٍ تحميل حالة الاطلاع…';
    status.setAttribute('role','status');
    content.append(status);
    try {
      let rows, acceptance;
      const delivery=await message.ref.collection('pushDelivery').get({source:'server'}).catch(()=>null);
      const accepted=new Set(delivery?.docs.map(doc=>doc.id)||[]);
      if (message.personal) {
        const receipt = await receiptFor(message.ref,'',true).get({source:'server'});
        rows = [[message.recipient,receipt.data()?.openedAt,message.ref.parent.parent.id]];
        if (assignmentKind(message.ref)) acceptance=await message.ref.collection('receipts').doc('accepted').get({source:'server'});
      } else {
        const accounts = document.createElement('select');
        const [receipts] = await Promise.all([
          message.ref.collection('receipts').get({source:'server'}),loadRecipients(accounts)
        ]);
        const opened = new Map(receipts.docs.map(doc=>[doc.id,doc.data().openedAt]));
        rows = [...accounts.options].map(option => [option.text,opened.get(option.value),option.value]);
        const active = new Set([...accounts.options].map(option=>option.value));
        for (const [uid,date] of opened) if (!active.has(uid)) rows.push(['حساب خارج القائمة النشطة',date,uid]);
        for(const uid of accepted)if(!active.has(uid)&&!opened.has(uid))rows.push(['حساب خارج القائمة النشطة',null,uid]);
      }
      if (!dialog.open || !status.isConnected || auth.currentUser?.uid !== owner) return;
      status.textContent = rows.filter(([,date])=>date).length+' تم الاطلاع · '+rows.filter(([,date])=>!date).length+' دون تسجيل اطلاع';
      const report = document.createElement('section'), title = document.createElement('h2');
      title.textContent = message.title;
      report.append(title,status.cloneNode(true));
      if (!message.personal) report.append(document.createTextNode('يعرض التقرير الحسابات النشطة الآن وإيصالات الاطلاع المسجّلة.'));
      const table = document.createElement('table'), header = table.createTHead().insertRow();
      for (const label of ['المستلم','حفظ الرسالة','قبول مزوّد الإشعار','حالة الاطلاع','الوقت بتوقيت الرياض']) {
        const th=document.createElement('th');th.scope='col';th.textContent=label;header.append(th);
      }
      const body = table.createTBody();
      for (const [name,date,uid] of rows) {
        const row=body.insertRow();
        for (const value of [name,message.personal?'محفوظ في الصندوق':'محفوظ كإشعار عام',accepted.has(uid)?'قُبل طلب الإرسال':delivery?'لا يوجد قبول مسجّل':'تعذّر التحقق',date?'تم الاطلاع':'لم يُسجّل اطلاع',date?dateFormat.format(date.toDate()):'—']) row.insertCell().textContent=value;
      }
      report.append(table);
      if(acceptance) {
        const at=acceptance.data()?.acceptedAt;
        const line=document.createElement('p');
        line.textContent=at?'تم تأكيد الاستلام · '+dateFormat.format(at.toDate()):'لم يُسجّل تأكيد الاستلام · نهاية المهلة '+dateFormat.format(confirmationDeadline(message));
        report.append(line);
        if(!at) content.append(action('إرسال تذكير للمكلّف',async event=>{
          const button=event.currentTarget;
          if(button.disabled||auth.currentUser?.uid!==owner||send.hidden)return;
          const inbox=message.ref.parent;
          const ref=inbox.doc('reminder-'+message.ref.id);
          button.disabled=true;
          try {
            const result=await db.runTransaction(async tx=>{
              const [accepted,reminder]=await Promise.all([tx.get(acceptance.ref),tx.get(ref)]);
              if(accepted.exists)return 'تم تأكيد الاستلام بالفعل.';
              if(reminder.exists)return 'أُرسل تذكير سابقًا.';
              tx.set(ref,{title:'تذكير بتأكيد استلام التكليف',body:('افتح إشعار التكليف لتأكيد الاستلام. '+message.body).slice(0,1000),
                sender:owner,sentAt:firebase.firestore.FieldValue.serverTimestamp()});
              return 'تم إرسال التذكير للمكلّف.';
            });
            status.textContent=result;
          }catch(error){status.textContent='تعذّر إرسال التذكير.';button.disabled=false;}
        }));
      }
      content.append(report,action('طباعة تقرير التسليم والاطلاع',()=>printHistory(report)),action('العودة للتقرير',()=>history(true)));
    } catch(error) {
      if (status.isConnected) status.textContent='تعذّر تحميل حالة الاطلاع.';
    }
  }

  const overdueButton=send&&action('تأكيدات التكليف المتأخرة',overdueConfirmations);
  if(overdueButton){overdueButton.id='staffOverdueConfirmations';overdueButton.hidden=true;overdueButton.className=send.className;send.after(overdueButton);}
  if (send) root.openSentStaffNotificationReport = () => history(true);

  const inboxButton = action('سجل الرسائل الواردة', () => {
    const mobileDialog = inboxButton.closest('dialog');
    if (mobileDialog?.open) mobileDialog.close();
    history(false);
  });
  const testDeviceButton=action('اختبار إشعار الجهاز',testDevice);
  testDeviceButton.className='nc-enable';
  inboxButton.className = 'nc-enable';
  new MutationObserver(() => {
    const panel = document.getElementById('notifyPanel');
    if (panel && auth?.currentUser && inboxButton.parentElement !== panel) panel.prepend(inboxButton,testDeviceButton);
    if (!auth?.currentUser && inboxButton.isConnected){inboxButton.remove();testDeviceButton.remove();}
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

  function scheduleWhatsApp() {
    const owner = auth.currentUser?.uid;
    if (!owner || !send || send.hidden) return;
    show('واتساب الحصص والمناوبات');
    const form = document.createElement('form');
    form.innerHTML = '<label>تاريخ الجدول <input type="date" name="day" required></label> ' +
      '<label>المحتوى <select name="kind"><option value="all">الحصص والمناوبات</option><option value="lessons">الحصص فقط</option><option value="duties">المناوبات فقط</option></select></label> ' +
      '<button type="submit">تجهيز الرسائل</button><p role="status"></p>';
    const results = document.createElement('section');
    const date = form.elements.day;
    const status = form.querySelector('[role="status"]');
    const submit = form.querySelector('button');
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Riyadh', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
    date.value = ['year','month','day'].map(type => parts.find(part => part.type === type).value).join('-');
    content.append(form, results);
    function clear() { results.replaceChildren(); status.textContent = ''; }
    form.addEventListener('change', clear);
    form.onsubmit = async event => {
      event.preventDefault();
      clear();
      const selected = date.value;
      const selectedKind = form.elements.kind.value;
      const dayDate = new Date(selected + 'T12:00:00Z');
      const day = dayDate.getUTCDay();
      if (!Number.isInteger(day)) { status.textContent = 'اختر تاريخًا صحيحًا.'; return; }
      if (day > 4) { status.textContent = 'اليوم المحدد خارج أيام الدوام.'; return; }
      const sunday = new Date(dayDate);
      sunday.setUTCDate(sunday.getUTCDate() - day);
      const week = sunday.toISOString().slice(0, 10);
      submit.disabled = true;
      status.textContent = 'جارٍ قراءة الجداول المعتمدة…';
      try {
        const T = root.SchoolTimetable;
        const D = root.DutyFields;
        const W = root.WrittenDuties;
        const manager = root.__FUACC;
        if (!T || !root.WeekModes || !manager) throw Error('تعذّر تحميل وحدات الجدول. حدّث الصفحة.');
        const get = path => db.doc(path).get({source:'server'});
        const modeDoc = await get('weekModes/' + week);
        const mode = root.WeekModes.dayMode({[week]: modeDoc.data()}, week, day);
        if (mode === 'holiday') { status.textContent = 'اليوم المحدد إجازة في جدول المدرسة.'; return; }
        const lessonsNeeded = selectedKind !== 'duties';
        const dutiesNeeded = selectedKind !== 'lessons' && mode === 'onsite';
        const [teacherList, employeeList, onsite, substitutions, dutyDoc, phoneDoc] = await Promise.all([
          db.collection('teacherProfiles').where('active','==',true).get({source:'server'}),
          dutiesNeeded ? db.collection('employeeProfiles').where('active','==',true).get({source:'server'}) : null,
          lessonsNeeded && mode === 'onsite' ? get('config/subs-onsite-data') : null,
          lessonsNeeded && mode === 'remote' ? get('config/subs-' + week) : null,
          dutiesNeeded ? get('config/subs-duty-written') : null,
          get('config/phones')
        ]);
        if (!dialog.open || !form.isConnected || auth.currentUser?.uid !== owner || date.value !== selected || form.elements.kind.value !== selectedKind) return;

        const notes = [];
        const names = new Map();
        function account(name) {
          if (!names.has(name)) names.set(name, {name, lessons:[], duties:[], phones:new Set()});
          return names.get(name);
        }
        const roster = new Map();
        const configuredPhones = phoneDoc.data()?.phones || {};
        for (const profile of [...teacherList.docs, ...(employeeList?.docs || [])]) {
          const data = profile.data();
          if (data.loginDisabled || !(data.scheduleName || data.name)) continue;
          const name = data.scheduleName || data.name;
          const person = account(name);
          const phone = [data.phone, data.mobile, configuredPhones[name]].map(normalizeWhatsAppNumber).find(Boolean);
          if (phone) person.phones.add(phone);
          for (const alias of [name, data.name].filter(Boolean)) {
            const key = D ? D.norm(alias) : T.norm(alias);
            if (!roster.has(key)) roster.set(key, new Set());
            roster.get(key).add(name);
          }
        }
        function resolve(name) {
          if (names.has(name)) return account(name);
          const matched = roster.get(D ? D.norm(name) : T.norm(name));
          return account(matched?.size === 1 ? [...matched][0] : name);
        }
        const plan = onsite?.data();
        if (lessonsNeeded && mode === 'onsite' && !Array.isArray(plan?.lessons)) notes.push('جدول الحصص الحضورية غير متاح لهذا الاختيار.');
        if (lessonsNeeded) {
          const lessons = mode === 'onsite' ? T.onsiteSessions(plan) : T.remoteSessions(manager.S);
          const replacements = substitutions?.data()?.map || {};
          for (const lesson of lessons.filter(item => item.day === day&&(mode!=='remote'||!['cancelled','merged'].includes(substitutions?.data()?.exceptions?.[item.id]?.kind))).sort((a,b) => a.period-b.period)) {
            const substitute = replacements[lesson.id]?.t;
            const name = substitute || lesson.teacher;
            if (!name) continue;
            const classId = lesson.classIds[0];
            const line = 'الحصة ' + lesson.period + ' | ' + lesson.subject + ' | ' +
              T.classLabel(mode,classId,plan) + ' | ' + (T.periodTime(mode,lesson.period,classId,substitutions?.data()?.times?.[lesson.id]) || 'الوقت غير محدد') +
              (substitute ? ' | انتظار' : '');
            resolve(name).lessons.push(line);
          }
        }
        if (dutiesNeeded) {
          if (!D || !W) throw Error('تعذّر تحميل وحدة المناوبات. حدّث الصفحة.');
          if (dutyDoc.exists) {
            const board = W.decode(dutyDoc.data());
            const number = D.activeWeek(board, dayDate);
            if (number === null) notes.push('لا توجد مناوبات منشورة للأسبوع المحدد.');
            else {
              const cells = D.dayCells(board,selected,day);
              let unresolved = 0;
              for (const cell of cells) {
                if (!cell.canonical) { if (cell.person?.name) unresolved++; continue; }
                const time = T.onsiteDutyTime(cell.part) || cell.time;
                resolve(cell.canonical).duties.push(cell.title + ' | ' + cell.place + (time ? ' | ' + time : ''));
              }
              if (unresolved) notes.push('مناوبات تحتاج ربط أسماء قبل إرسالها: ' + unresolved);
            }
          } else notes.push('جدول المناوبات غير منشور.');
        } else if (selectedKind !== 'lessons') notes.push('اليوم عن بُعد، والمناوبات الحضورية غير مضمّنة.');

        const recipients = [...names.values()].filter(person => person.lessons.length || person.duties.length)
          .sort((a,b) => a.name.localeCompare(b.name,'ar'));
        const phoneOwners = new Map();
        for(const person of recipients)for(const phone of person.phones){
          if(!phoneOwners.has(phone))phoneOwners.set(phone,new Set());
          phoneOwners.get(phone).add(person.name);
        }
        const shared = person => [...person.phones].some(phone=>phoneOwners.get(phone).size>1);
        const ready = recipients.filter(person => person.phones.size === 1 && !shared(person)).length;
        status.textContent = 'جاهزة: ' + ready + ' · تحتاج مراجعة رقم: ' + (recipients.length-ready) +
          ' · أرقام مشتركة: ' + [...phoneOwners.values()].filter(owners=>owners.size>1).length;
        for (const note of notes) {
          const p = document.createElement('p');
          p.textContent = note;
          results.append(p);
        }
        const queue = [];
        if (ready) {
          let next = 0;
          const progress = document.createElement('p');
          progress.setAttribute('role', 'status');
          progress.textContent = 'الرسائل الجاهزة: ' + ready;
          const batch = action('بدء الإرسال للجميع عبر واتساب ويب', () => {
            if (auth.currentUser?.uid !== owner || send.hidden) return;
            const recipient = queue[next++];
            root.open(recipient.url, '_blank', 'noopener,noreferrer');
            progress.textContent = 'آخر محادثة طُلب فتحها: ' + recipient.name + ' (' + next + ' من ' + ready + '). اضغط إرسال في واتساب ويب.';
            batch.disabled = next === ready;
            if (!batch.disabled) batch.textContent = 'فتح محادثة المعلم التالي';
          });
          results.append(batch, progress);
        }
        for (const person of recipients) {
          const card = document.createElement('article');
          card.style.cssText = 'border-top:1px solid #bedad0;padding:10px 0';
          const heading = document.createElement('h3');
          heading.textContent = person.name;
          const preview = document.createElement('details');
          const label = document.createElement('summary');
          label.textContent = 'معاينة الرسالة';
          const body = document.createElement('p');
          body.style.whiteSpace = 'pre-wrap';
          const message = ['السلام عليكم ورحمة الله وبركاته،', person.name + '،', 'جدولكم ليوم ' + selected + ' (' + (mode === 'onsite' ? 'حضوري' : 'عن بُعد') + ')',
            ...(person.lessons.length ? ['', 'الحصص', ...new Set(person.lessons)] : []),
            ...(person.duties.length ? ['', 'المناوبات', ...new Set(person.duties)] : []),
            '', 'ثانوية الصحافة الأهلية'].join('\n');
          body.textContent = message;
          preview.append(label,body);
          card.append(heading,preview);
          const phones = document.createElement('p');
          phones.dir = 'ltr';
          phones.style.textAlign = 'start';
          phones.textContent = [...person.phones].map(number=>'+'+number).join(' / ');
          if(person.phones.size)card.append(phones);
          if (person.phones.size === 1 && !shared(person)) {
            const url = 'https://web.whatsapp.com/send?phone=' + [...person.phones][0] + '&text=' + encodeURIComponent(message);
            queue.push({name: person.name, url});
            const button = action('فتح واتساب', () => {
              if (auth.currentUser?.uid !== owner || send.hidden) return;
              root.open(url, '_blank', 'noopener,noreferrer');
              button.textContent = 'فتح واتساب مرة أخرى';
            });
            card.append(button);
          } else {
            const warning = document.createElement('p');
            warning.textContent = shared(person) ? 'الرقم يطابق أكثر من منسوب. راجع بيانات الحسابات قبل الإرسال.' :
              person.phones.size ? 'أكثر من رقم مطابق. راجع بيانات المنسوب.' : 'لم يُعثر على رقم جوال مطابق.';
            card.append(warning);
          }
          results.append(card);
        }
      } catch (error) {
        status.textContent = error.code ? 'تعذّر قراءة الجدول. تحقق من الاتصال والصلاحيات.' : error.message;
      } finally {
        submit.disabled = false;
      }
    };
  }

  const scheduleButton = send && action('واتساب الحصص والمناوبات', scheduleWhatsApp);
  if (scheduleButton) {
    scheduleButton.className = send.className;
    scheduleButton.hidden = true;
    send.after(scheduleButton);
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
    const owner = auth.currentUser.uid;
    let queue = [];
    let next = 0;
    function resetQueue() {
      queue = [];
      next = 0;
      status.textContent = '';
      open.textContent = recipient.value === '__all_staff__' ? 'بدء الإرسال للجميع' : 'فتح واتساب';
      open.disabled = recipient.options.length <= 1;
    }
    const picker = document.createElement('fieldset');
    picker.hidden = true;
    picker.innerHTML = '<legend>اختر المنسوبين المستلمين</legend>' +
      '<button type="button" data-select-all>تحديد الكل</button> ' +
      '<button type="button" data-clear-all>إلغاء تحديد الكل</button> ' +
      '<span data-count aria-live="polite"></span><div data-names style="max-height:220px;overflow:auto"></div>';
    recipient.closest('label').after(picker);
    const names = picker.querySelector('[data-names]');
    const count = picker.querySelector('[data-count]');
    const checkboxes = [];
    function refreshRecipients() {
      picker.hidden = recipient.value !== '__all_staff__';
      resetQueue();
      if (picker.hidden) return;
      const selected = checkboxes.filter(box => box.checked).length;
      count.textContent = selected + ' من ' + checkboxes.length + ' محدد';
      open.textContent = 'بدء الإرسال للمحددين';
      open.disabled = selected === 0;
    }
    function markAll(checked) {
      checkboxes.forEach(box => { box.checked = checked; });
      refreshRecipients();
    }
    picker.querySelector('[data-select-all]').onclick = () => markAll(true);
    picker.querySelector('[data-clear-all]').onclick = () => markAll(false);
    names.addEventListener('change', refreshRecipients);
    recipient.addEventListener('change', refreshRecipients);
    form.elements.message.addEventListener('input', refreshRecipients);
    loadRecipients(recipient, true).then(() => {
      if (recipient.options.length <= 1) {
        status.textContent = 'لا توجد أرقام جوال مسجلة للمنسوبين.';
        return;
      }
      for (const option of recipient.options) {
        const number = normalizeWhatsAppNumber(option.dataset.phone);
        if (!number) continue;
        const label = document.createElement('label');
        label.style.display = 'block';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = true;
        box.value = number;
        label.append(box, ' ' + option.textContent);
        names.append(label);
        checkboxes.push(box);
      }
      recipient.options[0].after(new Option('جميع المنسوبين المسجّلة أرقامهم', '__all_staff__'));
      refreshRecipients();
    }).catch(() => { status.textContent = 'تعذّر تحميل المنسوبين. حاول مرة أخرى.'; });

    form.onsubmit = event => {
      event.preventDefault();
      if (auth.currentUser?.uid !== owner || send.hidden) return;
      const message = form.elements.message.value.trim();
      if (!message || !recipient.value) {
        status.textContent = 'اختر المستلمين واكتب نص الرسالة.';
        return;
      }
      if (recipient.value !== '__all_staff__') {
        const number = recipient.selectedOptions[0]?.dataset.phone;
        if (number) root.open('https://wa.me/' + number + '?text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
        return;
      }
      if (!queue.length) {
        const contacts = new Map();
        for (const box of checkboxes) {
          if (box.checked && !contacts.has(box.value)) contacts.set(box.value, box.parentElement.textContent.trim());
        }
        queue = [...contacts];
      }
      const contact = queue[next];
      if (!contact) {
        status.textContent = 'لا توجد أرقام صالحة للإرسال.';
        return;
      }
      const [number, name] = contact;
      root.open('https://web.whatsapp.com/send?phone=' + number + '&text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
      next++;
      status.textContent = 'آخر محادثة طُلب فتحها: ' + name + ' (' + next + ' من ' + queue.length + '). اضغط إرسال داخل واتساب ويب.';
      open.disabled = next === queue.length;
      if (!open.disabled) open.textContent = 'فتح محادثة المنسوب التالي';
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

  const queuePath = 'scheduledStaffNotifications';
  const queueButton = send && action('الإشعارات المجدولة', openQueue);
  if (queueButton) {
    queueButton.className = send.className;
    queueButton.hidden = true;
    send.after(queueButton);
  }

  async function openQueue() {
    const user = auth.currentUser;
    if (!user || send.hidden) return;
    show('الإشعارات المجدولة');
    const status = document.createElement('p');
    status.setAttribute('role','status');
    status.textContent = 'جارٍ تحميل الإشعارات…';
    content.append(status);
    const current = () => dialog.open && status.isConnected && auth.currentUser?.uid === user.uid;
    try {
      const recipients = document.createElement('select');
      const [jobs] = await Promise.all([
        db.collection(queuePath).orderBy('dueAt').get({source:'server'}),
        loadRecipients(recipients).catch(() => {})
      ]);
      if (!current()) return;
      const names = new Map([...recipients.options].map(option => [option.value,option.text]));
      status.textContent = jobs.empty ? 'لا توجد إشعارات في قائمة الجدولة.' : 'الإشعارات في قائمة الجدولة: ' + jobs.size;
      for (const job of jobs.docs) {
        const data = job.data(), due = data.dueAt.toDate();
        const row = document.createElement('article');
        const heading = document.createElement('h3'), details = document.createElement('p'), body = document.createElement('p');
        heading.textContent = data.title;
        details.textContent = (data.recipient ? names.get(data.recipient) || 'منسوب محدد' : 'جميع المنسوبين') + ' · ' + dateFormat.format(due);
        body.textContent = data.body;
        body.style.whiteSpace = 'pre-wrap';
        row.append(heading,details,body);
        if (+due > Date.now()) {
          const edit = action('تعديل',() => compose(job));
          const cancel = action('إلغاء الإشعار',() => {
            cancel.hidden = true;
            const confirm = action('تأكيد إلغاء الجدولة',async () => {
              if (!current() || confirm.disabled) return;
              confirm.disabled = true;
              try {
                await changeQueuedJob(job);
                if (current()) await openQueue();
              } catch (error) {
                if (current()) {
                  status.textContent = error.code ? 'تعذّر الإلغاء. قد يكون موعد الإرسال قد حان.' : error.message;
                  confirm.disabled = false;
                }
              }
            });
            const back = action('تراجع',()=>{confirm.remove();back.remove();cancel.hidden=false;});
            row.append(confirm,back);
          });
          row.append(edit,cancel);
        } else {
          row.append(document.createTextNode('حلّ موعد الإرسال. راجع تقرير الإشعارات المرسلة للتأكد.'));
        }
        content.append(row);
      }
      content.append(action('تحديث القائمة',openQueue));
    } catch (error) {
      if (current()) status.textContent = 'تعذّر تحميل القائمة. تحقق من الاتصال وصلاحية حساب المدير.';
    }
  }

  async function changeQueuedJob(job, changes) {
    const original = job.data();
    await db.runTransaction(async transaction => {
      const latest = await transaction.get(job.ref);
      if (!latest.exists || latest.data().dueAt.toMillis() <= Date.now()) throw Error('حل موعد الإرسال أو أزيل الإشعار. حدّث القائمة.');
      const current = latest.data();
      if (['title','body','recipient','sender'].some(key => current[key] !== original[key]) ||
          !current.dueAt.isEqual(original.dueAt)) throw Error('تغيّر الإشعار في جلسة أخرى. حدّث القائمة.');
      if (changes) transaction.update(job.ref,changes);
      else transaction.delete(job.ref);
    });
  }

  root.StaffAssignmentNotices = {
    async prepare(store, user, notices) {
      if (!notices.length) return [];
      const sources = ['teacherProfiles','employeeProfiles'];
      const [lists,service,policy]=await Promise.all([
        Promise.all(sources.map(path=>store.collection(path).where('active','==',true).get({source:'server'}))),
        store.doc('config/assignmentEscalationService').get({source:'server'}).catch(()=>null),
        store.doc('config/assignmentEscalationPolicy').get({source:'server'}).catch(()=>null)
      ]);
      const available=service?.data()?.enabled===true;
      const tracking=available&&policy?.data()?.enabled===true;
      const profiles = new Map();
      for (const list of lists) for (const doc of list.docs) {
        const data=doc.data(), entry=profiles.get(doc.id)||{names:new Set(),disabled:false};
        for (const name of [data.name,data.scheduleName]) if (name) entry.names.add(name.trim());
        entry.disabled ||= data.loginDisabled===true;
        profiles.set(doc.id,entry);
      }
      const changes=[];
      const messages=notices.flatMap(notice=>{
        const matches=[...profiles].filter(([,profile])=>!profile.disabled&&profile.names.has(notice.name.trim()));
        const assignment=notice.title.startsWith('إسناد');
        const type=notice.title.includes('مناوبة')?'duty':'coverage';
        const key=available&&/^[A-Za-z0-9_-]{1,100}$/.test(notice.target||'')?type+'-'+notice.target:null;
        if(key&&!assignment)changes.push({ref:store.doc('assignmentEscalations/'+key)});
        if (matches.length!==1){
          if(key&&assignment)changes.push({ref:store.doc('assignmentEscalations/'+key)});
          return [];
        }
        const inbox=store.collection('staffInbox/'+matches[0][0]+'/messages');
        const kind=assignment?type:'';
        const id=inbox.doc().id;
        const ref=inbox.doc(kind?'assignment-'+kind+'-'+(notice.target?notice.target+'~':'')+id:id);
        if(key&&assignment&&tracking)changes.push({ref:store.doc('assignmentEscalations/'+key),
          data:{recipient:matches[0][0],manager:user,message:ref.id,name:notice.name.slice(0,150),
            openedAt:firebase.firestore.FieldValue.serverTimestamp()}});
        return [{ref,data:{title:notice.title,body:notice.body.slice(0,1000),sender:user,sentAt:firebase.firestore.FieldValue.serverTimestamp()}}];
      });
      messages.escalationChanges=changes;
      return messages;
    },
    add(transaction, messages) {
      for (const {ref,data} of messages) transaction.set(ref,data);
      const changes=new Map((messages.escalationChanges||[]).map(change=>[change.ref.path,change]));
      for(const {ref,data} of changes.values()){
        if(data)transaction.set(ref,data);else transaction.delete(ref);
      }
    }
  };

  function quietUntil(date,policy){
    if(!policy?.enabled)return date;
    const minutes=value=>{const [h,m]=String(value).split(':').map(Number);return h*60+m;};
    const start=minutes(policy.start),end=minutes(policy.end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start===end)return date;
    const local=new Date(+date+3*3600000), minute=local.getUTCHours()*60+local.getUTCMinutes();
    const quiet=start<end?minute>=start&&minute<end:minute>=start||minute<end;
    if(!quiet)return date;
    local.setUTCHours(Math.floor(end/60),end%60,0,0);
    if(start>end&&minute>=start)local.setUTCDate(local.getUTCDate()+1);
    return new Date(+local-3*3600000);
  }
  function compose(job) {
    const user = auth.currentUser;
    if (!user) return;
    show(job ? 'تعديل إشعار مجدول' : 'إرسال إشعار للمنسوبين');
    const form = document.createElement('form');
    form.innerHTML = '<label>المستلم<select name="recipient" style="display:block;width:100%"><option value="">جميع المنسوبين</option></select></label>' +
      '<label>عنوان الإشعار<input name="title" required maxlength="120" style="display:block;width:100%"></label>' +
      '<label>نص الإشعار<textarea name="body" required maxlength="1000" rows="5" style="display:block;width:100%"></textarea></label>' +
      '<label>موعد الإرسال (بتوقيت الرياض) <input name="dueAt" type="datetime-local"></label><p>اترك الموعد فارغًا للإرسال الآن.</p>' +
      '<button type="submit">إرسال الإشعار</button> <button type="button" data-save-draft>حفظ مسودة على هذا الجهاز</button><p role="status"></p>';
    content.append(form);
    const submit = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    const recipientField = form.elements.recipient;
    const dueField = form.elements.dueAt;
    dueField.disabled = true;
    dueField.parentElement.hidden = true;
    dueField.parentElement.nextElementSibling.hidden = true;
    db.doc('config/scheduled-staff-notifications').get({source:'server'}).then(snapshot => {
      if (!form.isConnected || auth.currentUser?.uid !== user.uid || snapshot.data()?.enabled !== true) return;
      dueField.disabled = false;
      dueField.parentElement.hidden = false;
      dueField.parentElement.nextElementSibling.hidden = false;
    }).catch(() => {});
    const draftKey = 'staff-notification-draft:' + user.uid;
    if (job) {
      const data = job.data();
      form.elements.title.value = data.title;
      form.elements.body.value = data.body;
      dueField.value = new Date(data.dueAt.toMillis()+3*3600000).toISOString().slice(0,16);
      dueField.disabled = false;
      dueField.required = true;
      dueField.parentElement.hidden = false;
      submit.textContent = 'حفظ تعديلات الجدولة';
      submit.disabled = true;
      form.querySelector('[data-save-draft]').hidden = true;
      form.append(action('العودة إلى القائمة',openQueue));
      loadRecipients(recipientField).then(() => {
        recipientField.value = data.recipient;
        if (data.recipient && !recipientField.value) recipientField.add(new Option('اختر مستلمًا متاحًا','unavailable',true,true));
        submit.disabled = false;
      }).catch(() => {status.textContent = 'تعذّر تحميل المستلمين.';});
      form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled || auth.currentUser?.uid !== user.uid) return;
        const title = form.elements.title.value.trim(), body = form.elements.body.value.trim();
        const recipient = recipientField.value, dueAt = new Date(dueField.value+':00+03:00');
        if (!title || !body || recipient === 'unavailable' || !Number.isFinite(+dueAt) ||
            +dueAt <= Date.now() || +dueAt > Date.now()+30*86400000) {
          status.textContent = 'أدخل العنوان والنص والمستلم وموعدًا مستقبليًا خلال ٣٠ يومًا.';
          return;
        }
        submit.disabled = true;
        try {
          await changeQueuedJob(job,{title,body,recipient,dueAt});
          if (form.isConnected) await openQueue();
        } catch (error) {
          status.textContent = error.code ? 'تعذّر حفظ التعديلات. راجع الموعد وصلاحية الحساب.' : error.message;
          submit.disabled = false;
        }
      };
      return;
    }
    let draft;
    try { draft = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch (error) { draft = null; }
    if (draft) {
      form.elements.title.value = draft.title || '';
      form.elements.body.value = draft.body || '';
      status.textContent = 'تم استرجاع المسودة المحفوظة.';
    }
    let ready = !draft?.recipient;
    submit.disabled = !ready;
    loadRecipients(recipientField).then(() => {
      if (draft?.recipient) {
        recipientField.value = draft.recipient;
        if (!recipientField.value) {
          const unavailable = new Option('المستلم السابق غير متاح · اختر مستلمًا','unavailable',true,true);
          unavailable.disabled = true;
          recipientField.add(unavailable);
        }
        ready = true;
        submit.disabled = false;
      }
    }).catch(() => {
      status.textContent = draft?.recipient ? 'تعذّر التحقق من مستلم المسودة. افتح نافذة الإرسال مجددًا.' : 'تعذّر تحميل قائمة المنسوبين. يمكنك الإرسال للجميع.';
    });
    const templatesRef=db.doc('config/notificationTemplates');
    const defaultTemplates=[
      {name:'تذكير حصة',title:'تذكير بالحصة',body:'السلام عليكم {الاسم}، نذكّركم بالحصة المقررة في {الموعد}. راجعوا التفاصيل في جدولكم.'},
      {name:'تذكير مناوبة',title:'تذكير بالمناوبة',body:'السلام عليكم {الاسم}، نذكّركم بالمناوبة المقررة في {الموعد}. راجعوا تفاصيل المناوبة في المنصة.'},
      {name:'تذكير تكليف',title:'تذكير بالتكليف',body:'السلام عليكم {الاسم}، نرجو مراجعة التكليف في المنصة وتأكيده قبل {الموعد}.'},
      {name:'تذكير مساءلة',title:'تذكير بالرد على المساءلة',body:'السلام عليكم {الاسم}، نرجو مراجعة المساءلة في حسابكم والرد قبل {الموعد}.'}
    ];
    const templates=document.createElement('fieldset');
    templates.innerHTML='<legend>قوالب الرسائل</legend><label>القالب <select name="messageTemplate"></select></label> '+
      '<label>الموعد المذكور في الرسالة <input name="templateTime" maxlength="80"></label> '+
      '<button type="button" data-use-template>معاينة في حقل الرسالة</button> '+
      '<button type="button" data-store-template disabled>حفظ النص الحالي كقالب</button>';
    form.insertBefore(templates,form.firstChild.nextSibling);
    const menu=form.elements.messageTemplate, storeTemplate=templates.querySelector('[data-store-template]');
    function renderTemplates(custom){
      const selected=menu.value;
      menu.replaceChildren();
      [...defaultTemplates,...custom].forEach((item,index)=>menu.add(new Option(item.name,String(index))));
      if([...menu.options].some(option=>option.value===selected))menu.value=selected;
      templates.querySelector('[data-use-template]').onclick=()=>{
        const item=[...defaultTemplates,...custom][Number(menu.value)];
        const name=recipientField.value?recipientField.selectedOptions[0]?.text:'منسوبي المدرسة';
        const time=form.elements.templateTime.value.trim();
        if(!item)return;
        if(!time&&item.body.includes('{الموعد}')){status.textContent='أدخل الموعد المذكور في القالب.';return;}
        const substitute=value=>value.replaceAll('{الاسم}',()=>name).replaceAll('{الموعد}',()=>time);
        form.elements.title.value=substitute(item.title).slice(0,120);
        form.elements.body.value=substitute(item.body).slice(0,1000);
        status.textContent='راجع نص الرسالة قبل الإرسال.';
      };
    }
    renderTemplates([]);
    templatesRef.get({source:'server'}).then(snapshot=>{
      if(!form.isConnected||auth.currentUser?.uid!==user.uid)return;
      renderTemplates(snapshot.data()?.items||[]);
      storeTemplate.disabled=false;
    }).catch(()=>{});
    storeTemplate.onclick=async()=>{
      if(auth.currentUser?.uid!==user.uid||send.hidden)return;
      const title=form.elements.title.value.trim(), body=form.elements.body.value.trim();
      if(!title||!body){status.textContent='اكتب عنوان القالب ونصّه أولًا.';return;}
      storeTemplate.disabled=true;
      try{
        const items=await db.runTransaction(async tx=>{
          const previous=(await tx.get(templatesRef)).data()?.items||[];
          if(auth.currentUser?.uid!==user.uid||send.hidden)throw Error('تغيّر الحساب.');
          const current={name:title,title,body};
          const next=[...previous.filter(item=>item.name!==current.name),current];
          if(next.length>20)throw Error('يمكن حفظ 20 قالبًا مخصصًا.');
          tx.set(templatesRef,{items:next});
          return next;
        });
        if(form.isConnected){renderTemplates(items);status.textContent='تم حفظ القالب في حساب الإدارة.';}
      }catch(error){status.textContent=error.code?'تعذّر حفظ القالب.':error.message;}
      finally{storeTemplate.disabled=false;}
    };
    const saveDraft = form.querySelector('[data-save-draft]');
    saveDraft.onclick = () => {
      if (auth.currentUser?.uid !== user.uid || !ready || recipientField.value === 'unavailable') return;
      try {
        localStorage.setItem(draftKey,JSON.stringify({
          title:form.elements.title.value, body:form.elements.body.value, recipient:recipientField.value
        }));
        status.textContent = 'تم حفظ المسودة على هذا الجهاز.';
      } catch (error) { status.textContent = 'تعذّر حفظ المسودة على هذا الجهاز.'; }
    };
    const clearDraft = () => {
      try { localStorage.removeItem(draftKey); } catch(error) { /* Device storage is optional. */ }
      saveDraft.disabled = true;
    };
    const quietRef=db.doc('config/notificationQuietHours');
    const quiet=document.createElement('fieldset');
    quiet.innerHTML='<legend>ساعات هدوء الرسائل اليدوية · توقيت الرياض</legend>'+
      '<label><input type="checkbox" name="quietEnabled"> تأجيل الرسائل العادية</label> '+
      '<label>من <input type="time" name="quietStart" value="21:00"></label> '+
      '<label>إلى <input type="time" name="quietEnd" value="07:00"></label> '+
      '<button type="button" data-save-quiet disabled>حفظ ساعات الهدوء</button> '+
      '<label><input type="checkbox" name="urgent"> هذه الرسالة عاجلة وتتجاوز ساعات الهدوء</label>';
    form.insertBefore(quiet,submit);
    const quietSave=quiet.querySelector('[data-save-quiet]');
    quietRef.get({source:'server'}).then(snapshot=>{
      if(!form.isConnected||auth.currentUser?.uid!==user.uid)return;
      const data=snapshot.data();
      form.elements.quietEnabled.checked=data?.enabled===true;
      form.elements.quietStart.value=data?.start||'21:00';
      form.elements.quietEnd.value=data?.end||'07:00';
      quietSave.disabled=false;
    }).catch(()=>{});
    quietSave.onclick=async()=>{
      if(auth.currentUser?.uid!==user.uid||send.hidden)return;
      const start=form.elements.quietStart.value,end=form.elements.quietEnd.value,enabled=form.elements.quietEnabled.checked;
      if(enabled&&(!start||!end||start===end)){status.textContent='اختر وقتَي بداية ونهاية مختلفين.';return;}
      quietSave.disabled=true;
      try{
        if(enabled&&(await db.doc('config/scheduled-staff-notifications').get({source:'server'})).data()?.enabled!==true){
          status.textContent='ميزة الجدولة يجب أن تكون مفعّلة أولًا.';return;
        }
        if(!form.isConnected||auth.currentUser?.uid!==user.uid)return;
        await quietRef.set({enabled,start,end});
        status.textContent='تم حفظ ساعات الهدوء.';
      }catch(error){status.textContent='تعذّر حفظ ساعات الهدوء.';}
      finally{quietSave.disabled=false;}
    };
    // Reuse the same ID if a failed acknowledgement causes the manager to retry.
    let pending;
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled || auth.currentUser?.uid !== user.uid) return;
      const values = new FormData(form);
      const title = values.get('title').trim();
      const body = values.get('body').trim();
      const recipient = values.get('recipient');
      const dueAt = values.get('dueAt');
      let scheduled = dueAt ? new Date(dueAt + ':00+03:00') : null;
      if (scheduled && (!Number.isFinite(+scheduled) || +scheduled <= Date.now() || +scheduled > Date.now()+30*86400000)) {
        status.textContent='اختر موعدًا مستقبليًا خلال ٣٠ يومًا.';
        return;
      }
      if (!ready || recipient === 'unavailable') {
        status.textContent = 'اختر مستلمًا متاحًا قبل الإرسال.';
        return;
      }
      if (!title || !body) {
        status.textContent = 'اكتب عنوان الإشعار ونصه.';
        return;
      }
      submit.disabled = true;
      status.textContent = 'جارٍ تجهيز الإشعار…';
      const urgent=values.get('urgent')==='on';
      let attempted=null;
      try {
        const now=new Date();
        if(!urgent){
          const policy=await quietRef.get({source:'server'});
          if(!form.isConnected||auth.currentUser?.uid!==user.uid)return;
          const effective=quietUntil(scheduled||now,policy.data());
          if(+effective!==+(scheduled||now)){
            scheduled=effective;
            const at=dateFormat.format(scheduled);
            if(!await root.UIKit.confirm('تُؤجّل الرسالة العادية إلى '+at+' حسب ساعات الهدوء. اعتماد الجدولة؟',{ok:'جدولة'})){
              status.textContent='أُلغيت الجدولة.';submit.disabled=false;return;
            }
          }
        }
        if(!form.isConnected||auth.currentUser?.uid!==user.uid)return;
        const scheduleKey=scheduled?.toISOString()||'';
        if(!pending||pending.title!==title||pending.body!==body||pending.recipient!==recipient||pending.scheduleKey!==scheduleKey){
          const path=scheduled?'scheduledStaffNotifications':recipient?'staffInbox/'+recipient+'/messages':collection;
          pending={title,body,recipient,scheduleKey,ref:db.collection(path).doc()};
        }
        status.textContent = 'جارٍ إرسال الإشعار…';
        attempted=pending.ref;
        await attempted.set(scheduled ? {title, body, sender:user.uid,recipient,dueAt:scheduled} :
          {title, body, sender:user.uid,sentAt:firebase.firestore.FieldValue.serverTimestamp()});
        status.textContent = scheduled ? 'تمت جدولة الإشعار.' : recipient ? 'تم إرسال الإشعار إلى المنسوب المحدد.' : 'تم إرسال الإشعار لجميع المنسوبين.';
        form.elements.title.disabled = true;
        form.elements.body.disabled = true;
        recipientField.disabled = form.elements.dueAt.disabled = true;
        clearDraft();
      } catch (error) {
        const saved = await attempted?.get({source:'server'}).catch(() => null);
        if (saved?.exists && saved.data().sender === user.uid) {
          status.textContent = scheduled ? 'تمت جدولة الإشعار.' : recipient ? 'تم إرسال الإشعار إلى المنسوب المحدد.' : 'تم إرسال الإشعار لجميع المنسوبين.';
          form.elements.title.disabled = true;
          form.elements.body.disabled = true;
          recipientField.disabled = form.elements.dueAt.disabled = true;
          clearDraft();
        } else {
          status.textContent = 'تعذّر إرسال الإشعار. تحقق من الاتصال وصلاحية حساب المدير.';
          submit.disabled = false;
        }
      }
    };
  }

  const lessonSendButton = send && action('إرسال تنبيه الحصة الحالية', openCurrentLesson);
  const lessonReminderGroup = 'manager-current-lesson';
  let lessonCheck = 0;
  let lessonReminderBusy = false;
  let lessonSending = false;
  function updateLessonSummary(summary) {
    root.CurrentLessonSummary = summary;
    root.dispatchEvent(new Event('current-lesson-summary'));
  }
  if (lessonSendButton) {
    lessonSendButton.id = 'sendCurrentLessonAlert';
    lessonSendButton.className = send.className;
    lessonSendButton.hidden = true;
    send.after(lessonSendButton);
  }

  function riyadhClock() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone:'Asia/Riyadh', year:'numeric', month:'2-digit', day:'2-digit',
      hour:'2-digit', minute:'2-digit', hourCycle:'h23'
    }).formatToParts(new Date());
    const val = key => parts.find(part => part.type === key).value;
    return {date:[val('year'),val('month'),val('day')].join('-'), minute:Number(val('hour')) * 60 + Number(val('minute'))};
  }

  function lessonMinutes(time) {
    const [hour, minute] = time.split(':').map(Number);
    return (hour < 6 && !time.startsWith('0') ? hour + 12 : hour) * 60 + minute;
  }

  async function currentLessonPlan(clock) {
    const timetable = root.SchoolTimetable;
    const day = new Date(clock.date + 'T12:00:00Z');
    const weekday = day.getUTCDay();
    if (weekday > 4) return {classes:[], mode:'holiday'};
    day.setUTCDate(day.getUTCDate() - weekday);
    const week = day.toISOString().slice(0,10);
    const get = path => db.doc(path).get({source:'server'});
    const modes = await get('weekModes/' + week);
    const mode = root.WeekModes.dayMode({[week]:modes.data()}, week, weekday);
    if (mode !== 'remote') return {classes:[], mode};
    const schedule = await get('config/subs-' + week);
    const data = schedule.data();
    const sessions = timetable.remoteSessions(root.__FUACC.S);
    const classes = sessions.flatMap(session => {
      if (session.day !== weekday || ['cancelled','merged'].includes(data?.exceptions?.[session.id]?.kind)) return [];
      const classId = session.classIds[0];
      const range = timetable.periodTime(mode,session.period,classId,data?.times?.[session.id]);
      if (!range) return [];
      const [start, end] = range.split(' – ').map(lessonMinutes);
      if (clock.minute < start || clock.minute >= end) return [];
      const substitute = mode === 'remote' && data?.map?.[session.id]?.t;
      const teacher = substitute || session.teacher;
      if (!teacher) return [];
      return [{teacher, period:session.period, start, range,
        line:'الحصة ' + session.period + ' | ' + session.subject + ' | ' +
          timetable.classLabel(mode,classId,data) + ' | ' + range + (substitute ? ' | انتظار' : '')}];
    });
    return {classes,mode};
  }

  async function currentLessonRecipients(clock, plan, owner) {
    if (!plan.classes.length) return {messages:[],unmatched:[]};
    const profiles = await db.collection('teacherProfiles').where('active','==',true).get({source:'server'});
    const accounts = new Map();
    for (const profile of profiles.docs) {
      const {scheduleName, loginDisabled} = profile.data();
      if (!scheduleName || loginDisabled === true) continue;
      if (!accounts.has(scheduleName)) accounts.set(scheduleName, []);
      accounts.get(scheduleName).push(profile.id);
    }
    const groups = new Map();
    const unmatched = new Set();
    for (const session of plan.classes) {
      const uids = accounts.get(session.teacher);
      if (uids?.length !== 1) { unmatched.add(session.teacher); continue; }
      const key = 'lesson-' + clock.date + '-' + plan.mode + '-' + session.period + '-' + session.start;
      const ref = db.collection('staffInbox/' + uids[0] + '/messages').doc(key);
      if (!groups.has(ref.path)) groups.set(ref.path, {ref, lines:new Set(), teacher:session.teacher});
      groups.get(ref.path).lines.add(session.line);
    }
    const messages = [...groups.values()].map(({ref,lines,teacher}) => ({
      ref, teacher, payload:{
        title:'تنبيه الحصة الحالية',
        body:[teacher + '،', 'حصتك الحالية (' + (plan.mode === 'onsite' ? 'حضوري' : 'عن بُعد') + ')', ...lines].join('\n').slice(0,1000),
        sender:owner
      }
    }));
    return {messages, unmatched:[...unmatched]};
  }

  async function sendCurrentLessonMessages(messages, owner) {
    const totals = {sent:0,existing:0,failed:0,outcomes:new Map()};
    for (let offset = 0; offset < messages.length; offset += 8) {
      const batch = messages.slice(offset,offset + 8);
      const outcomes = await Promise.all(batch.map(async ({ref,payload}) => {
        try {
          return await db.runTransaction(async transaction => {
            if (auth.currentUser?.uid !== owner || send.hidden) return 'failed';
            if ((await transaction.get(ref)).exists) return 'existing';
            transaction.set(ref,{...payload,sentAt:firebase.firestore.FieldValue.serverTimestamp()});
            return 'sent';
          });
        } catch (error) { return 'failed'; }
      }));
      outcomes.forEach((result,index) => { totals[result]++; totals.outcomes.set(batch[index].ref.path,result); });
    }
    return totals;
  }

  async function openCurrentLesson() {
    const owner = auth.currentUser?.uid;
    if (!owner || send.hidden || lessonSending) return;
    show('إرسال تنبيه الحصة الحالية');
    const status = document.createElement('p');
    status.setAttribute('role','status');
    status.textContent = 'جارٍ تحديد المعلمين من الجدول…';
    content.append(status);
    try {
      const clock = riyadhClock();
      const plan = await currentLessonPlan(clock);
      const {messages,unmatched} = await currentLessonRecipients(clock,plan,owner);
      if (!status.isConnected || !dialog.open || auth.currentUser?.uid !== owner) return;
      const count = new Set(messages.map(item => item.teacher)).size;
      status.textContent = count ? 'المعلمون الذين لديهم حصص الآن: ' + count : 'لا توجد حصص حالية مرتبطة بحسابات معلمين.';
      if (unmatched.length) {
        const warning = document.createElement('p');
        warning.textContent = 'أسماء تحتاج مطابقة الحساب بالجدول: ' + unmatched.join('، ');
        content.append(warning);
      }
      if (!count) return;
      const deliveryList = document.createElement('ul');
      content.append(deliveryList);
      let retryPaths = null;
      const labels = new Map();
      for (const message of messages) {
        const row = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = message.teacher + ' · جارٍ التحقق';
        labels.set(message.ref.path,label);
        row.append(label);
        deliveryList.append(row);
      }
      async function refreshDelivery(outcomes = new Map()) {
        for (let offset = 0; offset < messages.length; offset += 8) {
          await Promise.all(messages.slice(offset,offset + 8).map(async message => {
            const label = labels.get(message.ref.path);
            if (!label?.isConnected) return;
            const result = outcomes.get(message.ref.path);
            if (result === 'failed') { label.textContent = message.teacher + ' · تعذّر الإرسال'; return; }
            try {
              const stored = result || (await message.ref.get({source:'server'})).exists;
              const opened = stored && await message.ref.collection('receipts').doc('opened').get({source:'server'}).catch(() => null);
              const date = opened?.data()?.openedAt?.toDate();
              label.textContent = message.teacher + ' · ' + (date ? 'فتح الرسالة: ' + dateFormat.format(date) :
                stored ? 'مسجّل في الحساب' : 'بانتظار الإرسال');
            } catch (error) { label.textContent = message.teacher + ' · تعذّر التحقق'; }
          }));
        }
      }
      content.append(action('تحديث حالات التنبيهات', () => refreshDelivery()));
      refreshDelivery();
      const dispatch = action('إرسال للجميع الآن', async () => {
        if (lessonSending || auth.currentUser?.uid !== owner || send.hidden) return;
        lessonSending = true;
        dispatch.disabled = true;
        status.textContent = 'جارٍ إرسال التنبيهات…';
        try {
          const current = riyadhClock();
          const freshPlan = await currentLessonPlan(current);
          const fresh = await currentLessonRecipients(current,freshPlan,owner);
          const expected = JSON.stringify(messages.map(item => [item.ref.path,item.payload.body]).sort());
          const actual = JSON.stringify(fresh.messages.map(item => [item.ref.path,item.payload.body]).sort());
          if (expected !== actual) {
            dispatch.remove();
            status.textContent = 'تغيّرت الحصة أو قائمة المستلمين. افتح المراجعة مرة أخرى.';
            return;
          }
          const pending = retryPaths ? fresh.messages.filter(item => retryPaths.has(item.ref.path)) : fresh.messages;
          const result = await sendCurrentLessonMessages(pending,owner);
          retryPaths = new Set([...result.outcomes].filter(([,value]) => value === 'failed').map(([path]) => path));
          await refreshDelivery(result.outcomes);
          status.textContent = 'أُرسل: ' + result.sent + ' · أُرسل سابقًا: ' + result.existing + ' · تعذّر: ' + result.failed;
          updateLessonSummary({count, completed:!result.failed, result:status.textContent, key:owner + ':' + [...new Set(fresh.messages.map(item => item.ref.id))].sort().join(',')});
          if (result.failed) { dispatch.textContent = 'إعادة محاولة المتعذّر فقط'; dispatch.disabled = false; }
          else root.ActionReminders.set(lessonReminderGroup, []);
        } catch (error) {
          status.textContent = 'تعذّر الإرسال. تحقق من الاتصال وحاول مرة أخرى.';
          dispatch.disabled = false;
        } finally { lessonSending = false; }
      });
      content.append(dispatch);
    } catch (error) { status.textContent = error.code ? 'تعذّر قراءة جدول الحصص.' : error.message; }
  }

  async function remindManagerOfCurrentLesson() {
    if (!lessonSendButton || lessonSendButton.hidden || lessonReminderBusy || document.hidden) return;
    const owner = auth.currentUser?.uid;
    if (!owner) return;
    const now = Date.now();
    if (now - lessonCheck < 25000) return;
    lessonCheck = now;
    lessonReminderBusy = true;
    try {
      const clock = riyadhClock();
      const plan = await currentLessonPlan(clock);
      const {messages} = await currentLessonRecipients(clock,plan,owner);
      if (auth.currentUser?.uid !== owner || send.hidden) return;
      const periods = [...new Set(messages.map(item => item.ref.id))].sort();
      const key = owner + ':' + periods.join(',');
      let completed = false;
      if (periods.length) {
        const sent = await Promise.all(messages.map(item => item.ref.get({source:'server'})));
        completed = sent.every(item => item.exists);
      }
      if (auth.currentUser?.uid !== owner || send.hidden) return;
      const count = new Set(messages.map(item => item.teacher)).size;
      const prior = root.CurrentLessonSummary;
      updateLessonSummary({count, completed, result:prior?.key === key ? prior.result : '', key});
      root.ActionReminders.set(lessonReminderGroup, periods.length && !completed ? [{
        key, lessonManager:true, label:'حان وقت إرسال تنبيهات الحصة الحالية للمعلمين',
        deviceText:'افتح حساب المدير وأرسل تنبيهات الحصة الحالية.',
        open:openCurrentLesson
      }] : []);
    } catch (error) {
      if (auth.currentUser?.uid === owner) root.ActionReminders.set(lessonReminderGroup, []);
    } finally { lessonReminderBusy = false; }
  }

  function start() {
    if (!root.firebase?.apps.length) {
      setTimeout(start, 300);
      return;
    }
    auth = firebase.auth();
    db = firebase.firestore();
    if (send) {
      send.onclick = () => compose();
      root.setInterval(remindManagerOfCurrentLesson, 30000);
      document.addEventListener('visibilitychange', remindManagerOfCurrentLesson);
    }
    auth.onAuthStateChanged(async user => {
      const turn = ++generation;
      stop?.();
      stop = null;
      if (dialog.open) dialog.close();
      content.replaceChildren();
      if (send) { send.hidden = true; overdueButton.hidden = true; queueButton.hidden = true; whatsappButton.hidden = true; scheduleButton.hidden = true; lessonSendButton.hidden = true; }
      if (send) { updateLessonSummary(null); root.ActionReminders.set(lessonReminderGroup, []); }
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
            label: message.title, sentAt:message.sentAt?.toDate(),
            deviceText: 'لديك إشعار من إدارة المدرسة. افتح المنصة للاطلاع عليه.',
            broadcast: true,
            delivered: delivered.has(entry.id),
            onDelivered: () => {
              delivered.add(entry.id);
              try { localStorage.setItem(deliveredKey, JSON.stringify([...delivered].slice(-40))); }
              catch (error) { /* Device storage is optional. */ }
            },
            open: () => openMessage(message, entry.ref, group === 'staff-inbox')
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
      if (turn === generation && access?.data()?.active === true && access.data().role === -1) { send.hidden = false; overdueButton.hidden = false; queueButton.hidden = false; whatsappButton.hidden = false; scheduleButton.hidden = false; lessonSendButton.hidden = false; lessonCheck = 0; remindManagerOfCurrentLesson(); }
    });
  }
  start();
})(window);
