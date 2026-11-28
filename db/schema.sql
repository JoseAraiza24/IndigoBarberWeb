-- Indigo Barber v1. Dinero en centavos MXN. Fechas UTC ISO-8601.
CREATE TABLE clientes (
 id_cliente INTEGER PRIMARY KEY AUTOINCREMENT,
 nombre_completo TEXT NOT NULL CHECK(length(trim(nombre_completo)) BETWEEN 1 AND 80),
 telefono TEXT UNIQUE, email TEXT, preferencias TEXT NOT NULL DEFAULT '',
 id_barbero_preferido INTEGER REFERENCES barberos(id_barbero) ON DELETE RESTRICT,
 estado_activo INTEGER NOT NULL DEFAULT 1 CHECK(estado_activo IN (0,1)),
 fecha_registro TEXT NOT NULL
);
CREATE TABLE barberos (
 id_barbero INTEGER PRIMARY KEY AUTOINCREMENT,
 nombre TEXT NOT NULL CHECK(length(trim(nombre)) BETWEEN 1 AND 80),
 comision_bps INTEGER NOT NULL DEFAULT 5000 CHECK(comision_bps BETWEEN 0 AND 10000),
 estado_activo INTEGER NOT NULL DEFAULT 1 CHECK(estado_activo IN (0,1))
);
CREATE TABLE servicios (
 id_servicio INTEGER PRIMARY KEY AUTOINCREMENT,
 nombre_servicio TEXT NOT NULL UNIQUE,
 precio_centavos INTEGER NOT NULL CHECK(typeof(precio_centavos)='integer' AND precio_centavos>=0),
 duracion_minutos INTEGER NOT NULL CHECK(duracion_minutos BETWEEN 5 AND 240),
 estado_activo INTEGER NOT NULL DEFAULT 1 CHECK(estado_activo IN (0,1))
);
CREATE TABLE citas (
 id_cita INTEGER PRIMARY KEY AUTOINCREMENT,
 id_cliente INTEGER NOT NULL REFERENCES clientes(id_cliente) ON DELETE RESTRICT,
 id_barbero INTEGER NOT NULL REFERENCES barberos(id_barbero) ON DELETE RESTRICT,
 id_servicio INTEGER NOT NULL REFERENCES servicios(id_servicio) ON DELETE RESTRICT,
 inicio_utc TEXT NOT NULL CHECK(length(inicio_utc)=24),
 fin_utc TEXT NOT NULL CHECK(length(fin_utc)=24 AND fin_utc>inicio_utc),
 precio_centavos INTEGER NOT NULL CHECK(typeof(precio_centavos)='integer' AND precio_centavos>=0),
 estado TEXT NOT NULL DEFAULT 'confirmada' CHECK(estado IN ('confirmada','en_espera','en_servicio','finalizada','cancelada','no_asistio')),
 notas TEXT NOT NULL DEFAULT '', fecha_registro TEXT NOT NULL
);
CREATE INDEX idx_citas_barbero_horario ON citas(id_barbero,inicio_utc,fin_utc);
CREATE INDEX idx_citas_cliente ON citas(id_cliente,inicio_utc);
CREATE TRIGGER citas_sin_traslape_insert BEFORE INSERT ON citas
 WHEN NEW.estado NOT IN ('cancelada','no_asistio') AND EXISTS(
 SELECT 1 FROM citas c WHERE c.id_barbero=NEW.id_barbero
 AND c.estado NOT IN ('cancelada','no_asistio') AND c.inicio_utc<NEW.fin_utc AND c.fin_utc>NEW.inicio_utc)
 BEGIN SELECT RAISE(ABORT,'HORARIO_OCUPADO'); END;
CREATE TRIGGER citas_sin_traslape_update BEFORE UPDATE OF id_barbero,inicio_utc,fin_utc,estado ON citas
 WHEN NEW.estado NOT IN ('cancelada','no_asistio') AND EXISTS(
 SELECT 1 FROM citas c WHERE c.id_cita<>NEW.id_cita AND c.id_barbero=NEW.id_barbero
 AND c.estado NOT IN ('cancelada','no_asistio') AND c.inicio_utc<NEW.fin_utc AND c.fin_utc>NEW.inicio_utc)
 BEGIN SELECT RAISE(ABORT,'HORARIO_OCUPADO'); END;
CREATE TABLE inventario (
 id_producto INTEGER PRIMARY KEY AUTOINCREMENT,
 codigo TEXT NOT NULL UNIQUE, nombre_producto TEXT NOT NULL, categoria TEXT NOT NULL DEFAULT 'General',
 precio_centavos INTEGER NOT NULL CHECK(typeof(precio_centavos)='integer' AND precio_centavos>=0),
 costo_centavos INTEGER NOT NULL CHECK(typeof(costo_centavos)='integer' AND costo_centavos>=0),
 stock_actual INTEGER NOT NULL DEFAULT 0 CHECK(typeof(stock_actual)='integer' AND stock_actual>=0),
 stock_minimo INTEGER NOT NULL DEFAULT 5 CHECK(typeof(stock_minimo)='integer' AND stock_minimo>=0),
 estado_activo INTEGER NOT NULL DEFAULT 1 CHECK(estado_activo IN (0,1))
);
CREATE TABLE turnos_caja (
 id_turno INTEGER PRIMARY KEY AUTOINCREMENT,
 monto_apertura_centavos INTEGER NOT NULL CHECK(typeof(monto_apertura_centavos)='integer' AND monto_apertura_centavos>=0),
 efectivo_contado_centavos INTEGER CHECK(efectivo_contado_centavos IS NULL OR (typeof(efectivo_contado_centavos)='integer' AND efectivo_contado_centavos>=0)),
 efectivo_esperado_centavos INTEGER, diferencia_centavos INTEGER,
 fecha_apertura TEXT NOT NULL, fecha_cierre TEXT,
 CHECK((fecha_cierre IS NULL AND efectivo_contado_centavos IS NULL) OR
 (fecha_cierre IS NOT NULL AND efectivo_contado_centavos IS NOT NULL AND efectivo_esperado_centavos IS NOT NULL AND diferencia_centavos IS NOT NULL))
);
CREATE UNIQUE INDEX idx_un_turno_abierto ON turnos_caja((1)) WHERE fecha_cierre IS NULL;
CREATE TABLE ventas_cabecera (
 id_venta INTEGER PRIMARY KEY AUTOINCREMENT,
 clave_peticion TEXT NOT NULL UNIQUE, huella_peticion TEXT NOT NULL,
 id_cliente INTEGER REFERENCES clientes(id_cliente) ON DELETE RESTRICT,
 id_cita INTEGER UNIQUE REFERENCES citas(id_cita) ON DELETE RESTRICT,
 id_turno_caja INTEGER NOT NULL REFERENCES turnos_caja(id_turno) ON DELETE RESTRICT,
 total_centavos INTEGER NOT NULL CHECK(typeof(total_centavos)='integer' AND total_centavos>=0),
 metodo_pago TEXT NOT NULL CHECK(metodo_pago IN ('efectivo','tarjeta','transferencia')),
 recibido_centavos INTEGER CHECK(recibido_centavos IS NULL OR (typeof(recibido_centavos)='integer' AND recibido_centavos>=0)),
 cambio_centavos INTEGER NOT NULL DEFAULT 0 CHECK(typeof(cambio_centavos)='integer' AND cambio_centavos>=0),
 fecha_venta TEXT NOT NULL,
 CHECK((metodo_pago='efectivo' AND recibido_centavos IS NOT NULL AND recibido_centavos>=total_centavos AND cambio_centavos=recibido_centavos-total_centavos)
 OR (metodo_pago<>'efectivo' AND recibido_centavos IS NULL AND cambio_centavos=0))
);
CREATE INDEX idx_ventas_fecha ON ventas_cabecera(fecha_venta);
CREATE TABLE ventas_detalle (
 id_detalle INTEGER PRIMARY KEY AUTOINCREMENT,
 id_venta INTEGER NOT NULL REFERENCES ventas_cabecera(id_venta) ON DELETE RESTRICT,
 id_producto INTEGER REFERENCES inventario(id_producto) ON DELETE RESTRICT,
 id_servicio INTEGER REFERENCES servicios(id_servicio) ON DELETE RESTRICT,
 id_barbero INTEGER REFERENCES barberos(id_barbero) ON DELETE RESTRICT,
 descripcion TEXT NOT NULL,
 cantidad INTEGER NOT NULL CHECK(typeof(cantidad)='integer' AND cantidad BETWEEN 1 AND 999),
 precio_unitario_centavos INTEGER NOT NULL CHECK(typeof(precio_unitario_centavos)='integer' AND precio_unitario_centavos>=0),
 subtotal_centavos INTEGER NOT NULL CHECK(typeof(subtotal_centavos)='integer' AND subtotal_centavos=cantidad*precio_unitario_centavos),
 comision_bps INTEGER NOT NULL DEFAULT 0 CHECK(comision_bps BETWEEN 0 AND 10000),
 comision_centavos INTEGER NOT NULL DEFAULT 0 CHECK(typeof(comision_centavos)='integer' AND comision_centavos>=0),
 CHECK((id_producto IS NOT NULL AND id_servicio IS NULL AND id_barbero IS NULL AND comision_bps=0 AND comision_centavos=0)
 OR (id_producto IS NULL AND id_servicio IS NOT NULL AND id_barbero IS NOT NULL))
);
CREATE INDEX idx_detalle_venta ON ventas_detalle(id_venta);
CREATE TABLE movimientos_inventario (
 id_movimiento INTEGER PRIMARY KEY AUTOINCREMENT,
 id_producto INTEGER NOT NULL REFERENCES inventario(id_producto) ON DELETE RESTRICT,
 id_venta INTEGER REFERENCES ventas_cabecera(id_venta) ON DELETE RESTRICT,
 cantidad_delta INTEGER NOT NULL CHECK(typeof(cantidad_delta)='integer' AND cantidad_delta<>0),
 existencias_resultantes INTEGER NOT NULL CHECK(typeof(existencias_resultantes)='integer' AND existencias_resultantes>=0),
 motivo TEXT NOT NULL CHECK(motivo IN ('inicial','venta','ajuste')), nota TEXT NOT NULL DEFAULT '', fecha_movimiento TEXT NOT NULL,
 CHECK((motivo='venta' AND id_venta IS NOT NULL AND cantidad_delta<0) OR (motivo<>'venta' AND id_venta IS NULL))
);
CREATE INDEX idx_movimientos_producto ON movimientos_inventario(id_producto,fecha_movimiento);
