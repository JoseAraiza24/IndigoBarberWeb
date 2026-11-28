import { randomUUID } from 'node:crypto';

const port = process.env.INDIGO_SELENIUM_PORT || '4323';
if (!['4323', '4324'].includes(port)) throw new Error('Usa el puerto 4323 o 4324 para los datos de Selenium.');
const base = 'http://127.0.0.1:' + port;
const user = { username: 'selenium.qa', password: 'Indigo-Selenium-2026' };
let session = '';

async function request(operation, params = null) {
  const response = await fetch(base + '/api/' + operation, {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Cookie: session },
    body: JSON.stringify(params),
  });
  const cookie = response.headers.get('set-cookie');
  if (cookie) session = cookie.split(';')[0];
  const result = await response.json();
  if (!result.ok) throw new Error(operation + ' - ' + result.error.message);
  return result.data;
}

const instance = await fetch(base);
if (!instance.ok) throw new Error('Inicia el servidor de pruebas en ' + base + '.');

const { setup } = await request('authStatus');
await request(setup ? 'setup' : 'login', user);
const state = await request('getState', {});
if (!state.clientes.some(client => client.nombre_completo === 'Cliente 01')) {
  throw new Error('El proyecto Selenium requiere la carga de datos ficticios.');
}

if (!state.turno) await request('openCash', { openingCents: 10000 });
const { rows } = await request('tickets', { query: 'V-1' });
if (!rows.some(ticket => ticket.id_venta === 1)) {
  const ticket = await request('checkout', {
    requestId: randomUUID(),
    clientId: 1,
    appointmentId: null,
    barberId: 1,
    items: [{ kind: 'servicio', id: 1, quantity: 1 }],
    method: 'tarjeta',
  });
  if (ticket.id !== 1) throw new Error('La base debe comenzar con el primer folio V-1.');
}
console.log('Datos de Selenium listos: administrador de prueba, turno abierto y ticket V-1.');
