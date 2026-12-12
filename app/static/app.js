const tg = window.Telegram?.WebApp;
if (tg) { tg.ready(); tg.expand(); }
const $ = id => document.getElementById(id);
const initData = tg?.initData || "";
let profile = null, gameId = null, roomCode = null, roomRole = 0, gameMode = "bot";
let state = null, selected = null, poller = null, musicOn = false, audioCtx = null, musicTimer = null;
const screens = ["home","settings","friendPanel","gamePanel","guide","profileGate"];
function show(id){ screens.forEach(x=>$(x).classList.toggle("hidden",x!==id)); }
async function api(path, method="GET", body=null){
  const r = await fetch(path,{method,headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData},body:body?JSON.stringify(body):undefined});
  const data = await r.json().catch(()=>({detail:"پاسخ سرور قابل خواندن نیست."}));
  if(!r.ok) throw new Error(data.detail || "خطای ارتباط با سرور");
  return data;
}
function msg(text){$("homeMessage").textContent=text;}
async function boot(){
  if(!initData){ show("profileGate"); $("profileError").textContent="این بازی را از دکمه مینی‌اپ داخل ربات تلگرام باز کن."; $("profileSave").disabled=true; return; }
  try{
    const me=await api("/api/me"); profile=me.profile;
    $("boardTheme").value=me.preferences.board_theme;
    $("pieceTheme").value=me.preferences.piece_theme;
    $("musicToggle").checked=me.preferences.music_enabled;
    const params=new URLSearchParams(location.search); const invite=params.get("room");
    show("home");
    if(invite){ roomCode=invite; await joinRoom(invite); }
  }catch(e){
    if(e.message.includes("پروفایل")){show("profileGate");$("profileError").textContent=e.message;}
    else {show("profileGate");$("profileError").textContent=e.message;}
  }
}
$("profileSave").onclick=()=>{$("profileError").textContent="پروفایل را از طریق دستور /start در ربات بساز، سپس مینی‌اپ را دوباره باز کن.";};
$("botBtn").onclick=async()=>{
  try{stopPolling(); gameMode="bot"; const d=await api("/api/game/bot/new","POST",{});gameId=d.game_id;state=d.state;selected=null;show("gamePanel");$("gameMode").textContent="بازی با ربات کاکتوس";render();}catch(e){msg(e.message);}
};
$("friendBtn").onclick=()=>show("friendPanel");
$("settingsBtn").onclick=$("settingsBtn2").onclick=()=>show("settings");
$("guideBtn").onclick=()=>show("guide");
$("guideBack").onclick=$("backHome").onclick=$("friendBack").onclick=()=>show("home");
$("saveSettings").onclick=async()=>{
  try{await api("/api/preferences","POST",{board_theme:$("boardTheme").value,piece_theme:$("pieceTheme").value,music_enabled:$("musicToggle").checked});msg("تنظیمات ذخیره شد.");show("home");}catch(e){alert(e.message);}
};
$("createRoom").onclick=async()=>{
  try{const d=await api("/api/rooms","POST",{});roomCode=d.code;roomRole=0;gameMode="friend";state=d.state;
    $("roomInfo").innerHTML=`کد اتاق: <b>${d.code}</b><br><button id="copyInvite" class="secondary">کپی لینک دعوت</button><br>منتظر ورود دوستت هستیم…`;
    $("copyInvite").onclick=()=>navigator.clipboard.writeText(d.invite_url).then(()=>msg("لینک دعوت کپی شد."));
    show("friendPanel");startPolling();
  }catch(e){$("roomInfo").textContent=e.message;}
};
async function joinRoom(code){
  try{const d=await api(`/api/rooms/${encodeURIComponent(code)}/join`,"POST",{});state=d.state;roomRole=d.role;gameMode="friend";roomCode=code;show("gamePanel");$("gameMode").textContent="بازی با دوست";render();startPolling();}
  catch(e){show("home");msg(e.message);}
}
function startPolling(){stopPolling();poller=setInterval(async()=>{try{
  if(gameMode==="friend"&&roomCode){const d=await api(`/api/rooms/${roomCode}`);state=d.state;roomRole=d.role;if(d.ready){if($("gamePanel").classList.contains("hidden"))show("gamePanel");render();}else{$("roomInfo").textContent="اتاق ساخته شد؛ منتظر ورود دوستت هستیم…";}}
  else if(gameMode==="bot"&&gameId){const d=await api(`/api/game/bot/${gameId}`);state=d.state;render();}
}catch(e){$("gameMessage").textContent=e.message;}},1200);}
function stopPolling(){if(poller){clearInterval(poller);poller=null;}}
$("exitGame").onclick=()=>{stopPolling();stopMusic();show("home");};
$("newGame").onclick=()=>{if(gameMode==="bot")$("botBtn").click();else alert("برای بازی تازه، اتاق جدید بساز.");};
async function sendAction(action){
  try{
    const path=gameMode==="bot"?`/api/game/bot/${gameId}/move`:`/api/rooms/${roomCode}/move`;
    const d=await api(path,"POST",action);state=d.state;selected=null;render();
  }catch(e){$("gameMessage").textContent=e.message;selected=null;render();}
}
function boardPoint(i){const ring=Math.floor(i/8),j=i%8;const coords=[[[65,65],[350,65],[635,65],[635,350],[635,635],[350,635],[65,635],[65,350]],[[160,160],[350,160],[540,160],[540,350],[540,540],[350,540],[160,540],[160,350]],[[255,255],[350,255],[445,255],[445,350],[445,445],[350,445],[255,445],[255,350]]];return coords[ring][j];}
function drawBoard(){
  const svg=$("boardSvg");svg.innerHTML="";
  const ns="http://www.w3.org/2000/svg";const el=(tag,attrs,parent=svg)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));parent.appendChild(n);return n;};
  // square paths
  [[65,65,570],[160,160,380],[255,255,190]].forEach(([x,y,w])=>el("rect",{x,y,width:w,height:w,rx:2,class:"board-line"}));
  // spokes
  [[350,65,350,255],[635,350,445,350],[350,635,350,445],[65,350,255,350]].forEach(a=>el("line",{x1:a[0],y1:a[1],x2:a[2],y2:a[3],class:"board-line"}));
  el("circle",{cx:350,cy:350,r:53,class:"center-bowl"});
  el("text",{x:350,y:358,class:"center-text"}).textContent="گردو";
  const tray=el("text",{x:350,y:382,fill:"#e7c98e","font-size":12,"text-anchor":"middle"});tray.textContent="گردوی مهره‌های سوخته";
  const pieces=$("pieceTheme").value;
  const colors=pieces==="gold_silver"?["#d9ad43","#bfc5ce"]:pieces==="red_white"?["#9f3038","#eee8db"]:["#24965c","#277bd1"];
  const captured=[state.placed[0]-state.counts[0], state.placed[1]-state.counts[1]];
  let ci=0;
  for(let owner=0;owner<2;owner++) for(let n=0;n<captured[owner];n++){
    const col=ci%6, row=Math.floor(ci/6);
    el("circle",{cx:306+col*17,cy:327+row*17,r:6.5,fill:colors[owner],stroke:"#120d08","stroke-width":2});
    ci++;
  }
  for(let i=0;i<24;i++){
    const [x,y]=boardPoint(i),p=state.board[i];
    if(p!==null&&p!==undefined){el("circle",{cx:x,cy:y,r:25,fill:colors[p],class:"piece"});}
    else {const c=el("circle",{cx:x,cy:y,r:20,class:"point empty"});if(selected===i)c.setAttribute("class","point selected");}
    if(selected===i&&p!==null&&p!==undefined)el("circle",{cx:x,cy:y,r:30,fill:"none",stroke:"#fff", "stroke-width":7});
    const hit=el("circle",{cx:x,cy:y,r:33,fill:"transparent", "data-point":i,style:"cursor:pointer"});
    hit.addEventListener("click",()=>pointClick(i));
  }
  $("boardWrap").className="board-wrap theme-"+$("boardTheme").value;
}
function render(){
  if(!state)return;
  $("turnTitle").textContent=state.phase==="finished"?"بازی تمام شد":`نوبت ${state.names[state.turn]}`;
  $("gameMessage").textContent=state.message;
  $("greenCount").textContent=`سبز: ${state.counts[0]} · روی تخته`;
  $("blueCount").textContent=`آبی: ${state.counts[1]} · روی تخته`;
  drawBoard();
}
async function pointClick(i){
  if(!state||state.phase==="finished")return;
  if(gameMode==="friend"&&state.turn!==roomRole){$("gameMessage").textContent="هنوز نوبت تو نیست.";return;}
  const me=gameMode==="bot"?0:roomRole;
  const p=state.board[i];
  if(state.pending_capture){
    if(p===1-me){await sendAction({type:"capture",at:i});}else{$("gameMessage").textContent="یک مهره از حریف انتخاب کن.";}return;
  }
  if(state.phase==="placing"){
    if(p===null){await sendAction({type:"place",to:i});}else{$("gameMessage").textContent="این خانه پر است.";}return;
  }
  if(selected===null){
    if(p===me){selected=i;render();$("gameMessage").textContent="حالا خانه خالی و متصل را انتخاب کن.";}
    else $("gameMessage").textContent="اول مهره خودت را انتخاب کن.";
  }else{
    if(p===me){selected=i;render();return;}
    await sendAction({type:"move",from:selected,to:i});
  }
}
$("musicBtn").onclick=()=>{if(musicOn)stopMusic();else startMusic();$("musicBtn").textContent=musicOn?"♫ توقف موسیقی":"♫ پخش موسیقی";};
function startMusic(){
  try{audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();musicOn=true;
    const play=()=>{if(!musicOn)return;const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.type="sine";osc.frequency.value=[220,277,330,277][Math.floor(Date.now()/900)%4];gain.gain.value=.025;osc.connect(gain);gain.connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+.28);};
    play();musicTimer=setInterval(play,900);
  }catch(e){$("gameMessage").textContent="پخش موسیقی در این مرورگر پشتیبانی نمی‌شود.";}
}
function stopMusic(){musicOn=false;if(musicTimer)clearInterval(musicTimer);musicTimer=null;}
boot();
