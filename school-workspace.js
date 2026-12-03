/* One role-filtered school home. Moves existing views; never changes stored records or permissions. */
(function(root){'use strict';
const policy={manager:['schedule','duty','assignments','signatures','accountability','accounts'],teacher:['schedule','duty','assignments','signatures','accountability','archive'],employee:['followup','assignments','signatures','accountability','archive'],staff:['schedule']};
function allowed(role,key){return (policy[role]||[]).includes(key)}
function embeddedSchedule(href,base){try{const u=new URL(href,base),b=new URL(base);if(u.origin!==b.origin||u.pathname!==new URL('index.html',b).pathname||!/^([0-4]|8)$/.test(u.searchParams.get('personal')||''))return null;u.searchParams.set('embedded','1');u.hash='';return u.href}catch(e){return null}}
const api={allowed,embeddedSchedule,active:false};root.SchoolWorkspace=api;if(typeof module==='object')module.exports=api;if(!root.document)return;
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search),personal=!!root.TeacherPortal||!!root.EmployeePortal;
if(params.get('embedded')==='1'){document.body.classList.add('school-workspace-embedded');return}
// Retain old direct links, including PDF deep links, as independent entry points.
if(!personal&&params.has('view'))return;
api.active=true;document.body.classList.add('school-workspace-page');const teacher=!!root.TeacherPortal&&!root.EmployeePortal;
let host=null,quick=null,queued=false;const regions=new Map(),wired=new WeakSet();
function role(){return personal?(teacher?'teacher':'employee'):root.__FUACC?.state?.role===-1?'manager':root.__FUACC?.state?.role==null?'guest':'staff'}
function move(node,target){if(node&&target&&node.parentElement!==target)target.append(node)}
function text(node,value){if(node&&node.textContent!==value)node.textContent=value}
function ensureHome(){if(host)return true;const account=$('account'),anchor=personal?account:$('scheduleView')?.parentElement;if(!anchor)return false;host=document.createElement('div');host.id='schoolWorkspace';host.className='school-workspace';anchor.append(host);if(personal){text(anchor.closest('.shell')?.querySelector('.topbar h1'),'مساحتي المدرسية');quick=document.createElement('nav');quick.id='schoolWorkspaceNav';quick.className='school-workspace-nav';quick.setAttribute('aria-label','أقسام حسابي');const welcome=account.querySelector('.welcome');if(welcome)welcome.after(quick);else account.prepend(quick);const welcomeActions=account.querySelector('.welcome .actions');if(welcomeActions)welcomeActions.hidden=true}return true}
function section(key,title,note,open=false){if(regions.has(key))return regions.get(key);const d=document.createElement('details');d.className='school-workspace-section';d.id='schoolSection-'+key;d.open=open;const summary=document.createElement('summary');const heading=document.createElement('span');heading.className='school-workspace-title';heading.textContent=title;const desc=document.createElement('small');desc.textContent=note;summary.append(heading,desc);const body=document.createElement('div');body.className='school-workspace-body';d.append(summary,body);host.append(d);const r={d,body,key};regions.set(key,r);return r}
function go(r){r.d.open=true;r.d.scrollIntoView({behavior:'smooth',block:'start'})}
function navFor(r,id,label){let b=id?$(id):null;if(!b&&quick){b=quick.querySelector('[data-workspace-key="'+r.key+'"]');if(!b){b=document.createElement('button');b.type='button';b.dataset.workspaceKey=r.key;b.textContent=label;quick.append(b)}}if(!b)return;if(quick){move(b,quick);text(b,label)}if(!wired.has(b)){const original=b.onclick;b.onclick=e=>{if(original)original.call(b,e);go(r)};wired.add(b)}return b}
function panel(key,title,note,id,button,open=false){const node=$(id),b=$(button);if(!node||!b)return;const r=section(key,title,note,open),show=allowed(role(),key)&&!b.hidden;if(r.d.hidden!==!show)r.d.hidden=!show;move(node,r.body);navFor(r,button,title);if(show&&personal&&node.hidden)node.hidden=false;if(!wired.has(r.d)){r.d.addEventListener('toggle',()=>{if(r.d.open&&!r.d.hidden&&node.hidden)b.onclick?.(new Event('click'))});wired.add(r.d)}return r}
function teacherSchedule(){const account=$('account'),r=section('schedule','جدولي وتقاريري','الجدول المعتمد من المدير حسب اليوم والأسبوع',true);const children=[...account.children].filter(n=>n.matches?.('.next,.metrics,.sectionhead,#dayTabs,.controls,#dataError,#lessons,.foot'));for(const n of children)move(n,r.body);const mode=$('teacherWeekMode');if(mode&&mode.parentElement!==r.body)r.body.prepend(mode);let tools=r.body.querySelector('.school-workspace-tools');if(!tools){tools=document.createElement('div');tools.className='school-workspace-tools';r.body.prepend(tools)}for(const id of ['printReport','downloadPdf'])move($(id),tools);navFor(r,null,'جدولي');const duty=$('myDutyPanel');if(duty){const dr=section('duty','مناوباتي','المناوبات الصباحية والمسائية ومناوبات الفسح');move(duty,dr.body);navFor(dr,null,'مناوباتي')}}
function followup(){const node=$('personalFollowupTasks');if(!node)return;const r=section('followup','جدولي ومهام المتابعة','حسب الصفوف والمعلمين المكلّف بهم من المدير',true);move(node,r.body);navFor(r,null,'جدول المتابعة');let view=r.body.querySelector('.school-workspace-followup');const links=[...node.querySelectorAll('a[href]')].filter(a=>embeddedSchedule(a.href,location.href));if(!links.length){view?.remove();r.lastHref=null;return}if(!view){view=document.createElement('section');view.className='school-workspace-followup';const title=document.createElement('h3');title.className='school-workspace-frame-title';const frame=document.createElement('iframe');frame.className='school-workspace-frame';frame.title='جدول المتابعة المكلّف به';view.append(title,frame);r.body.append(view)}const open=a=>{const href=embeddedSchedule(a.href,location.href);if(!href)return;text(view.querySelector('h3'),a.textContent);for(const link of links)link.setAttribute('aria-current',String(link===a));const f=view.querySelector('iframe');if(r.lastHref!==href){r.lastHref=href;f.src=href;f.onload=()=>{try{const resize=()=>{const h=Math.max(700,Math.min(6000,f.contentDocument.body.scrollHeight));if(f.height!==String(h))f.height=String(h)};r.frameObserver?.disconnect();r.frameObserver=new ResizeObserver(resize);r.frameObserver.observe(f.contentDocument.body);resize()}catch(e){}}}};for(const a of links)if(!wired.has(a)){a.addEventListener('click',e=>{e.preventDefault();open(a)});wired.add(a)}if(!links.some(a=>embeddedSchedule(a.href,location.href)===r.lastHref))open(links[0])}
function sync(){queued=false;if(!ensureHome())return;const current=role();if(!personal){const enabled=current==='manager';for(const id of ['schoolGroup-people','schoolGroup-approvals','schoolGroup-admin'])if($(id)&&!enabled&&!$(id).hidden)$(id).hidden=true;if(!enabled){for(const r of regions.values())if(!r.d.hidden)r.d.hidden=true;return}}
if(personal){if(teacher)teacherSchedule();else{const duty=$('myDutyPanel');duty?.remove();followup()}}
panel('assignments',personal?'تكليفاتي':'التكليفات والاعتمادات','المطلوب أولًا، ثم قيد الاستكمال، ثم المكتمل والمحفوظ','asMain','vAssignments',personal);
panel('signatures','التوقيعات والإقرارات','طلبات التوقيع وملفاتك المحفوظة','sigMain','vSignatures');
if(personal){
 const archive=$('myPersonnelArchive'),button=$('vMyArchive');
 if(archive&&button){
  const r=section('archive','أرشيفي','التعاميم والتكليفات والمساءلات الخاصة بحسابك');
  const visible=allowed(current,'archive')&&!button.hidden;
  if(r.d.hidden===visible)r.d.hidden=!visible;
  move(archive,r.body);
  button.dataset.workspaceKey='archive';
  navFor(r,button,'أرشيفي');
  if(!wired.has(r.d)){
   r.d.addEventListener('toggle',()=>{if(r.d.open&&!r.d.hidden&&archive.hidden)button.click()});
   wired.add(r.d);
  }
 }
}
if(personal){const acc=$('accSec');if(acc){const r=section('accountability','سجل مساءلاتي','المساءلات المتعلقة بحسابك والنسخ المحفوظة');move(acc,r.body);navFor(r,null,'مساءلاتي')}}else{panel('duty','المناوبات والجداول المدرسية','إدارة المناوبات والجدول والفصول في الصفحة نفسها','schoolMain','vSchoolDuty');const school=$('vSchoolSchedule'),dutyRegion=regions.get('duty');if(school&&dutyRegion)navFor(dutyRegion,'vSchoolSchedule','الجداول والفصول');panel('accountability','إدارة المساءلات','الرصد والقرارات والسجل المؤرشف','acDrawer','vAcc');panel('accounts','الحسابات والصلاحيات','إدارة المنسوبين وتوزيع مهام المتابعة','eaMain','vEmployeeAccounts')}
for(const id of ['asBack','sigBack','acClose','eaBack','soBack']){const b=$(id);if(b&&b.closest('#schoolWorkspace')&&!b.hidden)b.hidden=true}
// Keep any account-specific sections ordered even when their async data arrives later.
const order=personal?(teacher?['schedule','duty','assignments','signatures','accountability','archive']:['followup','assignments','signatures','accountability','archive']):['duty','assignments','signatures','accountability','accounts'];for(let i=order.length-1;i>=0;i--){const r=regions.get(order[i]),next=regions.get(order[i+1]);if(r&&next&&r.d.nextElementSibling!==next.d)host.insertBefore(r.d,next.d)}
}
function schedule(){if(!queued){queued=true;queueMicrotask(sync)}}new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});sync();
})(typeof window==='undefined'?globalThis:window);
