/* Service worker registration, automatic page refresh, and installation prompts. */
(function(root){'use strict';
if (!root.document) return;
const KEY='pwaHintDismissed';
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
  if (Date.now() < nextRefresh || document.hidden || navigator.onLine === false ||
      edited || canEdit(document.activeElement) || document.querySelector('dialog[open]')) return;
  nextRefresh = Date.now() + refreshInterval;
  root.location.reload();
}

root.setInterval(refreshWhenIdle, refreshInterval);
document.addEventListener('visibilitychange', refreshWhenIdle);
root.addEventListener('online', refreshWhenIdle);
document.addEventListener('focusout', () => root.setTimeout(refreshWhenIdle, 0));

if (!('serviceWorker' in navigator)) return;
root.addEventListener('load', () => {
  navigator.serviceWorker.register('sw.js', {scope: './', updateViaCache: 'none'}).catch(() => {});
});
const standalone=root.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
if(standalone){document.documentElement.classList.add('is-app');return}
let deferred=null;
function dismissed(){try{return localStorage.getItem(KEY)==='1'}catch(e){return false}}
function close(remember){const b=document.getElementById('pwaHint');if(b)b.remove();if(remember){try{localStorage.setItem(KEY,'1')}catch(e){}}}
function banner(text,label,action){
  if(dismissed()||document.getElementById('pwaHint')||!document.body)return;
  const b=document.createElement('div');b.id='pwaHint';b.className='pwa-hint';b.setAttribute('role','dialog');b.setAttribute('aria-label','تثبيت المنصة');
  b.innerHTML='<img src="assets/icon-192.png" alt=""><p></p><div><button type="button" class="pwa-go"></button><button type="button" class="pwa-close" aria-label="إغلاق">×</button></div>';
  b.querySelector('p').textContent=text;
  const go=b.querySelector('.pwa-go');if(action){go.textContent=label;go.onclick=action}else go.remove();
  b.querySelector('.pwa-close').onclick=()=>close(true);
  document.body.append(b);
}
root.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;
  banner('ثبّت المنصة على جوالك لتفتحها من الشاشة الرئيسية مثل التطبيق.','تثبيت',async()=>{const p=deferred;deferred=null;close(false);if(p){p.prompt();try{await p.userChoice}catch(err){}}});
});
root.addEventListener('appinstalled',()=>close(true));
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
if(ios)root.addEventListener('load',()=>setTimeout(()=>banner('لتثبيت المنصة على الآيفون: اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية».'),2500));
})(window);
