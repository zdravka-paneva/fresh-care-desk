import Link from "next/link";
import TicketForm from "./_components/ticket-form";
import { Brand } from "./_components/ui";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 sm:py-10">
      <header className="mb-6 flex items-center justify-between">
        <Brand subtitle="Обслужване на клиенти" />
        <Link href="/track" className="rounded-lg px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">Проследи</Link>
      </header>
      <h1 className="text-2xl font-bold sm:text-3xl">Как можем да помогнем?</h1>
      <p className="mb-6 mt-2 text-gray-600">Липсващ или повреден продукт, доставка, абонамент или плащане – пишете ни. Отговаряме по имейл.</p>
      <TicketForm />
      <footer className="mt-8 text-center text-xs text-gray-500">
        Пн–Пт 09:00–18:00 · +359 2 000 0101 · hello@freshbox.example
        <span className="mx-2">·</span>
        <Link href="/staff" className="underline-offset-2 hover:underline">Вход за служители</Link>
      </footer>
    </main>
  );
}
