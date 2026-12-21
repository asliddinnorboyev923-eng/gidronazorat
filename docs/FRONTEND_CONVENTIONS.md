# Frontend qoidalari (GidroNazorat web)

Stack: Next.js 15 App Router, TypeScript, Tailwind v4 (`src/app/globals.css` dagi tokenlar), SWR, lucide-react.

## Tuzilma
- Sahifalar: `src/app/(app)/<bo'lim>/.../page.tsx` — har biri `"use client"`.
- Umumiy UI: `@/components/ui` (Button, ButtonLink, Badge, Dot, Card, CardHeader, CardBody, Stat, KV, PageHeader, Section, Grid,
  Table/Column, Loading, Empty, ErrorState, Notice, Input, Select, Textarea, Checkbox, Segmented, FormError, Modal, TabNav, useToast).
- Grafiklar: `@/components/charts/LineChart` (vaqt qatori + chegaralar), `@/components/charts/BarChart` (fakt vs reja).
- API: `import { api, download, qs } from "@/lib/api"`. GET uchun SWR: `useSWR<T>("/energy/balance" + qs({...}))` (global fetcher sozlangan).
  Yozish: `await api("/path", { body: {...} })` (POST) yoki `{ method: "PATCH", body }`. FormData ham bo'ladi.
  Ro'yxat endpointlari sahifalangan: `{count, results}` (`Paged<T>`), `pagination_class=None` bo'lganlari oddiy massiv.
- Amallar: `const { run, busy, fieldErrors, error } = useAction()` (`@/lib/hooks`) → `run("key", () => api(...), "Muvaffaqiyat xabari")`, keyin `mutate()`.
- Ruxsatlar: `useCan()(module, "write")`, `useMe()` (`@/lib/auth`). Tugmani faqat ruxsati bor foydalanuvchiga ko'rsating; backend baribir tekshiradi.
- Format: `num, money, dt, dateOnly, timeOnly, ago, duration, todayISO, monthISO, localInputToISO, isoToLocalInput` (`@/lib/format`).
- Yorliqlar va ranglar: `@/lib/labels` (UNIT_STATE, SEVERITY, RISK, WO_STATUS, PPR_STATUS, QUAL_STATUS, QUALIFICATIONS, CATEGORIES, MODULE_LABEL).
- CSV eksport: backend `?export=csv` (DRF `format` parametri band) → `download(path, "nom.csv")`.

## Dizayn
- Minimalistik premium: oq kartalar (`card`), ingichka chegaralar, ko'p bo'sh joy emas — zich, lekin tartibli.
- Matn o'zbekcha (lotin). Raqamlar `tabular`, o'ngga tekislangan.
- Holat ranglari faqat holat uchun va har doim matn yorlig'i bilan (Badge).
- Har bir tugma taklifdagi real vazifani bajaradi; bezak yoki ishlamaydigan tugma yo'q.
  Xavfli/qaytarib bo'lmaydigan amal → Modal bilan tasdiqlash (sabab maydoni bilan, backend talab qilsa).
- Bo'lim ichidagi sahifalar uchun `TabNav` (URL ga bog'langan).
- Bo'sh/yuklanish/xato holatlari doim ko'rsatiladi (Table o'zi qiladi).
- Mobil: 375px da gorizontal skroll faqat jadval ichida.
