import {validDay,addDays,utc} from './local-time.js';
const idOK=v=>Number.isSafeInteger(v)&&v>0;
function makeReceipts(db,DomainError){
 const fail=(code,message)=>{throw new DomainError(code,message);};
 const grouped=async (turn,conn=db)=>{
  const sums={efectivo:0,tarjeta:0,transferencia:0,tickets:0};
  for(const row of await conn('ventas_cabecera').where({id_turno_caja:turn.id_turno}).select('metodo_pago').sum({total:'total_centavos'}).count({tickets:'*'}).groupBy('metodo_pago')){
   sums[row.metodo_pago]=row.total;sums.tickets+=row.tickets;
  }
  return {...sums,total:sums.efectivo+sums.tarjeta+sums.transferencia,expected:turn.monto_apertura_centavos+sums.efectivo};
 };
 async function overview(){
  const turns=await db('turnos_caja as t').leftJoin('usuarios as a','t.abierto_por','a.id_usuario').leftJoin('usuarios as c','t.cerrado_por','c.id_usuario').select('t.*','a.usuario as openedBy','c.usuario as closedBy').orderBy('t.id_turno','desc').limit(30);
  return Promise.all(turns.map(async t=>({...t,summary:await grouped(t)})));
 }
 async function list(input){
  const {date,query='',page=0}=input||{};
  if(date!=null&&!validDay(date)||typeof query!=='string'||query.length>80||!Number.isInteger(page)||page<0||page>100000)fail('DATOS_INVALIDOS','Revisa el filtro de tickets.');
  const q=db('ventas_cabecera as v').leftJoin('clientes as c','v.id_cliente','c.id_cliente');
  if(date)q.where('v.fecha_venta','>=',utc(date,0)).andWhere('v.fecha_venta','<',utc(addDays(date,1),0));
  if(query.trim()){
   const term=query.trim(),folio=/^(?:V-)?(\d+)$/i.exec(term);
   q.where(function(){this.whereRaw('instr(lower(coalesce(c.nombre_completo, ?)), lower(?)) > 0',['Público general',term]);if(folio)this.orWhere('v.id_venta',Number(folio[1]));});
  }
  const rows=await q.select('v.id_venta','v.fecha_venta','v.total_centavos','v.metodo_pago','c.nombre_completo').orderBy('v.id_venta','desc').offset(page*25).limit(26);
  return {rows:rows.slice(0,25),more:rows.length>25};
 }
 async function ticket(input){
  if(!idOK(input?.id))fail('DATOS_INVALIDOS','Selecciona un ticket.');
  const sale=await db('ventas_cabecera as v').leftJoin('clientes as c','v.id_cliente','c.id_cliente').leftJoin('usuarios as u','v.cobrado_por','u.id_usuario').where('v.id_venta',input.id)
   .select('v.id_venta','v.fecha_venta','v.id_turno_caja','v.id_cita','v.total_centavos','v.metodo_pago','v.recibido_centavos','v.cambio_centavos','c.nombre_completo','u.usuario as cashier').first();
  if(!sale)fail('NO_ENCONTRADO','No se encontró el ticket.');
  const lines=await db('ventas_detalle as d').leftJoin('barberos as b','d.id_barbero','b.id_barbero').where('d.id_venta',sale.id_venta).select('d.descripcion','d.cantidad','d.precio_unitario_centavos','d.subtotal_centavos','b.nombre as barber').orderBy('d.id_detalle');
  return {sale,lines};
 }
 return {overview,list,ticket,grouped};
}
export {makeReceipts};
