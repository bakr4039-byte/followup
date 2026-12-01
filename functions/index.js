'use strict';

const {createHash} = require('node:crypto');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue, Timestamp} = require('firebase-admin/firestore');
const {onDocumentCreated, onDocumentWritten} = require('firebase-functions/v2/firestore');
const {onSchedule} = require('firebase-functions/v2/scheduler');
const {defineJsonSecret} = require('firebase-functions/params');
const webPush = require('web-push');
const scheduleReminders = require('./schedule-reminders');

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
  const route = uid && /^request-(accountability|signature|assignment)-([A-Za-z0-9_-]{1,128})$/.exec(event.data.id);
  let target;
  if (route) {
    const profiles = await db.getAll(...['staffAccess','employeeProfiles','teacherProfiles'].map(path=>db.doc(path+'/'+uid)));
    const [staff,employee,teacher]=profiles.map(profile=>profile.data());
    const page=route[1]==='signature' && staff?.active===true && staff.role>=-1 && staff.role<=7 ? 'index.html' :
      employee?.active===true ? 'employee.html' : teacher?.active===true ? 'teacher.html' : '';
    if(page)target=page+'#'+event.data.id;
  }
  const scheduleReminder = uid && /^schedule-reminder-[a-f0-9]{32}$/.test(event.data.id) &&
    event.data.get('sender') === 'system';
  const reminderTypes = new Map([
    ['تذكير بالحصة', 'lesson'],
    ['تذكير بالمناوبة', 'duty'],
    ['بداية الحصص والمناوبات', 'manager-start']
  ]);
  const reminder = scheduleReminder ? reminderTypes.get(event.data.get('title')) : undefined;
  const payload = JSON.stringify({tag, target, reminder});
  const active = new Map();
  let batch = [];
  let failures = 0;
  let expired = 0;
  const accepted = new Set();

  async function send(device) {
    const {uid: owner, endpoint, auth, p256dh, updatedAt} = device.data();
    if (!allowedEndpoint(endpoint) || updatedAt?.toMillis() > event.data.createTime.toMillis()) return;
    if (!active.has(owner)) active.set(owner, activeRecipient(owner));
    if (!await active.get(owner)) return;

    try {
      await webPush.sendNotification({endpoint, keys: {auth, p256dh}}, payload, {
        TTL: scheduleReminder ? 300 : 3600,
        topic: tag,
        timeout: 8000,
        vapidDetails: keys
      });
      accepted.add(owner);
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        expired++;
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
  const receipts = db.bulkWriter();
  let receiptFailures = 0;
  const pending = [...accepted].map(owner=>receipts.set(event.data.ref.collection('pushDelivery').doc(owner),
    {acceptedAt: FieldValue.serverTimestamp()}).catch(()=>{receiptFailures++;}));
  await receipts.close();
  await Promise.all(pending);
  if(failures||expired||receiptFailures){
    const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const channel=uid?'personal':'broadcast';
    await db.doc('config/ops-push-failure-'+day+'-'+channel).set({
      channel,at:FieldValue.serverTimestamp(),failed:FieldValue.increment(failures),
      expired:FieldValue.increment(expired),receipts:FieldValue.increment(receiptFailures)
    },{merge:true}).catch(error=>console.warn('Unable to record push health',error.code));
  }
  if(receiptFailures)console.warn('Staff push receipt writes failed', {count: receiptFailures});
  if (failures) console.warn('Staff push deliveries failed', {count: failures});
}

exports.staffBroadcastPush = onDocumentCreated({...options, document: 'staffNotifications/{id}'},
  event => deliver(event));
exports.staffInboxPush = onDocumentCreated({...options, document: 'staffInbox/{uid}/messages/{id}'},
  event => deliver(event, event.params.uid));


async function escalateUnconfirmedAssignments(now){
  const policyRef=db.doc('config/assignmentEscalationPolicy');
  const policy=(await policyRef.get()).data();
  if(policy?.enabled!==true||!Number.isInteger(policy.minutes)||policy.minutes<61||policy.minutes>4320)return;
  const cutoff=Timestamp.fromMillis(now.toMillis()-policy.minutes*60000);
  const queue=await db.collection('assignmentEscalations').where('openedAt','<=',cutoff).orderBy('openedAt').limit(80).get();
  async function process(item){
    await db.runTransaction(async tx=>{
      const [pending,currentPolicy]=await Promise.all([tx.get(item.ref),tx.get(policyRef)]);
      const setting=currentPolicy.data(), record=pending.data();
      if(!record||setting?.enabled!==true||!Number.isInteger(setting.minutes)||setting.minutes<61||setting.minutes>4320||
        record.openedAt.toMillis()>now.toMillis()-setting.minutes*60000)return;
      const source=db.doc('staffInbox/'+record.recipient+'/messages/'+record.message);
      const [original,accepted,manager,managerProfile]=await Promise.all([
        tx.get(source),tx.get(source.collection('receipts').doc('accepted')),
        tx.get(db.doc('staffAccess/'+record.manager)),tx.get(db.doc('employeeProfiles/'+record.manager))
      ]);
      if(original.exists&&original.get('sender')===record.manager&&!accepted.exists&&manager.get('active')===true&&manager.get('role')===-1&&
         managerProfile.get('loginDisabled')!==true&&now.toMillis()-record.openedAt.toMillis()<=7*86400000){
        const ref=db.doc('staffInbox/'+record.manager+'/messages/escalated-'+record.message);
        tx.set(ref,{title:'تكليف متأخر دون تأكيد',body:('المنسوب: '+record.name+'\n'+original.get('body')+
          '\nراجع قسم تأكيدات التكليف المتأخرة.').slice(0,1000),sender:'system',sentAt:FieldValue.serverTimestamp()});
      }
      tx.delete(item.ref);
    });
  }
  for(let offset=0;offset<queue.size;offset+=8){
    await Promise.all(queue.docs.slice(offset,offset+8).map(process));
  }
}
exports.dispatchScheduledStaffNotifications = onSchedule({
  region: 'europe-west1', schedule: 'every 1 minutes', timeZone: 'Asia/Riyadh'
}, async event => {
  const health=db.doc('config/ops-health-scheduler');
  try{
    const readiness = db.doc('config/scheduled-staff-notifications');
    if ((await readiness.get()).get('enabled') !== true) await readiness.set({enabled:true});
    const now = Timestamp.now();
    const queue = await db.collection('scheduledStaffNotifications')
      .where('dueAt', '<=', now).orderBy('dueAt').limit(100).get();
    for (const job of queue.docs) {
      await db.runTransaction(async transaction => {
        const current = await transaction.get(job.ref);
        if (!current.exists || current.get('dueAt').toMillis() > now.toMillis()) return;
        const {title, body, sender, recipient} = current.data();
        const senderAccess = await transaction.get(db.doc('staffAccess/' + sender));
        const senderProfile = await transaction.get(db.doc('employeeProfiles/' + sender));
        if (senderAccess.get('active') === true && senderAccess.get('role') === -1 &&
            senderProfile.get('loginDisabled') !== true && (!recipient || await activeRecipient(recipient))) {
          const path = recipient ? 'staffInbox/' + recipient + '/messages' : 'staffNotifications';
          transaction.create(db.doc(path + '/scheduled-' + current.id),
            {title, body, sender, sentAt:FieldValue.serverTimestamp()});
        }
        transaction.delete(job.ref);
      });
    }
    const escalationService=db.doc('config/assignmentEscalationService');
    if((await escalationService.get()).get('enabled')!==true)await escalationService.set({enabled:true});
    await escalateUnconfirmedAssignments(now);
    await scheduleReminders.dispatch(db, FieldValue.serverTimestamp(), event.scheduleTime);
    await health.set({lastSuccess:FieldValue.serverTimestamp()},{merge:true});
  }catch(error){
    const code=String(error.code||'unknown').replace(/[^a-z0-9/-]/gi,'').slice(0,60)||'unknown';
    await health.set({lastFailure:FieldValue.serverTimestamp(),failureCode:code},{merge:true})
      .catch(loggingError=>console.warn('Unable to record scheduler health',loggingError.code));
    throw error;
  }
});


const requestOptions = document => ({region:'europe-west1',document});
const safeId = value => typeof value==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const activeIds = async (collection, key, value) => {
  if(typeof value!=='string'||!value)return [];
  const query=await db.collection(collection).where(key,'==',value).get();
  return query.docs.filter(doc=>doc.get('active')===true&&doc.get('loginDisabled')!==true).map(doc=>doc.id);
};
async function queueRequestNotice(kind, document, candidates) {
  if(!safeId(document.id))return;
  const messageId='request-'+kind+'-'+document.id;
  for (const uid of new Set(candidates.filter(safeId))) {
    if(!await activeRecipient(uid))continue;
    const ref=db.doc('staffInbox/'+uid+'/messages/'+messageId);
    await db.runTransaction(async tx=>{
      const present=await tx.get(ref);
      const current=await tx.get(document.ref);
      if(present.exists||!current.exists)return;
      const data=current.data();
      if(kind==='accountability'&&(data.status!=='sent'||data.archivedAt||data.teacher!==document.get('teacher')))return;
      if(kind!=='accountability'&&data.status!=='open')return;
      tx.create(ref,{
        title:kind==='accountability'?'طلب رد على مساءلة':kind==='signature'?'طلب اطلاع أو توقيع':'طلب توقيع تكليف',
        body:'لديك طلب يحتاج إجراء في منصة المتابعة. افتح الطلب من حسابك.',
        sender:data.createdBy||'system',sentAt:FieldValue.serverTimestamp()
      });
    });
  }
}

exports.notifyAccountabilityRequest=onDocumentWritten(requestOptions('accountability/{id}'),async event=>{
  const before=event.data?.before,after=event.data?.after;
  if(!after?.exists||after.get('status')!=='sent'||after.get('archivedAt')||
      (before?.get('status')==='sent'&&before.get('teacher')===after.get('teacher')))return;
  const name=after.get('teacher');
  const matches=(await Promise.all([activeIds('teacherProfiles','scheduleName',name),activeIds('employeeProfiles','name',name)])).flat();
  // Names are the existing authorization key for these records. Skip ambiguous matches.
  if(new Set(matches).size===1)await queueRequestNotice('accountability',after,matches);
});

exports.notifyDocumentSignatureRequest=onDocumentWritten(requestOptions('signDocuments/{id}'),async event=>{
  const before=event.data?.before,after=event.data?.after;
  if(!after?.exists||after.get('status')!=='open'||before?.get('status')==='open')return;
  const targets=after.get('targetKeys');
  if(!Array.isArray(targets))return;
  const candidates=[];
  for(const key of targets){
    if(typeof key!=='string')continue;
    if(key.startsWith('s:')){
      const role=Number(key.slice(2));
      if(Number.isInteger(role)&&role>=-1&&role<=7){
        const staff=await db.collection('staffAccess').where('role','==',role).get();
        const eligible=staff.docs.filter(doc=>doc.get('active')===true);
        if(eligible.length===1)candidates.push(eligible[0].id);
      }
    }else if(key.startsWith('e:')||key.startsWith('t:')){
      const employee=key.startsWith('e:');
      const matches=await activeIds(employee?'employeeProfiles':'teacherProfiles',employee?'name':'scheduleName',key.slice(2));
      if(matches.length===1)candidates.push(matches[0]);
    }
  }
  await queueRequestNotice('signature',after,candidates);
});

exports.notifyAssignmentSignatureRequest=onDocumentWritten(requestOptions('assignments/{id}'),async event=>{
  const before=event.data?.before,after=event.data?.after;
  if(!after?.exists||after.get('status')!=='open'||before?.get('status')==='open')return;
  const targets=after.get('order');
  if(!Array.isArray(targets))return;
  const signed=new Set(after.get('signedUids')||targets.slice(0,after.get('signedCount')||0));
  await queueRequestNotice('assignment',after,targets.filter(uid=>!signed.has(uid)));
});
