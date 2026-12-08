// Simpan sebagai: src/app/api/auth/login/route.ts
// (timpa file lama)
//
// Perubahan dari versi asli:
// - Mode Login DIHAPUS dari halaman login.
// - Mode Pengganti DIHAPUS dari halaman login.
// - Default login SEMUA akun adalah Petugas saja, termasuk admin.
//   Login selalu cek penugasan hari ini seperti mode staff:
//   * Ada penugasan -> role sesuai penugasan (Layanan Publik / Permintaan Data)
//   * Tidak ada penugasan -> role = null (masuk dengan menu terbatas,
//     seperti di AppNav untuk role null), bukan minta pilih pengganti.
//   Admin yang mau masuk mode Admin tinggal klik kartu profil setelah
//   login, pilih Admin di dropdown, lewat POST /api/auth/switch-mode.
//   Petugas tanpa penugasan juga bisa pilih Mode Pengganti dari profil.
// - Tidak ada lagi response needsSubstituteChoice dari login ini.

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

  let role: "ADMIN" | "LAYANAN_PUBLIK" | "PERMINTAAN_DATA" | null = null;
  let shift: "PAGI" | "SIANG" | null = null;
  let assignmentId: number | null = null;
  let counterId: number | null = null;
  let isSubstitute = false;

  // Default login semua akun adalah Petugas, termasuk admin.
  // Cek penugasan hari ini untuk semua user, tanpa pengecualian admin.
  {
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
      isAdmin: user.isAdmin,
      ...(isSubstitute ? { isSubstitute: true } : {}),
    },
    SESSION_SECONDS,
  );

  const response = NextResponse.json({
    ok: true,
    counterId,
    role,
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
