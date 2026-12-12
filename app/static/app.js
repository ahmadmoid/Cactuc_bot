const tg=window.Telegram?.WebApp;
if(tg){tg.ready();tg.expand();}
document.body.dataset.skin="violet";
const $=id=>document.getElementById(id),initData=tg?.initData||"";
const screens=["home","settings","friendPanel","gamePanel","guide","profileGate","resultPanel"];
const CREATOR_ID=8545093827;
const SESSION_KEY="cactuc_active_game_v1";
let profile=null,photoUrl="",isAdmin=false,adminId=0,botUsername="",gameId=null,roomCode=null,roomRole=0,gameMode="bot",state=null,selected=null,poller=null,roomReady=false;
let countdownActive=false,countdownDone=false,currentTrack=0,countdownToken=null;
let settingsReturnScreen="home",prefs={board_theme:"wood",piece_theme:"green_blue",music_enabled:true},sharedSettings=null,avatars=["",""],players=["سبز","آبی"],musicOn=false,audioCtx=null,musicTimer=null,pendingInvite=null,dragSource=null,dragTrayOwner=null,suppressBoardClick=false;
function show(id){screens.forEach(x=>$(x)?.classList.toggle("hidden",x!==id));}
function activeScreen(){return screens.find(x=>$(x)&&!$(x).classList.contains("hidden"))||"home";}
function saveSession(){try{if(gameMode==="bot"&&gameId)localStorage.setItem(SESSION_KEY,JSON.stringify({mode:"bot",gameId}));else if(gameMode==="friend"&&roomCode)localStorage.setItem(SESSION_KEY,JSON.stringify({mode:"friend",roomCode,roomRole}));}catch(e){}}
function refreshResumeButton(){try{$("resumeBtn").classList.toggle("hidden",!localStorage.getItem(SESSION_KEY));}catch(e){$("resumeBtn").classList.add("hidden");}}
function setMsg(t){$("homeMessage").textContent=t||"";}
async function api(path,method="GET",body=null){const r=await fetch(path,{method,headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData},body:body===null?undefined:JSON.stringify(body)});const d=await r.json().catch(()=>({detail:"پاسخ سرور قابل خواندن نیست."}));if(!r.ok)throw new Error(d.detail||"خطای ارتباط با سرور");return d;}
function applyPrefs(p){if(!p)return;prefs={...prefs,...p};$("boardTheme").value=prefs.board_theme;$("pieceTheme").value=prefs.piece_theme;$("musicToggle").checked=!!prefs.music_enabled;}
async function boot(){
 if(!initData){show("profileGate");$("profileError").textContent="مینی‌اپ را از داخل تلگرام باز کن تا پروفایل تو شناسایی شود.";$("profileSave").disabled=true;return;}
 try{const me=await api("/api/me");profile=me.profile;photoUrl=me.photo_url||"";isAdmin=!!me.admin;adminId=me.admin_id||CREATOR_ID;botUsername=me.bot_username||"";applyPrefs(me.preferences);
  const q=new URLSearchParams(location.search);pendingInvite=q.get("room")||new URLSearchParams(location.hash.slice(1)).get("room");
  if(!profile){show("profileGate");$("profileName").focus();return;}
  show("home");refreshResumeButton();if(pendingInvite)await joinRoom(pendingInvite);
 }catch(e){show("profileGate");$("profileError").textContent=e.message;}
}
$("profileSave").onclick=async()=>{const name=$("profileName").value.trim();if(!name||name.length>32){$("profileError").textContent="نام باید بین ۱ تا ۳۲ حرف باشد.";return;}try{const d=await api("/api/profile","POST",{display_name:name});profile=d.profile;$("profileError").textContent="پروفایل ساخته شد ❤️";show("home");refreshResumeButton();if(pendingInvite)await joinRoom(pendingInvite);}catch(e){$("profileError").textContent=e.message;}};
$("botBtn").onclick=async()=>{try{stopPolling();stopMusic();gameMode="bot";const d=await api("/api/game/bot/new","POST",{});gameId=d.game_id;state=d.state;gameMode="bot";roomCode=null;saveSession();refreshResumeButton();sharedSettings=null;avatars=[photoUrl,""];players=state.names;applyPrefs(d.preferences);selected=null;show("gamePanel");$("gameMode").textContent="نه‌رگک هراتی · تمرین با ربات";render();startCountdown();}catch(e){setMsg(e.message);}};
$("resumeBtn").onclick=async()=>{
 try{
  const raw=localStorage.getItem(SESSION_KEY);if(!raw){refreshResumeButton();return;}
  const saved=JSON.parse(raw);
  if(saved.mode==="bot"&&saved.gameId){gameMode="bot";gameId=saved.gameId;roomCode=null;const d=await api(`/api/game/bot/${encodeURIComponent(gameId)}`);state=d.state;applyPrefs(d.preferences);sharedSettings=null;avatars=[photoUrl,""];players=state.names||players;selected=null;show(state.phase==="finished"?"resultPanel":"gamePanel");render();if(state.phase==="finished")alert("بازی قبلی تمام شده است. نتیجه بازی را می‌توانی ببینی یا بازی تازه شروع کنی.");}
  else if(saved.mode==="friend"&&saved.roomCode){gameMode="friend";roomCode=saved.roomCode;const d=await api(`/api/rooms/${encodeURIComponent(roomCode)}`);roomRole=d.role;state=d.state;roomReady=!!d.ready;countdownToken=d.countdown_started_at?String(d.countdown_started_at):null;countdownDone=true;players=d.players||state.names;avatars=d.avatars||avatars;sharedSettings=d.settings||sharedSettings;selected=null;if(!d.ready){show("friendPanel");$("roomInfo").textContent="بازیکن دوم هنوز وارد اتاق نشده است.";}else{show(state.phase==="finished"?"resultPanel":"gamePanel");render();if(state.phase==="finished")alert("بازی قبلی تمام شده است.");}startPolling();}
  else{localStorage.removeItem(SESSION_KEY);refreshResumeButton();alert("بازی قبلی پیدا نشد؛ یک بازی تازه شروع کن.");}
 }catch(e){try{localStorage.removeItem(SESSION_KEY);}catch(_){}refreshResumeButton();alert("بازی قبلی در سرور پیدا نشد یا پایان یافته است. لطفاً بازی تازه شروع کن. "+e.message);}
};
$("friendBtn").onclick=()=>{show("friendPanel");$("roomInfo").textContent="";$("inviteActions").classList.add("hidden");};
$("rpsBtn").onclick=()=>{location.href="/static/rps/index.html";};
function openSettings(){settingsReturnScreen=activeScreen();if(gameMode==="friend"&&sharedSettings){$("boardTheme").value=sharedSettings.board_theme;$("pieceTheme").value=sharedSettings.piece_theme;}else{$("boardTheme").value=prefs.board_theme;$("pieceTheme").value=prefs.piece_theme;}if(gameMode==="friend"&&sharedSettings&&roomRole!==0){$("hostThemeNote").textContent="ظاهر تخته و مهره‌ها توسط میزبان انتخاب می‌شود؛ موسیقی فقط برای خودت است.";$("boardTheme").disabled=true;$("pieceTheme").disabled=true;}else{$("hostThemeNote").textContent=gameMode==="friend"?"انتخاب میزبان برای هر دو بازیکن یکسان نمایش داده می‌شود.":"این تنظیمات فقط برای خودت ذخیره می‌شود.";$("boardTheme").disabled=false;$("pieceTheme").disabled=false;}show("settings");}
$("settingsBtn").onclick=$("settingsBtn2").onclick=openSettings;
function closeSettings(){const target=settingsReturnScreen==="settings"?"home":settingsReturnScreen;if(state&&state.phase==="finished")show("resultPanel");else if(target==="friendPanel"&&gameMode==="friend"&&roomReady)show("gamePanel");else show(target);}
$("closeSettings").onclick=$("settingsCancel").onclick=closeSettings;
$("saveSettings").onclick=async()=>{try{const next={board_theme:$("boardTheme").value,piece_theme:$("pieceTheme").value,music_enabled:$("musicToggle").checked};
 if(gameMode==="friend"&&roomCode&&roomRole===0){const d=await api(`/api/rooms/${roomCode}/settings`,"POST",next);sharedSettings=d.settings;}
 await api("/api/preferences","POST",next);applyPrefs(next);if(next.music_enabled)startMusic();else stopMusic();if(state&&state.phase==="finished")show("resultPanel");else if(settingsReturnScreen==="friendPanel"&&gameMode==="friend"&&roomReady)show("gamePanel");else show(settingsReturnScreen==="settings"?"home":settingsReturnScreen);if(state)render();}catch(e){alert(e.message);}};
$("guideBtn").onclick=()=>show("guide");$("guideBack").onclick=$("guideClose").onclick=()=>show("home");$("friendBack").onclick=()=>{stopPolling();show("home");};
let inviteShareUrl="",inviteUrl="";
$("createRoom").onclick=async()=>{try{stopPolling();countdownDone=false;gameMode="friend";const d=await api("/api/rooms","POST",{});roomCode=d.code;roomRole=0;roomReady=false;state=d.state;saveSession();refreshResumeButton();sharedSettings=d.settings;players=state.names;avatars=[photoUrl,""];inviteUrl=d.invite_url;inviteShareUrl=d.share_url;$("roomInfo").innerHTML=`اتاق <b>${d.code}</b> ساخته شد.<br>لینک دعوت را برای دوستت بفرست. پس از ورود او، بازی خودکار آغاز می‌شود.`;$("inviteActions").classList.remove("hidden");startPolling();}catch(e){$("roomInfo").textContent=e.message;}};
$("copyInvite").onclick=async()=>{try{await navigator.clipboard.writeText(inviteUrl);$("roomInfo").textContent="لینک دعوت کپی شد؛ برای دوستت بفرست ❤️";}catch(e){$("roomInfo").textContent=inviteUrl;}};
$("shareInvite").onclick=()=>{if(tg?.openTelegramLink)tg.openTelegramLink(inviteShareUrl);else if(navigator.share)navigator.share({title:"دعوت به نه‌رگک Cactuc",text:"دوستت تو را به بازی دعوت کرده است 🌵",url:inviteUrl}).catch(()=>{});else window.open(inviteShareUrl,"_blank");};
async function joinRoom(code){try{stopPolling();countdownDone=false;const d=await api(`/api/rooms/${encodeURIComponent(code)}/join`,"POST",{});roomCode=code;roomRole=d.role;gameMode="friend";roomReady=!!d.ready;state=d.state;saveSession();refreshResumeButton();players=d.players||state.names;avatars=d.avatars||["",""];sharedSettings=d.settings||{board_theme:"wood",piece_theme:"green_blue"};selected=null;if(d.ready){show(state.phase==="finished"?"resultPanel":"gamePanel");$("gameMode").textContent="نه‌رگک هراتی · بازی با دوست";render();if(state.phase!=="finished")startCountdown(d.countdown_started_at);}else{show("friendPanel");$("roomInfo").textContent="به اتاق وارد شدی؛ منتظر بازیکن دوم هستیم…";}startPolling();}catch(e){show("home");setMsg(e.message);}}
function updatePresence(online){
 if(gameMode!=="friend")return;
 [0,1].forEach(i=>{const el=$("status"+i);if(!el)return;const ok=!!online[i];el.textContent=ok?"● آنلاین":"● آفلاین";el.classList.toggle("is-offline",!ok);});
}
async function startCountdown(serverStartAt=null){
 const token=serverStartAt?String(serverStartAt):String(Date.now());
 if(serverStartAt&&token===countdownToken)return;
 if(countdownActive||countdownDone||!$("countdownOverlay"))return;
 countdownToken=token;countdownActive=true;const overlay=$("countdownOverlay"),number=$("countdownNumber");
 const startMs=serverStartAt?serverStartAt*1000:Date.now();let elapsed=Math.max(0,Date.now()-startMs);
 if(elapsed>=2550){countdownActive=false;countdownDone=true;return;}
 overlay.classList.remove("hidden");
 // Start the selected track at the same moment as the shared countdown.
 startMusic();
 while(elapsed<2550){const step=Math.min(2,Math.floor(elapsed/850));number.textContent=["۱","۲","۳"][step];number.classList.remove("count-pop");void number.offsetWidth;number.classList.add("count-pop");const nextBoundary=(step+1)*850;await new Promise(resolve=>setTimeout(resolve,Math.max(80,nextBoundary-elapsed)));elapsed=Date.now()-startMs;}
 overlay.classList.add("hidden");countdownActive=false;countdownDone=true;
}
function startPolling(){stopPolling();poller=setInterval(async()=>{try{if(gameMode!=="friend"||!roomCode)return;const d=await api(`/api/rooms/${roomCode}`);state=d.state;roomRole=d.role;roomReady=!!d.ready;players=d.players||state.names;avatars=d.avatars||avatars;sharedSettings=d.settings||sharedSettings;if(d.ready){const screen=activeScreen();if(screen==="friendPanel"){show(state.phase==="finished"?"resultPanel":"gamePanel");render();}if(state.phase!=="finished"&&d.countdown_started_at&&String(d.countdown_started_at)!==countdownToken){countdownDone=false;startCountdown(d.countdown_started_at);}render();updatePresence(d.online||[true,true]);}else if(activeScreen()==="friendPanel"){$("roomInfo").textContent="اتاق ساخته شد؛ منتظر ورود دوستت هستیم…";updatePresence(d.online||[true,false]);}}catch(e){if($("gamePanel")&&!$("gamePanel").classList.contains("hidden"))$("gameMessage").textContent=e.message;}},1000);}
function stopPolling(){if(poller){clearInterval(poller);poller=null;}}
$("exitGame").onclick=()=>{stopPolling();stopMusic();show("home");refreshResumeButton();};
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
function render(){if(!state)return;players=state.names||players;[0,1].forEach(i=>{const status=$("status"+i);if(status)status.classList.toggle("hidden",gameMode!=="friend");});$("turnTitle").textContent="نه‌رگک هراتی";const localTurn=gameMode==="bot"?state.turn===0:state.turn===roomRole;
 const nextPlayer=gameMode==="bot"?"ربات کاکتوس":(players[state.turn]||"بازیکن دیگر");
 $("gameMessage").textContent=state.phase==="finished"?"بازی تمام شد":(localTurn?"نوبت تو است.":`نوبت ${nextPlayer} است.`);
 $("name0").textContent=players[0]||"سبز";$("name1").textContent=players[1]||"آبی";$("greenCount").innerHTML=`<span>روی تخته: ${state.counts[0]}</span><span>باقی: ${9-state.placed[0]}</span>`;$("blueCount").innerHTML=`<span>روی تخته: ${state.counts[1]}</span><span>باقی: ${9-state.placed[1]}</span>`;setAvatar("avatar0",avatars[0]);setAvatar("avatar1",avatars[1]);drawBoard();
 if(state.phase==="finished"&&activeScreen()!=="settings")showResult();}
async function pointClick(i){if(!state||state.phase==="finished")return;if(gameMode==="friend"&&state.turn!==roomRole){$("gameMessage").textContent="هنوز نوبت تو نیست.";return;}const me=gameMode==="bot"?0:roomRole,p=state.board[i];
 if(state.pending_capture){if(p===1-me)await sendAction({type:"capture",at:i});else $("gameMessage").textContent="یک مهره از حریف انتخاب کن.";return;}
 if(state.phase==="placing"){if(p===null)await sendAction({type:"place",to:i});else $("gameMessage").textContent="این خانه پر است.";return;}
 if(selected===i){return;}if(selected===null){if(p===me){selected=i;render();$("gameMessage").textContent="خانه‌های سبز مقصدهای مجاز هستند؛ یکی را لمس کن یا مهره را به آنجا بکش.";}else $("gameMessage").textContent="اول مهره خودت را انتخاب کن.";}else{if(p===me){selected=i;render();return;}if(!(state.legal_moves||[]).some(m=>m[0]===selected&&m[1]===i)){$("gameMessage").textContent="این خانه به مهره متصل نیست؛ یکی از خانه‌های سبز را انتخاب کن.";return;}await sendAction({type:"move",from:selected,to:i});}}
async function sendAction(action){try{const path=gameMode==="bot"?`/api/game/bot/${gameId}/move`:`/api/rooms/${roomCode}/move`;const d=await api(path,"POST",action);state=d.state;selected=null;render();}catch(e){$("gameMessage").textContent=e.message;selected=null;render();}}
function showResult(){stopMusic();const w=state.winner,l=1-w;const names=state.names||players;const photos=avatars||["",""];$("resultTitle").textContent=`تبریک ${names[w]}!`;$("resultSubtitle").textContent=`${names[w]} برنده شد؛ ${names[l]} بازنده شد.`;$("winnerName").textContent=names[w];$("loserName").textContent=names[l];setAvatar("winnerAvatar",photos[w]);setAvatar("loserAvatar",photos[l]);$("creatorProfile").classList.toggle("hidden",!adminId);show("resultPanel");}
$("restartGame").onclick=async()=>{try{const path=gameMode==="bot"?`/api/game/bot/${gameId}/restart`:`/api/rooms/${roomCode}/restart`;const d=await api(path,"POST",{});state=d.state;selected=null;saveSession();show("gamePanel");render();countdownDone=false;countdownToken=null;startCountdown(d.countdown_started_at||null);}catch(e){alert(e.message);}};
$("resultHome").onclick=()=>{stopPolling();stopMusic();show("home");refreshResumeButton();};
$("shareBot").onclick=()=>{const url=settingsBotUrl();const share=`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent("بیا نه‌رگک هراتی را در Cactuc بازی کنیم 🌵")}`;if(tg?.openTelegramLink)tg.openTelegramLink(share);else window.open(share,"_blank");};
function settingsBotUrl(){return botUsername?`https://t.me/${botUsername}`:"https://t.me/"+(window.CACTUC_BOT_USERNAME||"your_bot");}
$("creatorProfile").onclick=()=>{
 const id=CREATOR_ID;
 const creatorUsername=(window.CACTUC_CREATOR_USERNAME||"").replace(/^@/,"");
 if(creatorUsername&&tg?.openTelegramLink){tg.openTelegramLink(`https://t.me/${creatorUsername}`);return;}
 const deepLink=`tg://user?id=${id}`;
 try{const a=document.createElement("a");a.href=deepLink;a.style.display="none";document.body.appendChild(a);a.click();a.remove();}catch(e){}
 try{location.href=deepLink;}catch(e){alert("برای باز کردن پروفایل سازنده، یوزرنیم تلگرام سازنده لازم است.");}
};
const MUSIC_TRACKS=["/static/music/music1.mp3","/static/music/music2.mp3"];
function prepareMusic(){
 const audio=$("gameMusic");if(!audio)return null;
 if(!audio.getAttribute("src")||audio.dataset.track!==String(currentTrack)){
  audio.src=MUSIC_TRACKS[currentTrack];audio.dataset.track=String(currentTrack);audio.load();
 }
 audio.volume=0.72;return audio;
}
let musicUnlocked=false;
function unlockMusic(){
 if(musicUnlocked||!prefs.music_enabled)return;
 const audio=prepareMusic();if(!audio)return;
 const attempt=audio.play();
 if(attempt&&attempt.then)attempt.then(()=>{audio.pause();audio.currentTime=0;musicUnlocked=true;}).catch(()=>{});
}
// iOS/Telegram blocks background autoplay until a real touch. Prime the player
// on the first user gesture so the shared countdown can start the selected song.
document.addEventListener("pointerdown",unlockMusic,{once:true,capture:true});
function startMusic(){
 if(prefs&&prefs.music_enabled===false)return;
 const audio=prepareMusic();if(!audio)return;
 musicOn=true;const attempt=audio.play();if(attempt&&attempt.catch)attempt.catch(()=>{$("gameMessage").textContent="برای شروع آهنگ، دکمه ▶ را یک‌بار لمس کن؛ پخش خودکار در آیفون محدود است.";});
}
function stopMusic(){musicOn=false;const audio=$("gameMusic");if(audio)audio.pause();}
function nextMusic(){const audio=$("gameMusic");currentTrack=(currentTrack+1)%MUSIC_TRACKS.length;if(audio){audio.pause();audio.currentTime=0;audio.removeAttribute("src");audio.dataset.track="";}startMusic();}
$("musicPlay").onclick=()=>startMusic();$("musicPause").onclick=()=>stopMusic();$("musicNext").onclick=()=>nextMusic();
$("gameMusic").addEventListener("ended",()=>nextMusic());
$("gameMusic").addEventListener("error",()=>{$("gameMessage").textContent="فایل موسیقی پیدا نشد؛ music1.mp3 و music2.mp3 را در پوشه static/music بگذار.";});

boot();
