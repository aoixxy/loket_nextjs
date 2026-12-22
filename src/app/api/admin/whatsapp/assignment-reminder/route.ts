import { NextResponse } from "next/server";
import { DateTime } from "luxon";
import { getWhatsAppManager } from "@/lib/whatsapp";
import {
  buildAssignmentReminder,
  getEnvAssignmentGroupTarget,
  getReminderConfig,
  getSelectedReminderGroups,
  saveReminderConfig,
  saveSelectedReminderGroups,
  sendAssignmentReminder,
  type ReminderGroup,
  type ReminderShift,
} from "@/lib/assignment-reminder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SHIFTS: ReminderShift[] = ["PAGI", "SIANG"];

const isShift = (value: unknown): value is ReminderShift =>
  typeof value === "string" && SHIFTS.includes(value as ReminderShift);

/** GET: konfigurasi + grup tujuan terpilih + grup yang diikuti bot. */
export async function GET() {
  const manager = getWhatsAppManager();
  const status = manager.getStatus();

  const [config, selectedGroups] = await Promise.all([
    getReminderConfig(),
    getSelectedReminderGroups().catch(() => []),
  ]);

  let availableGroups: { id: string; name: string }[] = [];
  let groupsError: string | null = null;
  if (status.status === "connected") {
    try {
      availableGroups = await manager.listGroups();
    } catch (error) {
      groupsError = error instanceof Error ? error.message : String(error);
    }
  }

  return NextResponse.json({
    enabled: config.enabled,
    leadMinutes: config.leadMinutes,
    status: status.status,
    envGroup: getEnvAssignmentGroupTarget(),
    selectedGroups,
    availableGroups,
    groupsError,
  });
}

/** PUT: menyimpan konfigurasi pengingat (aktif, lead time) dan/atau grup tujuan. */
export async function PUT(request: Request) {
  const body = await request.json().catch(() => ({}));

  const hasGroups = Array.isArray(body?.groups);
  const hasEnabled = typeof body?.enabled === "boolean";
  const hasLeadMinutes = body?.leadMinutes !== undefined;

  let leadMinutes: number | undefined;
  if (hasLeadMinutes) {
    const parsed = Number(body.leadMinutes);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 1_440) {
      return NextResponse.json(
        { error: "Lead time harus antara 1 dan 1440 menit." },
        { status: 400 },
      );
    }
    leadMinutes = Math.floor(parsed);
  }

  const groups: ReminderGroup[] = [];
  if (hasGroups) {
    for (const item of body.groups) {
      const jid = typeof item?.jid === "string" ? item.jid.trim() : "";
      if (!jid || !jid.includes("@")) {
        continue;
      }
      const name =
        typeof item?.name === "string" && item.name.trim() ? item.name.trim() : null;
      groups.push({ jid, name });
    }
  }

  try {
    let savedGroups: ReminderGroup[] | undefined;
    if (hasGroups) {
      savedGroups = await saveSelectedReminderGroups(groups);
    }
    if (hasEnabled || hasLeadMinutes) {
      await saveReminderConfig({
        ...(hasEnabled ? { enabled: body.enabled } : {}),
        ...(leadMinutes !== undefined ? { leadMinutes } : {}),
      });
    }
    const [config, selectedGroups] = await Promise.all([
      getReminderConfig(),
      getSelectedReminderGroups(),
    ]);
    return NextResponse.json({
      groups: savedGroups ?? selectedGroups,
      enabled: config.enabled,
      leadMinutes: config.leadMinutes,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan konfigurasi pengingat.",
      },
      { status: 500 },
    );
  }
}

/** POST: pratinjau / kirim pengingat untuk shift tertentu. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const shift = isShift(body?.shift) ? body.shift : "PAGI";
  const dateString = typeof body?.date === "string" ? body.date : "";
  const preview = body?.preview === true;

  const day = dateString
    ? DateTime.fromISO(dateString, { zone: "Asia/Jakarta" })
    : DateTime.now().setZone("Asia/Jakarta");
  if (!day.isValid) {
    return NextResponse.json({ error: "Tanggal tidak valid." }, { status: 400 });
  }
  const dayStart = day.startOf("day");

  if (preview) {
    try {
      const reminder = await buildAssignmentReminder(shift, dayStart);
      if (!reminder) {
        return NextResponse.json(
          { error: `Tidak ada penugasan untuk shift ${shift} pada tanggal tersebut.` },
          { status: 404 },
        );
      }
      return NextResponse.json(reminder);
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Gagal menyusun pratinjau pengingat.",
        },
        { status: 500 },
      );
    }
  }

  try {
    const result = await sendAssignmentReminder(shift, dayStart);
    if (!result.sent) {
      const messages: Record<string, string> = {
        "group-not-configured":
          'Belum ada grup tujuan. Atur dulu lewat tombol "Atur Grup".',
        "no-assignments": `Tidak ada penugasan untuk shift ${shift} pada tanggal tersebut.`,
      };
      return NextResponse.json(
        { error: messages[result.reason ?? ""] ?? "Gagal mengirim pengingat." },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal mengirim pengingat." },
      { status: 400 },
    );
  }
}
