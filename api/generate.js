const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    project_title: { type: "string" },
    creative_summary: { type: "string" },
    aspect_ratio: { type: "string" },
    visual_style: { type: "string" },
    target_platform: { type: "string" },
    scenes: { type: "array", items: {
      type: "object", additionalProperties: false,
      properties: {
        scene_number: { type: "integer" }, title: { type: "string" },
        duration: { type: "string" }, camera: { type: "string" },
        text_prompt: { type: "string" }, visual_prompt: { type: "string" },
        negative_prompt: { type: "string" }, continuity_notes: { type: "string" }
      },
      required: ["scene_number","title","duration","camera","text_prompt","visual_prompt","negative_prompt","continuity_notes"]
    }},
    description: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } }
  },
  required: ["project_title","creative_summary","aspect_ratio","visual_style","target_platform","scenes","description","hashtags"]
};
function send(res,status,data){res.status(status).setHeader("Content-Type","application/json; charset=utf-8").send(JSON.stringify(data))}
module.exports = async function handler(req,res){
  if(req.method!=="POST") return send(res,405,{error:"Method not allowed."});
  if(!process.env.OPENAI_API_KEY) return send(res,503,{error:"Add OPENAI_API_KEY to Vercel Environment Variables before generating."});
  try{
    const b=req.body||{}, title=String(b.title||"").trim().slice(0,120), idea=String(b.idea||"").trim().slice(0,12000);
    const ratio=String(b.ratio||"9:16"), style=String(b.style||"Cinematic").slice(0,120), platform=String(b.platform||"Universal").slice(0,100), language=String(b.language||"English").slice(0,50);
    const count=Math.min(12,Math.max(1,Number(b.sceneCount)||5)), refs=Array.isArray(b.references)?b.references.slice(0,4):[];
    if(!title||!idea)return send(res,400,{error:"Project title and creative idea are required."});
    if(!["16:9","9:16","1:1","4:5","3:2"].includes(ratio))return send(res,400,{error:"Unsupported aspect ratio."});
    const content=[{type:"input_text",text:[
      "Create a production-ready storyboard from this creative brief.",
      "Project: "+title,"Idea: "+idea,"Aspect ratio: "+ratio,"Visual style: "+style,
      "Target AI platform: "+platform,"Output language: "+language,"Create exactly "+count+" scenes.",
      "Make scenes visually specific, coherent, and connected. Use reference images to preserve relevant visual traits and continuity. Do not claim to identify real people.",
      "Each text_prompt must be a complete standalone prompt including subject, action, environment, composition, lighting, camera movement and ratio where relevant.",
      "This is universal storyboard JSON, not a claim that the target platform accepts this JSON directly. Avoid vague filler."
    ].join("\n")}];
    for(const ref of refs){
      if(!ref||typeof ref.value!=="string")continue;
      if(ref.kind==="data"&&/^data:image\/(png|jpeg|webp|gif);base64,/i.test(ref.value)&&ref.value.length<=1500000)content.push({type:"input_image",image_url:ref.value,detail:"high"});
      else if(ref.kind==="url"){try{const u=new URL(ref.value);if(u.protocol==="https:"&&u.hostname&&ref.value.length<=2048)content.push({type:"input_image",image_url:u.href,detail:"high"})}catch{}}
    }
    const upstream=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:"Bearer "+process.env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({
      model:process.env.OPENAI_MODEL||"gpt-4.1-mini",input:[{role:"user",content}],
      text:{format:{type:"json_schema",name:"universe_creative_project",strict:true,schema}},max_output_tokens:9000
    })});
    const payload=await upstream.json();
    if(!upstream.ok)return send(res,502,{error:payload?.error?.message||"OpenAI request failed."});
    const output=(payload.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==="output_text").map(x=>x.text).join("\n");
    if(!output)return send(res,502,{error:"AI returned an empty response. Please try again."});
    return send(res,200,JSON.parse(output));
  }catch(e){return send(res,500,{error:"Unexpected server error. Please try again."})}
};
