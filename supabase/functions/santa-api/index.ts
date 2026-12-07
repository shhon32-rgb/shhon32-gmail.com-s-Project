import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
const hash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map(b=>b.toString(16).padStart(2,"0")).join("");
const shuffle = <T,>(a:T[]) => { const x=[...a]; for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];} return x; };
Deno.serve(async req => {
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return json({error:"Method not allowed"},405);
  try {
    const body=await req.json(); const {action}=body;
    const url=Deno.env.get("SUPABASE_URL")!; const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db=createClient(url,service,{auth:{persistSession:false}});
    const active=async()=>{const {data,error}=await db.from("santa_rounds").select("*").in("status",["collecting","drawn"]).order("created_at",{ascending:false}).limit(1).single();if(error)throw error;return data;};
    const participant=async(token:string)=>{if(!token)throw new Error("請輸入秘密代碼");const h=await hash(token);const {data,error}=await db.from("santa_participants").select("*").eq("access_token_hash",h).single();if(error||!data)throw new Error("秘密代碼不正確");return data;};
    if(action==="register"){
      const name=String(body.name||"").trim(), email=String(body.email||"").trim().toLowerCase();
      const wishes=[body.w1,body.w2,body.w3].map(x=>String(x||"").trim());
      if(!name||!email||wishes.some(x=>!x)||!email.endsWith("@gmail.com"))return json({error:"請填寫完整資料，並使用 Gmail 信箱。"},400);
      const round=await active(); if(round.status!=="collecting")return json({error:"本輪登記已截止。"},400);
      const {count}=await db.from("santa_participants").select("*",{count:"exact",head:true}).eq("round_id",round.id);
      if((count||0)>=6)return json({error:"本輪六個名額已額滿。"},400);
      const access_token=crypto.randomUUID()+crypto.randomUUID();
      const {error}=await db.from("santa_participants").insert({round_id:round.id,display_name:name,email,wish_1:wishes[0],wish_2:wishes[1],wish_3:wishes[2],access_token_hash:await hash(access_token)});
      if(error){if(error.code==="23505")return json({error:"這個 Gmail 已經登記過囉。"},409);throw error;}
      return json({access_token});
    }
    if(action==="draw"||action==="reset"){
      if(!body.admin_secret||body.admin_secret!==Deno.env.get("SANTA_ADMIN_SECRET"))return json({error:"管理者密碼錯誤。"},401);
      const round=await active();
      if(action==="reset"){
        await db.from("santa_messages").delete().in("pairing_id",(await db.from("santa_pairings").select("id").eq("round_id",round.id)).data?.map(x=>x.id)||[]);
        await db.from("santa_pairings").delete().eq("round_id",round.id);
        await db.from("santa_participants").delete().eq("round_id",round.id);
        await db.from("santa_rounds").update({status:"collecting"}).eq("id",round.id);
        return json({message:"本輪已重設，可以重新登記。"});
      }
      if(round.status!=="collecting")return json({error:"本輪已經抽籤，若要重新抽籤請先重設。"},400);
      const {data:people,error}=await db.from("santa_participants").select("id").eq("round_id",round.id);
      if(error)throw error;if(!people||people.length!==6)return json({error:"目前尚未滿六人，暫時不能抽籤。"},400);
      let receivers:string[]=[];let attempts=0;
      do{receivers=shuffle(people.map(p=>p.id));attempts++;}while(receivers.some((id,i)=>id===people[i].id)&&attempts<1000);
      if(receivers.some((id,i)=>id===people[i].id))throw new Error("配對失敗，請再試一次。");
      const {error:insertError}=await db.from("santa_pairings").insert(people.map((p,i)=>({round_id:round.id,giver_id:p.id,receiver_id:receivers[i]})));
      if(insertError)throw insertError;
      await db.from("santa_rounds").update({status:"drawn"}).eq("id",round.id);
      return json({message:"抽籤完成！六位參加者已完成不重複且不會抽到自己的配對。"});
    }
    if(action==="me"||action==="messages"||action==="send-message"){
      const p=await participant(String(body.access_token||""));
      const round=await active();
      if(p.round_id!==round.id)throw new Error("這組代碼不屬於目前活動。");
      const {data:pair}=await db.from("santa_pairings").select("id,receiver_id").eq("round_id",round.id).eq("giver_id",p.id).maybeSingle();
      if(action==="me"){
        if(!pair)return json({error:"抽籤尚未開始，完成抽籤後即可查看。"},400);
        const {data:receiver,error}=await db.from("santa_participants").select("display_name,wish_1,wish_2,wish_3").eq("id",pair.receiver_id).single();if(error)throw error;
        return json({profile:{display_name:p.display_name,receiver_name:receiver.display_name,wishes:[receiver.wish_1,receiver.wish_2,receiver.wish_3],pairing_id:pair.id}});
      }
      if(!pair)return json({error:"抽籤尚未開始。"},400);
      if(action==="messages"){
        const {data,error}=await db.from("santa_messages").select("id,message,created_at").eq("pairing_id",pair.id).order("created_at");if(error)throw error;return json({messages:data||[]});
      }
      const msg=String(body.message||"").trim();if(!msg||msg.length>1000)return json({error:"訊息需為 1–1000 字。"},400);
      const {error}=await db.from("santa_messages").insert({pairing_id:pair.id,sender_id:p.id,message:msg});if(error)throw error;return json({ok:true});
    }
    return json({error:"未知的操作。"},400);
  } catch(e) { console.error(e); return json({error:e instanceof Error?e.message:"伺服器發生錯誤。"},400); }
});