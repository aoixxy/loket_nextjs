"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const operationalNavItems = [
  { href: "/admin/assignments", label: "Penugasan", icon: "📋" },
  { href: "/admin/services", label: "Layanan", icon: "🔧" },
  { href: "/admin/users", label: "User", icon: "👥" },
  { href: "/admin/security-officers", label: "Satpam", icon: "🛡️" },
  { href: "/admin/visitors", label: "Pengunjung", icon: "👤" },
  { href: "/admin/rating-recap", label: "Rekap Rating", icon: "⭐" },
  { href: "/admin/attendance-recap", label: "Rekap Presensi", icon: "📊" },
  { href: "/admin/whatsapp", label: "WhatsApp", icon: "WA" },
  { href: "/online-requests", label: "Permintaan Online", icon: "💬" },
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

export default function AdminNav() {
  const pathname = usePathname();
  const [profile, setProfile] = useState<{
    nama: string;
    username: string;
    role: string;
    adminLevel: "SUPER_ADMIN" | "ADMIN_PENILAIAN" | "ADMIN_OPERASIONAL" | null;
  } | null>(null);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [substituteChoice, setSubstituteChoice] = useState(false);
  const [substituteRole, setSubstituteRole] = useState<"LAYANAN_PUBLIK" | "PERMINTAAN_DATA">("LAYANAN_PUBLIK");
  const [counters, setCounters] = useState<{ id: number; name: string }[]>([]);
  const [substituteCounterId, setSubstituteCounterId] = useState("");

  useEffect(() => {
    const loadProfile = async () => {
      const response = await fetch("/api/auth/me");
      if (!response.ok) {
        return;
      }
      const data = await response.json();
      setProfile(data.user ?? null);
    };
    loadProfile();
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  // VERSI GABUNGAN (merge master + origin/feature/admin-levels):
  // Konflik di sini sebenarnya bukan pilihan salah satu, tapi dua
  // bagian yang berbeda dan keduanya harus dipertahankan:
  // - HEAD: handleSwitchMode (pindah Mode Login / Mode Pengganti
  //   ke dropdown profil, lewat POST /api/auth/switch-mode)
  // - admin-levels: navItems berdasarkan adminLevel
  // Kalau hanya diambil satu sisi, sisi lainnya rusak: dropdown
  // butuh handleSwitchMode, menu navigasi butuh navItems.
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
    window.location.href = data.redirect ?? "/";
  };

  // Menu navigasi berdasarkan adminLevel (dari admin-levels):
  // - ADMIN_PENILAIAN: hanya Penilaian Petugas
  // - SUPER_ADMIN: Penilaian Petugas + semua menu operasional
  // - ADMIN_OPERASIONAL / lainnya: menu operasional saja
  const navItems = !profile
    ? operationalNavItems
    : profile.adminLevel === "ADMIN_PENILAIAN"
    ? [{ href: "/admin/penilaian-petugas", label: "Penilaian Petugas", icon: "🏅" }]
    : profile.adminLevel === "SUPER_ADMIN"
      ? [{ href: "/admin/penilaian-petugas", label: "Penilaian Petugas", icon: "🏅" }, ...operationalNavItems]
      : operationalNavItems;

  return (
    <nav className="flex flex-col gap-3">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/90 px-4 py-3 shadow-sm backdrop-blur-sm">
        {/* Logo + Home */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-600 shadow-sm transition hover:border-zinc-300 hover:text-zinc-900"
          >
            <span>🏠</span>
            <span className="hidden sm:inline">Beranda</span>
          </Link>

          <div className="h-5 w-px bg-zinc-200" />

          <div className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 px-3 py-2">
            <span className="text-sm">⚙️</span>
            <span className="text-xs font-bold text-white">Admin Panel</span>
          </div>
        </div>

        {/* Profile + Logout */}
        <div className="flex items-center gap-3">
          {profile && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowModeMenu((v) => !v)}
                title="Klik untuk ganti mode"
                className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 shadow-sm text-left hover:border-zinc-300"
              >
                <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-bold text-white">
                  {getInitials(profile.nama)}
                </div>
                <div className="hidden sm:block">
                  <p className="text-xs font-semibold leading-tight text-zinc-900">
                    {profile.nama}
                  </p>
                  <p className="text-[10px] leading-tight text-zinc-400">
                    Administrator
                  </p>
                </div>
                <span className="text-[10px] text-zinc-400">▾</span>
              </button>

              {showModeMenu ? (
                <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg">
                  <p className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400">Mode Login</p>
                  <button
                    type="button"
                    disabled={switching}
                    onClick={() => handleSwitchMode("staff")}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-amber-50"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white text-sm">👥</span>
                    <span>
                      <span className="block text-xs font-bold text-zinc-900">Petugas</span>
                      <span className="block text-[11px] text-zinc-400">Login shift harian</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={switching}
                    onClick={() => handleSwitchMode("admin")}
                    className="mt-1 flex w-full items-center gap-3 rounded-xl bg-blue-50 px-3 py-2.5 text-left ring-1 ring-blue-400 hover:bg-blue-50"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white text-sm">⚙️</span>
                    <span>
                      <span className="block text-xs font-bold text-zinc-900">Admin · Aktif</span>
                      <span className="block text-[11px] text-zinc-400">Kelola sistem</span>
                    </span>
                  </button>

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
                </div>
              ) : null}
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-600 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <svg
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9"
              />
            </svg>
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </div>

      {/* Navigation links */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/70 bg-white/80 px-4 py-3 shadow-sm">
        {navItems.map((item) => {
          const isActive = pathname?.startsWith(item.href);
          return (
            <a
              key={item.href}
              href={item.href}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                isActive
                  ? "bg-gradient-to-r from-blue-500 to-indigo-600 text-white shadow-sm"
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
