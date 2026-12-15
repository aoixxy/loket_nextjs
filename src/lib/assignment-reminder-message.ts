import { DateTime } from "luxon";

/**
 * Helper murni (tanpa dependensi server/DB) untuk pengingat penugasan loket.
 * Dipisah agar mudah diuji dan dipakai ulang.
 */

export type ReminderShift = "PAGI" | "SIANG";

export const REMINDER_SHIFTS: ReminderShift[] = ["PAGI", "SIANG"];

export const shiftLabel = (shift: ReminderShift) =>
  shift === "PAGI" ? "Pagi" : "Siang";

/**
 * Menentukan JID grup tujuan. Menerima JID lengkap (`...@g.us`) atau id grup
 * mentah (`1234-5678`) yang otomatis ditambahi suffix `@g.us`.
 */
export function resolveAssignmentGroupTarget(
  raw: string | null | undefined,
): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  if (value.includes("@")) {
    return value;
  }
  if (value.includes("-")) {
    return `${value}@g.us`;
  }
  return null;
}

/** Menghitung waktu mulai shift berikutnya (bisa besok bila hari ini sudah lewat). */
export function nextShiftStart(now: DateTime, startTime: string): DateTime {
  const [hour, minute] = startTime.split(":").map(Number);
  const start = now.set({
    hour: Number.isInteger(hour) ? hour : 0,
    minute: Number.isInteger(minute) ? minute : 0,
    second: 0,
    millisecond: 0,
  });
  return start <= now ? start.plus({ days: 1 }) : start;
}

export type ReminderOfficer = { nama: string; loket?: string | null };

export type AssignmentReminderMessageInput = {
  shift: ReminderShift;
  date: DateTime;
  startTime?: string | null;
  endTime?: string | null;
  leadMinutes: number;
  publicOfficers: ReminderOfficer[];
  dataOfficers: ReminderOfficer[];
};

/** Menyusun teks pengingat penugasan yang dikirim ke grup. */
export function formatAssignmentReminderMessage(
  input: AssignmentReminderMessageInput,
): string {
  const dateLabel = input.date
    .setZone("Asia/Jakarta")
    .setLocale("id-ID")
    .toFormat("cccc, d LLLL yyyy");

  const timeRange =
    input.startTime && input.endTime
      ? ` (${input.startTime}–${input.endTime} WIB)`
      : input.startTime
        ? ` (${input.startTime} WIB)`
        : "";

  const lines: string[] = [
    "*INFO PENUGASAN LOKET*",
    "Lokasi   : BPS Provinsi Jambi",
    `Tanggal : ${dateLabel}`,
    `Shift     : *${shiftLabel(input.shift)}*${timeRange}`,
    "",
  ];

  if (input.publicOfficers.length) {
    lines.push("👥 *Petugas Layanan Publik*");
    input.publicOfficers.forEach((officer, index) => {
      const loket = officer.loket ? ` — ${officer.loket}` : "";
      lines.push(`${index + 1}. ${officer.nama}${loket}`);
    });
    lines.push("");
  }

  if (input.dataOfficers.length) {
    lines.push("📊 *Petugas Permintaan Data*");
    input.dataOfficers.forEach((officer, index) => {
      lines.push(`${index + 1}. ${officer.nama}`);
    });
    lines.push("");
  }

  lines.push(
    `⏰ Pengingat: shift dimulai ${input.leadMinutes} menit lagi. Mohon bersiap di loket masing-masing. Terima kasih 🙏`,
  );

  return lines.join("\n");
}
