const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=c=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(c/100);
const formatDate=value=>new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'}).format(new Date(value));
function ticketHtml({sale:s,lines}){
 const method={efectivo:'Efectivo',tarjeta:'Tarjeta',transferencia:'Transferencia'}[s.metodo_pago];
 return `<!doctype html><html lang="es"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'self'"><title>Ticket V-${s.id_venta}</title><style>
 @page{margin:10mm}@media print{#print-ticket{display:none}}body{margin:0;background:white;color:#17171d;font:13px system-ui,sans-serif}main{max-width:76mm;margin:auto}h1{font:28px Georgia,serif;margin:0}header{text-align:center;border-bottom:1px dashed;padding-bottom:10px}p{margin:6px 0}table{width:100%;border-collapse:collapse;margin:12px 0;table-layout:fixed}th,td{text-align:left;padding:7px 3px;border-bottom:1px solid #bbb;vertical-align:top;overflow-wrap:anywhere}th:last-child,td:last-child{text-align:right}small{color:#42424c;display:block}.row{display:flex;justify-content:space-between;gap:8px}.total{font-size:16px;border-top:1px solid;padding-top:8px}.fine{text-align:center;border-top:1px dashed;margin-top:14px;padding-top:8px;font-size:11px}tr{break-inside:avoid}
 </style><main><header><h1>Indigo Barber</h1><p><strong>Ticket V-${s.id_venta}</strong></p><p>${escape(formatDate(s.fecha_venta))}</p></header>
 <p>Cliente: ${escape(s.nombre_completo||'Público general')}</p><p>Turno T-${s.id_turno_caja}${s.id_cita?' · Cita C-'+s.id_cita:''}</p>${s.cashier?`<p>Atendió: ${escape(s.cashier)}</p>`:''}
 <table><thead><tr><th style="width:14%">Cant.</th><th>Concepto</th><th style="width:27%">Importe</th></tr></thead><tbody>${lines.map(l=>`<tr><td>${l.cantidad}</td><td>${escape(l.descripcion)}<small>${money(l.precio_unitario_centavos)} c/u${l.barber?' · '+escape(l.barber):''}</small></td><td>${money(l.subtotal_centavos)}</td></tr>`).join('')}</tbody></table>
 <p class="row total"><strong>Total MXN</strong><strong>${money(s.total_centavos)}</strong></p><p class="row"><span>Forma de pago</span><b>${method}</b></p>
 ${s.recibido_centavos!=null?`<p class="row"><span>Recibido</span><b>${money(s.recibido_centavos)}</b></p><p class="row"><span>Cambio</span><b>${money(s.cambio_centavos)}</b></p>`:''}
 <p class="fine">Comprobante interno · No es factura fiscal</p><button type="button" id="print-ticket">Imprimir ticket</button></main><script src="/assets/print-ticket.js" defer></script></html>`;
}
export { ticketHtml };
