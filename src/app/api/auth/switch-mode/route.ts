// Simpan sebagai: src/app/api/auth/switch-mode/route.ts
//
// PENTING: file ini butuh fungsi untuk membaca session dari cookie.
// Di proyek ini lib/auth sudah punya signSession. Cek src/lib/auth.ts:
// - kalau ada verifySession / getSession / verifyToken, ganti import
//   di bawah dan pemakaian session-nya sesuai nama itu.
// - Kalau /api/auth/me/route.ts sudah punya cara baca session, tiru
//   cara itu di sini. Kirim lib/auth.ts + api/auth/me/route.ts kalau
//   build error di baris verifySession.
//
// PERBAIKAN cookies:
// request: Request (Web Request biasa) tidak punya .cookies,
// makanya request.cookies digaris merah. Pakai NextRequest
// dari next/server, yang memang punya .cookies di App Router.
//
// PERBAIKAN setelah merge admin-levels:
// SessionPayload dan skema User sudah tidak lagi punya isAdmin,
// hanya adminLevel. Versi lama mengecek user.isAdmin di sini,
// jadi admin asli pun ditolak dengan "Akun bukan admin."
// Sekarang yang dicek adalah user.adminLevel.
//
// Logika ini meniru persis src/app/api/auth/login/route.ts:
// - mode admin: hanya boleh kalau user.adminLevel tidak null,
//   role jadi ADMIN. Redirect disesuaikan levelnya, sama seperti
//   di halaman login: PENILAIAN -> penilaian-petugas,
//   SUPER_ADMIN -> assignments, lainnya -> attendance-recap.
// - mode staff: cari penugasan hari ini seperti login. Kalau tidak ada
//   penugasan, minta substituteRole + counterId seperti login.
//   Ini berlaku untuk admin MAUPUN petugas biasa tanpa penugasan,
//   supaya petugas lain bisa menggantikan petugas yang tidak bisa masuk.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signSession, verifySession } from "@/lib/auth";
import {
  getCurrentShift,
  getLoginEligibleShifts,
  getTodayRange,
} from "@/lib/time";

const SESSION_COOKIE = "loket_session";
const SESSION_SECONDS = 60 * 60 * 8;

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ error: "Belum login" }, { status: 401 });
  }

  // Sesuaikan dengan helper di lib/auth.ts kalau namanya berbeda.
  const session = await verifySession(token);
  if (!session || typeof session.userId !== "number") {
    return NextResponse.json({ error: "Session tidak valid" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const mode = body?.mode === "admin" || body?.mode === "staff" ? body.mode : "staff";

  const user = await prisma.user.findUnique({ where: { id: session.userId } });
  if (!user) {
    return NextResponse.json({ error: "User tidak ditemukan" }, { status: 401 });
  }

  let role: "ADMIN" | "LAYANAN_PUBLIK" | "PERMINTAAN_DATA" | null = "ADMIN";
  let shift: "PAGI" | "SIANG" | null = null;
  let assignmentId: number | null = null;
  let counterId: number | null = null;
  let isSubstitute = false;
  let redirect = "/";

  if (mode === "admin") {
    const adminLevel = user.adminLevel ?? null;
    if (!adminLevel) {
      return NextResponse.json({ error: "Akun bukan admin." }, { status: 403 });
    }
    role = "ADMIN";
    redirect =
      adminLevel === "ADMIN_PENILAIAN"
        ? "/admin/penilaian-petugas"
        : adminLevel === "SUPER_ADMIN"
          ? "/admin/assignments"
          : "/admin/attendance-recap";
  } else {
    const loginEligibleShifts = await getLoginEligibleShifts();
    const currentShift = loginEligibleShifts[0] ?? (await getCurrentShift());
    const { start, end } = getTodayRange();
    const assignments = await prisma.assignment.findMany({
      where: { userId: user.id, date: { gte: start, lte: end } },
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
      // Bisa jadi pengganti: berlaku untuk admin MAUPUN petugas biasa
      // yang hari ini tidak ada penugasan. Contoh: petugas A tidak bisa
      // masuk, petugas B yang tidak ada penugasan bisa menggantikannya
      // dengan memilih role + loket di dropdown profil.
      const substituteRole = body?.substituteRole;
      if (substituteRole !== "LAYANAN_PUBLIK" && substituteRole !== "PERMINTAAN_DATA") {
        const counters = await prisma.counter.findMany({
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        });
        return NextResponse.json(
          {
            error: "Pilih mode pengganti.",
            needsSubstituteChoice: true,
            roles: ["LAYANAN_PUBLIK", "PERMINTAAN_DATA"],
            counters,
          },
          { status: 400 },
        );
      }
      role = substituteRole;
      shift = currentShift;
      assignmentId = null;
      isSubstitute = true;
      if (role === "LAYANAN_PUBLIK") {
        const requestedCounterId = Number(body?.counterId);
        const counter = Number.isInteger(requestedCounterId)
          ? await prisma.counter.findUnique({
              where: { id: requestedCounterId },
              select: { id: true },
            })
          : null;
        if (!counter) {
          return NextResponse.json({ error: "Loket tidak valid." }, { status: 400 });
        }
        counterId = counter.id;
      }
      redirect = role === "PERMINTAAN_DATA" ? "/attendance" : counterId ? `/loket/${counterId}` : "/";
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
      redirect =
        role === "PERMINTAAN_DATA"
          ? "/attendance"
          : counterId
            ? `/loket/${counterId}`
            : "/";
    }
  }

  const newToken = await signSession(
    {
      userId: user.id,
      counterId,
      nama: user.nama,
      username: user.username,
      role,
      shift,
      assignmentId,
      adminLevel: user.adminLevel ?? null,
      ...(isSubstitute ? { isSubstitute: true } : {}),
    },
    SESSION_SECONDS,
  );

  const response = NextResponse.json({ ok: true, role, counterId, redirect, adminLevel: user.adminLevel ?? null });
  response.cookies.set({
    name: SESSION_COOKIE,
    value: newToken,
    httpOnly: true,
    sameSite: "lax",
    maxAge: SESSION_SECONDS,
    path: "/",
  });
  return response;
}
