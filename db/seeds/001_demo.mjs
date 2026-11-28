export async function seed(db) {
 // No borra ni modifica datos existentes. Toda la carga demo es atómica.
 if ((await db('servicios').count({n:'*'}).first()).n) return;
 await db.transaction(async trx => {
  await trx('barberos').insert([1,2,3].map(n=>({id_barbero:n,nombre:`Barbero 0${n}`,comision_bps:5000})));
  const now = new Date().toISOString();
  await trx('clientes').insert([1,2,3,4,5,6,7,8,9,10,11,12].map(n=>({id_cliente:n,nombre_completo:`Cliente ${String(n).padStart(2,'0')}`,fecha_registro:now,preferencias:n===5?'Acabado natural y barba corta. Datos ficticios.':'Datos de ejemplo.',id_barbero_preferido:n===4||n===7?2:n===6||n===8||n===10?3:1})));
  await trx('servicios').insert([
   ['Corte clásico',25000,45],['Perfilado de barba',18000,30],['Corte + barba',38000,60],
   ['Corte fade',28000,45],['Afeitado tradicional',20000,30],['Corte infantil',18000,30]
  ].map((s,i)=>({id_servicio:i+1,nombre_servicio:s[0],precio_centavos:s[1],duracion_minutos:s[2]})));
  const products=[['Cera mate','Styling',22000,11000,3],['Aceite para barba','Barba',28000,14000,2],['Pomada clásica','Styling',24000,12000,18],['Shampoo diario','Cuidado capilar',19000,9500,15],['Bálsamo para barba','Barba',26000,13000,12],['Tónico capilar','Cuidado capilar',24000,11800,15]];
  await trx('inventario').insert(products.map((p,i)=>({id_producto:i+1,codigo:`PR-${String(i+1).padStart(3,'0')}`,nombre_producto:p[0],categoria:p[1],precio_centavos:p[2],costo_centavos:p[3],stock_actual:p[4],stock_minimo:5})));
  await trx('movimientos_inventario').insert(products.map((p,i)=>({id_producto:i+1,cantidad_delta:p[4],existencias_resultantes:p[4],motivo:'inicial',nota:'Carga de datos ficticios',fecha_movimiento:now})));
  const plan=[[1,1,1,'09:00','finalizada'],[2,2,2,'09:00','finalizada'],[3,2,2,'09:30','finalizada'],[4,2,3,'10:00','en_servicio'],[5,1,3,'10:30','en_espera'],[6,3,1,'10:30','confirmada'],[7,2,1,'11:00','confirmada'],[8,3,3,'12:00','confirmada'],[9,1,1,'12:00','confirmada'],[10,3,1,'09:00','finalizada'],[11,1,1,'14:00','confirmada'],[12,2,1,'15:00','confirmada']];
  const svc=await trx('servicios');
  await trx('citas').insert(plan.map(([id,b,s,time,estado])=>{const service=svc.find(x=>x.id_servicio===s);const start=new Date(`2026-10-19T${time}:00-06:00`);return {id_cita:id,id_cliente:id,id_barbero:b,id_servicio:s,inicio_utc:start.toISOString(),fin_utc:new Date(+start+service.duracion_minutos*60000).toISOString(),precio_centavos:service.precio_centavos,estado,fecha_registro:now,notas:'Cita ficticia de demostración'};}));
 });
}
