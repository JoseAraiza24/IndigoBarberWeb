import PDFDocument from 'pdfkit';

const money = cents => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(cents / 100);
const dateTime = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City',
});
const payment = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

export function ticketPdf({ sale, lines }) {
  const doc = new PDFDocument({ size: 'A5', margin: 38, info: { Title: 'Ticket V-' + sale.id_venta } });
  const chunks = [];
  const file = new Promise((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  doc.font('Helvetica-Bold').fontSize(22).text('Indigo Barber', { align: 'center' });
  doc.font('Helvetica').fontSize(12).text('Ticket V-' + sale.id_venta, { align: 'center' });
  doc.fontSize(10).text(dateTime.format(new Date(sale.fecha_venta)), { align: 'center' });
  doc.moveDown(1.25).text('Cliente: ' + (sale.nombre_completo || 'Público general'));
  doc.text('Turno T-' + sale.id_turno_caja + (sale.id_cita ? ' · Cita C-' + sale.id_cita : ''));
  if (sale.cashier) doc.text('Atendió: ' + sale.cashier);

  for (const line of lines) {
    doc.moveDown(0.65).font('Helvetica-Bold').text(line.cantidad + ' × ' + line.descripcion);
    const detail = money(line.precio_unitario_centavos) + ' c/u' + (line.barber ? ' · ' + line.barber : '');
    doc.font('Helvetica').text(detail);
    doc.text('Importe: ' + money(line.subtotal_centavos), { align: 'right' });
  }

  doc.moveDown().font('Helvetica-Bold').fontSize(14).text('Total MXN ' + money(sale.total_centavos), { align: 'right' });
  doc.moveDown(0.5).font('Helvetica').fontSize(10).text('Forma de pago: ' + payment[sale.metodo_pago]);
  if (sale.recibido_centavos !== null) {
    doc.text('Recibido: ' + money(sale.recibido_centavos));
    doc.text('Cambio: ' + money(sale.cambio_centavos));
  }
  doc.moveDown().fontSize(9).text('Comprobante interno · No es factura fiscal', { align: 'center' });
  doc.end();
  return file;
}
