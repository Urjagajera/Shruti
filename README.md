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
- **Books from photos**: take photos or pick several from the gallery; rotate them if needed. The text is recognised in the browser (no upload) and becomes pages.
- **Fix and arrange**: edit any page's text next to its photo, type pages by hand, reorder or delete pages.
- **Chapters**: mark the page where a chapter starts; jump between chapters from Contents.
- **Covers**: upload your own cover photo, **find a real cover online** (Open Library), or use a drawn cover in a colour of your choice.
- **Categories**: every book sits in one category, such as Fiction, Classics, Mystery, Study, or one you type yourself.
- **Page style per book**: paper texture (white, cream, old paper, lined, night), font and text size.
- **Sample books**: add six public-domain classics with real covers to try Shruti straight away.

### Read and listen
- **Read along**: the voice reads the page while each word is highlighted. Play, pause, speed 0.5× to 2×, choice of voice, automatic page turning.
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

There is **no login**. Each device keeps its library in the browser's storage (IndexedDB): books, page photos, covers, notes, saved words, reading progress and settings. It stays across restarts and works offline. Optionally, an [online copy](#online-copy-neon-postgresql) in your own Neon database keeps devices in sync.

- **Protected storage**: Shruti asks the browser to keep its data permanently. Browsers grant this to installed apps (see above). Settings shows whether it is protected and how much space the library uses.
- **Backup and restore**: Settings → *Your library on this device*:
  - **Download backup** saves everything (photos and covers included) as one `.json` file.
  - **Restore from backup** adds a backup to the device. Nothing already there is removed.
  - Use this to move a library between devices (e.g. PC → iPad) or to keep a safe copy in iCloud Drive / Google Drive.
- **Data belongs to the web address**: if Shruti moves to a new address, carry the library over with a backup (or reconnect the online copy).

---

## Online copy (Neon PostgreSQL)

Keeps your library in your own PostgreSQL database as well, so it is backed up automatically and every device (e.g. PC and iPad) shares the same books, photos, notes, words and reading progress. There is still no login screen: a **passcode** protects it.

**How it works**

```
iPad / PC (browser, IndexedDB) ──►  /api/*  (Vercel functions)  ──►  Neon PostgreSQL
           passcode in the x-shruti-passcode header      DATABASE_URL stays on the server
```

- Each device keeps working offline; changes are sent when online: a few seconds after each change, when the app comes back to the screen, when the connection returns, and every 2 minutes.
- If two devices change the same item, the newest change wins. Reading position per book keeps the most recent; reading time per day keeps the larger value.
- Page photos and covers are stored in the database too (`shruti_blobs`).
- The API creates its tables on first use: `shruti_records` (books, pages, notes, words), `shruti_blobs` (images), `shruti_kv` (reading progress, stats).

**Set it up**

1. Create a free project at [neon.tech](https://neon.tech) (or add Neon from Vercel's Storage tab) and copy its connection string.
2. Put `DATABASE_URL` and a long `SHRUTI_PASSCODE` in `.env` (local) and in Vercel's environment variables (deployed).
3. In Shruti: **Settings → Online copy**, enter the passcode, then **Connect**. The first sync uploads this device's books and downloads what is already online. Do the same on each device.

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Is the online copy set up, and is the passcode right? Returns no library data |
| `POST /api/sync` | Send changes; receive changes since the device's last sync; merge progress and stats |
| `GET` / `POST /api/blob` | Download / upload a page photo or cover |

`npm run dev` serves these endpoints too (via a small Vite plugin), so no Vercel CLI is needed locally.

---

## Deploying to Vercel

The project is ready for Vercel (`vercel.json` sends every route to the app).

1. Push this repository to GitHub.
2. On [vercel.com](https://vercel.com): **Add New → Project**, import the GitHub repository.
3. Vercel detects **Vite** automatically: build command `npm run build`, output folder `dist`. The files in `api/` become serverless functions automatically.
4. Under **Environment Variables**, add `DATABASE_URL` and `SHRUTI_PASSCODE` (for the online copy), then **Deploy**.

Every push to the main branch redeploys automatically. Vercel serves the site over HTTPS, which installing as an app needs.

Without the online copy, any static host (Netlify, Cloudflare Pages) also works: `public/_redirects` handles routing on Netlify.

---

## Environment variables

Copy `.env.example` to `.env` for local development; on Vercel, add them under **Project → Settings → Environment Variables**. **Never commit `.env`**: it is ignored by git.

| Variable | Used by | Needed for |
|---|---|---|
| `DATABASE_URL` | Server only (`api/`): Neon PostgreSQL connection string | Online copy |
| `SHRUTI_PASSCODE` | Server only (`api/`): passcode every request must send | Online copy |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Browser: optional Supabase login and sync | Optional; leave empty to run without login |

> Variables starting with `VITE_` are built into the website and visible to anyone. **Never put the database URL or the passcode in a `VITE_` variable.** They are read only by the functions in `api/`, never by the browser.

### Optional: Supabase login and sync

The app can also sync through Supabase with email login. It stays switched off unless both `VITE_SUPABASE_*` values are set. To use it: create a Supabase project, run `supabase/schema.sql` in its SQL Editor, and set the two values from **Project Settings → API**.

---

## Tech stack

| Part | Tool (all free) | Where |
|---|---|---|
| App | React 18, React Router, Vite | `src/` |
| Installable app + offline | vite-plugin-pwa (Workbox) | `vite.config.js` |
| Storage on the device | IndexedDB via Dexie | `src/db.js` |
| Text from photos (OCR) | Tesseract.js, runs in the browser | `src/lib/ocr.js`, `src/lib/image.js` |
| Read aloud + word highlight | Browser Web Speech API | `src/lib/speech.js` |
| Word meanings | dictionaryapi.dev, MyMemory | `src/lib/meaning.js` |
| Real book covers | Open Library Covers API | `src/lib/covers.js` |
| Icons | lucide-react | |
| Online copy | Vercel functions + Neon PostgreSQL (`@neondatabase/serverless`) | `api/`, `src/cloud/online.js` |
| Optional login & sync | Supabase | `src/cloud/`, `supabase/schema.sql` |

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
├── supabase/schema.sql     optional Supabase tables, storage and access rules
└── src/
    ├── main.jsx            start-up (install prompt, storage protection)
    ├── App.jsx             app window, navigation, routes
    ├── db.js               IndexedDB tables and all data changes
    ├── settings.js         per-device preferences
    ├── styles.css          all styles (theme variables at the top)
    ├── pages/              Home, Library, BookDetail, Reader, Words, Stats, Settings, Login
    ├── components/         reusable parts (cover, open book, panels, pickers…)
    ├── lib/                OCR, speech, meanings, covers, backup, progress, stats…
    └── cloud/              online copy sync (online.js) and optional Supabase login and sync
```

---

## Customising the look

All colours, fonts and shapes are CSS variables at the top of `src/styles.css`: `:root` for **Paper** and `[data-theme='paper-night']` for **Paper Night**. Book page textures are the `.tex-*` classes. Layout breakpoints: phones up to 640px, tablets 641–1180px.

---

## Roadmap

- Crop photos before reading the text.
- Different passcodes for different readers (several libraries in one database).

---

## Credits

- Text recognition: [Tesseract.js](https://tesseract.projectnaptha.com/)
- Definitions: [Free Dictionary API](https://dictionaryapi.dev/)
- Translations: [MyMemory](https://mymemory.translated.net/)
- Book covers: [Open Library](https://openlibrary.org/)
- Icons: [Lucide](https://lucide.dev/)
- Sample books are public-domain works by Jane Austen, Lewis Carroll, Arthur Conan Doyle, Louisa May Alcott, Robert Louis Stevenson and Frances Hodgson Burnett.
