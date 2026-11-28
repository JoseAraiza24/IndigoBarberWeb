import {scrypt,randomBytes,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {DomainError} from './service.js';
const derive=promisify(scrypt),params={N:65536,r:8,p:2,maxmem:96*1024*1024};
const fail=(c,m)=>{throw new DomainError(c,m);};
const username=value=>typeof value==='string'&&/^[a-zA-Z0-9._-]{3,32}$/.test(value.trim())?value.trim().toLowerCase():null;
const passwordOK=value=>typeof value==='string'&&value.length>=10&&Buffer.byteLength(value)<=256&&!/^\s+$/.test(value);
const safe=row=>({id:row.id_usuario,username:row.usuario,role:row.rol,barberId:row.id_barbero,active:!!row.activo});
const saltDummy=randomBytes(16);
async function encode(password){
 if(!passwordOK(password))fail('DATOS_INVALIDOS','Usa una contraseña de al menos 10 caracteres (máximo 256 bytes).');
 const salt=randomBytes(16);
 return 'scrypt-v1:'+salt.toString('hex')+':'+(await derive(password,salt,64,params)).toString('hex');
}
async function matches(password,stored){
 const valid=typeof stored==='string'&&/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored);
 const parts=valid?stored.split(':'):[null,saltDummy.toString('hex'),'0'.repeat(128)];
 const got=await derive(password,Buffer.from(parts[1],'hex'),64,params);
 return timingSafeEqual(got,Buffer.from(parts[2],'hex'))&&valid;
}
function createAccess(db){
 const sessions=new Map(),pending=new Set(),failures=new Map();
 function signIn(sender,row){sessions.set(sender,{id:row.id_usuario,revision:row.revision,until:Date.now()+8*60*60*1000});return safe(row);}
 function clear(sender){sessions.delete(sender);failures.delete(sender);}
 async function session(sender){
  const current=sessions.get(sender);
  if(!current||Date.now()>=current.until){sessions.delete(sender);return null;}
  const row=await db('usuarios').where({id_usuario:current.id,activo:1,revision:current.revision}).first();
  if(!row||sessions.get(sender)!==current){if(!row&&sessions.get(sender)===current)sessions.delete(sender);return null;}
  return safe(row);
 }
 async function status(sender){return {setup:!(await db('usuarios').first('id_usuario')),account:await session(sender)};}
 async function setup(sender,input){
  const name=username(input?.username);
  if(!name)fail('DATOS_INVALIDOS','El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.');
  if(await db('usuarios').first('id_usuario'))fail('YA_CONFIGURADO','La aplicación ya tiene administrador.');
  if(pending.has(sender))fail('ESPERE','Espera a que termine la solicitud actual.');
  pending.add(sender);
  try{
   const credencial=await encode(input?.password);
   const row=await db.transaction(async trx=>{
    if(await trx('usuarios').first('id_usuario'))fail('YA_CONFIGURADO','La aplicación ya tiene administrador.');
    const [row]=await trx('usuarios').insert({usuario:name,credencial,rol:'admin',creado_utc:new Date().toISOString()}).returning('*');
    return row;
   });
   return signIn(sender,row);
  }finally{pending.delete(sender);}
 }
 async function login(sender,input){
  if(pending.has(sender))fail('ESPERE','Espera a que termine la solicitud actual.');
  const name=username(input?.username),password=input?.password;
  if(!name||typeof password!=='string'||!password.length||Buffer.byteLength(password)>256)fail('CREDENCIALES','Usuario o contraseña incorrectos.');
  const previous=failures.get(sender),time=Date.now();
  if(previous?.until>time)fail('INTENTOS','Demasiados intentos. Espera un minuto.');
  pending.add(sender);
  try{
   const row=await db('usuarios').where({usuario:name}).first();
   if(row?.bloqueado_hasta>time)fail('INTENTOS','Demasiados intentos. Espera un minuto.');
   const ok=await matches(password,row?.credencial);
   if(!ok||!row?.activo){
    const count=(previous?.count<5&&time-previous.at<60000?previous.count:0)+1;
    failures.set(sender,{count,at:time,until:count>=5?time+60000:0});
    if(row?.activo){
     const total=(row.bloqueado_hasta?0:row.fallos)+1;
     await db('usuarios').where({id_usuario:row.id_usuario,revision:row.revision}).update({fallos:total,bloqueado_hasta:total>=5?time+60000:0});
    }
    fail('CREDENCIALES','Usuario o contraseña incorrectos.');
   }
   const updated=await db('usuarios').where({id_usuario:row.id_usuario,revision:row.revision,activo:1}).update({fallos:0,bloqueado_hasta:0});
   if(!updated)fail('CREDENCIALES','Usuario o contraseña incorrectos.');
   failures.delete(sender);return signIn(sender,row);
  }finally{pending.delete(sender);}
 }
 async function save(actor,input){
  const id=input?.id,name=username(input?.username),role=input?.role,active=input?.active;
  if(!name||!['admin','barbero'].includes(role)||typeof active!=='boolean'||id!=null&&(!Number.isSafeInteger(id)||id<1))fail('DATOS_INVALIDOS','Revisa usuario, rol y estado.');
  const barberId=role==='barbero'?input.barberId:null;
  if(role==='barbero'&&(!Number.isSafeInteger(barberId)||barberId<1))fail('DATOS_INVALIDOS','Vincula la cuenta con un barbero.');
  if(id===actor.id&&(role!=='admin'||!active))fail('CUENTA_PROPIA','Tu cuenta de administrador debe permanecer activa.');
  const credential=!id||input.password?await encode(input.password):null;
  return db.transaction(async trx=>{
   const admin=await trx('usuarios').where({id_usuario:actor.id,rol:'admin',activo:1}).first();
   if(!admin)fail('SIN_PERMISO','No tienes permiso para realizar esta operación.');
   if(barberId&&!(await trx('barberos').where({id_barbero:barberId,estado_activo:1}).first()))fail('DATOS_INVALIDOS','Selecciona un barbero activo.');
   const old=id?await trx('usuarios').where({id_usuario:id}).first():null;
   if(id&&!old)fail('NO_ENCONTRADO','No se encontró la cuenta.');
   const changes={usuario:name,rol:role,id_barbero:barberId,activo:Number(active)};
   if(credential)Object.assign(changes,{credencial:credential,fallos:0,bloqueado_hasta:0});
   if(old){
    const changed=credential||Object.entries(changes).some(([key,value])=>old[key]!==value);
    if(changed)await trx('usuarios').where({id_usuario:id}).update({...changes,revision:old.revision+1});
    return {id,relogin:!!changed&&id===actor.id};
   }
   const [created]=await trx('usuarios').insert({...changes,creado_utc:new Date().toISOString()});return {id:created,relogin:false};
  });
 }
 return {status,session,setup,login,clear,logout:sender=>{sessions.delete(sender);return {signedOut:true};},save,list:async()=> (await db('usuarios').select('id_usuario','usuario','rol','id_barbero','activo').orderBy('usuario')).map(safe)};
}
export {createAccess};
