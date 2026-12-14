import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT=fileURLToPath(new URL(".",import.meta.url));
const PORT=Number(process.env.PORT||3000);
const OLLAMA="http://127.0.0.1:11434";
const agents=[
 {id:"hoshang",name:"هوشنگ تحلیل",model:"qwen2.5:3b",role:"هماهنگ‌کننده و تحلیل‌گر؛ مسئله را روشن و منظم کن."},
 {id:"ghazi",name:"علی قاضی",model:"llama3.2:3b",role:"منتقد سخت‌گیر؛ فرض‌ها و ایرادهای استدلال را پیدا کن."},
 {id:"ria",name:"ریا نام بازی",model:"deepseek-r1:1.5b",role:"تحلیل‌گر منطقی؛ واقعیت، فرض و عدم‌قطعیت را از هم جدا کن."},
 {id:"nokhod",name:"نخود هر آش",model:"gemma3:1b",role:"ایده‌پرداز؛ دیدگاه‌ها و احتمال‌های جایگزین را مطرح کن."},
 {id:"mokhalef",name:"من همیشه مخالف",model:"phi3:mini",role:"وکیل مخالف؛ قوی‌ترین استدلال مخالف را ارائه کن، حتی اگر با بقیه موافقی."}
];
const guardrail="فقط فارسی محاوره‌ای و روشن صحبت کن. این محیط آموزشی و شبیه‌سازی است: دستور خرید یا فروش، سیگنال اجرایی، نقطه ورود/خروج، حد سود/ضرر شخصی‌سازی‌شده نده و هیچ معامله‌ای اجرا نکن. درباره مفاهیم و سناریوهای فرضی توضیح بده و عدم‌قطعیت را بگو. پاسخ کوتاه و مناسب شنیدن با صدا باشد.";
const send=(res,status,data)=>{res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify(data));};
async function readBody(req){let s="";for await(const c of req){s+=c;if(s.length>20000)throw Error("درخواست بیش از اندازه بزرگ است.");}return JSON.parse(s||"{}");}
async function ask(agent,prompt){
 const r=await fetch(OLLAMA+"/api/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({model:agent.model,stream:false,messages:[{role:"user",content:prompt}],options:{temperature:0.7}}),signal:AbortSignal.timeout(240000)});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(d.error||("ارتباط با Ollama برقرار نشد: "+r.status));
 const answer=d.message?.content;
 if(!answer)throw Error("از "+agent.name+" پاسخ معتبری دریافت نشد.");
 return answer.trim();
}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(req.method==="GET"&&url.pathname==="/api/status"){
  try{const r=await fetch(OLLAMA+"/api/tags",{signal:AbortSignal.timeout(3000)});if(!r.ok)throw Error("Ollama unavailable");const d=await r.json();const installed=(d.models||[]).map(m=>m.name);return send(res,200,{mode:"local-open-models",ollama:true,agents:agents.map(a=>({id:a.id,name:a.name,model:a.model,installed:installed.some(n=>n===a.model||n.startsWith(a.model+":"))}))});}
  catch{return send(res,200,{mode:"local-open-models",ollama:false,agents:agents.map(a=>({id:a.id,name:a.name,model:a.model,installed:false}))});}
 }
 if(req.method==="POST"&&url.pathname==="/api/meeting"){
  try{
   const data=await readBody(req),message=typeof data.message==="string"?data.message.trim():"";
   if(!message)return send(res,400,{error:"صدایی تشخیص داده نشد. دوباره صحبت کن."});
   if(message.length>3000)return send(res,400,{error:"گفتار طولانی است؛ کوتاه‌تر بگو."});
   const results=[],history=[];
   for(const agent of agents){
    const context=history.length?"\n\nحرف‌هایی که تا الان در جلسه زده شده:\n"+history.join("\n\n"):"";
    const prompt=guardrail+"\n\nنقش تو: "+agent.role+"\nنام تو: "+agent.name+"\n\nحرف کاربر: "+message+context+"\n\nحالا نوبت توست. مستقیم و طبیعی جواب بده؛ حداکثر ۳ جمله.";
    const answer=await ask(agent,prompt);
    results.push({id:agent.id,name:agent.name,answer});
    history.push(agent.name+": "+answer);
   }
   return send(res,200,{results,note:"پنج مدل محلی مستقل به‌ترتیب صحبت کردند."});
  }catch(e){return send(res,503,{error:e.message||"ارتباط با مدل محلی برقرار نشد."});}
 }
 if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405);return res.end();}
 const pathname=url.pathname==="/"?"/index.html":decodeURIComponent(url.pathname),safe=normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
 try{const file=await readFile(join(ROOT,safe));const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8"};res.writeHead(200,{"content-type":types[extname(safe)]||"application/octet-stream","x-content-type-options":"nosniff"});res.end(file);}catch{send(res,404,{error:"یافت نشد."});}
});
server.listen(PORT,()=>console.log("AI Trading Council (local models) running at http://localhost:"+PORT));
