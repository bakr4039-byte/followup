/* المساءلات — صفحة الإدارة (المدير فقط). يعتمد على accountability.js ومتغيرات الصفحة: state, S, $, toast. */
(function(){
  'use strict';
  const F=window.__FUACC;if(!window.ACC||!F)return;
  const state=F.state,S=F.S,toast=F.toast;
  const A=window.ACC,esc=A.esc;
  const standalone=window.AccountabilityRecorder===true||new URLSearchParams(location.search).get('view')==='accountability';
  const canCreate=()=>state.role===-1||window.AccountabilityRecorder===true&&state.role==='recorder';
  if(standalone){document.body.classList.add('acc-page');document.title='مساءلة جديدة — ثانوية الصحافة';}
  // الأسماء الكاملة كما في نموذج رصد المخالفات (تُقترح تلقائيًا عند اختيار المعلم)
  const FULL=['وليد احمد حمود حامد الحداد','تركي إبراهيم شقير','مولي الطيب مولي الطيب','موسي حمد العطو','محمود محمد حمادة عبود','محمد محمود احمد زيد','محمد عبد الرحمن عبدالرحيم احمد','محمد صادق أحمد الشيمي','محمد ذواب فلاج العضيله المطيري','محمد السيد السيد الطاووس','محمد الحصري','مجاهد عبده مصلح الهجوة','ماهر راكان حميد أباظة','فيصل بشير محمد غريب','عبدالمجيد صالح محمد العمري','عبدالحكيم احمد محمد قاسم','عبدالتواب خليفة محمد احمد','عبد العزيز محمد عبد العزيز الشهري','عبد الرحمن احمد مصلع جذمي','عامر مجممي','عادل محمد محمد قايد','سعد عبد الله عايض القرني','حسين سعد حسين القحطاني','حسان طه صالح محمد','تامر محمد محمد السيد','ايهاب ابراهيم الشافعي','الصادق ابراهيم عبداللطيف عبدالله','احمد حمدي عبدالسلام طلبة','أحمد نجيب عبد السلام فهمي','أحمد عبد الحافظ','أحمد سمير منصور سعد','خالد محمد الشتوي','محمد سفر عايض الاحمري','على نعمان','محمد فكري','بكر الدوخي','صابر محمد','أحمد حفني'];
  const norm=s=>String(s||'').replace(/[أإآا]/g,'ا').replace(/[ىي]/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,'').replace(/^عبد/,'عبد');
  function fullOf(short){const configured=window.StaffSettings?.get(short).fullName;if(configured)return configured;const person=window.DepartmentPersonnel?.admins.find(p=>p.name===short);if(person)return person.name;const parts=String(short).split(/\s+/).map(norm).filter(Boolean);const hit=FULL.find(f=>{const n=norm(f);return parts.every(p=>n.includes(p))});return hit||short}
  const teachers=()=>[...new Set([...S.map(s=>s.teacher),...Object.keys(state.phones||{}),...(window.DepartmentPersonnel?.admins||[]).map(p=>p.name)])].sort((a,b)=>a.localeCompare(b,'ar'));
  const fs=()=>firebase.firestore();
  const LS='acc-reply-phone';
  const lsGet=k=>{try{return localStorage.getItem(k)||''}catch(e){return ''}},lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
  const personalPage=name=>window.DepartmentPersonnel?.admins.some(p=>p.name===name)?'employee.html':'teacher.html';
  const portal=(id,name)=>new URL(personalPage(name)+'#acc-'+id,location.href).href;
  const pdfLink=(id,name)=>new URL(personalPage(name)+'#acc-'+id+'-pdf',location.href).href;
  const ABSENCE_SUBJECT='غياب عن الدوام';
  let list=[],stop=null,tab='log',scope='active',showAfterReply=null;

  // ---------- markup ----------
  const css=document.createElement('style');css.textContent=`
  #acLog table th,#acLog table td{padding:10px;border-bottom:1px solid var(--line);font-size:13px;vertical-align:top} .acc-timeline{line-height:1.9;padding-inline-start:22px}
  body.acc-page>:not(#acDrawer):not(#gate):not(#accPdfHost):not(.acc-pdf-viewer):not(.html2canvas-container):not(script):not(style){display:none!important}
  body.acc-page #acDrawer{inset:0!important;width:100%;max-width:none;height:100dvh;box-shadow:none}
  body.acc-page #acDrawer .drawer-head,body.acc-page #acDrawer .drawer-foot{padding-inline:clamp(16px,4vw,64px)}
  body.acc-page #acDrawer .drawer-body{padding-inline:clamp(16px,4vw,64px)}
  body.acc-page #acStats{grid-template-columns:repeat(4,minmax(0,1fr))}
  @media(max-width:620px){body.acc-page #acStats{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .acc-card[aria-pressed=true]{border-color:var(--accent);background:var(--accent-soft)}
  .acc-tabs{display:flex;gap:6px}.acc-tabs button{flex:1;border:1.5px solid var(--line);background:var(--surface);border-radius:10px;padding:8px;font-weight:600}.acc-tabs button[aria-pressed=true]{border-color:var(--accent);background:var(--accent-soft)}
  .acc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}@media(max-width:620px){.acc-grid{grid-template-columns:1fr}}
  .acc-grid select,.acc-grid input,.acc-in{width:100%;border:1px solid var(--line);background:var(--surface-2);border-radius:10px;padding:9px 10px;color:var(--ink)}
  .acc-cat{border:1px solid var(--line);border-radius:12px;padding:0 12px}.acc-cat summary{cursor:pointer;padding:10px 0;font-weight:600}.acc-cat summary small{color:var(--accent);font-weight:600;margin-inline-start:6px}
  .acc-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:4px 12px;padding-bottom:12px}.acc-items label{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;line-height:1.6}
  .acc-card{border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:grid;gap:8px;background:var(--surface)}
  .acc-card .top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center}.acc-card h4{margin:0;font-size:15.5px}
  .acc-st{font-size:12px;font-weight:600;padding:2px 10px;border-radius:999px}.acc-st.sent,.acc-st.managerReply{background:var(--warn-soft);color:var(--warn)}.acc-st.replied{background:var(--tech-soft);color:var(--tech)}.acc-st.decided{background:var(--ok-soft);color:var(--ok)}
  .acc-card .muted{color:var(--muted);font-size:13px}.acc-reply{background:var(--surface-2);border-radius:10px;padding:8px 12px;white-space:pre-wrap;font-size:14px}
  .acc-acts{display:flex;flex-wrap:wrap;gap:6px}.acc-acts .btn{padding:7px 12px;font-size:13px}
  .acc-dec{display:grid;gap:8px;border-top:1px dashed var(--line);padding-top:8px}.acc-radios{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13.5px}.acc-radios label{display:flex;gap:5px;align-items:center}
  .acc-prev{overflow:auto;border:1px solid var(--line);border-radius:12px;background:#fff;max-height:78vh;flex:none;padding:10px}.acc-prev .accp{margin-inline:auto}`;
  document.head.appendChild(css);
  const btn=document.createElement('button');btn.id='vAcc';btn.setAttribute('aria-pressed','false');btn.hidden=true;btn.textContent='المساءلات';
  const anchor=document.getElementById('vSubs');if(anchor)anchor.after(btn);
  const wrap=document.createElement('div');wrap.innerHTML=`<div class="scrim" id="acScrim" hidden></div>
  <aside class="drawer wide" id="acDrawer" hidden role="dialog" aria-modal="true" aria-labelledby="acTitle">
   <div class="drawer-head"><div class="row"><h2 id="acTitle">إدارة المساءلات</h2><button class="iconbtn" id="acClose">إغلاق</button></div>
    <p>اختر نوع المساءلة والمنسوب. تُحفظ الإفادات والقرارات والأرشيف في السجل.</p>
    <div class="acc-tabs"><button data-acctab="new" aria-pressed="true">مساءلة جديدة</button><button data-acctab="log" aria-pressed="false">السجل <span id="acCount"></span></button></div></div>
   <div class="drawer-body" id="acNew">
    <div id="acEditBar" hidden style="background:var(--warn-soft);border-radius:10px;padding:8px 12px;font-weight:600;font-size:13.5px"></div>
    <div class="field" id="acKindField" ${window.AccountabilityRecorder?'hidden':''}><label for="acKind">نوع المساءلة</label><select class="acc-in" id="acKind"><option value="general">مساءلة إدارية</option><option value="absence">مساءلة غياب</option></select></div>
    <div class="acc-grid">
     <div class="field"><label for="acT">المنسوب</label><select id="acT"></select></div>
     <div class="field"><label for="acFull">الاسم في النموذج</label><input id="acFull" class="acc-in"></div>
     <div class="field"><label for="acTPhone">جوال المنسوب (من المنصة)</label><input id="acTPhone" inputmode="tel" placeholder="لا يوجد رقم مسجّل — اكتبه هنا"></div>
     <div class="field"><label for="acDate"><span id="acDateLabel">تاريخ المخالفة</span> <small id="acHijri" style="color:var(--muted)"></small></label><input id="acDate" type="date"></div>
     <div class="field" id="acTimeField"><label for="acTime">الوقت</label><select id="acTime"></select></div>
     <div class="field"><label for="acMon" id="acMonLabel">قام برصد المخالفة</label><select id="acMon"></select></div>
     <div class="field" id="acPhoneField"><label for="acPhone">واتساب الإدارة لاستقبال رد المعلم</label><input id="acPhone" inputmode="tel" readonly title="رقم ثابت لجميع المساءلات" style="opacity:.85"></div>
    </div>
    <div class="acc-grid" id="acAbsenceFields" hidden>
      <div class="field"><label for="acAbsenceJob">الوظيفة</label><input id="acAbsenceJob" maxlength="120"></div>
      <div class="field"><label for="acAbsenceJobNumber">رقم الوظيفة (اختياري)</label><input id="acAbsenceJobNumber" maxlength="24"></div>
      <div class="field"><label for="acAbsenceSpecialty">التخصص (اختياري)</label><input id="acAbsenceSpecialty" maxlength="60"></div>
    </div>
    <div class="field" id="acCatsField"><label>المخالفات <small style="color:var(--muted)">(اختياري — اختر واحدة أو أكثر)</small></label><div id="acCats" style="display:grid;gap:8px"></div></div>
    <div class="field" id="acOtherField"><label for="acOther">مخالفة أخرى (اختياري)</label><input id="acOther" class="acc-in" maxlength="200"></div>
    <div class="field"><label for="acDetails" id="acDetailsLabel">تفاصيل / نص المساءلة يظهر في النموذج</label><textarea id="acDetails" maxlength="600"></textarea></div>
    <div class="acc-acts"><button class="btn ghost" id="acPreview">معاينة النموذج</button><button class="btn primary" id="acSave" aria-describedby="acMsg">حفظ وفتح واتساب للمنسوب</button><span class="note" id="acMsg" role="status"></span><button class="btn ghost" id="acBlankAbsence" hidden>تحميل نموذج غياب فارغ</button><button class="btn ghost" id="acCancelEdit" hidden>إلغاء التعديل</button></div>
    <div class="acc-prev" id="acPrev" hidden></div>
   </div>
   <div class="drawer-body" id="acLog" hidden><div id="acStats" class="acc-grid"></div><div class="acc-tabs"><button id="acActive">تحتاج إجراء</button><button id="acArchive">الأرشيف</button></div><div class="acc-grid"><input id="acFrom" type="date" aria-label="من تاريخ"><input id="acTo" type="date" aria-label="إلى تاريخ"><select id="acType" aria-label="نوع المخالفة"><option value="">كل المخالفات</option></select><input id="acSearch" placeholder="بحث بالمعلم أو الرقم أو الموضوع" aria-label="بحث المساءلات"><select id="acFilter"><option value="">كل الحالات</option><option value="sent">بانتظار رد المعلم</option><option value="managerReply">بانتظار إفادة وتوقيع المدير</option><option value="replied">بانتظار القرار</option><option value="decided">مكتملة</option><option value="archived">مغلقة ومؤرشفة</option><option value="deleted">المحذوفة</option></select></div><div id="acList" style="display:grid;gap:10px"></div></div>
   <div class="drawer-foot" id="acStatusFooter"></div>
  </aside>`;
  document.body.append(...wrap.children);
  const $a=id=>document.getElementById(id);

  // ---------- form ----------
  function paintForm(){const sel=$a('acT');const cur=sel.value;sel.innerHTML='<option value="">— اختر المنسوب —</option>'+teachers().map(t=>{const p=window.DepartmentPersonnel?.admins.find(p=>p.name===t);return `<option value="${esc(t)}">${esc(t)}${p?' — '+esc(p.title):''}</option>`}).join('');sel.value=cur;
    if(!$a('acTime').options.length){$a('acTime').innerHTML=A.TIMES.map(t=>`<option>${esc(t)}</option>`).join('');
      $a('acCats').innerHTML=A.CATS.map((c,ci)=>`<details class="acc-cat" ${ci===0?'open':''}><summary>${esc(c.t)}<small data-cnt="${ci}"></small></summary><div class="acc-items">${c.items.map((x,i)=>`<label><input type="checkbox" data-acc="${ci}-${i}">${esc(x)}</label>`).join('')}</div></details>`).join('')}
    const monitor=$a('acMon'),currentMonitor=monitor.value;monitor.innerHTML=[...new Set([...(window.DepartmentPersonnel?.admins?.length?window.DepartmentPersonnel.admins.map(p=>p.title+' / '+p.name):A.MONITORS),...(currentMonitor?[currentMonitor]:[]),'مسؤول رصد المساءلات'])].map(t=>`<option>${esc(t)}</option>`).join('');monitor.disabled=false;if([...monitor.options].some(o=>o.value===currentMonitor))monitor.value=currentMonitor;if(!$a('acDate').value)$a('acDate').value=A.riyadhISO();$a('acPhone').value='';paintHijri()}
  function paintHijri(){const d=$a('acDate').value;$a('acHijri').textContent=d?`· ${A.dayName(d)} ${A.hijri(d)}هـ`:''}
  function picked(){return [...$a('acCats').querySelectorAll('input[data-acc]:checked')].map(x=>{const[ci,i]=x.dataset.acc.split('-').map(Number);return A.CATS[ci].items[i]})}
  const absenceSelected=()=>!window.AccountabilityRecorder&&$a('acKind').value==='absence';
  function renderKind(){
    const absence=absenceSelected();
    ['acTimeField','acPhoneField','acCatsField','acOtherField'].forEach(id=>$a(id).hidden=absence);
    ['acAbsenceFields','acBlankAbsence'].forEach(id=>$a(id).hidden=!absence);
    $a('acDateLabel').textContent=absence?'تاريخ الغياب':'تاريخ المخالفة';
    $a('acMonLabel').textContent=absence?'الرئيس المباشر':'قام برصد المخالفة';
    $a('acDetailsLabel').textContent=absence?'ملاحظات طلب الإفادة (اختياري)':'تفاصيل / نص المساءلة يظهر في النموذج';
    $a('acDetails').maxLength=absence?240:600;
    if(absence)$a('acPreview').textContent='معاينة نموذج الغياب';
    else $a('acPreview').textContent='معاينة النموذج';
    $a('acPrev').hidden=true;
    if(!editId)$a('acSave').textContent=absence?'حفظ وإتاحة النموذج للمعلم':'حفظ وفتح واتساب للمنسوب';
  }
  function draft(){const d={teacher:$a('acT').value,teacherFull:$a('acFull').value.trim()||$a('acT').value,date:$a('acDate').value,replyDue:list.find(a=>a.id===editId)?.replyDue||'',time:$a('acTime').value,monitor:$a('acMon').value,items:picked(),other:$a('acOther').value.trim(),details:$a('acDetails').value.trim(),teacherPhone:A.normPhone($a('acTPhone').value),replyPhone:A.ADMIN_PHONE};
    if(!absenceSelected())return d;
    return {...d,kind:'absence',items:[ABSENCE_SUBJECT],other:'',time:'الدوام الدراسي',details:d.details.slice(0,240),absenceJob:$a('acAbsenceJob').value.trim(),absenceJobNumber:$a('acAbsenceJobNumber').value.trim(),absenceSpecialty:$a('acAbsenceSpecialty').value.trim()};
  }
  const phoneOf=t=>(state.phones&&state.phones[t])||'';
  function fillAbsenceJob(name){
    const person=window.DepartmentPersonnel?.admins.find(p=>p.name===name);
    $a('acAbsenceJob').value=person?person.title.slice(0,120):S.some(s=>s.teacher===name)?'معلم':'';
    $a('acAbsenceSpecialty').value=window.StaffSettings?.get(name).specialty||'';$a('acAbsenceJobNumber').value='';
  }
  $a('acKind').onchange=()=>{
    if(absenceSelected())fillAbsenceJob($a('acT').value);
    renderKind();
  };
  $a('acT').onchange=()=>{const t=$a('acT').value;$a('acFull').value=t?fullOf(t):'';$a('acTPhone').value=t?phoneOf(t):'';if(absenceSelected())fillAbsenceJob(t)};
  $a('acBlankAbsence').onclick=async()=>{
    const button=$a('acBlankAbsence');button.disabled=true;
    try{A.download(await A.pdfFile({kind:'absence'}))}catch(e){toast('تعذر تجهيز النموذج الفارغ')}finally{button.disabled=false}
  };
  document.addEventListener('accountability-contacts-ready',e=>{const selected=$a('acT').value,previous=e.detail?.previous||{};const refresh=!$a('acTPhone').value||$a('acTPhone').value===(previous[selected]||'');paintForm();if(refresh&&selected)$a('acTPhone').value=phoneOf(selected)});
  $a('acDate').oninput=paintHijri;
  $a('acCats').addEventListener('change',()=>A.CATS.forEach((c,ci)=>{const n=$a('acCats').querySelectorAll(`input[data-acc^="${ci}-"]:checked`).length;const el=$a('acCats').querySelector(`[data-cnt="${ci}"]`);if(el)el.textContent=n?`(${n})`:''}));
  async function loadPersonnel(d){
    if(!d.teacher||state.role!==-1||!window.StaffSettings)return;
    const {civilId,specialty,fullName}=await window.StaffSettings.load(d.teacher);
    if(!editId && fullName && (!$a('acFull').value.trim() || d.teacherFull===fullOf(d.teacher))) d.teacherFull=fullName;
    if(A.isAbsence(d)){
      d.absenceCivilId=civilId||'';
      d.absenceSpecialty=d.absenceSpecialty||specialty||'';
    }else{
      d.personnelCivilId=civilId||'';
      d.personnelSpecialty=specialty||'';
    }
  }
  function previewPaper(p,d){
    p.innerHTML=`<style>${A.CSS}</style>`+A.formHTML(d);
    p.hidden=false;
    const paper=p.querySelector('.accp');
    const fit=()=>{if(p.clientWidth)paper.style.zoom=String(Math.min(1,Math.max(.1,(p.clientWidth-22)/794)))};
    if(p.previewObserver)p.previewObserver.disconnect();
    p.previewObserver=new ResizeObserver(fit);p.previewObserver.observe(p);fit();
  }
  $a('acPreview').onclick=async()=>{
    const p=$a('acPrev'),button=$a('acPreview');if(!p.hidden){renderKind();return}
    const d=draft();button.disabled=true;
    try{await loadPersonnel(d);previewPaper(p,d);button.textContent='إخفاء المعاينة';p.scrollIntoView({behavior:'smooth',block:'nearest'})}
    catch(e){toast('تعذّر تحميل بيانات المنسوب للمعاينة')}finally{button.disabled=false}
  };
  const tPhone=a=>A.normPhone(a.teacherPhone||phoneOf(a.teacher));
  function teacherMsg(a,id){const ph=tPhone(a);return {phone:ph,text:[`السلام عليكم ورحمة الله، أ. ${a.teacher}`,'ثانوية الصحافة الأهلية – القسم الثانوي',`صدرت لكم ${A.isAbsence(a)?'مساءلة غياب':'مساءلة إدارية'} بتاريخ ${A.hijri(a.date)}هـ بخصوص:`,...A.subjectText(a).map(x=>'• '+x),'','نأمل الدخول إلى حسابكم في المنصة وكتابة الإفادة وإرسالها:',(A.isAbsence(a)?pdfLink:portal)(id,a.teacher)].join('\n')}}
  let editId=null;
  function resetForm(){$a('acAbsenceJob').value='';$a('acAbsenceSpecialty').value='';$a('acAbsenceJobNumber').value='';$a('acCats').querySelectorAll('input:checked').forEach(x=>x.checked=false);$a('acCats').dispatchEvent(new Event('change'));$a('acOther').value='';$a('acDetails').value='';renderKind()}
  function endEdit(){editId=null;$a('acKind').disabled=false;$a('acT').disabled=false;$a('acFull').disabled=false;$a('acEditBar').hidden=true;$a('acCancelEdit').hidden=true;$a('acSave').textContent='حفظ وفتح واتساب للمنسوب'}
  function startEdit(a){paintForm();resetForm();editId=a.id;$a('acKind').value=A.isAbsence(a)?'absence':'general';$a('acKind').disabled=true;$a('acAbsenceJob').value=a.absenceJob||'';$a('acAbsenceSpecialty').value=a.absenceSpecialty||'';$a('acAbsenceJobNumber').value=a.absenceJobNumber||'';renderKind();const sel=$a('acT');sel.disabled=$a('acFull').disabled=A.isAbsence(a)&&!!a.reply;if(![...sel.options].some(o=>o.value===a.teacher))sel.add(new Option(a.teacher,a.teacher));sel.value=a.teacher;$a('acFull').value=a.teacherFull||a.teacher;$a('acTPhone').value=a.teacherPhone||phoneOf(a.teacher);$a('acDate').value=a.date||'';$a('acTime').value=a.time||A.TIMES[0];if(a.monitor){if(![...$a('acMon').options].some(o=>o.value===a.monitor))$a('acMon').add(new Option(a.monitor,a.monitor));$a('acMon').value=a.monitor;}
    const extra=[];(a.items||[]).forEach(x=>{let hit=null;A.CATS.forEach((c,ci)=>c.items.forEach((y,i)=>{if(!hit&&y===x)hit=ci+'-'+i}));if(hit){const cb=$a('acCats').querySelector(`input[data-acc="${hit}"]`);cb.checked=true;cb.closest('details').open=true}else extra.push(x)});$a('acCats').dispatchEvent(new Event('change'));
    $a('acOther').value=[...(A.isAbsence(a)?[]:extra),a.other||''].filter(Boolean).join(' – ');$a('acDetails').value=a.details||'';paintHijri();
    $a('acEditBar').textContent=`تعديل مساءلة ${a.teacher} — ${A.hijri(a.date)}هـ`+(a.status&&a.status!=='sent'?' (تنبيه: المعلم ردّ عليها، والتعديل لا يغيّر رده)':'');$a('acEditBar').hidden=false;$a('acCancelEdit').hidden=false;$a('acSave').textContent='حفظ التعديل';$a('acMsg').textContent='';setTab('new');$a('acNew').scrollTop=0}
  $a('acCancelEdit').onclick=()=>{endEdit();resetForm();$a('acMsg').textContent=''};
  const moveStatus = () => {
    const status = $a('acMsg');
    if ($a('acLog').hidden) $a('acSave').after?.(status);
    else $a('acStatusFooter')?.append(status);
  };
  $a('acSave').onclick=async()=>{if(!canCreate())return;if(window.AccountabilityRecorder&&editId)return;const d=draft();const msg=$a('acMsg');
    if(!d.teacher){msg.textContent='اختر المنسوب أولاً.';return}if(!d.items.length&&!d.other&&!d.details){msg.textContent='اكتب سبب المساءلة: اختر مخالفة أو اكتب مخالفة أخرى أو التفاصيل.';return}if(!d.date){msg.textContent=A.isAbsence(d)?'حدد تاريخ الغياب.':'حدد تاريخ المخالفة.';return}
    if(editId&&list.find(a=>a.id===editId)?.archivedAt){msg.textContent='المساءلة مؤرشفة ولا يمكن تعديلها.';return}
    if(editId){const recordId=editId;$a('acSave').disabled=true;msg.textContent='جارٍ حفظ التعديل…';try{await loadPersonnel(d);const {replyPhone,...upd}=d;await fs().collection(A.COL).doc(recordId).update({...upd,editedAt:firebase.firestore.FieldValue.serverTimestamp(),editedBy:(firebase.auth().currentUser||{}).uid||''});endEdit();resetForm();msg.textContent='تم حفظ التعديل.';toast('تم حفظ التعديل');setTab('log')}catch(e){console.error(e);msg.textContent='تعذّر حفظ التعديل، حاول مرة أخرى.'}finally{$a('acSave').disabled=false}return}
    // نفتح نافذة الواتساب فورًا (قبل انتظار الحفظ) حتى لا يحجبها المتصفح
    const absence=A.isAbsence(d),ph=tPhone(d);const win=ph?window.open('about:blank','_blank'):null;
    $a('acSave').disabled=true;msg.textContent='جارٍ الحفظ…';
    try{await loadPersonnel(d);const ref=fs().collection(A.COL).doc();await ref.set({...d,status:'sent',createdAt:firebase.firestore.FieldValue.serverTimestamp(),createdBy:state.uid||(firebase.auth().currentUser||{}).uid||''});
      if(win){const m=teacherMsg(d,ref.id);win.location.href=A.waUrl(m.phone,m.text)}
      msg.textContent=absence?(win?'ظهر نموذج مساءلة الغياب في حساب المعلم، وفُتح واتساب لإرسال رابط النسخة والرد.':'ظهر نموذج مساءلة الغياب في حساب المعلم للرد.'):ph?'تم حفظ المساءلة وفتح الواتساب للمعلم.':'تم حفظ المساءلة. لا يوجد رقم جوال لهذا المعلم — اكتبه في خانة «جوال المعلم» في المرة القادمة أو أضفه من «تقارير المعلمين».';
      toast('تم حفظ المساءلة');resetForm();if(A.isAbsence(d)){$a('acT').value='';$a('acT').onchange()}setTab('log')}
    catch(e){if(win)win.close();console.error(e);const em=e&&e.code==='permission-denied'?'لم تُحفظ المساءلة: قواعد الأمان الجديدة غير منشورة في Firebase بعد.\nمن الإعدادات ← القواعد انسخ القواعد، ثم الصقها في Firebase Console ← Firestore ← Rules واضغط Publish.':'تعذّر الحفظ، حاول مرة أخرى.';msg.textContent=em;(typeof UIKit!=='undefined'?UIKit:{alert:async m=>alert(m)}).alert(em)}
    finally{$a('acSave').disabled=false}};

  // ---------- log ----------
  const overdue=a=>A.statusFor(a)==='sent'&&a.replyDue&&a.replyDue<A.riyadhISO();
  const when=a=>a.createdAt&&a.createdAt.toDate?a.createdAt.toDate().getTime():0;
  function recordActions(a){
    if(state.role!==-1||a.archivedAt)return '';
    if(A.statusFor(a)==='deleted')return '<button type="button" class="btn ghost" data-acc-restore>استرجاع</button>';
    return '<button type="button" class="btn ghost" data-acc-edit>تعديل</button><button type="button" class="btn ghost" data-acc-del style="color:var(--bad)">حذف</button>';
  }
  function card(a){const st=A.statusFor(a);const absence=A.isAbsence(a);const ph=tPhone(a);const act=+a.action||0;
    return `<article class="acc-card" data-id="${esc(a.id)}"><div class="top"><h4>${esc(a.teacher)} · ${esc(a.id)}</h4><span class="acc-st ${esc(st)}">${a.archivedAt?'مغلقة ومؤرشفة':esc(A.STATUS[st]||st)}</span></div>
     <div class="muted">${esc(A.dayName(a.date))} ${esc(A.hijri(a.date))}هـ · ${esc(a.time||'')} · رصدها: ${esc(a.monitor||'—')} · جوال المعلم: <span dir="ltr">${ph?'+'+esc(ph):'غير مسجّل'}</span></div>
     <ol class="acc-timeline"><li>إنشاء المساءلة: ${esc(A.isoOf(a.createdAt)||a.date||'—')} · ${esc(a.createdBy||a.monitor||'—')}</li><li>${A.managerReply(a)?'إفادة المدير':'الرد'}: ${esc(A.isoOf(a.replyAt)||(a.reply?'رد محفوظ · التاريخ غير مسجل':'بانتظار الرد'))} · ${esc(a.replyUid||a.teacher)}</li><li>قرار الإدارة: ${esc(A.isoOf(a.decidedAt)||(a.status==='decided'?'قرار محفوظ · التاريخ غير مسجل':'بانتظار القرار'))} · ${esc(a.decidedBy||'—')}</li><li>الإغلاق: ${esc(A.isoOf(a.archivedAt)||'لم تغلق بعد')} · ${esc(a.archivedBy||'—')}</li></ol>
     ${!absence&&a.replyDue?`<div>آخر موعد للرد: ${esc(a.replyDue)} ${overdue(a)?'· متأخرة':''}</div>`:''}
     ${a.archivedAt?`<div class="acc-reply"><b>القرار النهائي:</b> ${esc(a.decision||'—')}<br>${esc(A.actionsFor(a)[(+a.action||0)-1]||'')} ${esc(a.amount||'')} ${esc(a.penalty||'')}</div>`:''}
     <div>${A.subjectText(a).map(x=>esc(x)).join('<br>')}</div>
     ${a.reply?`<div><b style="font-size:13px">${A.managerReply(a)?'إفادة مدير المدرسة':'رد المعلم'} (${esc(A.hijri(A.isoOf(a.replyAt)))}هـ):</b><div class="acc-reply">${esc(A.replyText(a))}</div>${A.replySigner(a)?'<div>التوقيع الإلكتروني: <b>'+esc(A.replySigner(a))+'</b></div>':''}${A.teacherSignatureHTML(a)}</div>`:''}
     ${a.managerResponse?`<div><b>رد مدير المدرسة</b><div class="acc-reply">${esc(a.managerResponse)}</div><div>${a.managerSignatureMode==='delegate'?'التوقيع بالنيابة عن المدير':'توقيع المدير'}: <b>${esc(a.managerSignedBy)}</b></div>${A.managerSignatureHTML(a)}</div>`:''}
     ${absence&&a.status===A.MANAGER_PENDING&&!a.reply&&!a.archivedAt?'<div class="acc-acts"><button class="btn" data-acc-release>إتاحة المساءلة للمعلم للرد</button></div>':''}
     ${A.waitingManager(a)?`<div class="acc-dec"><b>إجراء مدير المدرسة</b><div class="acc-radios">${A.MANAGER_ABSENCE_ACTIONS.map((text,index)=>`<label><input type="radio" name="manager-action-${esc(a.id)}" data-manager-action value="${index+1}">${esc(text)}</label>`).join('')}</div><label class="field" data-manager-other-field hidden>أخرى<textarea class="acc-in" data-manager-reply maxlength="240" placeholder="اكتب الإجراء الآخر"></textarea></label>
       <fieldset><legend>صفة التوقيع</legend><label><input type="radio" name="manager-sign-mode-${esc(a.id)}" data-manager-sign-mode value="manager"> توقيع المدير</label><label><input type="radio" name="manager-sign-mode-${esc(a.id)}" data-manager-sign-mode value="delegate"> أوقّع بالنيابة عن المدير</label></fieldset>
       <label class="field" data-manager-delegate-field hidden>اسم الموقّع بالنيابة<input data-manager-delegate-name maxlength="150"></label>
       <label class="field">صورة التوقيع<input type="file" data-manager-sign-file accept="image/png,image/jpeg,image/webp" disabled></label><p data-manager-sign-message role="status">اختر صفة التوقيع أولًا ثم ارفع الصورة.</p><img data-manager-sign-preview hidden alt="معاينة صورة التوقيع" style="max-width:220px;max-height:80px;object-fit:contain">
       <label><input type="checkbox" data-manager-sign> أعتمد الصورة المرفوعة للتوقيع بالصفة المحددة</label>
       <div class="acc-acts"><button class="btn" data-acc-manager-reply>حفظ الإفادة والتوقيع</button></div></div>`:''}
     ${['replied','decided'].includes(st)&&!a.archivedAt?`<div class="acc-dec"><label class="field"><span style="font-size:13px;font-weight:600">قرار المسؤول المباشر</span><textarea class="acc-in" data-dec maxlength="${A.isAbsence(a)?240:600}">${esc(a.decision||'')}</textarea></label>
       <div class="acc-radios">${A.actionsFor(a).map((t,i)=>`<label><input type="radio" name="act-${esc(a.id)}" value="${i+1}" ${act===i+1?'checked':''}>${i+1}- ${esc(t)}</label>`).join('')}</div>
       ${A.isAbsence(a)?'':`<div class="acc-grid"><input class="acc-in" data-amount placeholder="مبلغ الحسم (للبند 4)" value="${esc(a.amount||'')}"><input class="acc-in" data-penalty placeholder="مع عقوبة (للبند 4)" value="${esc(a.penalty||'')}"></div>
       <label class="field">قرار المشرف العام (إن وجد)<textarea class="acc-in" data-general maxlength="600">${esc(a.generalDecision||'')}</textarea></label>`}<div class="acc-acts"><button class="btn" data-acc-dec>إرسال</button></div></div>`:''}
     <div class="acc-acts">${A.attachmentButton(a)}${st==='decided'&&!a.archivedAt?'<button class="btn" data-acc-archive>إغلاق المساءلة وأرشفتها</button>':''}${a.archivedAt?`<span>أغلقت: ${esc(A.isoOf(a.archivedAt))} · بواسطة ${esc(a.archivedBy||'—')}</span><button class="btn" data-acc-pdfview>عرض PDF النهائي</button>`:''}${ph?`<button class="btn ghost" data-acc-wa>واتساب للمعلم (رابط الرد)</button>`:'<span class="muted">لا يوجد رقم جوال للمعلم</span>'}<button class="btn ghost" data-acc-pdfwa>إرسال النموذج PDF واتساب</button><button class="btn ghost" data-acc-pdf>تحميل PDF</button><button class="btn ghost" data-acc-view>معاينة</button>${recordActions(a)}</div>
     <div class="acc-prev" data-prev hidden></div></article>`}
  function paintList(){
    window.ActionReminders?.set('manager-accountability',state.role===-1?list.filter(a=>a.status!=='deleted'&&!a.archivedAt&&(A.waitingManager(a)||a.status==='replied'||a.status==='decided'||a.status===A.MANAGER_PENDING)).map(a=>({label:(A.waitingManager(a)?'إفادة المدير وتوقيعه':a.status==='decided'?'إغلاق المساءلة وأرشفتها':a.status===A.MANAGER_PENDING?'إتاحة المساءلة للرد':'قرار على رد المساءلة')+' · '+a.teacher+' · '+(a.date||''),open:()=>{openAcc();setTab('log');$a('acSelected').innerHTML=card(a);$a('acSelected').scrollIntoView({behavior:'smooth',block:'start'});}})):[]);

    const q=$a('acSearch').value.trim().toLocaleLowerCase('ar'),f=$a('acFilter').value,from=$a('acFrom').value,to=$a('acTo').value,type=$a('acType').value;
    const live=list.filter(a=>a.status!=='deleted');
    $a('acStats').innerHTML=[['إجمالي المساءلات',live.length,'all'],['بانتظار رد المعلم',live.filter(a=>A.statusFor(a)==='sent').length,'sent'],['بانتظار إفادة المدير',live.filter(a=>A.statusFor(a)===A.MANAGER_PENDING).length,A.MANAGER_PENDING],['بانتظار القرار',live.filter(a=>A.statusFor(a)==='replied').length,'replied'],['مغلقة ومؤرشفة',live.filter(a=>a.archivedAt).length,'archived']].map(([t,n,key])=>`<button type="button" class="acc-card" data-stat="${key}" aria-pressed="${String(key==='all'?f===''&&scope==='all':f===key)}" style="text-align:right;cursor:pointer;font:inherit;color:inherit"><b>${esc(t)}</b><strong>${n}</strong></button>`).join('');
    $a('acActive').setAttribute('aria-pressed',String(scope==='active'));$a('acArchive').setAttribute('aria-pressed',String(scope==='archive'));
    const types=[...new Set(live.flatMap(a=>a.items||[]))];$a('acType').innerHTML='<option value="">كل المخالفات</option>'+types.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('');$a('acType').value=type;
    const rows=list.filter(a=>f==='deleted'?a.status==='deleted':a.status!=='deleted'&&(f==='archived'?!!a.archivedAt:(scope==='all'?true:scope==='archive'?!!a.archivedAt:!a.archivedAt))&&(!f||f==='archived'||A.statusFor(a)===f)).filter(a=>(!q||[a.teacher,a.teacherFull,a.id,...A.subjectText(a)].join(' ').toLocaleLowerCase('ar').includes(q))&&(!from||a.date>=from)&&(!to||a.date<=to)&&(!type||(a.items||[]).includes(type))).sort((a,b)=>Number(!!overdue(b))-Number(!!overdue(a))||(b.date||'').localeCompare(a.date||'')||when(b)-when(a));
    $a('acCount').textContent=`(${live.length})`;
    $a('acList').innerHTML=`<p class="muted">${rows.length} مساءلة · المتأخرة أولًا ثم الأحدث</p><div style="overflow:auto"><table style="width:100%;border-collapse:collapse;text-align:right"><thead><tr><th>الرقم</th><th>المعلم</th><th>الموضوع</th><th>تاريخ الواقعة</th><th>تاريخ الإغلاق</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>${rows.map(a=>`<tr data-id="${esc(a.id)}"><td>${esc(a.id)}</td><td>${esc(a.teacher)}</td><td>${esc(A.subjectText(a).join('، '))}</td><td>${esc(a.date||'—')}</td><td>${esc(A.isoOf(a.archivedAt)||'—')}</td><td><span class="acc-st ${esc(A.statusFor(a))}">${a.archivedAt?'مغلقة ومؤرشفة':esc(A.STATUS[A.statusFor(a)])}${overdue(a)?' · متأخرة':''}</span></td><td><button class="btn ghost" data-open-record="${esc(a.id)}">فتح التفاصيل</button>${recordActions(a)}</td></tr>`).join('')}</tbody></table></div>${rows.length?'':'<p>لا توجد مساءلات مطابقة.</p>'}<div id="acSelected"></div>`;

    const answered=showAfterReply&&rows.find(a=>a.id===showAfterReply&&a.managerResponse);
    if(answered){showAfterReply=null;$a('acSelected').innerHTML=card(answered)}
  }
  ['acSearch','acFrom','acTo'].forEach(id=>$a(id).oninput=paintList);['acFilter','acType'].forEach(id=>$a(id).onchange=paintList);
  $a('acStats').addEventListener('click',e=>{const b=e.target.closest('[data-stat]');if(!b)return;const key=b.dataset.stat;scope=key==='all'?'all':key==='archived'?'archive':'active';$a('acFilter').value=key==='all'?'':key;$a('acSearch').value='';$a('acFrom').value='';$a('acTo').value='';$a('acType').value='';paintList()});
  $a('acActive').onclick=()=>{scope='active';$a('acFilter').value='';paintList()};$a('acArchive').onclick=()=>{scope='archive';$a('acFilter').value='';paintList()};
  function listen(){if(window.AccountabilityRecorder||stop)return;stop=fs().collection(A.COL).onSnapshot(snap=>{list=snap.docs.map(d=>({id:d.id,...d.data(),updatedKey:String((d.data().replyAt&&d.data().replyAt.seconds)||'')+(d.data().decidedAt&&d.data().decidedAt.seconds||'')}));paintList()},e=>{stop=null;$a('acMsg').textContent=e&&e.code==='permission-denied'?'لا توجد صلاحية لقراءة المساءلات — انشر قواعد الأمان المحدّثة في Firebase.':'تعذّر تحميل المساءلات.'})}
  $a('acList').addEventListener('change',async event=>{
    const input=event.target;
    if(!input.matches('[data-manager-sign-mode],[data-manager-sign-file]'))return;
    const card=input.closest('[data-id]'),fileInput=card.querySelector('[data-manager-sign-file]'),preview=card.querySelector('[data-manager-sign-preview]'),message=card.querySelector('[data-manager-sign-message]');
    const mode=card.querySelector('[data-manager-sign-mode]:checked')?.value;
    preview.hidden=true;preview.removeAttribute('src');card.querySelector('[data-manager-sign]').checked=false;
    if(input.matches('[data-manager-sign-mode]')){
      fileInput.value='';fileInput.disabled=false;
      card.querySelector('[data-manager-delegate-field]').hidden=mode!=='delegate';
      message.textContent='ارفع صورة التوقيع للصفة المحددة.';return;
    }
    const file=fileInput.files[0];
    if(!file)return;
    if(!mode||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024){message.textContent='اختر صورة PNG أو JPG أو WebP حتى 5 ميجابايت.';fileInput.value='';return}
    fileInput.dataset.loading='true';message.textContent='جارٍ تجهيز صورة التوقيع…';
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();image.src=url;await image.decode();
      if(fileInput.files[0]!==file||card.querySelector('[data-manager-sign-mode]:checked')?.value!==mode)return;
      const canvas=document.createElement('canvas'),ratio=Math.min(1,1600/image.naturalWidth,800/image.naturalHeight);
      canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      const signature=window.AssignmentSigning.normalizeSignature(canvas);
      preview.src=signature;preview.hidden=false;message.textContent='راجع صورة التوقيع ثم اعتمدها.';
    }catch(error){message.textContent=error.message||'تعذر تجهيز صورة التوقيع.';fileInput.value=''}
    finally{URL.revokeObjectURL(url);fileInput.dataset.loading='false'}
  });
  $a('acList').addEventListener('change',event=>{
    if(!event.target.matches('[data-manager-action]'))return;
    const card=event.target.closest('[data-id]'),field=card.querySelector('[data-manager-other-field]');
    field.hidden=event.target.value!=='6';
    if(!field.hidden)field.querySelector('textarea').focus();
  });
  $a('acList').addEventListener('click',async e=>{if(window.AccountabilityRecorder||state.role!==-1)return;const b=e.target.closest('button');if(!b)return;if(b.dataset.openRecord){const record=list.find(a=>a.id===b.dataset.openRecord);if(record){$a('acSelected').innerHTML=card(record);$a('acSelected').scrollIntoView({behavior:'smooth',block:'start'})}return}const el=b.closest('[data-id]');const a=list.find(x=>x.id===el?.dataset.id);if(!a)return;
    if(b.hasAttribute('data-acc-archive')){
      if(!await (typeof UIKit!=='undefined'?UIKit:{confirm:async m=>confirm(m)}).confirm('إغلاق المساءلة وحفظ نسخة PDF نهائية؟ لن يمكن تعديل النسخة المغلقة.'))return;
      b.disabled=true;
      try{const ref=fs().collection(A.COL).doc(a.id),fresh=await ref.get(),current={id:a.id,...fresh.data()};if(current.archivedAt||current.status!=='decided')throw Error('state-changed');
        const archive=await A.archiveData({...current,archiveActor:(firebase.auth().currentUser||{}).uid||''});
        await fs().runTransaction(async tx=>{const snap=await tx.get(ref);const latest=snap.data();if(latest.archivedAt||!A.sameRecord(latest,fresh.data()))throw Error('state-changed');tx.update(ref,{...archive,archivedAt:firebase.firestore.FieldValue.serverTimestamp(),archivedBy:(firebase.auth().currentUser||{}).uid||''})});toast('تم إغلاق المساءلة وحفظ PDF النهائي');
      }catch(err){console.error(err);toast(err.message==='archive-too-large'?'ملف PDF كبير؛ لم تغلق المساءلة.':err.message==='state-changed'?'تغيرت المساءلة أثناء الأرشفة أو سبق إغلاقها؛ افتحها من السجل وحاول مجددًا.':err.code==='permission-denied'?'رفضت قاعدة البيانات حفظ الأرشيف؛ تحقق من صلاحيات المدير وقواعد الحماية.':'تعذرت الأرشفة ('+(err.code||err.message||'unknown')+')؛ لم تُغلق المساءلة.')}finally{b.disabled=false}
    }
    else if(b.hasAttribute('data-acc-pdfview')){try{await A.viewPdf(a)}catch(err){toast('تعذر عرض PDF')}}
    else if(a.archivedAt&&(b.hasAttribute('data-acc-edit')||b.hasAttribute('data-acc-dec')||b.hasAttribute('data-acc-del'))){toast('المساءلة مغلقة ومحفوظة');return}
    else if(b.hasAttribute('data-acc-release')){
      b.disabled=true;
      try{
        const db=fs(),ref=db.collection(A.COL).doc(a.id);
        await db.runTransaction(async tx=>{
          const current=(await tx.get(ref)).data();
          if(!current||!A.isAbsence(current)||current.status!==A.MANAGER_PENDING||current.reply||current.archivedAt)throw Error('state-changed');
          tx.update(ref,{status:'sent'});
        });
        toast('أصبحت المساءلة متاحة للرد في حساب المعلم.');
      }catch(err){toast('تعذرت إتاحة المساءلة. أعد فتح السجل وحاول مرة أخرى.')}finally{b.disabled=false}
    }
    else if(b.hasAttribute('data-acc-manager-reply')){
      if(state.role!==-1||!A.waitingManager(a))return;
      const user=firebase.auth().currentUser,choice=Number(el.querySelector('[data-manager-action]:checked')?.value),other=el.querySelector('[data-manager-reply]').value.trim();
      if(!user||!Number.isInteger(choice)||choice<1||choice>A.MANAGER_ABSENCE_ACTIONS.length){toast('اختر إجراء مدير المدرسة.');return}
      if(choice===6&&(other.length<3||other.length>240)){toast('اكتب الإجراء الآخر من 3 إلى 240 حرفًا.');return}
      const reply=choice===6?other:A.MANAGER_ABSENCE_ACTIONS[choice-1];
      const signMode=el.querySelector('[data-manager-sign-mode]:checked')?.value;
      const delegatedName=el.querySelector('[data-manager-delegate-name]').value.trim();
      const signatureImage=el.querySelector('[data-manager-sign-preview]').getAttribute('src')||'';
      if(!['manager','delegate'].includes(signMode)){toast('اختر توقيع المدير أو التوقيع بالنيابة عنه.');return}
      if(signMode==='delegate'&&delegatedName.length<3){toast('اكتب اسم الموقّع بالنيابة عن المدير.');return}
      if(el.querySelector('[data-manager-sign-file]').dataset.loading==='true'||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(signatureImage)||signatureImage.length>95000){toast('ارفع صورة توقيع واضحة وانتظر ظهور المعاينة.');return}
      if(!el.querySelector('[data-manager-sign]').checked){toast('اعتمد صورة التوقيع بالصفة المحددة.');return}
      b.disabled=true;showAfterReply=a.id;
      if($a('acFilter').value===A.MANAGER_PENDING)$a('acFilter').value='';
      try{
        const db=fs(),ref=db.collection(A.COL).doc(a.id);
        await db.runTransaction(async tx=>{
          const current=(await tx.get(ref)).data();
          if(!current||!A.waitingManager(current))throw Error('state-changed');
          tx.update(ref,{managerResponse:reply,managerAction:choice,managerOther:choice===6?other:'',managerSignedBy:signMode==='delegate'?delegatedName:A.PRINCIPAL,managerSignatureImage:signatureImage,managerSignatureMode:signMode,managerSignedUid:user.uid,managerSignedAt:firebase.firestore.FieldValue.serverTimestamp()});
        });
        toast('تم حفظ الإفادة وتوقيع المدير. يمكنك الآن تسجيل القرار.');
      }catch(e){showAfterReply=null;toast(e.message==='state-changed'?'تغيّرت حالة المساءلة. أعد فتحها من السجل.':'تعذّر حفظ الإفادة والتوقيع.')}
      finally{b.disabled=false}
    }
    else if(b.hasAttribute('data-acc-wa')){const m=teacherMsg(a,a.id);window.open(A.waUrl(m.phone,m.text),'_blank','noopener')}
    else if(b.hasAttribute('data-acc-pdf')){b.disabled=true;try{A.download(await A.pdfFile(a))}catch(err){toast('تعذّر إنشاء PDF')}finally{b.disabled=false}}
    else if(b.hasAttribute('data-acc-pdfwa')){const ph=tPhone(a);
      // يُرسل للمعلم على رقمه رابطًا يفتح حسابه ويحمّل نموذج المساءلة PDF مباشرة (واتساب لا يسمح للمواقع بإرفاق ملف تلقائيًا)
      if(ph){const text=[`السلام عليكم ورحمة الله، أ. ${a.teacher}`,`نموذج المساءلة بتاريخ ${A.hijri(a.date)}هـ${a.status==='decided'?' متضمنًا القرار والإجراء المتخذ':''}.`,'لتحميل النموذج PDF افتح الرابط وسجّل الدخول:',pdfLink(a.id,a.teacher)].join('\n');window.open(A.waUrl(ph,text),'_blank','noopener')}
      else{toast('لا يوجد رقم جوال لهذا المعلم — أضفه من «تعديل» أو «تقارير المعلمين».')}}
    else if(b.hasAttribute('data-acc-edit')){startEdit(a)}
    else if(b.hasAttribute('data-acc-del')){if(!await (typeof UIKit!=='undefined'?UIKit:{confirm:async m=>confirm(m)}).confirm(`حذف مساءلة ${a.teacher} بتاريخ ${A.hijri(a.date)}هـ؟\nستختفي من السجل ومن حساب المعلم، ويمكن استرجاعها من «المحذوفة».`))return;b.disabled=true;try{await fs().collection(A.COL).doc(a.id).update({prevStatus:a.status||'sent',status:'deleted',deletedAt:firebase.firestore.FieldValue.serverTimestamp(),deletedBy:(firebase.auth().currentUser||{}).uid||''});if(editId===a.id){endEdit();resetForm()}toast('تم حذف المساءلة')}catch(err){b.disabled=false;toast('تعذّر الحذف')}}
    else if(b.hasAttribute('data-acc-restore')){b.disabled=true;try{await fs().collection(A.COL).doc(a.id).update({status:A.statusFor({...a,status:a.prevStatus||'sent'})});toast('تم استرجاع المساءلة')}catch(err){b.disabled=false;toast('تعذّر الاسترجاع')}}
    else if(b.hasAttribute('data-acc-view')){const p=el.querySelector('[data-prev]');if(!p.hidden){p.hidden=true;return}previewPaper(p,a)}
    else if(b.hasAttribute('data-acc-dec')){if(A.waitingManager(a))return;const dec=el.querySelector('[data-dec]').value.trim();const r=el.querySelector('input[type=radio]:checked');if(!dec&&!r){toast('اكتب القرار أو اختر الإجراء');return}
      b.disabled=true;try{await fs().collection(A.COL).doc(a.id).update({decision:dec,generalDecision:el.querySelector('[data-general]')?.value.trim()||'',action:r?+r.value:0,amount:el.querySelector('[data-amount]')?.value.trim()||'',penalty:el.querySelector('[data-penalty]')?.value.trim()||'',status:'decided',decidedAt:firebase.firestore.FieldValue.serverTimestamp(),decidedBy:(firebase.auth().currentUser||{}).uid||''});toast('تم إرسال القرار')}catch(err){toast('تعذّر إرسال القرار')}finally{b.disabled=false}}});

  // ---------- drawer ----------
  function setTab(t){if(window.AccountabilityRecorder)t='new';tab=t;document.querySelectorAll('[data-acctab]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.acctab===t)));$a('acNew').hidden=t!=='new';$a('acLog').hidden=t!=='log';moveStatus();if(t==='log')paintList()}
  document.querySelectorAll('[data-acctab]').forEach(x=>x.onclick=()=>setTab(x.dataset.acctab));
  function openAcc(){if(!canCreate())return;paintForm();setTab(standalone?'new':'log');listen();$a('acMsg').textContent='';$a('acScrim').hidden=false;$a('acDrawer').hidden=false;$a('acClose').focus({preventScroll:true})}
  function closeAcc(){$a('acScrim').hidden=true;$a('acDrawer').hidden=true}
  if(standalone){$a('acTitle').textContent='مساءلة جديدة';document.querySelector('[data-acctab="new"]').parentElement.hidden=!!window.AccountabilityRecorder;$a('acDrawer').querySelector('.drawer-head p').textContent='أنشئ مساءلة جديدة هنا. تُحفظ تلقائيًا في سجل حساب مدير المدرسة لمتابعة الرد والقرار والأرشفة.';$a('acDrawer').setAttribute('role','main');$a('acDrawer').removeAttribute('aria-modal');$a('acClose').textContent='العودة للمنصة'}
  btn.onclick=()=>openAcc();$a('acClose').onclick=()=>{if(standalone){const url=new URL(location.href);url.searchParams.delete('view');location.href=url.href}else closeAcc()};$a('acScrim').onclick=closeAcc;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!standalone)closeAcc()});
  // إظهار الزر للمدير فقط + إيقاف الاستماع عند تغيّر الحساب
  setInterval(()=>{let signed=false;try{signed=!!(firebase.apps.length&&firebase.auth().currentUser)}catch(e){}const show=canCreate()&&signed;if(standalone&&show&&$a('acDrawer').hidden)openAcc();if(btn.hidden===show)btn.hidden=!show;if(show&&!stop)listen();if(!show){window.ActionReminders?.set('manager-accountability',[]);if(stop){stop();stop=null}list=[];closeAcc()}},800);
})();
