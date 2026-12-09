import type { Metadata } from "next";
import PhotoDimensioner from "../components/photo-dimensioner";

export const metadata: Metadata = {
  title: "Photo dimensions | BuildSimple",
  description:
    "Estimate dimensions from project photos locally in your browser.",
};

export default function DimensionsPage() {
  return (
    <main id="top" className="flex-1 bg-slate-50">
      <section className="border-b border-blue-100 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-7 sm:py-16">
          <p className="font-semibold text-blue-700">Private browser tool</p>
          <h1 className="mt-2 max-w-3xl text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">
            Measure from a project photo
          </h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-600">
            Add photos, choose one from the gallery, mark a known reference,
            and draw approximate dimensions directly on the image. Your photos
            stay on this device.
          </p>
        </div>
      </section>
      <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <PhotoDimensioner />
      </section>
    </main>
  );
}
