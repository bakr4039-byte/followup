/* Load PDF tools only when a document action needs them. */
(function(root){
  'use strict';
  const scripts={
    html2canvas: ['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H'],
    jspdf: ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk'],
    PDFLib: ['https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js', 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI'],
    pdfjsLib: ['https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e'],
  };
  const pending=new Map();
  function load(name){
    if(root[name])return Promise.resolve(root[name]);
    if(pending.has(name))return pending.get(name);
    const [url,integrity]=scripts[name];
    const script=document.createElement('script');
    script.src=url;
    script.integrity=integrity;
    script.crossOrigin='anonymous';
    const done=new Promise((resolve,reject)=>{
      const failed=()=>{
        pending.delete(name);
        script.remove();
        reject(new Error('تعذّر تحميل أدوات PDF. تحقّق من الاتصال ثم حاول مرة أخرى.'));
      };
      script.onload=()=>{if(root[name])resolve(root[name]);else failed();};
      script.onerror=failed;
    });
    pending.set(name,done);
    document.head.append(script);
    return done;
  }
  root.loadDocumentLibraries=(...names)=>Promise.all(names.map(load));
})(window);
