import Image from "next/image";
import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 text-white">
      <section className="mx-auto grid w-full max-w-7xl items-center gap-12 px-6 py-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(30rem,1.1fr)] lg:px-8 lg:py-28">
        <div className="max-w-3xl">
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            Plan it. Price it. Get it done.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-blue-50 sm:text-xl">
            Tell us what you want to do and add a few pictures. We&apos;ll
            assess your project and provide a clear report explaining what to
            consider and what to do next.
          </p>
          <Link
            href="/plan-project"
            className="mt-10 inline-flex min-h-12 items-center justify-center rounded-full bg-white px-7 font-semibold text-blue-700 shadow-lg shadow-blue-950/20 transition hover:bg-blue-50"
          >
            Plan a project
          </Link>
        </div>

        <article className="overflow-hidden rounded-3xl bg-white text-slate-950 shadow-2xl shadow-blue-950/30 ring-1 ring-white/30">
          <div className="relative aspect-video overflow-hidden bg-slate-900">
            <Image
              src="/building-project-video-preview.png"
              alt="BuildSimple presenter introducing building project advice"
              fill
              loading="eager"
              sizes="(min-width: 1024px) 52vw, 100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-transparent to-transparent" />
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-blue-700 shadow-xl"
            >
              <span className="ml-1 text-2xl">▶</span>
            </div>
            <span className="absolute bottom-4 left-4 rounded-full bg-blue-700 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-white">
              Video coming soon
            </span>
          </div>
          <div className="p-6 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">
              BuildSimple project guide
            </p>
            <h2 className="mt-2 text-2xl font-bold leading-tight text-slate-950">
              10 things to avoid when running a building project
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Practical guidance to help you avoid common planning, budgeting,
              communication, and construction mistakes.
            </p>
          </div>
        </article>
      </section>
    </main>
  );
}
