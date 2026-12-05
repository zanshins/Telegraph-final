# ⚡ Zgram — Real Telegram Client

A full-featured Telegram web client with session string login.

**Channel:** t.me/zanshin_channel

## Deploy on Railway (Free)

1. Upload all files to a new GitHub repo
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Select your repo → Deploy
4. Open the generated URL and login with your session string

## Session String

Get one with Pyrogram:
```bash
pip install pyrogram tgcrypto
python3 -c "
from pyrogram import Client
app = Client('me', api_id=2040, api_hash='b18441a1ff607e10a989891a5462e627')
with app:
    print(app.export_session_string())
"
```

## Features
- ✅ Real Telegram connection via GramJS
- ✅ Full chat list with filters
- ✅ Send/receive messages (real-time polling)
- ✅ Pyrogram / Telethon / GramJS session support
- ✅ SQLite .session file support
- ✅ Dark mode + theme colors
- ✅ Custom wallpapers
- ✅ HTML backup export
- ✅ Contacts list
- ✅ Active sessions viewer
- ✅ Premium features unlocked
- ✅ Emoji panel, reply, forward
- ✅ Mobile responsive

## Stack
- Backend: Node.js + Express + GramJS
- Frontend: Vanilla JS + CSS (no frameworks)
- Deploy: Railway / Vercel
