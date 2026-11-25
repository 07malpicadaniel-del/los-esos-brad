/*
 * Esquema y datos ficticios de laboratorio para SQL Server 2019 Express (100% local).
 * Proyecto academico LSTI2318 - Todos los usuarios y expedientes son completamente ficticios.
 *
 * Credenciales ficticias de prueba (solo laboratorio aislado):
 *   admin.clinica  / AdminLab2026!    (role: admin)
 *   dra.martinez   / MedicoLab2026!   (role: medico)
 *   pac.garcia     / PacienteLab2026! (role: paciente, owner_user_id = 3)
 *   pac.lopez      / PacienteLab2026! (role: paciente, owner_user_id = 4)
 *   pac.hernandez  / PacienteLab2026! (role: paciente, owner_user_id = 5)
 *   pac.ramirez    / PacienteLab2026! (role: paciente, owner_user_id = 6)
 */

IF DB_ID(N'ClinicaDB') IS NULL
BEGIN
    CREATE DATABASE ClinicaDB;
END;
GO

USE ClinicaDB;
GO

IF OBJECT_ID(N'dbo.Pacientes', N'U') IS NOT NULL
    DROP TABLE dbo.Pacientes;
GO

IF OBJECT_ID(N'dbo.Usuarios', N'U') IS NOT NULL
    DROP TABLE dbo.Usuarios;
GO

CREATE TABLE dbo.Usuarios (
    id              INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    username        NVARCHAR(64)      NOT NULL UNIQUE,
    password_hash   NVARCHAR(100)     NOT NULL,
    role            NVARCHAR(20)      NOT NULL
        CONSTRAINT CK_Usuarios_Role CHECK (role IN (N'admin', N'medico', N'paciente')),
    nombre_completo NVARCHAR(120)     NOT NULL,
    created_at      DATETIME2         NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

CREATE TABLE dbo.Pacientes (
    id                INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    owner_user_id     INT               NOT NULL
        CONSTRAINT FK_Pacientes_Usuarios FOREIGN KEY REFERENCES dbo.Usuarios(id),
    codigo_expediente NVARCHAR(32)      NOT NULL UNIQUE,
    nombre_paciente   NVARCHAR(120)     NOT NULL,
    fecha_nacimiento  DATE              NOT NULL,
    diagnostico       NVARCHAR(255)     NOT NULL,
    tratamiento       NVARCHAR(255)     NOT NULL,
    telefono_contacto NVARCHAR(32)      NOT NULL,
    created_at        DATETIME2         NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

CREATE INDEX IX_Pacientes_OwnerUserId ON dbo.Pacientes(owner_user_id);
GO

-- 6 usuarios ficticios con hashes bcryptjs (10 rounds)
SET IDENTITY_INSERT dbo.Usuarios ON;
INSERT INTO dbo.Usuarios (id, username, password_hash, role, nombre_completo) VALUES
(1, N'admin.clinica', N'$2a$10$fXWzDf1rpLLYnCX87KJd3O4veRB4HmjFn4a4cJ.arIZSkDZQemNTW', N'admin',    N'Admin Clinica Lab'),
(2, N'dra.martinez',  N'$2a$10$qKaevNp37mh/xIK4akXRAuIJt2i7d1G81m5tj7HJhhqKymIucXMAC', N'medico',   N'Dra. Sofia Martinez (Ficticia)'),
(3, N'pac.garcia',    N'$2a$10$ByPeZ4nZ7.aBd4SCaEoKJ.A0yDLSf06Ek3MmwLh.Sy9L5uYyAquce', N'paciente', N'Carlos Garcia Demo'),
(4, N'pac.lopez',     N'$2a$10$VoD8Y29Q3O4GL4d0Y0HhXO0TDJJbUfm4H5gwLyvKnEDtw8TOMm.Gi', N'paciente', N'Elena Lopez Demo'),
(5, N'pac.hernandez', N'$2a$10$AlAPR598ErbnDWbA9EZ3cee2Dv.TE6JbJZX8iR3Tt5QeXuJ4ReGH6', N'paciente', N'Mateo Hernandez Demo'),
(6, N'pac.ramirez',   N'$2a$10$khQSNREKN7jaJgMOdtmp1O.j3pr7w.u0kG.UuMtGi.0NhqMXNQBAa', N'paciente', N'Valeria Ramirez Demo');
SET IDENTITY_INSERT dbo.Usuarios OFF;
GO

-- 6 expedientes clinicos ficticios de prueba
SET IDENTITY_INSERT dbo.Pacientes ON;
INSERT INTO dbo.Pacientes (id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto) VALUES
(1, 3, N'EXP-2026-0001', N'Carlos Garcia Demo',   '1988-04-12', N'Hipertension arterial estadio 1 (ficticio)',     N'Losartan 50 mg cada 24 h y control mensual',   N'555-0101'),
(2, 4, N'EXP-2026-0002', N'Elena Lopez Demo',     '1992-09-25', N'Rinitis alergica estacional (ficticio)',         N'Loratadina 10 mg cada 24 h por 14 dias',       N'555-0102'),
(3, 5, N'EXP-2026-0003', N'Mateo Hernandez Demo', '1979-11-03', N'Diabetes mellitus tipo 2 controlada (ficticio)', N'Metformina 850 mg con alimentos y dieta',      N'555-0103'),
(4, 6, N'EXP-2026-0004', N'Valeria Ramirez Demo', '1995-02-18', N'Migrana episodica sin aura (ficticio)',          N'Sumatriptan 50 mg en crisis y diario clinico', N'555-0104'),
(5, 3, N'EXP-2026-0005', N'Carlos Garcia Demo',   '1988-04-12', N'Seguimiento lipidico preventivo (ficticio)',     N'Atorvastatina 20 mg nocturna y ejercicio',     N'555-0101'),
(6, 4, N'EXP-2026-0006', N'Elena Lopez Demo',     '1992-09-25', N'Revision odontologica preventiva (ficticio)',    N'Profilaxis semestral y enjuague con fluor',    N'555-0102');
SET IDENTITY_INSERT dbo.Pacientes OFF;
GO
