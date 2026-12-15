import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext.js';
import { ApiRequestError } from '../api/auth.js';
import { deleteSchedule, fetchSchedules, saveSchedule, saveScheduleDate, type AnnualSchedule as Schedule } from '../api/schedule.js';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const DayPicker = ({ label, value, lastDay, firstDay, disabled, onChange }: { label: string; value: string; lastDay: number; firstDay: number; disabled: boolean; onChange: (day: number | null) => void }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const choose = (day: number | null) => { dialog.current?.close(); onChange(day); };
  return <div className="schedule-day">
    <button ref={trigger} type="button" className={`schedule-day-trigger${value ? ' is-set' : ''}`} aria-label={label} aria-haspopup="dialog" disabled={disabled} onClick={() => dialog.current?.showModal()}><span>{value || '-'}</span></button>
    <span className="schedule-day-print">{value || '-'}</span>
    <dialog ref={dialog} className="schedule-day-dialog" aria-label={`Pilih tanggal ${label}`} onClose={() => trigger.current?.focus()}>
      <div className="schedule-day-heading"><strong>{label}</strong><button type="button" onClick={() => dialog.current?.close()} aria-label="Tutup">×</button></div>
      <p>Pilih tanggal</p><div className="schedule-day-grid">{['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day) => <span className="schedule-weekday" key={day}>{day}</span>)}{Array.from({ length: lastDay }, (_, index) => <button type="button" key={index} style={index === 0 ? { gridColumnStart: firstDay + 1 } : undefined} className={Number(value) === index + 1 ? 'is-selected' : ''} aria-pressed={Number(value) === index + 1} onClick={() => choose(index + 1)}>{index + 1}</button>)}</div>
      <button type="button" className="schedule-day-clear" onClick={() => choose(null)}>Kosongkan tanggal</button>
    </dialog>
  </div>;
};

export const ScheduleMatrix = ({ schedules, onEdit, onDelete, onToggle, busy = false, name, setName, onSubmit, editing }: { schedules: Schedule[]; onEdit: (schedule: Schedule) => void; onDelete: (schedule: Schedule) => void; onToggle?: (schedule: Schedule, month: number, jenis: 'plan' | 'actual', tanggal: string | null) => void; busy?: boolean; name?: string; setName?: (value: string) => void; onSubmit?: () => void; editing?: number }) => <div className="schedule-table-wrap">
  {schedules.length === 0 && <p>Belum ada rencana.</p>}<table className="schedule-table">
    <thead><tr><th>Training</th><th>Jenis</th>{months.map((month) => <th className="schedule-month-heading" key={month}>{month}</th>)}<th className="schedule-actions">Aksi</th></tr></thead>
    <tbody>{schedules.map((schedule) => {
      return <Fragment key={schedule.id}>{(['plan', 'actual'] as const).map((jenis) => <tr key={jenis}>{jenis === 'plan' && <td rowSpan={2}><strong>{schedule.nama}</strong></td>}<td>{jenis === 'plan' ? 'Plan' : 'Actual'}</td>{months.map((month, index) => { const prefix = `${schedule.tahun}-${String(index + 1).padStart(2, '0')}`; const lastDay = new Date(schedule.tahun, index + 1, 0).getDate(); return <td key={month}><DayPicker label={`${jenis === 'plan' ? 'Plan' : 'Actual'} ${schedule.nama} ${month}`} value={String(Number(schedule.tanggal?.find((entry) => entry.bulan === index + 1 && entry.jenis === jenis)?.tanggal.slice(8) ?? 0) || '')} lastDay={lastDay} firstDay={(new Date(schedule.tahun, index, 1).getDay() + 6) % 7} disabled={busy} onChange={(day) => onToggle?.(schedule, index + 1, jenis, day ? `${prefix}-${String(day).padStart(2, '0')}` : null)} /></td>; })}{jenis === 'plan' && <td className="schedule-actions" rowSpan={2}><button type="button" onClick={() => onEdit(schedule)}>Ubah</button>{' '}<button type="button" onClick={() => onDelete(schedule)}>Hapus</button></td>}</tr>)}</Fragment>;
    })}{onSubmit && <tr className="schedule-actions"><td><input aria-label={editing ? 'Ubah nama training' : 'Nama training baru'} value={name ?? ''} maxLength={200} onChange={(event) => setName?.(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onSubmit(); } }} /></td><td colSpan={13}><button type="button" disabled={busy} onClick={onSubmit}>{editing ? 'Simpan nama' : 'Tambah baris'}</button></td></tr>}</tbody>
  </table>
</div>;

export const SchedulePrintHeader = ({ creator, date, year }: { creator: string; date: string; year: number }) => <header className="schedule-print-header">
  <table><colgroup><col style={{ width: '20%' }} /><col /><col style={{ width: '9%' }} /><col style={{ width: '12%' }} /><col style={{ width: '12%' }} /></colgroup><tbody>
    <tr><td rowSpan={3} className="schedule-logo"><img src="/logoDocument.png" alt="PT Braja Mukti Cakra" /></td><th rowSpan={3} colSpan={2} className="schedule-company">PT BRAJA MUKTI CAKRA</th><td className="schedule-signature">Diperiksa</td><td className="schedule-signature">Dibuat</td></tr>
    <tr><td className="schedule-signature-space"></td><td className="schedule-signature-space"></td></tr>
    <tr><td className="schedule-signature">Desmiar S</td><td className="schedule-signature">{creator || 'Tidak tersedia'}</td></tr>
    <tr><td rowSpan={3} className="schedule-document-number"><strong>No. Dokumen</strong><br /><br />PP - PD - 02 / IK - 002 / FR - 001</td><td rowSpan={3} className="schedule-document-title"><strong>Nama Dokumen:</strong><h1>SCHEDULE PELATIHAN {year}</h1></td><td rowSpan={2}></td><td colSpan={2}>Tanggal : <span className="schedule-export-date">{date}</span></td></tr>
    <tr><td colSpan={2}>Revisi : 0</td></tr><tr><td className="schedule-signature">Stempel</td><td colSpan={2}>Halaman</td></tr>
  </tbody></table>
</header>;

export const AnnualSchedule = () => {
  const { session, signOut } = useAuth();
  const [year, setYear] = useState(new Date().getFullYear());
  const [items, setItems] = useState<Schedule[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<number | undefined>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadedYear, setLoadedYear] = useState<number | null>(null);
  const requestId = useRef(0);
  const reload = async () => {
    const current = ++requestId.current;
    setLoadedYear(null);
    setItems([]);
    if (!session || year < 1900 || year > 9999 || !Number.isInteger(year)) { setLoading(false); return; }
    setLoading(true);
    try { const result = await fetchSchedules(session.accessToken, year); if (current === requestId.current) { setItems(result); setLoadedYear(year); setError(''); } }
    catch (err) { if (current === requestId.current) { setError(err instanceof Error ? err.message : 'Jadwal gagal dimuat.'); if (err instanceof ApiRequestError && err.status === 401) signOut(); } }
    finally { if (current === requestId.current) setLoading(false); }
  };
  useEffect(() => { void reload(); return () => { requestId.current++; }; }, [session, year]);
  const reset = () => { setEditing(undefined); setName(''); };
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!session || !name.trim()) { setError('Isi nama training.'); return; }
    setSaving(true);
    try { await saveSchedule(session.accessToken, { tahun: year, nama: name.trim(), bulan: items.find((item) => item.id === editing)?.bulan ?? [] }, editing); reset(); await reload(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Rencana gagal disimpan.'); }
    finally { setSaving(false); }
  };
  const toggleMonth = async (item: Schedule, month: number, jenis: 'plan' | 'actual', tanggal: string | null) => {
    if (!session || saving) return;
    const previous = item.tanggal ?? [];
    const dates = previous.filter((entry) => entry.bulan !== month || entry.jenis !== jenis);
    if (tanggal) dates.push({ bulan: month, jenis, tanggal });
    setSaving(true);
    setItems((rows) => rows.map((row) => row.id === item.id ? { ...row, tanggal: dates } : row));
    try { await saveScheduleDate(session.accessToken, item.id, month, jenis, tanggal); setError(''); }
    catch (err) { setItems((rows) => rows.map((row) => row.id === item.id ? { ...row, tanggal: previous } : row)); setError(err instanceof Error ? err.message : 'Tanggal gagal disimpan.'); }
    finally { setSaving(false); }
  };
  const remove = async (item: Schedule) => {
    if (!session || !window.confirm(`Hapus rencana ${item.nama}?`)) return;
    try { await deleteSchedule(session.accessToken, item.id); if (editing === item.id) reset(); await reload(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Rencana gagal dihapus.'); }
  };
  return <div className="annual-schedule">
    <header className="schedule-controls schedule-header"><div><h1>Jadwal Training Tahunan</h1><p>Susun rencana training dan pantau acara dalam satu tahun.</p></div><button type="button" className="schedule-export" disabled={loading || loadedYear !== year} onClick={() => { const date = document.querySelector('.schedule-export-date'); if (date) date.textContent = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }); window.print(); }}>Ekspor PDF</button></header>
    <div className="schedule-controls schedule-toolbar"><label>Tahun jadwal <input type="number" min="1900" max="9999" value={year} onChange={(event) => { setYear(Number(event.target.value)); reset(); }} /></label><div className="schedule-legend"><span><i className="schedule-legend-plan" aria-hidden="true" /> Plan: bulan rencana</span><span>Actual: tanggal yang dicatat admin</span></div></div>
    <SchedulePrintHeader creator={session?.employee.name ?? ''} date="" year={year} />
    <p className="schedule-controls schedule-hint">Isi nama pada baris terakhir, lalu klik bulan untuk menentukan rencana. Perubahan bulan tersimpan otomatis.</p>
    {error && <p role="alert" className="schedule-controls mt-4 text-red-700">{error}</p>}
    {loading ? <p>Memuat jadwal...</p> : loadedYear !== year ? <p>Jadwal belum tersedia untuk ditampilkan.</p> : <ScheduleMatrix schedules={items} onEdit={(item) => { setEditing(item.id); setName(item.nama); }} onDelete={remove} onToggle={toggleMonth} busy={saving} name={name} setName={setName} onSubmit={() => void submit()} editing={editing} />}
  </div>;
};
