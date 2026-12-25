<div dir="rtl" align="center">
  <img src="shared/brand/logo@green.svg" alt="منصة الإمام الشاطبي — Shatibi" height="84" />

  <h1>منصة الإمام الشاطبي — Shatibi</h1>

  <p>
    <strong>منصة مفتوحة المصدر لحفظ القرآن الكريم بنظام التكرار المتباعد (FSRS) مع التفاعل المباشر على صفحات المصحف الشريف.</strong>
  </p>

  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>العربية</strong>
  </p>

  <p>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml/badge.svg" alt="Web CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml/badge.svg" alt="Notifications CI" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-PUNCDL%201.0-144E35.svg" alt="رخصة PUNCDL 1.0" /></a>
  </p>
</div>

---

<div dir="rtl">

## نظرة عامة

**منصة الإمام الشاطبي** (`neon-x-hub/shatibi`) برنامج مجاني ومفتوح المصدر لحفظ القرآن الكريم ومراجعته مباشرةً على صفحات المصحف الشريف. بدلاً من حفظ نصوص منفصلة، يتلو الحافظ ويُسمّع على صفحتي المصحف المتقابلتين مع إخفاء وكشف تدريجي للآيات، وجدولة ذكية بخوارزمية التكرار المتباعد (FSRS v5)، ودعم لعدّة روايات وأنظمة عدّ، مع التفسير والتلاوة والمتشابهات.

المستودع منظّم كـ **Monorepo** يضم تطبيق الويب وسطح المكتب (`apps/web`)، ومساحة تطبيق الجوال القادم بـ Flutter (`apps/mobile`)، والأصول والمخططات المشتركة (`shared/`)، ونظاماً مدمجاً للإصدارات والإشعارات عبر GitHub.

---

## المزايا الرئيسية

- **عرض المصحف بصفحتين متقابلتين**: تخطيط أصيل من اليمين إلى اليسار (`MushafSpreadViewer`) مع أقنعة SVG للآيات، وأوضاع كشف متعدّدة (يدوي، تلقائي موقوت، وكشف صوتي تجريبي)، وعلامات مرجعية للصفحات والآيات.
- **جدولة التكرار المتباعد (FSRS v5) وتقسيم القرآن**:
  - دعم **أثمان ورش** (٤٨٠ ثمناً مع مراعاة انقسام الآيات)، و**أرباع حفص** (٢٤٠ ربعاً)، والتقسيم الهجين، و**عدد الآيات الثابت**، و**صفحات المصحف**.
  - حدود يومية للبطاقات الجديدة، وتحديد ساعة بداية اليوم الدراسي، وتصدير/استيراد الأوراد.
- **دعم تعدّد الروايات واستيراد المصاحف (`.zip`)**:
  - مطابقة قياسية بين أنظمة العدّ (`kufi`، `madani_akhir`، `madani_awwal`، `makki`، `basri`، `shami`).
  - استيراد حزم مصاحف جديدة بصيغة `.zip` مع فحص آلي من ٦ مراحل لسلامة الأقنعة والآيات.
- **لوحة مساعدة للحفظ**: التفسير الميسّر وغيره، وتشغيل التلاوة الآية تلو الآية، وتحليل المتشابهات.
- **تخزين محلي أولاً وإعدادات متقدّمة (`/settings`)**:
  - **التخزين المؤقت على القرص**: حفظ صفحات المصاحف المستضافة سحابياً على القرص عند طلبها مع حذف الأقدم تلقائياً عند تجاوز الحد المحدّد (MB).
  - **تخصيص مجلد البيانات الأساسي**: فحص المجلدات، التهيئة بملف التعريف `shatibi.data.json`، أو نقل البيانات بأمان مع التحقق عبر `StorageProvider`.
- **إشعارات موحّدة عبر المنصات**:
  - زر إشعارات في الشريط العلوي مع مؤشر وجود إشعارات جديدة، يجلب التحديثات والإعلانات من [`notifications/notifications.json`](https://raw.githubusercontent.com/neon-x-hub/shatibi/main/notifications/notifications.json).

---

## هيكلة المستودع (Monorepo)

```text
shatibi/
├── apps/
│   ├── web/                    # تطبيق الويب (Next.js 15 / React 19 / TypeScript)
│   └── mobile/                 # تطبيق الجوال القادم (Flutter)
├── shared/
│   ├── brand/                  # الشعارات، لوحة الألوان، والوسائط المشتركة
│   ├── schemas/                # مخططات JSON (مثل notification.schema.json)
│   └── scripts/                # سكربتات تجهيز البيانات الثابتة
├── notifications/
│   ├── notifications.json      # ملف الإشعارات الموحّد على GitHub Raw
│   └── manual/                 # إشعارات يدوية اختيارية
├── .releases/
│   ├── pending/                # ملفات التغييرات والإشعارات المعلّقة
│   ├── archive/                # أرشيف الإصدارات المنفّذة
│   └── notes/                  # ملاحظات الإصدار لكل وسم (Tag)
├── scripts/release/            # أداة خفيفة لإدارة الإصدارات وسجل التغييرات والإشعارات
└── .github/workflows/          # مسارات CI/CD وفحص الإشعارات والإصدار التلقائي
```

---

## التشغيل السريع (تطبيق الويب)

### المتطلبات
- **Node.js** `22+` (أو `20+`) و **npm**

### التثبيت والتشغيل

```bash
git clone https://github.com/neon-x-hub/shatibi.git
cd shatibi/apps/web
npm install
npm run dev
```

ثم افتح [http://localhost:3000](http://localhost:3000). عند التشغيل الأول، يُهيّئ التطبيق مجلد `apps/web/data/` تلقائياً مع ملف `shatibi.data.json` ويستورد المصاحف المدمجة (مصحف الشاذلي وطبعات مجمع الملك فهد لروايات حفص وورش وقالون وشعبة).

### أوامر الجذر

```bash
npm run web:dev                 # تشغيل خادم التطوير
npm run web:typecheck           # فحص الأنواع (tsc --noEmit)
npm run web:test                # تشغيل اختبارات Vitest
npm run web:build               # بناء نسخة الإنتاج
npm run validate:notifications  # التحقق من صحة الإشعارات وملفات .releases/pending
npm run test                    # تشغيل جميع الفحوصات والاختبارات
```

---

## المساهمة والترخيص

نرحّب بجميع المساهمات البرمجية والتصميمية وتوثيق المصاحف. يُرجى الاطّلاع على ملف [CONTRIBUTING.md](./CONTRIBUTING.md) قبل إرسال طلب دمج (Pull Request).

هذا البرنامج متاح للاستخدام الشخصي وغير التجاري بموجب [رخصة الاستخدام الشخصي والتوزيع غير التجاري (PUNCDL 1.0)](./LICENSE).

</div>
