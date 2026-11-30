/* lesson-alerts.js — reminds the teacher of the next lesson today (remote or onsite, per the day's mode).
   Uses the approved bell times in school-timetable.js. The reminder appears in the notification bell and,
   when allowed, as a device notification while the platform is open or in the background. Reads only. */
(function(root){'use strict';
const LEAD=10; // minutes before the lesson starts
function riyadhNow(d){
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',weekday:'short'}).formatToParts(d||new Date());
  const g=t=>(p.find(x=>x.type===t)||{}).value;
  return {date:g('year')+'-'+g('month')+'-'+g('day'),dow:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(g('weekday')),min:Number(g('hour'))*60+Number(g('minute'))};
}
function weekOf(date,dow){const t=new Date(date+'T12:00:00Z');t.setUTCDate(t.getUTCDate()-dow);return t.toISOString().slice(0,10)}
function startMin(range){const m=/^(\d{1,2}):(\d{2})/.exec(range||'');if(!m)return null;let h=Number(m[1]);if(h<6&&!range.startsWith('0'))h+=12;return h*60+Number(m[2])}
function todayLessons(o){
  const T=root.SchoolTimetable;if(!T||!o.name||o.mode==='holiday')return [];
  const all=o.mode==='onsite'?T.onsiteSessions(o.onsite):T.remoteSessions(o.remote);
  return all.filter(s=>s.day===o.day&&s.teacher===o.name).map(s=>{const range=T.periodTime(o.mode,s.period,s.classIds[0],o.times?.[s.id]);
    return Object.assign({},s,{mode:o.mode,range,start:startMin(range),cls:T.classLabel(o.mode,s.classIds[0],o.onsite)})}).filter(s=>s.start!=null).sort((a,b)=>a.start-b.start);
}
function due(lessons,nowMin){return lessons.filter(s=>s.start-nowMin<=LEAD&&s.start-nowMin>=-5)}
function showUpcoming(key, description) {
  if (!root.TeacherPortal) return;
  const account = document.getElementById('account');
  if (!account) return;
  let panel = document.getElementById('teacherUpcoming');
  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'teacherUpcoming';
    panel.className = 'teacher-upcoming';
    panel.setAttribute('aria-label','جدولك اليوم');
    for (const [kind,title] of [['lesson','الحصة القادمة'],['duty','المناوبة القادمة']]) {
      const card = document.createElement('article');
      const heading = document.createElement('h3');
      const detail = document.createElement('p');
      heading.textContent = title;
      detail.dataset.upcoming = kind;
      detail.textContent = 'جارٍ قراءة الجدول…';
      card.append(heading,detail);
      panel.append(card);
    }
    account.prepend(panel);
  }
  const detail = panel.querySelector('[data-upcoming="' + key + '"]');
  if (detail.textContent !== description) detail.textContent = description;
}
const api={riyadhNow,weekOf,startMin,todayLessons,due,showUpcoming,LEAD};root.LessonAlerts=api;if(typeof module==='object')module.exports=api;
if(!root.document||!root.firebase)return;
let name=null,uid=null,week='',modes={},onsite=null,subs={},times={},loading=null,lastLoaded=0;
const DAY_NAMES=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
// Substitution lessons assigned to this teacher this week (config/subs-<week>: {map:{lessonId:{t:substitute,o:original}}}).
function mySubstitutions(now){
  const T=root.SchoolTimetable,remote=typeof S!=='undefined'?S:[];if(!T||!name)return [];
  return Object.entries(subs).filter(([,x])=>x&&x.t===name).map(([id,x])=>{const l=remote.find(s=>s.id===id);if(!l)return null;
    const range=T.periodTime('remote',l.slot+1,l.cls,times[id]),start=startMin(range);
    if(l.day<now.dow||(l.day===now.dow&&start!=null&&start+50<now.min))return null;
    return {day:l.day,start,range,label:'حصة انتظار مسندة إليك: '+l.subj+' · '+T.classLabel('remote',l.cls)+' · '+DAY_NAMES[l.day]+' '+range+(x.o?' · بدلًا من '+x.o:'')}}).filter(Boolean).sort((a,b)=>a.day-b.day||a.start-b.start);
}
function post(list, date){
  if(!root.ActionReminders)return;
  root.ActionReminders.set('lesson-alerts',list.map(s=>({key:uid+':'+date+':lesson:'+s.id,deviceText:'حصتك ستبدأ قريبًا. افتح المنصة لعرض التفاصيل.',label:'حصتك القادمة: '+s.subject+' · '+s.cls+' · '+s.range+(s.mode==='remote'?' (عن بُعد)':' (حضوري)'),
    open:()=>{const b=document.querySelector('.school-sidebar-links [data-workspace-key="schedule"]');if(b)b.click()}})));
}
async function load(){
  const db=firebase.firestore(),now=riyadhNow(),key=weekOf(now.date,now.dow);
  const account=uid;
  if(loading?.account===account&&loading.key===key)return loading.promise;
  const promise=Promise.all([
    db.doc('weekModes/'+key).get(),
    db.doc('config/subs-onsite-data').get(),
    db.doc('config/subs-'+key).get(),
    db.doc('config/subs-onsite-coverage-'+key).get()
  ]).then(([m,o,sb,coverage])=>{
    if(uid!==account)return;
    week=key;
    modes=m.exists?{[key]:m.data()}:{};
    onsite=o.exists?(root.OnsiteSchedule?.withCoverage(o.data(),coverage.data()?.days)||o.data()):null;
    const sv=sb.exists?sb.data():null;
    times=sv?.times||{};
    subs=sv?.map&&typeof sv.map==='object'?sv.map:{};
    lastLoaded=Date.now();
  }).catch(()=>{}).finally(()=>{if(loading?.promise===promise)loading=null});
  loading={account,key,promise};
  return promise;
}
async function refresh(user){
  document.getElementById('teacherUpcoming')?.remove();
  uid=user?.uid||null;
  name=null;
  week='';
  lastLoaded=0;
  post([]);
  root.ActionReminders?.set('substitutions',[]);
  if(!user)return;
  try{
    const p=await firebase.firestore().doc('teacherProfiles/'+user.uid).get();
    if(uid!==user.uid)return;
    const profile=p.data();
    name=profile?.active===true&&profile.loginDisabled!==true?profile.scheduleName||profile.name||'':'';
  }catch(e){return}
  tick();
}
async function tick(){
  if(!name){document.getElementById('teacherUpcoming')?.remove();post([]);if(root.ActionReminders)root.ActionReminders.set('substitutions',[]);return}
  const now=riyadhNow();if(now.dow<0||now.dow>4){showUpcoming('lesson','لا توجد حصص اليوم');showUpcoming('duty','لا توجد مناوبات اليوم');post([]);root.WrittenDuties?.remindToday(now,'holiday',uid);if(root.ActionReminders)root.ActionReminders.set('substitutions',[]);return}
  const account=uid, key=weekOf(now.date,now.dow);
  if(key!==week||Date.now()-lastLoaded>=120000)await load();
  if(uid!==account||key!==week||!name)return;
  const mode=root.WeekModes?root.WeekModes.dayMode(modes,week,now.dow):'remote';
  const lessons = todayLessons({name,mode,day:now.dow,remote:typeof S!=='undefined'?S:[],onsite,times});
  const upcoming = lessons.filter(lesson => lesson.start >= now.min &&
    (mode !== 'remote' || !subs[lesson.id]?.t || subs[lesson.id].t === name)).map(lesson => ({
    start:lesson.start,label:[lesson.subject,lesson.range,lesson.cls].join(' · ')
  }));
  if (mode !== 'holiday') {
    upcoming.push(...mySubstitutions(now).filter(lesson => lesson.day === now.dow && lesson.start >= now.min));
  }
  upcoming.sort((a,b) => a.start - b.start);
  showUpcoming('lesson',upcoming[0]?.label || 'لا توجد حصة أخرى اليوم');
  post(due(lessons,now.min),now.date);
  root.WrittenDuties?.remindToday(now,mode,uid);
  if(root.ActionReminders)root.ActionReminders.set('substitutions',mode==='holiday'?[]:mySubstitutions(now).map(x=>({label:x.label,open:()=>{const b=document.querySelector('.school-sidebar-links [data-workspace-key="schedule"]');if(b)b.click()}})));
}
function start(){if(!firebase.apps||!firebase.apps.length){setTimeout(start,500);return}firebase.auth().onAuthStateChanged(refresh);setInterval(tick,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()})}
start();
})(typeof window==='undefined'?globalThis:window);
