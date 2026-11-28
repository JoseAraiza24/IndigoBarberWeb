-- Acceso local, disponibilidad y trazabilidad de caja.
CREATE TABLE usuarios (
 id_usuario INTEGER PRIMARY KEY AUTOINCREMENT,
 usuario TEXT NOT NULL UNIQUE COLLATE NOCASE,
 rol TEXT NOT NULL CHECK(rol IN ('admin','barbero')),
 id_barbero INTEGER REFERENCES barberos(id_barbero) ON DELETE RESTRICT,
 credencial TEXT NOT NULL,
 activo INTEGER NOT NULL DEFAULT 1 CHECK(activo IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1,
 fallos INTEGER NOT NULL DEFAULT 0,
 bloqueado_hasta INTEGER NOT NULL DEFAULT 0,
 creado_utc TEXT NOT NULL,
 CHECK((rol='admin' AND id_barbero IS NULL) OR (rol='barbero' AND id_barbero IS NOT NULL))
);
CREATE UNIQUE INDEX idx_usuario_barbero_activo ON usuarios(id_barbero) WHERE activo=1 AND id_barbero IS NOT NULL;
CREATE TABLE horarios_barbero (
 id_barbero INTEGER NOT NULL REFERENCES barberos(id_barbero) ON DELETE RESTRICT,
 dia_semana INTEGER NOT NULL CHECK(dia_semana BETWEEN 0 AND 6),
 abre_minuto INTEGER, cierra_minuto INTEGER,
 PRIMARY KEY(id_barbero,dia_semana),
 CHECK((abre_minuto IS NULL AND cierra_minuto IS NULL) OR
 (abre_minuto IS NOT NULL AND cierra_minuto IS NOT NULL AND abre_minuto>=0 AND cierra_minuto<=1440 AND abre_minuto<cierra_minuto))
);
CREATE TABLE bloqueos_barbero (
 id_bloqueo INTEGER PRIMARY KEY AUTOINCREMENT,
 id_barbero INTEGER NOT NULL REFERENCES barberos(id_barbero) ON DELETE RESTRICT,
 inicio_utc TEXT NOT NULL CHECK(length(inicio_utc)=24),
 fin_utc TEXT NOT NULL CHECK(length(fin_utc)=24 AND fin_utc>inicio_utc),
 motivo TEXT NOT NULL CHECK(length(trim(motivo)) BETWEEN 1 AND 120)
);
CREATE INDEX idx_bloqueos_horario ON bloqueos_barbero(id_barbero,inicio_utc,fin_utc);
ALTER TABLE turnos_caja ADD COLUMN abierto_por INTEGER REFERENCES usuarios(id_usuario) ON DELETE RESTRICT;
ALTER TABLE turnos_caja ADD COLUMN cerrado_por INTEGER REFERENCES usuarios(id_usuario) ON DELETE RESTRICT;
ALTER TABLE ventas_cabecera ADD COLUMN cobrado_por INTEGER REFERENCES usuarios(id_usuario) ON DELETE RESTRICT;
CREATE INDEX idx_ventas_turno ON ventas_cabecera(id_turno_caja,metodo_pago);
