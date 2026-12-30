const time=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit'});
const weekday=new Intl.DateTimeFormat('de-DE',{weekday:'long'});
const date=new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'numeric',month:'short',year:'numeric'});

// Compare local calendar boundaries, including 23- and 25-hour days.
const day=(d:Date)=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
export function chatDate(sent:Date,today:Date){
  const age=day(today)-day(sent);
  if(age===0)return 'Heute';
  if(age===1)return 'Gestern';
  return age>1 && age<7?weekday.format(sent):date.format(sent);
}
export function chatTime(sent:Date){
  return time.format(sent);
}
