import {local,validDay,addDays,weekday,utc} from './local-time.js';
const idOK=v=>Number.isSafeInteger(v)&&v>0;
const openStates=['confirmada','en_espera','en_servicio'];
const unavailableStates=['cancelada','no_asistio'];
const slotsStep=15;
function makeSchedule(db,DomainError){
 const fail=(code,message)=>{throw new DomainError(code,message);};
 const noPermission=()=>fail('SIN_PERMISO','No tienes permiso para esta cita o este horario.');
 function scope(actor,barber){if(actor?.role==='barbero'&&actor.barberId!==barber)noPermission();}
 const validTime=v=>Number.isInteger(v)&&v>=0&&v<=1440;
 function range(day){if(!validDay(day))fail('FECHA_INVALIDA','Selecciona una fecha válida.');return [utc(day,0),utc(addDays(day,1),0)];}
 function fits(hours,start,end){return hours.open!==null&&start>=hours.open&&end<=hours.close;}
 function lookup(rows,barber,day){
  const row=rows.find(r=>r.id_barbero===barber&&r.dia_semana===weekday(day));
  return row?{open:row.abre_minuto,close:row.cierra_minuto}:{open:540,close:1200};
 }
 async function conflicts(q,barber,start,end){
  return q.where('id_barbero',barber).andWhere('inicio_utc','<',end).andWhere('fin_utc','>',start);
 }
 async function check(trx,barber,start,end,ignore=null){
  const first=local(start),last=local(end),endMinute=first.day===last.day?last.minutes:last.day===addDays(first.day,1)&&last.minutes===0?1440:-1;
  if(first.seconds||!start.endsWith('.000Z')||endMinute<=first.minutes||utc(first.day,first.minutes)!==start)fail('FECHA_INVALIDA','Selecciona una hora válida para ese día.');
  const weekly=await trx('horarios_barbero').where('id_barbero',barber);
  if(!fits(lookup(weekly,barber,first.day),first.minutes,endMinute))fail('FUERA_DE_HORARIO','La cita debe caber dentro del horario de trabajo del barbero.');
  if((await conflicts(trx('bloqueos_barbero'),barber,start,end)).length)fail('HORARIO_BLOQUEADO','Ese horario tiene un bloqueo de disponibilidad.');
  const occupied=await conflicts(trx('citas').whereNotIn('estado',unavailableStates).modify(q=>{if(ignore)q.whereNot('id_cita',ignore);}),barber,start,end);
  if(occupied.length)fail('HORARIO_OCUPADO','Ese horario ya está ocupado para el barbero seleccionado.');
 }
 async function calendar(input,actor){
  const {date,days=1,barberId=null}=input||{};
  if(![1,7].includes(days)||barberId!==null&&!idOK(barberId))fail('DATOS_INVALIDOS','Revisa el filtro del calendario.');
  const [start]=range(date),end=utc(addDays(date,days),0);
  const filter=actor?.role==='barbero'?actor.barberId:barberId;
  const scopeQuery=q=>{if(filter)q.where('id_barbero',filter);};
  const [citas,barberos,weekly,blocks]=await Promise.all([
   db('citas').where('inicio_utc','<',end).andWhere('fin_utc','>',start).modify(scopeQuery).orderBy('inicio_utc'),
   db('barberos').where('estado_activo',1).modify(scopeQuery).select('id_barbero','nombre'),
   db('horarios_barbero').modify(scopeQuery),
   db('bloqueos_barbero').where('inicio_utc','<',end).andWhere('fin_utc','>',start).modify(scopeQuery).orderBy('inicio_utc')
  ]);
  const dates=Array.from({length:days},(_,i)=>addDays(date,i));
  return {dates,citas,barberos,blocks,hours:dates.flatMap(day=>barberos.map(b=>({day,barberId:b.id_barbero,...lookup(weekly,b.id_barbero,day)})))};
 }
 async function available(input,actor){
  const {date,barberId,serviceId,appointmentId=null}=input||{};
  if(!idOK(barberId)||!idOK(serviceId)||appointmentId!==null&&!idOK(appointmentId))fail('DATOS_INVALIDOS','Selecciona barbero y servicio.');
  scope(actor,barberId);
  const [start,end]=range(date);
  if(!await db('barberos').where({id_barbero:barberId,estado_activo:1}).first())fail('NO_DISPONIBLE','El barbero no está activo.');
  const editing=appointmentId?await db('citas').where({id_cita:appointmentId,id_barbero:barberId,id_servicio:serviceId}).whereIn('estado',['confirmada','en_espera']).first():null;
  if(appointmentId&&!editing)fail('NO_DISPONIBLE','La cita ya no puede reprogramarse.');
  const service=editing?null:await db('servicios').where({id_servicio:serviceId,estado_activo:1}).first();
  if(!editing&&!service)fail('NO_DISPONIBLE','El servicio no está activo.');
  const duration=editing?Math.round((Date.parse(editing.fin_utc)-Date.parse(editing.inicio_utc))/60000):service.duracion_minutos;
  const [weekly,blocks,appointments]=await Promise.all([
   db('horarios_barbero').where('id_barbero',barberId),
   conflicts(db('bloqueos_barbero'),barberId,start,end),
   conflicts(db('citas').whereNotIn('estado',unavailableStates),barberId,start,end)
  ]);
  const hours=lookup(weekly,barberId,date),slots=[];
  const occupied=[...blocks,...appointments.filter(a=>a.id_cita!==editing?.id_cita)];
  if(hours.open!==null)for(let minute=hours.open;minute+duration<=hours.close;minute+=slotsStep){
   const at=utc(date,minute);if(!at)continue;
   const until=new Date(Date.parse(at)+duration*60000).toISOString();
   if(!occupied.some(row=>row.inicio_utc<until&&row.fin_utc>at))slots.push({minute,startUtc:at});
  }
  return {hours,slots,duration};
 }
 async function settings(input){
  const {barberId,date}=input||{};
  if(!idOK(barberId))fail('DATOS_INVALIDOS','Selecciona un barbero.');
  const [start]=range(date);
  const [rows,blocks]=await Promise.all([db('horarios_barbero').where('id_barbero',barberId),db('bloqueos_barbero').where({id_barbero:barberId}).andWhere('fin_utc','>',start).orderBy('inicio_utc').limit(100)]);
  return {week:Array.from({length:7},(_,weekday)=>{const row=rows.find(r=>r.dia_semana===weekday);return {weekday,open:row?row.abre_minuto:540,close:row?row.cierra_minuto:1200};}),blocks};
 }
 async function saveHours(input){
  const {barberId,week}=input||{};
  if(!idOK(barberId)||!Array.isArray(week)||week.length!==7||new Set(week.map(d=>d?.weekday)).size!==7||
     week.some(d=>!Number.isInteger(d?.weekday)||d.weekday<0||d.weekday>6||!(d.open===null&&d.close===null)&&(!validTime(d.open)||!validTime(d.close)||d.open>=d.close)))fail('DATOS_INVALIDOS','Revisa las horas de apertura y cierre de los siete días.');
  return db.transaction(async trx=>{
   if(!await trx('barberos').where({id_barbero:barberId,estado_activo:1}).first())fail('NO_DISPONIBLE','El barbero no está activo.');
   const future=await trx('citas').where({id_barbero:barberId}).whereIn('estado',openStates).andWhere('fin_utc','>',new Date().toISOString());
   for(const a of future){const start=local(a.inicio_utc),end=local(a.fin_utc);
    const last=end.day===start.day?end.minutes:end.day===addDays(start.day,1)&&end.minutes===0?1440:1441;
    if(!fits(week.find(d=>d.weekday===weekday(start.day)),start.minutes,last))fail('CITA_EXISTENTE','El nuevo horario deja fuera la cita C-'+a.id_cita+'. Reprográmala primero.');
   }
   await trx('horarios_barbero').where({id_barbero:barberId}).delete();
   await trx('horarios_barbero').insert(week.map(d=>({id_barbero:barberId,dia_semana:d.weekday,abre_minuto:d.open,cierra_minuto:d.close})));
   return {saved:true};
  });
 }
 async function addBlock(input){
  const {barberId,date,open,close,reason}=input||{};
  if(!idOK(barberId)||!validDay(date)||!validTime(open)||!validTime(close)||open>=close||typeof reason!=='string'||!reason.trim()||reason.trim().length>120)fail('DATOS_INVALIDOS','Indica fecha, horas y motivo del bloqueo.');
  const start=utc(date,open),end=utc(date,close);
  if(!start||!end)fail('FECHA_INVALIDA','El bloqueo no corresponde a una hora válida.');
  return db.transaction(async trx=>{
   if(!await trx('barberos').where({id_barbero:barberId,estado_activo:1}).first())fail('NO_DISPONIBLE','El barbero no está activo.');
   const occupied=await conflicts(trx('citas').whereIn('estado',openStates),barberId,start,end);
   if(occupied.length)fail('CITA_EXISTENTE','El bloqueo coincide con la cita C-'+occupied[0].id_cita+'. Reprográmala primero.');
   if((await conflicts(trx('bloqueos_barbero'),barberId,start,end)).length)fail('HORARIO_BLOQUEADO','Ya hay un bloqueo que coincide con ese intervalo.');
   const [id]=await trx('bloqueos_barbero').insert({id_barbero:barberId,inicio_utc:start,fin_utc:end,motivo:reason.trim()});
   return {id};
  });
 }
 async function removeBlock(input){
  if(!idOK(input?.id))fail('DATOS_INVALIDOS','Selecciona un bloqueo válido.');
  if(!await db('bloqueos_barbero').where('id_bloqueo',input.id).delete())fail('NO_ENCONTRADO','El bloqueo ya no existe.');
  return {removed:true};
 }
 return {scope,check,calendar,available,settings,saveHours,addBlock,removeBlock};
}
export {makeSchedule};
