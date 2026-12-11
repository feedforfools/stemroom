import { en } from "@/i18n/en";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2">
      <h1 className="text-3xl font-semibold">{en.appName}</h1>
      <p className="text-zinc-400">{en.setlistComingSoon}</p>
    </main>
  );
}
