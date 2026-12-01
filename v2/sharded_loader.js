/* Sharded catalogue reader, same-origin, verified immutable snapshots. */
(function(root){
'use strict';
class Catalogue {
 constructor(base='./data/'){this.base=new URL(base,location.href);this.cache=new Map();this.index=null;this.rows=new Map();this.lookup=null;}
 async raw(name){const u=new URL(name,this.base);if(u.origin!==this.base.origin||!u.pathname.startsWith(this.base.pathname))throw Error('invalid data path');const r=await fetch(u,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status+' '+name);return new Uint8Array(await r.arrayBuffer());}
 decode(b){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}
 async hash(b){if(!globalThis.crypto?.subtle)return globalThis.petSha256(b);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');}
 async file(path){if(!this.index||!Object.hasOwn(this.index.files,path)||!path.startsWith('data/'))throw Error('unlisted data file');if(!this.cache.has(path)){const p=(async()=>{const b=await this.raw(path.slice(5)),m=this.index.files[path];if(b.length!==m.bytes||await this.hash(b)!==m.sha256)throw Error('checksum mismatch '+path);return this.decode(b)})();this.cache.set(path,p);p.catch(()=>this.cache.delete(path));}return this.cache.get(path);}
 async init(){this.index=this.decode(await this.raw('index.json'));if(this.index.schema_version!==1)throw Error('unsupported catalogue');const [search,organizations,lookup,meta]=await Promise.all(['data/search.json','data/organizations.json','data/case_index.json','data/metadata.json'].map(x=>this.file(x)));this.lookup=lookup;for(const c of search){if(this.rows.has(c.id)||!Object.hasOwn(lookup,c.id))throw Error('invalid case index');this.rows.set(c.id,{...c});}if(this.rows.size!==this.index.cases||Object.keys(lookup).length!==this.rows.size)throw Error('case count mismatch');return {...meta,cases:[...this.rows.values()],organizations};}
 async shard(path){const s=await this.file(path);for(const c of s.cases){if(!this.rows.has(c.id)||this.lookup[c.id].shard!==path)throw Error('shard identity mismatch');Object.assign(this.rows.get(c.id),c);}return s;}
 async council(org,year){return Promise.all(this.index.shards.filter(s=>(!org||s.organization===org)&&(!year||String(s.year)===String(year))).map(s=>this.shard(s.path)));}
 async detail(id){if(!Object.hasOwn(this.lookup,id))return null;const ref=this.lookup[id];await this.shard(ref.shard);const c=this.rows.get(id);if(ref.detail){const d=await this.file(ref.detail);if(d.case_id!==id)throw Error('detail identity mismatch');Object.assign(c,d.fields);}return c;}
}
root.ShardedCatalogue=Catalogue;
})(window);
