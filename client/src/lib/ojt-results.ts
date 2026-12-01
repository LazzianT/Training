export const selectActiveMateri = <T extends { materiId: number }>(
  materi: T[],
  selectedId: number | null,
): T | null => materi.find((item) => item.materiId === selectedId) ?? materi[0] ?? null;
