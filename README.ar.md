<div dir="rtl" align="center">
  <img src="shared/brand/logo@green.svg" alt="منصة الإمام الشاطبي — Shatibi" height="84" />

  <h1>منصة الإمام الشاطبي — Shatibi</h1>

  <p>
    <strong>منصة مفتوحة المصدر تعمل محلياً لحفظ القرآن الكريم على الويب والجوال بنظام التكرار المتباعد (FSRS v5)، والتفاعل المباشر على صفحات المصحف الشريف، والتسميع الصوتي الذكي دون إنترنت.</strong>
  </p>

  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>العربية</strong>
    &nbsp;•&nbsp;
    <a href="https://shatibi.mmmo.dev"><strong>الموقع الرسمي ومركز التحميل (shatibi.mmmo.dev)</strong></a>
    &nbsp;•&nbsp;
    <a href="https://github.com/neon-x-hub/shatibi/releases"><strong>إصدارات GitHub</strong></a>
  </p>

  <p>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml/badge.svg" alt="Web CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/mobile-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/mobile-ci.yml/badge.svg" alt="Mobile CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml/badge.svg" alt="Notifications CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/pages.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/pages.yml/badge.svg" alt="Showcase Pages" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-PUNCDL%201.0-144E35.svg" alt="رخصة PUNCDL 1.0" /></a>
  </p>
</div>

---

<div dir="rtl">

## نظرة عامة

**منصة الإمام الشاطبي** (`neon-x-hub/shatibi`) برنامج مجاني يعمل محلياً لحفظ القرآن الكريم ومراجعته مباشرةً على صفحات المصحف الشريف. بدلاً من حفظ بطاقات نصية منفصلة، يتلو الحافظ ويُسمّع على صفحات المصحف مع إخفاء وكشف تدريجي للآيات، وجدولة ذكية بخوارزمية التكرار المتباعد (FSRS v5)، ودعم لعدّة روايات وأنظمة عدّ، مع التفسير والتلاوة والمتشابهات والتسميع الصوتي بالذكاء الاصطناعي على الجهاز نفسه.

المستودع منظّم كـ **Monorepo** يضمّ:

- **`apps/web`** (`v0.1.1`) — تطبيق الويب وسطح المكتب المحلي بـ Next.js 15 / React 19 / TypeScript.
- **`apps/mobile`** (`v0.1.1`) — تطبيق الجوال بـ Flutter (حزم Android APK موقّعة ومنشورة عبر GitHub Releases، مع تهيئة مشروع iOS للبناء عبر Xcode على macOS).
- **`apps/showcase`** — الموقع التعريفي ومركز التحميل المباشر المنشور عبر GitHub Pages على [`https://shatibi.mmmo.dev`](https://shatibi.mmmo.dev).
- **`shared/`** — الشعارات والأصول المشتركة، والفيديو التوضيحي، ومخططات JSON، وسكربتات تجهيز البيانات الثابتة.
- **`notifications/`** و **`.releases/`** و **`scripts/release/`** و **`.github/workflows/`** — نظام مدمج ومستقل لإدارة الإصدارات وسجلّات التغيير وبناء حزم Android والإشعارات الموحّدة.

---

## لقطات من الواجهات

<table>
  <tr>
    <th align="center">الويب — عرض المصحف بصفحتين</th>
    <th align="center">الويب — لوحة الآية والمتشابهات</th>
    <th align="center">الويب — الإحصائيات والتوقعات</th>
  </tr>
  <tr>
    <td align="center"><img src="apps/showcase/assets/screenshots/web/mushaf_preview.webp" alt="عرض صفحتين متقابلتين من المصحف على الويب" width="280" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/web/ayah_info_panel.webp" alt="لوحة معلومات الآية والمتشابهات على الويب" width="280" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/web/deck_stats.webp" alt="إحصائيات الورد وتوقعات المراجعة على الويب" width="280" /></td>
  </tr>
  <tr>
    <th align="center">أندرويد — شاشة التسميع والأقنعة</th>
    <th align="center">أندرويد — لوحة الأوراد اليومية</th>
    <th align="center">أندرويد — المصاحف الخمسة المدمجة</th>
  </tr>
  <tr>
    <td align="center"><img src="apps/showcase/assets/screenshots/mobile/playground.webp" alt="شاشة التسميع التفاعلي على الأندرويد" width="170" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/mobile/deck_list.webp" alt="لوحة الأوراد والمراجعة اليومية على الأندرويد" width="170" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/mobile/mushaf_list.webp" alt="المصاحف الخمسة المدمجة على الأندرويد" width="170" /></td>
  </tr>
</table>

---

## المزايا الرئيسية

- **تصفّح المصحف والتسميع التفاعلي**:
  - عرض أصيل من اليمين إلى اليسار بصفحتين متقابلتين على الويب (`MushafSpreadViewer`) وواجهة قراءة عمودية تفاعلية على الجوال (`MushafPageCanvas`).
  - توحيد أبعاد صفحات المصحف المتفاوتة داخل إطار الصفحة الثابت، ودمج أقنعة الآيات متعددة الأسطر في مسار خارجي موحّد دون خطوط فاصلة داخلية.
  - أوضاع كشف متعدّدة: كشف يدوي بالنقر، كشف تلقائي موقوت، و**كشف صوتي تجريبي بالذكاء الاصطناعي على الجهاز** عبر نموذج **Whisper-Tajweed INT8** (`Hisnlabs/tajweed-v2`) باستخدام ONNX Runtime (`onnxruntime-web` على الويب و`onnxruntime` على الجوال) لروايتي حفص وورش دون الحاجة إلى خادم خارجي.
  - علامات مرجعية للصفحات والآيات.
- **٥ مصاحف مدمجة بأغلفتها واستيراد حزم `.zip`**:
  - تُزرع تلقائياً عند التشغيل الأول في الويب والجوال:
    - **مصحف الشاذلي** (`mushaf-ashathili-warsh`) — ورش عن نافع (العدّ الكوفي، ٦٠٦ صفحات)
    - **مصحف المدينة (مجمع الملك فهد)** (`kfqc-hafs`) — حفص عن عاصم (٦٠٤ صفحات متجهة SVG)
    - **مصحف المدينة (مجمع الملك فهد)** (`kfqc-warsh`) — ورش عن نافع (العدّ المدني الأخير)
    - **مصحف المدينة (مجمع الملك فهد)** (`kfqc-qalon`) — قالون عن نافع (العدّ المدني الأخير)
    - **مصحف المدينة (مجمع الملك فهد)** (`kfqc-shubah`) — شعبة عن عاصم (العدّ الكوفي)
  - مطابقة قياسية بين أنظمة العدّ (`kufi`، `madani_akhir`، `madani_awwal`، `makki`، `basri`، `shami`).
  - استيراد حزم مصاحف إضافية بصيغة `.zip` مع فحص آلي من ٦ مراحل لسلامة الأقنعة والآيات.
- **جدولة FSRS v5 وأوضاع الدراسة المخصّصة**:
  - تقسيم القرآن وفق **أثمان ورش** (٤٨٠ ثمناً مع مراعاة انقسام الآيات)، و**أرباع حفص** (٢٤٠ ربعاً)، والتقسيم الهجين، و**عدد الآيات الثابت**، و**نطاق صفحات المصحف**.
  - حدود يومية للبطاقات الجديدة، وتحديد ساعة بداية اليوم الدراسي، وتجميد/دفن البطاقات، وأوضاع دراسة مخصّصة (زيادة بطاقات اليوم، المراجعة الاستباقية، تركيز المواضع المتعثرة، ومراجعة نطاق أحزاب).
  - إحصائيات تفصيلية لتوزيع حالات البطاقات، وتوقّعات المراجعة لـ ١٤ أو ٣٠ أو ٦٠ يوماً، وسجل النشاط السنوي.
  - تصدير واستيراد حزم الأوراد بصيغة `.json` متوافقة بالكامل بين الويب والجوال مع حفظ سجل المراجعة.
- **لوحة مساعدة للحفظ**:
  - عرض **التفسير** بعدّة لغات، وتشغيل **التلاوة** الآية تلو الآية (وفق الرواية، مع التشغيل التلقائي والسرعة والتكرار ومستوى الصوت)، ونسخ نص الآية، وتحليل **المتشابهات** مع إبراز الكلمات المشتركة.
- **تخزين محلي أولاً وذاكرة تخزين مؤقت محدّدة السعة**:
  - **على الويب**: واجهة `StorageProvider` قابلة للتوسيع (افتراضياً `SegmonStorageProvider`) وإعدادات مجلد البيانات الأساسي (`db/`، `mushafs/`، `cache/`، وملف `shatibi.data.json`) في صفحة `/settings` مع فحص المجلد وتهيئته ونقله بأمان.
  - **على الجوال**: تخزين محلي عبر **SQLite** (`sqflite`) وحزم المصاحف على نظام الملفات (`MushafPackageStore`).
  - **التخزين المؤقت على القرص**: حفظ صفحات المصاحف البعيدة محلياً عند طلبها مع حذف الأقدم تلقائياً (LRU) عند تجاوز الحد المحدّد بالميجابايت (٢٥٠ MB افتراضياً).
- **إشعارات موحّدة عبر المنصات**:
  - واجهة إشعارات تجلب التحديثات والإعلانات من [`notifications/notifications.json`](https://raw.githubusercontent.com/neon-x-hub/shatibi/main/notifications/notifications.json) مع تصفية حسب المنصة (`web`، `desktop`، `mobile`، `all`) ونطاق الإصدار.

---

## هيكلة المستودع (Monorepo)

```text
shatibi/
├── apps/
│   ├── web/                    # تطبيق الويب وسطح المكتب (Next.js 15 / React 19 / TypeScript)
│   ├── mobile/                 # تطبيق الجوال (Flutter — Android و iOS، مع SQLite و ONNX)
│   └── showcase/               # الموقع التعريفي ومركز التحميل (GitHub Pages: shatibi.mmmo.dev)
├── shared/
│   ├── brand/                  # الشعارات، لوحة الألوان، والأصول التوضيحية المشتركة
│   ├── schemas/                # مخططات JSON (مثل notification.schema.json)
│   └── scripts/                # سكربتات تجهيز البيانات الثابتة
├── notifications/
│   ├── notifications.json      # ملف الإشعارات الموحّد على GitHub Raw
│   └── manual/                 # إشعارات يدوية اختيارية
├── .releases/
│   ├── pending/                # ملفات التغييرات والإشعارات المعلّقة
│   ├── archive/                # أرشيف الإصدارات المنفّذة
│   └── notes/                  # ملاحظات الإصدار لكل وسم (Tag)
├── scripts/release/            # أداة خفيفة لإدارة الإصدارات ومزامنة الجوال والإشعارات
└── .github/workflows/          # مسارات CI للويب والجوال والإشعارات ونشر الموقع والإصدارات
```

---

## البدء والتشغيل

### أولاً: تطبيق الجوال (Android و iOS)

#### تحميل حزم Android APK الجاهزة

يمكن تحميل حزم أندرويد الموقّعة مع ملف التحقق `SHA256SUMS.txt` مباشرةً من [`https://shatibi.mmmo.dev`](https://shatibi.mmmo.dev) أو من صفحة [إصدارات GitHub](https://github.com/neon-x-hub/shatibi/releases):

- `shatibi-mobile-v<version>-arm64-v8a.apk` — النسخة الموصى بها لمعظم الهواتف الحديثة
- `shatibi-mobile-v<version>-armeabi-v7a.apk` — للأجهزة الأقدم (32-bit ARM)
- `shatibi-mobile-v<version>-universal.apk` — الحزمة الشاملة لجميع المعماريات

> **ملاحظة حول iOS:** تهيئة مشروع iOS متوفرة داخل `apps/mobile/ios/`، غير أن توزيع ملف `.ipa` مباشرةً يتطلّب التوقيع عبر جهاز Mac وعضوية مطوّري Apple. يمكن للمطوّرين البناء والتشغيل مباشرةً من `apps/mobile/` باستخدام Xcode.

#### البناء والتشغيل من المصدر (`apps/mobile`)

المتطلبات: **Flutter** `3.24.4` (Dart `^3.5.4`) و Android SDK أو Xcode.

```bash
git clone https://github.com/neon-x-hub/shatibi.git
cd shatibi/apps/mobile
flutter pub get
flutter run
```

أوامر التحقق داخل `apps/mobile`:

```bash
dart format --output=none --set-exit-if-changed .
flutter analyze
flutter test
```

---

### ثانياً: تطبيق الويب وسطح المكتب (`apps/web`)

#### المتطلبات

- **Node.js** `22+` (أو `20+`) و **npm**

#### التثبيت والتشغيل

```bash
git clone https://github.com/neon-x-hub/shatibi.git
cd shatibi/apps/web
npm install
npm run dev
```

ثم افتح [http://localhost:3000](http://localhost:3000). عند التشغيل الأول، يُهيّئ التطبيق مجلد `apps/web/data/` تلقائياً مع ملف `shatibi.data.json` ويستورد المصاحف الخمسة المدمجة.

#### أوامر الجذر

من المجلد الرئيسي للمستودع:

```bash
npm run web:dev                 # تشغيل خادم التطوير
npm run web:typecheck           # فحص الأنواع (tsc --noEmit)
npm run web:test                # تشغيل اختبارات Vitest
npm run web:build               # بناء نسخة الإنتاج
npm run prepare:data            # إعادة تجهيز بيانات القرآن والقراءات والمتشابهات الثابتة
npm run validate:notifications  # التحقق من صحة الإشعارات وملفات .releases/pending
npm run test                    # تشغيل فحوصات الإشعارات والأنواع واختبارات الويب
```

---

## متغيرات البيئة الاختيارية (`apps/web`)

| المتغير | القيمة الافتراضية | الوصف |
| --- | --- | --- |
| `SHATIBI_DATA_DIR` | `apps/web/data` (أو `.shatibi-paths.json`) | يحدّد ويثبّت مسار مجلد البيانات الأساسي. |
| `SHATIBI_STORAGE_MEDIUM` | `segmon` | يختار مزوّد التخزين المسجّل (`StorageProvider`). |
| `SHATIBI_NOTIFICATIONS_URL` | رابط GitHub Raw لملف `notifications/notifications.json` | يغيّر مصدر خلاصة الإشعارات (مفيد للاختبار المحلي). |

---

## البنية المعمارية (Architecture)

يتّبع كلّ من `apps/web/src/` و `apps/mobile/lib/` **البنية النظيفة / السداسية (Clean / Hexagonal Architecture)**:

- **`domain/`** — الكيانات الأساسية، عقود جدولة FSRS، قواعد تقسيم القرآن والمطابقة بين أنظمة العدّ، مخطط الأقنعة، عقود `StorageProvider` و `MushafPackageStore`، ومطابقة التلاوة، وتصفية الإشعارات.
- **`application/`** — تنسيق حالات الاستخدام (`DeckApplicationService` / `deck_service`) وترميز تصدير واستيراد الأوراد بصيغة `.json`.
- **`infrastructure/`** — المحوّلات التنفيذية:
  - **الويب**: `SegmonStorageProvider` وسجل المزوّدين، و`FileSystemMushafPackageStore`، و`MushafPageDiskCache`، ومستورد حزم ZIP، وعامل Whisper-Tajweed على `onnxruntime-web`، ومحرك FSRS.
  - **الجوال**: `SqliteStorageProvider` (`sqflite`)، و`FileSystemMushafPackageStore`، و`MushafDiskCache`، ومستورد حزم ZIP والزراعة التلقائية، ومحرك Whisper-Tajweed على `onnxruntime`، ومحرك FSRS.
- **`presentation/`** (و `app/` في الويب والجوال) — الشاشات، عارض صفحات المصحف والأقنعة، لوحة التفسير والتلاوة والمتشابهات، ونقاط API في نسخة الويب.

لإضافة `StorageProvider` جديد في نسخة الويب (مثل SQLite أو التخزين السحابي)، نفّذ الواجهة في `apps/web/src/domain/storage/provider.ts` وسجّله في `apps/web/src/infrastructure/storage/registry.ts`.

---

## مسار الإصدارات والإشعارات

يعتمد المشروع أداة خفيفة لإدارة الإصدارات في `scripts/release/` دون تبعيات خارجية:

1. **إنشاء ملف تغيير أو إعلان**:
   ```bash
   npm run release:new -- --app=web --bump=minor --notify
   ```
   يمكن تمرير `--app=mobile` أو `--app=all`، أو استخدام `bump: none` للإعلانات دون رفع رقم الإصدار، ثم تعديل الملف الناتج في `.releases/pending/`.
2. **التحقق محلياً**:
   ```bash
   npm run validate:notifications
   ```
3. **تجهيز طلب دمج الإصدار (Release PR)**:
   بتشغيل مسار **Prepare Release PR** على GitHub (`workflow_dispatch`) أو تشغيل `npm run release` محلياً، تُحدّث أرقام الإصدارات (`apps/web/package.json` و `apps/mobile/pubspec.yaml` ومزامنة `mobileAppVersion`)، وملفات `CHANGELOG.md`، وملف `notifications/notifications.json`، وتُنقل الملفات المعلّقة إلى `.releases/archive/` مع إنشاء `.releases/notes/<tag>.md`.
4. **النشر التلقائي**:
   دمج طلب الإصدار في `main` يشغّل `.github/workflows/publish-release.yml` للتحقق من بناء الويب، وبناء حزم Android APK الموقّعة (المقسّمة والشاملة مع `.aab` و`SHA256SUMS.txt`)، وإنشاء الوسوم ونشر الإصدارات على GitHub Releases.

راجع [`.releases/README.md`](./.releases/README.md) لمعرفة جميع خيارات الترويسة.

---

## المساهمة والترخيص

نرحّب بجميع المساهمات البرمجية والتصميمية وتوثيق المصاحف. يُرجى الاطّلاع على ملف [CONTRIBUTING.md](./CONTRIBUTING.md) قبل إرسال طلب دمج (Pull Request).

هذا البرنامج متاح للاستخدام الشخصي وغير التجاري بموجب [رخصة الاستخدام الشخصي والتوزيع غير التجاري (PUNCDL 1.0)](./LICENSE).

</div>
