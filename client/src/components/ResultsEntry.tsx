import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FEEDBACK_ASPECTS } from '@training/contracts';
import { ApiRequestError } from '../api/auth.js';
import { useBlocker } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';
import { Button, EmptyState, Panel, Segmented, inputClass, textareaClass } from './ui/index.js';
import { RatingScale } from './RatingScale.js';
import { useConfirm } from './ConfirmDialog.js';

/*
  The paper flow, shared by regular training and OJT. Participants write on paper;
  HR copies each sheet in here. What HR saves replaces anything the participant
  submitted over QR, because the paper in HR's hands is the record.

  The page owns the API; this component only knows the sheet shapes below.
*/

export type Phase = 'pre' | 'post';
export type Choice = 'A' | 'B' | 'C' | 'D';
/** admin: typed in by HR from paper. self: submitted by the participant. null: nothing yet. */
export type EntrySource = 'admin' | 'self' | null;

type Person = { id: string; code: string; name: string; source: EntrySource; recordedBy: string | null };

export type SheetPerson = Person & {
  recordedAt: string | null;
  answers: Record<string, Choice>;
  essayScores: Record<string, number | null>;
};
export type SheetQuestions = {
  pg: { id: number; number: number; text: string; options: Record<Choice, string>; correct: Choice; point: number }[];
  essay: { id: number; number: number; text: string; maxPoint: number | null }[];
};
export type GenericScoreSheet = SheetQuestions & { participants: SheetPerson[] };
export type FeedbackPerson = Person & { scores: Record<string, number | null>; comment: string | null };
export type AttendancePerson = Person & { status: string | null; recordedAt: string | null };

export type ScoreBody = {
  pg: { questionId: number; answer: Choice | null }[];
  essay: { questionId: number; score: number | null }[];
};

export type ResultsEntryApi = {
  loadScores: (token: string, phase: Phase) => Promise<GenericScoreSheet>;
  saveScores: (token: string, phase: Phase, id: string, body: ScoreBody) => Promise<unknown>;
  loadFeedback: (token: string) => Promise<FeedbackPerson[]>;
  saveFeedback: (token: string, id: string, body: { entries: { aspect: string; score: number }[]; comment: string | null }) => Promise<unknown>;
  loadAttendance: (token: string) => Promise<AttendancePerson[]>;
  saveAttendance: (token: string, entries: { id: string; status: string }[]) => Promise<unknown>;
  /** The statuses this chain stores, first one is "present". */
  attendanceOptions: { value: string; label: string }[];
};

type Tab = 'absensi' | Phase | 'feedback';
const CHOICES: Choice[] = ['A', 'B', 'C', 'D'];

const StatusChip = ({ source, incomplete, label }: { source: EntrySource; incomplete?: boolean; label?: string }) => {
  const [text, tone] = !source
    ? ['Belum dicatat', 'border-slate-200 text-slate-500']
    : incomplete
      ? ['Belum lengkap', 'border-amber-300 bg-amber-50 text-amber-800']
      : source === 'admin'
        ? [label ?? 'Dicatat HR', 'border-emerald-300 bg-emerald-50 text-emerald-800']
        : [label ?? 'Diisi peserta', 'border-sky-300 bg-sky-50 text-sky-800'];
  return <span className={`shrink-0 border px-1.5 py-0.5 text-[11px] font-medium ${tone}`}>{text}</span>;
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString('id-ID') : '-');
const parseScore = (raw: string | undefined) => Number((raw ?? '').trim().replace(',', '.'));

/** "BCA-D" <-> answers in question order. '-', '.', or space marks a blank. */
const toQuick = (sheet: SheetQuestions, answers: Record<number, Choice | null>) =>
  sheet.pg.map((question) => answers[question.id] ?? '-').join('');

const DISCARD = {
  title: 'Buang isian yang belum disimpan?',
  description: 'Isian di layar ini belum disimpan dan akan hilang.',
  confirmLabel: 'Buang isian',
};

const errorText = (error: unknown, fallback: string) => (error instanceof ApiRequestError ? error.message : fallback);

export const ResultsEntry = ({ api, header, scopeKey }: { api: ResultsEntryApi; header: ReactNode; scopeKey: string }) => {
  const { session, signOut } = useAuth();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('absensi');
  const [sheet, setSheet] = useState<GenericScoreSheet | null>(null);
  const [feedback, setFeedback] = useState<FeedbackPerson[] | null>(null);
  const [attendance, setAttendance] = useState<AttendancePerson[] | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<number, Choice | null>>({});
  const [essay, setEssay] = useState<Record<number, string>>({});
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [comment, setComment] = useState('');
  const [quick, setQuick] = useState('');
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [dirty, setDirty] = useState(false);
  // Only the newest load may write state: a slow answer for the previous tab or material is dropped.
  const loadSeq = useRef(0);
  // A refreshed token must not reload the sheet and wipe what HR is typing.
  const tokenRef = useRef(session?.accessToken);
  tokenRef.current = session?.accessToken;
  const signedIn = Boolean(session);

  const fail = useCallback((error: unknown, fallback: string) => {
    if (error instanceof ApiRequestError && error.status === 401) { signOut(); return; }
    setMessage({ text: errorText(error, fallback), tone: 'error' });
  }, [signOut]);

  const load = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return;
    const seq = ++loadSeq.current;
    const fresh = () => seq === loadSeq.current;
    setLoadError('');
    try {
      if (tab === 'feedback') {
        const rows = await api.loadFeedback(token);
        if (fresh()) setFeedback(rows);
      } else if (tab === 'absensi') {
        const rows = await api.loadAttendance(token);
        if (!fresh()) return;
        setAttendance(rows);
        setMarks(Object.fromEntries(rows.flatMap((row) => (row.status ? [[row.id, row.status]] : []))));
      } else {
        const next = await api.loadScores(token, tab);
        if (fresh()) setSheet(next);
      }
    } catch (error) {
      if (!fresh()) return;
      if (error instanceof ApiRequestError && error.status === 401) { signOut(); return; }
      setLoadError(errorText(error, 'Lembar hasil gagal dimuat.'));
    }
  }, [api, signedIn, signOut, tab]);

  // A new tab or a new scope (another material) starts clean.
  useEffect(() => {
    setSheet(null); setFeedback(null); setAttendance(null); setSelected(null); setMessage(null); setDirty(false);
    void load();
  }, [load, scopeKey]);

  const people = useMemo(() => {
    const list: (Person & { incomplete: boolean })[] = tab === 'feedback'
      ? (feedback ?? []).map((row) => ({ ...row, incomplete: false }))
      : tab === 'absensi'
        ? (attendance ?? []).map((row) => ({ ...row, incomplete: false }))
        : (sheet?.participants ?? []).map((row) => ({
            ...row,
            incomplete: row.source !== null && (sheet?.essay ?? []).some((q) => row.essayScores[q.id] == null),
          }));
    const needle = search.trim().toLowerCase();
    return needle ? list.filter((row) => `${row.name} ${row.code}`.toLowerCase().includes(needle)) : list;
  }, [attendance, feedback, search, sheet, tab]);

  const scoreRow = tab === 'pre' || tab === 'post' ? sheet?.participants.find((row) => row.id === selected) ?? null : null;
  const feedbackRow = tab === 'feedback' ? feedback?.find((row) => row.id === selected) ?? null : null;

  // Start every form from what is stored, so re-opening a sheet shows what was saved.
  useEffect(() => {
    if (scoreRow && sheet) {
      const stored = Object.fromEntries(sheet.pg.map((q) => [q.id, scoreRow.answers[q.id] ?? null]));
      setAnswers(stored);
      setQuick(toQuick(sheet, stored));
      setEssay(Object.fromEntries(sheet.essay.map((q) => [q.id, scoreRow.essayScores[q.id] == null ? '' : String(scoreRow.essayScores[q.id])])));
    }
    if (feedbackRow) {
      setRatings(Object.fromEntries(Object.entries(feedbackRow.scores).filter(([, v]) => v != null)) as Record<string, number>);
      setComment(feedbackRow.comment ?? '');
    }
    setDirty(false);
  }, [selected, sheet, feedback]);

  const setAnswer = (questionId: number, choice: Choice | null) => {
    if (!sheet) return;
    const next = { ...answers, [questionId]: choice };
    setDirty(true);
    setAnswers(next);
    setQuick(toQuick(sheet, next));
  };

  const applyQuick = (raw: string) => {
    if (!sheet) return;
    const text = raw.toUpperCase().replace(/[^ABCD\-. ]/g, '').slice(0, sheet.pg.length);
    setQuick(text);
    setDirty(true);
    setAnswers(Object.fromEntries(sheet.pg.map((q, index) => {
      const char = text[index];
      return [q.id, char && CHOICES.includes(char as Choice) ? (char as Choice) : null];
    })));
  };

  const essayErrors = useMemo(() => {
    if (!sheet) return {} as Record<number, string>;
    return Object.fromEntries(sheet.essay.flatMap((q) => {
      if (!(essay[q.id] ?? '').trim()) return [];
      const value = parseScore(essay[q.id]);
      if (!Number.isFinite(value) || value < 0) return [[q.id, 'Nilai tidak valid.']];
      if (q.maxPoint !== null && value > q.maxPoint) return [[q.id, `Maksimum ${q.maxPoint}.`]];
      return [];
    })) as Record<number, string>;
  }, [essay, sheet]);

  const preview = useMemo(() => {
    if (!sheet) return null;
    const pg = sheet.pg.reduce((sum, q) => sum + (answers[q.id] === q.correct ? q.point : 0), 0);
    // An out-of-range value is flagged on the field and left out of the preview.
    const essayScore = sheet.essay.reduce((sum, q) => sum + (q.id in essayErrors ? 0 : parseScore(essay[q.id]) || 0), 0);
    const max = sheet.pg.reduce((sum, q) => sum + q.point, 0) + sheet.essay.reduce((sum, q) => sum + (q.maxPoint ?? 0), 0);
    const missingEssay = sheet.essay.filter((q) => !(essay[q.id] ?? '').trim()).length;
    const blank = sheet.pg.filter((q) => !answers[q.id]).length;
    return { score: pg + essayScore, max, percentage: max ? Math.round(((pg + essayScore) / max) * 100) : 0, missingEssay, blank };
  }, [answers, essay, essayErrors, sheet]);

  const advance = () => {
    const index = people.findIndex((row) => row.id === selected);
    const next = people.slice(index + 1).find((row) => !row.source) ?? people[index + 1];
    setSelected(next?.id ?? null);
  };

  const confirmOverride = (name: string, what: string) => confirm({
    title: `Timpa ${what} peserta?`,
    description: `${name} sudah mengisi ${what} sendiri. Isian dari lembar kertas akan menggantikannya, dan pencatatan ini tersimpan atas nama Anda.`,
    confirmLabel: 'Timpa dengan lembar kertas',
  });

  const saveScores = async (andNext: boolean) => {
    if (!session || !sheet || !scoreRow || saving || (tab !== 'pre' && tab !== 'post')) return;
    if (Object.keys(essayErrors).length) { setMessage({ text: 'Periksa kembali nilai essay.', tone: 'error' }); return; }
    if (scoreRow.source === 'self' && !await confirmOverride(scoreRow.name, 'jawaban')) return;
    setSaving(true); setMessage(null);
    try {
      await api.saveScores(session.accessToken, tab, scoreRow.id, {
        pg: sheet.pg.map((q) => ({ questionId: q.id, answer: answers[q.id] ?? null })),
        essay: sheet.essay.map((q) => ({ questionId: q.id, score: (essay[q.id] ?? '').trim() ? parseScore(essay[q.id]) : null })),
      });
      const name = scoreRow.name;
      await load();
      if (andNext) advance();
      setMessage({ text: `Nilai ${name} tersimpan${preview?.missingEssay ? ', essay belum lengkap' : ''}.`, tone: 'info' });
    } catch (error) { fail(error, 'Nilai gagal disimpan.'); }
    finally { setSaving(false); }
  };

  const saveFeedback = async (andNext: boolean) => {
    if (!session || !feedbackRow || saving) return;
    const entries = Object.entries(ratings).map(([aspect, score]) => ({ aspect, score }));
    if (!entries.length) { setMessage({ text: 'Isi minimal satu aspek penilaian.', tone: 'error' }); return; }
    if (feedbackRow.source === 'self' && !await confirmOverride(feedbackRow.name, 'feedback')) return;
    setSaving(true); setMessage(null);
    try {
      await api.saveFeedback(session.accessToken, feedbackRow.id, { entries, comment: comment.trim() || null });
      const name = feedbackRow.name;
      await load();
      if (andNext) advance();
      setMessage({ text: `Feedback ${name} tersimpan.`, tone: 'info' });
    } catch (error) { fail(error, 'Feedback gagal disimpan.'); }
    finally { setSaving(false); }
  };

  const changedMarks = (attendance ?? []).filter((row) => marks[row.id] && marks[row.id] !== row.status);

  const unsaved = dirty || (tab === 'absensi' && changedMarks.length > 0);

  // Leaving the page (another material, the sidebar, a link) asks too; so does closing the window.
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    unsaved && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirm(DISCARD).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker, confirm]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // Typed answers live only on screen until saved, so leaving them asks first.
  const leave = async () => !unsaved || confirm(DISCARD);
  const changeTab = async (next: Tab) => { if (next !== tab && await leave()) setTab(next); };
  const pick = async (id: string) => { if (id !== selected && await leave()) { setSelected(id); setMessage(null); } };

  const saveAttendance = async () => {
    if (!session || saving) return;
    if (!changedMarks.length) { setMessage({ text: 'Belum ada perubahan kehadiran.', tone: 'error' }); return; }
    setSaving(true); setMessage(null);
    try {
      await api.saveAttendance(session.accessToken, changedMarks.map((row) => ({ id: row.id, status: marks[row.id] })));
      await load();
      setMessage({ text: `Kehadiran ${changedMarks.length} peserta tersimpan.`, tone: 'info' });
    } catch (error) { fail(error, 'Absensi gagal disimpan. Pilihan tetap tersimpan di layar.'); }
    finally { setSaving(false); }
  };

  const recorded = people.filter((row) => row.source).length;
  const current = scoreRow ?? feedbackRow;
  const notice = message && (
    <p role={message.tone === 'error' ? 'alert' : 'status'} className={message.tone === 'error' ? 'border border-red-500 bg-red-50 px-3 py-2.5 text-sm text-red-700' : 'border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700'}>
      {message.text}
    </p>
  );
  const present = api.attendanceOptions[0].value;

  return (
    <div data-surface="saas">
      <header className="enter-section flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0">{header}</div>
        <Segmented<Tab>
          name="result-tab"
          legend="Lembar"
          value={tab}
          onChange={(next) => { void changeTab(next); }}
          options={[
            { value: 'absensi', label: 'Absensi' },
            { value: 'pre', label: 'Pre-test' },
            { value: 'post', label: 'Post-test' },
            { value: 'feedback', label: 'Feedback' },
          ]}
        />
      </header>

      {loadError ? (
        <div className="mt-6 surface-card">
          <EmptyState title="Lembar belum bisa dibuka" description={loadError} />
        </div>
      ) : tab === 'absensi' ? (
        <Panel
          title="Daftar Hadir"
          description={`${recorded} dari ${people.length} sudah tercatat. Salin dari daftar hadir yang ditandatangani peserta.`}
          className="mt-6"
          action={
            <Button type="button" variant="secondary" className="h-9 px-3 text-xs"
              onClick={() => setMarks(Object.fromEntries((attendance ?? []).map((row) => [row.id, marks[row.id] ?? present])))}>
              Tandai sisanya {api.attendanceOptions[0].label.toLowerCase()}
            </Button>
          }
        >
          {message && <div className="border-b border-slate-200 p-4">{notice}</div>}
          {attendance === null ? (
            <p className="p-5 text-sm text-slate-500">Memuat daftar hadir...</p>
          ) : attendance.length === 0 ? (
            <EmptyState title="Belum ada peserta" description="Tambahkan peserta terlebih dahulu." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {attendance.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-900">{row.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {row.code}
                      {row.source === 'admin' && row.recordedBy && ` · dicatat NIP ${row.recordedBy}`}
                      {row.source === 'self' && ' · absen mandiri'}
                    </p>
                  </div>
                  <div role="radiogroup" aria-label={`Kehadiran ${row.name}`} className="flex gap-1">
                    {api.attendanceOptions.map((option) => {
                      const on = marks[row.id] === option.value;
                      return (
                        <button key={option.value} type="button" role="radio" aria-checked={on}
                          onClick={() => setMarks({ ...marks, [row.id]: option.value })}
                          className={`h-9 px-3 text-xs font-semibold outline-none transition duration-150 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 ${
                            on ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-900'
                          }`}>
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
            <p className="text-xs text-slate-500">{changedMarks.length} perubahan belum disimpan.</p>
            <Button type="button" disabled={saving || !changedMarks.length} onClick={saveAttendance}>
              {saving ? 'Menyimpan...' : 'Simpan Absensi'}
            </Button>
          </div>
        </Panel>
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <Panel title="Peserta" description={`${recorded} dari ${people.length} sudah tercatat.`}>
            <div className="border-b border-slate-200 p-3">
              <label htmlFor="result-search" className="sr-only">Cari peserta</label>
              <input id="result-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau kode" className={inputClass()} />
            </div>
            <ul className="max-h-[32rem] overflow-y-auto">
              {people.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => { void pick(row.id); }}
                    aria-current={row.id === selected}
                    className={`flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-left outline-none transition duration-150 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-inset ${
                      row.id === selected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-slate-900">{row.name}</span>
                      <span className="block text-xs text-slate-500 tabular-nums">{row.code}</span>
                    </span>
                    <StatusChip source={row.source} incomplete={row.incomplete} />
                  </button>
                </li>
              ))}
              {people.length === 0 && <li className="px-4 py-6 text-center text-xs text-slate-500">{sheet || feedback ? 'Tidak ada peserta.' : 'Memuat...'}</li>}
            </ul>
          </Panel>

          {!current ? (
            <div className="surface-card">
              <EmptyState title="Pilih peserta" description="Pilih nama peserta di sebelah kiri sesuai lembar yang sedang Anda pegang." />
              {message && <div className="px-5 pb-5">{notice}</div>}
            </div>
          ) : (
            <Panel title={current.name} description={current.code} action={<StatusChip source={current.source} />}>
              <div className="grid gap-5 p-5">
                {current.source === 'self' && (
                  <p className="border border-sky-300 bg-sky-50 px-3 py-2.5 text-sm text-sky-900">
                    Peserta sudah mengisi sendiri. Menyimpan akan menimpanya dengan isian lembar kertas.
                  </p>
                )}
                {current.source === 'admin' && (
                  <p className="text-xs text-slate-500">
                    Terakhir dicatat oleh NIP {current.recordedBy}{scoreRow ? ` pada ${when(scoreRow.recordedAt)}` : ''}.
                  </p>
                )}
                {notice}

                {scoreRow && sheet && (
                  <>
                    {sheet.pg.length > 0 && (
                      <section>
                        <label htmlFor="quick-answers" className="block text-xs font-semibold text-slate-700">Ketik cepat jawaban pilihan ganda</label>
                        <p className="mt-0.5 text-xs text-slate-500">Urut nomor soal. Gunakan tanda - untuk jawaban kosong.</p>
                        <input
                          id="quick-answers"
                          value={quick}
                          onChange={(e) => applyQuick(e.target.value)}
                          placeholder={'contoh: ' + 'BCAD-'.repeat(Math.ceil(sheet.pg.length / 5)).slice(0, sheet.pg.length)}
                          autoComplete="off"
                          spellCheck={false}
                          className={`${inputClass()} mt-2 font-mono tracking-[0.3em] uppercase`}
                        />
                        <ol className="mt-4 grid gap-2 sm:grid-cols-2">
                          {sheet.pg.map((q) => {
                            const value = answers[q.id] ?? null;
                            return (
                              <li key={q.id} className="flex items-center gap-3 border border-slate-200 px-3 py-2">
                                <span className="w-10 text-xs font-semibold text-slate-500 tabular-nums" title={q.text}>No. {q.number}</span>
                                <div role="radiogroup" aria-label={`Jawaban soal ${q.number}`} className="flex gap-1">
                                  {CHOICES.map((choice) => (
                                    <button
                                      key={choice}
                                      type="button"
                                      role="radio"
                                      aria-checked={value === choice}
                                      onClick={() => setAnswer(q.id, value === choice ? null : choice)}
                                      className={`h-9 w-9 text-sm font-semibold outline-none transition duration-150 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 ${
                                        value === choice ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-900'
                                      }`}
                                    >
                                      {choice}
                                    </button>
                                  ))}
                                </div>
                                <span className={`ml-auto text-xs font-semibold ${!value ? 'text-slate-400' : value === q.correct ? 'text-emerald-700' : 'text-red-700'}`}>
                                  {!value ? 'Kosong' : value === q.correct ? `+${q.point}` : 'Salah'}
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      </section>
                    )}

                    {sheet.essay.length > 0 && (
                      <section className="grid gap-3">
                        <p className="text-xs font-semibold text-slate-700">Nilai essay (koreksi lembar jawaban)</p>
                        {sheet.essay.map((q) => (
                          <div key={q.id} className="grid gap-2 border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center">
                            <label htmlFor={`essay-${q.id}`} className="text-sm text-slate-900">
                              <span className="font-semibold">No. {q.number}.</span> {q.text}
                            </label>
                            <div>
                              <div className="flex items-center gap-2">
                                <input
                                  id={`essay-${q.id}`}
                                  inputMode="decimal"
                                  value={essay[q.id] ?? ''}
                                  onChange={(e) => { setDirty(true); setEssay({ ...essay, [q.id]: e.target.value }); }}
                                  aria-invalid={Boolean(essayErrors[q.id])}
                                  placeholder="-"
                                  className={`${inputClass()} text-right tabular-nums`}
                                />
                                <span className="shrink-0 text-xs text-slate-500 tabular-nums">/ {q.maxPoint ?? '-'}</span>
                              </div>
                              {essayErrors[q.id] && <p className="mt-1 text-xs text-red-700">{essayErrors[q.id]}</p>}
                            </div>
                          </div>
                        ))}
                        <p className="text-xs text-slate-500">Kosongkan bila belum dikoreksi. Peserta akan ditandai belum lengkap, bukan bernilai nol.</p>
                      </section>
                    )}

                    {preview && (
                      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                        <p className="text-sm text-slate-700">
                          Skor <span className="font-semibold text-slate-900 tabular-nums">{preview.score} / {preview.max}</span>
                          <span className="ml-2 font-semibold text-slate-900 tabular-nums">({preview.percentage}%)</span>
                          {preview.blank > 0 && <span className="ml-2 text-xs text-slate-500">{preview.blank} PG kosong</span>}
                          {preview.missingEssay > 0 && <span className="ml-2 text-xs text-amber-800">{preview.missingEssay} essay belum dinilai</span>}
                        </p>
                        <div className="flex gap-2">
                          <Button type="button" variant="secondary" disabled={saving} onClick={() => saveScores(false)}>Simpan</Button>
                          <Button type="button" disabled={saving} onClick={() => saveScores(true)}>{saving ? 'Menyimpan...' : 'Simpan & Berikutnya'}</Button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {feedbackRow && (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      {FEEDBACK_ASPECTS.map((aspect) => (
                        <RatingScale
                          key={aspect.code}
                          legend={aspect.label}
                          value={ratings[aspect.code] ?? 0}
                          onChange={(score) => { setDirty(true); setRatings({ ...ratings, [aspect.code]: score }); }}
                          lowLabel="Kurang"
                          highLabel="Sangat baik"
                        />
                      ))}
                    </div>
                    <div>
                      <label htmlFor="feedback-comment" className="block text-xs font-semibold text-slate-700">Komentar peserta</label>
                      <textarea id="feedback-comment" value={comment} onChange={(e) => { setDirty(true); setComment(e.target.value); }} className={`${textareaClass()} mt-2`} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                      <p className="text-xs text-slate-500">{Object.keys(ratings).length} dari {FEEDBACK_ASPECTS.length} aspek terisi. Aspek yang tidak diisi di kertas boleh dibiarkan.</p>
                      <div className="flex gap-2">
                        <Button type="button" variant="secondary" disabled={saving} onClick={() => saveFeedback(false)}>Simpan</Button>
                        <Button type="button" disabled={saving} onClick={() => saveFeedback(true)}>{saving ? 'Menyimpan...' : 'Simpan & Berikutnya'}</Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
};
