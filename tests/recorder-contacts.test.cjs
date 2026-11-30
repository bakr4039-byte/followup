const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');

test('legacy recorder accounts see the manager-only notice without fetching staff contacts',async()=>{
  const elements=new Map(),reads=[],notices=[];
  let authChange,loggedOut=false;
  const getElementById=id=>{
    if(!elements.has(id))elements.set(id,{after:(...nodes)=>notices.push(...nodes)});
    return elements.get(id);
  };
  const auth={onAuthStateChanged:callback=>authChange=callback,signOut:()=>{loggedOut=true;}};
  const db={doc:path=>{
    reads.push(path);
    return {get:async()=>({exists:true,data:()=>({active:true})})};
  }};
  const firebase={initializeApp:()=>({}),auth:()=>auth,firestore:()=>db};
  const context={window:{FIREBASE_CONFIG:{}},document:{getElementById,createElement:()=>({})},FollowupAppCheck:{activate(){}},firebase};
  vm.runInNewContext(fs.readFileSync('accountability-recorder.js','utf8'),context);
  await authChange({uid:'sample'});
  assert.deepEqual(reads,['accountabilityRecorders/sample']);
  assert.equal(getElementById('recLogin').hidden,true);
  assert.match(notices[0].textContent,/مدير المنصة/);
  notices[1].onclick();
  assert.equal(loggedOut,true);
});
