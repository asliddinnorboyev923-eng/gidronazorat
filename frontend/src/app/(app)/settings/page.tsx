"use client";

import { KeyRound, ShieldAlert, ShieldCheck, Smartphone, Timer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { mutate } from "swr";
import { Badge, Button, Card, CardBody, CardHeader, FormError, Input, KV, Loading, Modal, Notice, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useAction } from "@/lib/hooks";

export default function SettingsPage() {
  return <Suspense fallback={<Loading />}><Settings /></Suspense>;
}

function Settings() {
  const me = useMe();
  const sp = useSearchParams();
  const forced = sp.get("force") === "1" || me.must_change_password;
  return (
    <>
      <PageHeader title="Xavfsizlik sozlamalari" subtitle={`${me.full_name} · ${me.role_label} · login: ${me.username}`} />
      {forced && (
        <div className="mb-6">
          <Notice tone="warn" icon={<ShieldAlert className="size-4" />}>
            <strong>Vaqtinchalik parolni almashtiring.</strong> Hisobingiz administrator bergan vaqtinchalik parol bilan ochilgan.
            Tizimning boshqa bo&apos;limlari parol almashtirilgandan keyin ochiladi.
          </Notice>
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <PasswordCard forced={forced} />
        <div className="flex flex-col gap-6">
          <TwoFactorCard />
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Timer className="size-4 text-faint" aria-hidden />Sessiya</span>} />
            <CardBody className="divide-y divide-line pt-0">
              <KV label="Harakatsizlikda chiqish" value="30 daqiqa" />
              <KV label="Sessiyaning eng uzun muddati" value="12 soat (bitta smena)" />
              <KV label="Cookie" value="httpOnly · SameSite=Strict · Secure" />
              <p className="pt-3 text-[12.5px] text-muted">
                Jonli monitoring yangilanishlari sessiyani uzaytirmaydi — kompyuterni qoldirganda tizim o&apos;zi chiqadi.
                Umumiy kompyuterda ishni tugatgach «Chiqish» tugmasini bosing.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}

function PasswordCard({ forced }: { forced: boolean }) {
  const me = useMe();
  const router = useRouter();
  const [f, setF] = useState({ old: "", next: "", repeat: "" });
  const [localErr, setLocalErr] = useState("");
  const { run, busy, fieldErrors, error } = useAction();
  const mismatch = f.repeat.length > 0 && f.next !== f.repeat;
  const short = f.next.length > 0 && f.next.length < 12;

  const submit = async () => {
    setLocalErr("");
    if (f.next.length < 12) { setLocalErr("Yangi parol kamida 12 belgidan iborat bo'lsin."); return; }
    if (f.next !== f.repeat) { setLocalErr("Yangi parol va takrori bir xil emas."); return; }
    const r = await run("pw", () => api("/auth/password", { body: { old_password: f.old, new_password: f.next } }), "Parol almashtirildi.");
    if (!r) return;
    setF({ old: "", next: "", repeat: "" });
    await mutate("/auth/me");
    if (forced) router.push("/");
  };

  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="size-4 text-faint" aria-hidden />Parolni almashtirish</span>}
        subtitle="Kamida 12 belgi. Login, ism yoki keng tarqalgan parollarga o'xshash bo'lmasin." />
      <CardBody>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input type="text" name="username" autoComplete="username" hidden readOnly value={me.username} />
          <Input label="Joriy parol" type="password" required autoComplete="current-password" maxLength={256} value={f.old}
            onChange={(e) => setF((x) => ({ ...x, old: e.target.value }))} error={fieldErrors.old_password} />
          <Input label="Yangi parol" type="password" required autoComplete="new-password" minLength={12} maxLength={256} value={f.next}
            onChange={(e) => setF((x) => ({ ...x, next: e.target.value }))}
            error={fieldErrors.new_password ?? (short ? "Kamida 12 belgi kerak." : undefined)}
            hint="Bir nechta so'zdan iborat uzun ibora eslab qolishga oson va xavfsiz." />
          <Input label="Yangi parolni takrorlang" type="password" required autoComplete="new-password" maxLength={256} value={f.repeat}
            onChange={(e) => setF((x) => ({ ...x, repeat: e.target.value }))} error={mismatch ? "Parollar mos kelmadi." : undefined} />
          <FormError message={localErr || (Object.keys(fieldErrors).length ? "" : error)} />
          <div><Button type="submit" variant="primary" loading={busy === "pw"} disabled={!f.old || !f.next || !f.repeat}>Parolni saqlash</Button></div>
        </form>
      </CardBody>
    </Card>
  );
}

type Setup = { secret: string; otpauth_uri: string; qr_svg: string };

function TwoFactorCard() {
  const me = useMe();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [disable, setDisable] = useState(false);
  const [dis, setDis] = useState({ password: "", code: "" });
  const { run, busy, error, reset } = useAction();

  const start = async () => {
    const r = await run("setup", () => api<Setup>("/auth/2fa/setup", { body: {} }));
    if (r) { setSetup(r); setCode(""); }
  };
  const enable = async () => {
    const r = await run("enable", () => api("/auth/2fa/enable", { body: { code: code.replace(/\s/g, "") } }), "Ikki bosqichli tasdiqlash yoqildi.");
    if (r) { setSetup(null); setCode(""); mutate("/auth/me"); }
  };
  const turnOff = async () => {
    const r = await run("disable", () => api("/auth/2fa/disable", { body: { password: dis.password, code: dis.code.replace(/\s/g, "") } }),
      "Ikki bosqichli tasdiqlash o'chirildi.");
    if (r) { setDisable(false); setDis({ password: "", code: "" }); mutate("/auth/me"); }
  };

  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Smartphone className="size-4 text-faint" aria-hidden />Ikki bosqichli tasdiqlash (2FA)</span>}
        subtitle="Kirishda parol bilan birga autentifikator ilovasidagi 6 xonali kod so'raladi (Google Authenticator, Aegis, Microsoft Authenticator)."
        actions={me.totp_enabled ? <Badge tone="ok" dot>Yoqilgan</Badge> : <Badge tone="idle">O&apos;chiq</Badge>} />
      <CardBody>
        {me.totp_enabled ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[13.5px] text-ink-2"><ShieldCheck className="size-4 text-ok" aria-hidden />Hisobingiz 2FA bilan himoyalangan.</p>
            <Button variant="secondary" onClick={() => { reset(); setDisable(true); }}>O&apos;chirish</Button>
          </div>
        ) : !setup ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13.5px] text-ink-2">Parol o&apos;g&apos;irlangan taqdirda ham hisobingizga kirib bo&apos;lmaydi.</p>
            <Button variant="primary" loading={busy === "setup"} onClick={start}>Yoqish</Button>
          </div>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); enable(); }}>
            <ol className="list-decimal space-y-1 pl-5 text-[13.5px] text-ink-2">
              <li>Autentifikator ilovasida QR kodni skanerlang (yoki kalitni qo&apos;lda kiriting).</li>
              <li>Ilova ko&apos;rsatgan 6 xonali kodni kiriting va tasdiqlang.</li>
            </ol>
            <div className="flex flex-col items-start gap-4 sm:flex-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={"data:image/svg+xml;utf8," + encodeURIComponent(setup.qr_svg)} alt="2FA sozlash uchun QR kod"
                className="size-44 shrink-0 rounded-xl border border-line bg-white p-2" />
              <div className="min-w-0">
                <div className="text-[12.5px] text-muted">Kalit (qo&apos;lda kiritish uchun)</div>
                <div className="mt-1 select-all break-all rounded-lg bg-subtle px-3 py-2 font-mono text-[13px] tracking-wider text-ink">
                  {setup.secret.match(/.{1,4}/g)?.join(" ")}
                </div>
                <p className="mt-2 text-[12px] text-muted">Kalitni hech kimga bermang va skrinshot sifatida saqlamang.</p>
              </div>
            </div>
            <Input label="Tasdiqlash kodi" inputMode="numeric" autoComplete="one-time-code" maxLength={7} pattern="[0-9 ]*"
              className="max-w-[200px]" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
            <FormError message={error} />
            <div className="flex gap-2">
              <Button type="submit" variant="primary" loading={busy === "enable"} disabled={code.replace(/\s/g, "").length !== 6}>Tasdiqlash va yoqish</Button>
              <Button variant="ghost" onClick={() => { setSetup(null); reset(); }}>Bekor qilish</Button>
            </div>
          </form>
        )}
      </CardBody>

      <Modal open={disable} onClose={() => setDisable(false)} title="2FA ni o'chirish"
        description="Tasdiqlash uchun joriy parol va autentifikator kodini kiriting."
        footer={<>
          <Button variant="ghost" onClick={() => setDisable(false)}>Bekor qilish</Button>
          <Button variant="danger" loading={busy === "disable"} disabled={!dis.password || dis.code.replace(/\s/g, "").length !== 6} onClick={turnOff}>O&apos;chirish</Button>
        </>}>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); turnOff(); }}>
          <Input label="Joriy parol" type="password" autoComplete="current-password" value={dis.password} maxLength={256}
            onChange={(e) => setDis((x) => ({ ...x, password: e.target.value }))} />
          <Input label="Autentifikator kodi" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={dis.code}
            onChange={(e) => setDis((x) => ({ ...x, code: e.target.value }))} />
          <p className="text-[12.5px] text-muted">2FA o&apos;chirilgach hisob faqat parol bilan himoyalanadi. Bu amal audit jurnaliga yoziladi.</p>
          <FormError message={error} />
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      </Modal>
    </Card>
  );
}
