(()=>{'use strict';
const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand();}
const $=id=>document.getElementById(id),initData=tg?.initData||'';
const labels={rock:['سنگ','✊'],paper:['کاغذ','✋'],scissors:['قیچی','✌️']};
let code=null,inviteUrl='',state=null,pollTimer=null,clockTimer=null,selected=null,seconds=15,busy=false;
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2300)}
async function api(path,method='GET',body=null){const r=await fetch(path,{method,headers:{'Content-Type':'application/json','X-Telegram-Init-Data':initData},body:body===null?undefined:JSON.stringify(body)});const d=await r.json().catch(()=>({detail:'پاسخ سرور قابل خواندن نیست.'}));if(!r.ok)throw new Error(d.detail||'خطای ارتباط با سرور');return d}
function showGame(){ $('lobby').classList.add('hidden');$('game').classList.remove('hidden');$('rankPanel').classList.remove('hidden');}
function showLobby(msg){$('lobby').classList.remove('hidden');$('game').classList.add('hidden');$('rankPanel').classList.add('hidden');if(msg)$('lobbyMsg').textContent=msg;}
function myPlayer(){return state?.players?.find(p=>p.name===state.my_name)||null}
function render(){
 if(!state)return;inviteUrl=state.invite_url||inviteUrl;showGame();$('roomCode').textContent=state.code;$('playerCount').textContent=`${state.players.length} / 10 بازیکن`;
 $('players').innerHTML=state.players.map((p,i)=>`<div class="player"><div class="avatar">${p.avatar?'🧑':'🎮'}</div><b>${esc(p.name)}${state.host&&i===0?' 👑':''}</b><small>${p.submitted?'● انتخاب شد':'● منتظر انتخاب'}</small><small>${p.score} امتیاز</small></div>`).join('');
 const sorted=[...state.players].sort((a,b)=>b.score-a.score);$('rankList').innerHTML=sorted.map((p,i)=>`<div class="rank-row"><span>${['🥇','🥈','🥉','🏅'][Math.min(i,3)]}</span><b>${esc(p.name)}</b><small>${p.score} امتیاز</small></div>`).join('');
 $('roundLabel').textContent=state.round?`دور ${state.round}`:'آماده شروع';$('phaseLabel').textContent=state.phase==='waiting'?'اتاق انتظار':state.phase==='choosing'?'انتخاب هم‌زمان':'نتیجه دور';
 $('startBtn').classList.toggle('hidden',!(state.host&&state.phase==='waiting'&&state.players.length>=2));
 $('choices').classList.toggle('hidden',state.phase!=='choosing');$('lockBtn').classList.toggle('hidden',state.phase!=='choosing');
 $('nextBtn').classList.toggle('hidden',!(state.host&&state.phase==='result'));
 $('resultCard').classList.toggle('hidden',state.phase!=='result');
 if(state.phase==='waiting'){$('prompt').textContent=state.players.length<2?'منتظر ورود دوستانت هستیم!':'همه آماده‌اند؟ میزبان شروع کند.';$('hint').textContent=state.players.length<2?'لینک دعوت را برای دوستانت بفرست.':'با شروع میزبان، همه ۱۵ ثانیه فرصت انتخاب دارند.';$('selectionNote').textContent='اتاق آماده است.';$('timer').textContent='۱۵';$('timerBar').style.width='100%';}
 if(state.phase==='choosing'){
  $('prompt').textContent=state.my_choice?'انتخابت قفل شده!':'یکی را انتخاب کن!';$('hint').textContent='انتخاب‌ها تا پایان زمان مخفی می‌مانند.';$('selectionNote').textContent=state.my_choice?'انتخاب تو ثبت شده؛ منتظر بقیه باش.':'انتخابت را بزن؛ بعد قفلش کن.';
  document.querySelectorAll('.choice').forEach(b=>{b.disabled=!!state.my_choice;b.classList.toggle('selected',b.dataset.choice===state.my_choice)});
  $('lockBtn').disabled=!selected||!!state.my_choice;
  startClock(state.deadline);
 } else {clearInterval(clockTimer);document.querySelectorAll('.choice').forEach(b=>{b.disabled=true;b.classList.remove('selected')});}
 if(state.phase==='result'){
  $('resultRound').textContent=`نتیجه دور ${state.round}`;$('resultTitle').textContent='نتیجه مسابقه!';$('resultText').textContent='برنده‌ها ۳ امتیاز گرفتند؛ بازنده‌ها چالش دارند.';
  $('resultGrid').innerHTML=state.players.map(p=>`<div class="result-player"><b>${esc(p.name)}</b><small>${p.choice?labels[p.choice][1]+' '+labels[p.choice][0]:'⏰ انتخاب نکرد'} · ${esc(p.result||'')}</small></div>`).join('');
  const mine=state.my_penalty;$('penaltyCard').classList.toggle('hidden',!mine);if(mine){$('penaltyText').textContent=mine;$('donePenalty').disabled=!!state.my_penalty_done;$('skipPenalty').disabled=!!state.my_penalty_done;if(state.my_penalty_done){$('donePenalty').textContent='ثبت شد ✓';$('skipPenalty').classList.add('hidden')}else{$('donePenalty').textContent='انجام دادم 😂';$('skipPenalty').classList.remove('hidden')}}
 }else $('penaltyCard').classList.add('hidden');
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function startClock(deadline){clearInterval(clockTimer);const tick=()=>{const left=Math.max(0,Math.ceil(deadline-Date.now()/1000));$('timer').textContent=String(left).padStart(2,'0');$('timerBar').style.width=(left/15*100)+'%'};tick();clockTimer=setInterval(tick,250)}
async function refresh(){if(!code)return;try{const d=await api(`/api/rps/rooms/${encodeURIComponent(code)}`);state=d.state;render()}catch(e){toast(e.message);if(e.message.includes('اتاق'))stopPolling()}}
function startPolling(){stopPolling();refresh();pollTimer=setInterval(refresh,1500)}
function stopPolling(){if(pollTimer)clearInterval(pollTimer);pollTimer=null;if(clockTimer)clearInterval(clockTimer);clockTimer=null}
async function createRoom(){if(busy)return;busy=true;try{const d=await api('/api/rps/rooms','POST',{});code=d.state.code;inviteUrl=d.invite_url||'';state=d.state;startPolling();}catch(e){toast(e.message)}finally{busy=false}}
async function joinRoom(c){if(busy)return;busy=true;try{const d=await api(`/api/rps/rooms/${encodeURIComponent(c)}/join`,'POST',{});code=c.toUpperCase();state=d.state;startPolling()}catch(e){showLobby(e.message)}finally{busy=false}}
$('createBtn').onclick=createRoom;
$('joinBtn').onclick=()=>{const c=$('roomInput').value.trim().toUpperCase();if(c.length!==6){toast('کد اتاق ۶ حرفی را وارد کن.');return}joinRoom(c)};
$('startBtn').onclick=async()=>{try{const d=await api(`/api/rps/rooms/${code}/start`,'POST',{});state=d.state;selected=null;render()}catch(e){toast(e.message)}};
document.querySelectorAll('.choice').forEach(b=>b.onclick=()=>{if(state?.phase!=='choosing'||state.my_choice)return;selected=b.dataset.choice;document.querySelectorAll('.choice').forEach(x=>x.classList.toggle('selected',x===b));$('lockBtn').disabled=false});
$('lockBtn').onclick=async()=>{if(!selected)return;try{const d=await api(`/api/rps/rooms/${code}/choose`,'POST',{choice:selected});state=d.state;selected=null;render()}catch(e){toast(e.message)}};
$('nextBtn').onclick=async()=>{try{const d=await api(`/api/rps/rooms/${code}/next`,'POST',{});state=d.state;render()}catch(e){toast(e.message)}};
async function penalty(action){try{const d=await api(`/api/rps/rooms/${code}/penalty`,'POST',{action});state=d.state;render();toast(action==='done'?'آفرین! چالش ثبت شد 😂':'چالش رد شد.')}catch(e){toast(e.message)}}
$('donePenalty').onclick=()=>penalty('done');$('skipPenalty').onclick=()=>penalty('skip');
$('inviteBtn').onclick=()=>{if(!inviteUrl){toast('لینک دعوت در دسترس نیست.');return}const share=`https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent('بیا در CACTUC سنگ‌کاغذ‌قیچی بازی کنیم! ✊✋✌️')}`;if(tg?.openTelegramLink)tg.openTelegramLink(share);else location.href=share};
$('refreshBtn').onclick=refresh;$('backBtn').onclick=()=>{stopPolling();location.href='/'};
(async()=>{if(!initData){showLobby('برای بازی، این صفحه را از داخل مینی‌اپ CACTUC باز کن.');$('createBtn').disabled=true;$('joinBtn').disabled=true;return}
 const q=new URLSearchParams(location.search),room=q.get('room');if(room){$('lobby').classList.add('hidden');await joinRoom(room)} })();
window.addEventListener('pagehide',stopPolling);
})();
