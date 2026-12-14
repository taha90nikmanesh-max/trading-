import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY = 20000;
const agents = [
  { id:"openai", name:"هوشنگ تحلیل", role:"توضیح‌دهنده و هماهنگ‌کننده؛ فرض‌ها را روشن کن.", key:"OPENAI_API_KEY", model:"OPENAI_MODEL" },
  { id:"xai", name:"علی قاضی", role:"منتقد سخت‌گیر؛ ایرادها و شواهد مخالف را پیدا کن.", key:"XAI_API_KEY", model:"XAI_MODEL" },
  { id:"deepseek", name:"ریا نام بازی", role:"تحلیل‌گر منطقی؛ داده‌ها، سناریوها و عدم‌قطعیت را تفکیک کن.", key:"DEEPSEEK_API_KEY", model:"DEEPSEEK_MODEL" },
  { id:"gemini", name:"نخود هر آش", role:"دیدگاه‌های جایگزین را بررسی کن؛ ادعای جست‌وجو نکن.", key:"GEMINI_API_KEY", model:"GEMINI_MODEL" },
  { id:"anthropic", name:"من همیشه مخالف", role:"وکیل مخالف؛ استدلال‌ها را به چالش بکش.", key:"ANTHROPIC_API_KEY", model:"ANTHROPIC_MODEL" }
];
const safety = "این محیط فقط آموزشی و شبیه‌سازی است. سیگنال یا دستور معاملاتی واقعی، قیمت ورود/خروج، حد سود، حد ضرر یا پیشنهاد خریدوفروش شخصی‌سازی‌شده نده. هیچ سفارش یا معامله‌ای اجرا نکن و سود تضمینی وعده نده. درباره مفاهیم، ریسک‌ها، داده‌های تاریخی و سناریوهای فرضی توضیح بده و عدم‌قطعیت را روشن کن.";
const configured = a => Boolean(process.env[a.key] && process.env[a.model]);
function send(res,status,data){res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify(data));}
async function body(req){let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>MAX_BODY)throw Error("درخواست بیش از اندازه بزرگ است.");}return JSON.parse(raw||"{}");}
async function openAICompatible(agent,prompt,base){
 const r=await fetch(base+"/chat/completions",{method:"POST",headers:{authorization:"Bearer "+process.env[agent.key],"content-type":"application/json"},body:JSON.stringify({model:process.env[agent.model],temperature:0.6,messages:[{role:"system",content:safety+" نقش تو: "+agent.role+" پاسخ را به فارسی بده."},{role:"user",content:prompt}]}),signal:AbortSignal.timeout(45000)});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error?.message||("Provider error "+r.status));return d.choices?.[0]?.message?.content||"پاسخ خالی دریافت شد.";
}
async function gemini(agent,prompt){
 const model=encodeURIComponent(process.env[agent.model]),key=encodeURIComponent(process.env[agent.key]);
 const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent?key="+key,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({systemInstruction:{parts:[{text:safety+" نقش تو: "+agent.role+" پاسخ را به فارسی بده."}]},contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:0.6}}),signal:AbortSignal.timeout(45000)});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error?.message||("Provider error "+r.status));return d.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("\n")||"پاسخ خالی دریافت شد.";
}
async function anthropic(agent,prompt){
 const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":process.env[agent.key],"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model:process.env[agent.model],max_tokens:700,system:safety+" نقش تو: "+agent.role+" پاسخ را به فارسی بده.",messages:[{role:"user",content:prompt}]}),signal:AbortSignal.timeout(45000)});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error?.message||("Provider error "+r.status));return d.content?.filter(p=>p.type==="text").map(p=>p.text).join("\n")||"پاسخ خالی دریافت شد.";
}
async function ask(agent,prompt){
 try{
  let answer;
  if(agent.id==="gemini")answer=await gemini(agent,prompt);
  else if(agent.id==="anthropic")answer=await anthropic(agent,prompt);
  else {const urls={openai:"https://api.openai.com/v1",xai:"https://api.x.ai/v1",deepseek:"https://api.deepseek.com"};answer=await openAICompatible(agent,prompt,urls[agent.id]);}
  return {id:agent.id,name:agent.name,status:"ok",answer};
 }catch(e){return {id:agent.id,name:agent.name,status:"error",answer:"خطا در اتصال: "+e.message};}
}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://"+(req.headers.host||"localhost"));
 if(req.method==="GET"&&url.pathname==="/api/status")return send(res,200,{mode:"educational-simulation",agents:agents.map(a=>({id:a.id,name:a.name,configured:configured(a)}))});
 if(req.method==="POST"&&url.pathname==="/api/meeting"){
  try{
   const data=await body(req),prompt=typeof data.message==="string"?data.message.trim():"";
   if(!prompt)return send(res,400,{error:"پیام خالی است."});
   if(prompt.length>4000)return send(res,400,{error:"پیام باید حداکثر ۴۰۰۰ نویسه باشد."});
   const ready=agents.filter(configured);
   if(!ready.length)return send(res,503,{error:"هنوز مدلی پیکربندی نشده. .env.example را به .env کپی کن و کلیدها را فقط روی سرور خودت وارد کن.",agents:agents.map(a=>({id:a.id,name:a.name,configured:false}))});
   const results=[];
   for(const agent of ready){
    const previous=results.filter(r=>r.status==="ok").map(r=>r.name+": "+r.answer).join("\\n\\n");
    const roundPrompt=previous
      ? prompt+"\\n\\nپاسخ‌های اعضای قبلی جلسه:\\n"+previous+"\\n\\nاکنون با توجه به موضوع و پاسخ‌های قبلی، نظر مستقل خودت را به فارسی بگو؛ اگر مخالفی دلیل بیاور."
      : prompt+"\\n\\nنظر مستقل خودت را به فارسی بگو.";
    results.push(await ask(agent,roundPrompt));
   }
   return send(res,200,{results,note:"پاسخ‌ها مستقل‌اند و ممکن است اختلاف داشته باشند؛ آن‌ها را حقیقت قطعی تلقی نکن."});
  }catch(e){return send(res,400,{error:e.message||"درخواست نامعتبر است."});}
 }
 if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405);return res.end("Method Not Allowed");}
 const pathname=url.pathname==="/"?"/index.html":decodeURIComponent(url.pathname);
 const safe=normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
 try{const file=await readFile(join(ROOT,safe));const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8"};res.writeHead(200,{"content-type":types[extname(safe)]||"application/octet-stream","x-content-type-options":"nosniff"});if(req.method==="HEAD")return res.end();return res.end(file);}
 catch{return send(res,404,{error:"یافت نشد."});}
});
server.listen(PORT,()=>console.log("AI Trading Room running at http://localhost:"+PORT));
