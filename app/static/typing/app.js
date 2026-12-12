(() => {
"use strict";
const tg=window.Telegram?.WebApp;
if(tg){tg.ready();tg.expand();}
const $=id=>document.getElementById(id);
const initData=tg?.initData||"";
let code="",state=null,inviteUrl="",pollTimer=null,sendTimer=null,lastTyped="",busy=false,sendingProgress=false,refreshing=false;
const digits=v=>String(v??0).replace(/\\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
function message(t){if($("message"))$("message").textContent=t;if($("lobbyHint"))$("lobbyHint").textContent=t;}
function toast(t){message(t);if(tg?.showAlert)tg.showAlert(t);}
async function api(path,method="GET",body=null){
 const r=await fetch(path,{method,headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData},body:body===null?undefined:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.detail||`خطای سرور: ${r.status}`);
 return d;
}
function showSection(id){["home","lobby","game","result"].forEach(n=>{if($(n))$(n).hidden=n!==id;});}
function stopTimers(){if(pollTimer)clearInterval(pollTimer);if(sendTimer)clearInterval(sendTimer);pollTimer=null;sendTimer=null;}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function renderPlayers(el,players){if(!el)return;el.innerHTML=[...(players||[])].sort((a,b)=>(b.progress||0)-(a.progress||0)).map((p,i)=>`<div class="player-row"><span>${digits(i+1)}. ${esc(p.name)}</span><strong>${digits(p.progress)}٪</strong><small>${p.finished?"🏁 تمام کرد":digits(p.wpm)+" کلمه در دقیقه"}</small></div>`).join("");}
function render(){
 if(!state)return;
 if(state.phase==="waiting"){
  showSection("lobby");renderPlayers($("players"),state.players);
  $("startBtn").hidden=!(state.host&&state.players.length>=2);
  $("startBtn").disabled=!(state.host&&state.players.length>=2);
  message(state.players.length<2?"منتظر ورود دوستان هستیم؛ لینک دعوت را برایشان بفرست.":"بازیکنان آماده‌اند؛ میزبان می‌تواند مسابقه را شروع کند.");return;
 }
 if(state.phase==="playing"){
  showSection("game");$("raceText").textContent=state.sentence||"";$("typingInput").disabled=false;
  const rem=Math.max(0,state.remaining||0);
  $("timer").textContent=digits(Math.floor(rem/60)).padStart(2,"۰")+":"+digits(rem%60).padStart(2,"۰");
  const me=state.players.find(p=>p.is_me);
  if(me){$("progress").textContent=digits(me.progress)+"٪";$("wpm").textContent=digits(me.wpm);$("accuracy").textContent=digits(me.accuracy)+"٪";}
  renderPlayers($("raceResults"),state.players);return;
 }
 if(state.phase==="result"){
  showSection("result");$("typingInput").disabled=true;
  const sorted=[...state.players].sort((a,b)=>(a.place||99)-(b.place||99));
  $("finalResults").innerHTML=sorted.map((p,i)=>`<div class="result-player"><strong>${p.place===1?"🏆 ":""}${digits(i+1)}. ${esc(p.name)}</strong><span>${digits(p.wpm)} کلمه در دقیقه</span><span>دقت ${digits(p.accuracy)}٪</span></div>`).join("");
  stopTimers();
 }
}
async function refresh(){
 if(!code||refreshing)return;refreshing=true;
 try{const d=await api(`/api/type/rooms/${encodeURIComponent(code)}`);state=d.state;inviteUrl=state.invite_url||inviteUrl;render();}
 catch(e){message(e.message);}finally{refreshing=false;}
}
function startPolling(){stopTimers();refresh();pollTimer=setInterval(refresh,1200);}
async function createRoom(){
 if(busy)return;if(!initData){toast("بازی را از داخل تلگرام باز کن.");return;}
 busy=true;$("createRoom").disabled=true;
 try{const d=await api("/api/type/rooms","POST",{});state=d.state;code=state.code;inviteUrl=d.invite_url||state.invite_url||"";
 if(!inviteUrl)toast("اتاق ساخته شد، اما لینک دعوت آماده نیست؛ تنظیم bot_username در Render را بررسی کن.");
 render();startPolling();
 }catch(e){toast(e.message);}finally{busy=false;$("createRoom").disabled=false;}
}
async function joinRoom(roomCode){
 if(busy)return;if(!initData){toast("بازی را از داخل تلگرام باز کن.");return;}
 busy=true;
 try{const clean=String(roomCode||"").trim().toUpperCase();const d=await api(`/api/type/rooms/${encodeURIComponent(clean)}/join`,"POST",{});code=clean;state=d.state;inviteUrl=state.invite_url||"";render();startPolling();}
 catch(e){toast(e.message);}finally{busy=false;}
}
async function startGame(){
 if(!code||busy)return;busy=true;
 try{const d=await api(`/api/type/rooms/${encodeURIComponent(code)}/start`,"POST",{});state=d.state;lastTyped="";$("typingInput").value="";render();$("typingInput").focus();if(!sendTimer)sendTimer=setInterval(sendProgress,400);}
 catch(e){toast(e.message);}finally{busy=false;}
}
async function sendProgress(){
 if(!code||!state||state.phase!=="playing"||sendingProgress)return;
 const typed=$("typingInput").value;if(typed===lastTyped)return;sendingProgress=true;
 try{const d=await api(`/api/type/rooms/${encodeURIComponent(code)}/progress`,"POST",{typed});lastTyped=typed;state=d.state;render();}
 catch(e){if(!e.message.includes("پایان یافته")&&!e.message.includes("تمام شده"))message(e.message);refresh();}
 finally{sendingProgress=false;}
}
function inviteFriends(){
 if(!inviteUrl){toast("لینک دعوت آماده نیست؛ تنظیم bot_username در Render را بررسی کن.");return;}
 const share="https://t.me/share/url?url="+encodeURIComponent(inviteUrl)+"&text="+encodeURIComponent("برای مسابقه تایپ سریع Cactuc بیا! 🚀");
 if(tg?.openTelegramLink)tg.openTelegramLink(share);else window.location.href=share;
}
function backHome(){stopTimers();window.location.href="/";}
$("createRoom")?.addEventListener("click",createRoom);
$("inviteBtn")?.addEventListener("click",inviteFriends);
$("startBtn")?.addEventListener("click",startGame);
$("backHome")?.addEventListener("click",backHome);
$("typingInput")?.addEventListener("input",sendProgress);
$("typingInput")?.addEventListener("paste",()=>setTimeout(sendProgress,50));
$("typingInput")?.addEventListener("keydown",e=>{if(e.key==="Enter")e.preventDefault();});
async function autoJoin(){
 if(!initData){message("برای بازی، مینی‌اپ را از داخل تلگرام باز کن.");return;}
 const p=new URLSearchParams(location.search);let room=p.get("room")||tg?.initDataUnsafe?.start_param||"";room=room.replace(/^type_/,"");
 if(/^[A-F0-9]{6}$/i.test(room))await joinRoom(room);
}
autoJoin();window.addEventListener("pagehide",stopTimers);
})();
