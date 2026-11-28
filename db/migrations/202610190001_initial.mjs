import migrationSql from '../schema.sql?raw';

// sqlite3 ejecuta una sentencia por raw; los triggers contienen varios ';'.
function statements(sql) {
 const output = []; let current = '', trigger = false;
 for (const line of sql.split('\n')) {
  if (line.trim().startsWith('--') || !line.trim()) continue;
  current += line + '\n';
  if (/^CREATE TRIGGER/i.test(line.trim())) trigger = true;
  if (line.trim().endsWith(';') && (!trigger || /END;$/i.test(line.trim()))) {
   output.push(current); current = ''; trigger = false;
  }
 }
 if (current.trim()) throw new Error('Esquema SQL incompleto');
 return output;
}
export const up = async db => {
 const sql = migrationSql;
 for (const statement of statements(sql)) await db.raw(statement);
};
export const down = async db => {
 for (const name of ['citas_sin_traslape_insert','citas_sin_traslape_update']) await db.raw(`DROP TRIGGER IF EXISTS ${name}`);
 for (const name of ['movimientos_inventario','ventas_detalle','ventas_cabecera','turnos_caja','citas','inventario','clientes','barberos','servicios']) await db.schema.dropTableIfExists(name);
};
