"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

type Profile = {
  nama: string;
  username: string;
  role: "ADMIN" | "LAYANAN_PUBLIK" | "PERMINTAAN_DATA" | null;
  adminLevel?: "SUPER_ADMIN" | "ADMIN_PENILAIAN" | "ADMIN_OPERASIONAL" | null;
  counterId?: number | null;
  isSubstitute?: boolean;
  isAdmin?: boolean;
};

type NavItem = {
  href: string;
  label: string;
  icon: string;
};

const ADMIN_NAV: NavItem[] = [
  { href: "/admin/assignments", label: "Penugasan", icon: "📋" },
  { href: "/admin/services", label: "Layanan", icon: "🔧" },
  { href: "/admin/users", label: "User", icon: "👥" },
  { href: "/admin/security-officers", label: "Satpam", icon: "🛡️" },
  { href: "/admin/visitors", label: "Pengunjung", icon: "👤" },
  { href: "/admin/rating-recap", label: "Rekap Rating", icon: "⭐" },
  { href: "/admin/attendance-recap", label: "Rekap Presensi", icon: "📊" },
  { href: "/online-requests", label: "Permintaan Online", icon: "💬" },
  { href: "/profile", label: "Akun", icon: "👤" },
];

const DATA_OFFICER_NAV: NavItem[] = [
  { href: "/attendance", label: "Presensi", icon: "📅" },
  { href: "/rekap-saya", label: "Rekap Saya", icon: "📊" },
  { href: "/online-requests", label: "Permintaan Online", icon: "💬" },
  { href: "/whatsapp", label: "Chat WA", icon: "WA" },
  { href: "/profile", label: "Akun", icon: "👤" },
];

function getInitials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

const ROLE_GRADIENT: Record<string, string> = {
  "null": "from-zinc-500 to-zinc-700",
  ADMIN: "from-blue-500 to-indigo-600",
  LAYANAN_PUBLIK: "from-amber-500 to-orange-600",
  PERMINTAAN_DATA: "from-emerald-500 to-teal-600",
};

const ROLE_LABEL: Record<string, string> = {
  "null": "Tanpa Penugasan",
  ADMIN: "Administrator",
  LAYANAN_PUBLIK: "Layanan Publik",
  PERMINTAAN_DATA: "Permintaan Data",
};

function AppNavInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  // Mode switcher dipindah ke sini dari halaman login
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [substituteChoice, setSubstituteChoice] = useState(false);
  const [substituteRole, setSubstituteRole] = useState<"LAYANAN_PUBLIK" | "PERMINTAAN_DATA">("LAYANAN_PUBLIK");
  const [counters, setCounters] = useState<{ id: number; name: string }[]>([]);
  const [substituteCounterId, setSubstituteCounterId] = useState("");

  useEffect(() => {
    const load = async () => {
      const res = await fetch("/api/auth/me");
      if (!res.ok) {
        window.location.href = "/login";
        return;
      }
      const data = await res.json();
      setProfile({
        ...(data.user ?? {}),
        // adminLevel bisa ada di data.user ATAU di top-level data,
        // tergantung versi /api/auth/me. Ambil dari keduanya.
        adminLevel: data.user?.adminLevel ?? data.adminLevel ?? null,
        isAdmin: data.user?.isAdmin ?? data.isAdmin ?? undefined,
        counterId: data.counterId ?? data.user?.counterId ?? null,
        isSubstitute: data.user?.isSubstitute ?? false,
      });
    };
    load();
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  const handleSwitchMode = async (
    mode: "admin" | "staff",
    extra?: { substituteRole?: string; counterId?: number },
  ) => {
    setSwitchError(null);
    setSwitching(true);
    const res = await fetch("/api/auth/switch-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, ...(extra ?? {}) }),
    });
    const data = await res.json().catch(() => ({}));
    setSwitching(false);
    if (!res.ok) {
      if (data.needsSubstituteChoice) {
        setSubstituteChoice(true);
        setCounters(data.counters ?? []);
        return;
      }
      setSwitchError(data.error ?? "Gagal ganti mode");
      return;
    }
    setShowModeMenu(false);
    setSubstituteChoice(false);
    // API mengembalikan redirect yang sesuai role baru
    window.location.href = data.redirect ?? "/";
  };

  if (!profile) return null;

  const gradient = ROLE_GRADIENT[String(profile.role)] ?? "from-zinc-500 to-zinc-700";
  const roleLabel = ROLE_LABEL[String(profile.role)] ?? profile.role ?? "Tanpa Penugasan";
  // Siapa yang boleh buka dropdown mode:
  // - admin (adminLevel tidak null / role ADMIN)
  // - admin yang sedang jadi pengganti
  // - petugas TANPA penugasan hari ini (role null), supaya dia bisa
  //   jadi pengganti petugas lain yang tidak bisa masuk.
  // Pindah ke Admin tetap dicek di API: hanya akun dengan adminLevel
  // yang boleh (di switch-mode, dicek dari database).
  // PERBAIKAN setelah merge admin-levels:
  // SessionPayload di lib/auth.ts sudah tidak lagi punya isAdmin,
  // hanya adminLevel. /api/auth/me yang lama mengembalikan
  // isAdmin = session.isAdmin ?? false, jadi selalu false untuk
  // semua orang, termasuk admin. Akibatnya tombol Admin hilang
  // bahkan untuk akun admin (SUPER_ADMIN). Karena itu di sini
  // yang dipakai adalah adminLevel, bukan isAdmin.
  const isAdminAccount =
    profile.adminLevel !== null &&
    profile.adminLevel !== undefined ||
    profile.isAdmin === true ||
    profile.role === "ADMIN";
  const canSwitchMode =
    isAdminAccount || profile.isSubstitute === true || profile.role === null;
  // Pilihan Admin hanya untuk akun admin (adminLevel tidak null).
  // Petugas biasa (adminLevel null) tidak melihat pilihan Admin.
  const showAdminOption = isAdminAccount;
  const currentMode: "admin" | "staff" = profile.role === "ADMIN" ? "admin" : "staff";

  // Build nav items based on role
  let navItems: NavItem[];
  if (profile.role === "ADMIN") {
    const operationMenus = ADMIN_NAV.filter((item) => item.href !== "/admin/penilaian-petugas");
    navItems = profile.adminLevel === "ADMIN_PENILAIAN"
      ? [{ href: "/admin/penilaian-petugas", label: "Penilaian Petugas", icon: "🏅" }]
      : profile.adminLevel === "SUPER_ADMIN"
        ? [{ href: "/admin/penilaian-petugas", label: "Penilaian Petugas", icon: "🏅" }, ...operationMenus]
        : operationMenus;
  } else if (profile.role === "LAYANAN_PUBLIK") {
    const cid = profile.counterId;
    navItems = [
      { href: cid ? `/loket/${cid}` : "/loket", label: "Antrian", icon: "🎫" },
      { href: cid ? `/loket/${cid}?tab=attendance` : "/loket?tab=attendance", label: "Presensi", icon: "📅" },
      { href: "/rekap-saya", label: "Rekap Saya", icon: "📊" },
      { href: "/online-requests", label: "Permintaan Online", icon: "💬" },
      { href: "/whatsapp", label: "Chat WA", icon: "WA" },
      { href: "/profile", label: "Akun", icon: "👤" },
    ];
  } else if (profile.role === null) {
    navItems = [
      { href: "/rekap-saya", label: "Rekap Saya", icon: "📊" },
      { href: "/profile", label: "Akun", icon: "👤" },
    ];
  } else {
    navItems = DATA_OFFICER_NAV;
  }

  const isAdminRole = profile.role === "ADMIN";

  return (
    <nav className="flex flex-col gap-2">
      {/* Main bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/90 px-4 py-3 shadow-sm backdrop-blur-sm">
        {/* Left side */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-600 shadow-sm transition hover:border-zinc-300 hover:text-zinc-900"
            title="Beranda"
          >
            <span>🏠</span>
            <span className="hidden sm:inline">Beranda</span>
          </Link>
          <div className={`hidden sm:flex items-center gap-1.5 rounded-xl bg-gradient-to-r ${gradient} px-3 py-2`}>
            <span className="text-xs font-bold text-white">{roleLabel}{profile.isSubstitute ? " · Pengganti" : ""}</span>
          </div>
        </div>

        {/* Right: profile + logout */}
        <div className="flex items-center gap-3">
          {/* Profil + pemilih mode (pindahan dari halaman login) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => canSwitchMode ? setShowModeMenu((v) => !v) : undefined}
              title={canSwitchMode ? "Klik untuk ganti mode" : roleLabel}
              className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 shadow-sm text-left hover:border-zinc-300"
            >
              <div className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${gradient} text-xs font-bold text-white`}>
                {getInitials(profile.nama)}
              </div>
              <div className="hidden sm:block">
                <p className="text-xs font-semibold leading-tight text-zinc-900">{profile.nama}</p>
                <p className="text-[10px] leading-tight text-zinc-400">{roleLabel}</p>
              </div>
              {canSwitchMode ? <span className="text-[10px] text-zinc-400">▾</span> : null}
            </button>

            {canSwitchMode && showModeMenu ? (
              <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg">
                <p className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400">Mode Login</p>
                <button
                  type="button"
                  disabled={switching}
                  onClick={() => handleSwitchMode("staff")}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-amber-50 ${currentMode === "staff" ? "bg-amber-50 ring-1 ring-amber-400" : ""}`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white text-sm">👥</span>
                  <span>
                    <span className="block text-xs font-bold text-zinc-900">Petugas {currentMode === "staff" ? "· Aktif" : ""}</span>
                    <span className="block text-[11px] text-zinc-400">Login shift harian</span>
                  </span>
                </button>
                {showAdminOption ? (
                <button
                  type="button"
                  disabled={switching}
                  onClick={() => handleSwitchMode("admin")}
                  className={`mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-blue-50 ${currentMode === "admin" ? "bg-blue-50 ring-1 ring-blue-400" : ""}`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white text-sm">⚙️</span>
                  <span>
                    <span className="block text-xs font-bold text-zinc-900">Admin {currentMode === "admin" ? "· Aktif" : ""}</span>
                    <span className="block text-[11px] text-zinc-400">Kelola sistem</span>
                  </span>
                </button>
                ) : null}

                {substituteChoice ? (
                  <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <p className="text-xs font-bold text-amber-900">Mode Pengganti</p>
                    <label className="mt-2 block text-[11px] font-semibold text-zinc-600">Role pengganti
                      <select value={substituteRole} onChange={(e) => setSubstituteRole(e.target.value as typeof substituteRole)} className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2 py-2 text-xs">
                        <option value="LAYANAN_PUBLIK">Layanan Publik</option>
                        <option value="PERMINTAAN_DATA">Permintaan Data</option>
                      </select>
                    </label>
                    {substituteRole === "LAYANAN_PUBLIK" ? (
                      <label className="mt-2 block text-[11px] font-semibold text-zinc-600">Loket
                        <select value={substituteCounterId} onChange={(e) => setSubstituteCounterId(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2 py-2 text-xs">
                          <option value="">Pilih loket</option>
                          {counters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                    ) : null}
                    <button
                      type="button"
                      disabled={switching}
                      onClick={() => handleSwitchMode("staff", {
                        substituteRole,
                        ...(substituteRole === "LAYANAN_PUBLIK" ? { counterId: Number(substituteCounterId) } : {}),
                      })}
                      className="mt-2 w-full rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-white"
                    >
                      {switching ? "Memproses…" : "Pakai mode pengganti"}
                    </button>
                  </div>
                ) : null}

                {switchError ? <p className="mt-2 px-2 text-[11px] text-rose-600">{switchError}</p> : null}
                {switching ? <p className="mt-2 px-2 text-[11px] text-zinc-400">Memproses…</p> : null}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-600 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
            </svg>
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </div>

      {/* Nav links bar (always shown) */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/70 bg-white/80 px-4 py-3 shadow-sm">
        {navItems.map((item) => {
          let isActive: boolean;
          if (isAdminRole) {
            isActive = !!pathname?.startsWith(item.href);
          } else if (item.href.includes("?tab=")) {
            const tabValue = new URL(item.href, "http://x").searchParams.get("tab");
            isActive = !!pathname?.startsWith(item.href.split("?")[0]) && searchParams.get("tab") === tabValue;
          } else {
            const basePath = item.href.split("?")[0];
            isActive = !!pathname?.startsWith(basePath) && !searchParams.get("tab");
          }
          return (
            <a
              key={item.href}
              href={item.href}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                isActive
                  ? `bg-gradient-to-r ${gradient} text-white shadow-sm`
                  : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
              }`}
            >
              <span className="text-sm">{item.icon}</span>
              {item.label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}

export default function AppNav() {
  return (
    <Suspense fallback={null}>
      <AppNavInner />
    </Suspense>
  );
}
