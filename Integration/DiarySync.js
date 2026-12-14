/* Internal records, downstream from an approved school data adapter.
 * No login handling, web pages, request paths or account secrets here.
 * This module is kept out of the IPA until a provider is available. */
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
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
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
  const keys=new Set();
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
    check(only(change,["kind","key","row"])&&only(change.row,fields[kind]),malformed);
    const row={...change.row,id:"pending"};
    if(kind==="tasks")Object.assign(row,{done:false,star:false});
    if(kind==="lessons")row.repeat="once";
    if(kind==="grades"&&row.weight==null)row.weight=1;
    return {kind,key,label,row:T.cleanRow(kind,row)};
  });
}

// Never edit the original. The new diary and the index have to be committed
// in the same protected, atomic write by the iOS persistence layer.
async function reconcile(local,scope,batch){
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
  // Existing local matches can be linked once each. Two identical marks from
  // separate pieces of schoolwork have different keys and must both survive.
  for(const {kind,label,removed} of changes){
    if(!removed)continue;
    const ref=known.get(label);
    if(!ref){count.unchanged++;continue;}
    const r=rows[kind].get(ref.id);
    if(r&&ref.created&&!r.done&&!r.star&&await digest(content(kind,r))===ref.hash){
      rows[kind].delete(ref.id);count.removed++;
    }else count.detached++;
    known.delete(label);
  }
  for(const ch of changes){
    if(ch.removed)continue;
    const {kind,key,label,row}=ch;
    const canonical=content(kind,row);
    const ref=known.get(label);
    if(ref){
      const old=rows[kind].get(ref.id);
      if(!old){count.conflicts++;continue;}
      const text=content(kind,old);
      if(text===canonical){
        // A conflict may have resolved itself since the last read.
        const hash=await digest(text);
        if(hash!==ref.hash){ref.hash=hash;count.matched++;}
        else count.unchanged++;
        continue;
      }
      if(await digest(text)!==ref.hash){count.conflicts++;continue;}
      if(kind==="lessons"&&collides(row)){count.conflicts++;continue;}
      row.id=ref.id;
      if(kind==="tasks"){row.done=old.done;row.star=old.star;}
      rows[kind].set(ref.id,row);
      ref.hash=await digest(canonical);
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
      check(!claimed.has(id),malformed);
      if(existing)count.matched++;
      else{
        check(kinds.every(k=>!rows[k].has(id)),malformed);
        row.id=id;
        rows[kind].set(id,row);count.added++;
      }
      claimed.add(id);
      known.set(label,{kind,key,id,hash:await digest(canonical),created:!existing});
    }
  }
  const link={version:1,scope,records:Array.from(known.values())};
  check(link.records.length<=total,malformed);
  for(const k of kinds){
    check(rows[k].size<=limits[k],malformed);
    diary[k]=Array.from(rows[k].values());
  }
  const value={diary:T.restore(diary),link};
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
      const result=await reconcile(latest.value,s.scope,batch);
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
