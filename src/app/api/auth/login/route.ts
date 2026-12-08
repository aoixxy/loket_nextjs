// Simpan sebagai: src/app/api/auth/login/route.ts
// (timpa file lama yang sedang konflik)
//
// VERSI GABUNGAN (merge master + origin/feature/admin-levels)
// Selesai konflik di 3 tempat:
//
// 1. role default:
//    - HEAD (master): null
//    - admin-levels: "ADMIN"
//    -> Dipakai null sebagai dasar. ADMIN hanya untuk ADMIN_PENILAIAN
//       (lihat poin 2), sesuai permintaan "admin default login petugas".
//
// 2. Blok mode admin:
//    - admin-levels: if (mode === "admin") ... else if (adminLevel !== "ADMIN_PENILAIAN")
//    -> `mode` sudah dihapus dari login (tidak ada lagi Mode Login di
//       halaman login), jadi blok itu tidak bisa dipakai apa adanya.
//    -> Diganti: kalau adminLevel === "ADMIN_PENILAIAN", langsung
//       masuk sebagai ADMIN tanpa cek penugasan. Admin penilaian
//       memang tidak bertugas di loket, jadi tidak boleh dipaksa
//       jadi petugas / role null.
//    -> Selain itu (SUPER_ADMIN, ADMIN_OPERASIONAL, dan petugas biasa
//       tanpa adminLevel) semuanya dicek penugasannya hari ini.
//
// 3. Tanpa penugasan:
//    - admin-levels: SUPER_ADMIN / ADMIN_OPERASIONAL diminta pilih
//      Mode Pengganti di login (needsSubstituteChoice).
//    - HEAD: role = null, menu terbatas.
//    -> Dipakai HEAD: role = null. Mode Pengganti TIDAK di login lagi,
//       pilihannya ada di dropdown profil setelah login, lewat
//       POST /api/auth/switch-mode.
//
// - adminLevel dari branch admin-levels dipertahankan: dibaca dari
//   user.adminLevel, disimpan di session, dan dikembalikan di response.
// - isAdmin juga tetap disimpan di session (turunan dari adminLevel:
//   ada adminLevel = admin), supaya switch-mode / AppNav yang masih
//   memakai isAdmin tidak rusak. Nanti switch-mode perlu dicek lagi
//   apakah mau pakai adminLevel atau tetap isAdmin.

import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { signSession } from "@/lib/auth";
import {
  getCurrentShift,
  getLoginEligibleShifts,
  getTodayRange,
} from "@/lib/time";

const SESSION_COOKIE = "loket_session";
const SESSION_SECONDS = 60 * 60 * 8;

export async function POST(request: Request) {
  const body = await request.json();
  const username = typeof body?.username === "string" ? body.username : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!username || !password) {
    return NextResponse.json(
      { error: "username and password are required" },
      { status: 400 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { username },
  });

  if (!user) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const isValid = await bcrypt.compare(password, user.password);
  if (!isValid) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  // Level admin dari branch feature/admin-levels.
  // Nilainya yang terlihat di konflik: "SUPER_ADMIN",
  // "ADMIN_OPERASIONAL", "ADMIN_PENILAIAN", atau null untuk petugas biasa.
  const adminLevel = (user as { adminLevel?: string | null }).adminLevel ?? null;
  const isAdmin = adminLevel !== null && adminLevel !== undefined;

  let role: "ADMIN" | "LAYANAN_PUBLIK" | "PERMINTAAN_DATA" | null = null;
  let shift: "PAGI" | "SIANG" | null = null;
  let assignmentId: number | null = null;
  let counterId: number | null = null;
  let isSubstitute = false;

  if (adminLevel === "ADMIN_PENILAIAN") {
    // Admin penilaian langsung masuk sebagai ADMIN, tanpa cek penugasan.
    // Ini satu-satunya pengecualian dari "admin default petugas".
    role = "ADMIN";
    shift = null;
    assignmentId = null;
    counterId = null;
  } else {
    // Default login semua akun lain adalah Petugas, termasuk
    // SUPER_ADMIN dan ADMIN_OPERASIONAL. Cek penugasan hari ini.
    const loginEligibleShifts = await getLoginEligibleShifts();
    const currentShift = loginEligibleShifts[0] ?? (await getCurrentShift());
    const { start, end } = getTodayRange();
    const assignments = await prisma.assignment.findMany({
      where: {
        userId: user.id,
        date: { gte: start, lte: end },
      },
      orderBy: { createdAt: "desc" },
    });
    const openAttendance = await prisma.attendance.findFirst({
      where: {
        userId: user.id,
        date: { gte: start, lte: end },
        checkInAt: { not: null },
        checkOutAt: null,
      },
      orderBy: { createdAt: "desc" },
    });
    const assignment =
      (openAttendance
        ? assignments.find(
            (item) =>
              item.shift === openAttendance.shift &&
              item.role === openAttendance.role,
          )
        : null) ??
      loginEligibleShifts
        .map((eligibleShift) =>
          assignments.find((item) => item.shift === eligibleShift),
        )
        .find(Boolean);

    if (!assignment) {
      // Tanpa penugasan hari ini (admin maupun petugas): masuk dengan
      // role null, menu terbatas (Rekap Saya + Akun), seperti di AppNav.
      // Pilihan Admin / Pengganti ada di dropdown profil setelah login.
      role = null;
      shift = null;
      assignmentId = null;
      counterId = null;
    } else {
      role = assignment.role;
      shift = assignment.shift;
      assignmentId = assignment.id;
      counterId = assignment.counterId ?? null;

      if (role === "LAYANAN_PUBLIK" && !counterId) {
        return NextResponse.json(
          { error: "Penugasan belum memiliki loket." },
          { status: 400 },
        );
      }
    }
    void currentShift;
  }

  const token = await signSession(
    {
      userId: user.id,
      counterId,
      nama: user.nama,
      username: user.username,
      role,
      shift,
      assignmentId,
      adminLevel,
      isAdmin,
      ...(isSubstitute ? { isSubstitute: true } : {}),
    },
    SESSION_SECONDS,
  );

  const response = NextResponse.json({
    ok: true,
    counterId,
    role,
    adminLevel,
    isAdmin,
    nama: user.nama,
  });

  response.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    maxAge: SESSION_SECONDS,
    path: "/",
  });

  return response;
}
