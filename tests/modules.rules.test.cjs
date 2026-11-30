// Rules tests for the school modules added in Nov 2026: announcements (and the public display screen) and school radio.
const {test,before,after}=require('node:test');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,getDocs,collection,query,where,orderBy,limit,updateDoc,deleteDoc,serverTimestamp}=require('firebase/firestore');
const fs=require('node:fs');let env;
before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-followup-modules',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
  await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();
    await setDoc(doc(d,'staffAccess/admin'),{active:true,role:-1});
    await setDoc(doc(d,'staffAccess/staff0'),{active:true,role:0});
    await setDoc(doc(d,'teacherProfiles/teacher'),{active:true,scheduleName:'معلم أول'});
    await setDoc(doc(d,'employeeProfiles/emp'),{active:true,name:'إداري'});
    const base={body:'نص',start:'2026-11-01',end:'',active:true,createdBy:'admin',updatedBy:'admin'};
    for(const a of ['all','teachers','employees','screen'])await setDoc(doc(d,'announcements/'+a),{...base,title:a,audience:a});
    await setDoc(doc(d,'radioPrograms/r1'),radio('admin'));
  });
});
after(async()=>env&&env.cleanup());
const db=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'password'}}).firestore();
const anon=()=>env.unauthenticatedContext().firestore();
const ts=serverTimestamp;
function announcement(uid,over={}){return {title:'إعلان',body:'نص الإعلان',audience:'all',start:'2026-11-26',end:'',active:true,createdBy:uid,createdAt:ts(),updatedBy:uid,updatedAt:ts(),...over};}
function radio(uid,over={}){return {date:'2026-11-29',classId:'g1-1',classLabel:'الأول 1/1',supervisor:'',theme:'',segments:[{part:'القرآن الكريم',student:''}],status:'planned',rating:0,notes:'',createdBy:uid,createdAt:ts(),updatedBy:uid,updatedAt:ts(),...over};}

test('announcements: only the manager publishes, with valid fields',async()=>{
  await assertSucceeds(setDoc(doc(db('admin'),'announcements/n1'),announcement('admin')));
  await assertFails(setDoc(doc(db('admin'),'announcements/n2'),announcement('someoneElse')));
  await assertFails(setDoc(doc(db('admin'),'announcements/n3'),announcement('admin',{audience:'parents'})));
  await assertFails(setDoc(doc(db('admin'),'announcements/n4'),announcement('admin',{title:'x'.repeat(121)})));
  await assertFails(setDoc(doc(db('admin'),'announcements/n5'),announcement('admin',{start:'2026-11-26',end:'2026-11-20'})));
  await assertFails(setDoc(doc(db('admin'),'announcements/n6'),announcement('admin',{extra:true})));
  await assertFails(setDoc(doc(db('teacher'),'announcements/n7'),announcement('teacher')));
  await assertFails(setDoc(doc(db('emp'),'announcements/n8'),announcement('emp')));
  await assertFails(setDoc(doc(db('staff0'),'announcements/n9'),announcement('staff0')));
});

test('announcements: the display screen requires an authorized account',async()=>{
  await assertFails(getDoc(doc(anon(),'announcements/screen')));
  await assertSucceeds(getDoc(doc(db('teacher'),'announcements/screen')));
  await assertFails(getDocs(query(collection(anon(),'announcements'),where('audience','==','screen'))));
  await assertSucceeds(getDocs(query(collection(db('teacher'),'announcements'),where('audience','==','screen'))));
  await assertFails(getDoc(doc(anon(),'announcements/all')));
  await assertFails(getDocs(collection(anon(),'announcements')));
  await assertFails(getDocs(query(collection(anon(),'announcements'),where('audience','==','all'))));
});

test('announcements: each audience reads only what is addressed to it',async()=>{
  await assertSucceeds(getDoc(doc(db('teacher'),'announcements/all')));
  await assertSucceeds(getDoc(doc(db('teacher'),'announcements/teachers')));
  await assertFails(getDoc(doc(db('teacher'),'announcements/employees')));
  await assertSucceeds(getDocs(query(collection(db('teacher'),'announcements'),where('audience','==','teachers'))));
  await assertSucceeds(getDoc(doc(db('emp'),'announcements/employees')));
  await assertFails(getDoc(doc(db('emp'),'announcements/teachers')));
  await assertSucceeds(getDocs(collection(db('admin'),'announcements')));
});

test('announcements: the manager can stop or resume but not rewrite or delete',async()=>{
  await assertSucceeds(updateDoc(doc(db('admin'),'announcements/all'),{active:false,updatedBy:'admin',updatedAt:ts()}));
  await assertFails(updateDoc(doc(db('admin'),'announcements/all'),{title:'معدل',updatedBy:'admin',updatedAt:ts()}));
  await assertFails(updateDoc(doc(db('teacher'),'announcements/teachers'),{active:false,updatedBy:'teacher',updatedAt:ts()}));
  await assertFails(deleteDoc(doc(db('admin'),'announcements/all')));
});

test('radio programs: manager only, validated, cancelled instead of deleted',async()=>{
  await assertSucceeds(setDoc(doc(db('admin'),'radioPrograms/r2'),radio('admin')));
  await assertFails(setDoc(doc(db('admin'),'radioPrograms/r3'),radio('admin',{rating:6})));
  await assertFails(setDoc(doc(db('admin'),'radioPrograms/r4'),radio('admin',{status:'deleted'})));
  await assertFails(setDoc(doc(db('admin'),'radioPrograms/r5'),radio('admin',{date:'29-11-2026'})));
  await assertFails(setDoc(doc(db('admin'),'radioPrograms/r6'),radio('admin',{segments:Array.from({length:16},()=>({part:'x',student:''}))})));
  await assertFails(setDoc(doc(db('teacher'),'radioPrograms/r7'),radio('teacher')));
  await assertFails(getDoc(doc(db('teacher'),'radioPrograms/r1')));
  await assertFails(getDoc(doc(anon(),'radioPrograms/r1')));
  await assertSucceeds(updateDoc(doc(db('admin'),'radioPrograms/r1'),{status:'done',rating:4,updatedBy:'admin',updatedAt:ts()}));
  await assertFails(updateDoc(doc(db('admin'),'radioPrograms/r1'),{date:'2026-12-01',updatedBy:'admin',updatedAt:ts()}));
  await assertFails(updateDoc(doc(db('admin'),'radioPrograms/r1'),{status:'cancelled',updatedBy:'other',updatedAt:ts()}));
  await assertFails(deleteDoc(doc(db('admin'),'radioPrograms/r1')));
});

test('activity log: append-only, own name, server time, manager reads',async()=>{
  const entry=(uid,over={})=>({at:ts(),uid,section:'الإعلانات',action:'إنشاء',target:'إعلان',path:'announcements/x',...over});
  await assertSucceeds(setDoc(doc(db('teacher'),'activityLog/a1'),entry('teacher')));
  await assertSucceeds(setDoc(doc(db('emp'),'activityLog/a2'),entry('emp')));
  await assertFails(setDoc(doc(db('teacher'),'activityLog/a3'),entry('admin')));
  await assertFails(setDoc(doc(db('teacher'),'activityLog/a4'),entry('teacher',{at:new Date('2020-01-01')})));
  await assertFails(setDoc(doc(db('teacher'),'activityLog/a5'),entry('teacher',{extra:1})));
  await assertFails(setDoc(doc(db('teacher'),'activityLog/a6'),entry('teacher',{target:'x'.repeat(161)})));
  await assertFails(setDoc(doc(anon(),'activityLog/a7'),entry('nobody')));
  await assertFails(getDoc(doc(db('teacher'),'activityLog/a1')));
  await assertSucceeds(getDocs(collection(db('admin'),'activityLog')));
  await assertFails(updateDoc(doc(db('teacher'),'activityLog/a1'),{target:'تزوير'}));
  await assertFails(updateDoc(doc(db('admin'),'activityLog/a1'),{target:'تزوير'}));
  await assertFails(deleteDoc(doc(db('admin'),'activityLog/a1')));
  await assertFails(deleteDoc(doc(db('teacher'),'activityLog/a1')));
});

test('staff notifications: manager sends, active personnel read, and records are immutable', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const f = context.firestore();
    await setDoc(doc(f, 'accountabilityRecorders/rec'), {active:true});
    await setDoc(doc(f, 'teacherProfiles/disabledTeacher'), {active:true,loginDisabled:true});
  });
  const message = {title:'إشعار عام',body:'مضمون الإشعار',sender:'admin',sentAt:ts()};
  const ref = uid => doc(db(uid), 'staffNotifications/message');
  const inbox = firestore => query(collection(firestore, 'staffNotifications'), orderBy('sentAt', 'desc'), limit(40));
  await assertSucceeds(setDoc(ref('admin'), message));
  for (const uid of ['admin', 'teacher', 'emp', 'staff0', 'rec']) {
    await assertSucceeds(getDocs(inbox(db(uid))));
  }
  await assertFails(getDocs(inbox(anon())));
  await assertFails(getDocs(inbox(db('unrelated'))));
  await assertFails(getDocs(inbox(db('disabledTeacher'))));
  await assertFails(getDocs(collection(db('teacher'), 'staffNotifications')));
  await assertFails(setDoc(doc(db('teacher'), 'staffNotifications/other'), {...message,sender:'teacher'}));
  await assertFails(setDoc(doc(db('admin'), 'staffNotifications/other'), {...message,sender:'other'}));
  await assertFails(updateDoc(ref('admin'), {body:'تعديل'}));
  await assertFails(deleteDoc(ref('admin')));
});

test('staff push subscriptions belong to the account and private messages only appear in its inbox', async () => {
  const device = 'a'.repeat(64);
  const path = 'staffPushAccounts/teacher/staffPushDevices/' + device;
  const subscription = {
    uid: 'teacher',
    endpoint: 'https://fcm.googleapis.com/fcm/send/example',
    auth: 'a'.repeat(22),
    p256dh: 'b'.repeat(87),
    updatedAt: ts()
  };
  await assertSucceeds(setDoc(doc(db('teacher'), path), subscription));
  await assertFails(getDoc(doc(db('staff0'), path)));
  await assertFails(getDoc(doc(db('admin'), path)));
  await assertFails(setDoc(doc(db('teacher'), path), {...subscription, uid:'staff0'}));
  await assertFails(setDoc(doc(db('staff0'), path), subscription));
  await assertFails(setDoc(doc(db('unrelated'), 'staffPushAccounts/unrelated/staffPushDevices/' + device),
    {...subscription, uid:'unrelated'}));

  const message = {title:'إشعار خاص', body:'مضمون الإشعار', sender:'admin', sentAt:ts()};
  const inbox = 'staffInbox/teacher/messages';
  await assertSucceeds(setDoc(doc(db('admin'), inbox + '/notice'), message));
  await assertFails(setDoc(doc(db('staff0'), inbox + '/notice2'), {...message, sender:'staff0'}));
  await assertSucceeds(getDocs(query(collection(db('teacher'), inbox), orderBy('sentAt', 'desc'), limit(40))));
  await assertFails(getDocs(query(collection(db('staff0'), inbox), limit(40))));
  await assertFails(getDoc(doc(anon(), inbox + '/notice')));
  await assertSucceeds(deleteDoc(doc(db('teacher'), path)));
});

test('only the recipient can acknowledge opening an existing private notification', async () => {
  const path = 'staffInbox/teacher/messages/read-receipt-test';
  await assertSucceeds(setDoc(doc(db('admin'), path), {
    title:'تنبيه', body:'رسالة خاصة', sender:'admin', sentAt:ts()
  }));
  const receipt = path + '/receipts/opened';
  await assertFails(setDoc(doc(db('staff0'), receipt), {openedAt:ts()}));
  await assertFails(setDoc(doc(db('admin'), receipt), {openedAt:ts()}));
  await assertFails(setDoc(doc(db('teacher'), path + '-missing/receipts/opened'), {openedAt:ts()}));
  await assertSucceeds(setDoc(doc(db('teacher'), receipt), {openedAt:ts()}));
  await assertSucceeds(getDoc(doc(db('admin'), receipt)));
  await assertFails(getDoc(doc(db('staff0'), receipt)));
  await assertFails(setDoc(doc(db('teacher'), receipt), {openedAt:ts()}));
});

test('device readiness requires an owned registered subscription and exposes no push keys', async () => {
  const id = 'b'.repeat(64);
  const target = 'staffPushReadiness/teacher';
  const record = {deviceId:id,verifiedAt:ts()};
  await assertFails(setDoc(doc(db('teacher'),target),record));
  await assertSucceeds(setDoc(doc(db('teacher'),'staffPushAccounts/teacher/staffPushDevices/'+id),{
    uid:'teacher',endpoint:'https://fcm.googleapis.com/fcm/send/readiness-test',
    auth:'a'.repeat(22),p256dh:'b'.repeat(87),updatedAt:ts()
  }));
  await assertFails(setDoc(doc(db('staff0'),target),record));
  await assertSucceeds(setDoc(doc(db('teacher'),target),record));
  await assertSucceeds(getDoc(doc(db('admin'),target)));
  await assertFails(getDoc(doc(db('staff0'),target)));
  await assertFails(getDoc(doc(db('admin'),'staffPushAccounts/teacher/staffPushDevices/'+id)));
});

test('teachers read only their assigned weekly virtual lesson links on remote days',async()=>{
  const week='2026-11-29', remote='c1-d0-p1', onsite='c1-d1-p1', holiday='c1-d2-p1', other='c1-d0-p2', waiting='c1-d0-p3';
  await env.withSecurityRulesDisabled(async context=>{
    const d=context.firestore();
    await setDoc(doc(d,'weekModes/'+week),{mode:'remote',days:{1:'onsite',2:'holiday'}});
    await setDoc(doc(d,'teacherLessonAccess/teacher'),{lessonIds:{[remote]:true,[onsite]:true,[holiday]:true}});
    await setDoc(doc(d,'config/subs-'+week),{map:{[waiting]:{t:'معلم أول'}}});
    for(const id of [remote,onsite,holiday,other,waiting])await setDoc(doc(d,'links/'+id+'@'+week),{url:'https://example.org/lesson'});
  });
  const read=(uid,id)=>getDoc(doc(db(uid),'links/'+id+'@'+week));
  await assertSucceeds(read('teacher',remote));
  await assertSucceeds(read('teacher',waiting));
  await assertFails(read('teacher',onsite));
  await assertFails(read('teacher',holiday));
  await assertFails(read('teacher',other));
  await assertFails(setDoc(doc(db('teacher'),'links/'+remote+'@'+week),{url:'https://example.org/changed'}));
  await assertSucceeds(read('admin',onsite));
});

test('monitors see weekly links only for teachers assigned to their monitoring scope',async()=>{
  const owned='c1-d0-p1', other='c2-d0-p1', week='2026-11-29';
  await env.withSecurityRulesDisabled(async context=>{
    const d=context.firestore();
    await setDoc(doc(d,'staffAccess/monitor-example'),{active:true,role:4});
    await setDoc(doc(d,'config/monitors'),{teachers:{m0:['معلم أول']}});
    await setDoc(doc(d,'lessonCatalog/'+owned),{teacher:'معلم أول'});
    await setDoc(doc(d,'lessonCatalog/'+other),{teacher:'معلم آخر'});
    for(const id of [owned,other])await setDoc(doc(d,'links/'+id+'@'+week),{url:'https://example.org/lesson'});
  });
  const monitor=db('monitor-example');
  await assertSucceeds(getDoc(doc(monitor,'links/'+owned+'@'+week)));
  await assertFails(getDoc(doc(monitor,'links/'+other+'@'+week)));
  await assertFails(setDoc(doc(monitor,'links/'+owned+'@'+week),{url:'https://example.org/changed'}));
});

test('staff can record their own broadcast receipt once across devices',async()=>{
  const path='staffNotifications/broadcast-receipt';
  await assertSucceeds(setDoc(doc(db('admin'),path),{
    title:'إشعار عام',body:'اختبار الاطلاع',sender:'admin',sentAt:ts()
  }));
  const receipt=path+'/receipts/teacher';
  await assertFails(setDoc(doc(db('emp'),receipt),{openedAt:ts()}));
  await assertFails(setDoc(doc(db('teacher'),'staffNotifications/missing/receipts/teacher'),{openedAt:ts()}));
  await assertFails(setDoc(doc(db('teacher'),receipt),{openedAt:ts(),extra:true}));
  await assertSucceeds(setDoc(doc(db('teacher'),receipt),{openedAt:ts()}));
  await assertSucceeds(getDoc(doc(db('teacher'),receipt)));
  await assertFails(getDoc(doc(db('emp'),receipt)));
  await assertFails(updateDoc(doc(db('teacher'),receipt),{openedAt:ts()}));
  await assertFails(deleteDoc(doc(db('teacher'),receipt)));
});

test('only managers can adjust or cancel a scheduled notification before its deadline',async()=>{
  const path='scheduledStaffNotifications/manage-job';
  const admin=doc(db('admin'),path),teacher=doc(db('teacher'),path);
  const job={title:'تذكير',body:'اختبار',sender:'admin',recipient:'teacher',dueAt:new Date(Date.now()+3600000)};
  await assertSucceeds(setDoc(admin,job));
  await assertFails(getDoc(teacher));
  await assertFails(updateDoc(teacher,{title:'تعديل'}));
  await assertFails(deleteDoc(teacher));
  await assertFails(updateDoc(admin,{sender:'teacher'}));
  await assertFails(updateDoc(admin,{dueAt:new Date(0)}));
  await assertSucceeds(updateDoc(admin,{body:'تم التعديل',recipient:''}));
  await assertSucceeds(deleteDoc(admin));
  await env.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),path),{...job,dueAt:new Date(0)});
  });
  await assertFails(updateDoc(admin,{dueAt:job.dueAt}));
  await assertFails(deleteDoc(admin));
});

test('configuration requires the appropriate authenticated role',async()=>{
  for(const path of ['config/main','config/monitors','config/secure','meta/rules2','weekModes/2026-11-29']){
    await assertFails(getDoc(doc(anon(),path)));
    await assertSucceeds(getDoc(doc(db('admin'),path)));
  }
  await assertSucceeds(getDoc(doc(db('staff0'),'config/monitors')));
  await assertFails(getDoc(doc(db('teacher'),'config/monitors')));
  await assertFails(getDoc(doc(db('staff0'),'config/secure')));
});
