import { getRuntime } from '../../../server/database.js';
import { readSession } from '../../../server/http-session.js';
import { ticketHtml } from '../../../server/ticket-html.js';
import { ticketPdf } from '../../../server/ticket-pdf.js';
import { publicError } from '../../../server/service.js';

export async function GET(context) {
  const { format, id } = context.params;
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (!['print', 'pdf'].includes(format) || !/^\d+$/.test(id)) {
    return new Response('Ticket no encontrado.', { status: 404, headers });
  }

  try {
    const { service, access } = await getRuntime();
    const account = await access.session(readSession(context));
    if (!account) return new Response('Inicia sesión para ver el ticket.', { status: 401, headers });
    if (account.role !== 'admin') return new Response('Esta función requiere una cuenta de administrador.', { status: 403, headers });

    const ticket = await service.ticket({ id: Number(id) });
    if (format === 'print') {
      return new Response(ticketHtml(ticket), {
        headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    return new Response(await ticketPdf(ticket), {
      headers: {
        ...headers,
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="Indigo-Ticket-V-' + ticket.sale.id_venta + '.pdf"',
      },
    });
  } catch (error) {
    const visible = publicError(error);
    if (visible.code === 'ERROR_INTERNO') console.error('No se pudo generar el ticket', error.code || error.name);
    const status = { NO_ENCONTRADO: 404, DATOS_INVALIDOS: 400 }[visible.code] ?? 500;
    return new Response(visible.message, { status, headers });
  }
}
