# GidroNazorat

Gidroelektrostansiya uchun yagona raqamli boshqaruv platformasi: **SCADA/ASUTP**, **EMS/ASKUYE**, **EAM/CMMS**, **HRM** va **ACS/SKUD** bitta tizimda — yagona baza, yagona login, yagona ruxsatlar (RBAC) va umumiy ogohlantirish markazi.

Loyiha ZCodeX texnik-tijorat taklifi (dekabr 2026) asosida qurilgan. Reja: [docs/PLAN.md](docs/PLAN.md).

> **Muhim.** Stansiya uskunalari hali ulanmagan. Datchiklar, elektr hisoblagichlar va turniketlar **simulyator** orqali ishlaydi. Simulyatsiya ma'lumotlari bazada (`quality=simulated`, `is_simulated`) va interfeysda («Simulyatsiya ma'lumotlari» belgisi) aniq ko'rsatiladi. 1-bosqichda SCADA **faqat kuzatish rejimida** — uskunani masofadan boshqaruvchi funksiya yo'q.

## Modullar

| Modul | Imkoniyatlar |
|---|---|
| **SCADA / ASUTP** | Mnemosxema (agregatlar holati rang + yorliq bilan), jonli parametrlar (quvvat, kuchlanish, tok, aylanish, tebranish, podshipnik/moy harorati, byeflar, suv sarfi, napor), ogohlantirish/avariya chegaralari, kvitirovka va jurnal, trendlar, smena hisoboti (CSV), ovozli signal, Telegram/SMS, AI nosozlik prognozi va ertangi ishlab chiqarish prognozi, 3D raqamli egizak (Three.js), agregatlar tayyorligi |
| **EMS / ASKUYE** | 30 daqiqalik avtomatik yig'ish, balans (ishlab chiqarish / o'z ehtiyoji / uzatish / yo'qotish), soatlik–yillik hisobotlar, reja-fakt, markaziy dispetcherlikka paket (SHA-256 nazorat yig'indisi), aloqa uzilishida bo'shliqlarni aniqlash va **qayta yuklash**, tuzatishlar faqat sabab bilan va audit jurnalida, SCADA bilan solishtirib hisoblagich nosozligini aniqlash |
| **EAM / CMMS** | Uskunalar reyestri (pasport, ishlagan soat SCADA'dan, ta'mir tarixi, hujjatlar), PPR (soat yoki kalendar bo'yicha, eslatmalar), nuqsonlar jurnali (mobil kamera bilan rasm), naryadlar (tayinlash → boshlash → bajarish → yopish), ehtiyot qismlar ombori (rezerv, minimal zaxira ogohlantirishi), xarajat va PPR bajarilishi hisobotlari, ta'mirchilar uchun mobil sahifa |
| **HRM** | Xodim kartochkasi va ruxsatnomalar (elektr xavfsizligi guruhi), ishga qabul (vakansiya → nomzod → buyruq), 24/7 smena jadvali va almashtirishlar, **SKUD'dan avtomatik tabel** (tungi/bayram/qo'shimcha soatlar, kechikish), tasdiqlash va buxgalteriyaga CSV eksport, attestatsiya muddati ogohlantirishi, intizom jurnali |
| **ACS / SKUD** | Zonalar va lavozim bo'yicha ruxsatlar, xavfli zonalarga faqat amaldagi attestatsiya bilan kirish, naryad bo'yicha vaqtinchalik ruxsat, mehmon/pudratchi ruxsatnomasi (bir martalik QR), hozir hududda kim bor va **evakuatsiya ro'yxati**, ruxsatsiz kirish urinishida darhol ogohlantirish, terminal kalitlari |

### Modullararo ssenariy (taklif, 5-bo'lim)

GA-2 podshipnik tebranishi avariya chegarasidan oshadi → SCADA ogohlantirish markaziga signal beradi (ekran, ovoz, Telegram/SMS) → AI trend bo'yicha ehtimoliy sababni va «48 soat ichida ko'rik» tavsiyasini beradi → EAM avtomatik nuqson va avariyaviy naryad ochadi, omborda podshipnikni zaxiralaydi → HRM'dan hozirgi smenadagi malakali ta'mirchi tayinlanadi → SKUD unga mashina zaliga naryad muddatigacha ruxsat beradi → naryad yopilganda qism hisobdan chiqariladi, ruxsat bekor qilinadi, ASKUYE to'xtash davridagi yo'qotishni (MVt·soat va so'm) hisoblaydi. Butun zanjir naryad sahifasidagi «Hodisa zanjiri»da ko'rinadi va `backend/tests/test_scenario.py` testida tekshiriladi.

Demo uchun administrator agregat sahifasidagi «Demo: nosozlik simulyatsiyasi» kartasidan ssenariyni jonli ishga tushirishi mumkin (faqat simulyatsiya rejimida).

## Arxitektura

```
Uskunalar (PLC, hisoblagich, turniket)  ──  [hozir: simulyator]
        │  Modbus / OPC UA / IEC 104 / IEC 61850 (0-bosqichda aniqlanadi)
Shlyuz  ──►  POST /api/gateway/measurements, /api/gateway/access-check  (qurilma kaliti)
        │
Markaziy server: Django REST + Celery (+beat) + PostgreSQL/TimescaleDB + Redis
        │
Caddy (HTTPS)  ──►  Next.js web-panel (dispetcher, rahbariyat, ta'mirchi, kadrlar, qo'riqlash)
```

- `backend/` — Django 5.2, DRF, Celery. Ilovalar: `accounts`, `audit`, `alerts`, `scada`, `energy`, `maintenance`, `hr`, `access`, `integration` (modullararo ssenariy, dashboard), `simulator`.
- `frontend/` — Next.js 15 (App Router), TypeScript, Tailwind v4, SWR, Three.js.
- `deploy/Caddyfile` — TLS va teskari proksi.
- TimescaleDB mavjud bo'lsa, `scada_measurement` avtomatik hypertable'ga aylanadi (siqish 30 kundan keyin).

## Ishga tushirish (Docker)

```bash
cp .env.example .env
# .env dagi DJANGO_SECRET_KEY, POSTGRES_PASSWORD, REDIS_PASSWORD ni tasodifiy qiymatlar bilan to'ldiring:
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

docker compose up -d --build
docker compose exec backend python manage.py seed_demo   # demo (simulyatsiya) ma'lumotlari
```

`seed_demo` 9 ta demo foydalanuvchi (har bir rol uchun) yaratadi va ularning tasodifiy parollarini **faqat bir marta** ekranga chiqaradi. Brauzerda: `https://localhost` (Caddy ichki sertifikati — birinchi kirishda brauzer ogohlantiradi; stansiyada korporativ sertifikat qo'yiladi).

Real foydalanuvchilar «Foydalanuvchilar» sahifasidan vaqtinchalik parol bilan yaratiladi; birinchi kirishda parolni almashtirish majburiy.

## Ishlab chiqish muhiti

```bash
# Backend
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
export DJANGO_DEBUG=1 GN_CELERY_EAGER=1        # PostgreSQL uchun: POSTGRES_DB, POSTGRES_USER, ... (bo'lmasa SQLite)
python manage.py migrate && python manage.py seed_demo
python manage.py runserver                      # :8000
python manage.py run_simulator                  # alohida terminalda: jonli ma'lumot (Celery'siz)

# Frontend
cd frontend
npm ci
npm run dev                                     # :3000, /api → :8000 ga proksi (BACKEND_URL)
```

Testlar: `cd backend && GN_TESTING=1 python -m pytest` (58 ta test: xavfsizlik, RBAC, audit, SCADA, AI, ASKUYE, EAM, HRM, SKUD va to'liq modullararo ssenariy).

## Kiberxavfsizlik

Taklifning 6- va 9-bo'limlari, IEC 62443 tavsiyalari asosida:

- **Autentifikatsiya:** Argon2 parol xeshi, kamida 12 belgi va murakkablik tekshiruvi; 5 ta noto'g'ri urinishdan keyin hisob 15 daqiqaga bloklanadi; xato xabari umumiy (hisob mavjudligini oshkor qilmaydi); login so'rovlari cheklangan (rate limiting).
- **2FA (TOTP):** ixtiyoriy, administratorlar uchun majburiy qilish mumkin (`GN_REQUIRE_2FA_FOR_ADMINS`). Sir bazada shifrlangan (Fernet), bir kodni qayta ishlatib bo'lmaydi.
- **Sessiya:** httpOnly + Secure + SameSite=Strict cookie, 30 daqiqa harakatsizlikda va 12 soatda yopiladi; jonli yangilanish so'rovlari faollik hisoblanmaydi; CSRF himoyasi har bir yozuv so'rovida.
- **RBAC:** 9 ta rol × 7 modul («yo'q / o'qish / yozish») matritsasi kodda (`apps/core/rbac.py`), obyekt darajasidagi cheklovlar (ta'mirchi faqat o'z naryadini bajaradi, yopishni rahbar qiladi, tabelni faqat kadrlar tasdiqlaydi).
- **Audit jurnali:** har bir yozish amali, kirish/chiqish va eksport qayd etiladi; yozuvlar xesh-zanjir bilan bog'langan, ORM va PostgreSQL trigger darajasida o'zgartirish/o'chirish taqiqlangan, «Zanjir yaxlitligini tekshirish» tugmasi. Parol/token kabi maydonlar jurnalga yozilmaydi.
- **Kiruvchi ma'lumot:** DRF serializerlarida validatsiya; fayl yuklashda hajm, kengaytma va «magic bytes» tekshiruvi, tasodifiy fayl nomi, fayllar ommaviy URL'siz faqat ruxsat bilan beriladi.
- **Sarlavhalar:** CSP (nonce, `strict-dynamic`), HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; API javoblari `Cache-Control: no-store`.
- **Qurilmalar:** shlyuz va turniketlar `X-Device-Key` bilan; kalit bazada faqat SHA-256 xesh, bir marta ko'rsatiladi. Karta UID va QR tokenlar ham faqat xesh holida saqlanadi.
- **Tarmoq:** OT va ilova tarmoqlari Docker'da ichki (`internal: true`), ma'lumotlar bazasi va Redis tashqariga ochilmagan, konteynerlar root emas, `read_only` fayl tizimi, `no-new-privileges`.
- **Sirlar:** faqat muhit o'zgaruvchilarida (`.env`, repoda yo'q). Ishlab chiqarishda `DJANGO_SECRET_KEY` bo'lmasa tizim ishga tushmaydi.
- **Bog'liqliklar:** versiyalar qat'iy belgilangan; CI'da `pip-audit` va `npm audit`, Dependabot.

Ishlab chiqarish uchun qo'shimcha tavsiyalar: OT tarmog'ida shlyuz uchun mTLS, Telegram/SMS uchun DMZ'dagi chiquvchi proksi, PostgreSQL zaxira nusxalari (`pg_dump`/WAL arxiv) va rezerv server, markaziy log yig'ish.

## Simulyatsiya va real integratsiya

| Hozir (simulyatsiya) | Real stansiyada |
|---|---|
| `apps/simulator` — 3 agregat (3×40 MVt), suv rejimi, 6 hisoblagich, SKUD hodisalari | Shlyuz Modbus/OPC UA/IEC 104/61850 orqali o'qib, `/api/gateway/measurements` ga yuboradi (`python manage.py create_gateway_key <nom>`) |
| Hisoblagich profili simulyatordan qayta yuklanadi | `apps/energy/gateway.py` — hisoblagich protokoli (masalan, DLMS) bo'yicha adapter |
| Turniketlar simulyatsiyasi | Terminal `/api/gateway/access-check` ga so'rov yuboradi va javob bo'yicha ochiladi |
| Telegram/SMS — token sozlanmagan bo'lsa «Sozlanmagan» deb qayd etiladi | `.env` da `TELEGRAM_BOT_TOKEN`, `SMS_GATEWAY_URL` |
| Dispetcherlik paketi `GN-ASKUYE/1` formatida tayyorlanadi | Format markaziy dispetcherlik bilan kelishiladi, `DISPATCH_ENDPOINT_URL` |

`GN_SIMULATION_MODE=false` qilinganda simulyator va demo tugmalar o'chadi.

## Stansiya bilan uchrashuvda aniqlanadigan savollar

Taklifning 8-bo'limiga ko'ra: mavjud SCADA (ishlab chiqaruvchi, versiya) va protokollar; agregatlar soni, quvvati va kontrollerlar; hisoblagichlar turi va dispetcherlikka hozirgi uzatish formati; xodimlar soni, smena tartibi, tabel va maosh dasturi (eksport formati); SKUD uskunalari; server joylashuvi va ichki kiberxavfsizlik talablari; muddat va byudjet.
