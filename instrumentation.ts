/**
 * Next.js instrumentation hook.
 *
 * Berjalan sekali saat server Node.js dinyalakan (bukan saat build). Dipakai untuk:
 *  - Menyalakan sesi WhatsApp (Baileys) secara otomatis agar siap sebelum
 *    pengingat penugasan dikirim.
 *  - Mengaktifkan scheduler pengingat penugasan loket.
 *
 * Import hal-hal server-only (prisma/baileys) dilakukan secara dinamis di dalam
 * `register()` agar tidak ikut ter-bundle ke runtime Edge.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }

  try {
    const { getReminderConfig, startAssignmentReminderScheduler } =
      await import("@/lib/assignment-reminder");

    const reminderConfig = await getReminderConfig();
    const shouldAutoStart =
      reminderConfig.enabled || process.env.WHATSAPP_AUTO_START === "1";

    if (shouldAutoStart) {
      const { getWhatsAppManager } = await import("@/lib/whatsapp");
      await getWhatsAppManager()
        .ensureStarted()
        .catch((error) => {
          console.error("[instrumentation] Gagal memulai sesi WhatsApp", error);
        });
    }

    // Selalu jalankan scheduler: status aktif dibaca dari file konfigurasi
    // setiap tick, jadi pengingat bisa dinyalakan dari UI tanpa restart.
    startAssignmentReminderScheduler();
  } catch (error) {
    console.error("[instrumentation] Gagal menginisialisasi fitur WhatsApp", error);
  }
}
