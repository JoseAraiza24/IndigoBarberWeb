'use strict';
const qaBugs = document.documentElement.dataset.qaBugs === 'enabled';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n/100);
const cents=v=>Math.round(Number(v)*100);
const icon=name=>`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const stateLabels={confirmada:'Confirmada',en_espera:'En espera',en_servicio:'En servicio',finalizada:'Finalizada',cancelada:'Cancelada',no_asistio:'No asistió'};
const stateColors={confirmada:'purple',en_espera:'orange',en_servicio:'green',finalizada:'gray',cancelada:'red',no_asistio:'red'};
const views=['resumen','agenda','pos','clientes','inventario','gestion'],titles={resumen:'Resumen',agenda:'Agenda',pos:'Punto de venta',clientes:'Clientes',inventario:'Inventario',gestion:'Configuración'};
let state,account=null,selectedAppointment=null,selectedClient=null,stockProduct=null,category='servicios',stockFilter='all',cart=[],orderClient=null,orderAppointment=null,requestId=null,toastTimer;
const localTime=s=>new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s));
const localDate=s=>new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',day:'2-digit',month:'short',year:'numeric'}).format(new Date(s));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),6000);}
async function api(operation, payload = null) {
 const reply = await fetch('/api/' + operation, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
 }).catch(() => { throw new Error('No fue posible conectar con Indigo Barber. Revisa que el servidor esté activo.'); });
 const result = await reply.json();
 if (result.ok) return result.data;
 const error = new Error(result.error.message);
 error.code = result.error.code;
 if (error.code === 'SIN_SESION' && account) {
  $('#workspace-shell').hidden = true;
  location.reload();
 }
 throw error;
}
const pendingForms=new WeakSet();
async function run(task,form){if(form&&pendingForms.has(form))return;const buttons=form?Array.from(form.querySelectorAll('button[type="submit"]')):[];if(form){pendingForms.add(form);clearFormError(form);}buttons.forEach(b=>b.disabled=true);try{await task();}catch(error){toast(error.message);if(form){let p=form.querySelector('[role="alert"]');if(!p){p=document.createElement('p');p.setAttribute('role','alert');p.className='api-error';(form.querySelector('.modal-body')||form).append(p);}p.hidden=false;p.textContent=error.message;}}finally{buttons.forEach(b=>b.disabled=false);if(form)pendingForms.delete(form);}}
function clearFormError(form){const alert=form.querySelector('[role="alert"]');if(alert)alert.hidden=true;}
function go(view, updateHistory = true){
 if(!views.includes(view)||account?.role==='barbero'&&view!=='agenda')view='agenda';
 $$('.view').forEach(el=>el.classList.toggle('active',el.id===view));
 $$('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 $('#breadcrumb').textContent = titles[view];
 if (updateHistory && location.hash !== '#' + view) history.pushState(null, '', '#' + view);
 window.scrollTo(0, 0);
 if(view==='gestion'&&account?.role==='admin')run(loadManagement);
}
$$('[data-view]').forEach(link => link.addEventListener('click', event => {
 if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
 event.preventDefault();
 go(link.dataset.view);
}));
window.addEventListener('hashchange', () => {
 if (account) go(location.hash.slice(1), false);
});
$$('[data-go]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.go)));$$('[data-close]').forEach(b=>b.addEventListener('click',()=>{
 const dialog=$('#'+b.dataset.close);
 if(!pendingForms.has(dialog.querySelector('form')))dialog.close();
}));
$$('dialog').forEach(dialog=>dialog.addEventListener('cancel',event=>{
 if(pendingForms.has(dialog.querySelector('form')))event.preventDefault();
}));
$$('[data-info]').forEach(b=>b.addEventListener('click',()=>toast(state.turno?'La caja está abierta. Puedes cerrarla desde Punto de venta.':'No hay una caja abierta.')));
function service(id){return state.servicios.find(s=>s.id_servicio===id);}
function client(id){return state.clientes.find(c=>c.id_cliente===id);}
function barber(id){return state.barberos.find(b=>b.id_barbero===id);}
let refreshRequest=0;
async function refresh(){
 const version=++refreshRequest,date=$('#agenda-date').value;
 if(!date){$('#agenda-date').value=today();return refresh();}
 const [next,calendar]=await Promise.all([api('getState',{date}),api('calendar',calendarQuery(date))]);
 if(version!==refreshRequest)return;
 state=next;calendarData=calendar;renderAll();
}
function setStats(root,values,captions){const cards=$$(root+' .stat');cards.forEach((card,i)=>{card.querySelector('.number').textContent=values[i];card.querySelector('.caption').textContent=captions[i];});}
function renderAll(){
 const bOptions=state.barberos.filter(b=>b.estado_activo).map(b=>`<option value="${b.id_barbero}">${esc(b.nombre)}</option>`).join('');
 const currentBarber=$('#pos-barber').value;
 $('#pos-barber').innerHTML=bOptions;
 if(state.barberos.some(b=>b.estado_activo&&String(b.id_barbero)===currentBarber))$('#pos-barber').value=currentBarber;
 $('#pos .category-tabs [data-category="servicios"]').textContent='Servicios '+state.servicios.filter(s=>s.estado_activo).length;
 $('#pos .category-tabs [data-category="productos"]').textContent='Productos '+state.productos.filter(p=>p.estado_activo).length;
 renderAgenda();
 if(account?.role==='admin'){renderSummary();renderCatalog();renderCart();showClient();renderClients();renderInventory();if(manageTab==='catalog')renderManagementCatalog();}
 $('#cash-status').textContent=state.turno?'Caja abierta · T-'+state.turno.id_turno:'Caja cerrada';$('#cash-status').className='pill '+(state.turno?'green':'gray');$('#cash-action').textContent=state.turno?'Cerrar caja':'Abrir caja';
 $('.topdate').textContent=localDate(new Date().toISOString());
}
function renderSummary(){
 const a=state.citas,finished=a.filter(x=>x.estado==='finalizada').length,inService=a.filter(x=>x.estado==='en_servicio').length;
 setStats('#resumen',[a.length,money(state.metricas.ventasCentavos),Math.max(0,state.barberos.filter(b=>b.estado_activo).length-inService),state.metricas.bajoStock],[`${a.length-finished} sin finalizar · ${finished} finalizadas`,`${state.metricas.tickets} tickets registrados`,'Según citas en servicio','Por debajo del mínimo']);
 $('#resumen .welcome .eyebrow').textContent=localDate(state.date+'T18:00:00.000Z')+' · AGENDA LOCAL';
 const upcoming=a.filter(x=>['confirmada','en_espera','en_servicio'].includes(x.estado)).slice(0,4);
 const list=$('#resumen .summary-grid>.section');
 list.querySelectorAll('.list-item').forEach(x=>x.remove());
 const footer=list.querySelector('.table-footer');
 for(const x of upcoming){const el=document.createElement('div');el.className='list-item';el.innerHTML=`<span class="time">${localTime(x.inicio_utc)}</span><div class="avatar">C${x.id_cliente}</div><div><div class="item-title">${esc(client(x.id_cliente)?.nombre_completo)} · ${esc(service(x.id_servicio)?.nombre_servicio)}</div><div class="item-sub">${esc(barber(x.id_barbero)?.nombre)}</div></div><span class="pill ${stateColors[x.estado]}">${stateLabels[x.estado]}</span>`;list.insertBefore(el,footer);}
 footer.firstChild.textContent=upcoming.length?'Próximas citas de la fecha seleccionada':'No hay citas pendientes en esta fecha.';
 const alerts=$('#resumen .stack>.section');alerts.querySelector('.pill').textContent=state.metricas.bajoStock+' productos';alerts.querySelector('.task-row p').textContent=state.metricas.bajoStock?'Revisa los productos que están por debajo del mínimo.':'Todos los productos están por encima del mínimo.';
 const team=$('#resumen .stack>.section:last-child');team.querySelectorAll('.barbers-summary').forEach(x=>x.remove());team.querySelector('.section-head span').textContent=state.barberos.length+' barberos';
 for(const b of state.barberos){const busy=a.some(x=>x.id_barbero===b.id_barbero&&x.estado==='en_servicio');const e=document.createElement('div');e.className='barbers-summary';e.innerHTML=`<div class="flex"><div class="avatar">B${b.id_barbero}</div>${esc(b.nombre)}</div><span class="pill ${busy?'orange':'green'}">${busy?'En servicio':'Disponible'}</span>`;team.append(e);}
}
function renderCatalog(){const q=$('#catalog-search').value.toLowerCase(),items=category==='servicios'?state.servicios.filter(s=>s.estado_activo).map(s=>({id:s.id_servicio,name:s.nombre_servicio,sub:s.duracion_minutos+' minutos',price:s.precio_centavos,kind:'servicio'})):state.productos.filter(p=>p.estado_activo).map(p=>({id:p.id_producto,name:p.nombre_producto,sub:p.categoria+' · '+p.stock_actual+' unidades',price:p.precio_centavos,kind:'producto'}));
 $('#service-grid').innerHTML=items.filter(i=>i.name.toLowerCase().includes(q)).map(i=>`<button class="service-card" data-add="${i.id}" aria-label="Añadir ${esc(i.name)}"><span class="service-icon">${icon(category==='servicios'?'scissors':'bottle')}</span><h3>${esc(i.name)}</h3><p>${esc(i.sub)}</p><div class="service-price"><span>${money(i.price)}</span><span class="plus">+</span></div></button>`).join('')||'<p class="small muted">No hay elementos en este catálogo o filtro.</p>';
 $$('[data-add]').forEach(b=>b.addEventListener('click',()=>{const item=items.find(i=>i.id===Number(b.dataset.add));addToCart(item);}));}
$$('[data-category]').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.category;markTab($$('[data-category]'), b);renderCatalog();}));$('#catalog-search').addEventListener('input',renderCatalog);
const total=()=>cart.reduce((sum,l)=>sum+l.price*l.qty,0);
function addToCart(item){
 const line=cart.find(l=>l.id===item.id&&l.kind===item.kind);
 if(line?.reserved){toast('El servicio reservado debe conservar una unidad.');return;}
 const maximum=item.kind==='producto'?Math.min(999,state.productos.find(p=>p.id_producto===item.id)?.stock_actual||0):999;
 if(!line&&cart.length>=100){toast('Una venta admite hasta 100 conceptos.');return;}
 if((line?.qty||0)>=maximum){toast('No hay más unidades disponibles.');return;}
 if(line)line.qty++;else cart.push({...item,qty:1});
 requestId=null;renderCart();
}
function renderCart(){
 for(const line of cart){
  if(line.reserved)continue;
  const item=line.kind==='servicio'?service(line.id):state.productos.find(p=>p.id_producto===line.id);
  if(item&&line.price!==item.precio_centavos){line.price=item.precio_centavos;requestId=null;}
  if(item)line.name=item.nombre_servicio??item.nombre_producto;
 }
 $('#pos-client').innerHTML='<option value="">Público general</option>'+clientOptions();
 $('#pos-client').value=orderClient?String(orderClient):'';$('#pos-client').disabled=!!orderAppointment;
 $('#pos-barber').disabled=!!orderAppointment;
 $('.order-panel .section-head p').textContent=orderAppointment?'Cita C-'+orderAppointment:'Venta directa';
 $('#order-lines').innerHTML=cart.map((l,i)=>`<div class="order-line"><strong>${esc(l.name)}</strong><b>${money(l.price*l.qty)}</b><small>${l.qty} × ${money(l.price)}${l.reserved?' · Reservado':''}</small>${l.reserved?'':`<div class="qty-controls"><button class="btn" data-quantity="${i}" data-delta="-1" aria-label="Reducir ${esc(l.name)}">−</button><button class="btn" data-quantity="${i}" data-delta="1" aria-label="Aumentar ${esc(l.name)}">+</button><button class="remove" data-remove="${i}">Quitar</button></div>`}</div>`).join('')||'<p class="small muted" style="padding:22px 0">Agrega servicios o productos a la cuenta.</p>';
 $('#subtotal').textContent=money(total());$('#order-total').textContent=money(total());$('#checkout').disabled=!cart.length||!state.turno||(!$('#pos-barber').value&&cart.some(l=>l.kind==='servicio'));
 $$('[data-remove]').forEach(b=>b.onclick=()=>{cart.splice(Number(b.dataset.remove),1);requestId=null;renderCart();});
 $$('[data-quantity]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.quantity),l=cart[i];if(Number(b.dataset.delta)>0)return addToCart(l);if(--l.qty===0)cart.splice(i,1);requestId=null;renderCart();});
}
$('#pos-client').addEventListener('change',()=>{orderClient=Number($('#pos-client').value)||null;requestId=null;});
$('#pos-barber').addEventListener('change',()=>{requestId=null;renderCart();});
$('#clear-order').addEventListener('click', () => {
 cart = [];
 orderClient = null;
 orderAppointment = null;
 requestId = null;
 // QA-04: el filtro del catálogo queda aplicado al iniciar la siguiente venta.
 if (!qaBugs) {
  $('#catalog-search').value = '';
  renderCatalog();
 }
 renderCart();
});
$('#checkout').addEventListener('click',()=>{$('#payment-lines').innerHTML=cart.map(l=>`<div class="flex between small"><span>${l.qty} × ${esc(l.name)}</span><span>${money(l.price*l.qty)}</span></div>`).join('');$('#payment-total').textContent=money(total());$('#payment-method').value='cash';$('#received-field').hidden=false;$('#change-row').hidden=false;$('#received').disabled=false;$('#received').min=0;$('#received').value=(total()/100).toFixed(2);$('#payment-change').textContent=money(0);$('#payment-error').hidden=true;requestId=requestId||crypto.randomUUID();$('#payment-dialog').showModal();});
$('#received').addEventListener('input',()=>$('#payment-change').textContent=money(Math.max(0,cents($('#received').value)-total())));$('#payment-method').addEventListener('change',()=>{const cash=$('#payment-method').value==='cash';$('#received-field').hidden=!cash;$('#change-row').hidden=!cash;$('#received').disabled=!cash;requestId=null;});
$('#payment-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{requestId=requestId||crypto.randomUUID();const method={cash:'efectivo',card:'tarjeta',transfer:'transferencia'}[$('#payment-method').value];const result=await api('checkout',{requestId,clientId:orderClient,appointmentId:orderAppointment,barberId:Number($('#pos-barber').value)||null,items:cart.map(l=>({kind:l.kind,id:l.id,quantity:l.qty})),method,receivedCents:method==='efectivo'?cents($('#received').value):null});$('#payment-dialog').close();cart=[];orderAppointment=null;orderClient=null;requestId=null;await refresh();toast(`Venta V-${result.id} guardada · Total ${money(result.totalCents)} · Cambio ${money(result.changeCents)}`);await openReceipt(result.id);},e.currentTarget);});
$('#received').addEventListener('input',()=>{requestId=null;});
function renderClients(){
 const value = $('#client-search').value;
 // QA-02: los espacios externos impiden encontrar coincidencias por nombre.
 const q = (qaBugs ? value : value.trim()).toLowerCase();
 const rows=state.clientes.filter(c=>c.estado_activo&&c.nombre_completo.toLowerCase().includes(q));$('#client-rows').innerHTML=rows.map(c=>{const visits=state.ventas.filter(v=>v.id_cliente===c.id_cliente),last=visits[0];return `<tr data-client="${c.id_cliente}" class="${c.id_cliente===selectedClient?'selected':''}"><td><div class="person"><div class="avatar">C${c.id_cliente}</div><div><strong>${esc(c.nombre_completo)}</strong><small>CL-${c.id_cliente}</small></div></div></td><td class="small muted">${last?localDate(last.fecha_venta):'Sin ventas'}</td><td>${visits.length}</td><td><span class="pill gray">${esc(barber(c.id_barbero_preferido)?.nombre||'Sin preferencia')}</span></td><td><button class="text-btn" data-client-button="${c.id_cliente}" aria-label="Ver ficha de ${esc(c.nombre_completo)}">${icon('right')}</button></td></tr>`;}).join('')||'<tr><td colspan="5" class="table-empty">No se encontraron clientes.</td></tr>';$('#client-total').textContent=state.clientes.length+' clientes registrados';$('#client-visible').textContent=rows.length + (rows.length === 1 ? ' registro' : ' registros');$('#clientes .table-footer span').textContent='Historial basado en ventas registradas';$$('[data-client]').forEach(tr=>tr.addEventListener('click',()=>{selectedClient=Number(tr.dataset.client);renderClients();showClient();}));}
function showClient(){if(!state.clientes.some(c=>c.id_cliente===selectedClient))selectedClient=state.clientes[0]?.id_cliente||null;const c=client(selectedClient);if(!c){$('#customer-name').textContent='Sin clientes';$('#customer-avatar').textContent='—';$('#customer-id').textContent='';$('#customer-history').textContent='Sin ventas registradas.';$('#customer-barber').textContent='—';$('#customer-note').textContent='';$('#customer-contact').textContent='';$('#customer-visits').textContent='0';$('#customer-spend').textContent=money(0);$('#book-client').disabled=true;return;}$('#book-client').disabled=false;$('#customer-avatar').textContent='C'+c.id_cliente;$('#customer-name').textContent=c.nombre_completo;$('#customer-id').textContent='Cliente CL-'+c.id_cliente;const sales=state.ventas.filter(v=>v.id_cliente===c.id_cliente);$('#customer-visits').textContent=sales.length;$('#customer-spend').textContent=money(sales.reduce((s,v)=>s+v.total_centavos,0));$('#customer-barber').textContent=barber(c.id_barbero_preferido)?.nombre||'Sin preferencia';$('#customer-note').textContent=c.preferencias||'Sin preferencias registradas.';$('#customer-contact').textContent=[c.telefono,c.email].filter(Boolean).join(' · ');$('#customer-history').innerHTML=sales.slice(0,3).map(v=>`<div class="history"><div>Venta V-${v.id_venta}<small>${localDate(v.fecha_venta)} · ${esc(state.detalle.filter(l=>l.id_venta===v.id_venta).map(l=>l.descripcion).join(', '))}</small></div><span>${money(v.total_centavos)}</span></div>`).join('')||'<p class="small muted">Sin ventas registradas.</p>';$$('.customer-stats small')[0].textContent='Ventas registradas';$$('.customer-stats small')[1].textContent='Consumo acumulado';}
$('#client-search').addEventListener('input',renderClients);$('#book-client').addEventListener('click',()=>newAppointment({clientId:selectedClient,barberId:client(selectedClient)?.id_barbero_preferido}));$('#add-client').addEventListener('click',()=>{const form=$('#client-form');form.reset();clearFormError(form);$('#new-client-barber').innerHTML='<option value="">Sin preferencia</option>'+barberOptions();$('#client-dialog').showModal();});$('#client-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{const result=await api('createClient',{name:$('#new-client-name').value,phone:$('#new-client-phone').value,email:$('#new-client-email').value,preferredBarberId:Number($('#new-client-barber').value)||null,preferences:$('#new-client-note').value});selectedClient=result.id;$('#client-dialog').close();$('#client-search').value='';await refresh();toast('Cliente guardado.');},e.currentTarget);});
function renderInventory(){
 const q = $('#inventory-search').value.trim().toLowerCase();
 const filtered = state.productos.filter(product => {
  if (!product.estado_activo || (stockFilter === 'low' && product.stock_actual >= product.stock_minimo)) return false;
  // QA-03: el buscador ignora los códigos de producto.
  const searchable = qaBugs ? product.nombre_producto : product.nombre_producto + ' ' + product.codigo;
  return searchable.toLowerCase().includes(q);
 });
$('#inventory-rows').innerHTML=filtered.map(p=>`<tr><td><div class="person"><div class="product-glyph">${icon('bottle')}</div><strong>${esc(p.nombre_producto)}</strong></div></td><td class="small muted">${esc(p.codigo)}</td><td class="small muted">${esc(p.categoria)}</td><td>${money(p.precio_centavos)}</td><td>${p.stock_actual} <span class="muted small">/ mín. ${p.stock_minimo}</span></td><td><span class="pill ${p.stock_actual<p.stock_minimo?'orange':'green'}">${p.stock_actual<p.stock_minimo?'Por reponer':'Disponible'}</span></td><td><button class="text-btn" data-adjust="${p.id_producto}">Ajustar</button></td></tr>`).join('')||'<tr><td colspan="7" class="table-empty">Sin productos para este filtro.</td></tr>';$('#inventory-visible').textContent=filtered.length+' productos';setStats('#inventario',[state.productos.length,state.productos.reduce((s,p)=>s+p.stock_actual,0),state.metricas.bajoStock,money(state.productos.reduce((s,p)=>s+p.stock_actual*p.costo_centavos,0))],['Catálogo local','Existencias registradas','Por debajo del mínimo','Valor a costo · MXN']);$$('[data-adjust]').forEach(b=>b.addEventListener('click',()=>{stockProduct=state.productos.find(p=>p.id_producto===Number(b.dataset.adjust));clearFormError($('#stock-form'));$('#stock-name').textContent=stockProduct.nombre_producto;$('#stock-quantity').value=stockProduct.stock_actual;$('#stock-note').value='Conteo físico';$('#stock-dialog').showModal();}));}
$$('[data-stock]').forEach(b=>b.addEventListener('click',()=>{stockFilter=b.dataset.stock;markTab($$('[data-stock]'), b);renderInventory();}));$('#inventory-search').addEventListener('input',renderInventory);$('#stock-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{const result=await api('adjustStock',{productId:stockProduct.id_producto,quantity:Number($('#stock-quantity').value),note:$('#stock-note').value});$('#stock-dialog').close();await refresh();toast(result.changed?'Ajuste guardado en el historial.':'Las existencias ya coincidían con la cantidad indicada.');},e.currentTarget);});$('#add-product').addEventListener('click',()=>{const form=$('#product-form');form.reset();clearFormError(form);$('#product-dialog').showModal();});$('#product-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{await api('createProduct',{name:$('#new-product-name').value,code:'PR-'+crypto.randomUUID().slice(0,8).toUpperCase(),category:'General',priceCents:cents($('#new-product-price').value),costCents:cents($('#new-product-cost').value),stock:Number($('#new-product-stock').value),minimum:Number($('#new-product-min').value)});$('#product-dialog').close();await refresh();toast('Producto guardado.');},e.currentTarget);});
