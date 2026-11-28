import { getRuntime } from '../../server/database.js';
import { readSession, startSession, endSession } from '../../server/http-session.js';
import { operations } from '../../server/operations.js';
import { DomainError, publicError } from '../../server/service.js';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(context) {
  const { params, request, url } = context;
  const operation = params.operation;
  if (!Object.hasOwn(operations, operation)) {
    return json({ ok: false, error: { message: 'Operación no disponible.' } }, 404);
  }
  if (request.headers.get('origin') !== url.origin) {
    return json({ ok: false, error: { message: 'Origen no autorizado.' } }, 403);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: { message: 'La solicitud no contiene JSON válido.' } }, 400);
  }

  try {
    const { service, access } = await getRuntime();
    const [method, role] = operations[operation];
    const currentSession = readSession(context);
    let data;

    if (role === 'public') {
      const session = currentSession ?? startSession(context);
      data = await access[method](session, payload);
      if (method === 'logout') endSession(context);
    } else {
      const account = await access.session(currentSession);
      if (!account) throw new DomainError('SIN_SESION', 'Inicia sesión para continuar.');
      if (role === 'admin' && account.role !== 'admin') {
        throw new DomainError('SIN_PERMISO', 'Esta función requiere una cuenta de administrador.');
      }

      if (method === 'accounts') data = await access.list();
      else if (method === 'saveAccount') data = await access.save(account, payload);
      else data = await service[method](payload, account);
    }

    return json({ ok: true, data });
  } catch (error) {
    const visible = publicError(error);
    if (visible.code === 'ERROR_INTERNO') console.error('Operación web fallida', operation, error.code || error.name);
    const status = { SIN_SESION: 401, SIN_PERMISO: 403, ERROR_INTERNO: 500 }[visible.code] ?? 400;
    return json({ ok: false, error: visible }, status);
  }
}
