/* Schedule selection only. Onsite lessons never become remote observation records. */
(function(root){'use strict';
const LABELS=['الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function classLabel(data,id){const c=data?.classes?.find(c=>c.id===id);return c?['','الأول الثانوي','الثاني الثانوي','الثالث الثانوي'][c.grade]+' · شعبة '+c.section:c?.label||id}
function coverageRows(data,coverage,day){
  const plan=coverage?.[String(day)]||{}, absent=new Set(plan.absent||[]);
  return (data?.lessons||[]).filter(row=>row.day===day&&absent.has(row.scheduleName||row.teacher)).map(row=>{
    const id=row.classId+'-d'+row.day+'-p'+row.period;
    return {id,substitute:plan.assignments?.[id]||'',teacher:row.scheduleName||row.teacher};
  });
}
function withCoverage(data,coverage){
  if(!data||!coverage)return data;
  return {...data,lessons:(data.lessons||[]).map(row=>{
    const id=row.classId+'-d'+row.day+'-p'+row.period;
    const plan=coverage[String(row.day)];
    const teacher=row.scheduleName||row.teacher;
    const absent=plan?.absent?.includes(teacher);
    const substitute=absent&&plan.assignments?.[id];
    return absent?{...row,scheduleName:substitute||teacher,teacher:substitute||teacher,
      standby:substitute?'انتظار بدل '+teacher:'تحتاج معلم انتظار'}:row;
  })};
}
function lessons(data,modes,week,{teacher='',day=null,classId=''}={}){return (data?.lessons||[]).filter(l=>root.WeekModes.dayMode(modes,week,l.day)==='onsite'&&(!teacher||l.scheduleName===teacher)&&(day==null||l.day===Number(day))&&(!classId||l.classId===classId)).map(l=>({id:'onsite-'+l.classId+'-d'+l.day+'-p'+l.period,mode:'onsite',day:l.day,slot:l.period-1,label:LABELS[l.period-1],cls:l.classId,clsLabel:classLabel(data,l.classId),subj:l.subject,teacher:l.scheduleName,standby:l.standby})).sort((a,b)=>a.day-b.day||a.slot-b.slot||a.cls.localeCompare(b.cls))}
function timeline(items){return LABELS.map((label,i)=>{const rows=items.filter(l=>l.slot===i);return rows.length?'<div class="slot"><div class="slot-time"><b>الحصة</b><em>'+label+'</em></div><div class="slot-cards">'+rows.map(s=>'<div class="cardbox"><article class="card"><div class="row"><span class="subj">'+esc(s.subj)+'</span><span class="status">'+esc(s.standby||'حضوري')+'</span></div><div class="teacher">'+esc(s.teacher)+'</div><div class="row"><span class="tag">'+esc(s.clsLabel)+'</span></div></article></div>').join('')+'</div></div>':''}).join('')||'<p class="empty">لا توجد حصص حضورية مطابقة لاختيارك.</p>'}
function teacherCard(s,day){return '<article class="lesson"><div class="lesson-head"><div class="time">الحصة<small>'+esc(s.label)+'</small></div><div><h4>'+esc(s.subj)+'</h4><p>'+esc(s.clsLabel)+' · '+esc(s.label)+'</p><p>'+esc(day.n)+' · '+esc(day.h)+'هـ</p></div><span class="badge">'+esc(s.standby||'حضوري')+'</span></div><p class="muted" style="padding:0 18px 12px">الجدول الحضوري المعتمد من المدير.</p></article>'}
function watch(db,auth,callback){let stop=null,epoch=0;const authStop=auth.onAuthStateChanged(u=>{const turn=++epoch;stop?.();stop=null;callback(null,false,null);if(!u)return;stop=db.doc('config/subs-onsite-data').onSnapshot(s=>{if(turn===epoch)callback(s.exists?s.data():null,true,null)},e=>{if(turn===epoch)callback(null,false,e)})});return()=>{epoch++;stop?.();authStop()}}
const api={lessons,classLabel,timeline,teacherCard,watch,withCoverage,coverageRows};root.OnsiteSchedule=api;if(typeof module==='object')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
