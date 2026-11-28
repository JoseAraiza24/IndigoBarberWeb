import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const cookieName = url => 'indigo_web_session_' + (url.port || (url.protocol === 'https:' ? '443' : '80'));
const secret = randomBytes(32);
const sign = id => createHmac('sha256', secret).update(id).digest('hex');

export function readSession({ cookies, url }) {
  const value = cookies.get(cookieName(url))?.value;
  if (!value || !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(value)) return null;
  const [id, signature] = value.split('.');
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(id), 'hex')) ? id : null;
}

export function startSession({ cookies, url }) {
  const id = randomBytes(32).toString('hex');
  cookies.set(cookieName(url), id + '.' + sign(id), {
    httpOnly: true,
    sameSite: 'strict',
    secure: url.protocol === 'https:',
    path: '/',
  });
  return id;
}

export function endSession({ cookies, url }) {
  cookies.delete(cookieName(url), { path: '/' });
}
