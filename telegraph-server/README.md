# ✈️ Telegraph — Real Telegram Client

کلاینت واقعی تلگرام با ورود از طریق **Session String** — بدون VPS، رایگان روی Vercel

## 🚀 دیپلوی رایگان روی Vercel (5 دقیقه)

### قدم ۱ — Fork کن
این repo را روی GitHub خودت fork کن

### قدم ۲ — Vercel
1. برو به [vercel.com](https://vercel.com) و با GitHub لاگین کن
2. روی **New Project** کلیک کن
3. همین repo را انتخاب کن
4. روی **Deploy** کلیک کن — تمام!

### قدم ۳ — Environment Variables (اختیاری)
در Vercel → Settings → Environment Variables:
```
API_ID = 2040
API_HASH = b18441a1ff607e10a989891a5462e627
```
> می‌تونی API_ID و API_HASH خودت را از [my.telegram.org](https://my.telegram.org) بگیری

## 💻 اجرای محلی

```bash
npm install
node server.js
# باز کن: http://localhost:3000
```

## 🔑 چطور Session String بگیرم؟

### روش ۱ — Pyrogram (پیشنهادی)
```python
pip install pyrogram tgcrypto
python3 -c "
from pyrogram import Client
app = Client('my_account', api_id=YOUR_API_ID, api_hash='YOUR_API_HASH')
with app:
    print(app.export_session_string())
"
```

### روش ۲ — Telethon
```python
pip install telethon
python3 -c "
from telethon.sync import TelegramClient
from telethon.sessions import StringSession
with TelegramClient(StringSession(), YOUR_API_ID, 'YOUR_API_HASH') as c:
    print(c.session.save())
"
```

### روش ۳ — آنلاین
بات‌های تلگرامی مثل `@StringSessionBot` (با احتیاط استفاده کن)

## ⚠️ هشدار امنیتی
هرگز Session String خود را با کسی به اشتراک نگذارید.
Session String دسترسی کامل به اکانت تلگرام شما را می‌دهد.

## 🛠 قابلیت‌ها
- ✅ لاگین با Session String (Pyrogram/Telethon)
- ✅ نمایش چت‌های واقعی از اکانت تلگرام
- ✅ ارسال و دریافت پیام واقعی
- ✅ پشتیبانی از گروه، کانال، باکس خصوصی، ربات
- ✅ تنظیمات پروکسی (SOCKS5/MTProto/HTTP)
- ✅ دارک مود
- ✅ ریسپانسیو (موبایل + دسکتاپ)
- ✅ ذخیره سشن در localStorage
- ✅ polling خودکار برای پیام‌های جدید

## 📱 ساخت APK (اندروید)

```bash
npm install -g @capacitor/cli
npx cap init Telegraph com.telegraph.app
npx cap add android
npx cap sync
npx cap open android
# در Android Studio: Build → Generate Signed APK
```
