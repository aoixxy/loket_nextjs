import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { cookies } from "next/headers";
import { verifySession, isEvaluationAdmin } from "@/lib/auth";
import { getStaffEvaluation, parseEvaluationMonth, type EvaluationRole } from "@/lib/staff-evaluation";

async function hasEvaluationAccess() {
  const token = (await cookies()).get("loket_session")?.value;
  if (!token) return false;
  try { return isEvaluationAdmin((await verifySession(token)).adminLevel); } catch { return false; }
}

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

// Nilai default komponen penilaian manual; bisa diedit langsung di Excel
// dan kolom Rata-rata Nilai akan menyesuaikan karena berupa rumus.
const DEFAULT_TEAMWORK = 80;
const DEFAULT_DAYA_TANGGAP = 85;
const DEFAULT_PENAMPILAN = 80;

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: "thin" },
  left: { style: "thin" },
  bottom: { style: "thin" },
  right: { style: "thin" },
};

export async function GET(request: Request) {
  if (!(await hasEvaluationAccess())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const month = parseEvaluationMonth(url.searchParams.get("month"));
  const roleValue = url.searchParams.get("role");
  const role: EvaluationRole = roleValue === "PERMINTAAN_DATA" ? "PERMINTAAN_DATA" : "LAYANAN_PUBLIK";
  if (!month) return NextResponse.json({ error: "month wajib diisi dengan format YYYY-MM yang valid." }, { status: 400 });
  if (roleValue && roleValue !== "LAYANAN_PUBLIK" && roleValue !== "PERMINTAAN_DATA") {
    return NextResponse.json({ error: "role tidak valid." }, { status: 400 });
  }

  const result = await getStaffEvaluation(month, role, { includeAllUsers: true });
  const [yearText, monthText] = month.value.split("-");
  const periodLabel = `Periode ${MONTH_NAMES[Number(monthText) - 1] ?? monthText} ${yearText}`;
  const roleLabel = role === "LAYANAN_PUBLIK" ? "PELAYANAN PUBLIK" : "KONSULTASI STATISTIK";

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Penilaian");
  sheet.pageSetup = { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  sheet.columns = [
    { width: 6 },   // No
    { width: 46 },  // Nama
    { width: 14 },  // Kehadiran
    { width: 14 },  // Kinerja
    { width: 14 },  // Teamwork
    { width: 20 },  // Daya Tanggap / Responsiveness
    { width: 14 },  // Penampilan
    { width: 18 },  // Penilaian Pengunjung
    { width: 16 },  // Rata-rata Nilai
  ];

  // Judul
  const titleRows = [
    "LEMBAR KERJA PENILAIAN PERFORMA",
    `PETUGAS ${roleLabel} PADA PELAYANAN STATISTIK TERPADU BPS PROVINSI JAMBI`,
    periodLabel,
  ];
  titleRows.forEach((text, index) => {
    const row = sheet.getRow(index + 1);
    sheet.mergeCells(index + 1, 1, index + 1, 9);
    const cell = row.getCell(1);
    cell.value = text;
    cell.font = { bold: true, size: 12 };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    row.height = 20;
  });

  // Header tabel (baris 5, baris 4 kosong)
  const headers = [
    "No", "Nama", "Kehadiran", "Kinerja", "Teamwork",
    "Daya Tanggap/ Responsiveness", "Penampilan", "Penilaian Pengunjung", "Rata-rata Nilai",
  ];
  const headerRow = sheet.getRow(5);
  headerRow.height = 32;
  headers.forEach((text, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = text;
    cell.font = { bold: true, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB4C6E7" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = thinBorder;
  });

  // Isi tabel
  result.items.forEach((item, index) => {
    const rowNumber = 6 + index;
    const row = sheet.getRow(rowNumber);
    const values: (string | number)[] = [
      index + 1,
      item.nama,
      item.disiplinPersen ?? 0,
      Number(item.kinerjaSkor.toFixed(2)),
      DEFAULT_TEAMWORK,
      DEFAULT_DAYA_TANGGAP,
      DEFAULT_PENAMPILAN,
      Number(item.ratingSkor.toFixed(2)),
    ];
    values.forEach((value, colIndex) => {
      const cell = row.getCell(colIndex + 1);
      cell.value = value;
      cell.border = thinBorder;
      cell.alignment = colIndex === 1
        ? { horizontal: "left", vertical: "middle" }
        : { horizontal: "center", vertical: "middle" };
      if (colIndex >= 2) cell.numFmt = "0.00";
    });
    // Rata-rata Nilai sebagai rumus agar ikut berubah saat nilai manual diedit di Excel.
    const averageCell = row.getCell(9);
    averageCell.value = { formula: `AVERAGE(C${rowNumber}:H${rowNumber})` };
    averageCell.numFmt = "0.00";
    averageCell.border = thinBorder;
    averageCell.alignment = { horizontal: "center", vertical: "middle" };
  });

  // Blok tanda tangan
  const today = new Date();
  const signDate = `Jambi, ${today.getDate()} ${MONTH_NAMES[today.getMonth()]} ${today.getFullYear()}`;
  const signStartRow = 6 + result.items.length + 2;
  const signLines = [signDate, "Mengetahui dan Mengesahkan,", "Kepala BPS Provinsi Jambi", "", "", "Aidil Adha"];
  signLines.forEach((text, index) => {
    const rowNumber = signStartRow + index;
    sheet.mergeCells(rowNumber, 7, rowNumber, 9);
    const cell = sheet.getRow(rowNumber).getCell(7);
    cell.value = text;
    cell.alignment = { horizontal: "left", vertical: "middle" };
  });

  // Sheet rincian mentah tetap dipertahankan agar data detail tidak hilang.
  const detailKeys = role === "LAYANAN_PUBLIK"
    ? ["publicNondataOffline", "publicComplaintsOffline", "publicNondataOnline", "publicSkdCount"] as const
    : ["dataRequestOffline", "dataConsultOffline", "dataRequestOnline", "dataConsultOnline"] as const;
  const detailSheet = workbook.addWorksheet("Rincian");
  const detailHeaders = [
    "User ID", "Nama", "NIP Lama", "Presensi (%)", "Status Presensi", "Total Layanan", "Total Checkout",
    "Hari Tanpa Checkout", "Total Antrean Pengganti", "Skor Kinerja Relatif", "Antrean Selesai (Pembanding)",
    "Skor Rating", "Rata-rata Rating", "Jumlah Rating", ...detailKeys,
  ];
  detailSheet.addRow(detailHeaders);
  detailSheet.getRow(1).font = { bold: true };
  result.items.forEach((item) => {
    detailSheet.addRow([
      item.userId, item.nama, item.nipLama,
      item.disiplinPersen ?? "Tanpa Penugasan", item.disiplinStatus,
      item.totalLayanan, item.totalCheckout, item.hariTanpaCheckout,
      item.totalAntreanPengganti, item.kinerjaSkor, item.antreanSelesai,
      Number(item.ratingSkor.toFixed(1)), Number(item.ratingRataRata.toFixed(2)), item.ratingJumlah,
      ...detailKeys.map((key) => (!item.rincianCheckoutAda ? "-" : item.rincian[key] ?? 0)),
    ]);
  });
  detailSheet.columns.forEach((column) => { column.width = 18; });
  detailSheet.getColumn(2).width = 36;

  const buffer = await workbook.xlsx.writeBuffer();
  const fileLabel = role === "LAYANAN_PUBLIK" ? "Penilaian Pelayanan Publik" : "Penilaian Konsultasi Statistik";
  const fileName = `${fileLabel} ${MONTH_NAMES[Number(monthText) - 1] ?? monthText} ${yearText}.xlsx`;
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    },
  });
}
