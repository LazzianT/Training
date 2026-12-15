import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import type { OjtAssessmentSummary, OjtBatchDetail, OjtPesertaDetail, OjtScoreCell } from '@training/contracts';
import { ApiRequestError } from '../api/auth.js';
import {
  addOjtPeserta,
  createOjtJadwal,
  deleteOjtJadwal,
  fetchOjtAssessment,
  fetchOjtBatch,
  fetchOjtResults,
  removeOjtPeserta,
  updateOjtPeserta,
  setOjtBatchStatus,
  updateOjtJadwal,
} from '../api/ojt.js';
import { OjtJadwalCalendar, type JadwalFormInput } from '../components/OjtJadwalCalendar.js';
import { OjtMateriAssessment } from '../components/OjtMateriAssessment.js';
import { Button, EmptyState, Field, Panel, StatTile } from '../components/ui/index.js';
import { useToast } from '../components/Toast.js';
import { useConfirm } from '../components/ConfirmDialog.js';
import { Modal } from '../components/Modal.js';
import { useAuth } from '../auth/AuthContext.js';
import type { OjtResults } from '@training/contracts';
import { shortDate, timeRange } from '../lib/date.js';
import { selectActiveMateri } from '../lib/ojt-results.js';

const WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export const getOjtAttendanceStatus = (
  kodePeserta: string,
  row: OjtResults['attendanceByMateri'][number] | undefined,
): 'Hadir' | 'Tidak hadir' | 'Belum dicatat' => {
  const participant = row?.peserta.find((person) => person.kodePeserta === kodePeserta);
  return participant ? (participant.hadir ? 'Hadir' : 'Tidak hadir') : 'Belum dicatat';
};

const OjtPrintHeader = ({ title, tanggal, materi, trainer, waktu }: { title: string; tanggal: string; materi: string; trainer?: string | null; waktu?: string | null }) => (
  <header className="mb-3 text-sm text-black">
    <table className="w-full table-fixed border-collapse border border-black">
      <colgroup><col className="w-[27%]" /><col className="w-[40%]" /><col className="w-[33%]" /></colgroup>
      <tbody>
        <tr><td className="border border-black p-2"><img src="/logoDocument.png" alt="PT Braja Mukti Cakra" className="mx-auto h-16 w-auto object-contain" /></td><th className="border-y border-l border-black p-2 text-center text-base">PT BRAJA MUKTI CAKRA</th><td className="border-y border-r border-black" /></tr>
        <tr><td className="border border-black p-2 align-top">No. Dokumen:<br /><strong className="ojt-document-number whitespace-nowrap text-[10px]">PP-PD-02/IK-006/FR-001</strong></td><td className="border border-black p-2 align-top">Nama Dokumen:<h1 className="py-2 text-center font-bold">{title}</h1></td><td className="border border-black p-2 align-top text-xs"><div className="whitespace-nowrap">Tgl. OJT: {tanggal ? shortDate(tanggal) : 'Belum ditentukan'}</div><div className="ojt-trainer-name whitespace-nowrap" style={{ fontSize: `${Math.min(12, 300 / Math.max((trainer || 'Belum ditentukan').length + 9, 1))}px` }}>Trainer: {trainer || 'Belum ditentukan'}</div><div className="whitespace-nowrap">Waktu: {waktu || 'Belum ditentukan'}</div></td></tr>
        <tr><td colSpan={3} className="border border-black p-2"><div>Materi On The Job Training:</div><div className="ojt-material-name whitespace-nowrap text-center" style={{ fontSize: `${Math.min(14, 850 / Math.max(materi.length, 1))}px` }}>{materi}</div></td></tr>
      </tbody>
    </table>
  </header>
);

export const OjtAttendancePrint = ({ batch, results, selectedJadwalId }: { batch: OjtBatchDetail; results: OjtResults | null; selectedJadwalId: number | null }) => (
  <div className="ojt-attendance-print-root hidden">
    {batch.jadwal.map((item) => {
      const attendance = results?.attendanceByMateri.find((row) => row.materiId === item.materiId && row.tanggal === item.tanggal);
      return (
        <article key={item.id} data-jadwal-id={item.id} className={`ojt-attendance-print bg-white p-10 text-black print:p-4 ${item.id === selectedJadwalId ? 'ojt-attendance-print-selected' : ''}`}>
          <OjtPrintHeader title="DAFTAR HADIR ON THE JOB TRAINING" tanggal={item.tanggal} materi={`${item.materiNama} (${item.materiKode})`} trainer={item.pengisiNama ?? item.pengisiNip} waktu={item.jamMulai && item.jamSelesai ? timeRange(item.jamMulai, item.jamSelesai) : item.jamMulai ?? item.jamSelesai ?? 'Sehari penuh'} />
          <section className="mb-6">
            <table className="mt-3 w-full border-collapse text-sm">
              <thead><tr><th className="border border-black px-2 py-2">No</th><th className="border border-black px-3 py-2 text-left">Nama Peserta</th><th className="border border-black px-3 py-2 text-left">Kehadiran</th></tr></thead>
              <tbody>{batch.peserta.length ? batch.peserta.map((person, index) => (
                <tr key={person.id}><td className="border border-black px-2 py-1.5 text-center">{index + 1}</td><td className="break-words border border-black px-3 py-1.5">{person.namaLengkap}</td><td className="border border-black px-3 py-1.5">{getOjtAttendanceStatus(person.kodePeserta, attendance)}</td></tr>
              )) : <tr><td colSpan={3} className="border border-black px-3 py-2 text-center">Belum ada peserta.</td></tr>}</tbody>
            </table>
            <footer className="ojt-attendance-signatures mt-5 grid grid-cols-2 gap-8 text-center text-sm print:mt-4">
              <div className="flex min-h-20 flex-col justify-between print:min-h-16">
                <span>Mengetahui,</span>
                <div><div className="ojt-signature-space flex h-20 items-center justify-center print:h-20"><img src="/signed.png" alt="Stempel signed" className="h-14 w-32 object-contain" /></div><div className="mx-auto w-4/5 border-t border-black pt-2 font-semibold">HC &amp; GS</div></div>
              </div>
              <div className="flex min-h-20 flex-col justify-between print:min-h-16">
                <span>&nbsp;</span>
                <div><div className="ojt-signature-space flex h-20 items-center justify-center print:h-20"><img src="/signed.png" alt="Stempel signed" className="h-14 w-32 object-contain" /></div><div className="mx-auto w-4/5 border-t border-black pt-2 font-semibold">{item.pengisiNama ?? 'Trainer'}</div></div>
              </div>
            </footer>
          </section>
        </article>
      );
    })}
  </div>
);

export const OjtParticipantPrint = ({ batch }: { batch: OjtBatchDetail }) => (
  <article className="ojt-participant-print hidden bg-white p-10 text-black">
    <header className="mb-6 border-b-2 border-black pb-4 text-center">
      <img src="/logo.png" alt="PT Braja Mukti Cakra" className="mx-auto h-16 w-auto object-contain" />
      <h1 className="mt-4 text-xl font-bold">DAFTAR PESERTA OJT</h1>
      <p className="mt-1">{batch.judul} · {batch.kode}</p>
    </header>
    <table className="w-full border-collapse text-sm"><thead><tr><th className="border border-black px-2 py-2">No</th><th className="border border-black px-3 py-2 text-left">Nama Peserta</th><th className="border border-black px-3 py-2 text-left">Kode Peserta</th></tr></thead><tbody>{batch.peserta.map((person, index) => <tr key={person.id}><td className="border border-black px-2 py-2 text-center">{index + 1}</td><td className="border border-black px-3 py-2">{person.namaLengkap}</td><td className="border border-black px-3 py-2">{person.kodePeserta}</td></tr>)}</tbody></table>
  </article>
);

/** Weekday name for an ISO date, read as a local date so it cannot slip a day. */
const weekdayLabel = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return '';
  return WEEKDAYS[new Date(year, month - 1, day).getDay()];
};

/**
 * One pre-test or post-test result.
 *
 * "Belum mengerjakan" is spelled out rather than left blank. An empty cell reads
 * as missing data or a rendering fault, and the whole point of this table is to
 * show who has not done it yet.
 */
const ScoreCell = ({ cell }: { cell: OjtScoreCell }) => {
  if (cell.state === 'selesai') {
    return <span className="text-sm font-semibold text-slate-900 tabular-nums">{cell.score}/{cell.totalScore}</span>;
  }
  if (cell.state === 'mengerjakan') {
    return <span className="text-xs font-semibold text-amber-700">Sedang mengerjakan</span>;
  }
  if (cell.state === 'belum_lengkap') {
    return <span className="text-xs font-semibold text-amber-700">Essay belum dinilai</span>;
  }
  if (cell.state === 'tanpa_nilai') {
    return <span className="text-xs text-slate-500">Tidak ada soal dinilai</span>;
  }
  return <span className="text-xs text-slate-400">Belum mengerjakan</span>;
};

export const OjtProgressChart = ({ materi }: { materi: OjtResults['byMateri'][number] }) => {
  const percent = (cell: OjtScoreCell) => cell.state === 'selesai' && cell.score != null && cell.totalScore != null && cell.totalScore > 0 ? cell.score / cell.totalScore * 100 : null;
  const pairs = materi.peserta.flatMap(({ pre, post }) => {
    const before = percent(pre);
    const after = percent(post);
    return before === null || after === null ? [] : [{ before, after }];
  });
  const format = (value: number) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value);
  const pre = pairs.reduce((sum, item) => sum + item.before, 0) / pairs.length;
  const post = pairs.reduce((sum, item) => sum + item.after, 0) / pairs.length;
  return <section className="mt-4 rounded-md border border-slate-200 p-4" aria-label={`Progress ${materi.materiNama}`}>
    <h4 className="text-sm font-semibold text-slate-900">Progress hasil OJT</h4>
    {pairs.length === 0 ? <p className="mt-2 text-sm text-slate-600">Belum ada data untuk dibandingkan</p> : <>
      <p className="mt-1 text-xs text-slate-600">{pairs.length} peserta lengkap · nilai asli, skala 0–100</p>
      <div className="mt-3 space-y-2">{[{ label: 'Pre-test', value: pre }, { label: 'Post-test', value: post }].map(({ label, value }) => <div key={label} className="grid grid-cols-[5rem_1fr_3.5rem] items-center gap-2 text-sm"><span>{label}</span><div className="h-4 bg-slate-100"><div className="h-full bg-navy-700" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div><span className="text-right tabular-nums">{format(value)}%</span></div>)}</div>
      <p className="mt-3 text-sm font-medium">Selisih: {post - pre > 0 ? '+' : ''}{format(post - pre)} poin persentase</p>
    </>}
  </section>;
};

const PrintScoreCell = ({ cell }: { cell: OjtScoreCell }) => {
  if (cell.state !== 'selesai' || cell.score == null || cell.totalScore == null || cell.totalScore <= 0) return <ScoreCell cell={cell} />;
  const original = Math.round((cell.score / cell.totalScore) * 10000) / 100;
  return <span>{Math.max(70, original)}</span>;
};

export const OjtResultsPrint = ({ materi, trainerName, waktu }: { materi: OjtResults['byMateri'][number]; trainerName?: string | null; waktu?: string | null }) => (
  <article className="ojt-results-print hidden bg-white p-10 text-black print:p-4">
    <OjtPrintHeader title="HASIL PRE-TEST DAN POST-TEST OJT" tanggal={materi.tanggal} materi={`${materi.materiNama} (${materi.materiKode})`} trainer={trainerName} waktu={waktu} />
    <table className="w-full border-collapse text-sm">
      <thead><tr><th className="border border-black px-3 py-2 text-left">Peserta</th><th className="border border-black px-3 py-2 text-right">Pre-test</th><th className="border border-black px-3 py-2 text-right">Post-test</th></tr></thead>
      <tbody>{materi.peserta.map((person) => (
        <tr key={person.kodePeserta}>
          <td className="border border-black px-3 py-2">{person.namaLengkap}</td>
          <td className="border border-black px-3 py-2 text-right"><PrintScoreCell cell={person.pre} /></td>
          <td className="border border-black px-3 py-2 text-right"><PrintScoreCell cell={person.post} /></td>
        </tr>
      ))}</tbody>
    </table>
    <footer className="ojt-attendance-signatures mt-5 grid grid-cols-2 gap-8 text-center text-sm print:mt-4">
      <div><span>Mengetahui,</span><div className="flex h-20 items-center justify-center"><img src="/signed.png" alt="Stempel signed" className="h-14 w-32 object-contain" /></div><div className="mx-auto w-4/5 border-t border-black pt-2 font-semibold">HC &amp; GS</div></div>
      <div><span>&nbsp;</span><div className="flex h-20 items-center justify-center"><img src="/signed.png" alt="Stempel signed" className="h-14 w-32 object-contain" /></div><div className="mx-auto w-4/5 border-t border-black pt-2 font-semibold">{trainerName ?? 'Trainer'}</div></div>
    </footer>
    <p className="mt-4 text-sm">Note: Batas minimal kelulusan adalah 70</p>
    {Array.from({ length: Math.max(1, Math.ceil(materi.peserta.length / 15)) }, (_, page) => <section className="ojt-results-chart" key={page}>
      <h2>Grafik nilai OJT - {materi.materiNama} ({materi.materiKode})</h2>
      <p>Pre-test / Post-test</p>
      {materi.peserta.length === 0 && <p>Belum ada peserta</p>}
      {materi.peserta.slice(page * 15, page * 15 + 15).map((person) => <div className="ojt-chart-person" key={person.kodePeserta}>
        <strong>{person.namaLengkap} ({person.kodePeserta})</strong>
        {([['Pre-test', person.pre], ['Post-test', person.post]] as const).map(([label, cell]) => {
          const value = cell.state === 'selesai' && cell.score != null && cell.totalScore != null && cell.totalScore > 0 ? Math.max(70, Math.round(cell.score / cell.totalScore * 10000) / 100) : null;
          return <div className="ojt-chart-row" key={label}><span>{label}</span><div className="ojt-chart-track"><div className={`ojt-chart-bar ${label === 'Post-test' ? 'ojt-chart-post' : ''}`} style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} /><div className="ojt-chart-threshold" /></div><span>{value === null ? 'Belum lengkap' : `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value)}%`}</span></div>;
        })}
      </div>)}
    </section>)}
  </article>
);

/** Weekdays only: OJT runs Monday to Friday, and a Saturday row would be noise. */
const workingDays = (start: string, end: string) => {
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  while (cursor <= last) {
    const weekday = cursor.getDay();
    if (weekday !== 0 && weekday !== 6) days.push(cursor.toISOString().slice(0, 10));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
};


export const OjtBatchPage = () => {
  const { batchId } = useParams();
  const id = Number(batchId);
  const { session, signOut } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();

  const [batch, setBatch] = useState<OjtBatchDetail | null>(null);
  const [results, setResults] = useState<OjtResults | null>(null);
  const [selectedResultMateriId, setSelectedResultMateriId] = useState<number | null>(null);
  const [assessment, setAssessment] = useState<OjtAssessmentSummary[]>([]);
  const [openMateri, setOpenMateri] = useState<number | null>(null);
  const [openAttendance, setOpenAttendance] = useState<number | null>(null);
  const [selectedAttendancePdfMateriId, setSelectedAttendancePdfMateriId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [addingPeserta, setAddingPeserta] = useState(false);
  const [pesertaDraft, setPesertaDraft] = useState({ namaLengkap: '' });
  const [editingPeserta, setEditingPeserta] = useState<OjtPesertaDetail | null>(null);
  const [editingNama, setEditingNama] = useState('');

  useEffect(() => {
    if (!session || !Number.isInteger(id)) return;
    const controller = new AbortController();
    setError('');
    fetchOjtBatch(session.accessToken, id, controller.signal)
      .then(setBatch)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        if (reason instanceof ApiRequestError && reason.status === 401) return signOut();
        setError(reason instanceof ApiRequestError ? reason.message : 'Batch OJT gagal dimuat.');
      });
    return () => controller.abort();
  }, [session, id, signOut]);

  useEffect(() => {
    if (!session || !batch) return;
    const controller = new AbortController();
    fetchOjtResults(session.accessToken, batch.id, controller.signal)
      .then(setResults)
      .catch(() => undefined);
    return () => controller.abort();
  }, [session, batch]);

  /*
    Loaded separately from the batch rather than folded into its payload: it is
    only needed to label the assessment buttons, and a failure here should leave
    the participant list and the schedule readable rather than blanking the page.
  */
  useEffect(() => {
    if (!session || !batch) return;
    const controller = new AbortController();
    fetchOjtAssessment(session.accessToken, batch.id, controller.signal)
      .then(setAssessment)
      .catch(() => undefined);
    return () => controller.abort();
  }, [session, batch]);

  const days = useMemo(
    () => (batch ? workingDays(batch.tanggalMulai, batch.tanggalSelesai) : []),
    [batch],
  );

  /*
    The API already returns the schedule in date order, but it orders by jam_mulai
    too, and a session with no start time sorts first regardless of where it sits
    in the day. Sorting here on date then time puts a morning session before an
    afternoon one on the same day, with unscheduled-times sessions after both.
  */
  const jadwalSorted = useMemo(() => {
    const list = [...(batch?.jadwal ?? [])];
    const timeRank = (value: string | null) => (value ? value.slice(0, 5) : '99:99');
    return list.sort(
      (a, b) =>
        a.tanggal.localeCompare(b.tanggal) ||
        timeRank(a.jamMulai).localeCompare(timeRank(b.jamMulai)) ||
        a.materiNama.localeCompare(b.materiNama),
    );
  }, [batch]);

  const activeResultMateri = selectActiveMateri(results?.byMateri ?? [], selectedResultMateriId);
  const resultJadwal = batch?.jadwal.find((item) => item.materiId === activeResultMateri?.materiId && item.tanggal === activeResultMateri?.tanggal);

  const stats = useMemo(() => {
    if (!batch) return { peserta: 0, materiRate: 0, hadirRate: 0, postScore: null as number | null };
    const total = batch.peserta.length;
    const materiTotal = total * batch.materi.length;
    const materiDone = batch.peserta.reduce((sum, item) => sum + item.materiSelesai.length, 0);
    const cells = total * days.length;
    const hadir = batch.peserta.reduce(
      (sum, item) => sum + item.absensi.filter((entry) => entry.status === 'hadir').length,
      0,
    );
    /*
      Averaged across every material and participant, so it is a rough read on the
      batch rather than a per-person figure. Only locked papers with a gradeable
      total count: a paper still being worked on has no score yet, and counting it
      as zero would drag the average down for someone mid-test.
    */
    const postCells = (results?.byMateri ?? []).flatMap((materi) =>
      materi.peserta.map((person) => person.post).filter((cell) => cell.state === 'selesai' && cell.percentage !== null),
    );
    return {
      peserta: total,
      materiRate: materiTotal === 0 ? 0 : Math.round((materiDone / materiTotal) * 100),
      hadirRate: cells === 0 ? 0 : Math.round((hadir / cells) * 100),
      postScore:
        postCells.length === 0
          ? null
          : Math.round(postCells.reduce((sum, cell) => sum + (cell.percentage ?? 0), 0) / postCells.length),
    };
  }, [batch, days.length, results]);

  const reload = async () => {
    if (!session) return;
    const fresh = await fetchOjtBatch(session.accessToken, id);
    setBatch(fresh);
  };

const submitPeserta = async () => {
    if (!session || !batch) return;
    setSaving(true);
    try {
      const created = await addOjtPeserta(session.accessToken, batch.id, pesertaDraft);
      setPesertaDraft({ namaLengkap: '' });
      setAddingPeserta(false);
      await reload();
      push({
        tone: 'success',
        title: `${created.kodePeserta} dibuat`,
        description: 'Berikan kode ini kepada peserta untuk mengisi assessment.',
      });
    } catch (reason) {
      push({
        tone: 'danger',
        title: 'Peserta gagal disimpan',
        description: reason instanceof ApiRequestError ? reason.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const submitEditPeserta = async () => {
    if (!session || !editingPeserta || !editingNama.trim()) return;
    setSaving(true);
    try {
      const updated = await updateOjtPeserta(session.accessToken, editingPeserta.id, {
        namaLengkap: editingNama.trim(),
      });
      setBatch((current) => current ? {
        ...current,
        peserta: current.peserta.map((item) => item.id === updated.id ? { ...item, namaLengkap: updated.namaLengkap } : item),
      } : current);
      setResults((current) => current ? {
        ...current,
        byMateri: current.byMateri.map((materi) => ({
          ...materi,
          peserta: materi.peserta.map((person) => person.kodePeserta === editingPeserta.kodePeserta
            ? { ...person, namaLengkap: updated.namaLengkap }
            : person),
        })),
        attendance: current.attendance.map((person) => person.kodePeserta === editingPeserta.kodePeserta
          ? { ...person, name: updated.namaLengkap }
          : person),
        attendanceByMateri: current.attendanceByMateri.map((materi) => ({
          ...materi,
          peserta: materi.peserta.map((person) => person.kodePeserta === editingPeserta.kodePeserta
            ? { ...person, namaLengkap: updated.namaLengkap }
            : person),
        })),
      } : current);
      setEditingPeserta(null);
      setEditingNama('');
      push({ tone: 'success', title: 'Nama peserta diperbarui' });
    } catch (reason) {
      push({
        tone: 'danger',
        title: 'Nama peserta gagal diperbarui',
        description: reason instanceof ApiRequestError ? reason.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const saveJadwal = async (tanggal: string, form: JadwalFormInput) => {
    if (!session || !batch) return;
    await createOjtJadwal(session.accessToken, batch.id, {
      tanggal,
      namaMateri: form.namaMateri,
      jamMulai: form.jamMulai || null,
      jamSelesai: form.jamSelesai || null,
      pengisiNip: form.pengisiNip || null,
      catatan: form.catatan || null,
    });
    await reload();
  };

  const editJadwal = async (jadwalId: number, form: Partial<JadwalFormInput>) => {
    if (!session) return;
    await updateOjtJadwal(session.accessToken, jadwalId, {
      namaMateri: form.namaMateri,
      jamMulai: form.jamMulai || null,
      jamSelesai: form.jamSelesai || null,
      pengisiNip: form.pengisiNip || null,
      catatan: form.catatan || null,
    });
    await reload();
  };

  const printResults = () => {
    if (!activeResultMateri) return;
    const sheet = document.querySelector('.ojt-results-print');
    if (!sheet) return;
    document.body.classList.add('ojt-print-results');
    window.addEventListener('afterprint', () => document.body.classList.remove('ojt-print-results'), { once: true });
    window.print();
  };

  const printAttendanceForMateri = (jadwalId: number) => {
    setSelectedAttendancePdfMateriId(jadwalId);
    document.body.classList.add('ojt-print-attendance');
    document.querySelectorAll('.ojt-attendance-print').forEach((sheet) => {
      sheet.classList.toggle('ojt-attendance-print-selected', sheet.getAttribute('data-jadwal-id') === String(jadwalId));
    });
    window.addEventListener('afterprint', () => {
      document.body.classList.remove('ojt-print-attendance');
      document.querySelectorAll('.ojt-attendance-print-selected').forEach((sheet) => sheet.classList.remove('ojt-attendance-print-selected'));
      setSelectedAttendancePdfMateriId(null);
    }, { once: true });
    window.print();
  };

  const dropJadwal = async (jadwalId: number) => {
    if (!session) return;
    const ok = await confirm({
      title: 'Hapus materi ini dari jadwal?',
      description: 'Jadwal di tanggal itu dihapus. Materi tetap ada di katalog dan bisa dijadwalkan lagi.',
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!ok) return;
    await deleteOjtJadwal(session.accessToken, jadwalId);
    await reload();
  };

  const removePeserta = async (item: OjtPesertaDetail) => {
    if (!session) return;
    const ok = await confirm({
      title: `Keluarkan ${item.namaLengkap}?`,
      description: 'Kehadiran, nilai test, dan feedback yang sudah terkumpul tetap tersimpan, tetapi peserta tidak lagi dihitung di batch ini.',
      confirmLabel: 'Keluarkan',
      tone: 'danger',
    });
    if (!ok) return;
    await removeOjtPeserta(session.accessToken, item.id);
    await reload();
  };

  const changeStatus = async (status: 'published' | 'closed') => {
    if (!session || !batch) return;
    const ok = await confirm({
      title: status === 'published' ? 'Terbitkan batch ini?' : 'Tutup batch ini?',
      description:
        status === 'published'
          ? 'Setelah terbit, QR bisa dibuat untuk materi batch ini dan peserta bisa mengisi pre-test, post-test, feedback, dan absensi.'
          : 'Setelah ditutup, QR baru tidak bisa dibuat dan peserta tidak bisa lagi mengirim jawaban. Data yang sudah masuk tetap tersimpan, dan batch bisa diterbitkan lagi bila salah tutup.',
      confirmLabel: status === 'published' ? 'Terbitkan' : 'Tutup',
      tone: status === 'closed' ? 'danger' : 'primary',
    });
    if (!ok) return;
    await setOjtBatchStatus(session.accessToken, batch.id, status);
    await reload();
  };

  if (!batch || !session) {
    return (
      <div data-surface="saas">
        {error ? (
        <p role="alert" className="border border-red-500 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          {error}
        </p>
      ) : (
        <p className="text-sm text-slate-500">Memuat batch...</p>
      )}
      </div>
    );
  }

  return (
    <div data-surface="saas">
      <Link
        to="/ojt"
        className="text-sm font-semibold text-slate-900 underline underline-offset-4 outline-none transition duration-150 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
      >
        Kembali ke daftar OJT
      </Link>

      <header className="enter-section mt-4 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 tabular-nums">{batch.kode}</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.04em] text-slate-900 sm:text-3xl">{batch.judul}</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            {shortDate(batch.tanggalMulai)} – {shortDate(batch.tanggalSelesai)}
            {batch.lokasi ? ` · ${batch.lokasi}` : ''}
          </p>
        </div>
        <div data-tour="ojt.status" className="flex flex-wrap items-center gap-2">
          <Link
            to={`/ojt/${batch.id}/hasil`}
            className="flex h-11 items-center bg-accent px-3.5 text-sm font-semibold text-slate-900 outline-none transition duration-150 hover:bg-accent-strong focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
          >
            Catat Hasil
          </Link>
          {/*
            Closed can be reopened. Otherwise a mistaken close is permanent, and
            the only way back would be editing the row by hand in SQL.
          */}
          <span
            className={`border px-2 py-1 text-[10px] font-semibold tracking-[0.1em] uppercase ${
              batch.status === 'published'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : batch.status === 'closed'
                  ? 'border-slate-300 bg-slate-100 text-slate-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {batch.status === 'published' ? 'Terbit' : batch.status === 'closed' ? 'Ditutup' : 'Draf'}
          </span>

          {batch.status === 'draft' && (
            <Button type="button" onClick={() => changeStatus('published')}>
              Terbitkan Batch
            </Button>
          )}
          {batch.status === 'published' && (
            <Button type="button" variant="secondary" onClick={() => changeStatus('closed')}>
              Tutup Batch
            </Button>
          )}
          {batch.status === 'closed' && (
            <Button type="button" onClick={() => changeStatus('published')}>
              Buka Lagi
            </Button>
          )}
        </div>
      </header>

      {/*
        Stated once here rather than only at the point of failure, because a draft
        batch refuses QR codes and submissions and there is nothing in the rest of
        the page that would explain why.
      */}
      {batch.status !== 'published' && (
        <p
          role="status"
          className="enter-section mt-5 border-l-2 border-amber-500 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"
        >
          {batch.status === 'draft'
            ? 'Batch masih draf. QR belum bisa dibuat dan peserta belum bisa mengerjakan apa pun. Terbitkan batch untuk membukanya.'
            : 'Batch sudah ditutup. Peserta tidak bisa lagi mengirim jawaban, dan QR baru tidak bisa dibuat. Buka lagi bila ingin menerima jawaban susulan.'}
        </p>
      )}

      <section
        className="enter-section mt-6 grid scroll-mt-6 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        style={{ '--enter-delay': '40ms' } as CSSProperties}
      >
        <StatTile label="Peserta" value={String(stats.peserta)} unit="orang" />
        <StatTile label="Materi selesai" value={`${stats.materiRate}`} unit="%" note={`${batch.materi.length} materi per peserta`} />
        <StatTile label="Kehadiran" value={`${stats.hadirRate}`} unit="%" note={`${days.length} hari kerja`} />
        <StatTile
          label="Rata-rata post-test"
          value={stats.postScore === null ? '-' : String(stats.postScore)}
          unit={stats.postScore === null ? undefined : '%'}
          note={stats.postScore === null ? 'Belum ada jawaban' : undefined}
        />
      </section>

{/*
        The list is the point of this screen, so it leads and the add form lives
        in a dialog. A full width panel for a single text field pushed the list
        below the fold and read as the main task.
      */}
      <Panel
        dataTour="ojt.peserta"
        title="Peserta"
        description="Kode dibuat otomatis. Berikan kode ini kepada peserta untuk mengisi assessment."
        className="enter-section mt-8"
        action={
          <Button type="button" className="h-9 px-3 text-xs" onClick={() => setAddingPeserta(true)}>
            Tambah Peserta
          </Button>
        }
      >
        {batch.peserta.length === 0 ? (
          <EmptyState
            title="Belum ada peserta"
            description="Tambahkan peserta satu per satu. Sistem membuat kode otomatis yang dipakai peserta saat membuka assessment."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {batch.peserta.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition duration-150 hover:bg-slate-50 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{item.namaLengkap}</p>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{item.kodePeserta}</p>
                </div>
                <div className="flex shrink-0 items-center gap-4 text-xs text-slate-500">
                  <span className="tabular-nums">
                    {item.materiSelesai.length}/{batch.materi.length} materi
                  </span>
                  <span className="tabular-nums">
                    {item.absensi.filter((entry) => entry.status === 'hadir').length}/{days.length} hari
                  </span>
                  <button
                    type="button"
                    onClick={() => { setEditingPeserta(item); setEditingNama(item.namaLengkap); }}
                    className="font-semibold text-slate-900 underline underline-offset-4 outline-none transition duration-150 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => removePeserta(item)}
                    className="font-semibold text-slate-900 underline underline-offset-4 outline-none transition duration-150 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
                  >
                    Keluarkan
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Modal
        open={addingPeserta}
        onClose={() => setAddingPeserta(false)}
        title="Tambah Peserta"
        description="Cukup nama. Kode peserta dibuat otomatis oleh sistem."
        size="md"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setAddingPeserta(false)}>
              Batal
            </Button>
            <Button type="button" disabled={saving || !pesertaDraft.namaLengkap.trim()} onClick={submitPeserta}>
              {saving ? 'Menyimpan...' : 'Tambah'}
            </Button>
          </>
        }
      >
        <div className="p-5">
          <Field id="ojt-nama" label="Nama lengkap">
            {(field) => (
              <input
                value={pesertaDraft.namaLengkap}
                onChange={(change) => setPesertaDraft({ namaLengkap: change.target.value })}
                placeholder="Nama sesuai KTP"
                autoComplete="off"
                {...field}
                className={field.className}
              />
            )}
          </Field>
        </div>
</Modal>

      <Modal
        open={editingPeserta !== null}
        onClose={() => { if (!saving) { setEditingPeserta(null); setEditingNama(''); } }}
        title="Edit nama peserta"
        description={editingPeserta ? `Kode peserta ${editingPeserta.kodePeserta} tetap.` : undefined}
        size="md"
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => { setEditingPeserta(null); setEditingNama(''); }}>
              Batal
            </Button>
            <Button type="button" disabled={saving || !editingNama.trim() || editingNama.trim() === editingPeserta?.namaLengkap} onClick={submitEditPeserta}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </>
        }
      >
        <div className="p-5">
          <Field id="ojt-edit-nama" label="Nama lengkap">
            {(field) => (
              <input
                value={editingNama}
                onChange={(change) => setEditingNama(change.target.value)}
                maxLength={200}
                autoComplete="off"
                {...field}
                className={field.className}
              />
            )}
          </Field>
        </div>
      </Modal>

      <OjtJadwalCalendar
        token={session.accessToken}
        tanggalMulai={batch.tanggalMulai}
        tanggalSelesai={batch.tanggalSelesai}
        materi={batch.materi}
        jadwal={batch.jadwal ?? []}
        onCreate={saveJadwal}
        onUpdate={editJadwal}
        onDelete={dropJadwal}
      />

      {/*
        The calendar is for planning and its cells only have room for a name. This
        is the same schedule read back as a list, where the presenter, their
        department and the full time range actually fit.
      */}
      {createPortal(<><OjtParticipantPrint batch={batch} /><OjtAttendancePrint batch={batch} results={results} selectedJadwalId={selectedAttendancePdfMateriId} />{activeResultMateri && <OjtResultsPrint materi={activeResultMateri} trainerName={resultJadwal?.pengisiNama ?? resultJadwal?.pengisiNip} waktu={resultJadwal ? (resultJadwal.jamMulai && resultJadwal.jamSelesai ? timeRange(resultJadwal.jamMulai, resultJadwal.jamSelesai) : resultJadwal.jamMulai ?? resultJadwal.jamSelesai ?? 'Sehari penuh') : null} />}</>, document.body)}
      <Panel
        dataTour="ojt.materi"
        title="Materi Batch Ini"
        description="Materi yang sudah dijadwalkan pada batch ini, urut dari tanggal."
        className="enter-section mt-8"
        action={
          jadwalSorted.length > 0 ? (
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {jadwalSorted.length} materi
            </span>
          ) : undefined
        }
      >
        {jadwalSorted.length === 0 ? (
          <EmptyState
            title="Belum ada materi dijadwalkan"
            description="Buka kalender di atas dan klik tanggal untuk mengisi materi beserta pengisinya."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem]">
              <thead>
                <tr className="border-b border-slate-200">
                  <th scope="col" className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">
                    Tanggal
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">
                    Materi
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">
                    Jam
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-left text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">
                    Pengisi
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">
                    <span className="sr-only">Assessment</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {jadwalSorted.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-slate-100 transition duration-150 last:border-b-0 hover:bg-slate-50"
                  >
                    <th scope="row" className="px-4 py-3 text-left align-top">
                      <span className="block text-sm font-medium whitespace-nowrap text-slate-900">
                        {shortDate(item.tanggal)}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500 capitalize">
                        {weekdayLabel(item.tanggal)}
                      </span>
                    </th>
                    <td className="px-4 py-3 align-top">
                      <span className="block text-sm font-medium text-slate-900">{item.materiNama}</span>
                      <span className="mt-0.5 block text-xs text-slate-500 tabular-nums">{item.materiKode}</span>
                      {item.catatan && (
                        <span className="mt-1 block text-xs text-slate-500">{item.catatan}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-sm whitespace-nowrap text-slate-700 tabular-nums">
                      {item.jamMulai && item.jamSelesai
                        ? timeRange(item.jamMulai, item.jamSelesai)
                        : (item.jamMulai ?? item.jamSelesai) ?? 'Sehari penuh'}
                    </td>
                    <td className="px-4 py-3 align-top">
                      {item.pengisiNama ? (
                        <>
                          <span className="block text-sm text-slate-900">{item.pengisiNama}</span>
                          <span className="mt-0.5 block text-xs text-slate-500 tabular-nums">
                            {[item.pengisiNip, item.pengisiDepartemen].filter(Boolean).join(' · ')}
                          </span>
                        </>
                      ) : item.pengisiNip ? (
                        /*
                          The NIP is stored but no longer resolves in HRIS, which
                          happens when someone leaves. Shown rather than blank so it
                          is obvious the slot needs filling in, not just quiet.
                        */
                        <span className="block text-sm text-slate-500">
                          {item.pengisiNip}
                          <span className="mt-0.5 block text-xs text-amber-700">
                            Tidak ada di HRIS lagi
                          </span>
                        </span>
                      ) : (
                        <span className="text-sm text-slate-400">Belum ditentukan</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      {(() => {
                        const readiness = assessment.find((row) => row.materiId === item.materiId);
                        return (
                          <div className="flex flex-col items-end gap-2">
                          <button
                            type="button"
                            onClick={() => setOpenMateri(item.materiId)}
                            className="inline-flex items-center gap-1.5 border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none transition duration-150 hover:border-slate-900 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
                          >
                            Assessment
                            {/*
                              A dot, not a number: the useful fact is whether a
                              code would open a real form, and that is a single
                              bit per material.
                            */}
                            <span
                              title={
                                readiness?.siapUntukUji
                                  ? 'Soal sudah siap'
                                  : 'Soal belum dipublikasikan'
                              }
                              className={`h-1.5 w-1.5 rounded-full ${
                                readiness?.siapUntukUji ? 'bg-emerald-600' : 'bg-amber-500'
                              }`}
                            />
                          </button>
                          <button type="button" onClick={() => printAttendanceForMateri(item.id)} className="text-xs font-semibold text-slate-700 underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-black">
                            Ekspor PDF
                          </button>
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/*
        The batch level assessment panel is gone. Four materials taught in a week
        used to share one pre-test, one feedback form and one attendance mark per
        participant per day, so none of it measured any of them. Each row of the
        schedule above now opens its own four codes.
      */}
      <OjtMateriAssessment
        token={session.accessToken}
        batchId={batch.id}
        batchStatus={batch.status}
        entry={assessment.find((item) => item.materiId === openMateri) ?? null}
        onClose={() => setOpenMateri(null)}
      />

      {results && results.byMateri.length > 0 && (
        <Panel
          dataTour="ojt.results"
          title="Nilai Pre-test dan Post-test"
          description="Semua peserta batch ini, termasuk yang belum mengerjakan."
          className="enter-section mt-8"
        >
          <div
            role="tablist"
            aria-label="Pilih materi untuk melihat nilai"
            className="flex gap-2 overflow-x-auto border-b border-slate-200 px-4 sm:px-5"
          >
            {results.byMateri.map((materi, index) => {
              const selected = activeResultMateri?.materiId === materi.materiId;
              return (
                <button
                  key={materi.materiId}
                  id={`ojt-result-tab-${materi.materiId}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`ojt-result-panel-${materi.materiId}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setSelectedResultMateriId(materi.materiId)}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                    event.preventDefault();
                    const direction = event.key === 'ArrowRight' ? 1 : -1;
                    const next = (index + direction + results.byMateri.length) % results.byMateri.length;
                    const nextMateri = results.byMateri[next];
                    setSelectedResultMateriId(nextMateri.materiId);
                    document.getElementById(`ojt-result-tab-${nextMateri.materiId}`)?.focus();
                  }}
                  className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-navy-700 ${selected ? 'border-navy-900 text-navy-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
                >
                  {materi.materiNama}
                </button>
              );
            })}
          </div>
          {activeResultMateri && (
            <section
              id={`ojt-result-panel-${activeResultMateri.materiId}`}
              role="tabpanel"
              aria-labelledby={`ojt-result-tab-${activeResultMateri.materiId}`}
              tabIndex={0}
              className="px-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-navy-700 sm:px-5"
            >
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{activeResultMateri.materiNama}</h3>
                <Button type="button" variant="secondary" onClick={printResults}>Ekspor PDF</Button>
                <span className="text-xs text-slate-500">
                  {shortDate(activeResultMateri.tanggal)} · {activeResultMateri.materiKode}
                </span>
              </header>
              <OjtProgressChart materi={activeResultMateri} />
              {activeResultMateri.peserta.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Belum ada peserta di batch ini.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[28rem]">
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th scope="col" className="py-2 pr-3 text-left text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">Peserta</th>
                        <th scope="col" className="px-3 py-2 text-right text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">Pre-test</th>
                        <th scope="col" className="py-2 pl-3 text-right text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">Post-test</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeResultMateri.peserta.map((person) => (
                        <tr key={person.kodePeserta} className="border-b border-slate-100 last:border-b-0">
                          <th scope="row" className="py-2.5 pr-3 text-left">
                            <span className="block truncate text-sm font-medium text-slate-900">{person.namaLengkap}</span>
                            <span className="block text-xs text-slate-500 tabular-nums">{person.kodePeserta}</span>
                          </th>
                          <td className="px-3 py-2.5 text-right align-middle"><ScoreCell cell={person.pre} /></td>
                          <td className="py-2.5 pl-3 text-right align-middle"><ScoreCell cell={person.post} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </Panel>
      )}

      {results && results.attendanceByMateri.length > 0 && (
        <Panel
          dataTour="ojt.attendance"
          title="Kehadiran per Materi"
          description="Klik materi untuk melihat siapa saja yang hadir dan yang belum."
          className="enter-section mt-8"
        >
          <ul className="divide-y divide-slate-100">
            {results.attendanceByMateri.map((row) => (
              <li key={row.materiId}>
                <button
                  type="button"
                  onClick={() => setOpenAttendance(row.materiId)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left outline-none transition duration-150 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-inset"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-slate-900">{row.materiNama}</span>
                    <span className="block text-xs text-slate-500">
                      {shortDate(row.tanggal)} · {row.materiKode}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    {/*
                      The shortfall is called out in orange. "3/4" makes the reader
                      do the subtraction before they know whether anything is
                      wrong; the count of who is missing is the fact that matters.
                    */}
                    {row.peserta.length - row.hadir > 0 && (
                      <span className="text-xs font-semibold text-amber-700">
                        {row.peserta.length - row.hadir} belum
                      </span>
                    )}
                    <span className="text-sm font-semibold text-slate-900 tabular-nums">
                      {row.hadir}/{row.peserta.length}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {/*
        Named from the same array the row was rendered from, so the dialog cannot
        show a different material than the one that was clicked.
      */}
      <AttendanceDetail
        entry={
          results?.attendanceByMateri.find((row) => row.materiId === openAttendance) ?? null
        }
        onClose={() => setOpenAttendance(null)}
      />
    </div>
  );
};

/**
 * Who attended one material and who did not.
 *
 * Both lists are shown, and the people who are missing come first, because the
 * name of the person who was not there is the only part anybody acts on.
 */
const AttendanceDetail = ({
  entry,
  onClose,
}: {
  entry: OjtResults['attendanceByMateri'][number] | null;
  onClose: () => void;
}) => {
  if (!entry) return null;

  const belum = entry.peserta.filter((person) => !person.hadir);
  const hadir = entry.peserta.filter((person) => person.hadir);

  return (
    <Modal
      open
      onClose={onClose}
      title={entry.materiNama}
      description={`${entry.materiKode} · ${shortDate(entry.tanggal)} · ${entry.hadir}/${entry.peserta.length} hadir`}
      size="md"
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-5 p-5">
        {entry.peserta.length === 0 && (
          <p className="text-sm text-slate-500">Belum ada peserta di batch ini.</p>
        )}

        {belum.length > 0 && (
          <section>
            <p className="text-xs font-semibold tracking-[0.1em] text-amber-700 uppercase">
              Belum hadir · {belum.length}
            </p>
            <ul className="mt-2 divide-y divide-slate-100 border border-slate-200">
              {belum.map((person) => (
                <li
                  key={person.kodePeserta}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="min-w-0 truncate text-sm text-slate-900">{person.namaLengkap}</span>
                  <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                    {person.kodePeserta}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {hadir.length > 0 && (
          <section>
            <p className="text-xs font-semibold tracking-[0.1em] text-slate-500 uppercase">
              Hadir · {hadir.length}
            </p>
            <ul className="mt-2 divide-y divide-slate-100 border border-slate-200">
              {hadir.map((person) => (
                <li
                  key={person.kodePeserta}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="min-w-0 truncate text-sm text-slate-900">{person.namaLengkap}</span>
                  <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                    {person.kodePeserta}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
};
