# GidroNazorat — ishlab chiqish rejasi

Manba: «GidroNazorat — Gidroelektrostansiya uchun yagona raqamli boshqaruv platformasi» texnik-tijorat taklifi (ZCodeX, dekabr 2026).

Maqsad: taklifdagi beshta modulni (SCADA/ASUTP, EMS/ASKUYE, EAM/CMMS, HRM, ACS/SKUD) **bitta platforma** sifatida qurish: yagona baza, yagona login, yagona ruxsatlar (RBAC), umumiy ogohlantirish markazi va 5-bo'limdagi modullararo ssenariy.

Stansiya uskunalari hozircha mavjud emas, shuning uchun datchiklar, hisoblagichlar va turniketlar **simulyator** orqali ishlaydi. Simulyatsiya qilingan ma'lumotlar interfeysda va bazada aniq belgilanadi.

## 1. Arxitektura (taklifning 3-bo'limi bo'yicha)

| Qatlam | Bu loyihada |
|---|---|
| 1. Uskunalar | Simulyator: 3 ta gidroagregat (GA-1..3), suv rejimi, 6 ta hisoblagich, turniketlar |
| 2. Shlyuz | `gateway` xizmati: uskuna ma'lumotini qabul qiladi (simulyator; real Modbus/OPC UA/IEC 104/61850 adapterlari uchun interfeys) |
| 3. Markaziy server | Django REST Framework + Celery + PostgreSQL (TimescaleDB mavjud bo'lsa o'lchovlar hypertable bo'ladi) + Redis |
| 4. Ilovalar | Next.js web-panel (dispetcher, rahbariyat, ta'mirchi uchun mobilga moslashgan sahifa, kadrlar, qo'riqlash), 3D raqamli egizak (Three.js), Telegram/SMS xabarnomalar |

Joylashuv: on-premise, docker-compose. OT tarmog'i (simulyator/shlyuz) alohida ichki tarmoqda, internetga chiqmaydi.

## 2. Modullar va funksiyalar (har biri taklifdagi talabga bog'langan)

### SCADA / ASUTP (4.1)
- Mnemosxema: har bir agregat rangli holatda (ishlayapti / ogohlantirish / avariya / to'xtagan).
- Parametrlar: quvvat, kuchlanish, tok, aylanish, tebranish, podshipnik va moy harorati, yuqori/pastki byef, suv sarfi, napor.
- Chegaralar (ogohlantirish/avariya), avariya signali, **kvitirovka** (tasdiqlash) va jurnal.
- Tarixiy trendlar, smena hisoboti.
- Ogohlantirish kanallari: ekran, ovozli signal, Telegram, SMS.
- AI tahlil: tebranish/harorat trendidan chegaraga yetish vaqtini hisoblash, ehtimoliy sabab, ertangi ishlab chiqarish prognozi.
- 3D raqamli egizak: jonli ma'lumot bilan.
- **Faqat kuzatish rejimi** — masofadan boshqarish endpointlari yo'q.

### EMS / ASKUYE (4.2)
- Hisoblagichlardan 30 daqiqalik avtomatik yig'ish.
- Balans: ishlab chiqarish, o'z ehtiyoji, tarmoqqa uzatish, yo'qotish.
- Soatlik/kunlik/oylik/yillik hisobot, reja-fakt.
- Markaziy dispetcherlikka paketlab yuborish (format keyin kelishiladi).
- Aloqa uzilishi: bo'shliqlarni aniqlash va qayta yuklash, barcha tuzatishlar audit jurnalida.
- SCADA bilan solishtirish orqali hisoblagich nosozligini aniqlash.

### EAM / CMMS (4.3)
- Uskunalar reyestri (pasport, ishlagan soat, ta'mir tarixi, hujjatlar).
- PPR: ishlagan soat yoki kalendar bo'yicha, muddati yaqinlashganda eslatma.
- Nuqsonlar jurnali (rasm bilan), ish buyurtmalari (naryad), ehtiyot qismlar ombori (minimal zaxira ogohlantirishi).
- Xarajat va tayyorlik (availability) hisobotlari.
- SCADA avariyasidan avtomatik nuqson va naryad; ijrochi HRM dan malakasi va smenasi bo'yicha tanlanadi.

### HRM (4.4)
- Xodim kartochkasi, ruxsatnomalar (elektr xavfsizligi guruhi), ishga qabul (vakansiya, nomzod, buyruq).
- Smena jadvali 24/7, almashtirishlar.
- Tabel SKUD ma'lumotidan avtomatik, mas'ul tasdiqlaydi.
- Maosh uchun ma'lumot (ishlangan, tungi, bayram soatlari) va buxgalteriyaga CSV eksport.
- Attestatsiya muddati yaqinlashganda ogohlantirish, mehnat intizomi jurnali.

### ACS / SKUD (4.5)
- Zonalar, terminallar (karta/QR/Face ID), zonaviy ruxsatlar.
- Mehmon va pudratchilar uchun vaqtinchalik ruxsatnoma.
- Hozir hududda kim bor (evakuatsiya ro'yxati).
- Ruxsatsiz kirishga urinish — darhol ogohlantirish.
- Attestatsiyasi o'tgan xodim xavfli zonaga kira olmaydi; naryad bo'yicha vaqtinchalik ruxsat.

### Modullararo ssenariy (5-bo'lim)
GA-2 tebranishi → SCADA avariya + Telegram → AI sabab va 48 soat tavsiyasi → EAM nuqson + naryad, ombor tekshiruvi → HRM dan smenadagi malakali ta'mirchi → SKUD mashina zaliga vaqtinchalik ruxsat → naryad yopilganda qism hisobdan chiqariladi, ASKUYE to'xtash yo'qotishini ko'rsatadi. Naryad sahifasida «Hodisa zanjiri» sifatida ko'rinadi va avtomatik test bilan tekshiriladi.

## 3. Kiberxavfsizlik (6- va 9-bo'limlar, IEC 62443 tavsiyalari)
- Parollar Argon2 bilan xeshlanadi, minimal 12 belgi.
- Sessiya: httpOnly, SameSite=Strict, Secure cookie; 30 daqiqa harakatsizlikda chiqish; CSRF himoyasi.
- Ixtiyoriy TOTP 2FA (admin uchun majburiy qilish mumkin).
- Login urinishlari cheklovi va hisobni vaqtincha bloklash.
- RBAC: har bir modul uchun rol bo'yicha «yo'q / o'qish / yozish».
- Audit jurnali: har bir yozish amali, kirish/chiqish; yozuvlar o'zgartirilmaydi va xesh-zanjir bilan himoyalangan.
- Kiruvchi ma'lumot validatsiyasi, fayl yuklashda tur/hajm tekshiruvi, fayllar faqat avtorizatsiya orqali beriladi.
- API so'rovlar cheklovi (rate limiting), xavfsizlik sarlavhalari (CSP nonce, HSTS, X-Frame-Options, nosniff).
- Terminal/shlyuz ma'lumotlari qurilma kaliti bilan (bazada xesh holida).
- Sirlar faqat muhit o'zgaruvchilarida, repoda sir yo'q. Konteynerlar root bo'lmagan foydalanuvchida.
- CI: testlar, `pip-audit`, `npm audit`, Dependabot.

## 4. Ish bosqichlari
1. Backend asosi: sozlamalar, foydalanuvchilar, RBAC, audit, ogohlantirish markazi.
2. Modullar: SCADA → ASKUYE → EAM → HRM → SKUD, keyin modullararo ssenariy.
3. Simulyator va demo ma'lumotlar (seed).
4. Frontend: dizayn tizimi, layout, sahifalar, 3D egizak.
5. Testlar, docker-compose, README, CI.
6. Tekshiruv (build + testlar) va GitHub'ga push.

## 5. Stansiya bilan uchrashuvda aniqlanadigan savollar (8-bo'lim)
Mavjud SCADA va protokollar, hisoblagichlar turi va dispetcherlik formati, xodimlar soni va smena tartibi, SKUD uskunalari, server joylashuvi va ichki xavfsizlik talablari, muddat va byudjet.
