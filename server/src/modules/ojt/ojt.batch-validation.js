export const hasOutOfRangeOjtActivity = ({ tanggalMulai, tanggalSelesai, dates }) =>
  dates.some((date) => date < tanggalMulai || date > tanggalSelesai);
