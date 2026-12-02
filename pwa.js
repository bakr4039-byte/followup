/* Service worker registration, automatic page refresh, and installation prompts. */
(function(root){'use strict';
if (!root.document) return;
const KEY='pwaHintDismissed';
const teacherPage=/\/teacher\.html$/.test(root.location.pathname);
const teacherInstallKey='followupTeacherAppInstalled';
const teacherSnoozeKey='followupTeacherInstallSnoozed';
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const mobile=ios||/android|mobile/i.test(navigator.userAgent);
const isTeacher=user=>user?.email?.endsWith('@teachers.alsahafa-followup.invalid');
const idleLimit=30*60_000;
const idleKey='followup-session-activity';
let lastActivity=Date.now(), lastStored=0, identity, signingOut=false;
function activeUser(){return root.firebase?.apps?.length?root.firebase.auth().currentUser:null;}
function activity(event){
  if(!event.isTrusted)return;
  lastActivity=Date.now();
  const user=activeUser();
  if(!user||user.isAnonymous||isTeacher(user)||lastActivity-lastStored<5000)return;
  lastStored=lastActivity;
  try{localStorage.setItem(idleKey,JSON.stringify({uid:user.uid,time:lastActivity}));}catch(error){}
}
for(const name of ['pointerdown','keydown','touchstart','wheel'])root.addEventListener(name,activity,{passive:true,capture:true});
root.addEventListener('storage',event=>{
  if(event.key!==idleKey||!event.newValue)return;
  try{const item=JSON.parse(event.newValue);if(item.uid===activeUser()?.uid&&item.time<=Date.now())lastActivity=Math.max(lastActivity,item.time);}catch(error){}
});
async function checkIdle(){
  const user=activeUser();
  if(!user||user.isAnonymous||isTeacher(user)){identity=null;return;}
  if(identity!==user.uid){
    identity=user.uid;
    try{
      const item=JSON.parse(localStorage.getItem(idleKey));
      if(item?.uid===identity&&Number.isFinite(item.time)&&item.time<=Date.now())lastActivity=item.time;
      else localStorage.setItem(idleKey,JSON.stringify({uid:identity,time:lastActivity}));
    }catch(error){}
  }
  if(signingOut||Date.now()-lastActivity<idleLimit)return;
  signingOut=true;
  try{
    await root.firebase.auth().signOut();
    try{localStorage.removeItem(idleKey);sessionStorage.setItem('followup-idle-logout','1');}catch(error){}
    root.location.replace('login.html');
  }catch(error){signingOut=false;}
}
root.setInterval(checkIdle,15000);
document.addEventListener('visibilitychange',checkIdle);
root.addEventListener('focus',checkIdle);
const refreshInterval = 60_000;
let nextRefresh = Date.now() + refreshInterval;
let edited = false;

function canEdit(element) {
  return element instanceof Element &&
    Boolean(element.closest('input, textarea, select, [contenteditable="true"]'));
}

document.addEventListener('input', event => {
  if (event.isTrusted && canEdit(event.target)) edited = true;
}, true);
document.addEventListener('change', event => {
  if (event.isTrusted && canEdit(event.target)) edited = true;
}, true);

function refreshWhenIdle() {
  if ((teacherPage && isTeacher(activeUser())) || Date.now() < nextRefresh || document.hidden || navigator.onLine === false ||
      edited || canEdit(document.activeElement) || document.querySelector('dialog[open]')) return;
  nextRefresh = Date.now() + refreshInterval;
  root.location.reload();
}

root.setInterval(refreshWhenIdle, refreshInterval);
document.addEventListener('visibilitychange', refreshWhenIdle);
root.addEventListener('online', refreshWhenIdle);
document.addEventListener('focusout', () => root.setTimeout(refreshWhenIdle, 0));

try{document.documentElement.dataset.textSize=localStorage.getItem('followup-text-size')||'';}catch(error){}
root.addEventListener('load',()=>{
  const anchor=document.getElementById('schoolSidebarToggle')||document.querySelector('.welcome, .brand');
  if(!anchor)return;
  const font=document.createElement('button');
  font.type='button';font.className='iconbtn';font.textContent='تكبير الخط';
  const paint=()=>font.setAttribute('aria-pressed',String(document.documentElement.dataset.textSize==='large'));
  paint();
  font.onclick=()=>{
    const size=document.documentElement.dataset.textSize==='large'?'':'large';
    document.documentElement.dataset.textSize=size;
    try{localStorage.setItem('followup-text-size',size);}catch(error){}
    paint();
  };
  anchor.insertAdjacentElement('afterend',font);
});
if (!('serviceWorker' in navigator)) return;
root.addEventListener('load', () => {
  navigator.serviceWorker.register('sw.js', {scope: './', updateViaCache: 'none'}).catch(() => {});
});
const standalone=root.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
if(standalone){document.documentElement.classList.add('is-app');try{localStorage.setItem(teacherInstallKey,'1')}catch(e){}return}
if(teacherPage&&!mobile)return;
let deferred=null;
function dismissed(){try{return teacherPage?localStorage.getItem(teacherInstallKey)==='1'||sessionStorage.getItem(teacherSnoozeKey)==='1':localStorage.getItem(KEY)==='1'}catch(e){return false}}
function close(remember){const b=document.getElementById('pwaHint');if(b)b.remove();if(remember){try{if(teacherPage)sessionStorage.setItem(teacherSnoozeKey,'1');else localStorage.setItem(KEY,'1')}catch(e){}}}
function banner(text,label,action){
  if(dismissed()||document.getElementById('pwaHint')||!document.body)return;
  const b=document.createElement('div');b.id='pwaHint';b.className='pwa-hint';b.setAttribute('role','dialog');b.setAttribute('aria-label','تثبيت المنصة');
  b.style.position='static';b.style.margin='12px auto';
  b.innerHTML='<img src="assets/icon-192.png" alt=""><p></p><div><button type="button" class="pwa-go"></button><button type="button" class="pwa-close" aria-label="إغلاق">×</button></div>';
  b.querySelector('p').textContent=text;
  const go=b.querySelector('.pwa-go');if(action){go.textContent=label;go.onclick=action}else go.remove();
  b.querySelector('.pwa-close').onclick=()=>close(true);
  const main=document.querySelector('main, .wrap');
  if(main)main.prepend(b);else document.body.prepend(b);
  if(!teacherPage)setTimeout(()=>close(true),18000);
}
root.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;
  banner('ثبّت المنصة على جوالك لتفتحها من الشاشة الرئيسية مثل التطبيق.','تثبيت',async()=>{const p=deferred;deferred=null;close(true);if(p){try{await p.prompt();const choice=await p.userChoice;if(teacherPage&&choice.outcome==='accepted')localStorage.setItem(teacherInstallKey,'1')}catch(err){}}});
});
root.addEventListener('appinstalled',()=>{try{localStorage.setItem(teacherInstallKey,'1')}catch(e){}close(true)});
if(ios)root.addEventListener('load',()=>setTimeout(()=>banner('لتثبيت المنصة على الآيفون: اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية».'),2500));
})(window);
