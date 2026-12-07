"use client";
import { useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabase = url && key ? createClient(url, key) : null;

type Profile = { display_name: string; receiver_name: string; wishes: string[]; pairing_id: string };
export default function Home() {
  const [tab, setTab] = useState<"join"|"secret"|"admin">("join");
  const [form, setForm] = useState({name:"",email:"",w1:"",w2:"",w3:""});
  const [token, setToken] = useState("");
  const [profile, setProfile] = useState<Profile|null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  const [adminSecret, setAdminSecret] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = useMemo(() => !!supabase, []);
  async function api(action: string, body: Record<string,unknown> = {}) {
    if (!supabase) throw new Error("網站尚未設定 Supabase，請稍後再試。");
    const { data, error } = await supabase.functions.invoke("santa-api", { body: { action, ...body } });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    return data;
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true); setNotice("");
    try { await fn(); } catch(e) { setNotice(e instanceof Error ? e.message : "發生錯誤，請稍後再試。"); }
    finally { setBusy(false); }
  }
  async function register(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      const data = await api("register", { ...form });
      setToken(data.access_token);
      setNotice("登記成功！請先保存下方的專屬秘密代碼，之後查看抽籤結果會用到。");
      setForm({name:"",email:"",w1:"",w2:"",w3:""});
    });
  }
  async function loadSecret(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      const data = await api("me", { access_token: token.trim() });
      setProfile(data.profile);
      const msgs = await api("messages", { access_token: token.trim() });
      setMessages(msgs.messages || []);
      setNotice("已載入你的秘密任務！");
    });
  }
  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      await api("send-message", { access_token: token.trim(), message });
      const data = await api("messages", { access_token: token.trim() });
      setMessages(data.messages || []); setMessage("");
    });
  }
  async function admin(action: "draw"|"reset") {
    await run(async () => {
      const data = await api(action, { admin_secret: adminSecret });
      setNotice(data.message || "操作完成");
    });
  }
  return <main className="shell">
    <header className="hero">
      <div className="eyebrow">✦ SIX FRIENDS · ONE SECRET ✦</div>
      <h1>Secret Santa</h1>
      <p>把一份心意，變成今年最期待的驚喜。</p>
      <div className="heroTag">2026 聖誕交換禮物 · 六人限定</div>
    </header>
    <nav className="tabs">
      <button className={tab==="join"?"active":""} onClick={()=>setTab("join")}>🎁 許願登記</button>
      <button className={tab==="secret"?"active":""} onClick={()=>setTab("secret")}>🔐 我的抽籤</button>
      <button className={tab==="admin"?"active":""} onClick={()=>setTab("admin")}>🗝 管理者</button>
    </nav>
    {!ready && <div className="notice">網站設定尚未完成：需要設定 Supabase 網址與公開 anon key。</div>}
    {notice && <div className="notice">{notice}</div>}
    {tab==="join" && <section className="panel">
      <div className="sectionHead"><span>01 / JOIN THE GAME</span><h2>加入交換禮物</h2><p>填寫資料與三項願望，讓送禮的人更懂你的喜好。</p></div>
      <form onSubmit={register} className="form">
        <label>你的名字<input required maxLength={60} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="怎麼稱呼你？"/></label>
        <label>Gmail 信箱<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="name@gmail.com"/></label>
        <div className="wishTitle">願望清單 <small>預算 NT$500 以上，請描述喜好或特色</small></div>
        {[["w1","願望 1"],["w2","願望 2"],["w3","願望 3"]].map(([k,label])=><label key={k}>{label}<input required maxLength={180} value={form[k as keyof typeof form]} onChange={e=>setForm({...form,[k]:e.target.value})} placeholder="例如：喜歡戶外活動、實用生活小物…"/></label>)}
        <p className="hint">小提醒：請勿填寫品牌、型號或能直接辨識特定商品的提示，保留一點驚喜！</p>
        <button className="primary" disabled={busy||!ready}>{busy?"處理中…":"送出我的願望 →"}</button>
      </form>
      {token && <div className="tokenBox"><b>你的專屬秘密代碼</b><code>{token}</code><button onClick={()=>navigator.clipboard.writeText(token)}>複製代碼</button><small>請自行保存。基於隱私與安全，網站不會再次顯示完整代碼。</small></div>}
    </section>}
    {tab==="secret" && <section className="panel">
      <div className="sectionHead"><span>02 / YOUR SECRET</span><h2>查看你的抽籤結果</h2><p>輸入登記完成時取得的秘密代碼。</p></div>
      <form className="form" onSubmit={loadSecret}><label>秘密代碼<input required value={token} onChange={e=>setToken(e.target.value)} placeholder="貼上你的專屬代碼"/></label><button className="primary" disabled={busy}>查看我的任務 →</button></form>
      {profile && <div className="result"><div className="resultLabel">YOU ARE GIFTING TO</div><h2>{profile.receiver_name}</h2><p>對方的願望線索</p><ul>{profile.wishes.map((w,i)=><li key={i}>{w}</li>)}</ul></div>}
      {profile && <div className="messages"><h3>匿名小紙條</h3><p>和收禮者匿名交流，不要暴露自己的身分！</p>{messages.map(m=><div className="bubble" key={m.id}>{m.message}</div>)}<form onSubmit={sendMessage}><textarea required maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="留下一句匿名訊息…"/><button className="primary" disabled={busy}>送出匿名訊息</button></form></div>}
    </section>}
    {tab==="admin" && <section className="panel">
      <div className="sectionHead"><span>03 / ORGANIZER</span><h2>管理者專區</h2><p>確認六位參加者完成登記後，再執行秘密抽籤。</p></div>
      <div className="form"><label>管理者密碼<input type="password" value={adminSecret} onChange={e=>setAdminSecret(e.target.value)} placeholder="輸入管理者密碼"/></label><button className="primary" disabled={busy||!adminSecret} onClick={()=>admin("draw")}>🎲 執行秘密抽籤</button><button className="secondary" disabled={busy||!adminSecret} onClick={()=>{if(confirm("確定重設本次活動？所有登記與配對將被清除。")) admin("reset")}}>重設本次活動</button><p className="hint">抽籤僅能在六人全部完成登記後執行。重設會清除本輪參加者、配對及匿名訊息。</p></div>
    </section>}
    <footer>MADE WITH A LITTLE CHRISTMAS MAGIC ✦</footer>
  </main>;
}