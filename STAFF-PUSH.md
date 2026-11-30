# نشر إشعارات المنسوبين

يحتاج النشر صلاحية إدارة مشروع Firebase المسمى `alsahafa-followup`، وتفعيل Cloud Functions وSecret Manager. استخدم Node.js 22.

1. ثبّت تبعيات الدوال باستخدام `npm ci --prefix functions`.
2. أنشئ زوج مفاتيح VAPID واحدًا باستخدام `npx --prefix functions web-push generate-vapid-keys --json`. احفظ المفاتيح خارج المستودع.
3. عيّن سر Firebase المسمى `FOLLOWUP_WEB_PUSH` باستخدام `firebase functions:secrets:set FOLLOWUP_WEB_PUSH --project alsahafa-followup`. قيمة السر كائن JSON يحتوي `publicKey` و`privateKey` و`subject`، والأخير عنوان `mailto:` لجهة إدارة المنصة.
4. انشر القواعد والفهرس والدالتين باستخدام `firebase deploy --only firestore:rules,firestore:indexes,functions --project alsahafa-followup`. انتظر اكتمال بناء الفهرس في Firestore.
5. أنشئ مستند `config/staffWebPush` في Firestore، وضع فيه حقل `publicKey` من نوع نص وبقيمة المفتاح العام نفسه. انشر تحديث واجهة المنصة عبر GitHub Pages.
6. من حساب منسوب تجريبي فعّل تنبيهات الجهاز، ثم أغلق صفحة المنصة. أرسل إشعارًا له وحده من حساب المدير وتحقق من وصوله وعزل محتواه عن حساب تجريبي آخر. كرر الاختبار على هاتف وكمبيوتر. على الآيفون، افتح تطبيق المنصة المثبّت على الشاشة الرئيسية ثم فعّل التنبيهات.

زر اختبار تنبيهات الجهاز يتحقق من العرض المحلي. اختبار الإرسال الموجّه مع إغلاق الصفحة هو الذي يتحقق من مسار Firebase إلى الجهاز.
