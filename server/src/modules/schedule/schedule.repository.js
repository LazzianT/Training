import sql from 'mssql';
import { query } from '../../db/pool.js';

export const listSchedules = async (tahun, nip) => {
  const { recordsets } = await query(`
    SELECT id, tahun, nama FROM dbo.training_jadwal_tahunan WHERE tahun=@tahun AND created_by_nip=@nip ORDER BY nama, id;
    SELECT b.jadwal_id, b.bulan, b.jenis, CONVERT(char(10), b.tanggal, 23) AS tanggal FROM dbo.training_jadwal_tahunan_tanggal b JOIN dbo.training_jadwal_tahunan j ON j.id=b.jadwal_id WHERE j.tahun=@tahun AND j.created_by_nip=@nip ORDER BY b.bulan;
    SELECT l.jadwal_id, a.id, a.judul, CONVERT(char(10), a.tgl, 126) AS tanggal FROM dbo.training_jadwal_tahunan_acara l JOIN dbo.training_jadwal_tahunan j ON j.id=l.jadwal_id JOIN dbo.training_acara a ON a.id=l.event_id WHERE j.tahun=@tahun AND j.created_by_nip=@nip ORDER BY a.tgl, a.id;`,
  (request) => request.input('tahun', sql.Int, tahun).input('nip', sql.NVarChar(50), nip));
  return recordsets[0].map((row) => ({ ...row, bulan: [], tanggal: recordsets[1].filter((b) => b.jadwal_id === row.id).map(({ bulan, jenis, tanggal }) => ({ bulan, jenis, tanggal })), acara: recordsets[2].filter((a) => a.jadwal_id === row.id).map(({ id, judul, tanggal }) => ({ id, judul, tanggal })) }));
};

export const saveSchedule = async (id, input, nip) => {
  const { recordset } = await query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
    DECLARE @id int=@scheduleId;
    IF @id IS NULL BEGIN
      INSERT dbo.training_jadwal_tahunan (tahun,nama,created_by_nip) VALUES (@tahun,@nama,@nip);
      SET @id=SCOPE_IDENTITY();
    END ELSE BEGIN
      UPDATE dbo.training_jadwal_tahunan SET nama=@nama,updated_at=SYSUTCDATETIME() WHERE id=@id AND created_by_nip=@nip AND tahun=@tahun;
      IF @@ROWCOUNT=0 BEGIN COMMIT; SELECT CAST(NULL AS int) AS id; RETURN; END;
    END;
    COMMIT; SELECT @id AS id;`, (request) => request.input('scheduleId', sql.Int, id).input('tahun', sql.Int, input.tahun).input('nama', sql.NVarChar(200), input.nama).input('nip', sql.NVarChar(50), nip));
  return recordset[0].id;
};

export const saveScheduleDate = async (id, input, nip) => {
  const { recordset } = await query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM dbo.training_jadwal_tahunan WITH (UPDLOCK,HOLDLOCK) WHERE id=@id AND created_by_nip=@nip) BEGIN COMMIT; SELECT 'not_found' AS result; RETURN; END;
    IF @tanggal IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.training_jadwal_tahunan WHERE id=@id AND tahun=YEAR(CONVERT(date,@tanggal,23))) BEGIN COMMIT; SELECT 'invalid_year' AS result; RETURN; END;
    DELETE dbo.training_jadwal_tahunan_tanggal WHERE jadwal_id=@id AND bulan=@bulan AND jenis=@jenis;
    IF @tanggal IS NOT NULL INSERT dbo.training_jadwal_tahunan_tanggal (jadwal_id,bulan,jenis,tanggal,recorded_by_nip) VALUES (@id,@bulan,@jenis,CONVERT(date,@tanggal,23),@nip);
    COMMIT; SELECT 'saved' AS result;`, (request) => request.input('id', sql.Int, id).input('nip', sql.NVarChar(50), nip).input('bulan', sql.TinyInt, input.bulan).input('jenis', sql.VarChar(6), input.jenis).input('tanggal', sql.VarChar(10), input.tanggal));
  return recordset[0].result;
};

export const deleteSchedule = async (id, nip) => {
  const { recordset } = await query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM dbo.training_jadwal_tahunan WITH (UPDLOCK,HOLDLOCK) WHERE id=@id AND created_by_nip=@nip) BEGIN COMMIT; SELECT 'not_found' AS result; RETURN; END;
    IF EXISTS (SELECT 1 FROM dbo.training_jadwal_tahunan_acara WHERE jadwal_id=@id) BEGIN COMMIT; SELECT 'linked' AS result; RETURN; END;
    DELETE dbo.training_jadwal_tahunan_tanggal WHERE jadwal_id=@id;
    DELETE dbo.training_jadwal_tahunan WHERE id=@id AND created_by_nip=@nip;
    COMMIT; SELECT 'deleted' AS result;`, (request) => request.input('id', sql.Int, id).input('nip', sql.NVarChar(50), nip));
  return recordset[0].result;
};
