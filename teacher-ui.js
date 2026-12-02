// Read-only teacher dashboard. Existing lesson identifiers and Firebase records are retained.
FollowupAppCheck.activate(firebase.initializeApp(window.FIREBASE_CONFIG));
const auth=firebase.auth(),rawDb=firebase.firestore(),db=ProtectedRecords.wrapDb(rawDb,rawDb,auth),$=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STATUS={done:['✓','تمت في وقتها'],late:['◷','بدأت متأخرة'],absent:['×','لم تُعقد'],tech:['!','مشكلة تقنية'],pending:['○','لم تُرصد']};
let mine=[],logs={},lessonLinks={},stops=[],generation=0,profile=null,exporting=false,subs={},subsStop=null;
let teacherLessonTimes={},teacherLessonExceptions={};
const teacherSlot=s=>{const range=teacherLessonTimes[s.id];return window.SchoolTimetable?.validRange(range)?[SLOTS[s.slot][0],...range]:SLOTS[s.slot];};
// Waiting (substitute) lessons assigned by the administrator: config/subs-<week> = {map:{lessonId:{t:substitute,o:original}}}
function computeMine(){if(!teacherOnline()){mine=[];return;}const n=profile.scheduleName;mine=S.filter(s=>WeekModes.remote(teacherModes,WEEK,s.day)).filter(s=>!['cancelled','merged'].includes(teacherLessonExceptions[s.id]?.kind)).filter(s=>{const x=subs[s.id];return x&&x.t?x.t===n:s.teacher===n}).map(s=>{const x=subs[s.id];return x&&x.t===n?{...s,subFor:s.teacher}:s})}
function subscribeSubs(){if(!teacherOnline()){if(subsStop)subsStop();subsStop=null;subs={};teacherLessonExceptions={};paintLessonExceptions();computeMine();subscribe();return;}if(subsStop){try{subsStop()}catch(e){}subsStop=null}const wk=WEEK,current=generation;let first=true;
  const apply=(m,exceptions)=>{if(wk!==WEEK||current!==generation||!profile)return;
    const next=m&&typeof m==='object'?m:{};
    const changed=first||JSON.stringify(next)!==JSON.stringify(subs)||JSON.stringify(exceptions)!==JSON.stringify(teacherLessonExceptions);
    first=false;subs=next;teacherLessonExceptions=exceptions;paintLessonExceptions();
    if(changed){computeMine();subscribe();}else render();
  };
  subsStop=rawDb.doc('config/subs-'+wk).onSnapshot(d=>{const v=d.exists?d.data():null;teacherLessonTimes=v?.times||{};apply(v&&v.map,v?.exceptions||{})},()=>{teacherLessonTimes={};apply({},{});})}
let teacherModes={},teacherModesReady=false,teacherModeStop=null;
let onsiteTeacherData=null,onsiteTeacherReady=false,onsiteTeacherError=null,onsiteTeacherStop=null;
let teacherCoverage={},teacherCoverageStop=null;
function watchTeacherCoverage(){
  teacherCoverageStop?.();teacherCoverage={};
  const week=WEEK, current=generation;
  teacherCoverageStop=rawDb.doc('config/subs-onsite-coverage-'+week).onSnapshot(snapshot=>{
    if(current!==generation||week!==WEEK||!profile)return;
    teacherCoverage=snapshot.data()?.days||{};render();
  },()=>{if(current===generation&&week===WEEK){teacherCoverage={};render()}});
}
let teacherScheduleSyncedAt=null;
function paintScheduleConnection(){
  let notice=$('teacherScheduleConnection');
  if(!notice){
    notice=document.createElement('p');notice.id='teacherScheduleConnection';notice.className='empty';
    notice.setAttribute('role','status');$('period').after(notice);
  }
  const synced=teacherScheduleSyncedAt?new Intl.DateTimeFormat('ar-SA',{timeZone:'Asia/Riyadh',timeStyle:'short',dateStyle:'short'}).format(teacherScheduleSyncedAt):'لم تكتمل المزامنة بعد';
  notice.textContent=(window.navigator?.onLine!==false?'الجهاز متصل بالشبكة':'الجهاز غير متصل · الجدول المحمّل قد لا يعكس آخر التغييرات')+' · آخر تحقق من الجدول: '+synced;
}
window.addEventListener('online',paintScheduleConnection);
window.addEventListener('offline',paintScheduleConnection);
function onsiteMine(){return teacherModesReady&&profile?OnsiteSchedule.lessons(OnsiteSchedule.withCoverage(onsiteTeacherData,teacherCoverage),teacherModes,WEEK,{teacher:profile.scheduleName}):[];}
function visibleMine(){return [...mine,...onsiteMine()].sort((a,b)=>a.day-b.day||a.slot-b.slot);}
function teacherOnline(){return teacherModesReady&&WeekModes.remote(teacherModes,WEEK)}
function paintTeacherMode(){let notice=$('teacherWeekMode');if(!notice){notice=document.createElement('p');notice.id='teacherWeekMode';notice.className='empty';$('period').after(notice);}const onsite=DAYS.filter((d,i)=>WeekModes.dayMode(teacherModes,WEEK,i)==='onsite'),hol=DAYS.filter((d,i)=>WeekModes.dayMode(teacherModes,WEEK,i)==='holiday');notice.hidden=false;notice.textContent=!teacherModesReady?'جارٍ تحميل اختيار المدير للجدول…':onsiteTeacherError&&onsite.length?'تعذّر تحميل الجدول الحضوري. حدّث الصفحة للمحاولة مجددًا.':onsite.length&&!onsiteTeacherReady?'جارٍ تحميل الجدول الحضوري المعتمد…':hol.length===5?'الأسبوع إجازة · لا تُحتسب حصصه في التقارير':onsite.length===5?'الجدول المعتمد من المدير: حضوري':onsite.length||hol.length?'الجدول حسب اختيار المدير لكل يوم'+(onsite.length?' · أيام الحضور: '+onsite.map(d=>d.n).join('، '):'')+(hol.length?' · أيام الإجازة (لا تُحتسب): '+hol.map(d=>d.n).join('، '):''):'الجدول المعتمد من المدير: عن بُعد';for(const selector of ['section.next','.sectionhead','#dayTabs','#lessons','#printReport'])document.querySelectorAll('#account '+selector).forEach(el=>el.hidden=!teacherModesReady);document.querySelectorAll('#account .metrics,#account #downloadPdf').forEach(el=>el.hidden=!teacherOnline());$('day').disabled=!teacherModesReady;$('statusFilter').disabled=!teacherModesReady;$('downloadPdf').textContent='تحميل تقرير حصص عن بُعد PDF';if(!teacherModesReady)$('lessons').innerHTML='';}
function watchTeacherModes(){if(teacherModeStop)teacherModeStop();teacherModesReady=false;paintTeacherMode();teacherModeStop=rawDb.collection('weekModes').onSnapshot(q=>{if(q.metadata?.fromCache===false)teacherScheduleSyncedAt=new Date();paintScheduleConnection();const initial=!teacherModesReady;teacherModes={};q.docs.forEach(d=>teacherModes[d.id]=d.data());teacherModesReady=true;paintDays();if(initial)$('day').value=todayIndex()>=0?String(todayIndex()):'all';if(profile){computeMine();subscribe();subscribeSubs();}paintTeacherMode();},()=>{paintScheduleConnection();if(window.navigator?.onLine===false&&teacherModesReady)return;teacherModesReady=false;stops.forEach(f=>f());stops=[];mine=[];logs={};paintTeacherMode();$('teacherWeekMode').textContent='تعذّر تحميل نوع الأسبوع. حدّث الصفحة لإظهار الجدول الصحيح.';});}
const lessonStatus=id=>Object.hasOwn(STATUS,logs[id]?.status)&&logs[id].status!=='pending'?logs[id].status:'pending';
function riyadhDate(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
const todayIndex=()=>DAYS.findIndex(d=>d.g===riyadhDate());
const starts=s=>new Date(DAYS[s.day].g+'T'+teacherSlot(s)[1].padStart(5,'0')+':00+03:00').getTime();
const ends=s=>new Date(DAYS[s.day].g+'T'+teacherSlot(s)[2].padStart(5,'0')+':00+03:00').getTime();
const badge=k=>`<span class="badge ${k}"><span aria-hidden="true">${STATUS[k][0]}</span>${STATUS[k][1]}</span>`;
function stats(){const total=mine.length,logged=mine.filter(s=>lessonStatus(s.id)!=='pending').length,held=mine.filter(s=>['done','late'].includes(lessonStatus(s.id))).length,issues=mine.filter(s=>['late','absent','tech'].includes(lessonStatus(s.id))).length;return{total,logged,held,issues,pending:total-logged,percent:total?Math.round(logged*100/total):0}}
function notes(l){const parts=[['notesVC','حسب فيوكلاس'],['notesSup','حسب المسؤول المتابع'],['notesAdm','حسب المشرف']].filter(([k])=>l[k]);let html=parts.map(([k,title])=>`<div class="note"><strong>${title}</strong>${esc(l[k])}</div>`).join('');if(l.notes)html+=`<div class="note"><strong>${parts.length?'الملاحظات المجمعة':'الملاحظات'}</strong>${esc(l.notes)}</div>`;return html||'<div class="note">لا توجد ملاحظات مسجلة.</div>'}
function averageRating(l){const v=[l.rating,l.ratingMon].map(Number).filter(x=>x>0);return v.length?(v.reduce((a,b)=>a+b,0)/v.length).toFixed(1).replace(/\.0$/,'')+' / 5':'—'}
function report(s){const l=logs[s.id]||{},last=l.updatedAt||l.monAt;let updated='';if(last){const raw=typeof last.toDate==='function'?last.toDate():new Date(last);if(!Number.isNaN(raw.getTime()))updated=`<p class="muted">آخر تحديث: ${esc(raw.toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'}))}</p>`}return `<div class="report"><dl>${[['دخول المعلم',l.entry||'—'],['حضور الطلاب',l.present??'—'],['غياب الطلاب',l.absent??'—'],['التقييم',averageRating(l)],['تسجيل الحصة',l.recorded==='yes'?'نعم':l.recorded==='no'?'لا':'—'],['الحالة',STATUS[lessonStatus(s.id)][1]]].map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${notes(l)}${updated}</div>`}
function lessonHeader(s){return `<div class="lesson-head"><div class="time">${teacherSlot(s)[1]}<small>${teacherSlot(s)[2]}</small></div><div><h4>${esc(s.subj)}${s.subFor?` <span style="display:inline-block;font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;background:#f3e8cf;color:#8a5a00;vertical-align:middle">حصة انتظار · بدل ${esc(s.subFor)}</span>`:''}</h4><p>${esc(CLS[s.cls])} · ${esc(s.label)}</p><p>${DAYS[s.day].n} · ${DAYS[s.day].h}هـ</p></div>${badge(lessonStatus(s.id))}</div>`}
function remoteFilterEnabled(){const d=$('day').value;return teacherModesReady&&(d==='all'?teacherOnline():WeekModes.remote(teacherModes,WEEK,Number(d)));}
function filtered(){const d=$('day').value,k=remoteFilterEnabled()?$('statusFilter').value:'all';return visibleMine().filter(s=>(d==='all'||s.day===+d)&&(k==='all'||s.mode!=='onsite'&&lessonStatus(s.id)===k))}
function renderNext(){if(!teacherModesReady)return;const today=todayIndex(),onsiteToday=today>=0&&!WeekModes.remote(teacherModes,WEEK,today);if(today>=0&&WeekModes.holiday(teacherModes,WEEK,today)||WeekModes.holiday(teacherModes,WEEK)){$('nextLabel').textContent='الجدول المعتمد';$('nextTitle').textContent='إجازة';$('nextMeta').textContent='لا تُحتسب حصص هذا اليوم في التقارير';$('nextTime').textContent=today>=0?DAYS[today].n:'الأسبوع المعروض';$('nextHelp').textContent='حسب اختيار المدير';return;}if(!teacherOnline()||onsiteToday){const list=onsiteMine();$('nextLabel').textContent='الجدول المعتمد';$('nextTitle').textContent='حصص حضورية';$('nextMeta').textContent=list.length+' حصة حضورية هذا الأسبوع';$('nextTime').textContent=today>=0?DAYS[today].n:'الأسبوع المعروض';$('nextHelp').textContent='حسب اختيار المدير';return;}const now=Date.now(),running=mine.find(s=>starts(s)<=now&&ends(s)>now),next=running||mine.filter(s=>starts(s)>now).sort((a,b)=>starts(a)-starts(b))[0];if(next){$('nextLabel').textContent=running?'حصتك الجارية الآن':'حصتك القادمة';$('nextTitle').textContent=next.subj;$('nextMeta').textContent=`${CLS[next.cls]} · ${DAYS[next.day].n} ${DAYS[next.day].h}هـ · ${next.label}`;$('nextTime').textContent=`${SLOTS[next.slot][1]} — ${SLOTS[next.slot][2]}`;$('nextHelp').textContent=running?'بتوقيت الرياض · الحصة جارية':'بتوقيت الرياض'}else{$('nextLabel').textContent='جدول الأسبوع';$('nextTitle').textContent=mine.length?'انتهت حصصك لهذا الأسبوع':'لا توجد حصص مرتبطة بحسابك';$('nextMeta').textContent=mine.length?'يمكنك مراجعة حصصك وتقاريرها أدناه.':'راجع مسؤول المنصة لتحديث جدولك.';$('nextTime').textContent=mine.length?DAYS[0].g+' — '+DAYS[4].g:'—';$('nextHelp').textContent='الأسبوع المعروض'}}
function lessonLink(id){
 const value=lessonLinks[id];
 try{
   const url=new URL(value);
   if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return '';
   return '<a class="btn" href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">دخول الحصة الافتراضية</a>';
 }catch(error){return '<p class="muted">لا يوجد رابط منشور لهذه الحصة.</p>'}
}
function render(){paintTeacherMode();if(!teacherModesReady)return;
const actual=riyadhDate(), today=weekDays(CUR_WEEK).findIndex(day=>day.g===actual);
const context=$('teacherTodayContext');
if(context){const mode=today>=0?WeekModes.dayMode(teacherModes,CUR_WEEK,today):'holiday';context.textContent=actual+' · '+({remote:'عن بُعد',onsite:'حضوري',holiday:'إجازة'}[mode])+(WEEK!==CUR_WEEK?' · تعرض جدول أسبوع آخر':'');}
const remote=remoteFilterEnabled(),status=$('statusFilter');
status.disabled=!remote;($('teacherStatusFilterLabel')||status).hidden=!remote;
document.querySelectorAll('#account .metrics,#account #downloadPdf').forEach(el=>el.hidden=!remote);
const c=stats();$('mTotal').textContent=c.total;$('mLogged').textContent=c.logged;$('mPending').textContent=c.pending;$('mIssues').textContent=c.issues;$('progress').style.width=c.percent+'%';$('progressText').textContent=`رُصدت ${c.percent}% من حصص الأسبوع · عُقدت ${c.held} حصة`;
const selected=$('day').value;document.querySelectorAll('[data-day]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.day===selected)));const list=filtered();$('listTitle').textContent=selected==='all'?'حصص الأسبوع':`حصص ${DAYS[+selected].n}`;$('listCount').textContent=`${list.length} حصة ضمن العرض الحالي`;if(selected!=='all'&&modeWord(Number(selected))==='إجازة'){$('listTitle').textContent=DAYS[Number(selected)].n+' · إجازة';$('progressText').textContent='';}else if(!remote)$('progressText').textContent='';const opened=new Set([...$('lessons').querySelectorAll('details[open]')].map(d=>d.dataset.lesson));$('lessons').innerHTML=list.map(s=>s.mode==='onsite'?'<div data-coverage-record="'+esc(s.id)+'">'+OnsiteSchedule.teacherCard(s,DAYS[s.day])+'</div>':`<article data-coverage-record="${esc(s.id)}" class="lesson">${lessonHeader(s)}${lessonLink(s.id)}<details data-lesson="${s.id}" ${opened.has(s.id)?'open':''}><summary>عرض تفاصيل التقرير</summary>${report(s)}</details></article>`).join('')||`<div class="empty">${visibleMine().length?'لا توجد حصص مطابقة لهذا اليوم أو الحالة. اختر «الأسبوع كاملًا» أو غيّر الفلتر.':(onsiteTeacherError?'تعذّر تحميل الجدول الحضوري. حاول تحديث الصفحة.':!onsiteTeacherReady&&DAYS.some((_,i)=>!WeekModes.remote(teacherModes,WEEK,i))?'جارٍ تحميل الجدول الحضوري…':'لا توجد حصص في جدول هذا الأسبوع.').toString()}</div>`;renderNext();focusCoverage()}
let coverageFocus='';
function focusCoverage(){
  if(!coverageFocus)return;
  const card=[...$('lessons').querySelectorAll('[data-coverage-record]')].find(el=>el.dataset.coverageRecord===coverageFocus);
  if(card){coverageFocus='';card.tabIndex=-1;card.scrollIntoView({block:'center'});card.focus({preventScroll:true});}
}
window.openCoverageAssignment=key=>{
  const match=/^(\d{4}-\d{2}-\d{2})_([a-z0-9-]+)$/.exec(key);
  if(!match||!profile)return false;
  const week=$('week');
  if(![...week.options].some(o=>o.value===match[1]))return false;
  document.querySelector('.school-sidebar-links [data-workspace-key="schedule"]')?.click();
  coverageFocus=match[2];$('day').value='all';$('statusFilter').value='all';
  if(WEEK!==match[1]){week.value=match[1];week.onchange();}
  else render();
  return true;
};
function paintLessonExceptions(){
  let list=$('teacherLessonExceptions');
  const labels={cancelled:'ملغاة',merged:'مدمجة',deferred:'مؤجلة'};
  const rows=profile?S.filter(row=>WeekModes.remote(teacherModes,WEEK,row.day)&&
    (subs[row.id]?.t||row.teacher)===profile.scheduleName&&labels[teacherLessonExceptions[row.id]?.kind]):[];
  if(!rows.length){if(list){list.textContent='';list.hidden=true;}return;}
  if(!list){list=document.createElement('ul');list.id='teacherLessonExceptions';$('period').after(list);}
  list.replaceChildren(...rows.map(row=>{
    const item=document.createElement('li'), exception=teacherLessonExceptions[row.id];
    item.textContent=DAYS[row.day].n+' · '+row.subj+' · '+labels[exception.kind]+(exception.label?' · مع '+exception.label:'')+
      (exception.kind==='deferred'&&teacherLessonTimes[row.id]?' · '+teacherLessonTimes[row.id].join(' – '):'')+(exception.note?' · '+exception.note:'');
    return item;
  }));
  list.hidden=!rows.length;
}
function modeWord(i){const m=WeekModes.dayMode(teacherModes,WEEK,i);return m==='remote'?'عن بُعد':m==='holiday'?'إجازة':'حضوري'}
function paintDays(){const v=$('day').value;$('day').innerHTML='<option value="all">الأسبوع كاملًا</option>';DAYS.forEach((d,i)=>{if(teacherModesReady)$('day').add(new Option(d.n+' · '+(modeWord(i)),i))});$('day').value=v==='all'||teacherModesReady&&/^[0-4]$/.test(v)?v:'all';$('dayTabs').innerHTML=`<button class="tab" data-day="all" aria-pressed="false">الأسبوع كاملًا</button>`+DAYS.map((d,i)=>!teacherModesReady?'':`<button class="tab" data-day="${i}" aria-pressed="false">${d.n}<small>${d.h} · ${modeWord(i)}</small></button>`).join('');$('period').textContent=`الأسبوع من ${DAYS[0].n} ${DAYS[0].h}هـ إلى ${DAYS[4].n} ${DAYS[4].h}هـ`}
allWeeks().reverse().forEach(w=>{const d=weekDays(w);$('week').add(new Option((w===CUR_WEEK?'هذا الأسبوع · ':'')+d[0].h+' – '+d[4].h+'هـ',w))});$('week').value=WEEK;paintDays();
$('dayTabs').onclick=e=>{const b=e.target.closest('[data-day]');if(!b)return;$('day').value=b.dataset.day;render()};$('day').onchange=render;$('statusFilter').onchange=render;
function subscribe(){stops.forEach(f=>f());stops=[];logs={};lessonLinks={};$('dataError').textContent='';render();const wk=WEEK,current=generation;if(!teacherOnline())return;
for(const lesson of mine)stops.push(rawDb.doc('links/'+lesson.id+'@'+wk).onSnapshot(doc=>{
  if(wk!==WEEK||current!==generation||!teacherOnline())return;
  lessonLinks[lesson.id]=doc.exists?doc.data()?.url:undefined;render();
},()=>{}));
mine.forEach(s=>stops.push(db.doc(logsCol(wk)+'/'+s.id).onSnapshot(doc=>{if(wk!==WEEK||current!==generation||!teacherOnline())return;logs[s.id]=doc.exists?doc.data():{};render()},()=>{if(s.subFor){logs[s.id]={};return}if(wk===WEEK&&current===generation)$('dataError').textContent='تعذّر تحميل بعض التقارير. البيانات المعروضة قد تكون غير مكتملة؛ حاول تحديث الصفحة.'})))}
$('week').onchange=()=>{WEEK=$('week').value;if(profile)watchTeacherCoverage();DAYS=weekDays(WEEK);paintDays();if(profile){computeMine();subscribe();subscribeSubs();}else subscribe()};
$('form').onsubmit=async e=>{e.preventDefault();$('error').textContent='';$('submit').disabled=true;try{await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);await auth.signInWithEmailAndPassword($('identity').value.trim()+'@teachers.alsahafa-followup.invalid',$('password').value);$('password').value=''}catch(e){$('error').textContent=e.code==='auth/network-request-failed'?'تعذّر الاتصال. حاول مجددًا.':'تعذّر الدخول. تحقق من رقم الهوية وكلمة المرور.'}finally{$('submit').disabled=false}};
$('logout').onclick=()=>auth.signOut();
const teacherSessionStatus=document.createElement('section');
teacherSessionStatus.className='card login';
teacherSessionStatus.hidden=true;
const teacherSessionMessage=document.createElement('p');
teacherSessionMessage.setAttribute('role','status');
const retryTeacherProfile=document.createElement('button');
retryTeacherProfile.type='button';
retryTeacherProfile.className='btn';
retryTeacherProfile.textContent='إعادة المحاولة';
teacherSessionStatus.append(teacherSessionMessage,retryTeacherProfile);
$('login').before(teacherSessionStatus);
retryTeacherProfile.onclick=()=>{
 if(auth.currentUser&&!retryTeacherProfile.disabled)loadTeacherAccount(auth.currentUser);
};
window.addEventListener('online',()=>{
 if(!teacherSessionStatus.hidden&&!retryTeacherProfile.hidden)retryTeacherProfile.click();
});
async function loadTeacherAccount(user){teacherScheduleSyncedAt=null;paintScheduleConnection();const current=++generation;teacherLessonExceptions={};$('teacherLessonExceptions')?.replaceChildren?.();teacherCoverageStop?.();teacherCoverageStop=null;teacherCoverage={};if(onsiteTeacherStop){onsiteTeacherStop();onsiteTeacherStop=null;}onsiteTeacherData=null;onsiteTeacherReady=false;onsiteTeacherError=null;if(teacherModeStop){teacherModeStop();teacherModeStop=null;}teacherModesReady=false;stops.forEach(f=>f());stops=[];if(subsStop){try{subsStop()}catch(e){}subsStop=null}subs={};mine=[];logs={};profile=null;$('account').hidden=true;$('logout').hidden=!user;$('login').hidden=true;teacherSessionStatus.hidden=!user;retryTeacherProfile.hidden=true;retryTeacherProfile.disabled=true;teacherSessionMessage.textContent='جارٍ تحميل حساب المعلم…';if(!user){location.replace('login.html?next='+encodeURIComponent('teacher.html'+location.hash));return;}try{const d=await db.doc('teacherProfiles/'+user.uid).get();if(current!==generation)return;if(!d.exists||d.data().active!==true||d.data().loginDisabled===true){teacherSessionMessage.textContent='حساب المعلم غير مفعّل. راجع مسؤول المنصة.';return;}profile=d.data();subs={};computeMine();$('name').textContent=profile.name;$('phone').textContent=profile.phone?'رقم الجوال: '+profile.phone:'لم يُضف رقم الجوال بعد';$('period').textContent=`الأسبوع من ${DAYS[0].n} ${DAYS[0].h}هـ إلى ${DAYS[4].n} ${DAYS[4].h}هـ`;$('day').value=todayIndex()>=0?String(todayIndex()):'all';$('statusFilter').value='all';teacherSessionStatus.hidden=true;$('account').hidden=false;$('logout').hidden=false;$('dataError').textContent='';watchTeacherModes();watchTeacherCoverage();onsiteTeacherStop=OnsiteSchedule.watch(rawDb,auth,(data,ready,error)=>{if(current!==generation||!profile)return;onsiteTeacherData=data;onsiteTeacherReady=ready;onsiteTeacherError=error;render();});}catch(e){
 if(current!==generation)return;
 teacherSessionStatus.hidden=false;
 $('account').hidden=true;
 teacherSessionMessage.textContent=navigator.onLine
  ?'تعذّر تحميل بيانات حسابك. حاول مجددًا.'
  :'الاتصال غير متاح. سنعيد محاولة تحميل حسابك عند عودة الشبكة.';
 retryTeacherProfile.hidden=false;
 retryTeacherProfile.disabled=false;
}}
auth.onAuthStateChanged(loadTeacherAccount);
function reportBlocks(){const c=stats();return `<div class="pdf-block"><h2>تقرير المعلم: ${esc(profile.name)}</h2><p>ثانوية الصحافة الأهلية · ${esc($('period').textContent)}</p><p>الجوال: ${esc(profile.phone||'—')} · الحصص: ${c.total} · المرصودة: ${c.logged} · لم تُرصد: ${c.pending}</p></div>`+mine.map(s=>`<div class="pdf-block"><article class="lesson">${lessonHeader(s)}${report(s)}</article></div>`).join('')}
function beforePrint(){document.querySelectorAll('.lesson details').forEach(d=>{d.dataset.wasOpen=d.open?'1':'0';d.open=true})}function afterPrint(){document.querySelectorAll('.lesson details').forEach(d=>{if(d.dataset.wasOpen!=null){d.open=d.dataset.wasOpen==='1';delete d.dataset.wasOpen}})}window.addEventListener('beforeprint',beforePrint);window.addEventListener('afterprint',afterPrint);$('printReport').onclick=()=>{if(teacherModesReady)window.print()};
$('downloadPdf').onclick=async()=>{if(exporting||!profile||!teacherOnline())return;exporting=true;$('busy').hidden=false;$('downloadPdf').disabled=true;const host=$('pdfHost');try{await window.loadDocumentLibraries?.('html2canvas','jspdf');if(!window.html2canvas||!window.jspdf)throw Error('pdf');host.innerHTML=reportBlocks();await document.fonts.ready;const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'});let y=12;for(const block of host.querySelectorAll('.pdf-block')){const canvas=await window.html2canvas(block,{scale:2,backgroundColor:'#ffffff',logging:false,useCORS:true});let height=canvas.height*186/canvas.width;if(y+height>282&&y>12){pdf.addPage();y=12}if(height>270){const ratio=canvas.width/186,limit=Math.floor(270*ratio);for(let start=0;start<canvas.height;start+=limit){if(start){pdf.addPage();y=12}const part=document.createElement('canvas');part.width=canvas.width;part.height=Math.min(limit,canvas.height-start);part.getContext('2d').drawImage(canvas,0,start,canvas.width,part.height,0,0,canvas.width,part.height);pdf.addImage(part.toDataURL('image/jpeg',.94),'JPEG',12,y,186,part.height/ratio);y+=part.height/ratio}}else{pdf.addImage(canvas.toDataURL('image/jpeg',.94),'JPEG',12,y,186,height);y+=height+3}}pdf.save('تقرير المعلم - '+profile.name+'.pdf')}catch(e){$('dataError').textContent='تعذّر تحميل PDF. يمكنك استخدام «طباعة التقرير» وحفظه بصيغة PDF.'}finally{host.innerHTML='';$('busy').hidden=true;$('downloadPdf').disabled=false;exporting=false}};
setInterval(()=>{if(profile)renderNext()},60000);
