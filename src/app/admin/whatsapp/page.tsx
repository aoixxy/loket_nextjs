"use client";

import { useEffect, useMemo, useState } from "react";

type WhatsAppStatus = {
  status: "idle" | "connecting" | "qr" | "connected" | "disconnected";
  qrDataUrl: string | null;
  phone: string | null;
  lastError: string | null;
  updatedAt: string;
  messages: {
    id: string;
    from: string;
    name: string;
    text: string;
    timestamp: string;
    direction: "in" | "out";
    kind: "text" | "image";
    mediaUrl: string | null;
    mimeType: string | null;
    fileName: string | null;
  }[];
};

type ReminderGroup = { jid: string; name: string | null };

type ReminderInfo = {
  enabled: boolean;
  leadMinutes: number;
  status: WhatsAppStatus["status"];
  envGroup: string | null;
  selectedGroups: ReminderGroup[];
  availableGroups: { id: string; name: string }[];
  groupsError: string | null;
};

/** Menambah suffix @g.us bila JID grup diisi tanpa suffix. */
function normalizeGroupJid(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.includes("@")) return trimmed;
  if (trimmed.includes("-")) return `${trimmed}@g.us`;
  return trimmed;
}

const statusLabels: Record<WhatsAppStatus["status"], string> = {
  idle: "Belum login",
  connecting: "Menghubungkan",
  qr: "Menunggu scan QR",
  connected: "Terhubung",
  disconnected: "Terputus",
};

function displayChatTarget(value: string) {
  return value.replace("@s.whatsapp.net", "");
}

export default function WhatsAppAdminPage() {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [sendState, setSendState] = useState<string | null>(null);
  const [reminderInfo, setReminderInfo] = useState<ReminderInfo | null>(null);
  const [reminderState, setReminderState] = useState<string | null>(null);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderLead, setReminderLead] = useState("30");
  const [reminderSaving, setReminderSaving] = useState(false);
  const [reminderConfigState, setReminderConfigState] = useState<string | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false);

  // Modal "Atur Grup"
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupSearch, setGroupSearch] = useState("");
  const [groupSelection, setGroupSelection] = useState<string[]>([]);
  const [manualJid, setManualJid] = useState("");
  const [groupSaving, setGroupSaving] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  const loadStatus = async () => {
    const response = await fetch("/api/admin/whatsapp/status", {
      cache: "no-store",
    });
    if (!response.ok) {
      setLoading(false);
      return;
    }
    const data = await response.json();
    setStatus(data);
    setLoading(false);
  };

  const loadReminderInfo = async () => {
    const response = await fetch("/api/admin/whatsapp/assignment-reminder", {
      cache: "no-store",
    });
    if (!response.ok) return;
    const data = await response.json();
    setReminderInfo(data);
    setReminderEnabled(Boolean(data.enabled));
    setReminderLead(String(data.leadMinutes ?? 30));
  };

  const saveReminderSettings = async () => {
    setReminderConfigState(null);
    const lead = Number(reminderLead);
    if (!Number.isInteger(lead) || lead < 1 || lead > 1440) {
      setReminderConfigState("Lead time harus antara 1 dan 1440 menit.");
      return;
    }
    setReminderSaving(true);
    const response = await fetch("/api/admin/whatsapp/assignment-reminder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: reminderEnabled, leadMinutes: lead }),
    });
    setReminderSaving(false);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setReminderConfigState(data.error ?? "Gagal menyimpan pengaturan pengingat.");
      return;
    }
    const nextEnabled = Boolean(data.enabled ?? reminderEnabled);
    const nextLead = Number(data.leadMinutes ?? lead);
    setReminderEnabled(nextEnabled);
    setReminderLead(String(nextLead));
    setReminderInfo((prev) =>
      prev ? { ...prev, enabled: nextEnabled, leadMinutes: nextLead } : prev,
    );
    setReminderConfigState("Pengaturan pengingat tersimpan.");
  };

  useEffect(() => {
    const initialLoad = setTimeout(() => void loadStatus(), 0);
    const timer = setInterval(() => void loadStatus(), 2500);
    const reminderInitial = setTimeout(() => void loadReminderInfo(), 0);
    return () => {
      clearTimeout(initialLoad);
      clearInterval(timer);
      clearTimeout(reminderInitial);
    };
  }, []);

  const runReminder = async (shift: "PAGI" | "SIANG", mode: "preview" | "send") => {
    setReminderState(null);
    setReminderBusy(true);
    const response = await fetch("/api/admin/whatsapp/assignment-reminder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shift, preview: mode === "preview" }),
    });
    setReminderBusy(false);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setReminderState(data.error ?? "Gagal memproses pengingat.");
      return;
    }
    if (mode === "preview") {
      setReminderState(`Pratinjau shift ${shift} (${data.count} petugas):\n\n${data.message}`);
    } else {
      const targets = Array.isArray(data.targets) ? data.targets.join(", ") : "";
      setReminderState(
        `Pengingat shift ${shift} terkirim ke ${data.targets?.length ?? 0} grup (${data.count} petugas).\n${targets}`,
      );
    }
  };

  const openGroupModal = () => {
    setGroupSelection((reminderInfo?.selectedGroups ?? []).map((g) => g.jid));
    setGroupSearch("");
    setManualJid("");
    setGroupError(null);
    setGroupModalOpen(true);
  };

  const toggleGroupSelection = (jid: string) => {
    setGroupSelection((prev) =>
      prev.includes(jid) ? prev.filter((item) => item !== jid) : [...prev, jid],
    );
  };

  const addManualGroup = () => {
    const jid = normalizeGroupJid(manualJid);
    if (!jid) {
      setGroupError("Masukkan JID grup.");
      return;
    }
    if (!jid.includes("@")) {
      setGroupError("JID grup tidak valid.");
      return;
    }
    setGroupSelection((prev) => (prev.includes(jid) ? prev : [...prev, jid]));
    setManualJid("");
    setGroupError(null);
  };

  const saveGroups = async () => {
    setGroupSaving(true);
    setGroupError(null);
    const nameFor = (jid: string) =>
      reminderInfo?.availableGroups.find((g) => g.id === jid)?.name ?? null;
    const response = await fetch("/api/admin/whatsapp/assignment-reminder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groups: groupSelection.map((jid) => ({ jid, name: nameFor(jid) })),
      }),
    });
    setGroupSaving(false);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setGroupError(data.error ?? "Gagal menyimpan grup.");
      return;
    }
    await loadReminderInfo();
    setGroupModalOpen(false);
  };

  const groupOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const group of reminderInfo?.availableGroups ?? []) {
      map.set(group.id, group);
    }
    for (const group of reminderInfo?.selectedGroups ?? []) {
      if (!map.has(group.jid)) {
        map.set(group.jid, { id: group.jid, name: group.name ?? group.jid });
      }
    }
    return [...map.values()];
  }, [reminderInfo]);

  const filteredGroupOptions = useMemo(() => {
    const needle = groupSearch.trim().toLowerCase();
    if (!needle) return groupOptions;
    return groupOptions.filter(
      (group) =>
        group.name.toLowerCase().includes(needle) ||
        group.id.toLowerCase().includes(needle),
    );
  }, [groupOptions, groupSearch]);

  const badgeClass = useMemo(() => {
    if (!status) return "bg-zinc-100 text-zinc-600";
    if (status.status === "connected") return "bg-emerald-50 text-emerald-700";
    if (status.status === "qr" || status.status === "connecting") {
      return "bg-amber-50 text-amber-700";
    }
    return "bg-rose-50 text-rose-700";
  }, [status]);

  const handleSend = async () => {
    setSendState(null);
    const hasImage = Boolean(imageFile);
    const body = hasImage ? new FormData() : null;
    if (body) {
      body.append("phone", phone);
      body.append("message", message);
      body.append("image", imageFile as File);
    }
    const response = await fetch("/api/admin/whatsapp/send", {
      method: "POST",
      headers: hasImage ? undefined : { "Content-Type": "application/json" },
      body: hasImage ? body : JSON.stringify({ phone, message }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setSendState(data.error ?? "Gagal mengirim pesan.");
      return;
    }
    setSendState("Pesan terkirim.");
    setMessage("");
    setImageFile(null);
  };

  const handleLogout = async (clearSession: boolean) => {
    await fetch("/api/admin/whatsapp/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearSession }),
    });
    await loadStatus();
  };

  const handleRestart = async () => {
    setLoading(true);
    await handleLogout(true);
  };

  return (
    <main className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="rounded-2xl border border-white/70 bg-white/90 p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-zinc-400">
              Pengaturan WhatsApp
            </p>
            <h1 className="mt-2 text-2xl font-bold text-zinc-950">
              Login perangkat tertaut
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
              Scan QR ini dari WhatsApp di HP pengelola melalui menu Perangkat
              Tertaut. Sesi tersimpan di server selama folder auth tidak
              dihapus dan akun tidak di-logout dari HP.
            </p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${badgeClass}`}>
            {status ? statusLabels[status.status] : "Memuat"}
          </span>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-[320px_minmax(0,1fr)]">
          <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
            {loading ? (
              <p className="text-sm font-semibold text-zinc-400">Memuat QR...</p>
            ) : status?.qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={status.qrDataUrl}
                alt="QR login WhatsApp"
                className="h-[280px] w-[280px] rounded-xl bg-white"
              />
            ) : status?.status === "connected" ? (
              <div className="text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-lg font-black text-emerald-700">
                  WA
                </div>
                <p className="mt-4 text-sm font-bold text-zinc-900">
                  WhatsApp terhubung
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Nomor: {status.phone ?? "-"}
                </p>
              </div>
            ) : status?.status === "connecting" ? (
              <div className="text-center">
                <p className="text-sm font-semibold text-amber-700">
                  WhatsApp sedang menghubungkan sesi.
                </p>
                <p className="mt-1 text-xs text-amber-600">
                  QR belum muncul. Jika tetap di tahap ini, reset sesi lalu
                  buka halaman ini lagi.
                </p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-sm font-semibold text-zinc-600">
                  QR belum tersedia.
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Tunggu beberapa detik atau muat ulang halaman.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-zinc-400">
                Status koneksi
              </p>
              <dl className="mt-4 grid gap-3 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Status</dt>
                  <dd className="font-semibold text-zinc-900">
                    {status ? statusLabels[status.status] : "-"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Nomor login</dt>
                  <dd className="font-mono text-xs font-semibold text-zinc-900">
                    {status?.phone ?? "-"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Update</dt>
                  <dd className="text-xs text-zinc-500">
                    {status?.updatedAt
                      ? new Date(status.updatedAt).toLocaleString("id-ID")
                      : "-"}
                  </dd>
                </div>
              </dl>
              {status?.lastError ? (
                <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {status.lastError}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void loadStatus()}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 shadow-sm hover:border-zinc-300"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={() => void handleLogout(false)}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 shadow-sm hover:border-zinc-300"
              >
                Logout
              </button>
              <button
                type="button"
                onClick={() => void handleLogout(true)}
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 shadow-sm hover:bg-rose-100"
              >
                Hapus Sesi
              </button>
              <button
                type="button"
                onClick={() => void handleRestart()}
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 shadow-sm hover:bg-amber-100"
              >
                Restart Sesi
              </button>
            </div>
          </div>
        </div>
      </section>

      <aside className="flex flex-col gap-6">
        <section className="rounded-2xl border border-white/70 bg-white/90 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-zinc-950">Uji kirim pesan</h2>
          <div className="mt-4 flex flex-col gap-3">
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="08xxxxxxxxxx"
              className="h-11 rounded-xl border border-zinc-200 px-3 text-sm outline-none focus:border-blue-400"
            />
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={imageFile ? "Tambahkan caption..." : "Tulis pesan..."}
              rows={4}
              className="rounded-xl border border-zinc-200 px-3 py-3 text-sm outline-none focus:border-blue-400"
            />
            {imageFile ? (
              <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-600">
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate font-semibold">{imageFile.name}</p>
                  <button
                    type="button"
                    onClick={() => setImageFile(null)}
                    className="text-zinc-400 hover:text-zinc-700"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ) : null}
            <label className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 text-xs font-bold text-zinc-600 shadow-sm hover:border-zinc-300">
              <input
                type="file"
                accept="image/*"
                onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
                className="hidden"
              />
              Gambar
            </label>
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={status?.status !== "connected" || (!message.trim() && !imageFile)}
              className="h-11 rounded-xl bg-zinc-950 px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-zinc-300"
            >
              Kirim
            </button>
            {sendState ? (
              <p className="rounded-xl bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-600">
                {sendState}
              </p>
            ) : null}
          </div>
        </section>

        <section className="rounded-2xl border border-white/70 bg-white/90 p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => setReminderOpen((prev) => !prev)}
              aria-expanded={reminderOpen}
              className="min-w-0 flex-1 text-left"
            >
              <h2 className="text-sm font-bold text-zinc-950">Pengingat penugasan loket</h2>
              <p className="mt-1 text-xs leading-5 text-zinc-500">
                Info petugas dikirim otomatis ke grup {reminderInfo?.leadMinutes ?? 30} menit
                sebelum shift dimulai.
              </p>
            </button>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  reminderEnabled
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-zinc-100 text-zinc-500"
                }`}
              >
                {reminderEnabled ? "Aktif" : "Nonaktif"}
              </span>
              <button
                type="button"
                onClick={() => setReminderOpen((prev) => !prev)}
                aria-expanded={reminderOpen}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-bold text-zinc-700 hover:border-zinc-300"
              >
                {reminderOpen ? "Tutup ▲" : "Atur ▼"}
              </button>
            </div>
          </div>

          {reminderOpen ? (
            <>

          <div className="mt-3 flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-xs font-semibold text-zinc-700">
                Aktifkan pengingat otomatis
              </span>
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(event) => setReminderEnabled(event.target.checked)}
                className="h-4 w-4 accent-zinc-900"
              />
            </label>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-[0.15em] text-zinc-400">
                Kirim sebelum shift (menit)
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={reminderLead}
                  onChange={(event) => setReminderLead(event.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none focus:border-blue-400"
                />
                <button
                  type="button"
                  onClick={() => void saveReminderSettings()}
                  disabled={reminderSaving}
                  className="h-10 shrink-0 rounded-xl bg-zinc-950 px-4 text-xs font-bold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-300"
                >
                  {reminderSaving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-5 text-zinc-400">
                Contoh: 30 berarti pengingat dikirim 30 menit sebelum shift
                dimulai.
              </p>
              {reminderConfigState ? (
                <p className="mt-2 rounded-lg bg-white px-3 py-2 text-[11px] font-semibold text-zinc-600">
                  {reminderConfigState}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-zinc-400">
                Grup tujuan
              </p>
              <button
                type="button"
                onClick={openGroupModal}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[11px] font-bold text-zinc-700 shadow-sm transition hover:border-zinc-300"
              >
                Atur Grup
              </button>
            </div>
            {reminderInfo?.selectedGroups?.length ? (
              <ul className="mt-2 flex flex-col gap-1">
                {reminderInfo.selectedGroups.map((group) => (
                  <li
                    key={group.jid}
                    className="truncate text-[11px] font-semibold text-zinc-700"
                  >
                    {group.name || group.jid}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[11px] text-zinc-400">
                Belum ada grup tujuan. Klik &quot;Atur Grup&quot;.
              </p>
            )}
          </div>

          <div className="mt-3 grid gap-2">
            {(["PAGI", "SIANG"] as const).map((shift) => (
              <div
                key={shift}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2"
              >
                <span className="text-xs font-bold text-zinc-700">
                  Shift {shift === "PAGI" ? "Pagi" : "Siang"}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void runReminder(shift, "preview")}
                    disabled={reminderBusy}
                    className="h-8 rounded-lg border border-zinc-200 bg-white px-3 text-[11px] font-bold text-zinc-700 transition hover:border-zinc-300 disabled:opacity-50"
                  >
                    Pratinjau
                  </button>
                  <button
                    type="button"
                    onClick={() => void runReminder(shift, "send")}
                    disabled={reminderBusy || status?.status !== "connected"}
                    className="h-8 rounded-lg bg-zinc-950 px-3 text-[11px] font-bold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-300"
                  >
                    Kirim
                  </button>
                </div>
              </div>
            ))}
          </div>

          {reminderState ? (
            <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-zinc-50 px-3 py-2 text-[11px] leading-5 text-zinc-700">
              {reminderState}
            </pre>
          ) : null}
            </>
          ) : null}
        </section>

        <section className="rounded-2xl border border-white/70 bg-white/90 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-zinc-950">Pesan masuk terbaru</h2>
          <div className="mt-4 flex max-h-[360px] flex-col gap-3 overflow-auto">
            {status?.messages?.length ? (
              status.messages.map((item, index) => (
                <div
                  key={`${item.direction}-${item.from}-${item.id}-${index}`}
                  className="rounded-xl border border-zinc-200 p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-xs font-bold text-zinc-900">
                      {item.name}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      {new Date(item.timestamp).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-zinc-400">
                    {displayChatTarget(item.from)}
                  </p>
                  {item.kind === "image" && item.mediaUrl ? (
                    <a href={item.mediaUrl} target="_blank" rel="noreferrer" className="mt-2 block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.mediaUrl}
                        alt={item.text || "Gambar WhatsApp"}
                        className="max-h-48 w-full rounded-lg object-cover"
                      />
                    </a>
                  ) : null}
                  <p className="mt-2 text-sm leading-5 text-zinc-700">{item.text}</p>
                </div>
              ))
            ) : (
              <p className="rounded-xl bg-zinc-50 px-3 py-4 text-center text-xs text-zinc-400">
                Belum ada pesan masuk selama server ini aktif.
              </p>
            )}
          </div>
        </section>
      </aside>

      {groupModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/40 p-6 pt-[8vh] backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/80 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
              <h2 className="text-base font-bold text-zinc-900">Atur Grup Pengingat</h2>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600"
                aria-label="Tutup"
              >
                ✕
              </button>
            </div>

            <div className="px-6 py-5">
              <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                Cari grup
              </label>
              <input
                value={groupSearch}
                onChange={(event) => setGroupSearch(event.target.value)}
                placeholder="Cari nama atau JID grup..."
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />

              <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-zinc-200">
                {filteredGroupOptions.length ? (
                  filteredGroupOptions.map((group) => {
                    const checked = groupSelection.includes(group.id);
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => toggleGroupSelection(group.id)}
                        className="flex w-full items-center gap-3 border-b border-zinc-50 px-3 py-2.5 text-left transition last:border-0 hover:bg-blue-50"
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? "border-blue-600 bg-blue-600 text-white"
                              : "border-zinc-300 bg-white"
                          }`}
                        >
                          {checked ? (
                            <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                            </svg>
                          ) : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-zinc-800">
                            {group.name || group.id}
                          </span>
                          <span className="block truncate font-mono text-[10px] text-zinc-400">
                            {group.id}
                          </span>
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <p className="px-3 py-5 text-center text-xs text-zinc-400">
                    {status?.status === "connected"
                      ? "Grup tidak ditemukan."
                      : "Hubungkan WhatsApp untuk memuat daftar grup, atau isi JID manual di bawah."}
                  </p>
                )}
              </div>

              <div className="mt-4">
                <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                  Tambah JID manual
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    value={manualJid}
                    onChange={(event) => setManualJid(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addManualGroup();
                      }
                    }}
                    placeholder="1203630xxxxxxxxx@g.us"
                    className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 font-mono text-xs text-zinc-900 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                  />
                  <button
                    type="button"
                    onClick={addManualGroup}
                    className="shrink-0 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-bold text-zinc-700 shadow-sm transition hover:border-zinc-300"
                  >
                    Tambah
                  </button>
                </div>
              </div>

              {groupError ? (
                <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {groupError}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-zinc-100 px-6 py-4">
              <p className="text-xs text-zinc-400">{groupSelection.length} grup dipilih</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="inline-flex h-10 items-center rounded-xl border border-zinc-200 bg-white px-5 text-xs font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void saveGroups()}
                  disabled={groupSaving}
                  className="inline-flex h-10 items-center rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 text-xs font-bold text-white shadow-sm transition hover:shadow-md disabled:cursor-not-allowed disabled:from-zinc-400 disabled:to-zinc-400"
                >
                  {groupSaving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
