# سفر (مكتبة سفر) — دليل المشروع لـ Claude

هذا الملف يُحمَّل تلقائيًا في أي محادثة يكون فيها المستودع `safarlibrary/satr`. اقرأه قبل أي تعديل.

## القواعد الدائمة
- اللغة: العربية، واجهة RTL، والجوال أولًا. اللهجة في النصوص قريبة من السعودية، مختصرة وواضحة.
- التصميم: هوية سفر (أخضر `#3f7963`، خط Baloo Bhaijaan 2، خطوط ظل صلبة وحدود حبر). ما نخترع ستايل جديد، نستخدم كلاسات `panel` و`btn` و`chip` و`tag` الموجودة في `src/styles/index.css`.
- الرفع على قيت هب: `main` هو الأساس وVercel مربوط عليه. ارفع فقط لما المستخدم يطلب، وما تستخدم force push. لا تلمس مستودع `ballsmar-oss/Safar-studio` القديم.
- حساب العميل: الدخول بجوال + رقم سري بدون رمز (`/api/auth/register|login`، scrypt)، وخيار رمز SMS للنسيان. جلسة الرقم السري «غير موثّقة» وما تشوف إلا الطلبات اللي سوّتها وهي داخلة (`orders.customer_id`)، وجلسة SMS توثّق الجوال وتشوف كل طلبات الرقم. ما فيه استرجاع للرقم السري إلا برمز SMS.
- الدفع الإلكتروني: بوابتان، طويق باي (`server/integrations/tuwaiqpay.js`) وميسّر، وإذا الاثنتين مفعّلتين يستخدم الموقع طويق باي (`onlineProvider()`). طويق باي: دخول ← توكن ← فاتورة بمرجع `transactionId:billId` محفوظ في `paymentRef`، والدفع يتأكد من الـ Webhook فقط (`POST /api/payments/tuwaiqpay/webhook`، هيدر السر الافتراضي `x-signature`، ونطابق المعرّفين والمبلغ)، ورجوع العميل ما يعتمد الدفع. وثائقهم v1.2 ما فيها استعلام عن حالة الفاتورة. للاختبار المحلي `TUWAIQPAY_API_BASE` يحوّل لسيرفر وهمي.
- الخصوصية: أدوات الطالب تشتغل داخل المتصفح بدون رفع ملفات. الاستثناءان: زر الاقتراحات الذكية (يرسل النص للسيرفر ثم للمزوّد)، وأداة «Word وPowerPoint إلى PDF» (`server/routes/convert.js`، ترفع الملف للسيرفر وتمسحه فور التحويل، وعليها تنبيه خصوصية ظاهر). تحتاج LibreOffice على السيرفر: `deploy/install-converter.sh`. لا تضيف شي يرفع ملفات الطالب بدون ما تغيّر عبارة الخصوصية.
- الصدق: قل بوضوح حدود أي أداة (مثلًا PDF القوالب صور، الضغط القوي يحوّل النص لصور). لا تقل «اشتغل» إلا بعد اختبار فعلي.

## أدوات مساعدة (مهارات)
- `.claude/skills/unslop-anything/`: مهارة «Dr. Unslopovich» لكشف وإصلاح الواجهات اللي تبدو مولّدة بالذكاء الاصطناعي (مصدرها `erkamyaman/unslop-anything` v3.5.0، رخصة MIT، نسخة بدون خطّاف التثبيت `cli/hook.js`). لها مرجع للغات RTL. الأوامر: `review` و`treat` و`scan`. الفاحص الثابت: `node .claude/skills/unslop-anything/scripts/detect.js <مسار>`. ما تنفّذ اتصالًا بالإنترنت. راجع ما تقترحه قبل التطبيق، وهوية سفر (الأخضر، Baloo، الظل الصلب) تبقى ثابتة.

## المكدّس والتشغيل
React 19 + Vite 7 + Tailwind 4 (JS بدون TS) · Express 4 · SQLite المدمج في Node 22 (`node:sqlite`) · lucide-react.
- `npm run dev` للتطوير، و`npm run build` ثم `npm start` للإنتاج (يحتاج `.env`: `ADMIN_TOKEN` و`SETTINGS_SECRET`).
- للاختبار المحلي: `ADMIN_TOKEN=t SETTINGS_SECRET=testsecret1234567890 PORT=3120 DATA_DIR=/tmp/satr-data NODE_ENV=production node server/index.js`. السيرفر يخزّن `dist/index.html` وقت التشغيل، فأعد تشغيله بعد كل build.
- `npm run build:preview` = نسخة بدون سيرفر (`VITE_STATIC_PREVIEW=1`) مع `static-api.js` (بيانات في localStorage، روابط `#/...` فقط). هذي اللي تنبني على Vercel (`vercel.json`: `buildCommand` و`outputDirectory: dist-preview`، والـ rewrite يستثني `/api/` و`/assets/`). في هذي النسخة لوحة التحكم تفتح بدون توكن، وعلى السيرفر الحقيقي التوكن مطلوب.

## الهيكل
| وين | وش فيه |
|---|---|
| `shared/catalog.js` | ٢٩ منتج والتصنيفات (يستخدمه الواجهة والسيرفر) |
| `shared/integrations.js` | تعريف كل التكاملات وحقولها في لوحة التحكم (ميسّر، تابي، واتساب، SMS، تيليجرام، SMTP، ريسند، جمناي، OpenAI...) |
| `shared/tools.js` | بيانات أدوات الطالب (العناوين والوصف للسيو) + `TOOL_GROUPS` لأقسام `/tools` |
| `server/integrations/*.js` | كل تكامل في ملف، و`index.js` فيه `getConfig/saveConfig` والاختبار |
| `server/routes/` | `public.js` `customer.js` `admin.js` `payments.js` `feed.js` `ai.js` |
| `src/pages/admin/` | تبويبات لوحة التحكم (الإحصائيات، السلات المتروكة، «نبّهني»، التقييمات، العملاء والقوالب، التكاملات، الإعدادات) |
| `src/pages/tools/` | أدوات الطالب (انظر تحت) |
| `src/components/Cat.jsx` | القطة مشمش: صورة `mishmish.webp` والعيون تنرسم بـ SVG (نايمة = أقواس، صاحية = عيون تتحرك مع التمرير) |
| `src/components/SpinFlower.jsx` | الورود اللي تلف على بطاقات الأدوات (`src/assets/media/flowers/`) |
| `docs/pricing.md` | منطق التسعير وهوامش الربح، و`server/seed-costs.js` تكاليف المنتجات |

## أدوات الطالب (`/tools`)
كل أداة صفحة بمسار حقيقي (للسيو)، وتنحمّل lazy من `ToolsRouter.jsx`. السيرفر يحقن العنوان والوصف وJSON-LD، ويوفّر `/sitemap.xml` و`/robots.txt`. لإضافة أداة: عرّفها في `shared/tools.js`، أضف صفحتها في `ToolsRouter.jsx`، وأيقونتها وزاوية وردتها في `ToolCards.jsx`.
- **PDF** (`pdf/`): `engine.js` (حدود ٥٠ ملف/١٠٠ م.ب، تحميل pdf-lib وpdfjs lazy)، `images.js` (JPG/PNG/HEIC)، `compress.js` (خفيف = إعادة بناء، متوسط = ضغط صور JPEG، قوي = تحويل الصفحات لصور)، `ranges.js`، `ui.jsx`، `shared.jsx` (قراءة ملف واحد + معاينة الصفحات)، `textimage.js` (نص→PNG). صفحات الأدوات: `PdfPages.jsx` (تدوير/حذف/ترتيب) و`PdfStamp.jsx` (ترقيم/علامة مائية) و`PdfSign.jsx` و`PdfToImages.jsx` و`PdfOffice.jsx` (يرفع للسيرفر). pdfjs نسخة legacy، والتنظيف عبر `loadingTask.destroy()`.
- **التصدير المشترك** `export.js`: صفحة A4 (794×1123) HTML ← صورة بـ html-to-image (تسخين أولًا للخطوط) ← PDF أو PNG أو ZIP. الخطوط من `fonts.js` (Amiri وCairo).
- **حماية PDF** `PdfLock.jsx` (قفل AES-256 وفك) بـ qpdf-wasm (`pdf/qpdf.js`، `@neslinesli93/qpdf-wasm`، ١٫٣ م.ب lazy). نسخة qpdf هذي تطلب كلمة السر حتى للفحص، فكشف القفل يدوّر على `/Encrypt` في البايتات، والرمز ٢ = كلمة غلط.
- **صورة إلى SVG** `SvgTool.jsx` (`/tools/svg`): محرك VTracer (`@visioncortex/vtracer`، رخصة MIT/Apache، wasm ٧٠٠ ك.ب lazy). المكتبة منشورة لـ Node، فـ`vite.config.js` فيه plugin يحوّل ملف الربط لوحدة متصفح. `image/vectorize.js`: تكبير الصور الصغيرة لين ١٦٠٠ بكسل، وشيل الخلفية مع فك اختلاط الحواف، وكشف «صورة حقيقية». التتبّع في `vectorize.worker.js`. الواجهة مبسّطة عمدًا (طلب المالك): وضعين فقط «شعار أو رسمة» (٨ ألوان) و«توقيع أو خط يدوي»، وخيار شيل الخلفية، وزر تنزيل. الإعدادات الثانية (عدد الألوان، الحواف، اللون) موجودة في `vectorize.js` بدون واجهة. ما يناسب الصور الحقيقية، وعليه تنبيه.
- **صور وكتابة**: `ImageTool.jsx` (`/tools/image`: ضغط، أقل من حجم معيّن ببحث ثنائي على الجودة، تحويل صيغة، HEIC، ZIP؛ لو الناتج أكبر من الأصل يرجّع الأصل)، `SignatureTool.jsx` (`/tools/signature`: `image/signature.js` يقدّر لون الورق محليًا ويشيله ← PNG شفاف، ويمرّره لـ«توقيع PDF» اللي صار فيه خيار «صوّره من ورقة»)، `WordCount.jsx` (`/tools/words`: يقرأ docx بـ fflate وPDF بـ pdfjs).
- **ارمِ أي ملف** `DropAnyFile.jsx` في `/tools`: يقترح أدوات حسب النوع ويمرّر الملف بالذاكرة عبر `handoff.js` (`useHandoff` في الأدوات، و`useSinglePdf` ياخذه تلقائيًا).
- **الغلاف** `CoverMaker.jsx` (٦ قوالب) · **السيرة** `CvMaker.jsx` (قالب ATS افتراضي يطبع PDF نصي بـ `window.print`، و٣ قوالب تصميم، واستيراد سيرة قديمة PDF أو نص عبر `cv/parse.js`) · **التقارير** `ReportMaker.jsx` (٣ قوالب، تقسيم صفحات بالقياس وتقسيم الفقرات الطويلة، `report/parse.js` للتقسيم التلقائي).
- البيانات تنحفظ في localStorage بمفاتيح `satr-cover-v1` و`satr-cv-v1` و`satr-report-v1`.
- **الذكاء الاصطناعي** (`server/routes/ai.js`): مزوّد جمناي أو OpenAI حسب لوحة التحكم، مفتاحه سري في السيرفر. حد يومي لكل جهاز (IP) وحد كلي وأقصى طول للنص، وردود JSON ينظَّف شكلها قبل الإرجاع. العدّاد بالذاكرة. بدون مفتاح الأدوات تشتغل بدون زر الاقتراحات.

## طريقة الاختبار المعتمدة
Playwright (مثبّت مسبقًا) على نسخة الإنتاج المحلية: افتح الصفحات بمقاس جوال (٣٩٠) وتأكد من عدم وجود تمرير أفقي، جرّب الرفع والتنزيل بملفات حقيقية (PDF وJPG وPNG وHEIC)، وافحص PDF الناتج بـ `pdfinfo` و`pdftoppm`. للذكاء الاصطناعي استخدم مزوّدًا وهميًا (`--import mock.mjs` يستبدل `fetch`). الأمور اللي ما تنختبر هنا: آيفون حقيقي، ومفاتيح الذكاء الاصطناعي الحقيقية.

## نقاط مفتوحة (تنتظر قرار المالك)
- استضافة حقيقية تشغّل Node (Render أو Railway) مع قرص دائم للـ SQLite، وربط الدومين (حاليًا Vercel للعرض التجريبي فقط: `satr-kohl.vercel.app`).
- تحويل Word/PowerPoint/Excel←PDF مبني (يحتاج تركيب LibreOffice على السيرفر). يبقى PDF←Word (جودته ضعيفة دايمًا) مؤجل.
- دفعة أدوات PDF الثانية مبنية: PDF←صور، تدوير، حذف، ترتيب، ترقيم، علامة مائية (نص يُرسم صورة عشان العربي)، توقيع (رسم). حدّها: الترقيم والتوقيع يتخطّون الصفحات المدوّرة. حماية/فك كلمة السر مبنية في المتصفح. بقي: إصلاح PDF، OCR عربي.
- صور ناقصة: ٥ ألوان شنطة، كويلتد أسود، قلم الأرنب، تقويم ٢٠٢٧ (التصميم الثاني). وعود الموقع تحتاج تأكيد (تغليف بكيس قماش، توصيل ٢–٤ أيام). سعر التقويم الثاني (١٥ حاليًا) وحالة ضريبة القيمة المضافة.
