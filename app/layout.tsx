import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BuildSimple",
  description: "Simple tools and guidance to help you build with confidence.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-950">
        <header className="border-b border-blue-500/30 bg-blue-700 text-white shadow-sm">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5 lg:px-8">
            <a
              href="#top"
              className="text-xl font-bold tracking-tight transition-opacity hover:opacity-85"
            >
              BuildSimple
            </a>
            <nav aria-label="Main navigation">
              <ul className="flex items-center gap-6 text-sm font-medium">
                <li>
                  <a
                    href="#features"
                    className="transition-colors hover:text-blue-100"
                  >
                    Features
                  </a>
                </li>
                <li>
                  <a
                    href="#project-chat"
                    className="rounded-full bg-white px-4 py-2 text-blue-700 transition-colors hover:bg-blue-50"
                  >
                    Plan a project
                  </a>
                </li>
              </ul>
            </nav>
          </div>
        </header>
        {children}
        <footer className="border-t border-blue-900 bg-blue-950 text-blue-100">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-6 py-8 text-sm sm:flex-row sm:items-center sm:justify-between lg:px-8">
            <p className="font-semibold text-white">BuildSimple</p>
            <p>Making great ideas easier to build.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
