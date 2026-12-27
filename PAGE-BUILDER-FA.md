# راهنمای اتصال صفحه‌ساز

## فایل‌ها
- `public/admin-builder.html`: محیط طراحی بصری.
- `public/builder-live.js`: نمایش عمومی طرح منتشرشده.
- `src/worker.js`: APIهای draft/publish/unpublish.
- `public/admin.html`: پیوند صفحه‌ساز از پنل مدیریت.

## ذخیره‌سازی
هیچ جدول یا دیتابیس جدیدی ساخته نمی‌شود. دو سند JSON در جدول فعلی `settings` ذخیره می‌شوند: `page_builder:draft:v1` و `page_builder:published:v1`. تصاویر از `/api/upload` موجود استفاده می‌کنند و فایل‌ها در D1 به شکل رسانه‌ی `/media/<key>` ارائه می‌شوند؛ R2 استفاده نمی‌شود.

## مسیرهای API
- `GET /api/builder/published` عمومی؛ فقط طرح منتشرشده را برمی‌گرداند.
- `GET /api/builder/draft` نیازمند نشست مدیر.
- `PUT /api/builder/draft` نیازمند نشست مدیر؛ پیش‌نویس را ذخیره می‌کند.
- `POST /api/builder/publish` نیازمند نشست مدیر؛ آخرین پیش‌نویس را منتشر می‌کند.
- `POST /api/builder/unpublish` نیازمند نشست مدیر؛ صفحه‌ساز را از صفحه اصلی برمی‌دارد و سایت قدیمی را فعال می‌کند.

## اجرای محلی و تست
```bash
npm install
npm test
python3 -m unittest discover -s tests
npm run dev
```

برای بازکردن صفحه‌ساز ابتدا از `/admin.html` وارد شوید؛ سپس از پیوند «صفحه‌ساز تصویری» در پنل مدیریت یا مسیر `/admin-builder.html` استفاده کنید. فایل‌های صفحه‌ساز در پوشه `public/` قرار دارند تا Wrangler آن‌ها را منتشر کند.

## نکته ظرفیت
سند صفحه‌ساز و رسانه‌ها در D1 ذخیره می‌شوند و از محدودیت‌های ظرفیت و هزینه/سهمیه Cloudflare D1 پیروی می‌کنند. این روش بدون R2 است، اما فضای نامحدود ایجاد نمی‌کند.
