/* home-dashboard.js — the manager's home page: today at a glance, what needs action now, and shortcuts.
   It reads what the page already renders (summary, overdue bar, reminders, loading card); it stores and changes nothing. */
(function(root){'use strict';
if(!root.document||root.TeacherPortal||root.EmployeePortal)return;
if(new URLSearchParams(root.location.search).get('embedded')==='1')return;
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const LINKS=[
 ['vSchedule','جدول اليوم','الحصص والرصد لهذا اليوم'],
 ['vStudentAttendance','حضور الطلاب','الحضور والغياب وتقاريره'],
 ['vReport','التقرير الأسبوعي','نسب الرصد والطباعة'],
 ['vBoard','مؤشرات المدرسة','الأرقام العامة'],
 ['vAcc','المساءلات','الرصد والقرارات والأرشيف'],
 ['vAssignments','التكليفات','المطلوب والمعتمد'],
 ['vSignatures','التوقيعات والإقرارات','طلبات التوقيع والملفات'],
 ['vSchoolDuty','المناوبات والإشراف','جداول المناوبة'],
 ['vSubs','حصص الانتظار','توزيع الانتظار'],
 ['vTeachers','دليل المنسوبين','بيانات المعلمين والإداريين'],
 ['teacherLinkAudit','فحص ربط حسابات المعلمين','الأسماء غير المرتبطة والمطابقات المتعددة']
];
let host=null,queued=false,last='';
function favorites(){
  const owner=root.firebase?.auth().currentUser?.uid;
  if(!owner)return {key:null,ids:[]};
  const key='followup-home-shortcuts:'+owner;
  try{const ids=JSON.parse(localStorage.getItem(key));return {key,ids:Array.isArray(ids)?ids:[]};}
  catch(error){return {key,ids:[]};}
}
function hijri(){try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date())}catch(e){return ''}}
function ensure(){
  if(host&&host.isConnected)return host;
  const ws=$('schoolWorkspace');if(!ws)return null;
  host=document.createElement('section');host.id='schoolSection-home';host.className='school-workspace-section hd-home';host.hidden=true;
  host.setAttribute('aria-label','الصفحة الرئيسية');
  host.addEventListener('click',e=>{
    const favorite=e.target.closest('[data-favorite]');
    if(favorite){
      const {key,ids}=favorites(),id=favorite.dataset.favorite;
      if(key&&LINKS.some(([link])=>link===id)){
        try{localStorage.setItem(key,JSON.stringify(ids.includes(id)?ids.filter(item=>item!==id):[...ids,id]));}catch(error){}
        paint();
      }
      return;
    }
    const ready=e.target.closest('[data-ready-action]');
    if(ready){
      const F=root.__FUACC,key=ready.dataset.readyAction;
      if(key==='schedule')F?.openTodaySchedule?.();
      if(key==='lesson')F?.openTodayRemote?.(ready.dataset.lesson);
      if(key==='coverage')root.DayReadinessUI?.openCoverage();
      if(key==='duty')$('vSchoolDuty')?.click();
      if(key==='report')F?.openOverdueReport?.();
      if(key==='quality')root.ReadinessTools?.quality();
      if(key==='prepare')root.ReadinessTools?.nextWeek();
      if(key==='weekly')root.ReadinessTools?.weekly();
      if(key==='missing-batch')root.ReadinessTools?.missingBatch();
      if(key==='confirmations')document.getElementById('staffOverdueConfirmations')?.click();
      return;
    }
    const operation=e.target.closest('[data-operation]');
    if(operation){const id=operation.dataset.operation;if(['followup','daily','readiness','personnel','accountAudit','scheduleAudit','scheduleEdition','lessonExceptions','health'].includes(id))root.ManagerOperations?.[id]?.();return}
    const reminder=e.target.closest('[data-remind]');
    if(reminder){root.ManagerOperations?.remindLesson(reminder.dataset.remind);return}
    const overdue=e.target.closest('[data-overdue]');
    if(overdue){root.__FUACC?.openOverdueLesson?.(overdue.dataset.overdue);return}
    const go=e.target.closest('[data-go]');if(go){if(go.dataset.go==='dueAll')root.__FUACC?.openOverdueReport?.();else if(go.dataset.go==='teacherLinkAudit')root.SchoolTimetable?.openLinkAudit?.();else $(go.dataset.go)?.click();return}
    const sc=e.target.closest('[data-scroll]');if(sc){const t=$(sc.dataset.scroll);if(t)t.scrollIntoView({behavior:'smooth',block:'start'})}
  });
  ws.prepend(host);return host;
}
function kpis(){
  const mode=$('weekMode'),opt=mode&&mode.selectedOptions&&mode.selectedOptions[0];
  const list=[{label:'نوع الأسبوع',value:opt?opt.textContent.replace(/\s*\(.*\)\s*/,''):'—',hint:(($('dayModesNotice')||{}).textContent||'').trim().slice(0,90)}];
  for(const m of document.querySelectorAll('#overviewSummary .overview-metric'))list.push({label:(m.querySelector('span')||{}).textContent||'',value:(m.querySelector('strong')||{}).textContent||'—',hint:(m.querySelector('small')||{}).textContent||''});
  return list;
}
function todo(){
  const items=[],lesson=root.CurrentLessonSummary,lc=$('loadCard'),rem=$('actionReminders');
  const mode=root.__FUACC?.todayReadiness?.()?.mode;
  if(mode==='remote'&&lesson?.count)items.push({text:'الحصص الجارية · '+lesson.count+' معلمًا'+(lesson.result?' · '+lesson.result:''),go:'sendCurrentLessonAlert',act:lesson.completed?'عرض حالة التنبيهات':'إرسال تنبيه الحصة'});
  if(lc&&!lc.hidden)items.push({text:'جارٍ تحميل بيانات الأسبوع…',kind:'wait'});
  const overdue=root.__FUACC?.overdueLessons?.() || [];
  if (mode==='remote' && overdue.length) {
    items.push({text:'حصص انتهت ولم تُرصد: '+overdue.length,go:'dueAll',act:'عرض سجل الحصص'});
    for(const lesson of overdue.slice(0,5)) items.push({text:lesson.label,overdue:lesson.id,act:'فتح الحصة'});
  }
  if(rem&&!rem.hidden&&rem.textContent.trim())items.push({text:'لديك طلبات توقيع أو اعتماد تنتظر إجراءك',scroll:'actionReminders',act:'عرض الطلبات'});
  if(!items.length)items.push({text:'لا توجد مهام متأخرة الآن',kind:'ok'});
  return items;
}
const OPERATIONS = [
  ['followup','متابعة الطلبات المعلقة'],
  ['daily','ملخص نهاية الدوام'],
  ['health','لوحة الأعطال'],
  ['readiness','جاهزية إشعارات الأجهزة'],
  ['personnel','ملف المنسوب'],
  ['accountAudit','تدقيق الحسابات والجداول'],
  ['scheduleAudit','سجل تغييرات الجدول'],
  ['scheduleEdition','إصدارات الجدول المعتمدة'],
  ['lessonExceptions','استثناءات الحصص عن بُعد']
];
function homeButton(show){
  const links=document.querySelector('.school-sidebar-links');if(!links)return;
  let b=$('schoolHomeLink');
  if(!b){b=document.createElement('button');b.type='button';b.id='schoolHomeLink';b.className='school-home-link';b.dataset.workspaceKey='home';b.textContent='الصفحة الرئيسية';links.prepend(b)}
  else if(links.firstElementChild!==b)links.prepend(b);
  if(b.hidden===show)b.hidden=!show;
}
function readinessHTML(){
  const day=root.__FUACC?.todayReadiness?.();
  const btn=(key,title,id='')=>'<button type="button" data-ready-action="'+key+'"'+(id?' data-lesson="'+esc(id)+'"':'')+'>'+esc(title)+'</button>';
  const row=(label,action='')=>'<li><span>'+esc(label)+'</span>'+action+'</li>';
  if(!day)return '<section class="hd-block"><h3>يحتاج إجراء اليوم</h3><p>جارٍ تحميل نوع الدوام…</p></section>';
  const modes={onsite:'حضوري',remote:'عن بُعد',holiday:'إجازة'};
  let entries='';
  if(day.mode==='holiday')entries=row('لا توجد حصص أو متطلبات رصد اليوم.');
  else if(!day.viewingCurrent)entries=row('أنت تعرض أسبوعًا آخر.',btn('schedule','فتح اليوم'));
  else if(day.mode==='onsite'){
    entries+=row(day.scheduled==null?'جدول الحصص الحضورية غير متاح حاليًا':'الحصص الحضورية: '+day.scheduled,btn('schedule','فتح الجدول الحضوري'));
    entries+=row(day.coverage==null?'جارٍ التحقق من حصص الانتظار':'حصص تحتاج انتظار: '+day.coverage.filter(item=>!item.substitute).length,
      day.coverage==null?'':btn('coverage','إدارة الغياب والانتظار'));
    entries+=row(day.duties?'مناوبات اليوم: '+day.duties.total+' · تحتاج إسناد: '+day.duties.unassigned.length:'بيانات المناوبات غير متاحة لهذا اليوم',btn('duty','فتح المناوبات'));
    if(day.duties)entries+=day.duties.unassigned.slice(0,5).map(label=>row(label)).join('');
  }else{
    entries+=row(day.missing==null?'جارٍ التحقق من الروابط':'حصص تحتاج رابطًا: '+day.missing.length,btn('schedule','فتح الجدول'));
    if(day.missing?.length)entries+=row('تكليف المشرفين بمتابعة الروابط الناقصة',btn('missing-batch','اختيار الحصص وإعداد التنبيه'));
    entries+=(day.missing||[]).map(item=>row(item.label,btn('lesson','إضافة الرابط',item.id))).join('');
    entries+=row('فحص الروابط وتعارض المعلمين وأعداد الحضور',btn('quality','فحص جودة البيانات'));
    entries+=row('الحصص الجارية: '+day.active.length,btn('schedule','عرض الحصص'));
    entries+=row(day.overdue==null?'جارٍ التحقق من الرصد':'حصص اليوم المنتهية بلا رصد: '+day.overdue,
      day.overdue?btn('report','عرض سجل الحصص'):'');
  }
  return '<section class="hd-block" aria-label="يحتاج إجراء اليوم"><h3>يحتاج إجراء اليوم · '+esc(day.title)+' · '+esc(root.__FUACC?.dayContext?.()?.date||'')+' · '+modes[day.mode]+'</h3><ul class="hd-todo">'+entries+row('التكليفات التي تجاوزت مهلة التأكيد',btn('confirmations','عرض التأكيدات المتأخرة'))+'</ul>'+btn('prepare','تجهيز الأسبوع القادم')+btn('weekly','ملخص حصص الانتظار للأسبوع')+'</section>';
}
function paint(){
  queued=false;const h=ensure();if(!h)return;
  const show=!!(root.__FUACC&&root.__FUACC.state&&root.__FUACC.state.role===-1);
  homeButton(show);
  if(h.hidden===show)h.hidden=!show;if(!show)return;
  const links=LINKS.filter(([id])=>{const b=$(id);return id==='teacherLinkAudit'?Boolean(root.SchoolTimetable?.openLinkAudit):b&&!b.hidden&&!b.closest('[hidden]')});
  const pinned=favorites().ids;
  links.sort(([a],[b])=>Number(pinned.includes(b))-Number(pinned.includes(a)));
  const html='<div class="hd-hero"><p>'+esc(hijri())+'</p><h2>رئيسية المدير</h2></div>'+
    readinessHTML()+
    '<section class="hd-block"><h3>مطلوب الآن</h3><ul class="hd-todo">'+todo().map(t=>'<li class="'+(t.kind||'')+'"><span>'+esc(t.text)+'</span>'+(t.overdue?'<button type="button" data-overdue="'+esc(t.overdue)+'">'+esc(t.act)+'</button><button type="button" data-remind="'+esc(t.overdue)+'">ذكّر المسؤول</button>':t.go?'<button type="button" data-go="'+t.go+'">'+esc(t.act)+'</button>':t.scroll?'<button type="button" data-scroll="'+t.scroll+'">'+esc(t.act)+'</button>':'')+'</li>').join('')+'</ul></section>'+
    '<div class="hd-kpis">'+kpis().map(k=>'<div class="hd-kpi"><span>'+esc(k.label)+'</span><strong>'+esc(k.value)+'</strong><small>'+esc(k.hint)+'</small></div>').join('')+'</div>'+
    '<section class="hd-block"><h3>تقارير المتابعة</h3><div class="hd-links">'+OPERATIONS.map(([id,title])=>'<button type="button" class="hd-link" data-operation="'+id+'"><b>'+esc(title)+'</b></button>').join('')+'</div></section>'+
    '<section class="hd-block"><h3>اختصارات</h3><div class="hd-links">'+links.map(([id,t,n])=>'<div><button type="button" class="hd-link" data-go="'+id+'"><b>'+esc(t)+'</b><small>'+esc(n)+'</small></button><button type="button" class="btn ghost" data-favorite="'+id+'" aria-pressed="'+pinned.includes(id)+'" aria-label="تثبيت '+esc(t)+'">'+(pinned.includes(id)?'إلغاء التثبيت':'تثبيت')+'</button></div>').join('')+'</div></section>';
  if(html===last)return;last=html;h.innerHTML=html;
}
function schedule(){if(!queued){queued=true;queueMicrotask(paint)}}
new MutationObserver(muts=>{if(host&&muts.every(m=>host.contains(m.target)))return;schedule()}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
root.addEventListener("current-lesson-summary",schedule);
setInterval(schedule,60000);schedule();
})(window);

/* Manager-only operations based on the existing timetable, requests, and inbox. */
(function (root) {
  'use strict';
  if (!root.document || root.TeacherPortal || root.EmployeePortal || !root.__FUACC) return;
  if (new URLSearchParams(root.location.search).get('embedded') === '1') return;

  const F = root.__FUACC;
  const dateFormat = new Intl.DateTimeFormat('ar-SA', {
    calendar:'gregory', timeZone:'Asia/Riyadh', dateStyle:'medium', timeStyle:'short'
  });
  const dayFormat = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Riyadh', year:'numeric', month:'2-digit', day:'2-digit'});
  const signers = root.AssignmentSigning;
  const timestamp = value => value?.toDate?.() || (value && new Date(value));
  const validDate = value => value instanceof Date && Number.isFinite(value.getTime());
  const format = value => { const d = timestamp(value); return validDate(d) ? dateFormat.format(d) : 'غير متاح'; };
  const dayOf = value => { const d = timestamp(value); return validDate(d) ? dayFormat.format(d) : ''; };
  const manager = () => F.state.role === -1 && firebase.auth().currentUser;
  const db = () => firebase.firestore();
  const get = path => db().collection(path).get({source:'server'});
  const button = (title, handler) => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'btn'; el.textContent = title; el.onclick = handler;
    return el;
  };
  const node = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  let dialog, content, request = 0;
  function open(title) {
    if (!manager()) return null;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.dir = 'rtl';
      dialog.style.cssText = 'width:min(52rem,calc(100% - 24px));max-height:85vh;overflow:auto;border:1px solid #bedad0;border-radius:16px;padding:18px;color:#123e36';
      content = document.createElement('section');
      dialog.append(content,button('إغلاق',() => dialog.close()));
      dialog.addEventListener('close',() => { if (!dialog.open) content.replaceChildren(); });
      document.body.append(dialog);
    }
    const turn = ++request;
    const owner = manager().uid;
    const heading = node('h2',title);
    heading.id = 'managerOperationsTitle';
    dialog.setAttribute('aria-labelledby',heading.id);
    const status = node('p','جارٍ تحميل البيانات…');
    status.setAttribute('role','status');
    content.replaceChildren(heading,status);
    if (!dialog.open) dialog.showModal();
    return {status, current:() => dialog.open && request === turn && manager()?.uid === owner};
  }
  const profileName = data => data.name || data.displayName || data.scheduleName || data.username;
  function table(columns, rows) {
    const wrap = document.createElement('div');
    wrap.style.overflowX = 'auto';
    const grid = document.createElement('table');
    const head = grid.createTHead().insertRow();
    for (const label of columns) head.append(node('th',label));
    const body = grid.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      for (const value of values) row.insertCell().textContent = value;
    }
    wrap.append(grid);
    return wrap;
  }

  async function followupRows() {
    const [accountability, assignments] = await Promise.all([get('accountability'),get('assignments')]);
    const pending = [], closed = [];
    for (const doc of accountability.docs) {
      const item = doc.data();
      if (item.status === 'deleted') continue;
      const title = 'مساءلة · ' + (item.teacher || 'منسوب');
      if (item.archivedAt) { closed.push({title,date:item.archivedAt}); continue; }
      const status = root.ACC.statusFor(item);
      if (status === 'sent') {
        pending.push({title, owner:item.teacher || 'المعلم', step:'رد المعلم', since:item.releasedAt || item.createdAt || item.date,due:item.replyDue});
      } else if (status === 'managerReply' || status === 'replied' || status === 'decided') {
        const step = status === 'managerReply' ? 'إفادة وتوقيع المدير' : status === 'decided' ? 'إغلاق المساءلة' : 'اعتماد القرار';
        pending.push({title,owner:'مدير المدرسة',step,since:item.decidedAt || item.managerSignedAt || item.replyAt || item.createdAt});
      }
    }
    const versions = assignments.docs.map(doc => ({...doc.data(),id:doc.id}));
    for (const item of versions) {
      if (item.status === 'archived') { closed.push({title:item.title,date:item.archivedAt}); continue; }
      if (item.status !== 'open' || !signers.isLatestVersion(item,versions)) continue;
      const waiting = signers.pendingSigners(item);
      for (const uid of waiting) {
        const role = signers.roleFor(item,uid);
        const owner = item.targets?.[uid]?.name || ({manager:'مدير المدرسة', deputy:'الوكيل', coordinator:'المنسق'}[role]) || item.ownerName || 'المكلّف';
        pending.push({title:item.title,owner,step:role==='manager'?'توقيع المدير':'توقيع التكليف',since:item.publishedAt || item.createdAt});
      }
    }
    pending.sort((a,b) => (timestamp(a.since)?.getTime() || Infinity) - (timestamp(b.since)?.getTime() || Infinity));
    return {pending,closed};
  }
  function dailyFilters(ui, report, closed, today) {
    const form = node('form');
    const date = node('input');
    date.type='date'; date.max=today; date.value=today; date.required=true;
    const group = node('select'), supervisor = node('select');
    function label(text, field) {
      const element=node('label',text+' ');
      element.append(field);
      return element;
    }
    const results=node('div');
    const orderedOptions=(select, values, placeholder) => {
      select.replaceChildren(new Option(placeholder,''));
      for(const value of [...new Set(values)].sort((a,b)=>a.localeCompare(b,'ar')))select.add(new Option(value,value));
    };
    let request=0, data=null, loadedDate='', gaps=null, confirmations=null;
    const paint=()=>{
      if(!data)return;
      const rows=data.rows.filter(row=>(!group.value||row.group===group.value)&&(!supervisor.value||row.supervisor===supervisor.value));
      const recorded=rows.filter(row=>row.recorded).length;
      const details=node('p','الفصل: '+(group.value||'الكل')+' · المشرف: '+(supervisor.value||'الكل'));
      results.replaceChildren(node('h2','ملخص نهاية الدوام · '+loadedDate),details);
      if(data.mode==='remote'){
        results.append(node('p','حصص عن بُعد: '+recorded+' مرصودة · '+(rows.length-recorded)+' لم تُرصد'));
        if(rows.length)results.append(table(['الحصة','الفصل','المادة','المعلم','المشرف','الرصد'],
          rows.map(row=>[row.period,row.group,row.subject,row.teacher,row.supervisor,row.status])));
      }else{
        results.append(node('p',data.mode==='onsite'?'دوام حضوري. سجل الحضور متاح في قسم حضور الطلاب.':'اليوم إجازة.'));
      }
      if(data.mode==='onsite'){
        results.append(node('h3','المناوبات غير المغطاة'));
        if(gaps===null)results.append(node('p','بيانات المناوبات غير متاحة لهذا اليوم.'));
        else if(!gaps.length)results.append(node('p','لا توجد مناوبات غير مغطاة في الجدول المسجل.'));
        else for(const gap of gaps)results.append(node('p',gap));
      }
      results.append(node('h3','تكليفات أُرسلت هذا اليوم ولم تُؤكّد'));
      if(confirmations===null)results.append(node('p','تعذّر تحميل التأكيدات.'));
      else if(!confirmations.length)results.append(node('p','لا توجد تكليفات معلقة لهذا اليوم.'));
      else results.append(table(['المنسوب','التكليف','وقت الإرسال'],confirmations.map(row=>[row.recipient,row.title,format(row.sentAt)])));
      const finished=closed.filter(item=>dayOf(item.date)===loadedDate);
      results.append(node('h3','الطلبات المدرسية المغلقة في هذا اليوم ('+finished.length+')'));
      for(const item of finished)results.append(node('p',item.title+' · '+format(item.date)));
    };
    async function load(){
      const turn=++request, selected=date.value;
      data=null;group.disabled=true;supervisor.disabled=true;
      results.replaceChildren(node('p','جارٍ تحميل سجل اليوم…'));
      try{
        const next=await F.dailyRecording(selected);
        if(!ui.current()||turn!==request)return;
        const [duty,waiting]=await Promise.all([
          next.mode==='onsite'?F.dailyDutyGaps(selected).catch(()=>null):null,
          root.unconfirmedStaffAssignmentsForDate?.(selected,()=>ui.current()&&turn===request).catch(()=>null)
        ]);
        if(!ui.current()||turn!==request)return;
        data=next;loadedDate=selected;gaps=duty;confirmations=waiting??null;
        orderedOptions(group,next.rows.map(row=>row.group),'كل الفصول');
        orderedOptions(supervisor,next.rows.map(row=>row.supervisor),'كل المشرفين');
        group.disabled=supervisor.disabled=!next.rows.length;
        paint();
      }catch(error){
        if(ui.current()&&turn===request)results.replaceChildren(node('p','تعذّر تحميل سجل هذا اليوم. أعد المحاولة.'));
      }
    }
    form.append(label('التاريخ',date),label('الفصل',group),label('المشرف',supervisor),button('عرض التقرير',load));
    date.onchange=()=>{if(date.validity.valid)load();};
    form.onsubmit=event=>{event.preventDefault();if(date.validity.valid)load();};
    group.onchange=supervisor.onchange=paint;
    content.append(form);
    report.append(results);
    load();
  }
  const overdueHours = value => Number.isInteger(value) && value>=1 && value<=168 ? value : 24;
  function deadlineControl(ui, hours, onChange) {
    const area=node('details');
    area.append(node('summary','مهلة متابعة الطلبات'));
    const description=node('p','تُستخدم المهلة للطلبات التي لم يُحدد لها موعد رد.');
    const form=node('form'), label=node('label','المهلة بالساعات ');
    const input=node('input');
    input.type='number';input.min='1';input.max='168';input.step='1';input.required=true;input.value=String(hours);
    const save=node('button','حفظ المهلة'), status=node('p');
    save.type='submit';status.setAttribute('role','status');
    label.append(input);form.append(label,save,status);area.append(description,form);content.append(area);
    form.onsubmit=async event=>{
      event.preventDefault();
      const owner=manager()?.uid, value=input.valueAsNumber;
      if(!owner||!ui.current()||save.disabled||!form.checkValidity())return;
      save.disabled=true;
      try {
        const store=db(),ref=store.doc('config/followup-deadlines'),audit=store.collection('activityLog').doc();
        await store.runTransaction(async tx=>{
          const previous=await tx.get(ref);
          if(manager()?.uid!==owner)throw Error('تغيّر الحساب.');
          if(previous.data()?.hours===value)return;
          const at=firebase.firestore.FieldValue.serverTimestamp();
          tx.set(ref,{hours:value,updatedAt:at,updatedBy:owner});
          tx.set(audit,{at,uid:owner,section:'إعدادات المتابعة',action:'تعديل المهلة',target:value+' ساعة',path:ref.path});
        });
        if(ui.current()){onChange(value);status.textContent='تم حفظ المهلة.';}
      }catch(error){if(ui.current())status.textContent='تعذّر حفظ المهلة.';}
      finally{save.disabled=false;}
    };
  }
  async function showFollowup(daily) {
    const ui = open(daily ? 'ملخص نهاية الدوام' : 'متابعة الطلبات المعلقة');
    if (!ui) return;
    try {
      const [{pending,closed},settings] = await Promise.all([
        followupRows(),db().doc('config/followup-deadlines').get({source:'server'})
      ]);
      let hours=overdueHours(settings.data()?.hours);
      if (!ui.current()) return;
      const report = document.createElement('section');
      const today = dayOf(new Date());
      if (daily) dailyFilters(ui,report,closed,today);
      if (daily) report.append(node('h3','متابعة الدوام القادم'));
      const awaiting=node('div');
      report.append(awaiting);
      const paintPending=()=>{
        const rows = pending.map(item => {
          const since = timestamp(item.since);
          const due = timestamp(item.due);
          const overdue = validDate(due) ? dayOf(new Date()) > dayOf(due) : validDate(since) && Date.now() - since.getTime() >= hours*3600000;
          return [item.title,item.owner,item.step,format(item.since),overdue?(validDate(due)?'تجاوز موعد الرد':'تجاوز المهلة المحددة'):'قيد المتابعة'];
        });
        awaiting.replaceChildren(rows.length ? table(['الطلب','المسؤول','الخطوة المتبقية','منذ','الحالة'],rows) : node('p','لا توجد طلبات معلقة.'));
        ui.status.textContent = 'الخطوات المعلقة: '+rows.length;
      };
      if(!daily)deadlineControl(ui,hours,value=>{hours=value;paintPending();});
      paintPending();
      content.append(report);
      if (daily) content.append(button('طباعة الملخص',() => {
        const print = report.cloneNode(true);
        print.id = 'managerOperationsPrint';
        document.getElementById(print.id)?.remove();
        const css = node('style','#managerOperationsPrint{display:none}@media print{body>*{display:none!important}body>#managerOperationsPrint{display:block!important}#managerOperationsPrint div{overflow:visible!important}#managerOperationsPrint tr{break-inside:avoid}}');
        document.head.append(css);
        document.body.append(print);
        root.addEventListener('afterprint',() => { print.remove(); css.remove(); },{once:true});
        root.print();
      }));
    } catch (error) { if (ui.current()) ui.status.textContent = 'تعذّر تحميل الطلبات. حاول مجددًا.'; }
  }

  async function showReadiness() {
    const ui = open('جاهزية إشعارات الأجهزة');
    if (!ui) return;
    try {
      const [teachers, employees, staff, recorders, ready] = await Promise.all([
        get('teacherProfiles'),get('employeeProfiles'),get('staffAccess'),get('accountabilityRecorders'),get('staffPushReadiness')
      ]);
      if (!ui.current()) return;
      const evidence = new Map(ready.docs.map(doc => [doc.id,doc.data().verifiedAt]));
      const accounts = new Map();
      const disabled = new Set();
      for (const [list,role] of [[teachers,'معلم'],[employees,'إداري'],[staff,'مسؤول متابعة'],[recorders,'مسؤول رصد']]) {
        for (const doc of list.docs) {
          const data = doc.data();
          if (data.loginDisabled) disabled.add(doc.id);
          if (data.active !== true || accounts.has(doc.id)) continue;
          accounts.set(doc.id,{name:profileName(data) || (data.role === -1?'مدير المدرسة':role + ' · ' + (F.responsibleRoleName(data.role) || 'اسم غير مسجّل')),role});
        }
      }
      const rows = [...accounts].filter(([uid]) => !disabled.has(uid)).sort((a,b) => a[1].name.localeCompare(b[1].name,'ar'))
        .map(([uid,person]) => {
          const verified = evidence.get(uid);
          const date = timestamp(verified);
          return [person.name,person.role,validDate(date) ?
            (Date.now()-date.getTime() < 7*86400000?'تفعيل مؤكّد مؤخرًا':'يحتاج إعادة تحقق') :
            'لا يوجد تفعيل متحقق',format(verified)];
        });
      ui.status.textContent = 'الحالة حسب آخر تحقق من جهاز المنسوب. يظهر التفعيل عند فتح المنصة على الجهاز المسجّل.';
      content.append(table(['المنسوب','الحساب','الجاهزية','آخر تحقق'],rows));
    } catch (error) { if (ui.current()) ui.status.textContent = 'تعذّر تحميل جاهزية الأجهزة.'; }
  }

  async function remindLesson(id) {
    const lesson = F.overdueLessons().find(item => item.id === id);
    if (!lesson) return;
    const ui = open('تذكير المسؤول بالرصد');
    if (!ui) return;
    const owner = manager().uid;
    try {
      const [legacy,tasks,employees] = await Promise.all([get('staffAccess'),get('personalTasks'),get('employeeProfiles')]);
      if (!ui.current()) return;
      const profiles = new Map(employees.docs.map(doc => [doc.id,doc.data()]));
      const candidates = new Map();
      for (const doc of tasks.docs) {
        const task = doc.data();
        const profile = profiles.get(doc.id);
        if (task.active === true && !(task.expiresAt?.toMillis() <= Date.now()) && task.responsibilities?.includes(lesson.role) && profile?.active === true && !profile.loginDisabled) {
          candidates.set(doc.id,profileName(profile) || F.responsibleRoleName(lesson.role));
        }
      }
      for (const doc of legacy.docs) {
        const account = doc.data();
        if (!candidates.has(doc.id) && account.active === true && account.role === lesson.role && !profiles.get(doc.id)?.loginDisabled) {
          candidates.set(doc.id,profileName(account) || F.responsibleRoleName(lesson.role));
        }
      }
      if (!candidates.size) { ui.status.textContent = 'لا يوجد حساب مسؤول مفعّل لهذه الحصة.'; return; }
      const entries = [...candidates];
      const status = await Promise.all(entries.map(async ([uid,name]) => {
        const ref = db().doc('staffInbox/' + uid + '/messages/record-' + lesson.week + '-' + lesson.id);
        return {uid,name,ref,previous:(await ref.get({source:'server'})).data()?.sentAt};
      }));
      if (!ui.current()) return;
      ui.status.textContent = lesson.label;
      const select = document.createElement('select');
      select.setAttribute('aria-label','المسؤول عن الرصد');
      if (status.length > 1) select.add(new Option('اختر المسؤول',''));
      for (const row of status) select.add(new Option(row.name + (row.previous?' · أُرسل '+format(row.previous):''),row.uid));
      content.append(select);
      const dispatch = button('إرسال تذكير خاص',async () => {
        if (!ui.current() || manager()?.uid !== owner) return;
        const target = status.find(row => row.uid === select.value);
        if (!target) { ui.status.textContent = 'اختر المسؤول أولًا.'; return; }
        if (!F.overdueLessons().some(item => item.id === id && item.week === lesson.week)) {
          ui.status.textContent = 'الحصة لم تعد ضمن الحصص غير المرصودة.'; return;
        }
        dispatch.disabled = true;
        try {
          const savedAt = await db().runTransaction(async tx => {
            const previous = await tx.get(target.ref);
            if (previous.exists) return previous.data().sentAt;
            tx.set(target.ref,{title:'تذكير برصد الحصة',body:'يرجى إكمال رصد الحصة التالية:\n'+lesson.label,
              sender:owner,sentAt:firebase.firestore.FieldValue.serverTimestamp()});
            return null;
          });
          ui.status.textContent = savedAt ? 'سبق إرسال التذكير إلى ' + target.name + ' · ' + format(savedAt) :
            'أُرسل التذكير إلى ' + target.name + '.';
        } catch (error) { ui.status.textContent = 'تعذّر الإرسال. حاول مجددًا.'; dispatch.disabled = false; }
      });
      content.append(dispatch);
    } catch (error) { if (ui.current()) ui.status.textContent = 'تعذّر تحميل حساب المسؤول عن هذه الحصة.'; }
  }

  async function recordsForPersonnel(){
    const [teacher,employee,phoneDoc,onsite]=await Promise.all([get('teacherProfiles'),get('employeeProfiles'),
      db().doc('config/phones').get({source:'server'}),F.personnelSchedule()]);
    const phones=phoneDoc.data()?.phones||{};
    const accounts=new Map();
    for(const snap of [teacher,employee])for(const item of snap.docs){
      const data=item.data(),existing=accounts.get(item.id)||{};
      accounts.set(item.id,{...existing,...data,uid:item.id,name:profileName(data)||existing.name||'حساب بلا اسم',
        scheduleName:data.scheduleName||existing.scheduleName,disabled:data.loginDisabled===true||existing.disabled===true,
        active:data.active===true||existing.active===true});
    }
    return {accounts:[...accounts.values()],phones,onsite};
  }
  async function accountAudit(){
    const ui=open('تدقيق الحسابات والجداول');
    if(!ui)return;
    try{
      const {accounts,phones,onsite}=await recordsForPersonnel();
      if(!ui.current())return;
      const rows=[], numberOwners=new Map();
      const roster=new Set(onsite.map(row=>row.teacher));
      const active=account=>account.active&&!account.disabled;
      for(const name of roster){
        const all=accounts.filter(account=>account.scheduleName===name);
        if(all.filter(active).length!==1)rows.push([name,all.some(active)?'أكثر من حساب نشط مطابق':all.length?'الحساب غير نشط أو معطّل':'اسم في الجدول دون حساب مطابق']);
      }
      for(const account of accounts){
        if(active(account)&&account.scheduleName&&!roster.has(account.scheduleName))rows.push([account.name,'اسم الجدول غير موجود في الحصص']);
        if(!active(account))continue;
        const digits=String(account.phone||account.mobile||phones[account.scheduleName]||phones[account.name]||'').replace(/\D/g,'')
          .replace(/^(00966|966|0)(?=5\d{8}$)/,'');
        if(!/^5\d{8}$/.test(digits))continue;
        if(!numberOwners.has(digits))numberOwners.set(digits,[]);
        numberOwners.get(digits).push(account.name);
      }
      for(const [digits,names] of numberOwners)if(names.length>1)rows.push([names.join('، '),'رقم جوال مكرر ينتهي بـ '+digits.slice(-4)]);
      for(const duty of F.todayReadiness()?.duties?.assignments||[]){
        const match=accounts.filter(account=>[account.name,account.scheduleName].includes(duty.name));
        if(match.length&&!match.some(active))rows.push([duty.name,'مناوبة مرتبطة بحساب غير نشط: '+duty.label]);
      }
      ui.status.textContent=rows.length?'نتائج تحتاج مراجعة: '+rows.length:'لم تظهر مشكلات مطابقة في البيانات المتاحة.';
      if(rows.length)content.append(table(['المنسوب أو اسم الجدول','الملاحظة'],rows));
    }catch(error){if(ui.current())ui.status.textContent='تعذّر تدقيق الحسابات والجداول.';}
  }
  async function personnel(){
    const ui=open('ملف المنسوب');
    if(!ui)return;
    try{
      const [{accounts,phones,onsite},assignments,accountability,signatures]=await Promise.all([
        recordsForPersonnel(),get('assignments'),get('accountability'),get('signDocuments')
      ]);
      if(!ui.current())return;
      const select=node('select'), detail=node('div'), label=node('label','اختر المنسوب ');
      select.add(new Option('اختر المنسوب',''));
      accounts.sort((a,b)=>a.name.localeCompare(b.name,'ar')).forEach(person=>select.add(new Option(person.name,person.uid)));
      label.append(select);
      ui.status.textContent='يعرض الملف البيانات المرتبطة بالحساب أو باسم الجدول المعتمد.';
      content.append(label,detail);
      select.onchange=async()=>{
        detail.replaceChildren();
        const uid=select.value, person=accounts.find(account=>account.uid===uid);
        if(!person)return;
        const names=new Set([person.name,person.scheduleName].filter(Boolean));
        const fields=[['الاسم',person.name],['اسم الجدول',person.scheduleName||'—'],['التخصص',person.specialty||person.subject||'—'],
          ['الجوال',person.phone||person.mobile||phones[person.scheduleName]||phones[person.name]||'—'],['الحالة',person.active&&!person.disabled?'نشط':'غير نشط']];
        detail.append(table(['البيان','القيمة'],fields));
        const rows=onsite.filter(row=>names.has(row.teacher));
        const duty=(F.todayReadiness()?.duties?.assignments||[]).filter(item=>names.has(item.name));
        const aliases=new Set([...names].filter(name=>accounts.filter(account=>account.name===name||account.scheduleName===name).length===1));
        const archiveRows=[];
        const dateOf=value=>typeof value==='string'?value:value?.toDate?.().toLocaleDateString('ar-SA')||'—';
        for(const item of assignments.docs.map(doc=>doc.data())){
          if(!['open','archived'].includes(item.status))continue;
          const owned=item.ownerUid?item.ownerUid===uid:aliases.has(item.ownerScheduleName)||aliases.has(item.ownerName);
          if(!owned)continue;
          const signed=(item.signedUids||(item.order||[]).slice(0,item.signedCount||0)).includes(uid);
          archiveRows.push(['تكليف',item.title,dateOf(item.createdAt),item.status==='archived'?'مؤرشف':signed?'تم التوقيع':'بانتظار التوقيع']);
        }
        const A=root.ACC;
        for(const item of accountability.docs.map(doc=>doc.data())){
          if(item.status==='deleted'||!aliases.has(item.teacher))continue;
          const type=A?.isAbsence(item)?'مساءلة غياب':'مساءلة إدارية';
          const status=item.archivedAt?'مؤرشفة':item.status==='decided'?'صدر القرار':item.reply?'وردت الإفادة':A?.waitingManager(item)?'بانتظار إجراء المدير':'بانتظار الإفادة';
          archiveRows.push([type,A?.subjectText(item).join('، ')||type,dateOf(item.date||item.createdAt),status]);
        }
        const documents=signatures.docs.flatMap(doc=>{
          const d=doc.data();
          if(!['open','archived'].includes(d.status))return [];
          const keys=Object.entries(d.targets||{}).filter(([key,target])=>{
            if(key.startsWith('t:'))return !!person.scheduleName&&aliases.has(person.scheduleName)&&key==='t:'+person.scheduleName;
            if(key.startsWith('e:'))return aliases.has(person.name)&&key==='e:'+person.name;
            return key.startsWith('s:')&&aliases.has(target.name);
          }).map(([key])=>key);
          return keys.length?[{doc,d,keys}]:[];
        });
        for(const [title,values] of [['الحصص في الجدول',rows.map(row=>row.label)],['مناوبات اليوم',duty.map(item=>item.label)]]){
          detail.append(node('h3',title),node('p',values.join('، ')||'لا توجد سجلات مطابقة.'));
        }
        const history=node('section');
        history.append(node('h3','أرشيف المنسوب'),node('p','جارٍ قراءة حالات التوقيع…'));
        detail.append(history);
        for(let offset=0;offset<documents.length;offset+=8){
          if(!ui.current()||select.value!==uid)return;
          archiveRows.push(...await Promise.all(documents.slice(offset,offset+8).map(async ({doc,d,keys})=>{
            let status=d.status==='archived'?'مؤرشف':'تعذّر التحقق';
            if(d.status==='open')try{
              const receipts=await Promise.all(keys.map(key=>doc.ref.collection('receipts').doc(key).get({source:'server'})));
              status=receipts.some(receipt=>receipt.data()?.image)?'تم التوقيع':receipts.some(receipt=>receipt.exists)?'مطلوب إعادة التوقيع':'بانتظار التوقيع';
            }catch(error){console.warn('Unable to verify circular receipt',error);}
            return ['تعميم',d.title,dateOf(d.createdAt),status];
          })));
        }
        if(ui.current()&&select.value===uid)history.replaceChildren(node('h3','أرشيف المنسوب'),
          archiveRows.length?table(['النوع','السجل','التاريخ','الحالة'],archiveRows):node('p','لا توجد سجلات لهذا المنسوب.'));
      };
    }catch(error){if(ui.current())ui.status.textContent='تعذّر تحميل بيانات المنسوبين.';}
  }
  async function scheduleAudit(){
    const ui=open('سجل تغييرات الجدول والإسناد');
    if(!ui)return;
    try{
      const field=firebase.firestore.FieldPath.documentId();
      const snapshot=await db().collection('config').orderBy(field,'desc')
        .startAt('schedule-audit-\uf8ff').endAt('schedule-audit-').limit(100).get({source:'server'});
      if(!ui.current())return;
      const modes={remote:'عن بُعد',onsite:'حضوري',holiday:'إجازة'};
      const translate=text=>String(text).split('، ').map(value=>modes[value]||value).join('، ');
      const rows=snapshot.docs.map(doc=>doc.data()).map(entry=>[format(entry.at),entry.actorName,entry.section,entry.label,translate(entry.before),translate(entry.after)]);
      ui.status.textContent=rows.length?'آخر '+rows.length+' تعديل مسجّل للجدول والإسناد.':'لا توجد تغييرات مسجّلة بعد.';
      if(rows.length)content.append(table(['التاريخ','المنفّذ','القسم','البيان','قبل','بعد'],rows));
    }catch(error){if(ui.current())ui.status.textContent='تعذّر تحميل سجل التغييرات.';}
  }
  async function scheduleEdition(){
    const ui=open('إصدارات الجدول المعتمدة');
    if(!ui)return;
    try{
      const plan=await F.scheduleEdition();
      if(!ui.current())return;
      const modes={remote:'عن بُعد',onsite:'حضوري',holiday:'إجازة'};
      const names=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'];
      function comparison(old,current,title){
        const rows=[];
        const rowText=row=>row?[row.teacher,row.subject,row.range,row.status].filter(Boolean).join(' · '):'—';
        current.days.forEach((mode,index)=>{
          const previous=old?.days?.[index];
          if(previous!==mode)rows.push([names[index],modes[previous]||'—',modes[mode]]);
        });
        for(const id of new Set([...Object.keys(old?.rows||{}),...Object.keys(current.rows)])){
          const before=old?.rows?.[id],after=current.rows[id];
          if(JSON.stringify(before)!==JSON.stringify(after))rows.push([(after||before).info,rowText(before),rowText(after)]);
        }
        const details=node('details');details.append(node('summary',title+' · '+rows.length+' فرق'));
        if(rows.length)details.append(table(['اليوم أو الحصة','قبل','بعد'],rows));
        return details;
      }
      ui.status.textContent='الأسبوع '+plan.week+' · '+(plan.current?'الإصدار '+plan.current.number+' · '+format(plan.current.at):'لم يُعتمد إصدار بعد.');
      if(plan.current&&plan.previous)content.append(comparison(plan.previous.snapshot,plan.current.snapshot,'مقارنة الإصدار المعتمد بسابقه'));
      const preview=comparison(plan.current?.snapshot,plan.draft,'معاينة الجدول الحالي قبل الاعتماد');
      preview.open=true;content.append(preview);
      const publish=button('اعتماد إصدار الجدول الحالي',async()=>{
        if(!ui.current()||publish.disabled)return;
        publish.disabled=true;
        try{
          if(!await root.UIKit.confirm('اعتماد نسخة مرجعية من جدول الأسبوع '+plan.week+'؟',{ok:'اعتماد'}))return;
          if(!ui.current())return;
          await F.publishScheduleEdition(plan);
          if(ui.current())await scheduleEdition();
        }catch(error){if(ui.current())ui.status.textContent=error.message||'تعذّر اعتماد الإصدار.';}
        finally{publish.disabled=false;}
      });
      publish.disabled=Boolean(plan.current&&JSON.stringify(plan.current.snapshot)===JSON.stringify(plan.draft));
      content.append(publish);
    }catch(error){if(ui.current())ui.status.textContent='تعذّر تحميل إصدارات الجدول.';}
  }
  async function lessonExceptions(){
    const ui=open('استثناءات الحصص عن بُعد');
    if(!ui)return;
    try{
      const plan=await F.lessonExceptionPlan();
      if(!ui.current())return;
      if(!plan.rows.length){ui.status.textContent='لا توجد حصص في اليوم المعروض.';return;}
      const label=(name,field)=>{const item=node('label',name+' ');item.style.display='block';item.append(field);return item;};
      const field=node('select');
      const labels={normal:'حسب الجدول',cancelled:'ملغاة',deferred:'مؤجلة لوقت لاحق في اليوم نفسه',merged:'مدمجة'};
      for(const row of plan.rows)field.add(new Option(row.label+(row.exception?' · '+labels[row.exception.kind]:''),row.id));
      const form=node('div');
      ui.status.textContent='اليوم المحدد في الجدول · أسبوع '+plan.week;
      function draw(){
        const row=plan.rows.find(item=>item.id===field.value);
        if(!row)return;
        const kind=node('select'), target=node('select'), start=node('input'), end=node('input'), note=node('textarea');
        Object.entries(labels).forEach(([key,name])=>kind.add(new Option(name,key)));
        kind.value=row.exception?.kind||'normal';
        start.type=end.type='time';[start.value,end.value]=row.range;
        note.maxLength=200;note.rows=2;note.value=row.exception?.note||'';
        target.add(new Option('اختر الحصة المستقبلة',''));
        for(const other of plan.rows.filter(item=>item.id!==row.id&&item.group===row.group&&!['cancelled','merged'].includes(item.exception?.kind))){
          target.add(new Option(other.label,other.id));
        }
        target.value=row.exception?.target||'';
        const startLabel=label('البداية الجديدة',start),endLabel=label('النهاية الجديدة',end),targetLabel=label('دمج مع',target);
        const refresh=()=>{startLabel.hidden=endLabel.hidden=kind.value!=='deferred';targetLabel.hidden=kind.value!=='merged';};
        kind.onchange=refresh;refresh();
        const save=button('اعتماد حالة الحصة',async()=>{
          if(save.disabled||!ui.current())return;
          save.disabled=true;
          try{
            const text=row.label+'\n'+labels[kind.value]+(kind.value==='deferred'?' · '+start.value+' – '+end.value:
              kind.value==='merged'?' · '+target.selectedOptions[0]?.text:'');
            if(!await root.UIKit.confirm(text,{ok:'اعتماد'}))return;
            if(!ui.current()||field.value!==row.id)return;
            await F.saveLessonException(plan,row,kind.value,[start.value,end.value],target.value,note.value.trim());
            if(ui.current())await lessonExceptions();
          }catch(error){if(ui.current())ui.status.textContent=error.message||'تعذّر حفظ حالة الحصة.';}
          finally{save.disabled=false;}
        });
        form.replaceChildren(label('الحالة',kind),startLabel,endLabel,targetLabel,label('ملاحظة',note),save);
      }
      field.onchange=draw;content.append(label('الحصة',field),form);draw();
    }catch(error){if(ui.current())ui.status.textContent=error.message||'تعذّر فتح استثناءات الحصص.';}
  }
  async function health(){
    const ui=open('لوحة الأعطال');
    if(!ui)return;
    try{
      const [schedule,push,logs]=await Promise.all([
        db().doc('config/ops-health-scheduler').get({source:'server'}),
        db().collection('config').orderBy(firebase.firestore.FieldPath.documentId(),'desc').startAt('ops-push-failure-\uf8ff')
          .endAt('ops-push-failure-').limit(30).get({source:'server'}),
        db().collection('activityLog').orderBy('at','desc').limit(150).get({source:'server'})
      ]);
      if(!ui.current())return;
      const scheduler=schedule.data()||{};
      const success=timestamp(scheduler.lastSuccess);
      ui.status.textContent=validDate(success)&&Date.now()-success.getTime()>5*60000?'لم تُسجّل دورة ناجحة خلال آخر خمس دقائق.':'حالة خدمات المنصة';
      content.append(node('h3','جدولة الإشعارات'),node('p','آخر تشغيل ناجح: '+format(scheduler.lastSuccess)),
        node('p','آخر خطأ مسجّل: '+format(scheduler.lastFailure)+' · '+(scheduler.failureCode||'—')));
      content.append(node('h3','تعذّر إرسال تنبيهات الأجهزة'),node('p','الأعداد مجمّعة حسب اليوم ونوع الإشعار، والوقت هو آخر تحديث للمجموعة.'));
      const failures=push.docs.map(doc=>doc.data()).map(item=>[format(item.at),item.channel==='personal'?'خاص':'عام',item.failed,item.expired,item.receipts]);
      content.append(failures.length?table(['الوقت','النوع','فشل الإرسال','اشتراك منتهي','تعذّر تسجيل القبول'],failures):node('p','لا توجد أعطال مسجلة.'));
      content.append(node('h3','أخطاء حفظ الرابط وحصص الانتظار من حساب المدير'));
      const saves=logs.docs.map(doc=>doc.data()).filter(item=>item.section==='أعطال الحفظ').map(item=>[format(item.at),item.action,item.target]);
      content.append(saves.length?table(['الوقت','العملية','رمز الخطأ'],saves):node('p','لا توجد أعطال ضمن آخر 150 عملية مسجلة.'));
      content.append(button('تحديث الحالة',health));
    }catch(error){if(ui.current())ui.status.textContent='تعذّر تحميل حالة الخدمات.';}
  }
  root.ManagerOperations = {remindLesson, followup:() => showFollowup(false), daily:() => showFollowup(true), readiness:showReadiness,personnel,accountAudit,scheduleAudit,scheduleEdition,lessonExceptions,health};
  root.firebase?.auth().onAuthStateChanged(() => {
    request++;
    if (dialog?.open) dialog.close();
  });
})(window);

/* Daily actions based on the selected school mode. */
(function (root) {
  'use strict';
  const F=root.__FUACC;
  if(!F||!root.document||root.TeacherPortal||root.EmployeePortal)return;
  if(new URLSearchParams(root.location.search).get('embedded')==='1')return;
  const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;};
  const button=(title,handler)=>{
    const node=el('button',title);node.type='button';node.className='btn';node.onclick=handler;return node;
  };
  let dialog;
  async function openCoverage(){
    const plan=F.onsiteCoveragePlan();
    if(!plan)return;
    if(!dialog){
      dialog=el('dialog');dialog.dir='rtl';
      dialog.setAttribute('aria-label','حصص الانتظار الحضورية');
      dialog.style.cssText='width:min(48rem,calc(100% - 24px));max-height:85vh;padding:18px;border:1px solid #bedad0;border-radius:16px;color:#123e36';
      document.body.append(dialog);
    }
    const absent=new Set(plan.absent);
    const duties=plan.duties||[];
    const dutyCoverage={...plan.dutyCoverage};
    let weekly;
    try{weekly=await F.weeklyCoverage();}catch(error){weekly=null;}
    const currentPlan=F.onsiteCoveragePlan();
    if(!currentPlan||currentPlan.week!==plan.week||currentPlan.day!==plan.day)return;
    if(JSON.stringify(currentPlan.assignments)!==JSON.stringify(plan.assignments)||JSON.stringify(currentPlan.absent)!==JSON.stringify(plan.absent)||JSON.stringify(currentPlan.dutyCoverage)!==JSON.stringify(plan.dutyCoverage))return;
    const weeklyCounts=new Map((weekly?.rows||[]).map(row=>[row.name,row.onsite+row.remote]));
    const weeklyLoad=teacher=>{
      const saved=Object.values(plan.assignments).filter(name=>name===teacher).length;
      const draft=Object.values(assignments).filter(name=>name===teacher).length;
      return Math.max(0,(weeklyCounts.get(teacher)||0)-saved+draft);
    };
    const assignments={...plan.assignments};
    const names=[...new Set([...plan.rows.map(row=>row.teacher),...duties.map(row=>row.original)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    const status=el('p');status.setAttribute('role','status');
    const rows=el('section');
    const field=el('label','سجّل المعلم الغائب ');
    const select=el('select');
    select.add(new Option('اختر اسم المعلم',''));
    function refresh(){
      select.replaceChildren(new Option('اختر اسم المعلم',''));
      for(const name of names.filter(name=>!absent.has(name)))select.add(new Option(name,name));
      rows.replaceChildren();
      status.textContent='';
      save.textContent='معاينة الغياب والإسناد';
      reviewed='';
      for(const name of absent){
        const group=el('section');
        group.style.marginBlock='12px';
        group.append(el('h3',name),button('إلغاء تسجيل الغياب',()=>{
          absent.delete(name);
          for(const row of plan.rows.filter(row=>row.teacher===name))delete assignments[row.id];
          for(const duty of duties.filter(item=>item.original===name))delete dutyCoverage[duty.key];
          refresh();
        }));
        for(const duty of duties.filter(item=>item.original===name)){
          const label=el('label','تغطية المناوبة لهذا اليوم · '+duty.title+' · '+duty.place+' ');
          label.style.display='block';
          const select=el('select');select.add(new Option('بلا بديل',''));
          for(const candidate of (plan.dutyRoster||[]).filter(candidate=>!absent.has(candidate)).sort((a,b)=>a.localeCompare(b,'ar'))){
            if(!duties.some(other=>other.key!==duty.key&&other.part===duty.part&&(dutyCoverage[other.key]||other.original)===candidate))
              select.add(new Option(candidate,candidate));
          }
          select.value=dutyCoverage[duty.key]||'';
          select.onchange=()=>{if(select.value)dutyCoverage[duty.key]=select.value;else delete dutyCoverage[duty.key];refresh();};
          label.append(select);group.append(label);
        }
        for(const row of plan.rows.filter(row=>row.teacher===name)){
          const label=el('label',row.subject+' · '+row.classLabel+' · الحصة '+row.period+' ');
          label.style.display='block';
          const field=el('select');
          field.add(new Option('تحتاج معلم انتظار',''));
          const recommendations=plan.teacherNames.filter(teacher=>!absent.has(teacher)).map(teacher=>{
            const lessons=plan.rows.filter(candidate=>candidate.teacher===teacher);
            const coverage=plan.rows.filter(candidate=>candidate.id!==row.id&&assignments[candidate.id]===teacher);
            return {teacher, lessons:lessons.length, coverage:coverage.length, weekly:weeklyLoad(teacher),
              busy:lessons.concat(coverage).some(candidate=>F.onsitePeriodsOverlap(row,candidate))};
          }).filter(candidate=>!candidate.busy).sort((a,b)=>
            a.lessons+a.coverage-b.lessons-b.coverage||(weekly?a.weekly-b.weekly:0)||a.coverage-b.coverage||a.teacher.localeCompare(b.teacher,'ar'));
          for(const {teacher,lessons,coverage,weekly:weekCount} of recommendations){
            field.add(new Option(teacher+' · حصصه '+lessons+' · انتظار اليوم '+coverage+(weekly?' · انتظار الأسبوع '+weekCount:''),teacher));
          }
          if(!recommendations.length)field.options[0].textContent='لا يوجد معلم متاح في هذا التوقيت';
          field.value=assignments[row.id]||'';
          field.onchange=()=>{if(field.value)assignments[row.id]=field.value;else delete assignments[row.id];refresh()};
          label.append(field);
          group.append(label);
        }
        rows.append(group);
      }
      if(!absent.size)rows.append(el('p','لم يُسجّل غياب معلمين لهذا اليوم.'));
    }
    field.append(select);
    const add=button('إضافة',()=>{if(!select.value)return;absent.add(select.value);for(const id of Object.keys(assignments))if(assignments[id]===select.value)delete assignments[id];for(const id of Object.keys(dutyCoverage))if(dutyCoverage[id]===select.value)delete dutyCoverage[id];refresh()});
    let reviewed='';
    const save=button('معاينة الغياب والإسناد',async()=>{
      const revision=JSON.stringify([[...absent],assignments,dutyCoverage]);
      if(reviewed!==revision){
        reviewed=revision;
        const changes=plan.rows.filter(row=>plan.assignments[row.id]!==assignments[row.id]);
        status.textContent='الغياب: '+([...absent].join('، ')||'لا يوجد')+' | '+(changes.map(row=>
          row.subject+' · '+row.classLabel+' · '+(root.SchoolTimetable?.periodTime('onsite',row.period,row.classId)||'الحصة '+row.period)+' · '+(plan.assignments[row.id]||'بلا بديل')+' ← '+(assignments[row.id]||'بلا بديل')
        ).join(' | ')||'لا توجد تغييرات في إسناد الحصص.');
        const dutyChanges=duties.filter(duty=>plan.dutyCoverage[duty.key]!==dutyCoverage[duty.key]);
        for(const duty of dutyChanges)status.textContent+=' | '+duty.title+' · '+duty.place+' · '+(plan.dutyCoverage[duty.key]||duty.original||'بلا بديل')+' ← '+(dutyCoverage[duty.key]||duty.original||'بلا بديل');
        if(changes.length||dutyChanges.length)status.textContent+=' | سيُشعَر البدلاء السابقون والجدد عند مطابقة حساباتهم.';
        save.textContent='اعتماد الغياب والإسناد';
        return;
      }
      save.disabled=true;
      try{
        await F.saveOnsiteCoverage(plan,[...absent],assignments,dutyCoverage);
        dialog.close();
      }catch(error){status.textContent=error.message||'تعذّر الحفظ.';save.disabled=false}
    });
    refresh();
    dialog.replaceChildren(el('h2','حصص الانتظار الحضورية'),field,add,rows,status,save,button('إغلاق',()=>dialog.close()));
    if(!dialog.open)dialog.showModal();
  }
  root.DayReadinessUI={openCoverage};
})(window);

/* Readiness actions use the same scheduled day-mode records as the timetable. */
(function(root){
  'use strict';
  const F=root.__FUACC;
  if(!F||!root.document)return;
  const node=(tag,text)=>{
    const result=document.createElement(tag);
    if(text)result.textContent=text;
    return result;
  };
  const action=(title,handler)=>{
    const button=node('button',title);
    button.type='button';button.className='btn';button.onclick=handler;
    return button;
  };
  const labels={remote:'عن بُعد',onsite:'حضوري',holiday:'إجازة'};
  let dialog, content, generation=0;
  function open(title){
    if(F.state.role!==-1||!root.firebase?.auth().currentUser)return null;
    if(!dialog){
      dialog=node('dialog');
      dialog.dir='rtl';
      dialog.style.cssText='width:min(44rem,calc(100% - 24px));max-height:85vh;overflow:auto;padding:18px;border:1px solid #bedad0;border-radius:16px';
      content=node('section');
      dialog.append(content,action('إغلاق',()=>dialog.close()));
      document.body.append(dialog);
    }
    const turn=++generation;
    const heading=node('h2',title);heading.id='readinessToolHeading';
    dialog.setAttribute('aria-labelledby',heading.id);
    content.replaceChildren(heading);
    if(!dialog.open)dialog.showModal();
    return ()=>dialog.open&&generation===turn&&F.state.role===-1;
  }
  function quality(){
    if(!open('فحص جودة بيانات اليوم'))return;
    const issues=F.todayLinkQuality();
    if(!issues?.length){
      content.append(node('p',issues?'لم تظهر ملاحظات في بيانات الحصص المتاحة للفحص.':'الفحص متاح بعد تحميل بيانات اليوم عن بُعد.'));
      return;
    }
    const list=node('ul');
    for(const issue of issues){
      const row=node('li',issue.title+' · '+issue.label+' ');
      row.append(action('فتح الحصة',()=>{dialog.close();F.openTodayRemote(issue.id)}));
      list.append(row);
    }
    content.append(list);
  }
  async function nextWeek(){
    const current=open('تجهيز الأسبوع القادم');
    if(!current)return;
    const status=node('p','جارٍ قراءة الخطة…');status.setAttribute('role','status');content.append(status);
    try {
      const plan=await F.nextWeekPlan();
      if(!current())return;
      const form=node('div'), preview=node('p');
      const selects=plan.days.map(day=>{
        const field=node('label',day.name+' · '+day.date+' ');
        field.style.display='block';
        const select=node('select');
        for(const [key,title] of Object.entries(labels))select.add(new Option(title,key));
        select.value=day.mode;
        field.append(select);form.append(field);
        return select;
      });
      const selection=()=>selects.map(select=>select.value);
      const paint=()=>{
        const modes=selection();
        preview.textContent=Object.entries(labels).map(([key,title])=>title+' '+modes.filter(mode=>mode===key).length).join(' · ');
        if(modes.includes('remote'))preview.append(document.createTextNode(' — راجع روابط أيام عن بُعد قبل بدء الدوام.'));
        if(modes.includes('onsite'))preview.append(document.createTextNode(' — راجع الجدول والمناوبات للأيام الحضورية.'));
      };
      const checks=node('section');
      let checkedModes='', checking=false;
      async function check(){
        const modes=selection(), revision=modes.join();
        checks.replaceChildren(node('p','جارٍ فحص خطة التعليم عن بُعد…'));
        checking=true;
        try{
          const result=await F.checkRemoteReadiness(plan.week,modes.flatMap((mode,index)=>mode==='remote'?[index]:[]));
          if(!current()||selection().join()!==revision)return false;
          checks.replaceChildren();
          for(const day of result){
            checks.append(node('h3',day.date));
            const list=node('ul');
            for(const issue of day.issues.length?day.issues:['لا توجد ملاحظات'])list.append(node('li',issue));
            checks.append(list);
          }
          checkedModes=revision;
          return true;
        }catch(error){
          if(current())checks.replaceChildren(node('p','تعذّر فحص الجاهزية. أعد المحاولة.'));
          return false;
        }finally{checking=false;}
      }
      const checkButton=action('فحص جاهزية أيام التعليم عن بُعد',async()=>{
        if(!selection().includes('remote')){checks.replaceChildren(node('p','لا توجد أيام عن بُعد في الخطة.'));return;}
        if(!checking)await check();
      });
      form.onchange=()=>{checkedModes='';checks.replaceChildren();paint();};paint();
      const save=action('اعتماد خطة الأسبوع',async()=>{
        if(!current()||checking)return;
        if(selection().includes('remote')&&checkedModes!==selection().join()){
          if(await check())status.textContent='راجع نتائج الفحص ثم اضغط اعتماد الخطة مرة أخرى.';
          return;
        }
        save.disabled=true;
        try{await F.saveNextWeekPlan(plan,selection());if(current())status.textContent='تم حفظ خطة الأسبوع القادم.';}
        catch(error){if(current()){status.textContent=error.message||'تعذّر الحفظ';save.disabled=false;}}
      });
      status.textContent='راجع نوع الدوام لكل يوم ثم اعتمد الخطة.';
      content.append(form,preview,checkButton,checks,save);
    }catch(error){if(current())status.textContent='تعذّر تحميل الأسبوع القادم.';}
  }
  function missingBatch(){
    const current=open('متابعة روابط الحصص الناقصة');
    if(!current)return;
    const missing=F.todayReadiness()?.missing||[];
    const status=node('p');status.setAttribute('role','status');
    const fields=node('fieldset');
    fields.append(node('legend','اختر الحصص التي تحتاج متابعة'));
    const options=missing.map(item=>{
      const label=node('label'), checkbox=node('input');checkbox.type='checkbox';checkbox.value=item.id;
      label.style.display='block';label.append(checkbox,node('span',' '+item.label));fields.append(label);return checkbox;
    });
    const result=node('div');
    const review=action('معاينة الرسائل',async()=>{
      const ids=options.filter(option=>option.checked).map(option=>option.value);
      if(!ids.length){status.textContent='اختر حصة واحدة على الأقل.';return;}
      review.disabled=true;result.replaceChildren();
      try{
        const plan=await F.prepareMissingLessonReminders(ids);
        if(!current()||options.filter(option=>option.checked).map(option=>option.value).join()!==ids.join())return;
        status.textContent='عدد المشرفين المطابقين: '+plan.groups.length;
        for(const group of plan.groups)result.append(node('p',group.name+' · '+group.labels.join('، ')));
        if(plan.unresolved.length)result.append(node('p','تحتاج تحديد حساب مشرف: '+plan.unresolved.join('، ')));
        if(!plan.groups.length)return;
        const send=action('إرسال رسالة لكل مشرف',async()=>{
          send.disabled=true;
          try{
            await F.sendMissingLessonReminders(plan);
            if(current()){status.textContent='أُضيفت '+plan.groups.length+' رسائل إلى حسابات المشرفين.';result.replaceChildren();}
          }catch(error){if(current()){status.textContent=error.message||'تعذّر الإرسال.';send.disabled=false;}}
        });
        result.append(send);
      }catch(error){if(current())status.textContent=error.message||'تعذّر إعداد الرسائل.';}
      finally{review.disabled=false;}
    });
    fields.onchange=()=>result.replaceChildren();
    if(!options.length){content.append(node('p','لا توجد حصص تحتاج رابطًا.'));return;}
    content.append(fields,review,status,result);
  }
  async function weekly(){
    const current=open('ملخص حصص الانتظار للأسبوع المعروض');
    if(!current)return;
    const status=node('p','جارٍ تحميل الإسنادات…');status.setAttribute('role','status');content.append(status);
    try{
      const {week,rows}=await F.weeklyCoverage();
      if(!current())return;
      status.textContent='الأسبوع الذي يبدأ '+week+' · '+(rows.length?'الإسنادات المحفوظة':'لا توجد حصص انتظار مسندة');
      if(!rows.length)return;
      const table=node('table'), header=table.createTHead().insertRow();
      for(const title of ['المعلم','حضوري','عن بُعد','المجموع']){
        const cell=node('th',title);cell.scope='col';header.append(cell);
      }
      const body=table.createTBody();
      for(const row of rows){
        const tr=body.insertRow();
        for(const value of [row.name,row.onsite,row.remote,row.onsite+row.remote])tr.insertCell().textContent=value;
      }
      content.append(table);
    }catch(error){if(current())status.textContent=error.message||'تعذّر تحميل الإسنادات.';}
  }
  root.ReadinessTools={quality,nextWeek,weekly,missingBatch};
})(window);
