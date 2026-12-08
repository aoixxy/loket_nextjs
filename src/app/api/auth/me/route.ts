// Simpan sebagai: src/app/api/auth/me/route.ts
// (timpa file lama)
//
// PERBAIKAN setelah merge admin-levels:
// - SessionPayload di lib/auth.ts sudah tidak lagi punya isAdmin,
//   hanya adminLevel. Baris lama `session.isAdmin ?? false` selalu
//   false untuk semua orang, termasuk admin, dan di TypeScript
//   juga error karena properti itu tidak ada di SessionPayload.
//   Makanya tombol Admin di AppNav hilang untuk akun admin.
// - Yang dipakai sekarang adalah adminLevel, di user maupun
//   di top-level, supaya AppNav bisa membaca dari keduanya.
// - isAdmin TIDAK lagi dikembalikan dari sini. AppNav yang baru
//   mengecek adminLevel !== null untuk menampilkan tombol Admin.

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
      },
      counterId: session.counterId,
      adminLevel: session.adminLevel ?? null,
    });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
