# نقشهٔ مهندسی فرتاش و Content Hub

این نقشه وضعیت شاخهٔ پایه را ثبت می‌کند. مسیرهای جدید پنل‌ها و اصلاحات بعدی در [گزارش پیگیری](FOLLOWUP-BUG-REPORT-FA.md) آمده‌اند. فایل‌های تصویری در بستهٔ بازبینی محلی نگهداری می‌شوند.

| مشخصه | مقدار |
| --- | --- |
| مخزن | `mtmtest2/Newideaforfartash` |
| برنچ | `fartash-content-hub` |
| نسخهٔ بررسی‌شده | `45965790b2216ec05e4f0e818b59a61b8a5cb586` |
| محیط اجرا | وب Node روی `3000`، CMS محلی روی `3001`، PostgreSQL 16 در کانتینر محلی |
| شواهد تصویری | [فهرست تصاویر دسکتاپ و موبایل](#screenshots) |

این سند مرجع تغییرات بعدی است. مسیر درخواست از مرورگر تا داده، مالک هر بخش، محل تغییر در کد و مرز بین قابلیت‌های عملیاتی و نمایشی را ثبت می‌کند. مسیرهای فایل به همین نسخه اشاره دارند. [کامیت بررسی‌شده][commit]

## ۱. کل سامانه

```mermaid
flowchart LR
    Browser["مرورگر سایت و پنل‌ها"] -->|"HTML · assets · __data · auth · school"| Web["Node HTTP · server"]
    Editor["مرورگر مالک یا پشتیبانی"] -->|"صفحه و REST مدیریتی"| CMS["Next.js + Payload · cms"]
    Browser -->|"فایل‌های عمومی رسانه"| CMS
    Web -->|"کلید داخلی · DTOهای منتشرشده"| Content["CMS Public API"]
    Web -->|"کلید داخلی · نشست و نقش"| Identity["CMS Identity API"]
    Web -->|"کلید داخلی · کاربر و عملیات آموزشی"| School["CMS School API"]
    CMS --- Content
    CMS --- Identity
    CMS --- School
    CMS -->|"Payload + Drizzle"| DB[("PostgreSQL · schema cms")]
    CMS -->|"بایت فایل"| Files[("فضای media و private")]
    CMS -->|"POST /__revalidate"| Web
    Browser <-->|"تمرین، پیام، حضور و داده‌های نمونه"| Local[("localStorage · fartash-db")]
    Build["TypeScript · Vite · prerender"] -->|"dist + dist-server"| Web
    Build -->|"dist"| Static["Caddy یا میزبان استاتیک"]
```

| لایه | مالکیت | فایل ورودی |
| --- | --- | --- |
| مرورگر | صفحه‌های فارسی RTL، مسیریابی، نمایش DTO، پنل‌ها و وضعیت تعامل | [`src/main.tsx`][main]، [`src/App.tsx`][app] |
| Web HTTP | SSR، دارایی‌ها، SEO، کش، هدایت نقش‌ها و واسط APIهای احراز هویت و مدرسه | [`server/index.mjs`][web]، [`server/auth.mjs`][auth] |
| Content Hub | محتوا، رسانه، مدیریت نقش‌ها، مدرسه، audit و زمان‌بندی انتشار | [`cms/src/payload.config.ts`][config]، [`cms/src/app`][cmsapp] |
| PostgreSQL | منبع ماندگار پروفایل‌ها، نسخه‌ها، کارکنان، اعضا، کلاس‌ها و جلسات، jobها و audit | [`cms/src/migrations`][migrations] |
| قراردادهای TypeScript | مدل‌های مرجع هویت، ثبت‌نام و پرداخت برای توسعهٔ بعدی | [`contracts/`][contracts] |
| خروجی و استقرار | استاتیک با `Dockerfile` یا زنده با `Dockerfile.web` و stack سه‌سرویسی | [`deploy/`][deploy]، [`deploy/platform/docker-compose.yml`][compose] |

`docs/ARCHITECTURE.md` وضعیت فاز اولیه را توصیف می‌کند. در نسخهٔ فعلی حساب اعضا و کارکنان، کلاس زنده و جدول جلسات همگی در شِمای `cms` پیاده‌سازی شده‌اند. `app` شِمای رزروشده برای سرویس آینده است. پروفایل بازاریابی استاد در `teachers`، حساب استاد در `staff` و شناسهٔ استاد نمونه در پنل سه موجودیت مجزا هستند. فیلد `fartashUserId` رزرو شده و تخصیص استاد کلاس زنده با شناسهٔ `staff` انجام می‌شود. [سند فاز اولیه][oldarch] · [مهاجرت‌ها][migrations] · [مدل مدرسه][schoolmodels] · [نگاشت کاربر به پنل][authclient]

## ۲. رندر سایت و چرخهٔ داده

```mermaid
sequenceDiagram
    participant B as مرورگر
    participant W as Node Web
    participant C as Payload CMS
    participant D as PostgreSQL
    B->>W: GET /magazine/my-article
    W->>W: routeKey و بررسی کش HTML
    W->>C: GET /api/public/site و /api/public/articles/my-article
    C->>D: خواندن رکورد منتشرشده و رابطه‌ها
    D-->>C: رکوردها و رسانه
    C-->>W: ArticleDTO و SiteDTO
    W-->>B: HTML + head + __content + assets
    B->>B: hydrateRoot و ContentProvider
    B->>W: GET /__data?path=... در مسیریابی کلاینت
    W-->>B: SiteDTO + دادهٔ مسیر
    C->>W: POST /__revalidate پس از تغییر محتوا
    W->>W: پاک‌سازی کش HTML و JSON
```

1. `npm run build` ابتدا `tsc --noEmit`، سپس بیلد Vite مرورگر در `dist`، بیلد ورودی سرور در `dist-server` و `scripts/prerender.mjs` را اجرا می‌کند. prerender برای فهرست مشخصی از مسیرها HTML، `robots.txt` و sitemap تولید می‌کند. [اسکریپت ساخت][package] · [prerender][prerender]
2. `src/entry-server.tsx` با `StaticRouter` همان `App` سمت مرورگر را رندر می‌کند. `scripts/page.mjs` قالب HTML، preloads فونت و دارایی‌های تم، CSS بحرانی با Beasties، متادیتا و JSON امن `__content` را تولید می‌کند. `main.tsx` وقتی `data-route` با مسیر یکسان است hydrate می‌کند و برای HTML عمومی میزبان استاتیک یا shell مسیر دیگر رندر را از نو می‌سازد. [SSR][entry] · [قالب HTML][page] · [ورودی مرورگر][main]
3. `resourceFor` منبع CMS هر مسیر را مشخص می‌کند. `routeKey` برای مجله `page`، `category` و `tag` را می‌شناسد. `ContentProvider` دادهٔ جاسازی‌شده، cache در حافظهٔ کلاینت و `GET /__data` را به `useRouteData` می‌دهد. `Gate` وضعیت بارگذاری، خطا و ۴۰۴ را نمایش می‌دهد. `fallback.ts` محتوای داخلی برخی مسیرها را برای اجرای استاتیک فراهم می‌کند. [نگاشت مسیر][routes] · [وضعیت محتوا][context] · [محتوای داخلی][fallback]
4. Node کش in-memory HTML و JSON با `CACHE_TTL` پیش‌فرض ۳۰۰ ثانیه دارد. Site chrome، فهرست redirect و sitemap مهلت‌های جداگانه دارند. در خطای CMS برای مسیر دارای cache، HTML معتبر قبلی ارائه می‌شود. سپس فایل prerender همان مسیر و در صورت نبود آن، `503` در دسترس است. CMS پس از تغییر درخواست revalidation می‌فرستد و Node کل `cache` و `memo` را پاک می‌کند. داده‌ای که یک تب قبلاً در استور React نگه داشته تا زمان بارگذاری دوباره یا تغییر کلید می‌تواند همان دادهٔ قبلی بماند. [سرور وب][web] · [revalidation][revalidate]
5. HTML پنل پس از بررسی نشست از shell استاتیک مسیر می‌آید و `private, no-store` و `noindex` دارد. API عمومی دادهٔ صفحه، API هویت و API مدرسه سه مسیر جدا دارند. بایت رسانهٔ عمومی با URL CMS مستقیماً توسط مرورگر خوانده می‌شود. [سرور وب][web] · [ساخت DTO][publicapi] · [مدل رسانه][media]

## ۳. نقشهٔ صفحات عمومی

| مسیر / بخش | مسئول نمایش | داده، لینک‌ها و رفتار |
| --- | --- | --- |
| `/` و `/#home` | `pages/Home.tsx` + `components/Hero.tsx` | Hero، CTA تعیین سطح، دارایی‌ها و نسخه‌های تم. |
| `/#steps`، `/#intro` | `Steps`، `IntroVideo` | مسیر یادگیری ثابت. ویدیو با دیده‌شدن فعال می‌شود، کیفیت بر اساس viewport و کنترل صدا مستقل است. |
| `/#classes` و `/teachers` | `Classes`، `Cards`، `Teachers` | خانه از `/home` و فهرست از `/teachers` تغذیه می‌شوند. ترتیب و `showOnHome` از CMS، کلیک کارت به پروفایل. |
| `/teachers/:slug` | `TeacherProfile` | پروفایل `active`، زبان‌های منتشرشده، سوابق، تخصص‌ها و CTA. به صفحهٔ زبان و تعیین سطح وصل می‌شود. |
| `/#blog` و `/magazine` | `Articles`، `Magazine` | کاروسل خانه و فهرست مقاله از CMS. دسته، برچسب و pagination با query. `/blog` در seed به `/magazine` پاسخ ۳۰۱ می‌دهد و React نیز redirect دارد. |
| `/magazine/:slug` | `Article` | نویسنده، دسته، برچسب، زبان، زمان مطالعه، فهرست مطالب، محتوای تبدیل‌شده و مقاله‌های مرتبط. |
| `/languages/:slug` | `Language` | سطح‌های CEFR، آزمون‌ها، منابع و رابطه‌های معکوس استاد و مقاله. seed پنج زبان `english`، `german`، `french`، `arabic` و `turkish` دارد. |
| `/events` و `/events/:slug` | `Events` و `EventPage` | `/api/public/events` رویدادهای آینده و گذشته را با زمان پایان دسته‌بندی می‌کند. ثبت‌نام به‌صورت وضعیت و لینک عمومی است. لینک جلسه در DTO عمومی وجود ندارد. بخش خانه نیازمند گزینهٔ Home Layout و رویداد واجد شرایط است. |
| `/courses` و `/courses/:slug` | `Courses` و `CoursePage` | کاتالوگ آفلاین، مدرس، ماژول ← فصل ← درس و اطلاعات قیمت؛ فهرست و جزئیات با flag و وضعیت انتشار فعال می‌شوند. کاروسل خانه می‌تواند خودکار یا مرتب‌شدهٔ دستی باشد. |
| `/:slug` | `CmsPage` | صفحهٔ اطلاعاتی، تماس یا حقوقی با بلوک‌های Intro، Rich Text، FAQ، CTA، Contact و Announcement. Slugهای برنامه رزرو شده‌اند. |
| `/#testimonials`، `/#contact`، CTA پایانی و Footer | `Testimonials`، `Faq`، `Footer` | نظرها و متن سؤال‌های خانه در کد است. Footer از تنظیمات تماس و منوی CMS می‌خواند. فرم مشاوره اعتبارسنجی محلی دارد و ثبت سمت سرور در این مسیر پیاده نشده است. |
| `/placement` | `Placement` | نام، موبایل ایران، زبان و زمان تماس را می‌گیرد. پیام موفقیت با state React تغییر می‌کند و درخواست به سرور ارسال نمی‌شود. |
| `/login`، `/register`، `/staff/login/:role` | `Login` و `StaffLogin` | گردش واقعی هویت با نام کاربری/گذرواژه و گردش OTP وابسته به پیکربندی SMS. |
| نشانی ناشناخته | `Gate.NotFound` و `server/index.mjs` | صفحهٔ ۴۰۴ همراه با مسیر بازگشت. دورهٔ خاموش همین وضعیت را نشان می‌دهد. |

تغییر منوی دسکتاپ از global `navigation` به `Header` می‌رسد. منوی ثابت موبایل در `BottomNav.tsx` فهرست مستقل دارد و با scrollspy بعضی بخش‌های خانه فعال می‌شوند. بنابراین افزودن مسیر به منوی CMS به‌خودی‌خود آیتمی به نوار پایین موبایل اضافه نمی‌کند. کلاس‌های CSS، تم و breakpointها عمدتاً در `src/styles.css` هستند. [خانه][home] · [صفحه‌های عمومی][publicpages] · [کامپوننت‌ها][components] · [CSS][css] · [مسیریابی][routes]

## ۴. مالکیت داده در Content Hub

| نوع | رابطه و خروجی |
| --- | --- |
| `articles` | `cover → media`، `author → authors`، `category → categories`، مجموعهٔ `tags`، `language → languages` و `related → articles`. Lexical و تبدیل HTML زمان مطالعه و TOC را پشتیبانی می‌کنند. |
| `authors` | نویسنده می‌تواند avatar و رابطه به پروفایل استاد داشته باشد. دسته و برچسب واژگان فیلتر مجله‌اند. |
| `teachers` | عکس، چند زبان، عکس/بیو/اطلاعات کارت و وضعیت فعال، غیرفعال یا بایگانی. `displayName` از نام‌ها ساخته می‌شود. |
| `languages` | صفحهٔ زبان و join استادها و مقاله‌ها. درس‌ها و رویدادها نیز به زبان قابل اتصال‌اند. |
| `events` | پوستر، زبان، دسته، استاد سخنران یا نام مهمان، زمان و مکان، ظرفیت، قیمت و وضعیت ثبت‌نام. |
| `courses` | تصویر، زبان، پروفایل استاد، اهداف، سطح، قیمت، وضعیت کاتالوگ، فصل و درس. هر درس می‌تواند شناسهٔ سرویس ویدیو و رابطه به `private-files` داشته باشد. |
| `pages` | بلوک‌ها با اسکیمای کنترل‌شده. تصویر Intro و تصویر SEO به media وصل‌اند. |
| `media` و `private-files` | متادیتا در PostgreSQL و بایت در مسیرهای مستقل. رسانه عمومی تصویرهای WebP `thumb/card/wide` و focal point دارد. حذف رسانهٔ در حال استفاده از مسیر CMS رد می‌شود. |
| `home-layout`، `navigation`، `site-settings`، `feature-flags` | محتوا، ترتیب و جای کاروسل‌ها، عنوان بخش‌ها، پیوندها، اطلاعات تماس و اجتماعی، SEO و فعال‌سازی کاتالوگ. |
| `redirects` | مسیر مبدأ، مقصد و نوع ۳۰۱ یا ۳۰۲. Node آن را پیش از رندر صفحه اعمال می‌کند. |
| `staff`، `members`، `otp-challenges` | کارکنان و مخاطبان، نشست‌های Payload و وضعیت درخواست کد. |
| `classes`، `class-sessions` | کلاس با استاد `staff` و اعضای `members`، زمان‌بندی و جلسه‌ها با رابطهٔ خودارجاعی `makeupFor ↔ makeup`. |
| `audit-logs` | Actor و نتیجهٔ تغییرات محتوا، حساب، مدرسه و ابزارهای عملیاتی. migration مانع update/delete/truncate می‌شود. |

```mermaid
flowchart TD
    Article["articles"] --> Authors["authors"]
    Article --> Taxonomy["categories + tags"]
    Article --> Article
    Article --> Lang["languages"]
    Authors --> Teacher["teachers · پروفایل عمومی"]
    Teacher --> Lang
    Event["events"] --> Teacher
    Event --> Lang
    Course["courses"] --> Teacher
    Course --> Lang
    Course --> Lesson["modules → chapters → lessons"]
    Lesson --> Private["private-files"]
    Article --> Media["media"]
    Teacher --> Media
    Event --> Media
    Course --> Media
    Page["pages · blocks"] --> Media
    Home["home-layout · globals"] --> Course
    Class["classes"] --> Staff["staff · حساب استاد"]
    Class --> Members["members"]
    Session["class-sessions"] --> Class
    Session --> Session
    Audit["audit-logs"] --> Staff
```

منطق انتشار در `fields/index.ts` مشترک است. تغییرات پیش‌نویس با autosave، نسخه‌ها و انتشار زمان‌بندی‌شده مدیریت می‌شوند. API عمومی بعد از فیلتر `_status`، `publishedAt` و وضعیت مختص محتوا DTO می‌سازد. HTML Lexical روی سرور به HTML پالایش‌شده تبدیل می‌شود. نماهای ویرایش از `/support/collections/*` و `/support/globals/*` می‌آیند. مرجع شکل دادهٔ ارسالی `src/content/types.ts` است و `cms/src/payload-types.ts` تایپ مدل داخلی را نگه می‌دارد. [مدل‌های CMS][collections] · [مدل‌های سراسری][globals] · [انتشار][fields] · [DTO][dto] · [Public API و HTML][publicdir]

### انتشار، SEO و پیش‌نمایش

- انتشار یا تغییر تنظیمات → hookهای audit و revalidation → بارگیری محتوای تازه در درخواست بعدی. `jobs.autoRun` صف `default` را هر دقیقه اجرا می‌کند. برای تغییر مدل داده باید migration بازبینی و اجرا شود، چون `push: false` است. [پیکربندی][config] · [hookها][fields]
- پیش‌نمایش با URL صفحه و توکن HMAC با اعتبار ۳۰ دقیقه برای یک سند ساخته می‌شود. Web از `/api/public/preview` دادهٔ draft می‌خواند و پاسخ را `noindex` و `no-store` می‌کند. برای مسیرهای یک‌اسلاگی، فهرست رزرو CMS و جدول مسیریابی React هر دو باید هماهنگ بمانند. [پیش‌نمایش][preview] · [صفحه‌ها][collections] · [سرور][web]
- Node برای خانه `EducationalOrganization`، برای مقاله `BlogPosting`، برای استاد `Person`، برای رویداد `Event` و برای دوره `Course` تولید می‌کند. Sitemap URLهای منتشرشده و قابل ایندکس را می‌گیرد. مقاله‌ها و زبان‌های seed با `noindex` وارد می‌شوند. [SEO][seodoc] · [سرور][web] · [seed][seed]
- `offlineCoursesEnabled` روی DTO خانه، منوی دسکتاپ، مسیرها و sitemap اثر دارد. `OFFLINE_COURSES_FORCE_OFF` کلید توقف است. DTO عمومی `purchasable` را `false` می‌دهد و شناسهٔ ویدیو و فایل خصوصی را افشا نمی‌کند. فاکتور، خرید، entitlement و پخش درس به پیاده‌سازی قراردادهای توسعه وابسته‌اند. [دوره‌های آفلاین][offlinedoc] · [Public API][publicapi] · [قراردادها][contracts]

## ۵. هویت و مرز نقش‌ها

```mermaid
sequenceDiagram
    participant B as مرورگر
    participant W as Web Auth
    participant I as CMS Identity
    participant D as PostgreSQL
    B->>W: POST /api/auth/login یا /api/auth/staff/login
    W->>I: /api/identity/login + کلید داخلی
    I->>D: حساب، گذرواژه، نشست و audit
    I-->>W: کاربر + JWT
    W-->>B: Cookie HttpOnly + مقصد نقش
    B->>W: GET پنل با cookie
    W->>I: بررسی نشست و نقش
    W-->>B: HTML خصوصی پنل یا 302 صفحهٔ ورود
```

| نقش | مقصد | داده و اختیارات واقعی |
| --- | --- | --- |
| عضو | `/panel` | ثبت‌نام، هویت و پروفایل پایه. برنامهٔ آموزشی واقعی محدود به کلاس‌های خودش در `/panel/schedule`. بیشتر بخش‌های دیگر از دادهٔ نمونه می‌خوانند. |
| استاد | `/teacher` | حساب واقعی، برنامهٔ آموزشی و گزارش تشکیل‌نشدن جلسهٔ مجاز برای کلاس خودش. فهرست کلاس نمایشی، تکلیف، حضور و گروه از استور مرورگر. |
| پذیرش | `/reception` | حساب واقعی. کلاس، گروه‌ها، moderation و تاریخچه از نمونهٔ مرورگر. |
| سوپروایزر | `/supervisor` | مدیریت کلاس، تقویم، عضویت کلاسی، لغو/جبرانی و بار استاد. |
| پشتیبانی | `/support-desk` و CMS `/support` | محتوا، تنظیمات، audit و مدیریت اعضا و حساب‌های استاد یا پذیرش. دسترسی read-only به API مدرسه. |
| مالک | `/owner` و CMS `/support` | اختیارات مدرسه، گزارش، audit، امنیت و مدیریت همهٔ نقش‌ها. |

- سایت و CMS از دو رابط ورود استفاده می‌کنند. `server/auth.mjs` توکن Payload را در کوکی رمزنگاری‌شدهٔ `HttpOnly` می‌گذارد و `src/auth/client.ts` برای هویت به `/api/auth/*` درخواست same-origin می‌فرستد. نشست جدا برای عضو و هر نقش کارکنان است. با `SITE_URL=https` کوکی `Secure` و پیشوند `__Host-` دارد. محیط آزمایشی روی HTTP محلی اجرا شد. [Web Auth][auth] · [کلاینت Auth][authclient] · [ورود CMS][staffmodel]
- جریان دادهٔ هویت از `identity/endpoints.ts`، `session.ts` و `util.ts` به Payload `staff` و `members` می‌رسد. عمر نشست عضو ۱۴ روز و کارکنان ۸ ساعت، و عضویت در نقش و فعال‌بودن سمت سرور بررسی می‌شوند. ساخت نخستین مالک با CLI، عضو با ثبت‌نام و بقیهٔ کارکنان از پنل نقش مجاز انجام می‌شود. [هویت CMS][identity] · [مجوزها][permissions] · [راهنمای ورود][authdoc]
- OTP تنها با provider پیکربندی‌شده فعال می‌شود. از provider `console` توسعه برای محیط آزمایشی استفاده شد. این گردش، پیامک خارجی ارسال نمی‌کند. مدل تولید، provider بیرونی و جریان‌های بازیابی حساب مرزهای عملیاتی جداگانه دارند. [SMS][sms] · [هویت][identity]
- داشبورد Payload برای مالک و پشتیبانی است. roleهای دیگر از سمت سرور به آن دسترسی مدیریتی ندارند. `access/permissions.ts` مرجع ماتریس مجوزها و `school/endpoints.ts` مرجع دامنهٔ دسترسی برای هر کلاس است. [ماتریس][permissions] · [مدرسه][schoolapi]

## ۶. آموزشگاه، جلسه و گردش دادهٔ پنل‌ها

```mermaid
flowchart LR
    A["مالک یا سوپروایزر"] --> Form["فرم کلاس، ثبت‌نام، تقویم و جبرانی"]
    Form --> Gate["Web /api/school/*?as=role"]
    Gate --> Service["CMS school/endpoints.ts"]
    Service --> Rules["school/logic.ts · برنامه‌ریزی و تداخل"]
    Service --> Store[("classes + class_sessions")]
    Service --> Event[("audit_logs")]
    Store --> Mine["/school/mine"]
    Mine --> U["برنامهٔ عضو و استاد · MySchedule"]
    Store --> Report["تقویم مدیریتی و گزارش تجمیعی"]
    Member["عضو · نمایش و ارسال تمرین"] <--> Demo[("fartash-db")]
    Teach["استاد · تمرین، نمره، حضور و پیام"] <--> Demo
    Reception["پذیرش · گروه و گزارش محلی"] <--> Demo
```

1. `src/staff/school/api.ts` نگاشت نقش و پارامتر را می‌سازد. Web کوکی همان نقش را به نشست داخلی تبدیل می‌کند. CMS برای خواندن یا نوشتن، عضویت یا انتساب استاد و مجوز سطح عملیات را بررسی می‌کند. [کلاینت مدرسه][schoolclient] · [Web Auth][auth] · [School API][schoolapi]
2. کلاس شامل عنوان، زبان، سطح، استاد، زبان‌آموزان، ظرفیت، روش کلاس، اتاق یا URL، بازهٔ روزها، ساعت شروع و طول هر slot است. جلسه‌ها زمان UTC دارند و UI آن‌ها را در وقت تهران با تقویم جلالی نمایش می‌دهد. هفته از شنبه شروع می‌شود. [مدل مدرسه][schoolmodels] · [منطق مدرسه][schoollogic] · [وقت تهران][tehran]
3. ساخت کلاس و تغییر برنامه، ظرفیت و تداخل استاد، زبان‌آموز و اتاق را بررسی می‌کند. `planned` جلسه‌های هفتگی را تولید و `syncSessions` جلسات عادی آینده را با برنامه هماهنگ می‌کند. توقف یا بایگانی کلاس روی جلسات آینده اثر می‌گذارد و تاریخچهٔ قبلی با عملیات مجاز حفظ می‌شود. دامنهٔ بررسی برنامهٔ تکرارشونده تا ۲۶ هفته است. [قواعد مدرسه][schoollogic] · [عملیات مدرسه][schoolapi]
4. لغو با دلیل → صف جبرانی → پیشنهاد زمان در ۱۴ روز آینده → ثبت جلسهٔ جبرانی با پیوند به جلسهٔ اصلی. در صورت لغو جبرانی، جلسهٔ اصلی دوباره وارد صف می‌شود. مدیر می‌تواند جلسهٔ اضافه یا جابه‌جایی ثبت کند. کلاس و جلسه در گزارش‌ها، تقویم مدیر و `MySchedule` دوباره مصرف می‌شوند. [مدرسه][schoolapi] · [تقویم عضو و استاد][myschedule] · [نمای مدیریتی][schoolpages]
5. دادهٔ نمونه در `src/panel/data.ts` و `src/school/db.ts` ساخته می‌شود. تغییر تمرین، ارسال پاسخ، نمره‌دهی، اطلاعیه، حضور، ایجاد گروه و پیام‌ها از طریق `useSyncExternalStore` و رویداد storage بین تب‌های همان origin بازتاب می‌یابد. IDهایی مانند `en-b1` و `arman` برای دادهٔ محلی‌اند. صفحهٔ واقعی `/teacher/schedule` کلاس را با ID عددی استاد در Payload می‌خواند. [دادهٔ نمونه][paneldata] · [استور نمونه][demodb] · [نمای استاد][teacher] · [برنامهٔ واقعی][myschedule]

### فهرست پنل‌های وب

| ناحیه | مسیرهای زیرمجموعه | ارتباط بخش‌ها |
| --- | --- | --- |
| عضو `/panel` | پیشخوان، `courses`، `schedule`، `assignments`، `messages`، `recordings`، `certificates`، `payments`، `support`، `profile` | `schedule` از مدرسه، `profile` از هویت و تنظیمات دستگاه، باقی داده عمدتاً نمونه. تیکت، فاکتور، گواهی و ضبط در سطح نمونهٔ رابط هستند. ضبط به ویدیوی معرفی برمی‌گردد. |
| استاد `/teacher` | پیشخوان، `classes`، `schedule`، `assignments`، `attendance`، `messages`، `profile` | `?id=` جزئیات کلاس نمونه، `?tab=news` اطلاعیه، `?task=&sub=` نمره‌دهی، `?t=` گروه و `?s=` جلسهٔ حضور محلی. تغییر گذرواژه به هویت وصل است. فرم معرفی استاد در `Profile.tsx` به `updateTeacher` محلی می‌نویسد و مسیر CMS برای بیوی عمومی جداست. |
| پذیرش `/reception` | پیشخوان، `classes`، `groups`، `account` | کلاس نمونه به گروه و پیام‌ها می‌رسد. عملیات قفل، حذف و بازیابی پیام در استور مرورگر انجام می‌شود. حساب و تغییر گذرواژه به هویت مربوط است. |
| سوپروایزر `/supervisor` | پیشخوان، `classes`، `classes/:id`، `calendar`، `makeups`، `students`، `teachers`، `account` | `?new=1` فرم ساخت کلاس، مسیر جزئیات برای اعضا و جلسه‌ها و نمای هفته برای تغییر زمان. |
| مالک `/owner` | پیشخوان، `classes`، `classes/:id`، `calendar`، `makeups`، `enrol`، `teachers`، `reports`، `activity`، `security`، `staff`، `members`، `account` | اجزای مدرسه با سوپروایزر مشترک‌اند. `owner.tsx` گزارش و audit امنیتی را اضافه می‌کند. مدیریت کارکنان/اعضا با `StaffPanel.tsx` و Identity API است. |
| پشتیبانی `/support-desk` | پیشخوان، `staff`، `members`، `account` | مدیریت عملیاتی حساب‌ها. مدیریت مقاله، دوره، رسانه و تنظیمات در رابط مستقل Payload `/support` است. |

همهٔ پنل‌های هویتی از `src/panel/Shell.tsx` برای ناوبری، عنوان، حساب و ساختار موبایل استفاده می‌کنند. `src/panel/ui.tsx` قطعات مشترک مانند Modal، Empty و Icon را دارد. `src/panel/Chat.tsx` ظاهر مکالمه را بین نقش‌های نمایشی مشترک می‌کند. [پنل عضو][panel] · [پنل استاد][teacher] · [پذیرش][reception] · [پنل کارکنان][staff] · [پوستهٔ مشترک][shell]

## ۷. مرجع سریع API و زیرساخت

| رابط | مصرف‌کننده و کارکرد |
| --- | --- |
| Web `GET /__data?path=` | React هنگام جابه‌جایی مسیر عمومی. |
| Web `POST /__revalidate` | CMS با Bearer داخلی برای پاک‌کردن کش. |
| Web `/api/auth/{config,register,login,me,logout,profile,password,otp/*}` و `/api/auth/staff/*` | فرم، guard و حساب کاربری. مسیر `admin/*` روی Web برای مدیریت و گزارش. |
| Web `GET /api/school/{meta,classes,classes/:id,sessions,mine,makeups,students,teachers,reports}` | مدرسه. پیشنهاد زمان از `sessions/:id/suggest`. تمام درخواست‌ها با `as` و کوکی نقش مربوط ارسال می‌شوند. |
| Web `POST /api/school/{classes,classes/:id,classes/:id/students,classes/:id/extra,sessions/:id}` | ساخت/ویرایش، عضویت، جلسات اضافه و اقدام‌های جلسه. |
| CMS `/api/public/{site,home,teachers,articles,languages,events,courses,pages,redirects,sitemap,preview}` | Web server با `CONTENT_API_SECRET`. جزئیات محتوایی با `/:slug`. |
| CMS `/api/identity/*` و `/api/school/*` | API داخلی. Proxy استقرار این مسیرها را روی دامنهٔ عمومی CMS مسدود می‌کند. |
| CMS `/support/collections/*` و `/support/globals/*` | رابط Payload برای مالک و پشتیبانی. فهرست‌ها، ویرایش، انتشار، پیش‌نمایش، نسخه و تنظیمات. |
| CMS `/support/monitoring`، `/api/monitoring/*` و `/api/admin-tools/*` | سلامت سامانه، گزارش استفادهٔ رسانه، پیش‌نمایش کاروسل، revalidate و اجرای jobs با دسترسی نقش. |
| Web `/healthz` و CMS `/health` | liveness؛ سلامت خود DB و دیگر اجزا در monitoring بررسی می‌شود. |

[Web API][web] · [Auth و proxy مدرسه][auth] · [Content API][publicapi] · [مانیتورینگ][monitoring] · [پیکربندی Caddy][caddy]

### اجرا و استقرار

- استقرار استاتیک `Dockerfile` با Compose ریشه و Caddy است. استقرار زنده در `deploy/platform/` با PostgreSQL 16، `cms-migrate`، CMS، Web و شبکهٔ داخلی انجام می‌شود. Web و CMS به Caddy متصل می‌شوند و PostgreSQL در Compose عمومی به میزبان publish نمی‌شود. رسانه و فایل خصوصی volumeهای مجزا دارند. شِمای `cms` با migrationهای Payload/Drizzle مدیریت می‌شود. [استقرار][deploydoc] · [Compose][compose] · [Caddy][caddy]
- در اجرای آزمایشی، سرویس `postgres:16-alpine` روی loopback پورت `55432` بود. اولین migration روی پایگاه دادهٔ خالی به شِمای `cms` نیاز داشت. `CREATE SCHEMA IF NOT EXISTS cms AUTHORIZATION fartash;` روی پایگاه دادهٔ محلی و سپس `npm run migrate` هر هفت migration را اعمال کرد. seed رسمی پنج زبان، پنج استاد، پنج مقاله و تنظیمات پایه را ساخت. مالک اولیه با `npm run create-staff` ساخته شد. [تنظیم دیتابیس][config] · [ترتیب migration][migrations] · [seed][seed]
- دستورهای اجرای آزمایشی پس از تنظیم اتصال دیتابیس و secretهای محلی در جدول زیر آمده‌اند. برای CMS `npm run dev -- --hostname 127.0.0.1` و برای Web پس از بیلد `npm start` اجرا شد. فایل‌های رسانه و `private` در پوشهٔ موقت این بررسی قرار گرفتند. [اسکریپت CMS][cmspackage] · [اسکریپت Web][package]

| محیط | متغیرهای مؤثر |
| --- | --- |
| CMS | `DATABASE_URL`، `PAYLOAD_SECRET`، `CMS_PUBLIC_URL`، `SITE_URL`، `CONTENT_API_SECRET`، `SITE_REVALIDATE_URL`، `MEDIA_DIR`، `PRIVATE_FILES_DIR`، `SMS_PROVIDER`، `DISABLE_JOBS`، `OFFLINE_COURSES_FORCE_OFF` |
| Web | `PORT`، `SITE_URL`، `CMS_INTERNAL_URL`، `CONTENT_API_SECRET`، `SESSION_SECRET`، `TRUST_PROXY`، `CACHE_TTL` |
| Seed و مالک نخست | `SEED_ASSETS_DIR` در صورت نیاز، `STAFF_ROLE`، `STAFF_USERNAME`، `STAFF_NAME`، `STAFF_PASSWORD` و `STAFF_EMAIL` اختیاری |

| ترتیب اجرای محلی | دستور |
| --- | --- |
| ۱. ساخت وب از ریشه | `npm ci` سپس `npm run build` |
| ۲. آماده‌سازی CMS از پوشهٔ `cms` | `npm ci`، ایجاد شِمای `cms` در PostgreSQL خالی، سپس `npm run migrate` و `npm run seed` |
| ۳. ساخت مالک اول در CMS | `npm run create-staff` با متغیرهای جدول بالا |
| ۴. دو فرایند | CMS با `npm run dev` روی `3001` و Web با `npm start` روی `3000` |

## ۸. نقطهٔ شروع تغییرات بعدی

| اگر تغییر دربارهٔ این بخش است | مسیر تغییر و نقاطی که باید دوباره بررسی شوند |
| --- | --- |
| چیدمان خانه یا ریسپانسیو | `Home` و کامپوننت بخش + `styles.css`. رفتار Header و BottomNav، تم و محتوای پیش‌رندر را در دو viewport بررسی کنید. |
| افزودن دستهٔ محتوایی یا فیلد عمومی | مدل `cms/src/collections` یا global → migration → DTO در `public-api` و `src/content/types.ts` → route و UI → preview و sitemap. |
| افزودن صفحه و لینک | `App`، `resourceFor`، Slugهای رزرو `Pages`، navigation CMS و `BottomNav`. اگر استاتیک لازم است فهرست `prerender.mjs` نیز بررسی شود. |
| فرم تعیین سطح یا مشاورهٔ واقعی | `Placement.tsx` و `Faq.tsx`، اعتبارسنجی محلی، نیاز به endpoint و مدل پیگیری درخواست. پیام موفقیت فعلی معیار ثبت سمت سرور نیست. |
| کلاس، ظرفیت یا زمان‌بندی | `staff/school/pages.tsx`، UI مشترک، `school/api.ts`، `school/endpoints.ts` و `logic.ts`، مدل Payload و migration. برنامهٔ دانشجو و استاد و گزارش مالک را با همان جلسه بررسی کنید. |
| هویت یا نقش جدید | `permissions.ts`، endpoints هویت/مدرسه، نگاشت role و cookie در `server/auth.mjs`، `auth/client.ts`، `App` و StaffPanel. دسترسی داشبورد Payload را هم بررسی کنید. |
| پیام، تمرین، حضور یا ضبط واقعی | استور `fartash-db` و IDهای نمونه مصرف‌کنندگان کنونی‌اند. برای سروری‌کردن، قرارداد مالکیت دادهٔ آموزشی و ارتباط با `classes`، `class-sessions`، `staff` و `members` باید صریح باشد. |
| خرید و پخش دوره | کاتالوگ CMS و `contracts/payments.ts` و `contracts/enrollment.ts`. پرداخت موفق، عضویت فعال و URL امضاشدهٔ ویدیو سه نقطهٔ اتصال‌اند. صفحهٔ `/panel/payments` منبع تراکنش واقعی نیست. |
| انتشار و کش | hookهای `fields/index.ts`، revalidation CMS، `server/index.mjs`، `ContentProvider` و monitoring. یک تغییر را در درخواست سرد و تب باز مقایسه کنید. |
| رسانه یا تغییر دامنه | `Media.ts`، ساخت URL در Public API، `CMS_PUBLIC_URL`، Caddy و volume. دسترسی رسانهٔ عمومی از مرورگر و دسترسی فایل خصوصی را جدا تأیید کنید. |

### نکته‌های مرجع این نسخه

- `docs/ARCHITECTURE.md`، بخش‌هایی از `AUTH.md` و توضیحات قدیمی فاز صفر برای تاریخچه مفیدند. برای تغییرات، `migrations/index.ts`، API مدرسه و کد پنل‌ها مرجع دقیق مرز current هستند.
- فرم معرفی استاد در پنل نمایشی محلی است، حتی وقتی متن رابط به صفحهٔ عمومی اشاره می‌کند. مسیر واقعی محتوای عمومی برای تغییر بیو، `teachers` در CMS است.
- `npm run build` وب موفق شد. Vite دربارهٔ دو dynamic import در `Gate.tsx` و `Events.tsx` هشدار داد، چون استفادهٔ استاتیک هم دارند. این هشدار خروجی build را متوقف نکرد.
- این اجرا از حساب‌ها و دادهٔ مصنوعی محلی استفاده کرد. بستهٔ تحویل شامل همین سند و فایل‌های PNG است.

<a id="screenshots"></a>

## ۹. تصاویر ثبت‌شده و نتیجهٔ بازبینی مرورگر

در 268 تصویر، 134 صفحه یا وضعیت در هر دو اندازه ثبت شد. دسکتاپ `1440×900` و موبایل Chromium با پروفایل Pixel 7 روی `412×839` است. تصاویر تمام‌ارتفاع‌اند و «نمای اولیهٔ مرورگر» فقط viewport را ثبت می‌کند. همهٔ عکس‌ها در تم روشن با Playwright گرفته شدند. صفحات عمومی، شش پنل وب، داشبورد Payload، فهرست کالکشن‌ها و نمونه ویرایش‌ها در جدول آمده‌اند.

- سایت با seed رسمی شروع شد. `events-empty` و `courses-disabled` از همان وضعیت‌اند. برای دیدن حالت فعال، یک صفحهٔ بلوکی، یک رویداد پیش‌رو، یک رویداد گذشته و یک دورهٔ آفلاین در CMS محلی ساخته شد. سپس پرچم دوره و بخش رویداد خانه برای ثبت تصاویر فعال شد. پنل‌ها با حساب‌های آزمایشی و یک کلاس دارای جلسات واقعی اجرا شدند.
- بیلد وب و TypeScript CMS موفق بودند. ۱۶ بررسی مستقیم HTTP شامل cache، payload، دستهٔ مقاله، redirect، ۴۰۴، guard هر شش نقش، برنامهٔ واقعی استاد و عضو و وضعیت دورهٔ آفلاین پاس شدند. دو لغو جلسه، پیشنهاد زمان، ساخت جبرانی و باقی‌ماندن یک جلسه در صف با API واقعی محلی تأیید شد.
- مرورگر برای تصویرهای نهایی خطای JavaScript یا تصویر شکسته ثبت نکرد. در شش صفحهٔ ویرایش CMS، `scrollWidth` سند از viewport بزرگ‌تر بود. آن شش صفحه در عرض واقعی دستگاه دوباره تصویربرداری شدند. اندازه‌گیری و محدودهٔ اثر در بند بعد آمده است.
- بررسی روی Chromium و دادهٔ محلی انجام شد. محیط تولید، مرورگرهای دیگر، پرداخت، پیامک بیرونی و پخش خصوصی در محدودهٔ این اجرا قرار نگرفتند.

در 13 نمای فهرست و مانیتورینگ CMS، تصویر تمام‌صفحهٔ موبایل به‌دلیل عرض سند `445–463` پیکسل است. این عرض از خود مرورگر ثبت شده است.

در ویرایش مقاله، استاد، زبان، دوره، رویداد و صفحه، محدودهٔ اسکرول سند `10898–10919` پیکسل در دسکتاپ و `10379–10396` پیکسل در موبایل بود. کنترل‌های Lexical مانند `draggable-block-menu` و `link-editor` در سمت چپِ خارج از نما دیده شدند. Chromium موبایل در این شش مسیر `innerWidth=1648` و `scrollX=-1236` گزارش کرد. در تصویرهای خوانای ویرایش فقط آن دو کنترل خارج از نما موقتاً با CSS مرورگر عکاسی پنهان شدند. عرض سند در موبایل به `412` یا، در فرم رویداد، به `426` پیکسل رسید و تصویر در ۴۱۲ پیکسل قاب‌بندی شد. ردیف «ویرایش مقاله، نمای اولیهٔ مرورگر» صفحهٔ خالی مرورگر را پیش از اعمال CSS ثبت می‌کند. این مدرک برای بازتولید همان مشکل است.

### سایت عمومی و فرم‌ها

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| خانه با دوره و رویداد آزمایشی | `/` | `screenshots/desktop/public/home-cms-fixtures.png` | `screenshots/mobile/public/home-cms-fixtures.png` |
| کارگاه‌ها و رویدادها | `/events` | `screenshots/desktop/public/events.png` | `screenshots/mobile/public/events.png` |
| کارگاه مکالمهٔ انگلیسی — نمونهٔ محلی | `/events/review-workshop` | `screenshots/desktop/public/event.png` | `screenshots/mobile/public/event.png` |
| کارگاه برگزارشده — نمونهٔ محلی | `/events/review-past-workshop` | `screenshots/desktop/public/event-past.png` | `screenshots/mobile/public/event-past.png` |
| دوره‌های آفلاین | `/courses` | `screenshots/desktop/public/courses.png` | `screenshots/mobile/public/courses.png` |
| تمرین مکالمهٔ انگلیسی — دورهٔ نمونهٔ محلی | `/courses/review-course` | `screenshots/desktop/public/course.png` | `screenshots/mobile/public/course.png` |
| آشنایی با فرتاش | `/review-about` | `screenshots/desktop/public/cms-page.png` | `screenshots/mobile/public/cms-page.png` |
| مشاوره، اعتبارسنجی | `/#contact` | `screenshots/desktop/public/home-consult-validation.png` | `screenshots/mobile/public/home-consult-validation.png` |
| مشاوره، تأیید محلی | `/#contact` | `screenshots/desktop/public/home-consult-success.png` | `screenshots/mobile/public/home-consult-success.png` |
| خانه، وضعیت پایه | `/` | `screenshots/desktop/public/home.png` | `screenshots/mobile/public/home.png` |
| همهٔ اساتید فرتاش | `/teachers` | `screenshots/desktop/public/teachers.png` | `screenshots/mobile/public/teachers.png` |
| همهٔ مقالات | `/magazine` | `screenshots/desktop/public/magazine.png` | `screenshots/mobile/public/magazine.png` |
| مجله، فیلتر دسته‌بندی | `/magazine?category=education` | `screenshots/desktop/public/magazine-filter.png` | `screenshots/mobile/public/magazine-filter.png` |
| رویدادها، حالت خالی | `/events` | `screenshots/desktop/public/events-empty.png` | `screenshots/mobile/public/events-empty.png` |
| کاتالوگ با پرچم خاموش، ۴۰۴ | `/courses` | `screenshots/desktop/public/courses-disabled.png` | `screenshots/mobile/public/courses-disabled.png` |
| تعیین سطح رایگان | `/placement` | `screenshots/desktop/public/placement.png` | `screenshots/mobile/public/placement.png` |
| ورود به حساب کاربری | `/login` | `screenshots/desktop/public/login.png` | `screenshots/mobile/public/login.png` |
| ساخت حساب کاربری | `/register` | `screenshots/desktop/public/register.png` | `screenshots/mobile/public/register.png` |
| ورود کارکنان فرتاش | `/staff/login` | `screenshots/desktop/public/staff-login.png` | `screenshots/mobile/public/staff-login.png` |
| هدایت /blog به مجله | `/blog` | `screenshots/desktop/public/redirect-blog.png` | `screenshots/mobile/public/redirect-blog.png` |
| مسیر ناموجود، ۴۰۴ | `/missing-for-review` | `screenshots/desktop/public/not-found.png` | `screenshots/mobile/public/not-found.png` |
| ورود اساتید فرتاش | `/staff/login/teacher` | `screenshots/desktop/public/staff-login-teacher.png` | `screenshots/mobile/public/staff-login-teacher.png` |
| ورود پذیرش فرتاش | `/staff/login/reception` | `screenshots/desktop/public/staff-login-reception.png` | `screenshots/mobile/public/staff-login-reception.png` |
| ورود سوپروایزر فرتاش | `/staff/login/supervisor` | `screenshots/desktop/public/staff-login-supervisor.png` | `screenshots/mobile/public/staff-login-supervisor.png` |
| ورود پشتیبانی فرتاش | `/staff/login/support` | `screenshots/desktop/public/staff-login-support.png` | `screenshots/mobile/public/staff-login-support.png` |
| ورود مالک فرتاش | `/staff/login/owner` | `screenshots/desktop/public/staff-login-owner.png` | `screenshots/mobile/public/staff-login-owner.png` |
| استاد آرمان کیانی | `/teachers/arman-kiani` | `screenshots/desktop/public/teacher-arman-kiani.png` | `screenshots/mobile/public/teacher-arman-kiani.png` |
| استاد مهسا فرهادی | `/teachers/mahsa-farhadi` | `screenshots/desktop/public/teacher-mahsa-farhadi.png` | `screenshots/mobile/public/teacher-mahsa-farhadi.png` |
| استاد سینا رضایی | `/teachers/sina-rezaei` | `screenshots/desktop/public/teacher-sina-rezaei.png` | `screenshots/mobile/public/teacher-sina-rezaei.png` |
| استاد زهرا موسوی | `/teachers/zahra-mousavi` | `screenshots/desktop/public/teacher-zahra-mousavi.png` | `screenshots/mobile/public/teacher-zahra-mousavi.png` |
| استاد کاوه احمدی | `/teachers/kaveh-ahmadi` | `screenshots/desktop/public/teacher-kaveh-ahmadi.png` | `screenshots/mobile/public/teacher-kaveh-ahmadi.png` |
| زبان انگلیسی | `/languages/english` | `screenshots/desktop/public/language-english.png` | `screenshots/mobile/public/language-english.png` |
| زبان آلمانی | `/languages/german` | `screenshots/desktop/public/language-german.png` | `screenshots/mobile/public/language-german.png` |
| زبان فرانسوی | `/languages/french` | `screenshots/desktop/public/language-french.png` | `screenshots/mobile/public/language-french.png` |
| زبان عربی | `/languages/arabic` | `screenshots/desktop/public/language-arabic.png` | `screenshots/mobile/public/language-arabic.png` |
| زبان ترکی استانبولی | `/languages/turkish` | `screenshots/desktop/public/language-turkish.png` | `screenshots/mobile/public/language-turkish.png` |
| چگونه مهارت مکالمهٔ انگلیسی را تقویت کنیم؟ | `/magazine/english-speaking-skills` | `screenshots/desktop/public/article-english-speaking-skills.png` | `screenshots/mobile/public/article-english-speaking-skills.png` |
| اشتباهات رایج در یادگیری آلمانی | `/magazine/common-german-mistakes` | `screenshots/desktop/public/article-common-german-mistakes.png` | `screenshots/mobile/public/article-common-german-mistakes.png` |
| عبارات پرکاربرد زبان فرانسوی | `/magazine/useful-french-phrases` | `screenshots/desktop/public/article-useful-french-phrases.png` | `screenshots/mobile/public/article-useful-french-phrases.png` |
| عادت‌های روزانه برای یادگیری سریع‌تر | `/magazine/daily-learning-habits` | `screenshots/desktop/public/article-daily-learning-habits.png` | `screenshots/mobile/public/article-daily-learning-habits.png` |
| بهترین ابزارهای آنلاین برای تمرین شنیداری | `/magazine/online-listening-tools` | `screenshots/desktop/public/article-online-listening-tools.png` | `screenshots/mobile/public/article-online-listening-tools.png` |
| تعیین سطح، اعتبارسنجی | `/placement` | `screenshots/desktop/public/placement-validation.png` | `screenshots/mobile/public/placement-validation.png` |
| تعیین سطح، تأیید محلی | `/placement` | `screenshots/desktop/public/placement-success.png` | `screenshots/mobile/public/placement-success.png` |
| خانه، پرسش باز | `/#contact` | `screenshots/desktop/public/home-faq-open.png` | `screenshots/mobile/public/home-faq-open.png` |

### پنل زبان‌آموز

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| برنامه با لغو و جبرانی | `/panel/schedule` | `screenshots/desktop/member/schedule-changes.png` | `screenshots/mobile/member/schedule-changes.png` |
| فرم پاسخ تمرین | `/panel/assignments` | `screenshots/desktop/member/assignment-dialog.png` | `screenshots/mobile/member/assignment-dialog.png` |
| نمای فاکتور نمونه | `/panel/payments` | `screenshots/desktop/member/invoice-dialog.png` | `screenshots/mobile/member/invoice-dialog.png` |
| نمای پخش ویدیوی نمونه | `/panel/recordings` | `screenshots/desktop/member/recording-dialog.png` | `screenshots/mobile/member/recording-dialog.png` |
| نمای گواهی نمونه | `/panel/certificates` | `screenshots/desktop/member/certificate-dialog.png` | `screenshots/mobile/member/certificate-dialog.png` |
| فرم تیکت نمونه | `/panel/support` | `screenshots/desktop/member/ticket-dialog.png` | `screenshots/mobile/member/ticket-dialog.png` |
| داشبورد | `/panel` | `screenshots/desktop/member/dashboard.png` | `screenshots/mobile/member/dashboard.png` |
| دوره‌های من | `/panel/courses` | `screenshots/desktop/member/courses.png` | `screenshots/mobile/member/courses.png` |
| برنامهٔ کلاس‌ها | `/panel/schedule` | `screenshots/desktop/member/schedule.png` | `screenshots/mobile/member/schedule.png` |
| تکالیف و آزمون‌ها | `/panel/assignments` | `screenshots/desktop/member/assignments.png` | `screenshots/mobile/member/assignments.png` |
| گروه‌های کلاس | `/panel/messages` | `screenshots/desktop/member/messages.png` | `screenshots/mobile/member/messages.png` |
| جلسات ضبط‌شده | `/panel/recordings` | `screenshots/desktop/member/recordings.png` | `screenshots/mobile/member/recordings.png` |
| گواهی‌ها | `/panel/certificates` | `screenshots/desktop/member/certificates.png` | `screenshots/mobile/member/certificates.png` |
| پرداخت‌ها | `/panel/payments` | `screenshots/desktop/member/payments.png` | `screenshots/mobile/member/payments.png` |
| پشتیبانی | `/panel/support` | `screenshots/desktop/member/support.png` | `screenshots/mobile/member/support.png` |
| پروفایل و تنظیمات | `/panel/profile` | `screenshots/desktop/member/profile.png` | `screenshots/mobile/member/profile.png` |
| داخل گروه نمونه | `/panel/messages?t=g-en-b1` | `screenshots/desktop/member/demo-group-thread.png` | `screenshots/mobile/member/demo-group-thread.png` |

### پنل استاد

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| برنامه با لغو و جبرانی | `/teacher/schedule` | `screenshots/desktop/teacher/schedule-changes.png` | `screenshots/mobile/teacher/schedule-changes.png` |
| پیشخوان | `/teacher` | `screenshots/desktop/teacher/dashboard.png` | `screenshots/mobile/teacher/dashboard.png` |
| کلاس‌های من | `/teacher/classes` | `screenshots/desktop/teacher/classes.png` | `screenshots/mobile/teacher/classes.png` |
| برنامهٔ تدریس | `/teacher/schedule` | `screenshots/desktop/teacher/schedule.png` | `screenshots/mobile/teacher/schedule.png` |
| تکالیف و نمره‌دهی | `/teacher/assignments` | `screenshots/desktop/teacher/assignments.png` | `screenshots/mobile/teacher/assignments.png` |
| حضور و غیاب | `/teacher/attendance` | `screenshots/desktop/teacher/attendance.png` | `screenshots/mobile/teacher/attendance.png` |
| گروه‌های کلاس | `/teacher/messages` | `screenshots/desktop/teacher/messages.png` | `screenshots/mobile/teacher/messages.png` |
| پروفایل و تنظیمات | `/teacher/profile` | `screenshots/desktop/teacher/profile.png` | `screenshots/mobile/teacher/profile.png` |
| جزئیات کلاس نمونه | `/teacher/classes?id=en-b1` | `screenshots/desktop/teacher/demo-class-detail.png` | `screenshots/mobile/teacher/demo-class-detail.png` |
| اطلاعیهٔ کلاس نمونه | `/teacher/classes?id=en-b1&tab=news` | `screenshots/desktop/teacher/demo-class-announcements.png` | `screenshots/mobile/teacher/demo-class-announcements.png` |
| جزئیات تکلیف نمونه | `/teacher/assignments?task=a4` | `screenshots/desktop/teacher/demo-assignment-detail.png` | `screenshots/mobile/teacher/demo-assignment-detail.png` |
| داخل گروه نمونه | `/teacher/messages?t=g-en-b1` | `screenshots/desktop/teacher/demo-group-thread.png` | `screenshots/mobile/teacher/demo-group-thread.png` |

### پنل پذیرش

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| پیشخوان | `/reception` | `screenshots/desktop/reception/dashboard.png` | `screenshots/mobile/reception/dashboard.png` |
| همهٔ کلاس‌ها | `/reception/classes` | `screenshots/desktop/reception/classes.png` | `screenshots/mobile/reception/classes.png` |
| گروه‌های کلاس | `/reception/groups` | `screenshots/desktop/reception/groups.png` | `screenshots/mobile/reception/groups.png` |
| حساب من | `/reception/account` | `screenshots/desktop/reception/account.png` | `screenshots/mobile/reception/account.png` |
| جزئیات کلاس نمونه | `/reception/classes?id=en-b1` | `screenshots/desktop/reception/demo-class-detail.png` | `screenshots/mobile/reception/demo-class-detail.png` |
| داخل گروه نمونه | `/reception/groups?t=g-en-b1` | `screenshots/desktop/reception/demo-group-thread.png` | `screenshots/mobile/reception/demo-group-thread.png` |

### پنل سوپروایزر

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| جبرانی‌ها | `/supervisor/makeups` | `screenshots/desktop/supervisor/makeups.png` | `screenshots/mobile/supervisor/makeups.png` |
| جزئیات کلاس، اعضا و جلسه‌ها | `/supervisor/classes/1` | `screenshots/desktop/supervisor/class-detail.png` | `screenshots/mobile/supervisor/class-detail.png` |
| پیشخوان | `/supervisor` | `screenshots/desktop/supervisor/dashboard.png` | `screenshots/mobile/supervisor/dashboard.png` |
| کلاس‌ها | `/supervisor/classes` | `screenshots/desktop/supervisor/classes.png` | `screenshots/mobile/supervisor/classes.png` |
| تقویم کلاس‌ها | `/supervisor/calendar` | `screenshots/desktop/supervisor/calendar.png` | `screenshots/mobile/supervisor/calendar.png` |
| زبان‌آموزان و ثبت‌نام | `/supervisor/students` | `screenshots/desktop/supervisor/students.png` | `screenshots/mobile/supervisor/students.png` |
| اساتید | `/supervisor/teachers` | `screenshots/desktop/supervisor/teachers.png` | `screenshots/mobile/supervisor/teachers.png` |
| حساب من | `/supervisor/account` | `screenshots/desktop/supervisor/account.png` | `screenshots/mobile/supervisor/account.png` |

### پنل مالک

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| جبرانی‌ها | `/owner/makeups` | `screenshots/desktop/owner/makeups.png` | `screenshots/mobile/owner/makeups.png` |
| جزئیات کلاس، اعضا و جلسه‌ها | `/owner/classes/1` | `screenshots/desktop/owner/class-detail.png` | `screenshots/mobile/owner/class-detail.png` |
| پیشخوان | `/owner` | `screenshots/desktop/owner/dashboard.png` | `screenshots/mobile/owner/dashboard.png` |
| کلاس‌ها | `/owner/classes` | `screenshots/desktop/owner/classes.png` | `screenshots/mobile/owner/classes.png` |
| تقویم کلاس‌ها | `/owner/calendar` | `screenshots/desktop/owner/calendar.png` | `screenshots/mobile/owner/calendar.png` |
| ثبت‌نام در کلاس | `/owner/enrol` | `screenshots/desktop/owner/enrol.png` | `screenshots/mobile/owner/enrol.png` |
| پیشخوان | `/owner/teachers` | `screenshots/desktop/owner/teachers.png` | `screenshots/mobile/owner/teachers.png` |
| گزارش‌ها | `/owner/reports` | `screenshots/desktop/owner/reports.png` | `screenshots/mobile/owner/reports.png` |
| گزارش رویدادها | `/owner/activity` | `screenshots/desktop/owner/activity.png` | `screenshots/mobile/owner/activity.png` |
| امنیت | `/owner/security` | `screenshots/desktop/owner/security.png` | `screenshots/mobile/owner/security.png` |
| کارکنان | `/owner/staff` | `screenshots/desktop/owner/staff.png` | `screenshots/mobile/owner/staff.png` |
| حساب‌های کاربران | `/owner/members` | `screenshots/desktop/owner/members.png` | `screenshots/mobile/owner/members.png` |
| حساب من | `/owner/account` | `screenshots/desktop/owner/account.png` | `screenshots/mobile/owner/account.png` |
| فرم کلاس جدید | `/owner/classes?new=1` | `screenshots/desktop/owner/new-class.png` | `screenshots/mobile/owner/new-class.png` |

### پنل پشتیبانی وب

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| پیشخوان | `/support-desk` | `screenshots/desktop/support/dashboard.png` | `screenshots/mobile/support/dashboard.png` |
| اساتید و پذیرش | `/support-desk/staff` | `screenshots/desktop/support/staff.png` | `screenshots/mobile/support/staff.png` |
| زبان‌آموزان | `/support-desk/members` | `screenshots/desktop/support/members.png` | `screenshots/mobile/support/members.png` |
| حساب من | `/support-desk/account` | `screenshots/desktop/support/account.png` | `screenshots/mobile/support/account.png` |

### Content Hub و داشبورد Payload

| صفحه یا وضعیت | مسیر در اجرا | دسکتاپ | موبایل |
| --- | --- | --- | --- |
| ورود — داشبورد پشتیبانی فرتاش | `/support/login` | `screenshots/desktop/cms/login.png` | `screenshots/mobile/cms/login.png` |
| سلام، مالک آزمایشی | `/support` | `screenshots/desktop/cms/dashboard.png` | `screenshots/mobile/cms/dashboard.png` |
| وضعیت سامانه و ابزارهای عیب‌یابی | `/support/monitoring` | `screenshots/desktop/cms/monitoring.png` | `screenshots/mobile/cms/monitoring.png` |
| مجله | `/support/collections/articles` | `screenshots/desktop/cms/articles.png` | `screenshots/mobile/cms/articles.png` |
| اساتید | `/support/collections/teachers` | `screenshots/desktop/cms/teachers.png` | `screenshots/mobile/cms/teachers.png` |
| دوره‌های آفلاین | `/support/collections/courses` | `screenshots/desktop/cms/courses.png` | `screenshots/mobile/cms/courses.png` |
| کارگاه‌ها و رویدادها | `/support/collections/events` | `screenshots/desktop/cms/events.png` | `screenshots/mobile/cms/events.png` |
| زبان‌ها | `/support/collections/languages` | `screenshots/desktop/cms/languages.png` | `screenshots/mobile/cms/languages.png` |
| صفحه‌های عمومی | `/support/collections/pages` | `screenshots/desktop/cms/pages.png` | `screenshots/mobile/cms/pages.png` |
| نویسندگان | `/support/collections/authors` | `screenshots/desktop/cms/authors.png` | `screenshots/mobile/cms/authors.png` |
| دسته‌بندی‌ها | `/support/collections/categories` | `screenshots/desktop/cms/categories.png` | `screenshots/mobile/cms/categories.png` |
| برچسب‌ها | `/support/collections/tags` | `screenshots/desktop/cms/tags.png` | `screenshots/mobile/cms/tags.png` |
| کتابخانهٔ رسانه | `/support/collections/media` | `screenshots/desktop/cms/media.png` | `screenshots/mobile/cms/media.png` |
| فایل‌های خصوصی دوره‌ها | `/support/collections/private-files` | `screenshots/desktop/cms/private-files.png` | `screenshots/mobile/cms/private-files.png` |
| تغییر مسیرها | `/support/collections/redirects` | `screenshots/desktop/cms/redirects.png` | `screenshots/mobile/cms/redirects.png` |
| گزارش رویدادها | `/support/collections/audit-logs` | `screenshots/desktop/cms/audit-logs.png` | `screenshots/mobile/cms/audit-logs.png` |
| کارکنان | `/support/collections/staff` | `screenshots/desktop/cms/staff.png` | `screenshots/mobile/cms/staff.png` |
| صفحهٔ اصلی | `/support/globals/home-layout` | `screenshots/desktop/cms/home-layout.png` | `screenshots/mobile/cms/home-layout.png` |
| منو و پیوندهای سایت | `/support/globals/navigation` | `screenshots/desktop/cms/navigation.png` | `screenshots/mobile/cms/navigation.png` |
| اطلاعات آموزشگاه | `/support/globals/site-settings` | `screenshots/desktop/cms/site-settings.png` | `screenshots/mobile/cms/site-settings.png` |
| قابلیت‌های سایت | `/support/globals/feature-flags` | `screenshots/desktop/cms/feature-flags.png` | `screenshots/mobile/cms/feature-flags.png` |
| بهترین ابزارهای آنلاین برای تمرین شنیداری | `/support/collections/articles/5` | `screenshots/desktop/cms/edit-articles.png` | `screenshots/mobile/cms/edit-articles.png` |
| استاد آرمان کیانی | `/support/collections/teachers/1` | `screenshots/desktop/cms/edit-teachers.png` | `screenshots/mobile/cms/edit-teachers.png` |
| زبان انگلیسی | `/support/collections/languages/1` | `screenshots/desktop/cms/edit-languages.png` | `screenshots/mobile/cms/edit-languages.png` |
| تمرین مکالمهٔ انگلیسی — دورهٔ نمونهٔ محلی | `/support/collections/courses/1` | `screenshots/desktop/cms/edit-courses.png` | `screenshots/mobile/cms/edit-courses.png` |
| کارگاه مکالمهٔ انگلیسی — نمونهٔ محلی | `/support/collections/events/1` | `screenshots/desktop/cms/edit-events.png` | `screenshots/mobile/cms/edit-events.png` |
| دربارهٔ فرتاش — نمونهٔ محلی | `/support/collections/pages/1` | `screenshots/desktop/cms/edit-pages.png` | `screenshots/mobile/cms/edit-pages.png` |
| blog-laptop.webp | `/support/collections/media/10` | `screenshots/desktop/cms/edit-media.png` | `screenshots/mobile/cms/edit-media.png` |
| ویرایش مقاله، نمای اولیهٔ مرورگر | `/support/collections/articles/5` | `screenshots/desktop/cms/editor-viewport.png` | `screenshots/mobile/cms/editor-viewport.png` |

[commit]: https://github.com/mtmtest2/Newideaforfartash/commit/45965790b2216ec05e4f0e818b59a61b8a5cb586
[main]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/main.tsx
[app]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/App.tsx
[web]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/server/index.mjs
[auth]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/server/auth.mjs
[config]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/payload.config.ts
[cmsapp]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/app
[migrations]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/migrations
[contracts]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/contracts
[deploy]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/deploy
[compose]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/deploy/platform/docker-compose.yml
[oldarch]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/docs/ARCHITECTURE.md
[schoolmodels]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/school/collections.ts
[authclient]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/auth/client.ts
[package]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/package.json
[prerender]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/scripts/prerender.mjs
[entry]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/entry-server.tsx
[page]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/scripts/page.mjs
[routes]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/content/routes.ts
[context]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/content/context.tsx
[fallback]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/content/fallback.ts
[revalidate]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/lib/revalidate.ts
[publicapi]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/public-api/endpoints.ts
[media]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/collections/Media.ts
[home]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/pages/Home.tsx
[publicpages]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/pages/content
[components]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/components
[css]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/styles.css
[collections]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/collections/content.ts
[globals]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/globals
[fields]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/fields/index.ts
[dto]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/content/types.ts
[publicdir]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/public-api
[preview]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/lib/preview.ts
[seodoc]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/docs/CMS-SEO.md
[seed]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/scripts/seed.ts
[offlinedoc]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/docs/OFFLINE-COURSES.md
[staffmodel]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/collections/Staff.ts
[identity]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/identity
[permissions]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/access/permissions.ts
[authdoc]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/docs/AUTH.md
[sms]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/identity/sms.ts
[schoolapi]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/school/endpoints.ts
[schoolclient]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/staff/school/api.ts
[schoollogic]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/school/logic.ts
[tehran]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/lib/tehran.ts
[myschedule]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/staff/school/mine.tsx
[schoolpages]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/staff/school/pages.tsx
[paneldata]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/panel/data.ts
[demodb]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/school/db.ts
[panel]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/panel/Panel.tsx
[teacher]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/teacher/Teacher.tsx
[reception]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/reception/Reception.tsx
[staff]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/staff/StaffPanel.tsx
[shell]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/src/panel/Shell.tsx
[monitoring]: https://github.com/mtmtest2/Newideaforfartash/tree/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/src/monitoring
[caddy]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/deploy/platform/Caddyfile.snippet
[deploydoc]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/docs/CMS-DEPLOYMENT.md
[cmspackage]: https://github.com/mtmtest2/Newideaforfartash/blob/45965790b2216ec05e4f0e818b59a61b8a5cb586/cms/package.json
