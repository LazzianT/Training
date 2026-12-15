-- Requires schema and DBA review before execution on the shared database.
CREATE TABLE dbo.training_jadwal_tahunan (
    id int IDENTITY(1,1) NOT NULL PRIMARY KEY,
    tahun int NOT NULL CHECK (tahun BETWEEN 1900 AND 9999),
    nama nvarchar(200) NOT NULL,
    created_by_nip nvarchar(50) NOT NULL,
    created_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE dbo.training_jadwal_tahunan_tanggal (
    jadwal_id int NOT NULL REFERENCES dbo.training_jadwal_tahunan(id),
    bulan tinyint NOT NULL CHECK (bulan BETWEEN 1 AND 12),
    jenis varchar(6) NOT NULL CHECK (jenis IN ('plan', 'actual')),
    tanggal date NOT NULL,
    recorded_by_nip nvarchar(50) NOT NULL,
    recorded_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_training_jadwal_tanggal_bulan CHECK (MONTH(tanggal) = bulan),
    PRIMARY KEY (jadwal_id, bulan, jenis)
);

CREATE TABLE dbo.training_jadwal_tahunan_acara (
    event_id int NOT NULL PRIMARY KEY REFERENCES dbo.training_acara(id),
    jadwal_id int NOT NULL REFERENCES dbo.training_jadwal_tahunan(id)
);
