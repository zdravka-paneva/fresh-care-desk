"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { DELIVERY_RE, EMAIL_RE } from "@/lib/shared";
import { postJson, type ApiError } from "@/lib/client/format";
import { checkPhoto, uploadPhoto } from "@/lib/client/photo";
import { Alert, Button, Card, Field, inputCls } from "./ui";

type Errors = Partial<Record<"name" | "email" | "delivery_number" | "message" | "photo", string>>;
type Success = { ok: true; ticket_number: string; expected_response: string };

function validate(v: { name: string; email: string; delivery_number: string; message: string }): Errors {
  const e: Errors = {};
  if (v.name.trim().length < 2) e.name = "Въведете име и фамилия.";
  if (!v.email.trim()) e.email = "Въведете имейл.";
  else if (!EMAIL_RE.test(v.email.trim())) e.email = "Невалиден имейл адрес (пример: ivan@example.com).";
  if (!v.delivery_number.trim()) e.delivery_number = "Въведете номера на доставката.";
  else if (!DELIVERY_RE.test(v.delivery_number.trim().toUpperCase())) e.delivery_number = "Номерът е във формат FB-12345 (вижте имейла за доставката).";
  if (v.message.trim().length < 5) e.message = "Опишете запитването си (поне 5 знака).";
  else if (v.message.length > 2000) e.message = "Съобщението е най-много 2000 знака.";
  return e;
}

export default function TicketForm() {
  const [v, setV] = useState({ name: "", email: "", delivery_number: "", message: "" });
  const [photo, setPhoto] = useState<File | null>(null);
  // Path of the already uploaded photo (reused on retry, so one file is uploaded once)
  const [uploaded, setUploaded] = useState<{ file: File; path: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "upload" | "send">("idle");
  const [done, setDone] = useState<Success | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setV((s) => ({ ...s, [k]: e.target.value }));
    if (errors[k]) setErrors((s) => ({ ...s, [k]: undefined }));
  };

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setErrors((s) => ({ ...s, photo: undefined }));
    if (preview) URL.revokeObjectURL(preview);
    if (!f) { setPhoto(null); setPreview(null); return; }
    const c = await checkPhoto(f);
    if (!c.ok) { setErrors((s) => ({ ...s, photo: c.message })); setPhoto(null); setPreview(null); e.target.value = ""; return; }
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  }

  function removePhoto() {
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(null); setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs = validate(v);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    let photo_path: string | null = null;
    try {
      if (photo && uploaded?.file === photo) {
        photo_path = uploaded.path;
      } else if (photo) {
        setStep("upload");
        photo_path = await uploadPhoto(photo);
        setUploaded({ file: photo, path: photo_path });
      }
    } catch {
      setStep("idle");
      setErrors((s) => ({ ...s, photo: "Снимката не можа да бъде качена. Опитайте пак или изпратете без снимка." }));
      return;
    }
    setStep("send");
    const { data } = await postJson<Success | ApiError>("/api/tickets", {
      name: v.name, email: v.email, delivery_number: v.delivery_number, message: v.message, photo_path,
      website: honeypot.current?.value ?? "",
    });
    setStep("idle");
    if (data.ok) { setDone(data); return; }
    if (data.code === "DELIVERY_NOT_FOUND") setErrors({ delivery_number: data.message });
    else setServerError(data.message);
  }

  if (done) {
    return (
      <Card className="text-center">
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-brand-50 text-3xl text-brand-600" aria-hidden>✓</div>
        <h2 className="text-xl font-semibold">Благодарим! Получихме запитването ви.</h2>
        <p className="mt-4 text-sm text-gray-600">Номер на запитването</p>
        <p className="mt-1 select-all font-mono text-2xl font-bold tracking-wide text-brand-700">{done.ticket_number}</p>
        <p className="mt-4 text-gray-700">Очаквано време за отговор: <strong>{done.expected_response}</strong>.</p>
        <p className="mt-1 text-sm text-gray-500">Отговорът ще пристигне на имейла ви. Запазете номера, за да проследите запитването.</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href="/track" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-gray-300 px-5 font-semibold hover:bg-gray-50">Проследи запитването</Link>
          <Button variant="secondary" onClick={() => { setDone(null); setV({ name: "", email: "", delivery_number: "", message: "" }); removePhoto(); }}>Ново запитване</Button>
        </div>
      </Card>
    );
  }

  const busy = step !== "idle";
  return (
    <Card>
      <form onSubmit={submit} noValidate className="space-y-5">
        <Field label="Име и фамилия" htmlFor="name" error={errors.name}>
          <input id="name" autoComplete="name" className={inputCls} value={v.name} onChange={set("name")} aria-invalid={!!errors.name} maxLength={100} placeholder="Мария Иванова" />
        </Field>
        <Field label="Имейл" htmlFor="email" error={errors.email} hint="Имейлът, с който сте поръчали. Там ще получите отговора.">
          <input id="email" type="email" inputMode="email" autoComplete="email" className={inputCls} value={v.email} onChange={set("email")} aria-invalid={!!errors.email} maxLength={254} placeholder="maria@example.com" />
        </Field>
        <Field label="Номер на доставка" htmlFor="delivery" error={errors.delivery_number} hint="Във формат FB-12345 – ще го намерите в имейла за доставката.">
          <input id="delivery" autoCapitalize="characters" className={`${inputCls} font-mono uppercase`} value={v.delivery_number} onChange={set("delivery_number")} aria-invalid={!!errors.delivery_number} maxLength={8} placeholder="FB-30411" />
        </Field>
        <Field label="Съобщение" htmlFor="message" error={errors.message}>
          <textarea id="message" rows={5} className={`${inputCls} resize-y`} value={v.message} onChange={set("message")} aria-invalid={!!errors.message} maxLength={2000} placeholder="Опишете какво се е случило – напр. кой продукт липсва или е повреден." />
          <div className="text-right text-xs text-gray-400">{v.message.length}/2000</div>
        </Field>
        <Field label="Снимка (по желание)" htmlFor="photo" error={errors.photo} hint="JPG, JPEG, PNG или WEBP, до 5 MB – напр. на липсващия или повредения продукт.">
          {preview ? (
            <div className="flex items-center gap-3 rounded-xl border border-gray-200 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Избрана снимка" className="h-16 w-16 rounded-lg object-cover" />
              <span className="min-w-0 flex-1 truncate text-sm text-gray-600">{photo?.name}</span>
              <button type="button" onClick={removePhoto} className="rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50">Премахни</button>
            </div>
          ) : (
            <input ref={fileRef} id="photo" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={onPhoto}
              className="block w-full text-sm text-gray-600 file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-brand-50 file:px-4 file:py-2.5 file:font-semibold file:text-brand-700 hover:file:bg-brand-100" />
          )}
        </Field>
        {/* honeypot for bots – hidden from people and screen readers */}
        <input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
        {serverError && <Alert>{serverError}</Alert>}
        <Button type="submit" loading={busy} className="w-full">
          {step === "upload" ? "Качване на снимката…" : step === "send" ? "Изпращане и проверка…" : "Изпрати запитването"}
        </Button>
        {step === "send" && <p className="text-center text-xs text-gray-500">Проверяваме доставката и подготвяме отговор. Това отнема до половин минута.</p>}
      </form>
    </Card>
  );
}
