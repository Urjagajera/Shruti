# Shruti

**Turn photos of a book into a digital book you can read and listen to at the same time.**

Photograph the pages of any English book. Shruti reads the text from the photos, builds a book you can style, and reads it aloud with **every spoken word highlighted**. Tap any word to see its meaning, with an optional Gujarati or Hindi translation, and save it to your own word list.

Shruti is an installable web app (PWA): open it in a browser, add it to your Home Screen, and use it like an app, offline too. It is built for students and readers, and uses only free tools and services.

---

## Contents

- [Features](#features)
- [Getting started](#getting-started)
- [Using Shruti on an iPad or phone](#using-shruti-on-an-ipad-or-phone)
- [Where your data lives](#where-your-data-lives)
- [Online copy (Neon PostgreSQL)](#online-copy-neon-postgresql)
- [Accounts and login (Neon Auth)](#accounts-and-login-neon-auth)
- [Exact text from photos (Gemini)](#exact-text-from-photos-and-natural-voices-gemini)
- [Deploying to Vercel](#deploying-to-vercel)
- [Environment variables](#environment-variables)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Customising the look](#customising-the-look)
- [Roadmap](#roadmap)
- [Credits](#credits)

---

## Features

### Make books
- **Books from photos**: take photos or pick several from the gallery, then crop each to the page. The text is read exactly by Google Gemini when it is set up ([see below](#exact-text-from-photos-and-natural-voices-gemini)); offline or without it, a reader built into the browser is used: it flattens curved pages, evens out shadows, turns sideways photos upright and rebuilds the paragraphs.
- **Books from PDFs**: choose a PDF and pick which pages to add (for example 1 to 40); every PDF page becomes a book page with its picture. Text inside the PDF is copied exactly; scanned PDFs are read like photos.
- **Check text**: on the book page, Shruti reads the saved photos again and shows every word that differs from your text. You decide page by page; nothing changes by itself, every change can be undone, and highlights and topics move along with their words.
- **Fix and arrange**: edit any page's text next to its photo, type pages by hand, reorder or delete pages.
- **Chapters**: mark the page where a chapter starts; jump between chapters from Contents.
- **Covers**: upload your own cover photo, **find a real cover online** (Open Library), or use a drawn cover in a colour of your choice.
- **Categories**: every book sits in one category, such as Fiction, Classics, Mystery, Study, or one you type yourself.
- **Page style per book**: paper texture (white, cream, old paper, lined, night), font and text size.
- **Sample books**: add six public-domain classics with real covers to try Shruti straight away.

### Read and listen
- **Read along**: the voice reads the page while each word is highlighted. Play, pause, speed 0.5× to 2×, choice of voice, automatic page turning.
- **Natural voices**: with the Gemini key set up, books are read by human-sounding voices (2 female, 2 male) instead of the device's robotic one. Listened pages are saved on the device; offline, or if Google is busy, the device voice takes over.
- **Tap a word** to see its English meaning, an optional Gujarati (ગુજરાતી) or Hindi (हिन्दी) translation, save it, or start reading from it.
- **Text size**: A− / A+ and a slider (14–36px), saved per book.
- **Bookmarks, highlights and notes**: select text to highlight it or add a note.
- **Search** any word across the whole book and jump to it.
- **Sleep timer**: stop after 5–60 minutes, at the end of the page, or at the end of the chapter.
- **Finish a book**: listen to the end, or tap Finish on the last page; finished books move to the Finished shelf.

### Learn and track
- **My words**: saved words with their meaning and the sentence they came from, plus practice flashcards.
- **Progress**: daily reading goal, streak, a 7-day chart, reading time, pages and books finished.
- **Home dashboard**: continue reading (shown as an open book), your books, a reading-schedule week view and recent notes.
- **Library**: wooden shelves (Currently reading, Next up, Finished), shelves by category, and an All books grid with filters and search.

### Look and feel
- **Paper** (light, the default) with a matching **Paper Night**; or Auto, which follows the device's light or dark mode.
- **Made for every screen**: phones get a bottom tab bar; tablets get a labelled side rail, two-column home and side panels in the reader; computers get a slim icon rail.

---

## Getting started

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
git clone https://github.com/Urjagajera/Shruti.git
cd Shruti
npm install
npm run dev
```

Open http://localhost:5173. To try it quickly: **Settings → Sample books → Add 6 classic books**.

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build the production site into `dist/` |
| `npm run preview` | Serve the built site locally |
| `npm run icons` | Regenerate app icons from `public/icon.svg` |

Reading aloud uses the browser's built-in voices: Chrome, Edge and Safari all work.

---

## Using Shruti on an iPad or phone

1. Open your deployed link (for example `https://your-app.vercel.app`) in **Safari** on iPad/iPhone, or **Chrome** on Android.
2. **iPad / iPhone:** tap **Share → Add to Home Screen**. **Android / computer:** use **Install app** (also in Settings).
3. Open Shruti from the new icon from now on.

Opening it from the Home Screen matters on Apple devices: Safari deletes a website's saved data if it is not opened for 7 days, but keeps the data of apps added to the Home Screen.

---

## Where your data lives

With [login](#accounts-and-login-neon-auth) switched on, everyone signs in with email and password and sees only their own books; without it the app opens straight into one shared library. Each device keeps its library in the browser's storage (IndexedDB): books, page photos, covers, notes, saved words, reading progress and settings. It stays across restarts and works offline. Optionally, an [online copy](#online-copy-neon-postgresql) in your own Neon database keeps devices in sync.

- **Protected storage**: Shruti asks the browser to keep its data permanently. Browsers grant this to installed apps (see above). Settings shows whether it is protected and how much space the library uses.
- **Backup and restore**: Settings → *Your library on this device*:
  - **Download backup** saves everything (photos and covers included) as one `.json` file.
  - **Restore from backup** adds a backup to the device. Nothing already there is removed.
  - Use this to move a library between devices (e.g. PC → iPad) or to keep a safe copy in iCloud Drive / Google Drive.
- **Data belongs to the web address**: if Shruti moves to a new address, carry the library over with a backup (or reconnect the online copy).

---

## Online copy (Neon PostgreSQL)

Keeps your library in your own PostgreSQL database as well, so it is backed up automatically and every device (e.g. PC and iPad) shares the same books, photos, notes, words and reading progress. It switches on by itself on every device when the site has a database.

> **Important:** without [login](#accounts-and-login-neon-auth), **anyone who can open your site can read and change the library**. Switch login on before sharing the address.

**How it works**

```
iPad / PC (browser, IndexedDB) ──►  /api/*  (Vercel functions)  ──►  Neon PostgreSQL
                                                         DATABASE_URL stays on the server
```

- Each device keeps working offline; changes are sent when online: a few seconds after each change, when the app comes back to the screen, when the connection returns, and every 2 minutes.
- If two devices change the same item, the newest change wins. Reading position per book keeps the most recent; reading time per day keeps the larger value.
- Page photos and covers are stored in the database too (`shruti_blobs`).
- The API creates its tables on first use: `shruti_records` (books, pages, notes, words), `shruti_blobs` (images), `shruti_kv` (reading progress, stats).

**Set it up**

1. Create a free project at [neon.tech](https://neon.tech) (or add Neon from Vercel's Storage tab) and copy its connection string.
2. Put `DATABASE_URL` in `.env` (local) and in Vercel's environment variables (deployed).
3. Open Shruti: the online copy turns on by itself. The first sync uploads this device's books and downloads what is already online. It can be turned off per device in **Settings → Online copy**.

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Is the online copy set up on this site? Returns no library data |
| `POST /api/sync` | Send changes; receive changes since the device's last sync; merge progress and stats |
| `GET` / `POST /api/blob` | Download / upload a page photo or cover |

`npm run dev` serves these endpoints too (via a small Vite plugin), so no Vercel CLI is needed locally.

---

## Accounts and login (Neon Auth)

People sign up with **email and password** and confirm their email with a **6-digit code**; a forgotten password is reset with a code by email. Login runs on [Neon Auth](https://neon.com/docs/auth/overview) in the same Neon project as the online copy: free for up to 60,000 users a month. Anyone with the site address can create an account, and **each account only ever sees its own books**.

**Switching it on**

1. **Neon console → your project → Auth → Enable Auth.**
2. In the Auth settings, turn on **Sign-up with Email** and **Verify at Sign-up**.
3. Under **Domains**, add your site's exact address, e.g. `https://your-app.vercel.app` (no slash at the end). Localhost is allowed already for testing.
4. Copy the **Base URL**.
5. In Vercel → **Settings → Environment Variables**, add:
   - `VITE_NEON_AUTH_URL` = the Base URL
   - `OWNER_EMAIL` = the email that should receive the books saved before login existed
6. **Redeploy.** Every device now shows the sign-in screen.

**What happens to the library from before login:** the first time the `OWNER_EMAIL` account signs in (after confirming the email), every book, page, photo, note, word and reading position saved before becomes that account's. No other account can get them. On a device that already had the library, it is copied into the account's library on that device (the old copy is kept, never deleted), so photos don't download again.

**How books are kept apart:** every row in the database has an owner. The app sends the signed-in user's token with each request; the server checks it against Neon Auth's published keys and only reads or writes that user's rows. Gemini features (text from photos, natural voices) are for signed-in users only, so strangers can't use up your free key. On a shared iPad, each account has its own library on the device.

**Emails** come from Neon's built-in sender (`auth@mail.myneon.app`), which Neon says is rate-limited and meant for getting started. To send from your own address later: Neon console → Auth → settings → **Custom SMTP provider**.

---

## Exact text from photos and natural voices (Gemini)

The reader built into the browser (Tesseract) flattens curved pages before reading and gets most words right on sharp photos, but still makes mistakes in blurred or dark ones and with unusual names. For exact text, Shruti can send each cropped page photo to **Google Gemini**, which reads it word for word.

1. Open [Google AI Studio → API keys](https://aistudio.google.com/apikey) and create a key. It is free and needs no card.
2. On Vercel, add it as `GEMINI_API_KEY` under **Settings → Environment Variables**, then redeploy. For local development, put it in `.env`.

That's all: **Add pages** now says "Reading the page exactly…". Shruti asks Gemini Flash-Lite first (a few seconds per page) and Gemini Flash if that one fails or is slow; the first good answer wins (set `GEMINI_MODEL` to try another one first). Up to three pages are read at once and added in order.

- The free tier has limits per minute and per day (see yours in [Google AI Studio](https://aistudio.google.com/rate-limit)). At the per-minute limit, or if Google is busy, Shruti waits and tries again.
- Offline, without a key, when the daily limit is used up, or if Google stays busy, the in-browser reader takes over and you are asked to check doubtful pages.
- **Read again from photo:** tap ✎ on a page to have its saved photo read again, for example after a day when the limit was used up. The new text is only kept when you tap Save, and **Show earlier text** brings the previous version back. **Check text** does the same for many pages at once.
- **Well-known books:** Google sometimes refuses to copy a page of a famous published book. Such pages are read by the browser's own reader instead.
- The same key also gives the **natural reading voices** (`api/tts.js`): the text being read is sent to Google and the voice comes back as audio. Each passage is saved on the device, so a page you have heard before plays instantly, free and offline.
- **Privacy:** page photos are sent to Google to be read. On the free tier Google may use what is sent to improve its products, so don't photograph pages with private information.
- The key stays on the server (`api/ocr.js`); the browser never sees it.

---

## Deploying to Vercel

The project is ready for Vercel (`vercel.json` sends every route to the app).

1. Push this repository to GitHub.
2. On [vercel.com](https://vercel.com): **Add New → Project**, import the GitHub repository.
3. Vercel detects **Vite** automatically: build command `npm run build`, output folder `dist`. The files in `api/` become serverless functions automatically.
4. Under **Environment Variables**, add `DATABASE_URL` (for the online copy) and `GEMINI_API_KEY` (for exact text from photos), then **Deploy**.

Every push to the main branch redeploys automatically. Vercel serves the site over HTTPS, which installing as an app needs.

Without the online copy, any static host (Netlify, Cloudflare Pages) also works: `public/_redirects` handles routing on Netlify.

---

## Environment variables

Copy `.env.example` to `.env` for local development; on Vercel, add them under **Project → Settings → Environment Variables**. **Never commit `.env`**: it is ignored by git.

| Variable | Used by | Needed for |
|---|---|---|
| `DATABASE_URL` | Server only (`api/`): Neon PostgreSQL connection string | Online copy |
| `VITE_NEON_AUTH_URL` | Website and server: Neon Auth Base URL (not a secret) | Login |
| `OWNER_EMAIL` | Server only: the account that receives the books saved before login | Login |
| `GEMINI_API_KEY` | Server only (`api/ocr.js`): free Google AI Studio key | Exact text from photos |
| `GEMINI_MODEL` | Server only, optional | A specific Gemini model to try first (default: Flash-Lite, then Flash) |
| `GEMINI_TTS_MODEL` | Server only, optional | A specific Gemini speech model for the natural voices |

> Variables starting with `VITE_` are built into the website and visible to anyone. **Never put the database URL or the Gemini key in a `VITE_` variable.** They are read only by the functions in `api/`, never by the browser.


---

## Tech stack

| Part | Tool (all free) | Where |
|---|---|---|
| App | React 18, React Router, Vite | `src/` |
| Installable app + offline | vite-plugin-pwa (Workbox) | `vite.config.js` |
| Storage on the device | IndexedDB via Dexie | `src/db.js` |
| Text from photos (OCR) | Tesseract.js, runs in the browser | `src/lib/ocr.js`, `src/lib/dewarp.js`, `src/lib/lines.js`, `src/lib/image.js` |
| Read aloud + word highlight | Browser Web Speech API | `src/lib/speech.js` |
| Word meanings | dictionaryapi.dev, MyMemory | `src/lib/meaning.js` |
| Real book covers | Open Library Covers API | `src/lib/covers.js` |
| Icons | lucide-react | |
| Online copy | Vercel functions + Neon PostgreSQL (`@neondatabase/serverless`) | `api/`, `src/cloud/online.js` |

Notes:
- OCR, books and looked-up meanings work offline after first use; online voices need internet.
- Some voices don't report word positions; for those, the highlight moves at an estimated pace.
- Covers and sample books need internet once; they are then saved on the device.

---

## Project structure

```
Shruti/
├── index.html              app shell, fonts, theme set before load
├── vite.config.js          build + PWA (offline caching, app manifest)
├── vercel.json             route everything except /api to the app (Vercel)
├── api/                    online copy: Vercel functions (health, sync, blob) talking to Neon
├── public/                 icons, favicon, Netlify redirects
└── src/
    ├── main.jsx            start-up (install prompt, storage protection)
    ├── App.jsx             app window, navigation, routes
    ├── db.js               IndexedDB tables and all data changes
    ├── settings.js         per-device preferences
    ├── styles.css          all styles (theme variables at the top)
    ├── pages/              Home, Library, BookDetail, Reader, Words, Stats, Settings
    ├── components/         reusable parts (cover, open book, panels, pickers…)
    ├── lib/                OCR, speech, meanings, covers, backup, progress, stats…
    └── cloud/              online copy sync (online.js)
```

---

## Customising the look

All colours, fonts and shapes are CSS variables at the top of `src/styles.css`: `:root` for **Paper** and `[data-theme='paper-night']` for **Paper Night**. Book page textures are the `.tex-*` classes. Layout breakpoints: phones up to 640px, tablets 641–1180px.

---

## Roadmap

- Crop photos before reading the text.
- Optional protection for the online copy if the site is ever shared more widely.

---

## Credits

- Text recognition: [Tesseract.js](https://tesseract.projectnaptha.com/)
- Definitions: [Free Dictionary API](https://dictionaryapi.dev/)
- Translations: [MyMemory](https://mymemory.translated.net/)
- Book covers: [Open Library](https://openlibrary.org/)
- Icons: [Lucide](https://lucide.dev/)
- Sample books are public-domain works by Jane Austen, Lewis Carroll, Arthur Conan Doyle, Louisa May Alcott, Robert Louis Stevenson and Frances Hodgson Burnett.
