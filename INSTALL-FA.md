# نصب اصلاح مسیرهای صفحه‌ساز آروین

این بسته برای شاخه `feature/visual-builder` است. فایل‌ها را با حفظ مسیرها جایگزین کنید.

## فایل‌های داخل بسته
- `src/worker.js`: Worker واقعی که در `wrangler.toml` با `main = "src/worker.js"` اجرا می‌شود؛ APIهای draft/publish/unpublish در همین فایل قرار دارند.
- `public/admin-builder.html` و `public/builder-live.js`: فایل‌های قابل انتشار از پوشه Assets.
- `public/admin.html`: پیوند ورود به صفحه‌ساز در پنل واقعی.
- `public/index.html` و `public/app.js`: بارگذاری طرح منتشرشده در صفحه اصلی.
- `tests/worker.test.mjs`: تست‌های API صفحه‌ساز.
- راهنماهای فارسی به‌روز.

## حذف فایل‌های اشتباهِ ریشه
در شاخه `feature/visual-builder`، اگر این فایل‌های ریشه را می‌بینید، حذفشان کنید؛ نسخه صحیح در مسیرهای `public/` و `src/` بالا قرار گرفته است:
- `admin-builder.html`
- `admin.html`
- `app.js`
- `builder-live.js`
- `index.html`
- `worker.js`
- `worker.test.mjs`

فایل‌های هم‌نام داخل `public/` و `src/` را حذف نکنید.

## کنترل نهایی پیش از Preview
1. `wrangler.toml` را بدون تغییر شناسه D1های Production و Preview نگه دارید.
2. هیچ Binding از نوع R2 و هیچ Binding با نام `MEDIA` اضافه نکنید.
3. تست‌ها را اجرا کنید:
   - `npm test`
   - `python3 -m unittest discover -s tests`
4. هیچ Migration یا Deploy روی D1/سایت Production انجام ندهید.
5. پس از Build موفق Preview، ابتدا دیتابیس Preview را مقداردهی و عملکرد سایت را آزمایش کنید.
