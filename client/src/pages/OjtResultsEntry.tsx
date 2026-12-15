import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { OjtAssessmentSummary } from '@training/contracts';
import { useAuth } from '../auth/AuthContext.js';
import { ApiRequestError } from '../api/auth.js';
import {
  fetchOjtAssessment,
  fetchOjtAttendanceSheet,
  fetchOjtFeedbackSheet,
  fetchOjtScoreSheet,
  saveOjtAttendanceSheet,
  saveOjtFeedbackSheet,
  saveOjtScoreSheet,
} from '../api/ojt.js';
import { ResultsEntry, type ResultsEntryApi } from '../components/ResultsEntry.js';
import { EmptyState, selectClass } from '../components/ui/index.js';
import { shortDate } from '../lib/date.js';

const linkClass =
  'text-sm font-semibold text-slate-900 underline underline-offset-4 outline-none transition duration-150 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2';

/**
 * OJT: participants are new hires without a NIP yet, identified by their OJT
 * code. Everything is per material, because each material has its own test,
 * its own day, and its own attendance.
 */
export const OjtResultsEntry = () => {
  const { batchId } = useParams();
  const id = Number(batchId);
  const [params, setParams] = useSearchParams();
  const { session, signOut } = useAuth();
  const [materials, setMaterials] = useState<OjtAssessmentSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session || !Number.isInteger(id)) return;
    fetchOjtAssessment(session.accessToken, id).then(setMaterials).catch((err: unknown) => {
      if (err instanceof ApiRequestError && err.status === 401) signOut();
      else setError(err instanceof ApiRequestError ? err.message : 'Jadwal materi gagal dimuat.');
    });
  }, [id, session, signOut]);

  // An unknown ?materi= (old link, removed schedule) falls back to the first material.
  const materi = materials?.find((item) => item.materiId === Number(params.get('materi'))) ?? materials?.[0] ?? null;
  const materiId = materi?.materiId ?? 0;

  const api = useMemo<ResultsEntryApi>(() => ({
    loadScores: async (token, phase) => {
      const sheet = await fetchOjtScoreSheet(token, id, materiId, phase);
      return { pg: sheet.pg, essay: sheet.essay, participants: sheet.participants };
    },
    saveScores: (token, phase, pesertaId, body) => saveOjtScoreSheet(token, id, materiId, pesertaId, { phase, ...body }),
    loadFeedback: async (token) => (await fetchOjtFeedbackSheet(token, id, materiId)).participants,
    saveFeedback: (token, pesertaId, body) => saveOjtFeedbackSheet(token, id, materiId, pesertaId, body),
    loadAttendance: async (token) => (await fetchOjtAttendanceSheet(token, id, materiId)).participants,
    saveAttendance: (token, entries) =>
      saveOjtAttendanceSheet(token, id, materiId, entries.map((entry) => ({ pesertaId: Number(entry.id), status: entry.status }))),
    attendanceOptions: [
      { value: 'hadir', label: 'Hadir' },
      { value: 'izin', label: 'Izin' },
      { value: 'tidak_hadir', label: 'Tidak hadir' },
    ],
  }), [id, materiId]);

  const back = <Link to={`/ojt/${id}`} className={linkClass}>Kembali ke Batch OJT</Link>;

  if (error || (materials && materials.length === 0)) {
    return (
      <div data-surface="saas">
        {back}
        <div className="mt-6 surface-card">
          <EmptyState title="Belum ada materi terjadwal" description={error || 'Susun jadwal materi batch ini terlebih dahulu.'} />
        </div>
      </div>
    );
  }
  if (!materials || !materi) return <div data-surface="saas"><p className="text-sm text-slate-500">Memuat jadwal materi...</p></div>;

  return (
    <ResultsEntry
      api={api}
      scopeKey={`${id}:${materiId}`}
      header={
        <>
          {back}
          <h1 className="mt-4 text-2xl font-semibold tracking-[-0.04em] text-slate-900 sm:text-3xl">Catat Hasil OJT</h1>
          <p className="mt-1.5 text-sm text-slate-500">Salin daftar hadir, lembar jawaban, dan formulir feedback per materi.</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="ojt-materi" className="block text-xs font-semibold text-slate-700">Materi</label>
              <select
                id="ojt-materi"
                value={materiId}
                onChange={(e) => setParams({ materi: e.target.value })}
                className={`${selectClass()} mt-2`}
              >
                {materials.map((item) => (
                  <option key={item.materiId} value={item.materiId}>
                    {shortDate(item.tanggal)} · {item.materiNama}
                  </option>
                ))}
              </select>
            </div>
            <Link to={`/ojt/${id}/cetak?materi=${materiId}`} className={`${linkClass} mb-3`}>Cetak lembar kosong</Link>
          </div>
        </>
      }
    />
  );
};
