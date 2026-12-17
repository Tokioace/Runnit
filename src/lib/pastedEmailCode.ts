// Only the paste event on the code input supplies text. Do not harvest
// numbers from message bodies, URLs or a longer, incompatible code.
export function pastedEmailCode(text:string, current:string, start:number|null, end:number|null):string|null {
  if(text.length>32)return null;
  const raw=text.trim();
  if(!/^[0-9]+(?:[ \u00a0\u202f\u2009\u200b\u2010\u2011-]+[0-9]+)*$/.test(raw))return null;
  const digits=raw.replace(/[^0-9]/g,'');
  // A full code replaces even a partially typed draft. A shorter paste
  // edits the selected range. Neither route may truncate extra digits.
  if(digits.length===6)return digits;
  const value=current.slice(0,start??current.length)+digits+current.slice(end??current.length);
  return /^[0-9]{1,6}$/.test(value)?value:null;
}
