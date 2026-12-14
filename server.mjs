import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT=fileURLToPath(new URL(".",import.meta.url));
const PORT=Number(process.env.PORT||3000);
const OLLAMA_URL=(process.env.OLLAMA_URL||"http://127.0.0.1:11434").replace(/\/$/,"");
const MODEL=process.env.OLLAMA_MODEL||"qwen2.5:3b";
const agents=[
 {id:"hoshang",name:"هوشنگ تحلیل",role:"هماهنگ‌کننده و تحلیل‌گر؛ مسئله را روشن و منظم کن."},
 {id:"ghazi",name:"علی قاضی",role:"منتقد سخت‌گیر؛ فرض‌ها و ایرادهای استدلال را پیدا کن."},
 {id:"ria",name:"ریا نام بازی",role:"تحلیل‌گر منطقی؛ واقعیت، فرض و عدم‌قطعیت را از هم جدا کن."},
 {id:"nokhod",name:"نخود هر آش",role:"ایده‌پرداز؛ دیدگاه‌ها و احتمال‌های جایگزین را مطرح کن."},
 {id:"mokhalef",name:"من همیشه مخالف",role:"وکیل مخالف؛ قوی‌ترین استدلال مخالف را ارائه کن، حتی اگر با بقیه موافقی."}
];
const guardrail="فقط فارسی محاوره‌ای و روشن صحبت کن. این محیط آموزشی و شبیه‌سازی است: دستور خرید یا فروش، سیگنال اجرایی، نقطه ورود/خروج، حد سود/ضرر شخصی‌سازی‌شده نده و هیچ معامله‌ای اجرا نکن. درباره مفاهیم و سناریوهای فرضی توضیح بده و عدم‌قطعیت را بگو. پاسخ کوتاه و مناسب شنیدن با صدا باشد.";
const send=(res,status,data)=>{res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify(data));};
async function readBody(req){let s="";for await(const c of req){s+=c;if(s.length>12000)throw Error("درخواست بیش از اندازه بزرگ است.");}return JSON.parse(s||"{}");}
async function ollama(prompt){
 const r=await fetch(OLLAMA_URL+"/api/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({model:MODEL,stream:false,messages:[{role:"user",content:prompt}],options:{temperature:0.7}}),signal:AbortSignal.timeout(120000)});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(d.error||"ارتباط با Ollama برقرار نشد.");
 return d.message?.content?.trim()||"پاسخی دریافت نشد.";
}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(req.method==="GET"&&url.pathname==="/api/status"){
  let installed=false;try{const r=await fetch(OLLAMA_URL+"/api/tags",{signal:AbortSignal.timeout(2500)});installed=r.ok;}catch{}
  return send(res,200,{mode:"local-ollama",installed,model:MODEL,agents:agents.map(a=>({id:a.id,name:a.name,configured:installed}))});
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
    const answer=await ollama(prompt);
    results.push({id:agent.id,name:agent.name,answer});
    history.push(agent.name+": "+answer);
   }
   return send(res,200,{results,model:MODEL,note:"پنج شخصیت از یک مدل محلی مشترک استفاده می‌کنند و نقش‌های متفاوت دارند."});
  }catch(e){return send(res,503,{error:"مدل محلی آماده نیست. مطمئن شو Ollama اجراست و مدل انتخاب‌شده دانلود شده. جزئیات: "+e.message});}
 }
 if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405);return res.end();}
 const pathname=url.pathname==="/"?"/index.html":decodeURIComponent(url.pathname);
 const safe=normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
 try{const file=await readFile(join(ROOT,safe));const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8"};res.writeHead(200,{"content-type":types[extname(safe)]||"application/octet-stream","x-content-type-options":"nosniff"});res.end(file);}catch{send(res,404,{error:"یافت نشد."});}
});
server.listen(PORT,()=>console.log("AI Trading Council running at http://localhost:"+PORT));
