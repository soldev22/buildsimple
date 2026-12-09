import ProjectConversation from "./components/project-conversation";

export default function Home() {
  return (
    <main id="top" className="flex flex-1 flex-col">
      <section className="bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 text-white">
        <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 py-24 lg:grid-cols-[1.2fr_0.8fr] lg:items-center lg:px-8 lg:py-32">
          <div>
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-blue-100">
              Build better. Keep it simple.
            </p>
            <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
              Turn your ideas into something remarkable.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-blue-50 sm:text-xl">
              Clear guidance, practical tools, and a straightforward path from
              your first idea to a finished product.
            </p>
            <div
              id="get-started"
              className="mt-10 flex flex-col gap-4 sm:flex-row"
            >
              <a
                href="#project-chat"
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-white px-6 font-semibold text-blue-700 shadow-lg shadow-blue-950/20 transition hover:bg-blue-50"
              >
                Plan your project securely
              </a>
              <a
                href="#features"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/40 px-6 font-semibold text-white transition hover:bg-white/10"
              >
                Explore features
              </a>
            </div>
          </div>
          <div className="rounded-3xl border border-white/25 bg-white/10 p-8 shadow-2xl shadow-blue-950/20 backdrop-blur-sm">
            <div className="mb-8 flex items-center gap-2">
              <span className="size-3 rounded-full bg-sky-200" />
              <span className="size-3 rounded-full bg-blue-200" />
              <span className="size-3 rounded-full bg-white" />
            </div>
            <p className="text-sm font-semibold text-blue-100">YOUR NEXT STEP</p>
            <p className="mt-3 text-2xl font-semibold">
              Start small, stay focused, and ship with confidence.
            </p>
          </div>
        </div>
      </section>

      <section id="project-chat" className="bg-white py-20 sm:py-24">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-3xl text-center">
            <h2 className="text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">
              Let’s talk about your project
            </h2>
            <ul className="mt-7 flex flex-col justify-center gap-3 text-left text-lg text-slate-700 sm:flex-row sm:flex-wrap sm:gap-x-8">
              {[
                "Takes only a few minutes",
                "Secure email sign-in",
                "Automatic BuildSimple review",
              ].map((item) => (
                <li key={item} className="flex items-center gap-3">
                  <span className="flex size-7 items-center justify-center rounded-full bg-blue-100 text-base font-bold text-blue-700">
                    ✓
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <ProjectConversation />
        </div>
      </section>

      <section id="features" className="bg-slate-50 py-20 sm:py-24">
        <div className="mx-auto w-full max-w-6xl px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-semibold text-blue-700">Everything you need</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              A simpler way to move forward
            </h2>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                number: "01",
                title: "Clear direction",
                description:
                  "Focus on the steps that matter with an uncomplicated process.",
              },
              {
                number: "02",
                title: "Thoughtful tools",
                description:
                  "Use practical building blocks designed to keep work moving.",
              },
              {
                number: "03",
                title: "Confident delivery",
                description:
                  "Bring ideas to life with a reliable path from start to finish.",
              },
            ].map((feature) => (
              <article
                key={feature.number}
                className="rounded-2xl border border-blue-100 bg-white p-7 shadow-sm"
              >
                <span className="text-sm font-bold text-blue-600">
                  {feature.number}
                </span>
                <h3 className="mt-4 text-xl font-semibold text-slate-950">
                  {feature.title}
                </h3>
                <p className="mt-3 leading-7 text-slate-600">
                  {feature.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
