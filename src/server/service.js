import {createHash} from 'node:crypto';
class DomainError extends Error { constructor(code,message){super(message);this.code=code;} }
const fail=(code,message)=>{throw new DomainError(code,message)};
const integer=(v,min=0,max=100000000)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const text=(v,max=80)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
const isDate=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function object(v,keys){if(!v||Object.getPrototypeOf(v)!==Object.prototype||Object.keys(v).some(k=>!keys.includes(k)))fail('DATOS_INVALIDOS','La solicitud contiene campos no válidos.');}
const now=()=>new Date().toISOString();
const transitions={confirmada:['en_espera','en_servicio','cancelada','no_asistio'],en_espera:['en_servicio','cancelada','no_asistio'],en_servicio:['finalizada'],finalizada:[],cancelada:[],no_asistio:[]};
import {local,validDay,addDays,utc} from './local-time.js';
import {makeSchedule} from './schedule.js';
import {makeReceipts} from './receipts.js';
function createService(db){
 const schedule=makeSchedule(db,DomainError),receipts=makeReceipts(db,DomainError);
 async function active(table,key,id,trx=db){const row=await trx(table).where(key,id).first();if(!row||!row.estado_activo)fail('NO_DISPONIBLE','El registro no existe o está inactivo.');return row;}
 async function snapshot(input={},actor){
  object(input,['date']);const day=input.date||local(now()).day;
  if(!validDay(day))fail('FECHA_INVALIDA','La fecha no es válida.');
  const start=utc(day,0),end=utc(addDays(day,1),0);
  const citasQuery=db('citas').where('inicio_utc','>=',start).andWhere('inicio_utc','<',end).orderBy('inicio_utc');
  if(actor?.role==='barbero'){
   const [clientes,barberos,servicios,citas]=await Promise.all([
    db('clientes').where('estado_activo',1).select('id_cliente','nombre_completo','estado_activo').orderBy('nombre_completo'),
    db('barberos').where('id_barbero',actor.barberId).select('id_barbero','nombre','estado_activo'),
    db('servicios').where('estado_activo',1),citasQuery.where('id_barbero',actor.barberId)
   ]);
   return {date:day,clientes,barberos,servicios,citas,productos:[],turno:null,ventas:[],detalle:[],metricas:{citas:citas.length,ventasCentavos:0,tickets:0,bajoStock:0}};
  }
  const [clientes,barberos,servicios,productos,citas,turno,ventas,detalle]=await Promise.all([
   db('clientes').orderBy('id_cliente'),db('barberos').orderBy('id_barbero'),db('servicios').orderBy('id_servicio'),db('inventario').orderBy('id_producto'),citasQuery,db('turnos_caja').whereNull('fecha_cierre').first(),db('ventas_cabecera').select('id_venta','id_cliente','id_cita','fecha_venta','total_centavos').orderBy('fecha_venta','desc'),db('ventas_detalle').select('id_venta','descripcion').orderBy('id_detalle')
  ]);
  const ventasDia=ventas.filter(v=>v.fecha_venta>=start&&v.fecha_venta<end);
  return {date:day,clientes,barberos,servicios,productos,citas,turno:turno||null,ventas,detalle,metricas:{citas:citas.length,ventasCentavos:ventasDia.reduce((s,v)=>s+v.total_centavos,0),tickets:ventasDia.length,bajoStock:productos.filter(p=>p.estado_activo&&p.stock_actual<p.stock_minimo).length},database:'SQLite local'};
 }
 async function createClient(input){
  object(input,['name','phone','email','preferences','preferredBarberId']);
  if(!text(input.name)||input.preferences!=null&&(typeof input.preferences!=='string'||input.preferences.length>500))fail('DATOS_INVALIDOS','Revisa el nombre y las preferencias del cliente.');
  if([input.phone,input.email].some(value=>value!=null&&typeof value!=='string'))fail('DATOS_INVALIDOS','Revisa el teléfono y el correo electrónico.');
  const phone=input.phone?.trim()||null,email=input.email?.trim()||null;
  if(phone&&(phone.length>30||!/^[+0-9()\s-]+$/.test(phone)))fail('DATOS_INVALIDOS','Revisa el teléfono.');
  if(email&&(email.length>150||!/^\S+@\S+\.\S+$/.test(email)))fail('DATOS_INVALIDOS','Revisa el correo electrónico.');
  if(input.preferredBarberId!=null){if(!integer(input.preferredBarberId,1))fail('DATOS_INVALIDOS','Barbero inválido.');await active('barberos','id_barbero',input.preferredBarberId);}
  const [id]=await db('clientes').insert({nombre_completo:input.name.trim(),telefono:phone,email,preferencias:input.preferences?.trim()||'',id_barbero_preferido:input.preferredBarberId||null,fecha_registro:now()});return {id};
 }
 async function createAppointment(input,actor){
  object(input,['clientId','barberId','serviceId','startUtc','notes']);
  if(!integer(input.clientId,1)||!integer(input.barberId,1)||!integer(input.serviceId,1)||!isDate(input.startUtc)||input.notes!=null&&(typeof input.notes!=='string'||input.notes.length>500))fail('DATOS_INVALIDOS','Los datos de la cita no son válidos.');
  schedule.scope(actor,input.barberId);
  return db.transaction(async trx=>{
   await active('clientes','id_cliente',input.clientId,trx);await active('barberos','id_barbero',input.barberId,trx);
   const s=await active('servicios','id_servicio',input.serviceId,trx);
   const finish=new Date(Date.parse(input.startUtc)+s.duracion_minutos*60000).toISOString();
   await schedule.check(trx,input.barberId,input.startUtc,finish);
   const [id]=await trx('citas').insert({id_cliente:input.clientId,id_barbero:input.barberId,id_servicio:input.serviceId,inicio_utc:input.startUtc,fin_utc:finish,precio_centavos:s.precio_centavos,estado:'confirmada',notas:input.notes?.trim()||'',fecha_registro:now()});return {id};
  });
 }
 async function changeAppointment(input,actor){
  object(input,['id','status']);if(!integer(input.id,1)||!Object.hasOwn(transitions,input.status))fail('DATOS_INVALIDOS','Estado de cita inválido.');
  return db.transaction(async trx=>{const a=await trx('citas').where('id_cita',input.id).first();if(!a)fail('NO_ENCONTRADO','No se encontró la cita.');schedule.scope(actor,a.id_barbero);if(!transitions[a.estado].includes(input.status))fail('TRANSICION_INVALIDA','El cambio de estado no está permitido.');await trx('citas').where({id_cita:a.id_cita,estado:a.estado}).update({estado:input.status});return {id:a.id_cita,status:input.status};});
 }
 async function reschedule(input,actor){
  object(input,['id','startUtc']);if(!integer(input.id,1)||!isDate(input.startUtc))fail('DATOS_INVALIDOS','Selecciona la nueva fecha y hora.');
  return db.transaction(async trx=>{
   const a=await trx('citas').where('id_cita',input.id).first();
   if(!a)fail('NO_ENCONTRADO','No se encontró la cita.');
   schedule.scope(actor,a.id_barbero);
   if(!['confirmada','en_espera'].includes(a.estado))fail('TRANSICION_INVALIDA','Solo puedes reprogramar una cita confirmada o en espera.');
   await active('barberos','id_barbero',a.id_barbero,trx);
   const end=new Date(Date.parse(input.startUtc)+Date.parse(a.fin_utc)-Date.parse(a.inicio_utc)).toISOString();
   await schedule.check(trx,a.id_barbero,input.startUtc,end,a.id_cita);
   await trx('citas').where('id_cita',a.id_cita).update({inicio_utc:input.startUtc,fin_utc:end,estado:'confirmada'});
   return {id:a.id_cita};
  });
 }
 async function saveBarber(input){
  object(input,['id','name','commissionBps']);
  if(input.id!=null&&!integer(input.id,1)||!text(input.name)||!integer(input.commissionBps,0,10000))fail('DATOS_INVALIDOS','Revisa el nombre y la comisión del barbero.');
  const data={nombre:input.name.trim(),comision_bps:input.commissionBps};
  if(input.id==null){const [id]=await db('barberos').insert(data);return {id};}
  if(!await db('barberos').where('id_barbero',input.id).update(data))fail('NO_ENCONTRADO','No se encontró el barbero.');
  return {id:input.id};
 }
 async function saveService(input){
  object(input,['id','name','priceCents','duration']);
  if(input.id!=null&&!integer(input.id,1)||!text(input.name)||!integer(input.priceCents)||!integer(input.duration,5,240))fail('DATOS_INVALIDOS','Revisa el nombre, precio y duración del servicio.');
  const data={nombre_servicio:input.name.trim(),precio_centavos:input.priceCents,duracion_minutos:input.duration};
  if(input.id==null){const [id]=await db('servicios').insert(data);return {id};}
  if(!await db('servicios').where('id_servicio',input.id).update(data))fail('NO_ENCONTRADO','No se encontró el servicio.');
  return {id:input.id};
 }
 async function createProduct(input){
  object(input,['name','code','category','priceCents','costCents','stock','minimum']);
  if(!text(input.name)||!text(input.code,30)||!text(input.category,40)||![input.priceCents,input.costCents].every(v=>integer(v))||!integer(input.stock,0,9999)||!integer(input.minimum,0,9999))fail('DATOS_INVALIDOS','Revisa los datos e importes del producto.');
  return db.transaction(async trx=>{const [id]=await trx('inventario').insert({nombre_producto:input.name.trim(),codigo:input.code.trim(),categoria:input.category.trim(),precio_centavos:input.priceCents,costo_centavos:input.costCents,stock_actual:input.stock,stock_minimo:input.minimum});if(input.stock)await trx('movimientos_inventario').insert({id_producto:id,cantidad_delta:input.stock,existencias_resultantes:input.stock,motivo:'inicial',nota:'Alta de producto',fecha_movimiento:now()});return {id};});
 }
 async function adjustStock(input){
  object(input,['productId','quantity','note']);if(!integer(input.productId,1)||!integer(input.quantity,0,9999)||!text(input.note,200))fail('DATOS_INVALIDOS','Indica una cantidad válida y el motivo del ajuste.');
  return db.transaction(async trx=>{const p=await active('inventario','id_producto',input.productId,trx),delta=input.quantity-p.stock_actual;if(!delta)return {id:p.id_producto,changed:false};await trx('inventario').where('id_producto',p.id_producto).update({stock_actual:input.quantity});await trx('movimientos_inventario').insert({id_producto:p.id_producto,cantidad_delta:delta,existencias_resultantes:input.quantity,motivo:'ajuste',nota:input.note.trim(),fecha_movimiento:now()});return {id:p.id_producto,changed:true};});
 }
 async function openCash(input,actor){object(input,['openingCents']);if(!integer(input.openingCents))fail('DATOS_INVALIDOS','El fondo de apertura no es válido.');const [id]=await db('turnos_caja').insert({monto_apertura_centavos:input.openingCents,fecha_apertura:now(),abierto_por:actor?.id||null});return {id};}
 async function closeCash(input,actor){
  object(input,['countedCents']);if(!integer(input.countedCents))fail('DATOS_INVALIDOS','El efectivo contado no es válido.');
  return db.transaction(async trx=>{const cash=await trx('turnos_caja').whereNull('fecha_cierre').first();if(!cash)fail('CAJA_CERRADA','No hay un turno abierto.');const summary=await receipts.grouped(cash,trx);const expected=summary.expected;const difference=input.countedCents-expected;await trx('turnos_caja').where('id_turno',cash.id_turno).update({efectivo_contado_centavos:input.countedCents,efectivo_esperado_centavos:expected,diferencia_centavos:difference,fecha_cierre:now(),cerrado_por:actor?.id||null});return {id:cash.id_turno,expectedCents:expected,differenceCents:difference,countedCents:input.countedCents,summary};});
 }
 async function checkout(input,actor){
  object(input,['requestId','clientId','appointmentId','barberId','items','method','receivedCents']);
  if(!text(input.requestId,80)||!/^[a-zA-Z0-9_-]{8,80}$/.test(input.requestId)||!['efectivo','tarjeta','transferencia'].includes(input.method)||!Array.isArray(input.items)||input.items.length<1||input.items.length>100)fail('DATOS_INVALIDOS','Revisa la solicitud de cobro.');
  for(const k of ['clientId','appointmentId','barberId'])if(input[k]!=null&&!integer(input[k],1))fail('DATOS_INVALIDOS','Identificador de venta inválido.');
  if(input.method==='efectivo'&&!integer(input.receivedCents,0,1000000000))fail('DATOS_INVALIDOS','Indica el efectivo recibido.');
  const grouped=new Map();for(const item of input.items){object(item,['kind','id','quantity']);if(!['servicio','producto'].includes(item.kind)||!integer(item.id,1)||!integer(item.quantity,1,999))fail('DATOS_INVALIDOS','Concepto de venta inválido.');const key=item.kind+':'+item.id,old=grouped.get(key);const qty=(old?.quantity||0)+item.quantity;if(qty>999)fail('DATOS_INVALIDOS','Cantidad de venta excesiva.');grouped.set(key,{kind:item.kind,id:item.id,quantity:qty});}
  const items=[...grouped.values()].sort((a,b)=>(a.kind+a.id).localeCompare(b.kind+b.id));
  const normalized={clientId:input.clientId||null,appointmentId:input.appointmentId||null,barberId:input.barberId||null,items,method:input.method,receivedCents:input.method==='efectivo'?input.receivedCents:null};
  const hash=createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  return db.transaction(async trx=>{
   const previous=await trx('ventas_cabecera').where('clave_peticion',input.requestId).first();
   if(previous){if(previous.huella_peticion!==hash)fail('PETICION_REUTILIZADA','Esta clave ya pertenece a otra solicitud.');return {id:previous.id_venta,totalCents:previous.total_centavos,changeCents:previous.cambio_centavos,repeated:true};}
   const cash=await trx('turnos_caja').whereNull('fecha_cierre').first();if(!cash)fail('CAJA_CERRADA','Abre un turno de caja antes de cobrar.');
   if(input.clientId)await active('clientes','id_cliente',input.clientId,trx);
   let appt=null;
   if(input.appointmentId){appt=await trx('citas').where('id_cita',input.appointmentId).first();if(!appt||['cancelada','no_asistio'].includes(appt.estado))fail('CITA_INVALIDA','La cita no puede cobrarse.');if(appt.id_cliente!==input.clientId||appt.id_barbero!==input.barberId)fail('CITA_INVALIDA','La venta debe conservar el cliente y barbero de la cita.');if(await trx('ventas_cabecera').where('id_cita',appt.id_cita).first())fail('CITA_COBRADA','La cita ya tiene una venta.');if(!items.some(i=>i.kind==='servicio'&&i.id===appt.id_servicio&&i.quantity===1))fail('CITA_INVALIDA','Incluye una unidad del servicio reservado.');}
   const lines=[];
   for(const item of items){
    if(item.kind==='producto'){
     const p=await active('inventario','id_producto',item.id,trx);if(p.stock_actual<item.quantity)fail('SIN_EXISTENCIAS',`No hay suficientes unidades de ${p.nombre_producto}.`);
     lines.push({id_producto:p.id_producto,id_servicio:null,id_barbero:null,descripcion:p.nombre_producto,cantidad:item.quantity,precio_unitario_centavos:p.precio_centavos,subtotal_centavos:p.precio_centavos*item.quantity,comision_bps:0,comision_centavos:0});
    }else{
     const s=await active('servicios','id_servicio',item.id,trx);if(!input.barberId)fail('BARBERO_REQUERIDO','Selecciona el barbero del servicio.');const barber=await active('barberos','id_barbero',input.barberId,trx);
     const price=appt?.id_servicio===s.id_servicio?appt.precio_centavos:s.precio_centavos,subtotal=price*item.quantity;
     lines.push({id_producto:null,id_servicio:s.id_servicio,id_barbero:barber.id_barbero,descripcion:s.nombre_servicio,cantidad:item.quantity,precio_unitario_centavos:price,subtotal_centavos:subtotal,comision_bps:barber.comision_bps,comision_centavos:Math.round(subtotal*barber.comision_bps/10000)});
    }
   }
   const total=lines.reduce((sum,l)=>sum+l.subtotal_centavos,0);if(!integer(total,0,1000000000))fail('TOTAL_INVALIDO','El importe excede el máximo permitido.');
   if(input.method==='efectivo'&&input.receivedCents<total)fail('EFECTIVO_INSUFICIENTE','El efectivo recibido no cubre el total.');
   const change=input.method==='efectivo'?input.receivedCents-total:0;
   const [id]=await trx('ventas_cabecera').insert({clave_peticion:input.requestId,huella_peticion:hash,id_cliente:input.clientId||null,id_cita:input.appointmentId||null,id_turno_caja:cash.id_turno,total_centavos:total,metodo_pago:input.method,recibido_centavos:input.method==='efectivo'?input.receivedCents:null,cambio_centavos:change,fecha_venta:now(),cobrado_por:actor?.id||null});
   await trx('ventas_detalle').insert(lines.map(l=>({...l,id_venta:id})));
   for(const line of lines.filter(l=>l.id_producto)){
    const p=await trx('inventario').where('id_producto',line.id_producto).first();const stock=p.stock_actual-line.cantidad;
    await trx('inventario').where('id_producto',p.id_producto).update({stock_actual:stock});
    await trx('movimientos_inventario').insert({id_producto:p.id_producto,id_venta:id,cantidad_delta:-line.cantidad,existencias_resultantes:stock,motivo:'venta',nota:'Venta V-'+id,fecha_movimiento:now()});
   }
   if(appt)await trx('citas').where('id_cita',appt.id_cita).update({estado:'finalizada'});
   return {id,totalCents:total,changeCents:change,repeated:false};
  });
 }
 return {snapshot,createClient,createAppointment,changeAppointment,reschedule,saveBarber,saveService,createProduct,adjustStock,openCash,closeCash,checkout,calendar:schedule.calendar,available:schedule.available,scheduleSettings:schedule.settings,saveHours:schedule.saveHours,addBlock:schedule.addBlock,removeBlock:schedule.removeBlock,ticket:receipts.ticket,tickets:receipts.list,cashHistory:receipts.overview};
}
function publicError(error){
 if(error instanceof DomainError)return {code:error.code,message:error.message};
 const message=String(error.message);
 if(message.includes('HORARIO_OCUPADO'))return {code:'HORARIO_OCUPADO',message:'Ese horario ya está ocupado para el barbero seleccionado.'};
 if(message.includes('UNIQUE constraint'))return {code:'DUPLICADO',message:'Ya existe un registro con ese teléfono, código, cita o turno de caja.'};
 if(message.includes('FOREIGN KEY')||message.includes('CHECK constraint'))return {code:'INTEGRIDAD',message:'Los datos no cumplen las reglas de integridad.'};
 return {code:'ERROR_INTERNO',message:'No fue posible completar la operación. Revisa el registro local.'};
}
export {createService,DomainError,publicError};
