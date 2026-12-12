(() => {
"use strict";
const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand();}
const $=id=>document.getElementById(id),initData=tg?.initData||"";
const screens=["home","settings","lobby","game","result","final"];
const sentences=[
"زندگی مانند یک سفر طولانی است که هر قدم آن تجربه تازه ای به ما می آموزد",
"در میان دشواری ها امید مانند چراغی روشن راه انسان را نشان می دهد",
"برای رسیدن به موفقیت باید صبور بود و هر روز قدمی به جلو برداشت",
"دوستان واقعی در روزهای سخت شناخته می شوند نه در روزهای خوش و آسان",
"هر صبح فرصتی تازه است تا اشتباهات گذشته را جبران کنیم و بهتر شویم",
"آرامش واقعی زمانی به دست می آید که انسان با خودش و دیگران صادق باشد",
"در دل کوهستان های بلند هرات مردی با امید و اراده به سوی آینده قدم برمی داشت",
"دانایی زمانی ارزشمند است که در رفتار و کردار انسان دیده شود",
"کسی که برای رسیدن به هدف تلاش می کند از شکست های کوچک نمی ترسد",
"بهترین خاطره ها از لحظه هایی ساخته می شوند که در کنار دوستان هستیم",
"یک قلب مهربان می تواند حتی در تاریک ترین روزها امید را زنده نگه دارد",
"با تلاش پیوسته می توان از دشوارترین مسیرها نیز عبور کرد",
"امید مانند ستاره ای روشن در آسمان تاریک مسیر فردا را نشان می دهد",
"هر انسان با اراده قوی می تواند آینده خودش را بهتر از گذشته بسازد"
];
let profile=null,roomCode=null,inviteUrl="",isHost=false,mode="solo",phase="idle",sentence="",typed="",startAt=0,deadline=0,remaining=20,timerId=null,pollId=null;
let paused=false,round=1,soloResults=[],lastStats={},serverState=null,advanceTimer=null,countTimer=null,settingsReturn="home";
const TYPE_SESSION_KEY="cactuc_typing_room_v2";
function saveTypeSession(){try{if(roomCode)localStorage.setItem(TYPE_SESSION_KEY,roomCode);}catch(e){}}
function clearTypeSession(){try{localStorage.removeItem(TYPE_SESSION_KEY);}catch(e){}}
const fa=n=>String(n).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[+d]);
const norm=s=>String(s||"").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/\u0640/g,"").replace(/\s+/g," ").trim();
function show(id){screens.forEach(x=>$(x).hidden=x!==id);}
function msg(t){$("message").textContent=t||"";}
async function api(path,method="GET",body=null){const r=await fetch(path,{method,headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData},body:body===null?undefined:JSON.stringify(body)});const d=await r.json().catch(()=>({detail:"پاسخ سرور قابل خواندن نیست"}));if(!r.ok)throw new Error(d.detail||"خطای ارتباط با سرور");return d;}
function name(){return profile?.display_name||tg?.initDataUnsafe?.user?.first_name||"بازیکن مهمان";}
function randomSentence(){let pool=sentences.filter(s=>s!==sentence);return pool[Math.floor(Math.random()*pool.length)]||sentences[0];}
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function statsFor(value,elapsed){const target=norm(sentence),input=norm(value).slice(0,target.length);let correct=0;for(let i=0;i<input.length;i++)if(input[i]===target[i])correct++;const words=input?input.split(" ").filter(Boolean).length:0,accuracy=input.length?Math.round(correct/input.length*100):100,wpm=Math.round((words/Math.max(elapsed,1))*60),progress=Math.min(100,Math.round(correct/Math.max(target.length,1)*100));return {wpm,words,chars:correct,accuracy,progress,score:correct};}
function paintStats(s){$("wpm").textContent=fa(s.wpm);$("accuracy").textContent=fa(s.accuracy)+"٪";$("progress").textContent=fa(s.progress)+"٪";}
function clockText(sec){return `${fa(String(Math.floor(sec/60)).padStart(2,"0"))}:${fa(String(sec%60).padStart(2,"0"))}`;}
function countdownThenStart(text,serverStart=null){clearInterval(timerId);clearInterval(countTimer);sentence=text||randomSentence();typed="";paused=false;phase="countdown";$("raceText").textContent=sentence;$("typingInput").value="";$("typingInput").disabled=true;$("readyText").textContent="آماده‌یی؟";$("roundLabel").textContent=`مرحله ${fa(round)} از ۶`;$("timer").textContent="۰۰:۲۰";$("countdown").hidden=false;let n=6;$("countdownNumber").textContent=fa(n);show("game");countTimer=setInterval(()=>{n--;if(n>0){$("countdownNumber").textContent=fa(n);}else{clearInterval(countTimer);$("countdown").hidden=true;phase="playing";startAt=serverStart?serverStart*1000:Date.now();deadline=serverStart?(serverStart*1000+20000):Date.now()+20000;$("typingInput").disabled=false;$("typingInput").focus();$("readyText").textContent="شروع شد";timerId=setInterval(updateClock,100);updateClock();}},1000);}
function updateClock(){if(phase!=="playing"||paused)return;const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));remaining=left;$("timer").textContent=clockText(left);if(left<=0)finishRound();}
function scheduleNextRound(){
 clearTimeout(advanceTimer);
 let n=5;
 const notice=$("nextRoundNotice");
 if(notice){notice.hidden=false;notice.textContent=`مرحله بعدی ... ${fa(n)}`;}
 const tick=()=>{
  n--;
  if(n>0){if(notice)notice.textContent=`مرحله بعدی ... ${fa(n)}`;advanceTimer=setTimeout(tick,1000);return;}
  if(notice)notice.hidden=true;
  if(mode==="solo")nextRound();
  else if(isHost)startNextServerRound();
 };
 advanceTimer=setTimeout(tick,1000);
}
function displayRoundResult(s,rows){
 $("finalWpm").textContent=fa(s.wpm||0);
 $("finalWords").textContent=fa(s.words||0);
 $("finalChars").textContent=fa(s.chars||0);
 $("resultHeading").textContent=`نتیجه مرحله ${fa(round)}`;
 $("resultSubtitle").textContent=`سرعت ${fa(s.wpm||0)} کلمه در دقیقه · ${fa(s.accuracy??100)}٪ دقت`;
 $("finalResults").innerHTML=rows||"";
 if($("againBtn"))$("againBtn").hidden=true;
 if($("homeBtn"))$("homeBtn").hidden=true;
 if($("nextRoundNotice"))$("nextRoundNotice").hidden=true;
 show("result");
}
function podiumHTML(players){const medals=["👑","🥈","🥉"];return (players||[]).slice(0,3).map((p,i)=>`<div class="podium-item"><span class="podium-medal">${medals[i]}</span><div><strong>${escapeHtml(p.name||"بازیکن")}</strong><small>${fa(p.total_score??p.score??0)} امتیاز · ${fa(p.total_wpm??p.wpm??0)} کلمه در دقیقه میانگین</small></div></div>`).join("")||"نتیجه‌ای ثبت نشده است.";}
function launchFinalCelebration(){
 let layer=$("confettiLayer");
 if(!layer){layer=document.createElement("div");layer.id="confettiLayer";layer.className="confetti-layer";document.body.appendChild(layer);}
 layer.innerHTML="";
 const pieces=["🎉","🎊","🌵","✨","⭐","💫","🎉","🪅"];
 for(let i=0;i<54;i++){
  const bit=document.createElement("span");
  bit.className="confetti-piece";
  bit.textContent=pieces[i%pieces.length];
  bit.style.setProperty("--x",`${Math.random()*100}%`);
  bit.style.setProperty("--delay",`${Math.random()*1.8}s`);
  bit.style.setProperty("--duration",`${3.2+Math.random()*2.5}s`);
  bit.style.setProperty("--drift",`${-90+Math.random()*180}px`);
  bit.style.setProperty("--spin",`${Math.random()*900-450}deg`);
  layer.appendChild(bit);
 }
 layer.classList.remove("confetti-active");
 void layer.offsetWidth;
 layer.classList.add("confetti-active");
 clearTimeout(window.__cactucConfettiTimer);
 window.__cactucConfettiTimer=setTimeout(()=>{layer.classList.remove("confetti-active");layer.innerHTML="";},6500);
}
function showFinal(players){clearTimeout(advanceTimer);$("podium").innerHTML=podiumHTML(players);$("finalLeaderboard").innerHTML=renderPlayers(players,true);show("final");launchFinalCelebration();}
function finishRound(){if(phase!=="playing")return;phase="finished";clearInterval(timerId);$("typingInput").disabled=true;const elapsed=Math.max(1,(Date.now()-startAt)/1000),s=statsFor(typed,elapsed);lastStats=s;soloResults.push(s);
 if(mode==="solo"){displayRoundResult(s,`<div class="player-row"><div class="avatar">🌵</div><div><div class="player-name">${escapeHtml(name())}</div><div class="player-meta">${fa(s.chars)} حرف درست · ${fa(s.words)} کلمه تایپ‌شده</div></div><div class="player-metric">${fa(s.wpm)} WPM</div></div>`);if(round>=6){advanceTimer=setTimeout(()=>{const total={name:name(),total_score:soloResults.reduce((a,x)=>a+x.score,0),total_wpm:Math.round(soloResults.reduce((a,x)=>a+x.wpm,0)/Math.max(1,soloResults.length)),total_words:soloResults.reduce((a,x)=>a+x.words,0),total_chars:soloResults.reduce((a,x)=>a+x.chars,0)};showFinal([total]);},1800);}else{scheduleNextRound();}}
 else{sendProgress(true).then(d=>{if(d?.state){serverState=d.state;updateLeaderboard();if(serverState.phase==="finished")showMultiRoundResult();if(serverState.phase==="tournament_finished")showFinal(serverState.final_results||[]);}}).catch(()=>{});}
}
function renderPlayers(players,final=false){const medals=["👑","🥈","🥉"];return (players||[]).map((p,i)=>`<div class="player-row"><div class="avatar">${p.photo_url?`<img src="${escapeHtml(p.photo_url)}" alt="">`:medals[i]||"🌵"}</div><div><div class="player-name">${final?(medals[i]||"🏅")+" ":""}${escapeHtml(p.name||"بازیکن")}${p.is_me?" · شما":""}</div><div class="player-meta">${final?`${fa(p.total_words??0)} کلمه · ${fa(p.total_chars??0)} حرف درست`:`پیشرفت ${fa(p.progress||0)}٪ · دقت ${fa(p.accuracy??100)}٪`}</div></div><div class="player-metric">${fa(p.total_wpm??p.wpm??0)} WPM<br>${final?fa(p.total_score??0)+" امتیاز":""}</div></div>`).join("")||'<div class="player-meta">هنوز بازیکنی وارد نشده است.</div>';}
function updateLeaderboard(){if(serverState?.players)$("raceResults").innerHTML=renderPlayers(serverState.players);}
function showMultiRoundResult(){
 const mine=(serverState?.players||[]).find(p=>p.is_me)||{};
 const rows=renderPlayers(serverState?.players);
 displayRoundResult({wpm:mine.wpm||lastStats.wpm,words:mine.round_words??lastStats.words,chars:mine.round_chars??lastStats.chars,accuracy:mine.accuracy??lastStats.accuracy},rows);
 if(isHost)scheduleNextRound();
}
$("typingInput").addEventListener("input",()=>{if(phase!=="playing"||paused)return;typed=$("typingInput").value;const elapsed=Math.max(1,(Date.now()-startAt)/1000),s=statsFor(typed,elapsed);lastStats=s;paintStats(s);if(mode==="multi")sendProgress(false).then(d=>{if(d?.state){serverState=d.state;updateLeaderboard();}}).catch(()=>{});});
function nextRound(){if(mode==="solo"){if(round>=6){showFinal([{name:name(),total_score:soloResults.reduce((a,x)=>a+x.score,0),total_wpm:Math.round(soloResults.reduce((a,x)=>a+x.wpm,0)/Math.max(1,soloResults.length)),total_words:soloResults.reduce((a,x)=>a+x.words,0),total_chars:soloResults.reduce((a,x)=>a+x.chars,0)}]);return;}round++;countdownThenStart(randomSentence());}else startNextServerRound();}
$("soloBtn").onclick=()=>{cleanup();mode="solo";round=1;soloResults=[];countdownThenStart(randomSentence());};
$("friendsBtn").onclick=()=>{if(!initData){msg("برای بازی با دوستان، مینی‌اپ را از داخل تلگرام باز کن.");return;}createRoom();};
$("settingsBtn").onclick=()=>{settingsReturn="home";show("settings");};
$("settingsBack").onclick=()=>show(settingsReturn);
$("fontSize").onchange=()=>{document.body.classList.remove("font-small","font-large");if($("fontSize").value!=="medium")document.body.classList.add("font-"+$("fontSize").value);};
$("motionToggle").onchange=()=>document.body.classList.toggle("compact-motion",!$("motionToggle").checked);
if($("againBtn"))$("againBtn").hidden=true;
$("finalHome").onclick=()=>{cleanup();clearTypeSession();show("home");};if($("homeBtn"))$("homeBtn").hidden=true;
$("pauseBtn").onclick=()=>{if(phase!=="playing"||paused)return;paused=true;clearInterval(timerId);$("typingInput").disabled=true;$("readyText").textContent="متوقف";};
$("playBtn").onclick=()=>{if(phase!=="playing"||!paused)return;paused=false;deadline=Date.now()+remaining*1000;$("typingInput").disabled=false;$("typingInput").focus();$("readyText").textContent="ادامه";timerId=setInterval(updateClock,100);};
$("nextBtn").onclick=()=>{if(phase==="playing")finishRound();else if(phase==="finished")nextRound();};
function cleanup(){clearInterval(timerId);clearInterval(pollId);clearInterval(countTimer);clearTimeout(advanceTimer);phase="idle";}
async function createRoom(){try{cleanup();const d=await api("/api/type/rooms","POST",{});serverState=d.state;roomCode=serverState.code;saveTypeSession();inviteUrl=serverState.invite_url||"";isHost=true;mode="multi";$("roomCode").textContent=roomCode;$("players").innerHTML=renderPlayers(serverState.players);$("playerCount").textContent=fa(serverState.players.length)+" از ۱۰";$("startBtn").hidden=false;$("lobbyHint").textContent="دوستانت را دعوت کن؛ ظرفیت اتاق ۱۰ بازیکن است.";show("lobby");pollRoom();}catch(e){msg(e.message);}}
$("inviteBtn").onclick=async()=>{if(!inviteUrl){$("inviteStatus").textContent="لینک دعوت در تنظیمات ربات موجود نیست.";return;}const share=`https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent("بیا در Cactuc مسابقه تایپ سریع بدهیم ⌨️")}`;if(tg?.openTelegramLink)tg.openTelegramLink(share);else if(navigator.share)navigator.share({title:"Cactuc تایپ سریع",url:inviteUrl}).catch(()=>{});else{try{await navigator.clipboard.writeText(inviteUrl);$("inviteStatus").textContent="لینک کپی شد؛ برای دوستت بفرست.";}catch(e){$("inviteStatus").textContent=inviteUrl;}}};
$("lobbyBack").onclick=()=>{cleanup();show("home");};
async function startServer(){try{const d=await api(`/api/type/rooms/${encodeURIComponent(roomCode)}/start`,"POST",{});serverState=d.state;round=serverState.round_number||1;countdownThenStart(serverState.sentence,serverState.started_at);pollRoom();}catch(e){$("lobbyHint").textContent=e.message;}}
$("startBtn").onclick=startServer;
async function joinRoom(code){try{mode="multi";const d=await api(`/api/type/rooms/${encodeURIComponent(code)}/join`,"POST",{});serverState=d.state;roomCode=code;saveTypeSession();isHost=String(serverState.host)===String(tg?.initDataUnsafe?.user?.id);if(serverState.phase==="playing"){round=serverState.round_number||1;countdownThenStart(serverState.sentence,serverState.started_at);}else if(serverState.phase==="tournament_finished"){showFinal(serverState.final_results||[]);}else{$("roomCode").textContent=code;$("players").innerHTML=renderPlayers(serverState.players);$("playerCount").textContent=fa(serverState.players.length)+" از ۱۰";$("startBtn").hidden=!isHost;show("lobby");pollRoom();}}catch(e){show("home");msg(e.message);}}
async function pollRoom(){clearInterval(pollId);pollId=setInterval(async()=>{try{const d=await api(`/api/type/rooms/${encodeURIComponent(roomCode)}`);serverState=d.state;if(serverState.phase==="waiting"){$("players").innerHTML=renderPlayers(serverState.players);$("playerCount").textContent=fa(serverState.players.length)+" از ۱۰";$("startBtn").hidden=!isHost;return;}if(serverState.phase==="playing"&&phase!=="playing"&&phase!=="countdown"){round=serverState.round_number||round;countdownThenStart(serverState.sentence,serverState.started_at);}if(serverState.phase==="finished"&&$("game")&&!$("game").hidden){phase="finished";clearInterval(timerId);$("typingInput").disabled=true;if($("result").hidden)showMultiRoundResult();}if(serverState.phase==="tournament_finished"){clearInterval(pollId);showFinal(serverState.final_results||[]);}updateLeaderboard();}catch(e){clearInterval(pollId);$("lobbyHint").textContent=e.message;}},700);}
let progressBusy=false;
async function sendProgress(finished){if(progressBusy||!roomCode||!initData)return null;progressBusy=true;try{return await api(`/api/type/rooms/${encodeURIComponent(roomCode)}/progress`,"POST",{typed,finished:!!finished});}finally{progressBusy=false;}}
async function startNextServerRound(){try{if(!isHost)return;const d=await api(`/api/type/rooms/${encodeURIComponent(roomCode)}/next`,"POST",{});serverState=d.state;if(serverState.phase==="tournament_finished"){showFinal(serverState.final_results||[]);return;}round=serverState.round_number||round+1;countdownThenStart(serverState.sentence,serverState.started_at);}catch(e){$("finalResults").insertAdjacentHTML("beforeend",`<p class="message">${escapeHtml(e.message)}</p>`);}}
async function boot(){const queryRoom=new URLSearchParams(location.search).get("room");let savedRoom="";try{savedRoom=localStorage.getItem(TYPE_SESSION_KEY)||"";}catch(e){}const room=queryRoom||savedRoom;if(!initData){if(room)msg("برای ورود به اتاق، مینی‌اپ را از داخل تلگرام باز کن.");return;}try{const me=await api("/api/me");profile=me.profile;if(room)await joinRoom(room);}catch(e){msg(e.message);if(queryRoom){/* Keep the invite code so the player can retry after a temporary error. */}}}
boot();
})();
