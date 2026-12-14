/* Internal records, downstream from an approved school data adapter.
 * No login handling, web pages, request paths or account secrets here.
 * The Safari build consumes visible records from the local extension inbox. */
(function(root,factory){
  if(typeof module!=="undefined")module.exports=factory(require("../App/Web/core"));
  else root.DiarySync=factory(root.Takt);
})(globalThis,function(T){
"use strict";
const kinds=["lessons","tasks","grades"];
const limits={lessons:3000,tasks:10000,grades:10000};
const total=limits.lessons+limits.tasks+limits.grades;
const fields={
  lessons:["day","subject","from","to","room","teacher"],
  tasks:["day","subject","text"],
  grades:["day","subject","value","weight","note"]
};
const check=T.check;
const object=o=>!!o&&typeof o==="object"&&!Array.isArray(o);
const only=(o,keys)=>object(o)&&Object.keys(o).every(k=>keys.includes(k));
const validKey=k=>typeof k==="string"&&/^[A-Za-z0-9_-]{1,90}$/.test(k);
const identity=(kind,key)=>kind+":"+key;
const encoder=new TextEncoder();
const hex=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,"0"));
const malformed="Некорректные данные дневника. Изменения не сохранены.";
const wrongAccount="Данные другого ученика нельзя объединять с этим дневником.";
const cancelled="Подключение к дневнику завершено.";
const hasKind=k=>kinds.includes(k);

// Include every school-managed field. Keep the two task preferences local.
// A change in the student's own notes or dates must not be overwritten.
function content(kind,row){
  const values=fields[kind].map(k=>k==="subject"?T.norm(row[k]):row[k]);
  if(kind==="lessons")values.push(row.repeat,row.skip);
  return JSON.stringify([kind,...values]);
}
async function digest(normal){
  const bytes=await globalThis.crypto.subtle.digest("SHA-256",encoder.encode(normal));
  return Array.from(new Uint8Array(bytes),b=>hex[b]).join("");
}
function checkScope(link,scope){
  check(validKey(scope),malformed);
  if(link!=null)check(link.scope===scope,wrongAccount);
}
function decodeLink(link,scope,rows){
  checkScope(link,scope);
  const known=new Map(),claimed=new Set();
  if(link!=null){
    check(link.version===1&&Array.isArray(link.records)&&link.records.length<=total,malformed);
    for(const entry of link.records){
      check(only(entry,["kind","key","id","hash","created"])&&hasKind(entry.kind)&&validKey(entry.key)&&
        validKey(entry.id)&&typeof entry.hash==="string"&&/^[0-9a-f]{64}$/.test(entry.hash)&&
        typeof entry.created==="boolean",malformed);
      const label=identity(entry.kind,entry.key);
      check(!known.has(label)&&!claimed.has(entry.id),malformed);
      for(const kind of kinds)if(kind!==entry.kind)check(!rows[kind].has(entry.id),malformed);
      claimed.add(entry.id);known.set(label,{...entry});
    }
  }
  return {known,claimed};
}
function checkedChanges(batch){
  check(only(batch,["scope","changes"])&&Array.isArray(batch.changes)&&batch.changes.length<=2*total,malformed);
  const keys=new Set(),sizes={lessons:0,tasks:0,grades:0};
  return batch.changes.map(change=>{
    check(object(change)&&hasKind(change.kind)&&validKey(change.key),malformed);
    const {kind,key}=change;
    const label=identity(kind,key);
    check(!keys.has(label),malformed);
    keys.add(label);
    // Absence from a time window is never a deletion.
    if(change.removed===true){
      check(only(change,["kind","key","removed"]),malformed);
      return {kind,key,label,removed:true};
    }
    const allowed=kind==="lessons"?[...fields.lessons,"ordinal"]:fields[kind];
    check(only(change,["kind","key","row"])&&only(change.row,allowed),malformed);
    check(++sizes[kind]<=limits[kind],malformed);
    const row={...change.row,id:"pending"};
    if(kind==="tasks")Object.assign(row,{done:false,star:false});
    if(kind==="lessons")row.repeat="once";
    if(kind==="grades"&&row.weight==null)row.weight=1;
    return {kind,key,label,row:T.cleanRow(kind,row)};
  });
}

// Never edit the original. The new diary and the index have to be committed
// in the same protected, atomic write by the iOS persistence layer.
async function reconcile(local,scope,batch,signal){
  check(!signal?.aborted,cancelled);
  check(object(local)&&object(batch),malformed);
  checkScope(local.link,scope);
  check(batch.scope===scope,wrongAccount);
  const diary=T.restore(local.diary);
  const changes=checkedChanges(batch);
  const rows=Object.fromEntries(kinds.map(kind=>[kind,new Map(diary[kind].map(r=>[r.id,r]))]));
  const {known,claimed}=decodeLink(local.link,scope,rows);
  const count={added:0,matched:0,updated:0,removed:0,detached:0,unchanged:0,conflicts:0};
  const available=new Map();
  for(const kind of kinds)for(const r of rows[kind].values()){
    if(claimed.has(r.id))continue;
    const text=content(kind,r);
    if(!available.has(text))available.set(text,[]);
    available.get(text).push(r.id);
  }
  // A personal weekly timetable covers a specific day without being
  // converted to a one-off school event. Never silently replace its series.
  const localLessons=new Map();
  for(const row of rows.lessons.values()){
    if(claimed.has(row.id))continue;
    const slot=row.repeat==="once"?row.day:T.weekday(row.day);
    if(!localLessons.has(slot))localLessons.set(slot,[]);
    localLessons.get(slot).push(row);
  }
  function collides(row){
    const sameDay=localLessons.get(row.day)||[];
    const repeats=diary.holidays.includes(row.day)?[]:localLessons.get(T.weekday(row.day))||[];
    return [...sameDay,...repeats].find(other=>!claimed.has(other.id)&&T.occurs(other,row.day)&&
      other.from<row.to&&other.to>row.from);
  }
  // Keep the number of WebCrypto calls in flight bounded. Digest identical
  // local and received content only once per row. Only the index is persisted.
  let slice=performance.now();
  for(let offset=0;offset<changes.length;offset+=32){
    check(!signal?.aborted,cancelled);
    // Allow cancellation and user input between groups on a long first pull.
    if(performance.now()-slice>9){
      await new Promise(resolve=>setTimeout(resolve,0));
      check(!signal?.aborted,cancelled);
      slice=performance.now();
    }
    await Promise.all(changes.slice(offset,offset+32).map(async ch=>{
      const ref=known.get(ch.label);
      const old=ref&&rows[ch.kind].get(ref.id);
      if(ch.row)ch.normal=content(ch.kind,ch.row);
      if(old)ch.previous=content(ch.kind,old);
      if(ch.row)ch.nextHash=await digest(ch.normal);
      if(old)ch.oldHash=ch.normal===ch.previous?ch.nextHash:await digest(ch.previous);
    }));
  }
  check(!signal?.aborted,cancelled);
  // Existing local matches can be linked once each. Two identical marks from
  // separate pieces of schoolwork have different keys and must both survive.
  for(const {kind,label,removed,oldHash} of changes){
    if(!removed)continue;
    const ref=known.get(label);
    if(!ref){count.unchanged++;continue;}
    const r=rows[kind].get(ref.id);
    if(r&&ref.created&&!r.done&&!r.star&&oldHash===ref.hash){
      rows[kind].delete(ref.id);count.removed++;
    }else count.detached++;
    known.delete(label);
  }
  let position=0;
  for(const ch of changes){
    if(++position%64===0&&performance.now()-slice>9){
      await new Promise(resolve=>setTimeout(resolve,0));
      check(!signal?.aborted,cancelled);
      slice=performance.now();
    }
    if(ch.removed)continue;
    const {kind,key,label,row}=ch;
    const canonical=ch.normal;
    const ref=known.get(label);
    if(ref){
      const old=rows[kind].get(ref.id);
      if(!old){count.conflicts++;continue;}
      if(ch.previous===canonical){
        // A conflict may have resolved itself since the last read.
        const hash=ch.nextHash;
        if(kind==="lessons"&&ref.created&&row.ordinal&&old.ordinal!==row.ordinal){
          rows.lessons.set(ref.id,{...old,ordinal:row.ordinal});
          ref.hash=hash;count.updated++;
        }else if(hash!==ref.hash){ref.hash=hash;count.matched++;}
        else count.unchanged++;
        continue;
      }
      if(ch.oldHash!==ref.hash){count.conflicts++;continue;}
      if(kind==="lessons"&&collides(row)){count.conflicts++;continue;}
      row.id=ref.id;
      if(kind==="tasks"){row.done=old.done;row.star=old.star;}
      if(kind==="lessons"&&!row.ordinal&&old.ordinal)row.ordinal=old.ordinal;
      rows[kind].set(ref.id,row);
      ref.hash=ch.nextHash;
      count.updated++;
    }else{
      const existing=available.get(canonical)?.pop();
      if(kind==="lessons"&&!existing){
        const blocked=collides(row);
        if(blocked){
          if(T.norm(row.subject)===T.norm(blocked.subject)&&row.from===blocked.from&&row.to===blocked.to&&
             row.room===blocked.room&&row.teacher===blocked.teacher)count.unchanged++;
          else count.conflicts++;
          continue;
        }
      }
      const id=existing||T.uid();
      check(validKey(id)&&!claimed.has(id),malformed);
      if(existing)count.matched++;
      else{
        check(kinds.every(k=>!rows[k].has(id)),malformed);
        row.id=id;
        rows[kind].set(id,row);count.added++;
      }
      claimed.add(id);
      known.set(label,{kind,key,id,hash:ch.nextHash,created:!existing});
    }
  }
  const link={version:1,scope,records:Array.from(known.values())};
  check(link.records.length<=total,malformed);
  for(const k of kinds){
    check(rows[k].size<=limits[k],malformed);
    diary[k]=Array.from(rows[k].values());
  }
  // Local rows were cleaned by restore above. Every new row was cleaned by
  // checkedChanges, and generated IDs are checked across all three categories.
  const value={diary,link};
  check(encoder.encode(JSON.stringify(value)).length<=8388608,"Недостаточно места в дневнике для обновления.");
  return {value,count,changed:local.link==null||Object.keys(count).some(k=>k!=="unchanged"&&k!=="conflicts"&&count[k]>0)};
}

// A completed authentication in the approved adapter starts the first pull.
// Switching apps, resolving a link, or viewing an external page is not that event.
// storage.load -> {revision, value:{diary, link?}}. storage.commit checks
// revision and signal at its atomic commit point, returning false on a race.
function coordinator(storage){
  check(typeof storage?.load==="function"&&typeof storage.commit==="function",malformed);
  let live=null;
  function end(){
    const previous=live;
    live=null;
    previous?.stop.abort();
  }
  function ensure(s){
    check(s&&s===live&&!s.stop.signal.aborted,cancelled);
  }
  async function pull(s){
    const signal=s.stop.signal;
    const first=await storage.load();
    ensure(s);checkScope(first.value.link,s.scope);
    const batch=await s.read({signal});
    ensure(s);
    // Merge into the latest state, including edits made while waiting for school.
    for(let i=0;i<3;i++){
      const latest=await storage.load();
      ensure(s);
      const result=await reconcile(latest.value,s.scope,batch,signal);
      ensure(s);
      if(!result.changed)return result.count;
      if(await storage.commit(latest.revision,result.value,signal)){
        ensure(s);return result.count;
      }
      ensure(s);
    }
    throw Error("Дневник изменился во время обновления. Повтори синхронизацию.");
  }
  function refresh(){
    const s=live;
    if(!s)return Promise.reject(Error("Нет подключения к школьному дневнику."));
    if(!s.pending)s.pending=pull(s).finally(()=>{s.pending=null;});
    return s.pending;
  }
  function authorized(scope,read){
    end();
    check(validKey(scope)&&typeof read==="function",malformed);
    live={scope,read,stop:new AbortController(),pending:null};
    return refresh();
  }
  return Object.freeze({authorized,refresh,end});
}
return Object.freeze({reconcile,coordinator});
});
