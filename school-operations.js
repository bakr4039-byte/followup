/* Authenticated onsite timetable and original supervision documents. Student rosters are manager-only. */
(function(root){'use strict';
const DAYS=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],PERIODS=['الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة'],CHUNK=400*1024;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function validate(b){if(b?.version!==1||!Array.isArray(b.classes)||!b.classes.length||b.classes.length>100||!Array.isArray(b.lessons)||b.lessons.length>5000)throw Error('حزمة الجدول غير صالحة');const ids=new Set();for(const c of b.classes){if(!/^g[123]-s\d{1,2}$/.test(c.id)||ids.has(c.id)||!c.label||![1,2,3].includes(c.grade)||!Number.isInteger(c.section)||c.section<1)throw Error('بيانات الفصول غير صالحة');ids.add(c.id)}const cells=new Set();for(const l of b.lessons){const key=[l.classId,l.day,l.period].join('/');if(!ids.has(l.classId)||!Number.isInteger(l.day)||l.day<0||l.day>4||!Number.isInteger(l.period)||l.period<1||l.period>7||!l.teacher||!l.subject||!l.scheduleName||cells.has(key))throw Error('خلية جدول مكررة أو غير صالحة');cells.add(key)}if(!Array.isArray(b.files)||b.files.length!==2||new Set(b.files.map(f=>f.key)).size!==2||!b.files.every(f=>['schedule','duty'].includes(f.key)&&f.pages===5&&/^[a-f0-9]{64}$/.test(f.hash)&&f.size>0&&f.size<=10*1024*1024))throw Error('ملفات الجدول غير صالحة');return b}
function scheduleChanges(previous,next){
  const key=row=>[row.classId,row.day,row.period].join('/');
  const before=new Map((previous?.lessons||[]).map(row=>[key(row),row]));
  const after=new Map(next.lessons.map(row=>[key(row),row]));
  return [...new Set([...before.keys(),...after.keys()])].flatMap(id=>{
    const old=before.get(id),current=after.get(id);
    if(old&&current&&old.subject===current.subject&&old.scheduleName===current.scheduleName&&old.teacher===current.teacher)return [];
    return [{old,current}];
  });
}
function schedulePreview(previous,next){
  const rows=scheduleChanges(previous,next);
  const classes=new Map([...(previous?.classes||[]),...next.classes].map(c=>[c.id,classLabel(c)]));
  const label=row=>row?esc(row.subject+' · '+row.scheduleName):'—';
  return '<details open><summary>'+rows.length+' حصة ستتغير</summary>'+
    '<p>تحديث الملف لا يرسل إشعارات فردية. تنبيهات حصص الانتظار تُرسل عند اعتماد إسنادها.</p>'+
    (rows.length?'<div class="so-scroll" style="max-height:24rem"><table><thead><tr><th>اليوم والحصة</th><th>الفصل</th><th>السابق</th><th>الجديد</th></tr></thead><tbody>'+
    rows.map(({old,current})=>{const row=current||old;return '<tr><td>'+esc(DAYS[row.day]+' · '+PERIODS[row.period-1])+'</td><td>'+esc(classes.get(row.classId)||row.classId)+'</td><td>'+label(old)+'</td><td>'+label(current)+'</td></tr>';}).join('')+
    '</tbody></table></div>':'<p>لا توجد تغييرات في إسناد الحصص.</p>')+'</details>';
}
function selectLessons(data,{classId='',teacher='',day=''}={}){return (data?.lessons||[]).filter(l=>(!classId||l.classId===classId)&&(!teacher||l.scheduleName===teacher)&&(day===''||l.day===Number(day))).sort((a,b)=>a.day-b.day||a.period-b.period||a.classId.localeCompare(b.classId))}
function weekTable(data,rows,filters={}){const days=filters.day===''||filters.day==null?[0,1,2,3,4]:[Number(filters.day)];return '<table class="so-week"><thead><tr><th>اليوم</th>'+PERIODS.map(p=>'<th>'+p+'</th>').join('')+'</tr></thead><tbody>'+days.map(day=>'<tr><th>'+DAYS[day]+'</th>'+PERIODS.map((_,i)=>{const cells=rows.filter(l=>l.day===day&&l.period===i+1);return '<td>'+cells.map(l=>'<b>'+esc(l.subject)+'</b><br><small>'+esc(filters.teacher?(data.classes.find(c=>c.id===l.classId)?.label||l.classId):l.scheduleName)+'</small>').join('<hr>')+(cells.length?'':'—')+'</td>'}).join('')+'</tr>').join('')+'</tbody></table>'}
function phoneLink(phone,name,topic){let n=String(phone||'').replace(/[\s()+-]/g,'');if(/^05\d{8}$/.test(n))n='966'+n.slice(1);if(!/^9665\d{8}$/.test(n))return null;return 'https://wa.me/'+n+'?text='+encodeURIComponent('السلام عليكم أستاذ/ '+name+'\nيرجى الاطلاع على '+topic+' من حسابكم في منصة ثانوية الصحافة.\nhttps://bakr4039-byte.github.io/followup/login.html\nشاكرين تعاونكم.')}
function mergeClasses(current,incoming){const merged={...current};for(const c of incoming)if(!merged[c.id])merged[c.id]={...c,active:true};return merged}
const studentKey=name=>String(name??'').normalize('NFKC').trim().replace(/\s+/g,' ');
function groupStudentNames(rows){
  const groups=new Map(),invalid=[];
  rows.forEach(([rawName,rawClass],index)=>{
    if(!rawName&&!rawClass)return;
    const name=studentKey(rawName);
    const classCode=String(rawClass??'').normalize('NFKC').replace(/[٠-٩۰-۹]/g,n=>String(n.charCodeAt(0)-(n<='٩'?1632:1776))).replace(/[\sـ]/g,'');
    const match=/^([123])(?:ث|\/)([1-9]\d?)$/.exec(classCode);
    if(!match||!name||name.length>150){invalid.push(index+1);return;}
    const grade=Number(match[1]),section=Number(match[2]),id=`g${grade}-s${section}`;
    if(!groups.has(id))groups.set(id,{id,grade,section,label:`${grade}/${section}`,names:[]});
    groups.get(id).names.push(name);
  });
  return {groups:[...groups.values()].sort((a,b)=>a.grade-b.grade||a.section-b.section),invalid};
}
function newStudentNames(list,names){
  const seen=new Set(list.map(p=>studentKey(p.name)));
  return names.filter(name=>{const key=studentKey(name);if(seen.has(key))return false;seen.add(key);return true;});
}
root.SchoolOperations={validate,scheduleChanges,selectLessons,phoneLink,mergeClasses,weekTable,groupStudentNames,newStudentNames};if(typeof module!=='undefined')module.exports=root.SchoolOperations;
if(!root.document||!root.firebase)return;
const F=root.__FUACC,personal=!!root.TeacherPortal||!!root.EmployeePortal;if(!F&&!personal)return;
const standalone=!personal&&new URLSearchParams(location.search).get('view')==='school',db=()=>firebase.firestore(),authn=()=>root.EmployeeAuth||firebase.auth(),sv=()=>firebase.firestore.FieldValue.serverTimestamp();
let actor=null,data=null,bundle=null,busy=false,section=new URLSearchParams(location.search).get('tab')||'schedule',turn=0,selectedClass='',selectedTeacher='',selectedDay='',stop=null,rosterTurn=0;
const style=document.createElement('style');style.textContent=`.school-page>:not(#gate):not(#schoolMain):not(.so-modal):not(script):not(style){display:none!important}#schoolMain{direction:rtl;color:#123c50;background:#f1f6f7;position:fixed;inset:0;z-index:100;overflow:auto;padding:24px max(16px,4vw);box-sizing:border-box}#schoolMain[hidden],.so-modal[hidden]{display:none!important}#schoolMain h2{margin:6px 0}#schoolMain button,#schoolMain select,#schoolMain input,.so-modal button,.so-modal a{font:inherit;border:1px solid #b9cecf;border-radius:10px;padding:10px 14px;background:white;color:#123c50}#schoolMain button,.so-modal button{cursor:pointer}#schoolMain button:disabled{opacity:.5;cursor:default}.so-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.so-card{background:white;border:1px solid #d5e2e4;padding:20px;border-radius:16px;margin:16px 0}.so-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.so-small{color:#52717a;font-size:13px;line-height:1.9}.so-scroll{overflow:auto}#schoolMain table{width:100%;border-collapse:collapse;text-align:right}#schoolMain td,#schoolMain th{border-bottom:1px solid #d9e5e6;padding:12px}#schoolMain .so-week{min-width:900px;table-layout:fixed}#schoolMain .so-week td{vertical-align:top;line-height:1.8}#schoolMain .so-week small{font-size:12px}#schoolMain thead{background:#e6f2ef}#schoolMain [aria-pressed=true]{background:#106b5c;color:white;border-color:#106b5c}.so-modal{position:fixed;inset:0;z-index:1600;background:#e8eff2;display:flex;flex-direction:column;direction:rtl;color:#123c50}.so-modal header{background:white;padding:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.so-pages{overflow:auto;padding:20px;flex:1}.so-pages canvas{display:block;max-width:100%;height:auto;margin:0 auto 18px;background:white;box-shadow:0 2px 16px #0002}#soStatus{white-space:pre-wrap}#soClasses button{text-align:right}.so-stats strong{font-size:28px;display:block;color:#106b5c}@media(max-width:600px){#schoolMain{padding:16px}#schoolMain td,#schoolMain th{padding:8px;font-size:13px}}`;
document.head.append(style);
const main=document.createElement('section');main.id='schoolMain';main.hidden=true;main.innerHTML=`<header class="so-row"><div style="flex:1"><h2>المناوبات والجدول الحضوري</h2><p class="so-small">ثانوية الصحافة الأهلية · القسم الثانوي</p></div><button id="soBack">العودة إلى المنصة</button></header><nav class="so-row" aria-label="الخدمات المدرسية"><button data-so-tab="duty">المناوبات والإشراف</button><button data-so-tab="schedule">الجدول الحضوري</button><button data-so-tab="classes" id="soClassesNav" hidden>الفصول والطلاب</button><button data-so-tab="whatsapp" id="soWhatsappNav" hidden>واتساب المعلمين</button></nav><p id="soStatus" role="status"></p><details id="soImport" class="so-card" hidden><summary>تحديث ملفات المناوبات والجدول وتجهيز الفصول</summary><p>تُحفظ الملفات للحسابات المصرح لها فقط. تُضاف الفصول الجديدة دون تغيير الطلاب أو حذف الفصول الموجودة.</p><input id="soBundle" type="file" accept=".json,application/json" aria-label="حزمة المناوبات والجدول"><div id="soPreview"></div><button id="soPublish" disabled>حفظ الملفات وتجهيز الفصول</button></details><div id="soBody"></div>`;document.body.append(main);
const $=id=>document.getElementById(id),tell=t=>$('soStatus').textContent=t;
const navs=[];for(const [tab,label]of (personal?[]:[['duty','المناوبات والإشراف'],['schedule','الجداول والفصول'],['classes','الطلاب حسب الفصل']])){const b=document.createElement('button');b.id={duty:'vSchoolDuty',schedule:'vSchoolSchedule',classes:'vSchoolStudents'}[tab];b.textContent=label;b.hidden=true;b.className='btn';if(personal)document.querySelector('#account .welcome .actions')?.append(b);else $('vTeachers')?.after(b);b.onclick=()=>{section=tab;main.hidden=false;paint()};navs.push({b,tab})}
if(standalone){document.body.classList.add('school-page');document.title='المناوبات والجدول الحضوري — ثانوية الصحافة'}
$('soBack').onclick=()=>{if(standalone){const u=new URL(location.href);u.searchParams.delete('view');u.searchParams.delete('tab');location.href=u.href}else main.hidden=true};
main.querySelector('nav').onclick=e=>{const b=e.target.closest('[data-so-tab]');if(!b)return;section=b.dataset.soTab;paint()};
const fileCache=new Map();
const names=()=>[...new Set((data?.lessons||[]).map(l=>l.scheduleName))].sort((a,b)=>a.localeCompare(b,'ar'));
// In the manager workspace, each sidebar entry opens only its own part of this page:
// "المناوبات والإشراف" shows duty + teachers' WhatsApp; "الجدول الحضوري والفصول" shows the onsite timetable + classes.
const SO_GROUP={duty:'duty',whatsapp:'duty',schedule:'schedule',classes:'schedule'};
const SO_TITLE={duty:['المناوبات والإشراف','المناوبات الصباحية والمسائية ومناوبات الفسح، والتواصل مع المعلمين'],schedule:['الجدول الحضوري والفصول','الجدول الحضوري المعتمد وملفاته، وطلاب كل فصل']};
function scope(){
  const inWorkspace=!personal&&!!main.closest('#schoolWorkspace'),g=SO_GROUP[section]||'schedule';
  if(!inWorkspace){if(main.dataset.soGroup)delete main.dataset.soGroup;return}
  if(!document.getElementById('soScopeCss')){const css=document.createElement('style');css.id='soScopeCss';css.textContent='#schoolMain[data-so-group=duty] [data-so-tab=schedule],#schoolMain[data-so-group=duty] [data-so-tab=classes],#schoolMain[data-so-group=duty] #soGridLink,#schoolMain[data-so-group=schedule] [data-so-tab=duty],#schoolMain[data-so-group=schedule] [data-so-tab=whatsapp]{display:none!important}#soGridLink{margin-inline-start:auto}';document.head.append(css)}
  if(main.dataset.soGroup!==g)main.dataset.soGroup=g;
  const head=main.querySelector('header');if(head&&!head.hidden)head.hidden=true;
  const nav=main.querySelector('nav');if(nav&&!document.getElementById('soGridLink')){const link=document.createElement('button');link.type='button';link.id='soGridLink';link.textContent='عرضه شبكةً أسبوعية ←';link.title='يفتح «الجدول المدرسي» بنوعيه عن بُعد وحضوري';link.onclick=()=>{const t=document.getElementById('vTimetable');if(t)t.click()};nav.append(link)}
  const region=document.getElementById('schoolSection-duty');
  if(region){const t=region.querySelector('.school-workspace-title'),n=region.querySelector('summary small');if(t&&t.textContent!==SO_TITLE[g][0])t.textContent=SO_TITLE[g][0];if(n&&n.textContent!==SO_TITLE[g][1])n.textContent=SO_TITLE[g][1]}
}
function paint(){if(!actor)return;rosterTurn++;main.querySelectorAll('[data-so-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.soTab===section)));scope();if(actor.admin&&section==='classes'){paintClasses();return}if(!data){$('soBody').innerHTML='<div class="so-card">لم تُرفع ملفات المناوبات والجدول الحضوري بعد.</div>';return}if(!actor.admin&&['classes','whatsapp'].includes(section))section='schedule';
 if(section==='duty'){WrittenDuties.mount($('soBody'),actor,data.files.find(f=>f.key==='duty')?.hash,key=>viewFile(key,false).catch(e=>tell(error(e))));return}
 if(section==='whatsapp'){paintWhatsapp();return}
 const classes=data.classes,filtered=selectLessons(data,{classId:selectedClass,teacher:selectedTeacher,day:selectedDay});
 $('soBody').innerHTML=`<section class="so-card"><div class="so-grid so-stats"><div><strong>${classes.length}</strong>فصلًا حسب الملف</div><div><strong>${names().length}</strong>معلمًا في الجدول</div><div><strong>${data.lessons.length}</strong>حصة أسبوعية حضورية</div></div><div class="so-row" style="margin-top:20px"><button data-pdf="schedule">عرض PDF الأصلي</button><button data-download="schedule">تنزيل الجدول الحضوري PDF للمعلمين والطلاب</button><button id="soPrint">طباعة الجدول المحدد / حفظه PDF</button></div><p class="so-small">الجدول الحضوري مستقل عن تقارير عن بُعد. زر الطباعة يُخرج الفلتر المحدد للمعلم أو الفصل، ويمكن تسليمه للطلاب.</p><div class="so-row"><label>الفصل <select id="soClass"><option value="">كل الفصول</option>${classes.map(c=>`<option value="${esc(c.id)}" ${c.id===selectedClass?'selected':''}>${esc(classLabel(c))}</option>`).join('')}</select></label><label>المعلم <select id="soTeacher"><option value="">كل المعلمين</option>${names().map(n=>`<option ${n===selectedTeacher?'selected':''}>${esc(n)}</option>`).join('')}</select></label><label>اليوم <select id="soDay"><option value="">كل الأيام</option>${DAYS.map((d,i)=>`<option value="${i}" ${String(i)===selectedDay?'selected':''}>${d}</option>`).join('')}</select></label><button id="soMine">جدولي</button><button id="soReset">إلغاء التصفية</button></div><p>${filtered.length} حصة مطابقة</p><div class="so-scroll" id="soTable">${lessonTable(filtered)}</div></section>`;
 $('soClass').onchange=e=>{selectedClass=e.target.value;paint()};$('soTeacher').onchange=e=>{selectedTeacher=e.target.value;paint()};$('soDay').onchange=e=>{selectedDay=e.target.value;paint()};$('soReset').onclick=()=>{selectedClass=selectedTeacher=selectedDay='';paint()};$('soMine').hidden=actor.admin;$('soMine').onclick=()=>{selectedTeacher=actor.scheduleName;selectedClass=selectedDay='';paint()};$('soPrint').onclick=()=>printSchedule(filtered);
}
function classLabel(c){return ['','الأول الثانوي','الثاني الثانوي','الثالث الثانوي'][c.grade]+' · شعبة '+c.section+' ('+c.label+')'}
function lessonTable(rows){if(selectedClass||selectedTeacher)return weekTable(data,rows,{teacher:selectedTeacher,day:selectedDay});return '<table><thead><tr><th>اليوم</th><th>الحصة</th><th>الفصل</th><th>المادة</th><th>المعلم</th></tr></thead><tbody>'+rows.map(l=>'<tr><td>'+DAYS[l.day]+'</td><td>'+PERIODS[l.period-1]+'</td><td>'+esc(classLabel(data.classes.find(c=>c.id===l.classId)))+'</td><td>'+esc(l.subject)+'</td><td>'+esc(l.scheduleName)+'</td></tr>').join('')+'</tbody></table>'+(rows.length?'':'<p>لا توجد حصص مطابقة لهذه التصفية.</p>')}
function printSchedule(rows){const w=window.open('','_blank');if(!w){tell('اسمح بفتح نافذة الطباعة ثم حاول مجددًا.');return}w.document.write('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>الجدول الحضوري</title><style>body{font:14px Arial;color:#123c50}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:7px}thead{display:table-header-group}tr{break-inside:avoid}@page{size:A4 landscape;margin:10mm}.so-week{table-layout:fixed;font-size:11px}.so-week td{height:55px;vertical-align:top;line-height:1.6}.so-week small{font-size:10px}button{padding:12px}@media print{button{display:none}}</style><h2>ثانوية الصحافة الأهلية — الجدول الحضوري</h2><p>'+esc(selectedTeacher||'')+' '+esc(selectedClass?classLabel(data.classes.find(c=>c.id===selectedClass)):'')+' · '+esc(selectedDay===''?'جميع الأيام':DAYS[Number(selectedDay)])+'</p><button onclick="window.print()">طباعة / حفظ PDF</button>'+lessonTable(rows)+'</html>');w.document.close()}
$('soBody').onclick=async e=>{const b=e.target.closest('[data-pdf],[data-download]');if(!b||busy)return;try{b.disabled=true;await viewFile(b.dataset.pdf||b.dataset.download,!!b.dataset.download)}catch(err){tell(error(err))}finally{b.disabled=false}};
function error(e){return e?.code==='permission-denied'?'تعذّر الوصول إلى الملفات؛ راجع صلاحية الحساب.':e.message||'تعذّر الاتصال. حاول مجددًا.'}
async function bytesFor(f){if(fileCache.has(f.hash))return fileCache.get(f.hash).slice();const bytes=new Uint8Array(f.size);let offset=0;for(let i=0;i<f.chunks;i++){const s=await db().doc('config/subs-onsite-file-'+f.hash+'-'+i).get();if(!s.exists)throw Error('ملف PDF غير مكتمل');const b=DocumentSigning.decode(s.data().data);bytes.set(b,offset);offset+=b.length}if(offset!==f.size||await DocumentSigning.hash(bytes)!==f.hash)throw Error('تعذّر التحقق من سلامة PDF');fileCache.set(f.hash,bytes.slice());return bytes}
async function viewFile(key,download){const uid=actor?.uid,epoch=turn;const f=data.files.find(f=>f.key===(key==='schedule'?'schedule':'duty'));if(!f)throw Error('ملف PDF غير موجود');tell('جارٍ تحميل PDF…');const bytes=await bytesFor(f);if(!actor||actor.uid!==uid||turn!==epoch)return;const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));if(download){const a=document.createElement('a');a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);tell('تم تجهيز تنزيل الملف الأصلي.');return}const modal=document.createElement('section');modal.className='so-modal';modal.setAttribute('role','dialog');modal.setAttribute('aria-label','عرض ملف PDF');modal.innerHTML='<header><strong>'+esc(key==='morning'?'المناوبة الصباحية والمسائية':key==='recess'?'الإشراف أثناء الفسح':'الجدول الحضوري')+'</strong><a download="'+esc(f.name)+'" href="'+url+'">تنزيل PDF الأصلي كاملًا</a><button data-close>إغلاق PDF</button></header><div class="so-pages"></div>';document.body.append(modal);let closed=false,pdf;modal.querySelector('[data-close]').onclick=()=>{closed=true;pdf?.destroy();modal.remove();URL.revokeObjectURL(url)};try{await root.loadDocumentLibraries?.('pdfjsLib');pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';pdf=await pdfjsLib.getDocument({data:bytes}).promise;const pages=key==='morning'?[1,2,3]:key==='recess'?[4,5]:[1,2,3,4,5];for(const n of pages){if(closed)break;const page=await pdf.getPage(n),viewport=page.getViewport({scale:1.7,...(key==='recess'?{rotation:270}:{})}),c=document.createElement('canvas');c.width=viewport.width;c.height=viewport.height;c.setAttribute('aria-label','صفحة '+n);modal.querySelector('.so-pages').append(c);await page.render({canvasContext:c.getContext('2d'),viewport}).promise}tell('تم عرض الملف الأصلي.')}catch(err){if(!closed){modal.querySelector('.so-pages').textContent=error(err);throw err}}}
async function paintClasses(){if(!actor.admin)return;const epoch=rosterTurn;$('soBody').innerHTML='<section class="so-card"><h3>الفصول والطلاب</h3><p>جارٍ تحميل الفصول…</p></section>';try{const s=await db().doc('config/onsite-classes').get();if(epoch!==rosterTurn)return;const classes=Object.values(s.data()?.classes||{}).sort((a,b)=>a.grade-b.grade||a.section-b.section);$('soBody').innerHTML='<section class="so-card"><h3>الفصول والطلاب</h3><p>الفصول مستقلة عن مسارات جدول عن بُعد. بيانات الطلاب لا يطلع عليها إلا المدير.</p><div class="so-grid" id="soClasses">'+(classes.length?classes.map(c=>'<button data-class="'+esc(c.id)+'">'+esc(classLabel(c))+'<br><small>فتح قائمة الطلاب</small></button>').join(''):'<p>لا توجد فصول مسجّلة.</p>')+'</div><details id="soStudentImport"><summary>استيراد أسماء الطلاب من Excel</summary><label>ملف Excel <input id="soStudentXlsx" type="file" accept=".xlsx,.xls"></label><label>أو الصق عمودي اسم الطالب والفصل من Excel <textarea id="soStudentPaste" rows="3" placeholder="اسم الطالب ثم الفصل، مثل 3ث9"></textarea></label><label><input id="soStudentNewClasses" type="checkbox"> إضافة الشعب الواردة في الملف إلى قائمة الفصول عند عدم وجودها</label><button type="button" id="soStudentPreview">معاينة الأسماء</button><div id="soStudentImportResult" aria-live="polite"></div></details><div id="soRoster"></div></section>';$('soClasses').onclick=e=>{const b=e.target.closest('[data-class]');if(b)openRoster(classes.find(c=>c.id===b.dataset.class))};bindStudentImport()}catch(e){if(epoch===rosterTurn)tell(error(e))}}
function bindStudentImport(){
  const uid=actor.uid, panel=$('soStudentImport'), file=$('soStudentXlsx'), paste=$('soStudentPaste');
  const addClasses=$('soStudentNewClasses'), preview=$('soStudentPreview'), result=$('soStudentImportResult');
  const active=()=>panel.isConnected&&actor?.admin&&actor.uid===uid;
  const classesRef=db().doc('config/onsite-classes');
  const rosterRef=id=>db().doc('config/onsite-students-'+id);
  let revision=0;
  const invalidate=()=>{revision++;result.textContent='';};
  file.onchange=paste.oninput=addClasses.onchange=invalidate;
  preview.onclick=async()=>{
    invalidate();
    const attempt=revision, canAdd=addClasses.checked;
    preview.disabled=true;
    try{
      let rows;
      if(paste.value.trim()){
        rows=paste.value.trim().split(/\r?\n/).map(line=>line.split('\t'));
        if(String(rows[0]?.[0]).trim()==='StudentName')rows.shift();
      }else{
        const source=file.files[0];
        if(!source||source.size>5*1024*1024)throw Error('اختر ملف Excel بحجم لا يتجاوز 5 ميغابايت.');
        const xlsx=await root.loadXLSX();
        const book=xlsx.read(await source.arrayBuffer(),{type:'array',sheetRows:5002});
        const [header,...data]=xlsx.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,raw:false});
        const columns=(header||[]).map(cell=>String(cell??'').trim().toLowerCase());
        const name=columns.indexOf('studentname'),section=columns.indexOf('class');
        if(name<0||section<0)throw Error('يلزم وجود العمودين StudentName وclass في ملف Excel.');
        rows=data.map(row=>[row[name],row[section]]);
      }
      if(!rows.length||rows.length>5000)throw Error('أدخل قائمة تضم من طالب واحد إلى 5000 طالب.');
      const {groups,invalid}=groupStudentNames(rows);
      if(invalid.length)throw Error('راجع الأسماء أو الشعب في الصفوف التالية من البيانات: '+invalid.slice(0,20).join('، '));
      const [classSnap,...rosters]=await Promise.all([classesRef.get(),...groups.map(g=>rosterRef(g.id).get())]);
      if(!active()||attempt!==revision)return;
      const classes=classSnap.data()?.classes||{};
      const candidates=groups.map((group,index)=>{
        const known=classes[group.id], roster=rosters[index].data()?.students||[];
        const names=newStudentNames(roster,group.names);
        return {group,known,names,duplicates:group.names.length-names.length};
      });
      const allowed=candidates.filter(c=>c.known||canAdd);
      const count=allowed.reduce((n,c)=>n+c.names.length,0);
      result.innerHTML='<p>أسماء جاهزة للحفظ: '+count+'</p>'+candidates.map(({group,known,names,duplicates})=>
        '<details><summary>'+esc(classLabel(known||group))+' · '+names.length+' اسم جديد'+(duplicates?' · '+duplicates+' مكرر':'')+
        (!known?(canAdd?' · ستُضاف الشعبة':' · شعبة غير موجودة'):'')+'</summary><ul>'+names.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul></details>'
      ).join('')+(count?'<button id="soSaveStudentImport" type="button">اعتماد وحفظ الأسماء</button>':'');
      const save=$('soSaveStudentImport');
      if(!save)return;
      save.onclick=async()=>{
        if(!active()||attempt!==revision||save.disabled)return;
        save.disabled=preview.disabled=file.disabled=paste.disabled=addClasses.disabled=true;
        try{
          const total=await db().runTransaction(async tx=>{
            const listSnap=await tx.get(classesRef);
            const current=listSnap.data()?.classes||{};
            const references=allowed.map(c=>rosterRef(c.group.id));
            const snapshots=await Promise.all(references.map(ref=>tx.get(ref)));
            const missing=[];
            let total=0;
            allowed.forEach(({group,names},index)=>{
              if(!current[group.id]&&!canAdd)throw Error('تغيرت قائمة الشعب. أعد المعاينة.');
              const roster=snapshots[index].data()?.students||[];
              const additions=newStudentNames(roster,names).map(name=>({id:crypto.randomUUID(),name}));
              if(roster.length+additions.length>500)throw Error('بلغت الشعبة '+group.label+' الحد الأقصى للطلاب.');
              if(!additions.length)return;
              if(!current[group.id])missing.push({id:group.id,grade:group.grade,section:group.section,label:group.label});
              tx.set(references[index],{classId:group.id,students:[...roster,...additions],updatedBy:uid,updatedAt:sv()},{merge:true});
              total+=additions.length;
            });
            if(missing.length)tx.set(classesRef,{classes:mergeClasses(current,missing),updatedBy:uid,updatedAt:sv()},{merge:true});
            return total;
          });
          if(active()){tell('تم حفظ '+total+' اسم طالب.');await paintClasses();}
        }catch(err){if(active())tell(error(err));}
        finally{save.disabled=preview.disabled=file.disabled=paste.disabled=addClasses.disabled=false;}
      };
    }catch(err){if(active()&&attempt===revision)result.textContent=error(err);}
    finally{preview.disabled=false;}
  };
}
async function openRoster(c){
  if(!c||!actor?.admin)return;
  const epoch=++rosterTurn,uid=actor.uid;
  const active=()=>epoch===rosterTurn&&actor?.uid===uid&&actor.admin;
  const ref=db().doc('config/onsite-students-'+c.id);
  $('soRoster').innerHTML='<p>جارٍ تحميل الطلاب…</p>';
  try{
    const s=await ref.get();
    if(!active())return;
    const students=s.data()?.students||[];
    $('soRoster').innerHTML=`<div class="so-card"><h3>${esc(classLabel(c))}</h3><p>${students.length} طالب مسجل</p>
      <form id="soStudentForm" class="so-row">
       <label>اسم الطالب<input id="soStudentName" required maxlength="150" autocomplete="off"></label>
       <label>الرقم المدرسي<input id="soStudentNumber" maxlength="40" autocomplete="off"></label>
       <label>جوال ولي الأمر<input id="soStudentGuardian" type="tel" maxlength="20" autocomplete="off"></label>
       <label>ملاحظات<input id="soStudentNotes" maxlength="240" autocomplete="off"></label>
       <button id="soAddStudent">إضافة الطالب</button><button id="soCancelStudent" type="button" hidden>إلغاء التعديل</button>
      </form>
      <div class="so-scroll"><table><thead><tr><th>اسم الطالب</th><th>الرقم المدرسي</th><th>جوال ولي الأمر</th><th>ملاحظات</th><th>الإجراء</th></tr></thead>
      <tbody>${students.map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.number||'—')}</td><td dir="ltr">${esc(p.guardianPhone||'—')}</td><td style="white-space:normal">${esc(p.notes||'—')}</td><td>${p.id?`<button type="button" data-student="${esc(p.id)}">تعديل</button>`:'—'}</td></tr>`).join('')}</tbody></table></div></div>`;
    let editing=null;
    const form=$('soStudentForm'),button=$('soAddStudent'),cancel=$('soCancelStudent');
    cancel.onclick=()=>{editing=null;form.reset();cancel.hidden=true;button.textContent='إضافة الطالب'};
    $('soRoster').onclick=event=>{
      const b=event.target.closest('[data-student]');
      if(!b||button.disabled||!active())return;
      const student=students.find(p=>p.id===b.dataset.student);
      if(!student)return;
      editing=student.id;
      $('soStudentName').value=student.name;
      $('soStudentNumber').value=student.number||'';
      $('soStudentGuardian').value=student.guardianPhone||'';
      $('soStudentNotes').value=student.notes||'';
      button.textContent='حفظ بيانات الطالب';cancel.hidden=false;$('soStudentName').focus();
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!active()||button.disabled)return;
      const name=$('soStudentName').value.trim(),number=$('soStudentNumber').value.trim(),guardianPhone=$('soStudentGuardian').value.trim(),notes=$('soStudentNotes').value.trim();
      if(!name)return;
      if(guardianPhone&&!/^[+٠-٩۰-۹0-9 ()-]+$/.test(guardianPhone)){tell('تحقق من جوال ولي الأمر.');return}
      const id=editing||crypto.randomUUID();
      button.disabled=true;cancel.disabled=true;
      try{
        await db().runTransaction(async tx=>{
          const snap=await tx.get(ref),list=snap.data()?.students||[],current=list.find(p=>p.id===id);
          if(editing&&!current)throw Error('تغير سجل الطالب. أعد فتح الفصل.');
          if(!editing&&list.length>=500)throw Error('بلغ الفصل الحد الأقصى للطلاب');
          if(list.some(p=>p.id!==id&&(number?p.number===number:p.name===name)))throw Error('هذا الطالب مسجل بالفعل في الفصل');
          const student={...current,id,name,number,guardianPhone,notes};
          tx.set(ref,{classId:c.id,students:current?list.map(p=>p.id===id?student:p):[...list,student],updatedAt:sv(),updatedBy:uid},{merge:true});
        });
        if(active()){tell(editing?'تم حفظ بيانات الطالب.':'تمت إضافة الطالب.');await openRoster(c)}
      }catch(e){if(active())tell(error(e))}
      finally{button.disabled=false;cancel.disabled=false}
    };
  }catch(e){if(active())tell(error(e))}
}
async function paintWhatsapp(){if(!actor.admin)return;const epoch=rosterTurn;$('soBody').innerHTML='<section class="so-card">جارٍ تحميل أرقام المعلمين…</section>';try{const [p,d]=await Promise.all([db().doc('config/phones').get(),db().doc('config/employeeDirectory').get()]);if(epoch!==rosterTurn)return;const phones=p.data()?.phones||{},entries=Object.values(d.data()?.entries||{});$('soBody').innerHTML='<section class="so-card"><h3>واتساب المعلمين</h3><p>اختر الرسالة ثم افتح واتساب لكل معلم. فتح الرابط لا يسجل أن الرسالة أُرسلت أو وصلت.</p><label>موضوع الرسالة <select id="soWaTopic"><option>الجدول الحضوري</option><option>المناوبة الصباحية والمسائية</option><option>المناوبة أثناء الفسح</option></select></label><div class="so-grid" id="soWaList"></div></section>';const render=()=>{$('soWaList').innerHTML=names().map(name=>{const entry=entries.find(e=>e.name===name&&e.active),link=phoneLink(phones[name]||entry?.phone,name,$('soWaTopic').value);return '<article class="so-card"><b>'+esc(name)+'</b><p>'+(link?'<a target="_blank" rel="noopener noreferrer" href="'+esc(link)+'">فتح واتساب برسالة جاهزة</a>':'<label>رقم الجوال<input data-phone="'+esc(name)+'" type="tel" inputmode="tel" placeholder="05xxxxxxxx" maxlength="10"></label><button data-save-phone="'+esc(name)+'">حفظ رقم التواصل</button>')+'</p></article>'}).join('')};$('soWaTopic').onchange=render;$('soWaList').onclick=async e=>{const b=e.target.closest('[data-save-phone]');if(!b||!actor?.admin)return;const n=b.dataset.savePhone,input=[...$('soWaList').querySelectorAll('[data-phone]')].find(i=>i.dataset.phone===n),phone=input.value.trim();if(!/^05\d{8}$/.test(phone)){tell('أدخل رقم جوال سعودي صحيحًا.');return}b.disabled=true;try{const ref=db().doc('config/phones');await db().runTransaction(async tx=>{const snap=await tx.get(ref);tx.set(ref,{phones:{...(snap.data()?.phones||{}),[n]:phone}},{merge:true})});phones[n]=phone;tell('تم حفظ رقم التواصل.');render()}catch(err){tell(error(err));b.disabled=false}};render()}catch(e){if(epoch===rosterTurn)tell(error(e))}}
$('soBundle').onchange=async()=>{bundle=null;$('soPublish').disabled=true;try{const f=$('soBundle').files[0];if(!f||f.size>30*1024*1024)throw Error('اختر حزمة بحجم لا يتجاوز 30 ميجابايت');const b=validate(JSON.parse(await f.text()));for(const f of b.files){const bytes=DocumentSigning.decode(f.pdf);if(bytes.length!==f.size||await DocumentSigning.hash(bytes)!==f.hash)throw Error('بصمة PDF غير مطابقة');await root.loadDocumentLibraries?.('PDFLib');const pdf=await PDFLib.PDFDocument.load(bytes);if(pdf.getPageCount()!==f.pages)throw Error('عدد الصفحات غير مطابق');f.bytes=bytes}const reviewed=await db().doc('config/subs-onsite-data').get({source:'server'});
if($('soBundle').files[0]!==f)return;
b.reviewedAt=reviewed.data()?.updatedAt?.toMillis()||0;
bundle=b;$('soPreview').innerHTML='<p><b>'+b.classes.length+' فصلًا · '+b.lessons.length+' حصة أسبوعية</b></p><p>'+b.classes.map(c=>esc(classLabel(c))).join(' | ')+'</p><ul>'+b.files.map(f=>'<li>'+esc(f.name)+' · '+f.pages+' صفحات</li>').join('')+'</ul>'+schedulePreview(reviewed.data(),b);$('soPublish').disabled=false;tell('تمت مراجعة الحزمة؛ جاهزة للحفظ دون تغيير الفصول أو الطلاب الموجودين.')}catch(e){tell(error(e))}};
$('soPublish').onclick=async()=>{if(!actor?.admin||!bundle||busy)return;busy=true;$('soPublish').disabled=true;try{const b=bundle,files=[];for(const f of b.files){const chunks=Math.ceil(f.bytes.length/CHUNK);for(let i=0;i<chunks;i++){tell('جارٍ حفظ '+f.name+' · '+(i+1)+' / '+chunks);await db().doc('config/subs-onsite-file-'+f.hash+'-'+i).set({data:DocumentSigning.encode(f.bytes.subarray(i*CHUNK,(i+1)*CHUNK))})}files.push({key:f.key,name:f.name,hash:f.hash,size:f.size,pages:f.pages,chunks})}const ref=db().doc('config/onsite-classes');const timetable=db().doc('config/subs-onsite-data'), owner=actor.uid;
await db().runTransaction(async tx=>{
  const [s,previous]=await Promise.all([tx.get(ref),tx.get(timetable)]);
  if((previous.data()?.updatedAt?.toMillis()||0)!==b.reviewedAt)throw Error('تغيّر الجدول المنشور. أعد اختيار الملف للمعاينة قبل الاعتماد.');
  if(!actor?.admin||actor.uid!==owner||authn().currentUser?.uid!==owner)throw Error('تغيّر الحساب.');
  tx.set(ref,{classes:mergeClasses(s.data()?.classes||{},b.classes),updatedAt:sv(),updatedBy:owner});
  tx.set(timetable,{version:1,year:b.year,classes:b.classes,lessons:b.lessons,files,updatedAt:sv(),updatedBy:owner});
});bundle=null;$('soBundle').value='';$('soPreview').innerHTML='';$('soImport').open=false;tell('تم حفظ ملفي المناوبات والجدول وتجهيز '+b.classes.length+' فصلًا. الطلاب والسجلات السابقة محفوظة.')}catch(e){tell(error(e))}finally{busy=false;$('soPublish').disabled=!bundle}};
async function start(user,isAdmin){const epoch=++turn;root.WrittenDuties?.reset();fileCache.clear();rosterTurn++;stop?.();stop=null;actor=null;data=null;bundle=null;document.querySelectorAll('.so-modal [data-close]').forEach(b=>b.click());main.hidden=true;navs.forEach(({b})=>b.hidden=true);$('soBody').innerHTML='';$('soPreview').innerHTML='';$('soBundle').value='';$('soPublish').disabled=true;if(!user)return;try{let p={};if(!isAdmin){const s=await db().doc((root.EmployeePortal?'employeeProfiles/':'teacherProfiles/')+user.uid).get();if(!s.exists||s.data().active!==true)return;p=s.data();if(root.EmployeePortal){const tasks=await db().doc('personalTasks/'+user.uid).get();if(!tasks.exists||tasks.data().active!==true)return}}if(epoch!==turn)return;actor={uid:user.uid,admin:isAdmin,active:true,name:p.name,scheduleName:p.scheduleName||p.name};root.WrittenDuties?.connect(actor);selectedTeacher=isAdmin?'':actor.scheduleName;selectedClass=selectedDay='';for(const {b,tab}of navs)b.hidden=!isAdmin&&['classes','whatsapp'].includes(tab);$('soImport').hidden=!isAdmin;$('soClassesNav').hidden=$('soWhatsappNav').hidden=!isAdmin;main.hidden=!standalone;stop=db().doc('config/subs-onsite-data').onSnapshot(s=>{if(epoch!==turn)return;data=s.exists?s.data():null;paint()},e=>tell(error(e)))}catch(e){tell(error(e))}}
if(personal)authn().onAuthStateChanged(u=>start(u,false));else{let marker='';setInterval(()=>{if(!firebase.apps.length)return;const u=authn().currentUser,allowed=F.state.role===-1,key=(u?.uid||'')+'|'+allowed;if(key===marker)return;marker=key;start(allowed?u:null,allowed)},700)}
})(typeof window==='undefined'?globalThis:window);
