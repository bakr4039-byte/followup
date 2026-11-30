const {test}=require('node:test');const a=require('node:assert/strict');globalThis.WeekModes=require('../week-modes.js');const O=require('../onsite-schedule.js');
const w='2026-11-08',data={classes:[{id:'g1-s1',grade:1,section:1},{id:'g2-s2',grade:2,section:2}],lessons:[{day:0,period:1,classId:'g1-s1',subject:'رياضيات',scheduleName:'معلم أ'},{day:1,period:2,classId:'g1-s1',subject:'علوم',scheduleName:'معلم أ'},{day:1,period:3,classId:'g2-s2',subject:'إنجليزي',scheduleName:'معلم ب'}]};
test('the manager mode selects onsite lessons for the same week/day; remote defaults stay remote',()=>{a.equal(O.lessons(data,{},w).length,0);a.equal(O.lessons(data,{[w]:'remote'},w).length,0);a.equal(O.lessons(data,{[w]:'onsite'},w).length,3);const modes={[w]:{mode:'onsite',days:{1:'remote'}}};a.deepEqual(O.lessons(data,modes,w).map(l=>l.day),[0]);a.equal(O.lessons(data,modes,'2026-11-15').length,0)});
test('each teacher sees only their own lessons on onsite days, and filters keep class identities',()=>{const modes={[w]:{mode:'remote',days:{1:'onsite'}}};const mine=O.lessons(data,modes,w,{teacher:'معلم أ'});a.equal(mine.length,1);a.equal(mine[0].slot,1);a.equal(mine[0].mode,'onsite');a.equal(mine[0].cls,'g1-s1');a.match(mine[0].id,/^onsite-/);a.equal(O.lessons(data,modes,w,{teacher:'معلم ب',classId:'g1-s1'}).length,0);a.equal(O.lessons(data,modes,w,{day:0}).length,0)});
test('onsite cards use the existing layouts without remote controls, fabricated times or observation links',()=>{const rows=O.lessons(data,{[w]:'onsite'},w);const html=O.timeline(rows);a.match(html,/slot-cards/);a.match(html,/الأول الثانوي/);a.doesNotMatch(html,/data-open|6:30|لم تُرصد|دخول الحصة/);const card=O.teacherCard({...rows[0],subj:'<script>x</script>'},{n:'الأحد',h:'1448/5/28'});a.match(card,/&lt;script&gt;/);a.doesNotMatch(card,/عرض تفاصيل التقرير|<script>/)});
test('live onsite source is cleared on sign-out, stale snapshots cannot restore it',()=>{let authCb,snapCb,closed=0,authClosed=0;const seen=[];const stop=O.watch({doc:path=>{a.equal(path,'config/subs-onsite-data');return {onSnapshot:cb=>{snapCb=cb;return()=>closed++}}}},{onAuthStateChanged:cb=>{authCb=cb;return()=>authClosed++}},(...v)=>seen.push(v));authCb({uid:'one'});snapCb({exists:true,data:()=>data});a.equal(seen.at(-1)[0],data);const old=snapCb;authCb(null);a.deepEqual(seen.at(-1),[null,false,null]);old({exists:true,data:()=>data});a.equal(seen.at(-1)[0],null);a.equal(closed,1);stop();a.equal(authClosed,1)});

test('onsite absence coverage keeps original timetable intact and affects onsite days only',()=>{
  const coverage={1:{absent:['معلم أ'],assignments:{'g1-s1-d1-p2':'معلم ب'}}};
  a.deepEqual(O.coverageRows(data,coverage,1),[{id:'g1-s1-d1-p2',substitute:'معلم ب',teacher:'معلم أ'}]);
  const updated=O.withCoverage(data,coverage);
  a.equal(data.lessons[1].scheduleName,'معلم أ');
  a.equal(O.lessons(updated,{[w]:'onsite'},w,{teacher:'معلم أ',day:1}).length,0);
  a.equal(O.lessons(updated,{[w]:'onsite'},w,{teacher:'معلم ب',day:1}).length,2);
  a.equal(O.lessons(updated,{[w]:'remote'},w,{teacher:'معلم ب',day:1}).length,0);
});
