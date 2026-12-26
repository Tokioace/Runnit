import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Search } from 'lucide-react';
import { api } from '../api';
import { Badge, profilePath, type Person } from './shared';

type Props={
  busy:boolean,
  children:(person:Person,clear:()=>void)=>ReactNode
};

// A search is a read, not a room mutation. Editing must immediately retire
// even a reply already decoding, without locking the next exact-name query.
export default function RunnerLookup({busy,children}:Props){
  const [name,edit]=useState('');
  const [person,select]=useState<Person>();
  const [error,warn]=useState('');
  const [loading,wait]=useState(false);
  const request=useRef<AbortController>();
  useEffect(()=>()=>request.current?.abort(),[]);
  function reset(value:string){
    request.current?.abort();
    request.current=undefined;
    edit(value);
    select(undefined);
    warn('');
    wait(false);
  }
  async function search(){
    if(request.current||busy||!name.trim())return;
    const c=request.current=new AbortController();
    select(undefined);
    warn('');
    wait(true);
    try{
      const result=await api<Person>('social.lookup',{name:name.trim()},c.signal);
      if(!c.signal.aborted)select(result);
    }catch(error){
      if(!c.signal.aborted)warn((error as Error).message);
    }finally{
      if(request.current===c){
        request.current=undefined;
        wait(false);
      }
    }
  }
  return <div className="soc-lookup">
    <form className="soc-tools soc-compact" onSubmit={e=>{e.preventDefault();void search()}}>
      <input required placeholder="Exakter Runner-Name" aria-label="Runner-Name" type="search"
        autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={64}
        value={name} disabled={busy} onChange={e=>reset(e.target.value)}/>
      <button disabled={busy||loading||!name.trim()} className="aero-button" aria-label="Suchen"><Search size={19}/></button>
    </form>
    {error?<p role="alert">{error}</p>:person?<>
      <Link className="soc-line" to={profilePath(person.id)}>
        <Badge name={person.name}/><bdi className="soc-grow">{person.name}</bdi><ChevronRight size={18} aria-hidden/>
      </Link>
      {children(person,()=>reset(''))}
    </>:<p className="soc-note" role="status">{loading?'Suche läuft …':'Gib den vollständigen Runner-Namen ein.'}</p>}
  </div>;
}
