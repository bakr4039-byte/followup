/* Interactive selections use only the private source document and explicit roster aliases. */
(function(root){'use strict';const DAYS=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'];
const norm=s=>String(s||'').normalize('NFKC').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/[\sـ\u064b-\u065f]/g,'');
function rosterKey(person,roster=[]){if(!person||person.needsReview||!person.name)return null;if(person.teacherKey){const exact=roster.filter(r=>r.canonical===person.teacherKey);return exact.length===1?exact[0].canonical:null}const n=norm(person.name),matches=roster.filter(r=>[r.canonical,...(r.aliases||[])].some(a=>norm(a)===n));return matches.length===1?matches[0].canonical:null}
function cells(b,{type='weekly',week=1,shift='morning',day=0,grade='third'}={}){if(!b)return [];const out=[],w=b.weeks.find(w=>w.number===Number(week));if(type==='weekly'){if(!w)return [];for(const part of shift==='all'?['morning','evening']:[shift]){if(!['morning','evening'].includes(part))continue;w[part].forEach((person,i)=>out.push({path:['weeks',b.weeks.indexOf(w),part,i],person,canonical:rosterKey(person,b.roster),kind:'weekly',part,title:part==='morning'?'مناوبة صباحية':'مناوبة مسائية',place:i===0?'مدخل الطلاب':'مدخل الإدارة',days:'جميع أيام الأسبوع',week:w,page:w.page,position:i+1}))}return out}
const key=['first','second','first-second'].includes(grade)?'first-second':grade;for(const t of b.recess.filter(t=>key==='all'||t.key===key)){for(const r of t.rows){for(let d=0;d<5;d++){if(day!==''&&day!=null&&d!==Number(day))continue;r.days[d].forEach((person,i)=>out.push({path:['recess',b.recess.indexOf(t),'rows',t.rows.indexOf(r),'days',d,i],person,canonical:rosterKey(person,b.roster),kind:'recess',part:t.key,title:t.title,place:r.place,day:d,dayLabel:DAYS[d],time:t.time,page:t.page,position:i+1,week:w}))}}}return out}
function dayCells(board,date,day){
  if(!board||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isInteger(day)||day<0||day>4)return [];
  const week=activeWeek(board,new Date(date+'T12:00:00+03:00'));
  if(week===null)return [];
  return [...cells(board,{week,shift:'all'}),...cells(board,{type:'recess',week,day,grade:'all'})].map(cell=>{
    const original=cell.canonical,key=cell.path.join('_');
    const replacement=board.dailyCoverage?.[date]?.[key];
    if(!replacement)return {...cell,key,original,date};
    return {...cell,key,original,date,canonical:replacement,person:{name:replacement,needsReview:false,teacherKey:replacement}};
  });
}
function mine(b,profile,filters){if(!profile||profile.active===false)return [];const keys=[profile.scheduleName,profile.name].filter(Boolean).map(norm);return (filters.date?dayCells(b,filters.date,filters.day):cells(b,filters)).filter(c=>c.canonical&&!c.person.needsReview&&keys.includes(norm(c.canonical)))}
function activeWeek(b,date=new Date()){try{const parts=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura',{timeZone:'Asia/Riyadh',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(date),v={};parts.forEach(p=>v[p.type]=p.value);const now=[v.year,v.month,v.day].map(n=>String(n).padStart(2,'0')).join('/'),key=s=>s.split('/').map(n=>n.padStart(2,'0')).join('/');return b.weeks.find(w=>key(w.from)<=now&&key(w.to)>=now)?.number??null}catch{return null}}
function defaultWeek(b, date) { return activeWeek(b, date) ?? 1; }
function whatsapp(phone,c,{todayDay=-1,currentWeek=null}={}){if(!c?.canonical||!c.person.name||c.person.needsReview)return null;let n=String(phone||'').replace(/[\s()+-]/g,'');if(/^05\d{8}$/.test(n))n='966'+n.slice(1);if(!/^9665\d{8}$/.test(n))return null;const current=c.week?.number===Number(currentWeek),today=current&&todayDay>=0&&todayDay<5&&(c.kind==='weekly'||todayDay===c.day);let message='السلام عليكم أستاذ/ '+c.canonical+'\n'+(today?'تذكير بمناوبتكم اليوم '+DAYS[todayDay]:'تذكير بالمناوبة')+'\nالنوع: '+c.title+'\nالمكان: '+c.place;if(c.kind==='weekly')message+='\nالأيام: جميع أيام الأسبوع';else message+='\nاليوم: '+c.dayLabel;const time=root.SchoolTimetable?.onsiteDutyTime(c.part)||c.time;if(time)message+='\nالوقت: '+time;if(c.week)message+='\nالأسبوع '+c.week.label+' ('+c.week.from+' إلى '+c.week.to+' هـ)';message+='\nيرجى الاطلاع على المناوبة من حسابكم:\nhttps://bakr4039-byte.github.io/followup/login.html\nشاكرين تعاونكم.';return 'https://wa.me/'+n+'?text='+encodeURIComponent(message)}
const api={norm,rosterKey,cells,dayCells,mine,activeWeek,defaultWeek,whatsapp,DAYS};root.DutyFields=api;if(typeof module==='object')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
