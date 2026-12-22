import { DateTime } from "luxon";
import fs from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { getNowInAppTimezone, getShiftSettings } from "@/lib/time";
import { getWhatsAppManager, sendWhatsAppText } from "@/lib/whatsapp";
import {
  REMINDER_SHIFTS,
  formatAssignmentReminderMessage,
  nextShiftStart,
  resolveAssignmentGroupTarget,
  type ReminderOfficer,
  type ReminderShift,
} from "@/lib/assignment-reminder-message";

/**
 * Pengingat penugasan loket.
 *
 * Mengirim info petugas yang akan bertugas ke sebuah GRUP WhatsApp beberapa
 * menit sebelum shift dimulai (default 30 menit). Pengaktifan, lead time, dan
 * grup tujuan diatur dari halaman /whatsapp dan disimpan di file JSON lokal
 * (tanpa tabel DB). Env hanya dipakai sebagai fallback instalasi lama:
 *   WHATSAPP_ASSIGNMENT_REMINDER="1"
 *   WHATSAPP_ASSIGNMENT_GROUP="<id-grup>@g.us"
 *   WHATSAPP_ASSIGNMENT_REMINDER_MINUTES="30"   (opsional)
 *   WHATSAPP_ASSIGNMENT_REMINDER_POLL_MS="60000" (opsional)
 */

export type { ReminderShift } from "@/lib/assignment-reminder-message";
export const ASSIGNMENT_REMINDER_SHIFTS = REMINDER_SHIFTS;

const APP_TIMEZONE = "Asia/Jakarta";

const parsePositiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const MAX_LEAD_MINUTES = 1_440;

const clampLeadMinutes = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.min(MAX_LEAD_MINUTES, Math.max(1, Math.floor(parsed)));
};

/** Berapa menit sebelum shift pengingat dikirim (fallback env). Default 30. */
export const getReminderLeadMinutes = () =>
  clampLeadMinutes(process.env.WHATSAPP_ASSIGNMENT_REMINDER_MINUTES, 30);

/** Interval pengecekan scheduler. Minimum 30 detik, default 60 detik. */
export const getReminderPollMs = () =>
  Math.max(
    30_000,
    parsePositiveInt(process.env.WHATSAPP_ASSIGNMENT_REMINDER_POLL_MS, 60_000),
  );

/** Status aktif pengingat (fallback env). */
export const isAssignmentReminderEnabled = () =>
  process.env.WHATSAPP_ASSIGNMENT_REMINDER === "1";

export type ReminderConfig = {
  enabled: boolean;
  leadMinutes: number;
};

/**
 * Konfigurasi pengingat (aktif/nonaktif + lead time) disimpan di file JSON
 * lokal agar bisa diatur dari UI tanpa mengubah skema database:
 *   .whatsapp-reminder-config.json  (default)
 *   WHATSAPP_REMINDER_CONFIG_FILE="<path>" (opsional)
 * Bila file belum ada, nilai env dipakai sebagai fallback.
 */
const getConfigFilePath = () =>
  path.resolve(
    process.cwd(),
    process.env.WHATSAPP_REMINDER_CONFIG_FILE ?? ".whatsapp-reminder-config.json",
  );

async function loadReminderConfigFromFile(): Promise<Partial<ReminderConfig>> {
  try {
    const raw = await fs.readFile(getConfigFilePath(), "utf8");
    const parsed = JSON.parse(raw) as { enabled?: unknown; leadMinutes?: unknown };
    const config: Partial<ReminderConfig> = {};
    if (typeof parsed?.enabled === "boolean") {
      config.enabled = parsed.enabled;
    }
    if (typeof parsed?.leadMinutes === "number" && Number.isFinite(parsed.leadMinutes)) {
      config.leadMinutes = clampLeadMinutes(parsed.leadMinutes, 30);
    }
    return config;
  } catch {
    // File belum ada / rusak: pakai fallback env.
    return {};
  }
}

/** Konfigurasi pengingat aktif (file JSON, fallback env). */
export async function getReminderConfig(): Promise<ReminderConfig> {
  const fileConfig = await loadReminderConfigFromFile();
  return {
    enabled:
      typeof fileConfig.enabled === "boolean"
        ? fileConfig.enabled
        : isAssignmentReminderEnabled(),
    leadMinutes:
      typeof fileConfig.leadMinutes === "number"
        ? fileConfig.leadMinutes
        : getReminderLeadMinutes(),
  };
}

/** Menyimpan sebagian/seluruh konfigurasi pengingat ke file JSON. */
export async function saveReminderConfig(
  patch: Partial<ReminderConfig>,
): Promise<ReminderConfig> {
  const current = await getReminderConfig();
  const next: ReminderConfig = {
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
    leadMinutes:
      patch.leadMinutes !== undefined
        ? clampLeadMinutes(patch.leadMinutes, current.leadMinutes)
        : current.leadMinutes,
  };
  await fs.writeFile(
    getConfigFilePath(),
    JSON.stringify(next, null, 2),
    "utf8",
  );
  return next;
}

/** Grup tujuan dari env (fallback bila belum diatur lewat web). */
export const getEnvAssignmentGroupTarget = () =>
  resolveAssignmentGroupTarget(process.env.WHATSAPP_ASSIGNMENT_GROUP);

export type ReminderGroup = { jid: string; name: string | null };

/**
 * Grup tujuan pengingat disimpan di file JSON lokal (bukan tabel DB) agar
 * perubahan konfigurasi tidak menyentuh skema database:
 *   .whatsapp-reminder-groups.json  (default)
 *   WHATSAPP_REMINDER_GROUPS_FILE="<path>"  (opsional)
 * Bila file belum ada / kosong, fallback ke env WHATSAPP_ASSIGNMENT_GROUP
 * agar instalasi lama tetap jalan.
 */
const getGroupsFilePath = () =>
  path.resolve(
    process.cwd(),
    process.env.WHATSAPP_REMINDER_GROUPS_FILE ?? ".whatsapp-reminder-groups.json",
  );

async function loadReminderGroupsFromFile(): Promise<{
  found: boolean;
  groups: ReminderGroup[];
}> {
  try {
    const raw = await fs.readFile(getGroupsFilePath(), "utf8");
    const parsed = JSON.parse(raw) as { groups?: unknown };
    if (!Array.isArray(parsed?.groups)) {
      return { found: true, groups: [] };
    }
    const groups = parsed.groups
      .filter(
        (item): item is { jid: string; name?: string | null } =>
          typeof item?.jid === "string" && item.jid.trim().includes("@"),
      )
      .map((item) => ({
        jid: item.jid.trim(),
        name:
          typeof item.name === "string" && item.name.trim() ? item.name.trim() : null,
      }));
    return { found: true, groups };
  } catch {
    // File belum ada / rusak: pakai fallback env.
    return { found: false, groups: [] };
  }
}

/** Grup tujuan pengingat yang sedang aktif. */
export async function getSelectedReminderGroups(): Promise<ReminderGroup[]> {
  const { found, groups } = await loadReminderGroupsFromFile();
  if (found) {
    return groups;
  }
  const envJid = getEnvAssignmentGroupTarget();
  return envJid ? [{ jid: envJid, name: null }] : [];
}

/** Mengganti seluruh daftar grup tujuan dengan daftar baru. */
export async function saveSelectedReminderGroups(groups: ReminderGroup[]) {
  const unique = new Map<string, ReminderGroup>();
  for (const group of groups) {
    if (group?.jid) {
      unique.set(group.jid, { jid: group.jid, name: group.name ?? null });
    }
  }
  const rows = [...unique.values()];

  await fs.writeFile(
    getGroupsFilePath(),
    JSON.stringify({ groups: rows }, null, 2),
    "utf8",
  );

  return rows;
}

export type AssignmentReminderPreview = {
  shift: ReminderShift;
  date: string;
  message: string;
  count: number;
  publicCount: number;
  dataCount: number;
};

/** Menyusun pesan pengingat penugasan untuk sebuah shift pada tanggal tertentu. */
export async function buildAssignmentReminder(
  shift: ReminderShift,
  dayStart: DateTime,
): Promise<AssignmentReminderPreview | null> {
  const settings = await getShiftSettings();
  const setting = settings.find((item) => item.shift === shift);
  const config = await getReminderConfig();

  const assignments = await prisma.assignment.findMany({
    where: {
      shift,
      date: {
        gte: dayStart.startOf("day").toJSDate(),
        lte: dayStart.endOf("day").toJSDate(),
      },
    },
    include: {
      user: { select: { nama: true } },
      counter: { select: { name: true } },
    },
    orderBy: [{ role: "asc" }, { user: { nama: "asc" } }],
  });

  if (!assignments.length) {
    return null;
  }

  const publicOfficers: ReminderOfficer[] = assignments
    .filter((item) => item.role === "LAYANAN_PUBLIK")
    .map((item) => ({ nama: item.user.nama, loket: item.counter?.name ?? null }));
  const dataOfficers: ReminderOfficer[] = assignments
    .filter((item) => item.role === "PERMINTAAN_DATA")
    .map((item) => ({ nama: item.user.nama }));

  const message = formatAssignmentReminderMessage({
    shift,
    date: dayStart.setZone(APP_TIMEZONE),
    startTime: setting?.startTime ?? null,
    endTime: setting?.endTime ?? null,
    leadMinutes: config.leadMinutes,
    publicOfficers,
    dataOfficers,
  });

  return {
    shift,
    date: dayStart.toFormat("yyyy-MM-dd"),
    message,
    count: assignments.length,
    publicCount: publicOfficers.length,
    dataCount: dataOfficers.length,
  };
}

export type SendAssignmentReminderResult = {
  sent: boolean;
  reason?: "group-not-configured" | "no-assignments";
  count: number;
  targets: string[];
  message: string | null;
};

/** Membangun lalu mengirim pengingat penugasan ke seluruh grup tujuan. */
export async function sendAssignmentReminder(
  shift: ReminderShift,
  dayStart: DateTime,
): Promise<SendAssignmentReminderResult> {
  const targets = await getSelectedReminderGroups();
  if (!targets.length) {
    return { sent: false, reason: "group-not-configured", count: 0, targets: [], message: null };
  }

  const reminder = await buildAssignmentReminder(shift, dayStart);
  if (!reminder) {
    return {
      sent: false,
      reason: "no-assignments",
      count: 0,
      targets: targets.map((target) => target.jid),
      message: null,
    };
  }

  const manager = getWhatsAppManager();
  await manager.waitUntilConnected();
  for (const target of targets) {
    await sendWhatsAppText(target.jid, reminder.message);
  }

  return {
    sent: true,
    count: reminder.count,
    targets: targets.map((target) => target.jid),
    message: reminder.message,
  };
}

const getStateFilePath = () =>
  path.resolve(
    process.cwd(),
    process.env.WHATSAPP_REMINDER_STATE_FILE ?? ".whatsapp-reminder-state.json",
  );

async function loadSentKeys(): Promise<Set<string>> {
  try {
    const raw = await fs.readFile(getStateFilePath(), "utf8");
    const parsed = JSON.parse(raw) as { sent?: unknown };
    if (Array.isArray(parsed?.sent)) {
      return new Set(
        parsed.sent.filter((key): key is string => typeof key === "string"),
      );
    }
  } catch {
    // File belum ada / rusak: mulai dari kosong.
  }
  return new Set();
}

async function saveSentKeys(keys: Set<string>) {
  const cutoff = getNowInAppTimezone().minus({ days: 7 }).toFormat("yyyy-MM-dd");
  const kept = [...keys].filter((key) => key.slice(0, 10) >= cutoff);
  await fs.writeFile(getStateFilePath(), JSON.stringify({ sent: kept }, null, 2), "utf8");
}

/**
 * Satu kali pengecekan: mengirim pengingat untuk shift yang mulai dalam
 * `getReminderLeadMinutes()` menit ke depan. Setiap shift hanya dikirim sekali
 * per hari (dilacak lewat file state agar tidak terkirim ganda saat restart).
 */
export async function runAssignmentReminderCheck() {
  const config = await getReminderConfig();
  if (!config.enabled) {
    return { checked: 0, sent: 0 };
  }

  const now = getNowInAppTimezone();
  const settings = await getShiftSettings();
  const lead = config.leadMinutes;
  const sent = await loadSentKeys();
  let sentCount = 0;
  let stateDirty = false;

  for (const setting of settings) {
    const start = nextShiftStart(now, setting.startTime);
    const minutesUntil = start.diff(now, "minutes").minutes;
    if (minutesUntil > lead) {
      continue;
    }

    const key = `${start.toFormat("yyyy-MM-dd")}-${setting.shift}`;
    if (sent.has(key)) {
      continue;
    }

    try {
      const result = await sendAssignmentReminder(setting.shift as ReminderShift, start);
      if (result.sent) {
        sent.add(key);
        sentCount += 1;
        stateDirty = true;
      } else if (result.reason === "no-assignments") {
        // Tidak ada petugas pada shift ini: tandai agar tidak dicek berulang.
        sent.add(key);
        stateDirty = true;
      }
    } catch (error) {
      console.error(
        `[assignment-reminder] Gagal mengirim pengingat shift ${setting.shift}`,
        error,
      );
    }
  }

  if (stateDirty) {
    await saveSentKeys(sent).catch((error) =>
      console.error("[assignment-reminder] Gagal menyimpan state pengingat", error),
    );
  }

  return { checked: settings.length, sent: sentCount };
}

const globalForReminder = globalThis as typeof globalThis & {
  assignmentReminderScheduler?: { startedAt: string };
};

/**
 * Mengaktifkan scheduler pengingat (idempoten, hanya sekali per proses).
 * Scheduler selalu berjalan dan membaca konfigurasi aktif dari file JSON tiap
 * tick, sehingga pengingat bisa diaktifkan/nonaktifkan dari UI tanpa restart.
 */
export function startAssignmentReminderScheduler() {
  if (globalForReminder.assignmentReminderScheduler) {
    return;
  }

  const pollMs = getReminderPollMs();
  globalForReminder.assignmentReminderScheduler = {
    startedAt: new Date().toISOString(),
  };

  const tick = () => {
    void runAssignmentReminderCheck().catch((error) => {
      console.error("[assignment-reminder] Pemeriksaan gagal", error);
    });
  };

  // Beri jeda agar socket WhatsApp sempat terhubung saat server baru menyala.
  const initialTimer = setTimeout(tick, 10_000);
  const intervalTimer = setInterval(tick, pollMs);
  initialTimer.unref?.();
  intervalTimer.unref?.();

  console.log(
    `[assignment-reminder] Scheduler aktif (interval ${pollMs} ms, konfigurasi dibaca dari file).`,
  );
}
