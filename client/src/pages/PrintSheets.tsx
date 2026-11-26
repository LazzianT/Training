import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { FEEDBACK_ASPECTS, type EventDetail } from '@training/contracts';
import { useAuth } from '../auth/AuthContext.js';
import { ApiRequestError } from '../api/auth.js';
import { fetchEvent, fetchScoreSheet } from '../api/events.js';
import { fetchOjtAttendanceSheet, fetchOjtScoreSheet, type OjtSheetContext } from '../api/ojt.js';
import type { SheetQuestions } from '../components/ResultsEntry.js';
import { Button, Segmented } from '../components/ui/index.js';

/*
  Blank paper for the paper flow: what participants fill in during the session
  and what HR later copies into "Catat Hasil". The answer key is never printed.
  Each participant's answer sheet and feedback form start on their own page, with
  the name already on it, so a loose sheet can always be matched back.
*/

type Doc = 'soal' | 'jawaban' | 'hadir' | 'feedback';
type Person = { code: string; name: string; department: string | null };
type Meta = { title: string; lines: string[]; codeLabel: string };

const linkClass =
  'text-sm font-semibold text-slate-900 underline underline-offset-4 outline-none transition duration-150 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2';

const Sheet = ({ children, breakBefore }: { children: ReactNode; breakBefore?: boolean }) => (
  <article
    className="mx-auto mb-6 max-w-[48rem] border border-slate-200 bg-white px-10 py-9 text-slate-900 print:mb-0 print:max-w-none print:border-0 print:px-0 print:py-0"
    style={breakBefore ? { breakBefore: 'page' } : undefined}
  >
    {children}
  </article>
);

const SheetHeader = ({ meta, heading, person }: { meta: Meta; heading: string; person?: Person }) => (
  <header className="border-b-2 border-slate-900 pb-3">
    <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-500 uppercase">PT Braja Mukti Cakra · Human Capital</p>
    <h1 className="mt-1 text-xl font-semibold">{heading}</h1>
    <p className="mt-0.5 text-sm">{meta.title}</p>
    <p className="text-xs text-slate-600">{meta.lines.join(' · ')}</p>
    {person && (
      <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-y-1 text-sm">
        <dt className="text-slate-600">Nama</dt><dd className="font-semibold">{person.name}</dd>
        <dt className="text-slate-600">{meta.codeLabel}</dt><dd className="tabular-nums">{person.code}</dd>
      </dl>
    )}
  </header>
);

const Lines = ({ count }: { count: number }) => (
  <div aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div key={index} className="h-7 border-b border-slate-300" />)}
  </div>
);

const SignOff = ({ left, right }: { left: string; right: string }) => (
  <div className="mt-10 grid grid-cols-2 gap-10 text-sm" style={{ breakInside: 'avoid' }}>
    {[left, right].map((label) => (
      <div key={label}>
        <p>{label}</p>
        <div className="mt-14 border-b border-slate-900" />
        <p className="mt-1 text-xs text-slate-600">Nama dan tanda tangan</p>
      </div>
    ))}
  </div>
);

const QuestionBook = ({ meta, questions, phase }: { meta: Meta; questions: SheetQuestions; phase: string }) => (
  <Sheet>
    <SheetHeader meta={meta} heading={`Lembar Soal ${phase}`} />
    <p className="mt-3 text-xs text-slate-600">Jawaban ditulis pada lembar jawaban. Lembar soal ini dikembalikan setelah tes.</p>
    <ol className="mt-4 grid gap-4">
      {questions.pg.map((q) => (
        <li key={`pg-${q.id}`} className="text-sm" style={{ breakInside: 'avoid' }}>
          <p><span className="font-semibold tabular-nums">{q.number}.</span> {q.text}</p>
          <ul className="mt-1 grid gap-0.5 pl-5">
            {(['A', 'B', 'C', 'D'] as const).map((key) => <li key={key}><span className="font-semibold">{key}.</span> {q.options[key]}</li>)}
          </ul>
        </li>
      ))}
      {questions.essay.map((q) => (
        <li key={`essay-${q.id}`} className="text-sm" style={{ breakInside: 'avoid' }}>
          <p><span className="font-semibold tabular-nums">{q.number}.</span> {q.text} <span className="text-xs text-slate-600">(essay, maks. {q.maxPoint ?? '-'} poin)</span></p>
        </li>
      ))}
    </ol>
  </Sheet>
);

const AnswerSheet = ({ meta, questions, person, phase, first }: { meta: Meta; questions: SheetQuestions; person: Person; phase: string; first: boolean }) => (
  <Sheet breakBefore={!first}>
    <SheetHeader meta={meta} heading={`Lembar Jawaban ${phase}`} person={person} />
    {questions.pg.length > 0 && (
      <section className="mt-5">
        <p className="text-sm font-semibold">Pilihan ganda — lingkari satu jawaban</p>
        <ol className="mt-2 grid grid-cols-2 gap-x-8 gap-y-1.5 text-sm sm:grid-cols-3 print:grid-cols-3">
          {questions.pg.map((q) => (
            <li key={q.id} className="flex items-center gap-2">
              <span className="w-6 text-right font-semibold tabular-nums">{q.number}.</span>
              {(['A', 'B', 'C', 'D'] as const).map((key) => (
                <span key={key} className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-500 text-xs">{key}</span>
              ))}
            </li>
          ))}
        </ol>
      </section>
    )}
    {questions.essay.map((q) => (
      <section key={q.id} className="mt-5" style={{ breakInside: 'avoid' }}>
        <div className="flex items-baseline justify-between gap-4 text-sm">
          <p><span className="font-semibold tabular-nums">{q.number}.</span> {q.text}</p>
          <p className="shrink-0 text-xs">Nilai: ______ / {q.maxPoint ?? '-'}</p>
        </div>
        <Lines count={6} />
      </section>
    ))}
    <SignOff left="Peserta" right="Dikoreksi oleh (Human Capital)" />
  </Sheet>
);

const AttendanceSheet = ({ meta, people }: { meta: Meta; people: Person[] }) => (
  <Sheet>
    <SheetHeader meta={meta} heading="Daftar Hadir" />
    <table className="mt-4 w-full border-collapse text-sm">
      <thead>
        <tr>
          {['No', meta.codeLabel, 'Nama', 'Departemen', 'Tanda tangan'].map((label) => (
            <th key={label} scope="col" className="border border-slate-500 px-2 py-1.5 text-left text-xs font-semibold">{label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {people.map((person, index) => (
          <tr key={person.code} style={{ breakInside: 'avoid' }}>
            <td className="w-10 border border-slate-500 px-2 py-3 tabular-nums">{index + 1}</td>
            <td className="w-28 border border-slate-500 px-2 py-3 tabular-nums">{person.code}</td>
            <td className="border border-slate-500 px-2 py-3">{person.name}</td>
            <td className="w-36 border border-slate-500 px-2 py-3">{person.department ?? ''}</td>
            <td className="w-40 border border-slate-500 px-2 py-3" />
          </tr>
        ))}
      </tbody>
    </table>
    <SignOff left="Pengisi acara" right="Dicatat oleh (Human Capital)" />
  </Sheet>
);

const FeedbackForm = ({ meta, person, first }: { meta: Meta; person: Person; first: boolean }) => (
  <Sheet breakBefore={!first}>
    <SheetHeader meta={meta} heading="Formulir Feedback Training" person={person} />
    <p className="mt-3 text-xs text-slate-600">Beri tanda silang (X) pada satu angka. 1 = kurang, 5 = sangat baik.</p>
    <table className="mt-3 w-full border-collapse text-sm">
      <thead>
        <tr>
          <th scope="col" className="border border-slate-500 px-2 py-1.5 text-left text-xs font-semibold">Aspek</th>
          {[1, 2, 3, 4, 5].map((score) => <th key={score} scope="col" className="w-10 border border-slate-500 py-1.5 text-center text-xs font-semibold">{score}</th>)}
        </tr>
      </thead>
      <tbody>
        {FEEDBACK_ASPECTS.map((aspect) => (
          <tr key={aspect.code}>
            <td className="border border-slate-500 px-2 py-2">{aspect.label}</td>
            {[1, 2, 3, 4, 5].map((score) => <td key={score} className="border border-slate-500" />)}
          </tr>
        ))}
      </tbody>
    </table>
    <p className="mt-4 text-sm font-semibold">Komentar dan saran</p>
    <Lines count={4} />
  </Sheet>
);

type Loaded = { meta: Meta; people: Person[]; questions: SheetQuestions | null; questionError: string };

const PrintSheets = ({ back, load, scopeKey }: { back: ReactNode; load: (token: string) => Promise<Loaded>; scopeKey: string }) => {
  const { session, signOut } = useAuth();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const doc = (['soal', 'jawaban', 'hadir', 'feedback'] as Doc[]).find((item) => item === params.get('lembar')) ?? 'hadir';
  const phase = params.get('fase') === 'post' ? 'Post-test' : 'Pre-test';

  useEffect(() => {
    if (!session) return;
    let stale = false;
    setData(null);
    setError('');
    load(session.accessToken).then((next) => { if (!stale) setData(next); }).catch((err: unknown) => {
      if (stale) return;
      if (err instanceof ApiRequestError && err.status === 401) signOut();
      else setError(err instanceof ApiRequestError ? err.message : 'Data lembar gagal dimuat.');
    });
    return () => { stale = true; };
    // scopeKey stands in for the inputs `load` closes over.
  }, [scopeKey, session, signOut]);

  const set = (key: string, value: string) => { const next = new URLSearchParams(params); next.set(key, value); setParams(next); };
  const needsQuestions = doc === 'soal' || doc === 'jawaban';

  const body = useMemo(() => {
    if (!data) return null;
    if (needsQuestions && !data.questions) {
      return <p className="border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 print:hidden">{data.questionError}</p>;
    }
    if (doc === 'soal' && data.questions) return <QuestionBook meta={data.meta} questions={data.questions} phase={phase} />;
    if (doc === 'jawaban' && data.questions) {
      return data.people.map((person, index) => (
        <AnswerSheet key={person.code} meta={data.meta} questions={data.questions!} person={person} phase={phase} first={index === 0} />
      ));
    }
    if (doc === 'feedback') return data.people.map((person, index) => <FeedbackForm key={person.code} meta={data.meta} person={person} first={index === 0} />);
    return <AttendanceSheet meta={data.meta} people={data.people} />;
  }, [data, doc, needsQuestions, phase]);

  return (
    <div data-surface="saas">
      <div className="mb-6 grid gap-4 border-b border-slate-200 pb-5 print:hidden">
        {back}
        <h1 className="text-2xl font-semibold tracking-[-0.04em] text-slate-900 sm:text-3xl">Cetak Lembar</h1>
        <div className="flex flex-wrap items-end gap-4">
          <Segmented<Doc>
            name="print-doc"
            legend="Lembar"
            value={doc}
            onChange={(value) => set('lembar', value)}
            options={[
              { value: 'hadir', label: 'Daftar hadir' },
              { value: 'soal', label: 'Soal' },
              { value: 'jawaban', label: 'Lembar jawaban' },
              { value: 'feedback', label: 'Feedback' },
            ]}
          />
          {needsQuestions && (
            <Segmented<'pre' | 'post'>
              name="print-phase"
              legend="Fase"
              value={params.get('fase') === 'post' ? 'post' : 'pre'}
              onChange={(value) => set('fase', value)}
              options={[{ value: 'pre', label: 'Pre-test' }, { value: 'post', label: 'Post-test' }]}
            />
          )}
          <Button type="button" disabled={!data || (needsQuestions && !data.questions)} onClick={() => window.print()}>Cetak</Button>
        </div>
        {data && (
          <p className="text-xs text-slate-500">
            {doc === 'jawaban' || doc === 'feedback' ? `${data.people.length} lembar, satu per peserta, nama sudah tercetak.` : `${data.people.length} peserta.`}
          </p>
        )}
      </div>
      {error ? <p role="alert" className="border border-red-500 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>
        : !data ? <p className="text-sm text-slate-500">Memuat lembar...</p> : body}
    </div>
  );
};

const questionsOrNull = async (fetcher: () => Promise<SheetQuestions>) => {
  try { return { questions: await fetcher(), questionError: '' }; }
  catch (err) {
    if (err instanceof ApiRequestError && err.status === 401) throw err;
    return { questions: null, questionError: err instanceof ApiRequestError ? err.message : 'Soal gagal dimuat.' };
  }
};

export const EventPrintSheets = () => {
  const { id } = useParams();
  const eventId = Number(id);
  const load = async (token: string): Promise<Loaded> => {
    const event: EventDetail = await fetchEvent(token, eventId);
    const q = await questionsOrNull(async () => { const s = await fetchScoreSheet(token, eventId, 'pre'); return { pg: s.pg, essay: s.essay }; });
    return {
      meta: {
        title: event.judul,
        lines: [event.tgl, `${event.waktuMulai.slice(0, 5)}–${event.waktuSelesai.slice(0, 5)}`, event.ruangNama ?? '', event.pengisiAcara ? `Pengisi: ${event.pengisiAcara}` : ''].filter(Boolean),
        codeLabel: 'NIP',
      },
      people: event.participants.map((p) => ({ code: p.nip, name: p.name ?? p.nip, department: p.department ?? null })),
      ...q,
    };
  };
  return <PrintSheets scopeKey={String(eventId)} load={load} back={<Link to={`/events/${eventId}/hasil`} className={linkClass}>Kembali ke Catat Hasil</Link>} />;
};

export const OjtPrintSheets = () => {
  const { batchId } = useParams();
  const [params] = useSearchParams();
  const id = Number(batchId);
  const materiId = Number(params.get('materi'));
  const load = async (token: string): Promise<Loaded> => {
    const attendance = await fetchOjtAttendanceSheet(token, id, materiId);
    const c: OjtSheetContext = attendance.context;
    const q = await questionsOrNull(async () => { const s = await fetchOjtScoreSheet(token, id, materiId, 'pre'); return { pg: s.pg, essay: s.essay }; });
    return {
      meta: { title: `${c.materiNama} — ${c.batchJudul}`, lines: [c.batchKode, c.tanggal, c.lokasi ?? ''].filter(Boolean), codeLabel: 'Kode peserta' },
      people: attendance.participants.map((p) => ({ code: p.code, name: p.name, department: null })),
      ...q,
    };
  };
  return <PrintSheets scopeKey={`${id}:${materiId}`} load={load} back={<Link to={`/ojt/${id}/hasil?materi=${materiId}`} className={linkClass}>Kembali ke Catat Hasil OJT</Link>} />;
};
