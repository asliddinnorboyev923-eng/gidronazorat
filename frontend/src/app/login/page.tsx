"use client";

import { Droplets, KeyRound, LockKeyhole } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, FormError, Input } from "@/components/ui";
import { ApiError, api } from "@/lib/api";

function safeNext(v: string | null) {
  // Ochiq yo'naltirish (open redirect) ning oldini olish: faqat ichki yo'llar
  return v && v.startsWith("/") && !v.startsWith("//") ? v : "/";
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<"password" | "otp">("password");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (step === "password") {
        const r = await api<{ otp_required?: boolean; user?: { must_change_password: boolean } }>(
          "/auth/login", { body: { username, password } });
        setPassword("");
        if (r.otp_required) { setStep("otp"); return; }
        router.replace(r.user?.must_change_password ? "/settings?force=1" : safeNext(params.get("next")));
      } else {
        const r = await api<{ user?: { must_change_password: boolean } }>("/auth/login/otp", { body: { code } });
        router.replace(r.user?.must_change_password ? "/settings?force=1" : safeNext(params.get("next")));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Server bilan aloqa yo'q.");
      if (step === "otp") setCode("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate={false}>
      {step === "password" ? (
        <>
          <Input label="Login" name="username" autoComplete="username" required autoFocus value={username}
            onChange={(e) => setUsername(e.target.value)} maxLength={150} />
          <Input label="Parol" name="password" type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} maxLength={256} />
        </>
      ) : (
        <Input label="Tasdiqlash kodi" hint="Autentifikator ilovasidagi 6 xonali kod" inputMode="numeric"
          autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      )}
      <FormError message={error} />
      <Button type="submit" variant="primary" loading={busy} className="mt-1 w-full"
        icon={step === "otp" ? <KeyRound className="size-4" /> : <LockKeyhole className="size-4" />}>
        {step === "otp" ? "Tasdiqlash" : "Kirish"}
      </Button>
      {step === "otp" && (
        <button type="button" className="text-[13px] text-muted hover:text-ink cursor-pointer"
          onClick={() => { setStep("password"); setCode(""); setError(""); }}>
          Boshqa hisob bilan kirish
        </button>
      )}
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]" aria-hidden viewBox="0 0 600 800" preserveAspectRatio="none">
          {Array.from({ length: 14 }).map((_, i) => (
            <path key={i} d={`M0 ${120 + i * 48} C 150 ${90 + i * 48}, 300 ${160 + i * 48}, 600 ${110 + i * 48}`} stroke="white" fill="none" strokeWidth="1" />
          ))}
        </svg>
        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-white/10"><Droplets className="size-5" aria-hidden /></span>
          <span className="text-lg font-semibold tracking-tight">GidroNazorat</span>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-[34px] font-semibold leading-[1.15] tracking-tight">Gidroelektrostansiya uchun yagona raqamli boshqaruv platformasi</h1>
          <p className="mt-4 text-[15px] leading-6 text-white/70">Monitoring, energiya hisobi, ta&apos;mir, kadrlar va kirish nazorati — bitta baza, bitta login, yagona ogohlantirish markazi.</p>
          <div className="mt-8 grid grid-cols-5 gap-2 text-[12px] text-white/60">
            {["SCADA", "ASKUYE", "EAM", "HRM", "SKUD"].map((m) => (
              <span key={m} className="rounded-lg border border-white/15 px-2 py-1.5 text-center">{m}</span>
            ))}
          </div>
        </div>
        <p className="relative text-[12px] text-white/45">Ichki tarmoq · Barcha harakatlar audit jurnalida qayd etiladi</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 lg:hidden flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-ink text-white"><Droplets className="size-4" aria-hidden /></span>
            <span className="text-lg font-semibold">GidroNazorat</span>
          </div>
          <h2 className="text-[22px] font-semibold tracking-tight">Tizimga kirish</h2>
          <p className="mt-1 mb-7 text-sm text-muted">Xizmat hisobingiz ma&apos;lumotlarini kiriting.</p>
          <Suspense><LoginForm /></Suspense>
          <p className="mt-8 text-[12.5px] leading-5 text-faint">5 ta noto&apos;g&apos;ri urinishdan so&apos;ng hisob 15 daqiqaga bloklanadi. Sessiya 30 daqiqa harakatsizlikda yopiladi.</p>
        </div>
      </div>
    </div>
  );
}
