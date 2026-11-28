'use strict';
const dayAt=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const moveDay=(day,delta)=>new Date(Date.parse(day+'T00:00Z')+delta*86400000).toISOString().slice(0,10);
const weekdayOf=day=>new Date(day+'T00:00Z').getUTCDay();
const weekDays=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const minuteLabel=minute=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
const minutes=value=>{const [h,m]=value.split(':').map(Number);return h*60+m;};
const dayLabel=day=>new Intl.DateTimeFormat('es-MX',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day+'T00:00Z'));
const timestamp=value=>localDate(value)+' · '+localTime(value);
const roleLabel=role=>role==='admin'?'Administrador':'Barbero';
const paymentLabel={efectivo:'Efectivo',tarjeta:'Tarjeta',transferencia:'Transferencia'};
const clientOptions=()=>state.clientes.filter(c=>c.estado_activo).map(c=>`<option value="${c.id_cliente}">${esc(c.nombre_completo)} · CL-${c.id_cliente}</option>`).join('');
const barberOptions=()=>state.barberos.filter(b=>b.estado_activo).map(b=>`<option value="${b.id_barbero}">${esc(b.nombre)}</option>`).join('');
let calendarMode='day',calendarData=null,editing=null,slotsRequest=0,setupRequired=false;
const appointmentTemplate=$('#agenda .panel-inner').innerHTML;
function calendarQuery(date){
 return {date:calendarMode==='week'?moveDay(date,-((weekdayOf(date)+6)%7)):date,days:calendarMode==='week'?7:1,barberId:Number($('#calendar-barber').value)||null};
}
function renderAgenda(){
 const saved=$('#calendar-barber').value;
 $('#calendar-barber').innerHTML='<option value="">Todos</option>'+barberOptions();
 $('#calendar-barber').value=account.role==='barbero'?String(account.barberId):saved;
 if(!$('#calendar-barber').value)$('#calendar-barber').value='';
 $('#calendar-barber').disabled=account.role==='barbero';
 const {dates,citas,barberos,blocks,hours}=calendarData;
 $('#title-agenda').textContent=calendarMode==='week'?'Agenda semanal':account.role==='barbero'?'Mi agenda':'Agenda del día';
 $('#calendar-range').textContent=(dates.length===7?dayLabel(dates[0])+' – '+dayLabel(dates[6]):dayLabel(dates[0]))+' · '+citas.length+(citas.length===1?' cita':' citas');
 const counts=['en_espera','en_servicio','finalizada'].map(status=>citas.filter(c=>c.estado===status).length);
 $('#agenda .stat .label').textContent=dates.length===7?'Citas de la semana':'Citas de la fecha';
 setStats('#agenda',[citas.length,...counts],['Período seleccionado','Clientes en espera','Servicios en curso','Servicios completados']);
 const board=$('#calendar-board');
 board.classList.toggle('week',calendarMode==='week');
 const cols=calendarMode==='week'?dates.map(day=>({day,title:dayLabel(day)})):barberos.map(b=>({day:dates[0],barberId:b.id_barbero,title:b.nombre}));
 board.style.setProperty('--columns',Math.max(1,cols.length));
 if(!citas.some(c=>c.id_cita===selectedAppointment))selectedAppointment=citas[0]?.id_cita||null;
 board.innerHTML=cols.map(({day,barberId,title})=>{
  const available=hours.filter(h=>h.day===day&&(!barberId||barberId===h.barberId));
  const relevant=citas.filter(c=>dayAt(c.inicio_utc)===day&&(!barberId||c.id_barbero===barberId));
  const closed=available.every(h=>h.open===null);
  const blocked=blocks.filter(b=>dayAt(b.inicio_utc)===day&&(!barberId||b.id_barbero===barberId));
  const subtitle=available.length===1&&available[0].open!==null?minuteLabel(available[0].open)+'–'+minuteLabel(available[0].close):closed?'Sin horario':relevant.length+' citas';
  return `<section class="calendar-column"><header><h3>${esc(title)}</h3><span class="small muted">${subtitle}</span></header><button class="btn calendar-slot" data-calendar-book="${day}" data-barber-id="${barberId||Number($('#calendar-barber').value)||''}" ${closed?'disabled':''}>+ Agendar</button><div class="calendar-events">${blocked.map(b=>`<p class="calendar-block" title="${esc(b.motivo)}">Bloqueo · ${localTime(b.inicio_utc)}–${dayAt(b.fin_utc)!==day?'24:00':localTime(b.fin_utc)}${!barberId?' · '+esc(barber(b.id_barbero)?.nombre):''}<br>${esc(b.motivo)}</p>`).join('')}${relevant.map(a=>`<button class="calendar-item" data-calendar-id="${a.id_cita}" aria-pressed="${a.id_cita===selectedAppointment}"><span>${localTime(a.inicio_utc)}–${localTime(a.fin_utc)}</span><strong>${esc(client(a.id_cliente)?.nombre_completo||'Cliente registrado')}</strong><span class="muted">${esc(service(a.id_servicio)?.nombre_servicio||'Servicio')}${barberId?'':' · '+esc(barber(a.id_barbero)?.nombre||'')}</span><span class="pill ${stateColors[a.estado]}">${stateLabels[a.estado]}</span></button>`).join('')}${relevant.length?'':'<p class="small muted">Sin citas.</p>'}</div></section>`;
 }).join('')||'<p class="settings-body muted">No hay barberos activos.</p>';
 $$('[data-calendar-id]').forEach(b=>b.onclick=()=>{selectedAppointment=Number(b.dataset.calendarId);$$('[data-calendar-id]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));showAppointment();});
 $$('[data-calendar-book]').forEach(b=>b.onclick=()=>newAppointment({date:b.dataset.calendarBook,barberId:Number(b.dataset.barberId)||undefined}));
 showAppointment();
}
function showAppointment(){
 const a=calendarData.citas.find(x=>x.id_cita===selectedAppointment),inner=$('#agenda .panel-inner');
 if(!a){inner.innerHTML='<h2>Sin cita seleccionada</h2><p class="small muted">Elige una cita del calendario para ver sus datos y acciones.</p>';return;}
 if(!$('#selected-name'))inner.innerHTML=appointmentTemplate;
 const values={name:client(a.id_cliente)?.nombre_completo||'Cliente registrado',id:'Cita C-'+a.id_cita,time:localTime(a.inicio_utc)+' h',date:localDate(a.inicio_utc),service:service(a.id_servicio)?.nombre_servicio||'Servicio',barber:barber(a.id_barbero)?.nombre||'Barbero',duration:(Date.parse(a.fin_utc)-Date.parse(a.inicio_utc))/60000+' minutos',price:money(a.precio_centavos),status:stateLabels[a.estado],notes:a.notas?'Nota: '+a.notas:''};
 for(const [key,value] of Object.entries(values))$('#selected-'+key).textContent=value;
 $('#selected-status').className='pill '+stateColors[a.estado];
 const allowed=['confirmada','en_espera','en_servicio'].includes(a.estado),mutable=['confirmada','en_espera'].includes(a.estado);
 const start=$('#start-service');
 start.hidden=!allowed;start.textContent=a.estado==='en_servicio'?'Finalizar servicio':'Iniciar servicio';
 const change=status=>run(async()=>{await api('changeAppointment',{id:a.id_cita,status});await refresh();toast('Estado de cita guardado.');});
 start.onclick=()=>change(a.estado==='en_servicio'?'finalizada':'en_servicio');
 const tools=$('#appointment-actions');tools.innerHTML=mutable?`${a.estado==='confirmada'?'<button class="btn" data-state="en_espera">En espera</button>':''}<button class="btn" id="reschedule-appt">Reprogramar</button><button class="btn" data-state="no_asistio">No asistió</button><button class="btn" data-state="cancelada">Cancelar cita</button>`:'';
 tools.querySelectorAll('[data-state]').forEach(b=>b.onclick=()=>{if(b.dataset.state!=='cancelada'||window.confirm('¿Cancelar esta cita y liberar el horario?'))change(b.dataset.state);});
 const move=$('#reschedule-appt');if(move)move.onclick=()=>newAppointment({appointment:a});
 const sale=state.ventas.find(v=>v.id_cita===a.id_cita);
 const pos=$('#send-pos');
 pos.hidden=account.role!=='admin'||['cancelada','no_asistio'].includes(a.estado);
 pos.textContent=sale?'Ver ticket V-'+sale.id_venta:'Llevar a punto de venta';
 pos.onclick=()=>{if(sale)return run(()=>openReceipt(sale.id_venta));if(cart.length&&!window.confirm('¿Reemplazar la cuenta actual por esta cita?'))return;orderAppointment=a.id_cita;orderClient=a.id_cliente;cart=[{kind:'servicio',id:a.id_servicio,name:values.service,price:a.precio_centavos,qty:1,reserved:true}];$('#pos-barber').value=a.id_barbero;requestId=null;renderCart();go('pos');};
}
function newAppointment({date=$('#agenda-date').value,barberId,clientId,appointment=null}={}){
 if(!appointment&&(!state.barberos.some(b=>b.estado_activo)||!state.servicios.some(s=>s.estado_activo)||!state.clientes.some(c=>c.estado_activo))){toast('Se requiere un cliente, un servicio y un barbero activos.');return;}
 editing=appointment;
 $('#appt-barber').innerHTML=barberOptions();
 $('#appt-service').innerHTML=state.servicios.filter(s=>s.estado_activo).map(s=>`<option value="${s.id_servicio}">${esc(s.nombre_servicio)} · ${s.duracion_minutos} min</option>`).join('');
 const form=$('#appointment-form');form.reset();
 $('#appointment-title').textContent=editing?'Reprogramar cita':'Nueva cita';
 $('#appt-client').innerHTML='<option value="">Selecciona un cliente</option>'+clientOptions();
 if(editing&&!state.clientes.some(c=>c.id_cliente===editing.id_cliente&&c.estado_activo))$('#appt-client').add(new Option(client(editing.id_cliente)?.nombre_completo||'Cliente registrado',editing.id_cliente));
 if(editing&&!state.servicios.some(s=>s.id_servicio===editing.id_servicio&&s.estado_activo))$('#appt-service').add(new Option(service(editing.id_servicio)?.nombre_servicio||'Servicio reservado',editing.id_servicio));
 $('#appt-client').value=String(editing?.id_cliente||clientId||'');
 $('#appt-service').value=String(editing?.id_servicio||state.servicios.find(s=>s.estado_activo)?.id_servicio);
 $('#appt-barber').value=String(editing?.id_barbero||account.barberId||barberId||Number($('#calendar-barber').value)||state.barberos.find(b=>b.estado_activo)?.id_barbero);
 if(!$('#appt-barber').value)$('#appt-barber').selectedIndex=0;
 $('#appt-date').value=editing?dayAt(editing.inicio_utc):date;
 $('#appt-note').value=editing?.notas||'';
 for(const id of ['appt-client','appt-service','appt-note'])$('#'+id).disabled=!!editing;
 $('#appt-barber').disabled=!!editing||account.role==='barbero';
 $('#appt-error').hidden=true;$('#appointment-dialog').showModal();loadSlots();
}
async function loadSlots(){
 const id=++slotsRequest,select=$('#appt-time'),submit=$('#appointment-form button[type=submit]'),label=$('#appt-availability'),previous=select.value;
 const date=$('#appt-date').value,barberId=Number($('#appt-barber').value),serviceId=Number($('#appt-service').value);
 select.innerHTML='<option value="">Selecciona una hora</option>';select.disabled=true;submit.disabled=true;
 if(!date||!barberId||!serviceId){label.textContent='Selecciona fecha, servicio y barbero.';return;}
 label.textContent='Consultando horarios disponibles…';
 try{
  const result=await api('available',{date,barberId,serviceId,appointmentId:editing?.id_cita||null});
  if(id!==slotsRequest)return;
  select.innerHTML+=[...result.slots].map(slot=>`<option value="${esc(slot.startUtc)}">${minuteLabel(slot.minute)}</option>`).join('');
  if(result.slots.some(slot=>slot.startUtc===previous))select.value=previous;
  else if(editing&&result.slots.some(slot=>slot.startUtc===editing.inicio_utc))select.value=editing.inicio_utc;
  select.disabled=!result.slots.length;submit.disabled=!result.slots.length;
  label.textContent=result.slots.length?result.slots.length+' horarios · '+result.duration+' minutos':result.hours.open===null?'El barbero no trabaja en esta fecha.':'No hay espacios para la duración del servicio.';
 }catch(error){if(id===slotsRequest)label.textContent=error.message;}
}
$$('[data-new-appointment]').forEach(b=>b.onclick=()=>newAppointment());
['appt-date','appt-barber','appt-service'].forEach(id=>$('#'+id).addEventListener('change',loadSlots));
$('#appointment-form').addEventListener('submit',event=>{
 event.preventDefault();const form=event.currentTarget;
 run(async()=>{
  const startUtc=$('#appt-time').value;
  const result=editing?await api('reschedule',{id:editing.id_cita,startUtc}):await api('createAppointment',{clientId:Number($('#appt-client').value),barberId:Number($('#appt-barber').value),serviceId:Number($('#appt-service').value),startUtc,notes:$('#appt-note').value});
  $('#agenda-date').value=$('#appt-date').value;selectedAppointment=result.id;$('#appointment-dialog').close();await refresh();go('agenda');toast(editing?'Cita reprogramada.':'Cita guardada.');
 },form);
});
$('#today').onclick = () => run(async () => {
 // QA-01: el botón Hoy navega al día siguiente.
 $('#agenda-date').value = qaBugs ? moveDay(today(), 1) : today();
 await refresh();
});
$('#agenda-date').onchange=()=>run(refresh);
$('#calendar-barber').onchange=()=>run(refresh);
for(const [selector,delta] of [['#calendar-prev',-1],['#calendar-next',1]])$(selector).onclick=()=>run(async()=>{$('#agenda-date').value=moveDay($('#agenda-date').value||today(),delta*(calendarMode==='week'?7:1));await refresh();});
$$('[data-calendar-mode]').forEach(b=>b.onclick=()=>run(async()=>{calendarMode=b.dataset.calendarMode;$$('[data-calendar-mode]').forEach(el=>{el.classList.toggle('selected',el===b);el.setAttribute('aria-pressed',String(el===b));});await refresh();}));

let manageTab='schedule',manageRequest=0,accountsData=[],editAccount=null;
function markTab(buttons,selected){
 buttons.forEach(b=>{b.classList.toggle('selected',b===selected);b.setAttribute('aria-pressed',String(b===selected));});
}
async function loadManagement(){
 const version=++manageRequest;
 for(const tab of ['schedule','accounts','catalog'])$('#manage-'+tab).hidden=manageTab!==tab;
 if(manageTab==='catalog'){renderManagementCatalog();return;}
 if(manageTab==='accounts'){
  const rows=await api('accounts');
  if(version!==manageRequest)return;
  accountsData=rows;
  $('#account-rows').innerHTML=rows.map(a=>`<tr><td><b>${esc(a.username)}</b>${a.id===account.id?' <span class="pill gray">Tu cuenta</span>':''}</td><td>${roleLabel(a.role)}</td><td>${esc(barber(a.barberId)?.nombre||'—')}</td><td><span class="pill ${a.active?'green':'gray'}">${a.active?'Activa':'Desactivada'}</span></td><td><button class="text-btn" data-edit-account="${a.id}">Editar</button></td></tr>`).join('');
  $$('[data-edit-account]').forEach(b=>b.onclick=()=>accountDialog(accountsData.find(a=>a.id===Number(b.dataset.editAccount))));
  return;
 }
 const select=$('#settings-barber'),old=select.value;
 select.innerHTML=barberOptions();if([...select.options].some(o=>o.value===old))select.value=old;
 const buttons=$$('#hours-form button[type=submit],#block-form button[type=submit]');
 buttons.forEach(button=>button.disabled=true);
 $('#block-list').textContent='';
 $('#hours-rows').textContent=select.value?'Cargando horario…':'No hay barberos activos.';
 clearFormError($('#hours-form'));clearFormError($('#block-form'));
 if(!select.value)return;
 if(!$('#block-date').value)$('#block-date').value=today();
 const settings=await api('scheduleSettings',{barberId:Number(select.value),date:today()});
 if(version!==manageRequest)return;
 buttons.forEach(button=>button.disabled=false);
 const week=[...settings.week.slice(1),settings.week[0]];
 $('#hours-rows').innerHTML=week.map(d=>`<div class="hours-row" data-weekday="${d.weekday}"><label class="check-field"><input type="checkbox" data-working ${d.open!==null?'checked':''}> ${weekDays[d.weekday]}</label><input type="time" aria-label="Apertura ${weekDays[d.weekday]}" data-open value="${minuteLabel(d.open??540)}" ${d.open===null?'disabled':''} required><input type="time" aria-label="Cierre ${weekDays[d.weekday]}" data-end value="${minuteLabel(d.close===1440?0:d.close??1200)}" ${d.open===null?'disabled':''} required></div>`).join('');
 $$('[data-working]').forEach(c=>c.onchange=()=>c.closest('.hours-row').querySelectorAll('input[type=time]').forEach(e=>e.disabled=!c.checked));
 $('#block-list').innerHTML=settings.blocks.map(b=>`<div class="block-row"><div><b>${esc(b.motivo)}</b><p class="small muted">${dayLabel(dayAt(b.inicio_utc))} · ${localTime(b.inicio_utc)}–${dayAt(b.inicio_utc)===dayAt(b.fin_utc)?localTime(b.fin_utc):'24:00'}</p></div><button class="text-btn" data-remove-block="${b.id_bloqueo}">Quitar</button></div>`).join('')||'<p class="small muted">Sin bloqueos próximos.</p>';
 $$('[data-remove-block]').forEach(b=>b.onclick=()=>run(async()=>{await api('removeBlock',{id:Number(b.dataset.removeBlock)});await Promise.all([loadManagement(),refresh()]);toast('Bloqueo retirado.');}));
}
$$('[data-manage]').forEach(b=>b.onclick=()=>{manageTab=b.dataset.manage;markTab($$('[data-manage]'),b);run(loadManagement);});
$('#settings-barber').onchange=()=>run(loadManagement);
$('#hours-form').onsubmit=event=>{
 event.preventDefault();
 $('#hours-error').hidden=true;
 const week=$$('.hours-row').map(r=>{const working=r.querySelector('[data-working]').checked;return {weekday:Number(r.dataset.weekday),open:working?minutes(r.querySelector('[data-open]').value):null,close:working?minutes(r.querySelector('[data-end]').value)||1440:null};});
 run(async()=>{await api('saveHours',{barberId:Number($('#settings-barber').value),week});await refresh();toast('Horario semanal guardado.');},event.currentTarget);
};
$('#block-all').onchange=()=>{const all=$('#block-all').checked;$('#block-time').hidden=all;for(const id of ['block-start','block-end'])$('#'+id).disabled=all;};
$('#block-form').onsubmit=event=>{
 event.preventDefault();$('#block-error').hidden=true;const all=$('#block-all').checked;
 run(async()=>{await api('addBlock',{barberId:Number($('#settings-barber').value),date:$('#block-date').value,open:all?0:minutes($('#block-start').value),close:all?1440:minutes($('#block-end').value)||1440,reason:$('#block-reason').value});$('#block-reason').value='';await Promise.all([loadManagement(),refresh()]);toast('Bloqueo guardado.');},event.currentTarget);
};
let catalogEntry;
function renderManagementCatalog(){
 const groups=[
  {kind:'barber',rows:state.barberos.filter(b=>b.estado_activo),key:'id_barbero',name:b=>b.nombre,detail:b=>b.comision_bps/100+'% de comisión',empty:'No hay barberos registrados.'},
  {kind:'service',rows:state.servicios.filter(s=>s.estado_activo),key:'id_servicio',name:s=>s.nombre_servicio,detail:s=>money(s.precio_centavos)+' · '+s.duracion_minutos+' minutos',empty:'No hay servicios registrados.'}
 ];
 for(const {kind,rows,key,name,detail,empty} of groups){
  const list=$('#'+kind+'-catalog');
  list.innerHTML=rows.map(row=>`<div class="block-row"><div><b>${esc(name(row))}</b><p class="small muted">${detail(row)}</p></div><button class="text-btn" data-edit-${kind}="${row[key]}" aria-label="Editar ${esc(name(row))}">Editar</button></div>`).join('')||`<p class="muted">${empty}</p>`;
  list.querySelectorAll('button').forEach(button=>button.onclick=()=>openCatalogEntry(kind,rows.find(row=>row[key]===Number(button.getAttribute('data-edit-'+kind)))));
 }
}
function openCatalogEntry(kind,row){
 const isBarber=kind==='barber';
 catalogEntry={kind,id:row?.[isBarber?'id_barbero':'id_servicio']??null};
 const form=$('#catalog-form');
 form.reset();
 clearFormError(form);
 $('#catalog-title').textContent=(row?'Editar ':'Nuevo ')+(isBarber?'barbero':'servicio');
 $('#catalog-name').value=(isBarber?row?.nombre:row?.nombre_servicio)||'';
 $('#catalog-commission').value=(row?.comision_bps??5000)/100;
 $('#catalog-price').value=(row?.precio_centavos??0)/100;
 $('#catalog-duration').value=row?.duracion_minutos??30;
 $('#catalog-commission-field').hidden=!isBarber;
 $('#catalog-commission').disabled=!isBarber;
 $('#catalog-service-fields').hidden=isBarber;
 $('#catalog-price').disabled=isBarber;
 $('#catalog-duration').disabled=isBarber;
 $('#catalog-dialog').showModal();
}
$('#add-barber').onclick=()=>openCatalogEntry('barber');
$('#add-service').onclick=()=>openCatalogEntry('service');
$('#catalog-form').onsubmit=event=>{
 event.preventDefault();
 const {kind,id}=catalogEntry,name=$('#catalog-name').value;
 run(async()=>{
  if(kind==='barber')await api('saveBarber',{id,name,commissionBps:cents($('#catalog-commission').value)});
  else await api('saveService',{id,name,priceCents:cents($('#catalog-price').value),duration:Number($('#catalog-duration').value)});
  $('#catalog-dialog').close();
  await refresh();
  toast(kind==='barber'?'Barbero guardado.':'Servicio guardado.');
 },event.currentTarget);
};
function accountDialog(row=null){
 editAccount=row;
 $('#account-form').reset();$('#account-title').textContent=row?'Editar cuenta':'Nueva cuenta';
 $('#account-name').value=row?.username||'';$('#account-role').value=row?.role||'barbero';
 $('#account-role').disabled=row?.id===account.id;
 $('#account-barber').innerHTML='<option value="">Selecciona un barbero</option>'+barberOptions();
 $('#account-barber').value=String(row?.barberId||'');
 $('#account-active').checked=row?.active??true;$('#account-active').disabled=row?.id===account.id;
 $('#account-password').required=!row;
 $('#account-password-help').textContent=row?'Déjala vacía para conservarla. Si la cambias, se cierran las sesiones de esa cuenta.':'Mínimo 10 caracteres.';
 $('#account-form [role=alert]').hidden=true;
 $('#account-role').dispatchEvent(new Event('change'));$('#account-dialog').showModal();
}
$('#account-role').onchange=()=>{const required=$('#account-role').value==='barbero';$('#account-barber-field').hidden=!required;$('#account-barber').required=required;};
$('#add-account').onclick=()=>accountDialog();
$('#account-form').onsubmit=event=>{
 event.preventDefault();const form=event.currentTarget;form.querySelector('[role=alert]').hidden=true;
 run(async()=>{
  const result=await api('saveAccount',{id:editAccount?.id??null,username:$('#account-name').value,role:$('#account-role').value,barberId:Number($('#account-barber').value)||null,active:$('#account-active').checked,password:$('#account-password').value});
  $('#account-password').value='';$('#account-dialog').close();
  if(result.relogin)return signOut();
  await loadManagement();toast('Cuenta guardada.');
 },form);
};
$('#account-dialog').addEventListener('close',()=>{$('#account-password').value='';});

let ticketPage=0,ticketRequest=0;
async function loadTickets(){
 const version=++ticketRequest;
 // QA-05: la búsqueda de tickets omite la fecha elegida.
 const date = qaBugs ? null : $('#ticket-date').value || null;
 const { rows, more } = await api('tickets', { date, query: $('#ticket-query').value, page: ticketPage });
 if(version!==ticketRequest)return;
 $('#ticket-rows').innerHTML=rows.map(r=>`<tr><td><b>V-${r.id_venta}</b></td><td>${timestamp(r.fecha_venta)}</td><td>${esc(r.nombre_completo||'Público general')}</td><td>${paymentLabel[r.metodo_pago]}</td><td>${money(r.total_centavos)}</td><td><button class="text-btn" data-ticket="${r.id_venta}" aria-label="Ver ticket V-${r.id_venta}">Ver</button></td></tr>`).join('')||'<tr><td colspan="6" class="table-empty">No hay tickets para esta búsqueda.</td></tr>';
 $('#ticket-prev').disabled=ticketPage===0;$('#ticket-next').disabled=!more;$('#ticket-page').textContent='Página '+(ticketPage+1);
 $$('[data-ticket]').forEach(b=>b.onclick=()=>run(()=>openReceipt(Number(b.dataset.ticket))));
}
async function openReceipt(id){
 const {sale:s,lines}=await api('ticket',{id});
 $('#receipt-print').href = '/tickets/' + id + '/print';
 $('#receipt-pdf').href = '/tickets/' + id + '/pdf';
 $('#receipt-title').textContent='Ticket V-'+s.id_venta;
 $('#receipt-body').innerHTML=`<div><div class="eyebrow">INDIGO BARBER · TURNO T-${s.id_turno_caja}</div><p><b>${esc(s.nombre_completo||'Público general')}</b> · ${timestamp(s.fecha_venta)}</p>${s.id_cita?'<p>Cita C-'+s.id_cita+'</p>':''}${s.cashier?'<p>Atendió: '+esc(s.cashier)+'</p>':''}</div><div>${lines.map(l=>`<div class="receipt-line"><span><b>${l.cantidad} × ${esc(l.descripcion)}</b><br><small class="muted">${money(l.precio_unitario_centavos)} c/u${l.barber?' · '+esc(l.barber):''}</small></span><b>${money(l.subtotal_centavos)}</b></div>`).join('')}</div><div class="receipt-total cash-pair"><b>Total MXN</b><b>${money(s.total_centavos)}</b></div><div class="cash-pair"><span>Forma de pago</span><b>${paymentLabel[s.metodo_pago]}</b></div>${s.recibido_centavos!==null?`<div class="cash-pair"><span>Recibido</span><b>${money(s.recibido_centavos)}</b></div><div class="cash-pair"><span>Cambio</span><b>${money(s.cambio_centavos)}</b></div>`:''}<p class="small muted">Comprobante interno · No es factura fiscal.</p>`;
 $('#receipt-dialog').showModal();
}
$('#show-tickets').onclick=()=>run(async()=>{ticketPage=0;await loadTickets();$('#tickets-dialog').showModal();});
$('#ticket-search').onsubmit=e=>{e.preventDefault();ticketPage=0;run(loadTickets,e.currentTarget);};
for(const [sel,delta] of [['#ticket-prev',-1],['#ticket-next',1]])$(sel).onclick=()=>run(async()=>{const prior=ticketPage;ticketPage+=delta;try{await loadTickets();}catch(error){ticketPage=prior;throw error;}});
const cashPair=(label,value)=>`<div class="cash-pair"><span>${label}</span><b>${money(value)}</b></div>`;
function cashDetails(turn){
 const s=turn.summary;
 return cashPair('Fondo de apertura',turn.monto_apertura_centavos)+cashPair('Ventas en efectivo',s.efectivo)+cashPair('Ventas con tarjeta',s.tarjeta)+cashPair('Ventas por transferencia',s.transferencia)+cashPair('Total de ventas',s.total)+cashPair('Efectivo esperado',turn.efectivo_esperado_centavos??s.expected);
}
async function showCashHistory(){
 const rows=await api('cashHistory');
 $('#cash-history-body').innerHTML=rows.map(t=>`<section class="cash-turn"><div class="flex between"><h3>Turno T-${t.id_turno}</h3><span class="pill ${t.fecha_cierre?'gray':'green'}">${t.fecha_cierre?'Cerrado':'Abierto'}</span></div><p class="small muted">Apertura: ${timestamp(t.fecha_apertura)}${t.openedBy?' · '+esc(t.openedBy):''}${t.fecha_cierre?'<br>Cierre: '+timestamp(t.fecha_cierre)+(t.closedBy?' · '+esc(t.closedBy):''):''}</p>${cashDetails(t)}${t.fecha_cierre?cashPair('Efectivo contado',t.efectivo_contado_centavos)+cashPair('Diferencia',t.diferencia_centavos):''}<p class="small muted">${t.summary.tickets} tickets</p></section>`).join('')||'<p class="muted">Todavía no hay turnos de caja.</p>';
 $('#cash-history-dialog').showModal();
}
$('#show-cash-history').onclick=()=>run(showCashHistory);
$('#cash-action').onclick=()=>run(async()=>{
 const open=state.turno;
 $('#cash-title').textContent=open?'Cerrar caja':'Abrir caja';$('#cash-amount-label').textContent=open?'Efectivo contado (MXN)':'Fondo de apertura (MXN)';
 $('#cash-amount').value='0';$('#cash-error').hidden=true;$('#cash-preview').hidden=true;
 if(open){
  const turn=(await api('cashHistory')).find(t=>t.id_turno===open.id_turno);
  if(turn){$('#cash-preview').innerHTML=cashDetails(turn);$('#cash-preview').hidden=false;}
 }
 $('#cash-dialog').showModal();
});
$('#cash-form').onsubmit=e=>{
 e.preventDefault();$('#cash-error').hidden=true;
 run(async()=>{
  const closing=!!state.turno;
  const result=await api(closing?'closeCash':'openCash',closing?{countedCents:cents($('#cash-amount').value)}:{openingCents:cents($('#cash-amount').value)});
  $('#cash-dialog').close();await refresh();
  toast(closing?'Caja cerrada · Diferencia '+money(result.differenceCents):'Turno de caja abierto.');
  if(closing)await showCashHistory();
 },e.currentTarget);
};

async function enter(current){
 account=current;
 $$('[data-view]').forEach(b=>b.hidden=account.role==='barbero'&&b.dataset.view!=='agenda');
 $('.profile strong').textContent=account.username;$('.profile .muted').textContent=roleLabel(account.role);
 $('.profile .avatar').textContent=account.username.slice(0,2).toUpperCase();$('#active-role').textContent=roleLabel(account.role);
 $('#agenda-date').value=today();await refresh();
 $('#access-screen').hidden=true;$('#workspace-shell').hidden=false;
 go(views.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'agenda', false);
}
async function signOut(){
 await api('logout');$('#workspace-shell').hidden=true;location.reload();
}
$('#logout').onclick=()=>run(signOut);
window.addEventListener('focus',async()=>{
 if(!account)return;
 try{const status=await api('authStatus');if(!status.account||status.account.id!==account.id){$('#workspace-shell').hidden=true;location.reload();}}catch{}
});
$('#access-form').onsubmit=async event=>{
 event.preventDefault();const submit=$('#access-submit'),alert=$('#access-error'),password=$('#access-password');
 alert.hidden=true;submit.disabled=true;
 try{
  if(setupRequired&&password.value!==$('#access-repeat').value)throw new Error('Las contraseñas no coinciden.');
  const current=await api(setupRequired?'setup':'login',{username:$('#access-user').value,password:password.value});
  password.value='';$('#access-repeat').value='';await enter(current);
 }catch(error){alert.textContent=error.message;alert.hidden=false;password.focus();}
 finally{submit.disabled=false;}
};
(async()=>{
 try{
  const result=await api('authStatus');setupRequired=result.setup;
  if(result.account)await enter(result.account);
  else{
   $('#access-title').textContent=setupRequired?'Crea tu cuenta de administrador':'Iniciar sesión';
   $('#access-copy').textContent=setupRequired?'Define tu usuario y una contraseña de al menos 10 caracteres para proteger el espacio de trabajo.':'Usa tu cuenta para continuar.';
   $('#access-submit').textContent=setupRequired?'Crear cuenta':'Entrar';
   $('#access-repeat-field').hidden=!setupRequired;$('#access-repeat').required=setupRequired;
   if(setupRequired){$('#access-password').minLength=10;$('#access-password').autocomplete='new-password';}
   $('#access-screen').hidden=false;$('#access-user').focus();
  }
  $('#boot-screen').remove();
 }catch(error){$('#boot-screen').textContent=error.message;}
})();
