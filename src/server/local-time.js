const zone='America/Mexico_City';
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function local(value){
 const p=Object.fromEntries(formatter.formatToParts(new Date(value)).map(({type,value})=>[type,value]));
 return {day:p.year+'-'+p.month+'-'+p.day,minutes:Number(p.hour)*60+Number(p.minute),seconds:Number(p.second)};
}
function validDay(day){
 return typeof day==='string'&&/^20\d\d-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00Z'))&&new Date(day+'T00:00Z').toISOString().slice(0,10)===day;
}
function addDays(day,n){return new Date(Date.parse(day+'T00:00Z')+n*86400000).toISOString().slice(0,10);}
function weekday(day){return new Date(day+'T00:00Z').getUTCDay();}
function utc(day,minute){
 if(minute===1440)return utc(addDays(day,1),0);
 const target=Date.parse(day+'T00:00Z')+minute*60000;let value=target;
 for(let i=0;i<4;i++){
  const p=local(value),observed=Date.parse(p.day+'T00:00Z')+p.minutes*60000;
  if(observed===target)return new Date(value).toISOString();
  value+=target-observed;
 }
 return null;
}
export {zone,local,validDay,addDays,weekday,utc};
