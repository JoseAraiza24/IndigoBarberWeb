import migrationSql from '../operations.sql?raw';

export const up = async db =>{
 for(const statement of migrationSql.split(';').map(s=>s.trim()).filter(Boolean))await db.raw(statement);
};
export const down = async db =>{
 await db.raw('DROP INDEX idx_ventas_turno');
 await db.raw('ALTER TABLE ventas_cabecera DROP COLUMN cobrado_por');
 await db.raw('ALTER TABLE turnos_caja DROP COLUMN cerrado_por');
 await db.raw('ALTER TABLE turnos_caja DROP COLUMN abierto_por');
 for(const table of ['bloqueos_barbero','horarios_barbero','usuarios'])await db.schema.dropTableIfExists(table);
};
