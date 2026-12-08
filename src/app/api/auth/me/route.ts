// Simpan sebagai: src/app/api/auth/me/route.ts
// (timpa file lama)
//
// Perubahan: tambahkan isAdmin ke response.
// Sebelumnya /api/auth/me tidak mengembalikan isAdmin, jadi AppNav
// tidak bisa membedakan admin dan petugas biasa, dan tombol Admin
// di dropdown Mode Login selalu muncul untuk semua orang.
// Session sudah menyimpan isAdmin (dari signSession di login),
// jadi tinggal dikembalikan di sini.
// Setelah ini, AppNav akan menyembunyikan tombol Admin kalau
// isAdmin === false (petugas biasa seperti Rendra / Aoixxy).

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySession } from "@/lib/auth";

export async function GET() {
  const token = (await cookies()).get("loket_session")?.value;
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const session = await verifySession(token);
    return NextResponse.json({
      user: {
        nama: session.nama,
        username: session.username,
        role: session.role,
        adminLevel: session.adminLevel ?? null,
        counterId: session.counterId,
        isSubstitute: session.isSubstitute ?? false,
        isAdmin: session.isAdmin ?? false,
      },
      counterId: session.counterId,
      isAdmin: session.isAdmin ?? false,
    });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
