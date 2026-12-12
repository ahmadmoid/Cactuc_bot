(() => {
"use strict";
const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand();}
const $=id=>document.getElementById(id),initData=tg?.initData||"";
const screens=["home","lobby","game","result"];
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
"با تلاش پیوسته می توان از دشوارترین مسیرها نیز عبور کرد"
];
let profile=null,photoUrl="",botUsername="",roomCode=null,inviteUrl="",isHost=false;
let mode="solo",phase="idle",sentence="",typed="",startAt=0,deadline=0,remaining=20,timerId=null,pollId=null,progressId=null;
let paused=false,round=1,soloResults=[],lastStats={wpm:0,accuracy:100,score:0,progress:0},serverState=null;
const fa=n=>String(n).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[+d]);
const norm=s=>String(s||"").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/\s+/g," ").trim();
function show(id){screens.forEach(x=>$(x).hidden=x!==id);}
function msg(t){$("message").textContent=t||"";}
async function api(path,method="GET",body=null){const r=await fetch(path,{method,headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData},body:body===null?undefined:JSON.stringify(body)});const d=await r.json().catch(()=>({detail:"پاسخ سرور قابل خواندن نیست"}));if(!r.ok)throw new Error(d.detail||"خطای ارتباط با سرور");return d;}
function getUserName(){const u=tg?.initDataUnsafe?.user;return profile?.display_name||u?.first_name||"بازیکن مهمان";}
function randomSentence(){let pool=sentences.filter(s=>s!==sentence);return pool[Math.floor(Math.random()*pool.length)]||sentences[0];}
function getStats(value,elapsed){const target=norm(sentence),input=norm(value).slice(0,target.length);let correct=0;for(let i=0;i<input.length;i++)if(input[i]===target[i])correct++;const accuracy=input.length?Math.round(correct/input.length*100):100;const wpm=Math.round((correct/5)/Math.max(elapsed,1)*60);const progress=Math.min(100,Math.round(correct/Math.max(target.length,1)*100));return {wpm,accuracy,progress,score:Math.round(correct*accuracy/100)};}
function paintStats(s){$("wpm").textContent=fa(s.wpm);$("accuracy").textContent=fa(s.accuracy)+"٪";$("progress").textContent=fa(s.progress)+"٪";}
function updateClock(){if(phase!=="playing"||paused)return;const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));remaining=left;$("timer").textContent=`${fa(String(Math.floor(left/60)).padStart(2,"0"))}:${fa(String(left%60).padStart(2,"0"))}`;if(left<=0)finishRound();}
function beginRound(text,serverDeadline=null){clearInterval(timerId);clearInterval(progressId);sentence=text||randomSentence();typed="";paused=false;phase="countdown";$("raceText").textContent=sentence;$("typingInput").value="";$("typingInput").disabled=true;$("readyText").textContent="آماده‌یی؟";$("roundLabel").textContent="مرحله "+fa(round);$("countdown").hidden=false;let n=3;$("countdownNumber").textContent=fa(n);let count=setInterval(()=>{n--;if(n>0){$("countdownNumber").textContent=fa(n);}else{clearInterval(count);$("countdown").hidden=true;phase="playing";startAt=Date.now();deadline=serverDeadline?serverDeadline*1000:Date.now()+20000;$("typingInput").disabled=false;$("typingInput").focus();$("readyText").textContent="شروع شد";timerId=setInterval(updateClock,100);updateClock();}},1000);show("game");}
function finishRound(){if(phase!=="playing")return;phase="finished";clearInterval(timerId);clearInterval(progressId);$("typingInput").disabled=true;const elapsed=Math.max(1,(Date.now()-startAt)/1000),s=getStats(typed,elapsed);lastStats=s;soloResults.push(s);$("finalWpm").textContent=fa(s.wpm);$("finalAccuracy").textContent=fa(s.accuracy)+"٪";$("finalScore").textContent=fa(s.score);$("finalResults").innerHTML=`<div class="list-heading"><span>${escapeHtml(getUserName())}</span><span>نتیجه مرحله ${fa(round)}</span></div><div class="player-row"><div class="avatar">🌵</div><div><div class="player-name">امتیاز ثبت شده</div><div class="player-meta">تعداد حروف درست: ${fa(Math.round(s.progress/100*norm(sentence).length))}</div></div><div class="player-metric">${fa(s.wpm)} WPM</div></div>`;show("result");if(mode==="multi")sendProgress(true).catch(()=>{});}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
$("typingInput").addEventListener("input",()=>{if(phase!=="playing"||paused)return;typed=$("typingInput").value;const elapsed=Math.max(1,(Date.now()-startAt)/1000),s=getStats(typed,elapsed);lastStats=s;paintStats(s);if(mode==="multi")sendProgress(false).catch(()=>{});if(norm(typed)===norm(sentence))finishRound();});
$("soloBtn").onclick=()=>{mode="solo";round=1;soloResults=[];beginRound(randomSentence());};
$("againBtn").onclick=()=>{round++;if(mode==="solo")beginRound(randomSentence());else startNextServerRound();};
$("homeBtn").onclick=()=>{cleanup();show("home");};
$("pauseBtn").onclick=()=>{if(phase!=="playing"||paused)return;paused=true;clearInterval(timerId);$("typingInput").disabled=true;$("readyText").textContent="متوقف";};
$("playBtn").onclick=()=>{if(phase!=="playing"||!paused)return;paused=false;deadline=Date.now()+remaining*1000;$("typingInput").disabled=false;$("typingInput").focus();$("readyText").textContent="ادامه";timerId=setInterval(updateClock,100);};
$("nextBtn").onclick=()=>{if(mode==="solo"){if(phase==="playing")finishRound();else{round++;beginRound(randomSentence());}}else if(phase==="playing")finishRound();else startNextServerRound();};
function cleanup(){clearInterval(timerId);clearInterval(pollId);clearInterval(progressId);phase="idle";}
function renderPlayers(players){const html=(players||[]).map((p,i)=>`<div class="player-row"><div class="avatar">${p.photo_url?`<img src="${escapeHtml(p.photo_url)}" alt="">`:"🌵"}</div><div><div class="player-name">${escapeHtml(p.name||"بازیکن")}${p.is_me?" · شما":""}</div><div class="player-meta">پیشرفت ${fa(p.progress||0)}٪ · دقت ${fa(p.accuracy??100)}٪</div></div><div class="player-metric">${fa(p.wpm||0)} WPM</div></div>`).join("");return html||'<div class="player-meta">هنوز بازیکنی وارد نشده است.</div>';}
async function createRoom(){try{if(!initData)throw new Error("برای مسابقه آنلاین، مینی‌اپ را از داخل تلگرام باز کن.");const d=await api("/api/type/rooms","POST",{});serverState=d.state;roomCode=serverState.code;inviteUrl=serverState.invite_url||"";isHost=true;mode="multi";$("roomCode").textContent=roomCode;$("players").innerHTML=renderPlayers(serverState.players);$("playerCount").textContent=fa(serverState.players.length)+" از ۱۰";$("startBtn").hidden=false;$("lobbyHint").textContent="دوستت را دعوت کن؛ برای شروع حداقل دو بازیکن لازم است.";show("lobby");pollRoom();}catch(e){msg(e.message);}}
$("createRoom").onclick=createRoom;
$("inviteBtn").onclick=async()=>{if(!inviteUrl){$("inviteStatus").textContent="لینک دعوت در تنظیمات ربات موجود نیست.";return;}const share=`https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent("بیا در Cactuc مسابقه تایپ سریع بدهیم ⌨️")}`;if(tg?.openTelegramLink)tg.openTelegramLink(share);else if(navigator.share)navigator.share({title:"Cactuc تایپ سریع",url:inviteUrl}).catch(()=>{});else{try{await navigator.clipboard.writeText(inviteUrl);$("inviteStatus").textContent="لینک کپی شد؛ برای دوستت بفرست.";}catch(e){$("inviteStatus").textContent=inviteUrl;}}};
$("lobbyBack").onclick=()=>{cleanup();show("home");};
async function startServer(){try{const d=await api(`/api/type/rooms/${encodeURIComponent(roomCode)}/start`,"POST",{});serverState=d.state;round=1;beginRound(serverState.sentence,serverState.deadline);pollRoom();}catch(e){$("lobbyHint").textContent=e.message;}}
$("startBtn").onclick=startServer;
async function joinRoom(code){try{if(!initData)throw new Error("برای ورود به اتاق، مینی‌اپ را از داخل تلگرام باز کن.");mode="multi";const d=await api(`/api/type/rooms/${encodeURIComponent(code)}/join`,"POST",{});serverState=d.state;roomCode=code;isHost=String(serverState.host)===String(tg?.initDataUnsafe?.user?.id);if(serverState.phase==="playing"){beginRound(serverState.sentence,serverState.deadline);}else{ $("roomCode").textContent=code;$("players").innerHTML=renderPlayers(serverState.players);$("playerCount").textContent=fa(serverState.players.length)+" از ۱۰";$("startBtn").hidden=!isHost;show("lobby");pollRoom();}}catch(e){show("home");msg(e.message);}}
async function pollRoom(){clearInterval(pollId);pollId=setInterval(async()=>{try{const d=await api(`/api/type/rooms/${encodeURIComponent(roomCode)}`);serverState=d.state;if(serverState.phase==="waiting"){$("players").innerHTML=renderPlayers(serverState.players);$("playerCount").textContent=fa(serverState.players.length)+" از ۱۰";$("startBtn").hidden=!isHost;return;}if(serverState.phase==="playing"&&phase!=="playing")beginRound(serverState.sentence,serverState.deadline);if(serverState.phase==="finished"&&phase!=="finished")finishRound();$("raceResults").innerHTML=renderPlayers(serverState.players);}catch(e){$("lobbyHint").textContent=e.message;clearInterval(pollId);}},1000);}
let progressBusy=false;
async function sendProgress(final){if(progressBusy||!roomCode||!initData)return;progressBusy=true;try{const d=await api(`/api/type/rooms/${encodeURIComponent(roomCode)}/progress`,"POST",{typed,finished:!!final});serverState=d.state;if($("raceResults"))$("raceResults").innerHTML=renderPlayers(serverState.players);}finally{progressBusy=false;}}
async function startNextServerRound(){
 try{
  if(mode==="multi"&&roomCode){
   const d=await api(`/api/type/rooms/${encodeURIComponent(roomCode)}/next`,"POST",{});
   serverState=d.state;round++;beginRound(serverState.sentence,serverState.deadline);pollRoom();
  }else{round++;beginRound(randomSentence());}
 }catch(e){$("finalResults").insertAdjacentHTML("beforeend",`<p class="message">${escapeHtml(e.message)}</p>`);}
}
async function boot(){if(!initData){const q=new URLSearchParams(location.search);const room=q.get("room");if(room){msg("برای ورود به اتاق دعوت‌شده، صفحه را از داخل تلگرام باز کن.");}return;}try{const me=await api("/api/me");profile=me.profile;photoUrl=me.photo_url||"";botUsername=me.bot_username||"";const room=new URLSearchParams(location.search).get("room");if(room)await joinRoom(room);}catch(e){msg(e.message);}}
boot();
})();
