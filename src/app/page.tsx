import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import PublicHome from "@/components/PublicHome";
import { verifySession } from "@/lib/auth";

export const metadata: Metadata = {
  title: "PST-One — BPS Provinsi Jambi",
  description:
    "Pelayanan Statistik Terpadu BPS Provinsi Jambi: antrian, permintaan data, konsultasi statistik, dan penilaian layanan.",
};

const SESSION_COOKIE = "loket_session";

const SERVICES = [
  {
    icon: "🎫",
    title: "Antrian Digital",
    desc: "Ambil nomor antrian saat berkunjung ke kantor dan ikuti panggilan di layar.",
  },
  {
    icon: "🗂️",
    title: "Permintaan Data",
    desc: "Ajukan kebutuhan data statistik, lalu ditindak lanjuti oleh petugas.",
  },
  {
    icon: "💬",
    title: "Chat WhatsApp",
    desc: "Tanya layanan statistik melalui chat WhatsApp yang terhubung ke petugas.",
  },
  {
    icon: "⭐",
    title: "Penilaian Layanan",
    desc: "Beri penilaian setelah dilayani sebagai masukan untuk perbaikan.",
  },
];

const CONTACTS = [
  {
    label: "Alamat",
    value: "Jl. A. Yani No. 4, Telanaipura, Jambi 36122",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0zM19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
      />
    ),
  },
  {
    label: "Telepon",
    value: "(0741) 60497",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z"
      />
    ),
  },
  {
    label: "Email",
    value: "bps1500@bps.go.id",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75"
      />
    ),
  },
  {
    label: "Situs resmi",
    value: "jambi.bps.go.id",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 21a9 9 0 100-18 9 9 0 000 18zm0 0c2.485 0 4.5-4.03 4.5-9s-2.015-9-4.5-9m0 18c-2.485 0-4.5-4.03-4.5-9s2.015-9 4.5-9M3.6 9h16.8M3.6 15h16.8"
      />
    ),
  },
];

export default async function LandingPage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  let signedIn = false;
  if (token) {
    try {
      signedIn = Boolean(await verifySession(token));
    } catch {
      signedIn = false;
    }
  }

  // Petugas yang sudah login tetap langsung melihat dashboard lama.
  if (signedIn) {
    return <PublicHome />;
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Navbar */}
      <header className="sticky top-0 z-50 border-b border-stone-200/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/images/logo-bps.png"
              alt="Logo BPS"
              width={40}
              height={30}
              className="h-8 w-auto"
            />
            <div className="leading-tight">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-orange-600">
                BPS Provinsi Jambi
              </p>
              <p className="text-sm font-bold text-stone-900">PST-One</p>
            </div>
          </Link>

          <nav className="hidden items-center gap-8 sm:flex">
            <a
              href="#layanan"
              className="text-sm font-medium text-stone-600 transition hover:text-stone-900"
            >
              Layanan
            </a>
            <a
              href="#tentang"
              className="text-sm font-medium text-stone-600 transition hover:text-stone-900"
            >
              Tentang
            </a>
          </nav>

          <Link
            href="/login"
            className="inline-flex h-9 items-center rounded-lg bg-stone-900 px-4 text-xs font-semibold text-white transition hover:bg-stone-800"
          >
            Login Petugas
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-stone-950">
        {/* Foto kantor BPS Provinsi Jambi, sumber: Tribunnews Jambi */}
        <Image
          src="/images/bps-jambi.jpg"
          alt="Kantor BPS Provinsi Jambi"
          fill
          sizes="100vw"
          className="object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/95 via-stone-950/80 to-stone-900/40" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(234,88,12,0.35)_0%,transparent_55%)]" />

        <div className="relative mx-auto flex min-h-[600px] max-w-6xl flex-col justify-center px-6 py-20">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-orange-400/40 bg-orange-500/15 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-orange-200">
            Pelayanan Statistik Terpadu
          </span>

          <h1 className="mt-6 max-w-2xl text-4xl font-bold leading-[1.1] tracking-tight text-white sm:text-5xl">
            Layanan statistik Jambi,{" "}
            <span className="text-orange-400">dalam satu pintu.</span>
          </h1>

          <p className="mt-5 max-w-xl text-sm leading-relaxed text-stone-300 sm:text-base">
            PST-One melayani antrian kunjungan, permintaan data, konsultasi
            statistik, dan penilaian layanan di BPS Provinsi Jambi.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/menu"
              className="group inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 px-6 text-sm font-bold text-white shadow-lg shadow-orange-600/30 transition hover:-translate-y-0.5 hover:shadow-xl"
            >
              Lanjutkan
              <svg
                className="h-4 w-4 transition-transform group-hover:translate-x-1"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                strokeWidth={2.5}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3"
                />
              </svg>
            </Link>

            <button
              type="button"
              className="inline-flex h-12 items-center justify-center rounded-xl border border-white/30 bg-white/5 px-6 text-sm font-semibold text-white backdrop-blur transition hover:border-white/50 hover:bg-white/10"
            >
              Jadwalkan Pertemuan PST / Konsultasi Statistik
            </button>
          </div>
        </div>
      </section>

      {/* Layanan */}
      <section id="layanan" className="scroll-mt-16 bg-[#faf7f2] py-20">
        <div className="mx-auto max-w-6xl px-6">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-600">
            Layanan
          </p>
          <h2 className="mt-3 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
            Layanan yang tersedia
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-stone-500">
            Semua layanan diurus oleh petugas BPS Provinsi Jambi, baik langsung
            di kantor maupun lewat kanal online.
          </p>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICES.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-stone-200/80 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-xl">
                  {item.icon}
                </div>
                <h3 className="mt-4 text-sm font-bold text-stone-900">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-stone-500">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tentang */}
      <section id="tentang" className="scroll-mt-16 bg-white py-20">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-600">
              Tentang
            </p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
              BPS Provinsi Jambi
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-stone-600">
              Badan Pusat Statistik Provinsi Jambi menyediakan data statistik
              resmi untuk pemerintah, dunia usaha, akademisi, dan masyarakat
              umum.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-stone-600">
              Melalui PST-One, layanan statistik seperti konsultasi, permintaan
              data, dan penilaian layanan dapat diakses dengan mudah, baik
              datang langsung ke kantor maupun secara online.
            </p>
            <p className="mt-6 text-sm font-medium text-stone-800">
              Jl. A. Yani No. 4, Telanaipura, Jambi 36122
            </p>
            <p className="mt-1 text-sm text-stone-500">
              Senin-Jumat, jam kerja pelayanan PST.
            </p>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-[#faf7f2] p-8">
            <h3 className="text-sm font-bold text-stone-900">Kontak</h3>
            <ul className="mt-6 space-y-5">
              {CONTACTS.map((c) => (
                <li key={c.label} className="flex items-start gap-4">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-white text-orange-600 shadow-sm">
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    >
                      {c.icon}
                    </svg>
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      {c.label}
                    </p>
                    <p className="mt-0.5 text-sm text-stone-800">{c.value}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-stone-950 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Image
              src="/images/logo-bps.png"
              alt="Logo BPS"
              width={36}
              height={27}
              className="h-7 w-auto"
            />
            <div className="leading-tight">
              <p className="text-sm font-semibold text-white">PST-One</p>
              <p className="text-[11px] text-stone-400">BPS Provinsi Jambi</p>
            </div>
          </div>
          <p className="text-xs text-stone-500">
            © {new Date().getFullYear()} BPS Provinsi Jambi
          </p>
        </div>
      </footer>
    </div>
  );
}
