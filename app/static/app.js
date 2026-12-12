const tg=window.Telegram?.WebApp;
if(tg){tg.ready();tg.expand();}
document.body.dataset.skin="violet";
const $=id=>document.getElementById(id),initData=tg?.initData||"";
const screens=["home","settings","friendPanel","gamePanel","guide","profileGate","resultPanel"];
let profile=null,photoUrl="",isAdmin=false,adminId=0,botUsername="",gameId=null,roomCode=null,roomRole=0,gameMode="bot",state=null,selected=null,poller=null;
let countdownRunning=false,countdownDone=false;
let prefs={board_theme:"wood",piece_theme:"green_blue",music_enabled:true},sharedSettings=null,avatars=["",""],players=["سبز","آبی"],musicOn=false,audioCtx=null,musicTimer=null,pendingInvite=null,dragSource=null,dragTrayOwner=null,suppressBoardClick=false;
function show(id){screens.forEach(x=>$(x)?.classList.toggle("hidden",x!==id));}
async function startCountdown(){
 if(countdownRunning||countdownDone)return;
 countdownRunning=true;
 const panel=$("gamePanel");
 let overlay=$("startCountdownOverlay");
 if(!overlay){overlay=document.createElement("div");overlay.id="startCountdownOverlay";overlay.className="start-countdown-overlay";overlay.innerHTML='<div class="start-countdown-number" id="startCountdownNumber">3</div>';panel.appendChild(overlay);}
 overlay.classList.remove("hidden");
 const number=$("startCountdownNumber");
 for(const n of [3,2,1]){number.textContent=String(n);number.classList.remove("count-pop");void number.offsetWidth;number.classList.add("count-pop");await new Promise(resolve=>setTimeout(resolve,800));}
 overlay.classList.add("hidden");countdownRunning=false;countdownDone=true;
}
function setMsg(t){$("homeMessage").textContent=t||"";}
async function api(path,method="GET",body=null){const r=await fetch(path,{method,headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData},body:body===null?undefined:JSON.stringify(body)});const d=await r.json().catch(()=>({detail:"پاسخ سرور قابل خواندن نیست."}));if(!r.ok)throw new Error(d.detail||"خطای ارتباط با سرور");return d;}
function applyPrefs(p){if(!p)return;prefs={...prefs,...p};$("boardTheme").value=prefs.board_theme;$("pieceTheme").value=prefs.piece_theme;$("musicToggle").checked=!!prefs.music_enabled;}
async function boot(){
 if(!initData){show("profileGate");$("profileError").textContent="مینی‌اپ را از داخل تلگرام باز کن تا پروفایل تو شناسایی شود.";$("profileSave").disabled=true;return;}
 try{const me=await api("/api/me");profile=me.profile;photoUrl=me.photo_url||"";isAdmin=!!me.admin;adminId=me.admin_id||0;botUsername=me.bot_username||"";applyPrefs(me.preferences);
  const q=new URLSearchParams(location.search);pendingInvite=q.get("room")||new URLSearchParams(location.hash.slice(1)).get("room");
  if(!profile){show("profileGate");$("profileName").focus();return;}
  show("home");if(pendingInvite)await joinRoom(pendingInvite);
 }catch(e){show("profileGate");$("profileError").textContent=e.message;}
}
$("profileSave").onclick=async()=>{const name=$("profileName").value.trim();if(!name||name.length>32){$("profileError").textContent="نام باید بین ۱ تا ۳۲ حرف باشد.";return;}try{const d=await api("/api/profile","POST",{display_name:name});profile=d.profile;$("profileError").textContent="پروفایل ساخته شد ❤️";show("home");if(pendingInvite)await joinRoom(pendingInvite);}catch(e){$("profileError").textContent=e.message;}};
$("botBtn").onclick=async()=>{try{stopPolling();stopMusic();gameMode="bot";const d=await api("/api/game/bot/new","POST",{});gameId=d.game_id;state=d.state;sharedSettings=null;avatars=[photoUrl,""];players=state.names;applyPrefs(d.preferences);selected=null;countdownDone=false;show("gamePanel");$("gameMode").textContent="دو‌رگک · تمرین با ربات";render();startCountdown();}catch(e){setMsg(e.message);}};
$("friendBtn").onclick=()=>{show("friendPanel");$("roomInfo").textContent="";$("inviteActions").classList.add("hidden");};
function openSettings(){if(gameMode==="friend"&&sharedSettings){$("boardTheme").value=sharedSettings.board_theme;$("pieceTheme").value=sharedSettings.piece_theme;}else{$("boardTheme").value=prefs.board_theme;$("pieceTheme").value=prefs.piece_theme;}if(gameMode==="friend"&&sharedSettings&&roomRole!==0){$("hostThemeNote").textContent="ظاهر تخته و مهره‌ها توسط میزبان انتخاب می‌شود؛ موسیقی فقط برای خودت است.";$("boardTheme").disabled=true;$("pieceTheme").disabled=true;}else{$("hostThemeNote").textContent=gameMode==="friend"?"انتخاب میزبان برای هر دو بازیکن یکسان نمایش داده می‌شود.":"این تنظیمات فقط برای خودت ذخیره می‌شود.";$("boardTheme").disabled=false;$("pieceTheme").disabled=false;}show("settings");}
$("settingsBtn").onclick=$("settingsBtn2").onclick=openSettings;
$("closeSettings").onclick=$("settingsCancel").onclick=()=>show(state?(state.phase==="finished"?"resultPanel":"gamePanel"):"home");
$("saveSettings").onclick=async()=>{try{const next={board_theme:$("boardTheme").value,piece_theme:$("pieceTheme").value,music_enabled:$("musicToggle").checked};
 if(gameMode==="friend"&&roomCode&&roomRole===0){const d=await api(`/api/rooms/${roomCode}/settings`,"POST",next);sharedSettings=d.settings;}
 await api("/api/preferences","POST",next);applyPrefs(next);if(next.music_enabled)startMusic();else stopMusic();show(state?(state.phase==="finished"?"resultPanel":"gamePanel"):"home");if(state)render();}catch(e){alert(e.message);}};
$("guideBtn").onclick=()=>show("guide");$("guideBack").onclick=$("guideClose").onclick=()=>show("home");$("friendBack").onclick=()=>{stopPolling();show("home");};
let inviteShareUrl="",inviteUrl="";
$("createRoom").onclick=async()=>{try{stopPolling();gameMode="friend";const d=await api("/api/rooms","POST",{});roomCode=d.code;roomRole=0;state=d.state;sharedSettings=d.settings;players=state.names;avatars=[photoUrl,""];inviteUrl=d.invite_url;inviteShareUrl=d.share_url;$("roomInfo").innerHTML=`اتاق <b>${d.code}</b> ساخته شد.<br>لینک دعوت را برای دوستت بفرست. پس از ورود او، بازی خودکار آغاز می‌شود.`;$("inviteActions").classList.remove("hidden");startPolling();}catch(e){$("roomInfo").textContent=e.message;}};
$("copyInvite").onclick=async()=>{try{await navigator.clipboard.writeText(inviteUrl);$("roomInfo").textContent="لینک دعوت کپی شد؛ برای دوستت بفرست ❤️";}catch(e){$("roomInfo").textContent=inviteUrl;}};
$("shareInvite").onclick=()=>{if(tg?.openTelegramLink)tg.openTelegramLink(inviteShareUrl);else if(navigator.share)navigator.share({title:"دعوت به نه‌رگک Cactuc",text:"دوستت تو را به بازی دعوت کرده است 🌵",url:inviteUrl}).catch(()=>{});else window.open(inviteShareUrl,"_blank");};
async function joinRoom(code){try{stopPolling();const d=await api(`/api/rooms/${encodeURIComponent(code)}/join`,"POST",{});roomCode=code;roomRole=d.role;gameMode="friend";state=d.state;players=d.players||state.names;avatars=d.avatars||["",""];sharedSettings=d.settings||{board_theme:"wood",piece_theme:"green_blue"};selected=null;if(d.ready){show(state.phase==="finished"?"resultPanel":"gamePanel");$("gameMode").textContent="دو‌رگک · بازی با دوست";render();if(state.phase!=="finished"){countdownDone=false;startCountdown();}}else{show("friendPanel");$("roomInfo").textContent="به اتاق وارد شدی؛ منتظر بازیکن دوم هستیم…";}startPolling();}catch(e){show("home");setMsg(e.message);}}
function startPolling(){stopPolling();poller=setInterval(async()=>{try{if(gameMode!=="friend"||!roomCode)return;const d=await api(`/api/rooms/${roomCode}`);state=d.state;roomRole=d.role;players=d.players||state.names;avatars=d.avatars||avatars;sharedSettings=d.settings||sharedSettings;if(d.ready){if(state.phase==="finished")show("resultPanel");else if($("gamePanel").classList.contains("hidden")){show("gamePanel");render();countdownDone=false;startCountdown();}render();}else{$("roomInfo").textContent="اتاق ساخته شد؛ منتظر ورود دوستت هستیم…";}}catch(e){if($("gamePanel")&&!$("gamePanel").classList.contains("hidden"))$("gameMessage").textContent=e.message;}},1000);}
function stopPolling(){if(poller){clearInterval(poller);poller=null;}}
$("exitGame").onclick=()=>{stopPolling();stopMusic();show("home");};
function boardPoint(i){const ring=Math.floor(i/8),j=i%8;const c=[[[65,65],[350,65],[635,65],[635,350],[635,635],[350,635],[65,635],[65,350]],[[160,160],[350,160],[540,160],[540,350],[540,540],[350,540],[160,540],[160,350]],[[255,255],[350,255],[445,255],[445,350],[445,445],[350,445],[255,445],[255,350]]];return c[ring][j];}
function pieceColors(){const t=(gameMode==="friend"&&sharedSettings?sharedSettings.piece_theme:prefs.piece_theme);return t==="gold_silver"?["#171923","#ffd84a"]:t==="red_white"?["#ff8a24","#43d17a"]:["#35a9ff","#ff405e"];}
function drawBoard(){const svg=$("boardSvg");svg.innerHTML="";const ns="http://www.w3.org/2000/svg";const boardLayer=document.createElementNS(ns,"g");boardLayer.setAttribute("transform","translate(0 34) scale(1 1.10)");svg.appendChild(boardLayer);const el=(tag,attrs,parent=boardLayer)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));parent.appendChild(n);return n;};
 [[65,65,570],[160,160,380],[255,255,190]].forEach(([x,y,w])=>el("rect",{x,y,width:w,height:w,rx:2,class:"board-line"}));
 [[350,65,350,255],[635,350,445,350],[350,635,350,445],[65,350,255,350]].forEach(a=>el("line",{x1:a[0],y1:a[1],x2:a[2],y2:a[3],class:"board-line"}));
 el("circle",{cx:350,cy:350,r:57,class:"center-bowl"});
 // Captured pieces form three tidy concentric rings inside the central walnut bowl.
 const colors=pieceColors(),captured=[state.placed[0]-state.counts[0],state.placed[1]-state.counts[1]],spots=[];
 for(let ring=0;ring<3;ring++)for(let n=0;n<6;n++){const a=(Math.PI*2*n/6)-Math.PI/2;spots.push([350+Math.cos(a)*(ring+1)*15,350+Math.sin(a)*(ring+1)*15]);}
 let ci=0;for(let owner=0;owner<2;owner++)for(let n=0;n<captured[owner]&&ci<18;n++,ci++){const [x,y]=spots[ci];el("circle",{cx:x,cy:y,r:5.8,fill:colors[owner],stroke:"#17120c","stroke-width":1.7});}
 el("text",{x:350,y:355,class:"center-text"}).textContent="گردو";
 // Remaining pieces stay in each player's own side tray, within the board frame.
 const remaining=[9-state.placed[0],9-state.placed[1]];
 el("text",{x:15,y:185,class:"tray-label"}).textContent=state.names?.[0]||"بازیکن ۱";el("text",{x:685,y:185,class:"tray-label"}).textContent=state.names?.[1]||"بازیکن ۲";
 const me=gameMode==="bot"?0:roomRole;
 for(let p=0;p<2;p++){const x=p===0?15:685;for(let n=0;n<remaining[p];n++){const y=220+n*31;const token=el("circle",{cx:x,cy:y,r:10.5,fill:colors[p],stroke:"#17120c","stroke-width":2.8,class:"piece tray-piece"});token.addEventListener("pointerdown",e=>{if(state.phase==="placing"&&state.turn===me&&p===me){dragTrayOwner=p;e.preventDefault();}});}}
 const legal=new Set((state.legal_moves||[]).filter(m=>Array.isArray(m)).map(m=>m[1]));
 const captureTargets=new Set(state.capture_options||[]);
 for(let i=0;i<24;i++){
  const [x,y]=boardPoint(i),p=state.board[i];
  if(p!==null&&p!==undefined){
   el("circle",{cx:x,cy:y,r:24,fill:colors[p],class:"piece"});
   if(selected===i)el("circle",{cx:x,cy:y,r:30,fill:"none",stroke:"#fff","stroke-width":6});
  }else{
   let cls="point empty";if(selected===i)cls="point selected";else if(state.pending_capture&&captureTargets.has(i))cls="point capture-target";else if(selected!==null&&legal.has(i))cls="point destination";
   el("circle",{cx:x,cy:y,r:19,class:cls});
  }
  const hit=el("circle",{cx:x,cy:y,r:34,fill:"transparent",style:"cursor:pointer;touch-action:manipulation"});
  hit.addEventListener("pointerdown",()=>{if(state.phase==="moving"&&!state.pending_capture&&p===me){dragSource=i;}});
  hit.addEventListener("click",()=>{if(suppressBoardClick){suppressBoardClick=false;return;}pointClick(i);});
 }
 if(!svg.dataset.dragBound){
  svg.dataset.dragBound="1";
  svg.addEventListener("pointerup",e=>{
   if(dragSource===null&&dragTrayOwner===null)return;
   const source=dragSource,owner=dragTrayOwner;dragSource=null;dragTrayOwner=null;
   const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
   const local=pt.matrixTransform(boardLayer.getScreenCTM().inverse());
   let target=-1,best=Infinity;
   for(let k=0;k<24;k++){const [bx,by]=boardPoint(k),dist=Math.hypot(local.x-bx,local.y-by);if(dist<best){best=dist;target=k;}}
   if(best>48)return;
   suppressBoardClick=true;
   if(owner!==null&&state.phase==="placing"&&owner===(gameMode==="bot"?0:roomRole)&&state.board[target]===null){sendAction({type:"place",to:target});return;}
   if(source!==null&&state.phase==="moving"&&!state.pending_capture){
    if(source===target){selected=source;render();return;}
    if((state.legal_moves||[]).some(m=>m[0]===source&&m[1]===target)){selected=null;sendAction({type:"move",from:source,to:target});}
    else{selected=source;render();$("gameMessage").textContent="این حرکت مجاز نیست؛ یک خانه متصل را انتخاب کن.";}
   }
  });
  svg.addEventListener("pointercancel",()=>{dragSource=null;dragTrayOwner=null;});
 }
 const boardTheme=gameMode==="friend"&&sharedSettings?sharedSettings.board_theme:prefs.board_theme;$("boardWrap").className=`board-wrap theme-${boardTheme}`;
}
function setAvatar(id,url){const im=$(id);if(!url){im.removeAttribute("src");im.style.visibility="hidden";}else{im.src=url;im.style.visibility="visible";}}
function render(){if(!state)return;players=state.names||players;$("turnTitle").textContent="دو‌رگک";$("gameMessage").textContent=state.phase==="finished"?"بازی تمام شد":`نوبت ${state.names[state.turn]} است.`;
 $("name0").textContent=players[0]||"سبز";$("name1").textContent=players[1]||"آبی";$("greenCount").textContent=`روی تخته: ${state.counts[0]} · باقی: ${9-state.placed[0]}`;$("blueCount").textContent=`روی تخته: ${state.counts[1]} · باقی: ${9-state.placed[1]}`;setAvatar("avatar0",avatars[0]);setAvatar("avatar1",avatars[1]);drawBoard();
 if(state.phase==="finished")showResult();}
async function pointClick(i){if(!state||state.phase==="finished")return;if(gameMode==="friend"&&state.turn!==roomRole){$("gameMessage").textContent="هنوز نوبت تو نیست.";return;}const me=gameMode==="bot"?0:roomRole,p=state.board[i];
 if(state.pending_capture){if(p===1-me)await sendAction({type:"capture",at:i});else $("gameMessage").textContent="یک مهره از حریف انتخاب کن.";return;}
 if(state.phase==="placing"){if(p===null)await sendAction({type:"place",to:i});else $("gameMessage").textContent="این خانه پر است.";return;}
 if(selected===i){return;}if(selected===null){if(p===me){selected=i;render();$("gameMessage").textContent="خانه‌های سبز مقصدهای مجاز هستند؛ یکی را لمس کن یا مهره را به آنجا بکش.";}else $("gameMessage").textContent="اول مهره خودت را انتخاب کن.";}else{if(p===me){selected=i;render();return;}if(!(state.legal_moves||[]).some(m=>m[0]===selected&&m[1]===i)){$("gameMessage").textContent="این خانه به مهره متصل نیست؛ یکی از خانه‌های سبز را انتخاب کن.";return;}await sendAction({type:"move",from:selected,to:i});}}
async function sendAction(action){try{const path=gameMode==="bot"?`/api/game/bot/${gameId}/move`:`/api/rooms/${roomCode}/move`;const d=await api(path,"POST",action);state=d.state;selected=null;render();}catch(e){$("gameMessage").textContent=e.message;selected=null;render();}}
function showResult(){stopMusic();const w=state.winner,l=1-w;const names=state.names||players;const photos=avatars||["",""];$ ("resultTitle").textContent=`تبریک ${names[w]}!`;$("resultSubtitle").textContent=`${names[w]} برنده شد؛ ${names[l]} بازنده شد.`;$("winnerName").textContent=names[w];$("loserName").textContent=names[l];setAvatar("winnerAvatar",photos[w]);setAvatar("loserAvatar",photos[l]);$("creatorProfile").classList.toggle("hidden",!adminId);show("resultPanel");}
$("restartGame").onclick=async()=>{try{const path=gameMode==="bot"?`/api/game/bot/${gameId}/restart`:`/api/rooms/${roomCode}/restart`;const d=await api(path,"POST",{});state=d.state;selected=null;countdownDone=false;show("gamePanel");render();startCountdown();}catch(e){alert(e.message);}};
$("resultHome").onclick=()=>{stopPolling();stopMusic();state=null;show("home");};
$("shareBot").onclick=()=>{const url=settingsBotUrl();const share=`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent("بیا نه‌رگک هراتی را در Cactuc بازی کنیم 🌵")}`;if(tg?.openTelegramLink)tg.openTelegramLink(share);else window.open(share,"_blank");};
function settingsBotUrl(){return botUsername?`https://t.me/${botUsername}`:"https://t.me/"+(window.CACTUC_BOT_USERNAME||"your_bot");}
$("creatorProfile").onclick=()=>{
 const id=adminId||8545093827;
 const deepLink=`tg://user?id=${id}`;
 try{if(tg?.openLink){tg.openLink(deepLink);return;}if(tg?.openTelegramLink){tg.openTelegramLink(deepLink);return;}}catch(e){}
 location.href=deepLink;
};
function startMusic(){try{audioCtx=audioCtx||new(window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==="suspended")audioCtx.resume();musicOn=true;const play=()=>{if(!musicOn)return;const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.type="sine";osc.frequency.value=[220,277,330,277][Math.floor(Date.now()/900)%4];gain.gain.value=.018;osc.connect(gain);gain.connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+.25);};play();musicTimer=setInterval(play,900);}catch(e){$("gameMessage").textContent="پخش موسیقی در این مرورگر پشتیبانی نمی‌شود.";}}
function stopMusic(){musicOn=false;if(musicTimer)clearInterval(musicTimer);musicTimer=null;}
$("musicPlay").onclick=()=>startMusic();$("musicPause").onclick=()=>stopMusic();
boot();
