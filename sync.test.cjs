const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const code=fs.readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0].replace('init().then(connectVault);','');
const server={};let offline=false;
function device(){
 const mem=new Map(),nodes={};
 const document={getElementById:id=>nodes[id]??={value:'',classList:{contains:()=>false,remove(){},add(){}},replaceChildren(){},querySelector:()=>({reset(){}})}};
 const ctx=vm.createContext({document,confirm:()=>false,alert(){},setTimeout(){},localStorage:{getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},client:{async rpc(name,{account,known,patch}){
 if(offline)throw Error('offline');
 const row=server[account]??={revision:0,entries:{}};
 if(known!==row.revision)return {data:structuredClone(row)};
 if(Object.keys(patch).length)row.revision++;
 for(const [k,v] of Object.entries(patch))if(v===null)delete row.entries[k];else row.entries[k]=v;
 return {data:{revision:row.revision,accepted:true}}
 }}});
 const run=s=>vm.runInContext(s,ctx);
 run(code+"\napi=client;base=[{id:'fb-1',title:'Saved Video by Joe',url:'https://example.com'}];switchUser({id:'one'})");
 return run;
}
(async()=>{
 const a=device(),b=device(),sync=async d=>{await new Promise(r=>setImmediate(r));await d('exchange()')};
 await sync(a);await sync(b);
 a("persistTitle(base[0],'Chicken curry')");
 b("persistList(GK,['rice'])");
 await sync(a);await sync(b);await sync(a);
 assert.equal(a('groc[0]'),'rice');assert.equal(b('titleValue(base[0])'),'Chicken curry');
 offline=true;a("persistList(SK,[{id:'c-1',title:'Toast'}])");await sync(a);
 offline=false;await sync(a);await sync(b);assert.equal(b('cust[0].title'),'Toast');
 b("persistList(SK,[]);persistList(GK,[]);persistTitle(base[0],null)");await sync(b);await sync(a);
 assert.equal(a('cust.length+groc.length'),0);assert(!a('titleValue(base[0])'));
 a("persistTitle(base[0],'Salmon')");b("persistTitle(base[0],'Pork')");await sync(a);await sync(b);
 assert.equal(b('titleValue(base[0])'),'Salmon');
 b("switchUser({id:'two'})");await sync(b);assert(!b('titleValue(base[0])'));
 b("switchUser({id:'one'})");await sync(b);assert.equal(b('titleValue(base[0])'),'Salmon');
 console.log('Passed concurrent updates, offline retry, deletion, restore, conflict and account separation');
})().catch(e=>{console.error(e);process.exitCode=1});