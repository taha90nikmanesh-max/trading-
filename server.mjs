import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT=fileURLToPath(new URL(".",import.meta.url));
const PORT=Number(process.env.PORT||3000);
const agents=[
 {id:"hoshang",name:"هوشنگ تحلیل",provider:"openai",model:"gpt-4o-mini",role:"هماهنگ‌کننده و تحلیل‌گر؛ مسئله را روشن و منظم کن."},
 {id:"ghazi",name:"علی قاضی",provider:"xai",model:"grok-3-mini",role:"منتقد سخت‌گیر؛ فرض‌ها و ایرادهای استدلال را پیدا کن."},
 {id:"ria",name:"ریا نام بازی",provider:"deepseek",model:"deepseek-chat",role:"تحلیل‌گر منطقی؛ واقعیت، فرض و عدم‌قطعیت را از هم جدا کن."},
 {id:"nokhod",name:"نخود هر آش",provider:"google",model:"gemini-2.5-flash",role:"ایده‌پرداز؛ دیدگاه‌ها و احتمال‌های جایگزین را مطرح کن."},
 {id:"mokhalef",name:"من همیشه مخالف",provider:"anthropic",model:"claude-3-5-haiku-latest",role:"وکیل مخالف؛ قوی‌ترین استدلال مخالف را ارائه کن، حتی اگر با بقیه موافقی."}
];
const guardrail="فقط فارسی محاوره‌ای و روشن صحبت کن. این محیط آموزشی و شبیه‌سازی است: دستور خرید یا فروش، سیگنال اجرایی، نقطه ورود/خروج، حد سود/ضرر شخصی‌سازی‌شده نده و هیچ معامله‌ای اجرا نکن. درباره مفاهیم و سناریوهای فرضی توضیح بده و عدم‌قطعیت را بگو. پاسخ کوتاه و مناسب شنیدن با صدا باشد.";
const send=(res,status,data)=>{res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify(data));};
async function readBody(req){let s="";for await(const c of req){s+=c;if(s.length>20000)throw Error("درخواست بیش از اندازه بزرگ است.");}return JSON.parse(s||"{}");}
async function requestJson(url,headers,body){const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json",...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(90000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error?.message||d.message||d.error||("خطای سرویس: "+r.status));return d;}
async function ask(agent,key,prompt){
 if(!key)throw Error("کلید "+agent.name+" وارد نشده است.");
 let d;
 if(agent.provider==="openai")d=await requestJson("https://api.openai.com/v1/chat/completions",{authorization:"Bearer "+key},{model:agent.model,messages:[{role:"user",content:prompt}],temperature:0.7});
 else if(agent.provider==="xai")d=await requestJson("https://api.x.ai/v1/chat/completions",{authorization:"Bearer "+key},{model:agent.model,messages:[{role:"user",content:prompt}],temperature:0.7});
 else if(agent.provider==="deepseek")d=await requestJson("https://api.deepseek.com/chat/completions",{authorization:"Bearer "+key},{model:agent.model,messages:[{role:"user",content:prompt}],temperature:0.7});
 else if(agent.provider==="google")d=await requestJson("https://generativelanguage.googleapis.com/v1beta/models/"+agent.model+":generateContent?key="+encodeURIComponent(key),{}, {contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.7}});
 else d=await requestJson("https://api.anthropic.com/v1/messages",{ "x-api-key":key,"anthropic-version":"2023-06-01"},{model:agent.model,max_tokens:300,messages:[{role:"user",content:prompt}]});
 const answer=agent.provider==="google"?d.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("\n"):agent.provider==="anthropic"?d.content?.map(p=>p.text||"").join("\n"):d.choices?.[0]?.message?.content;
 if(!answer)throw Error("از "+agent.name+" پاسخ معتبری دریافت نشد.");
 return answer.trim();
}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(req.method==="GET"&&url.pathname==="/api/status")return send(res,200,{mode:"five-cloud-models",agents:agents.map(a=>({id:a.id,name:a.name,provider:a.provider,model:a.model}))});
 if(req.method==="POST"&&url.pathname==="/api/meeting"){
  try{
   const data=await readBody(req),message=typeof data.message==="string"?data.message.trim():"",keys=data.keys||{};
   if(!message)return send(res,400,{error:"صدایی تشخیص داده نشد. دوباره صحبت کن."});
   if(message.length>3000)return send(res,400,{error:"گفتار طولانی است؛ کوتاه‌تر بگو."});
   const results=[],history=[];
   for(const agent of agents){
    const context=history.length?"\n\nحرف‌هایی که تا الان در جلسه زده شده:\n"+history.join("\n\n"):"";
    const prompt=guardrail+"\n\nنقش تو: "+agent.role+"\nنام تو: "+agent.name+"\n\nحرف کاربر: "+message+context+"\n\nحالا نوبت توست. مستقیم و طبیعی جواب بده؛ حداکثر ۳ جمله.";
    const answer=await ask(agent,keys[agent.provider],prompt);
    results.push({id:agent.id,name:agent.name,answer});
    history.push(agent.name+": "+answer);
   }
   return send(res,200,{results,note:"هر شخصیت به سرویس مدل مستقل خودش متصل است."});
  }catch(e){return send(res,503,{error:e.message||"ارتباط با سرویس هوش مصنوعی برقرار نشد."});}
 }
 if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405);return res.end();}
 const pathname=url.pathname==="/"?"/index.html":decodeURIComponent(url.pathname),safe=normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
 try{const file=await readFile(join(ROOT,safe));const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8"};res.writeHead(200,{"content-type":types[extname(safe)]||"application/octet-stream","x-content-type-options":"nosniff"});res.end(file);}catch{send(res,404,{error:"یافت نشد."});}
});
server.listen(PORT,()=>console.log("AI Trading Council running at http://localhost:"+PORT));
