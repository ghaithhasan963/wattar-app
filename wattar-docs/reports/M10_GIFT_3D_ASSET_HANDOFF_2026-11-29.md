# M10.1 — تسليم إنتاج أصول الهدايا 3D — 2026-11-29

**الحالة: BLOCKED** — لا توجد أصول فيديو، ولا يمكن تطبيق `animation_url` بدون روابط عامة وتأكيد صريح. كما أن بيئة العمل الحالية لا تحتوي على `ffmpeg` أو أي أداة ترميز فيديو، لذلك لا يمكن إنتاج MP4 هنا حتى مع توفر صور.

## المرجع
- العقد: `wattar-docs/M10_GIFT_3D_ASSET_CONTRACT.md`
- قالب التعبئة: `wattar-docs/patch_m10_gift_animation_urls.sql` (TEMPLATE)
- المشغّل: `wattar-app/src/components/room/GiftScene.tsx` — يشغّل الفيديو إن وُجد، وإلا يستخدم fallback إجرائياً.

## الأصول المطلوبة (15)

| # | الفئة | اسم الهدية في DB | ملف الأصل المقترح | شكل البطل المطلوب في المشهد |
|---:|---|---|---|---|
| 1 | Common | `Rose` | `gifts/3d/rose_v1.mp4` | وردة/زهرة |
| 2 | Common | `Coffee` | `gifts/3d/coffee_v1.mp4` | كوب/ fountain بخار خفيف (fallback كرة رمزية إن تعذّر) |
| 3 | Common | `Heart` | `gifts/3d/heart_v1.mp4` | قلب |
| 4 | Common | `Candy` | `gifts/3d/candy_v1.mp4` | حلوى/جسيمات ملونة خفيفة |
| 5 | Special | `Perfume` | `gifts/3d/perfume_v1.mp4` | زجاجة عطر مع توهج متوسط |
| 6 | Special | `Microphone` | `gifts/3d/mic_v1.mp4` | ميكروفون مع موجات صوت |
| 7 | Special | `Fireworks` | `gifts/3d/fireworks_v1.mp4` | ألعاب نارية متوسطة |
| 8 | Rare | `Crown` | `gifts/3d/crown_v1.mp4` | تاج مع طبقات ضوء |
| 9 | Rare | `Diamond` | `gifts/3d/diamond_v1.mp4` | ألماسة/خاتم مع انعكاسات |
| 10 | Rare | `Sports Car` | `gifts/3d/car_v1.mp4` | سيارة رياضية |
| 11 | Epic | `Yacht` | `gifts/3d/yacht_v1.mp4` | يخت/سفينة فاخرة |
| 12 | Epic | `Falcon` | `gifts/3d/falcon_v1.mp4` | صقر مع أثر ضوئي |
| 13 | Epic | `Ship` | `gifts/3d/ship_v1.mp4` | سفينة |
| 14 | Legendary | `Castle` | `gifts/3d/castle_v1.mp4` | قلعة مع مشهد سينمائي |
| 15 | Legendary | `Dragon` | `gifts/3d/dragon_v1.mp4` | تنين مع جسيمات متعددة |
| 16 | Legendary | `Universe` | `gifts/3d/universe_v1.mp4` | مجرة/كون |

> **القرار المعتمد 2026-11-29:** إنتاج **16 أصلاً** لكل هدايا الكتالوج الحالي (4 Common + 3 Special + 3 Rare + 3 Epic + 3 Legendary). لا تُستبعد أي هدية؛ التقدير السابق بـ15 كان غير دقيق. صلاحية إضافة/تعديل الأصول مفوّضة بموافقة المستخدم.

## خطوات التنفيذ بعد توفر الأصول
1. أنتج كل أصل وفق العقد: MP4/H.264، 4.5–5.5s، 720×1280 أو 1080×1920، صامت افتراضياً، خلفية `#07050C` أو شفافة.
2. ارفع الملفات إلى bucket عام (مثلاً `gifts-3d`) أو CDN، وتأكد أن الروابط قابلة للقراءة العامة.
3. استبدل `<PUBLIC_URL>` في `wattar-docs/patch_m10_gift_animation_urls.sql` بالرابط العام الفعلي.
4. تحقق من تطابق أسماء الهدايا مع `public.gifts` على Remote، ثم طبّق بعد **تأكيد صريح**.
5. شغّل استعلام التحقق في نهاية القالب، وحدّث `wattar-docs/MIGRATIONS_REGISTRY.md` والتقرير هذا بالحالة الجديدة.
6. اختبر على جهاز فعلي: إرسال كل هدية، تشغيل الأصل، انتهاء المشهد ~5s، ثم انتقال الأثر إلى مقعد المستلم.

## ما يُعدّ دليلاً على الإغلاق
- 16 رابطاً عاماً قابلاً للتشغيل (أو 15 بعد تأكيد الاستبعاد).
- استعلام `SELECT name, animation_url FROM public.gifts` يُظهر القيم الفعلية.
- لقطات شاشة مؤرّخة لعدد كافٍ من الهدايا على جهاز فعلي، مع سجل `gift_transactions` مطابق.
- تحديث `MIGRATIONS_REGISTRY.md` بتاريخ التطبيق واسم المشروع.

بدون هذه العناصر يبقى البند `BLOCKED`، ولا يُكتب «تم».
