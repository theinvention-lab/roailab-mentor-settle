// 멘토·멘티가 여는 일정 조율 페이지. 서버가 그린 정적 HTML + 인라인 스크립트.
// 주의: 이 템플릿 안의 스크립트에는 백틱과 달러-중괄호를 쓰지 않는다.
export function schedPage(token: string): string {
  const cfg = JSON.stringify({ token }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>멘토링 일정 조율</title>
<style>
:root{--bg:#f6f8f9;--card:#fff;--ink:#16222b;--mut:#5d6b75;--line:#d9e0e4;--acc:#0b6b5d;--accbg:#e3f3ef;--warn:#b4531a;--ok:#1b7a3e;--okbg:#e5f5ea}
@media (prefers-color-scheme:dark){:root{--bg:#10171b;--card:#192228;--ink:#e8eef1;--mut:#9aa9b2;--line:#2c3a42;--acc:#4fc1ae;--accbg:#183a35;--warn:#e69a6a;--ok:#6fd08c;--okbg:#17321f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}
main{max-width:720px;margin:0 auto;padding:20px 16px 60px}
h1{font-size:22px;margin:8px 0 2px}h2{font-size:17px;margin:0 0 6px}.sub{color:var(--mut);margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin:0 0 14px}
.hint{color:var(--mut);font-size:14px;margin:4px 0 10px}
.roles{display:grid;grid-template-columns:1fr 1fr;gap:10px}
button{font:inherit;cursor:pointer}
.big{padding:16px 10px;border-radius:12px;border:2px solid var(--line);background:var(--card);color:var(--ink);font-weight:700}
.big[aria-pressed=true]{border-color:var(--acc);background:var(--accbg);color:var(--acc)}
input[type=email]{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit}
.day{margin:0 0 10px}.day b{display:block;font-size:14px;margin:0 0 4px}.day.we b{color:var(--warn)}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{padding:8px 11px;border-radius:9px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:14px;min-width:62px}
.chip[aria-pressed=true]{background:var(--acc);border-color:var(--acc);color:#fff}
.chip:disabled{opacity:.35;cursor:not-allowed}
.chip.both{border-color:var(--ok);box-shadow:inset 0 0 0 1px var(--ok)}
.btn{padding:12px 16px;border-radius:11px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-weight:600}
.btn.p{background:var(--acc);border-color:var(--acc);color:#fff}.btn:disabled{opacity:.5}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
.ok{background:var(--okbg);border:1px solid var(--ok);color:var(--ok);border-radius:14px;padding:16px;margin:0 0 14px}
.ok .t{font-size:20px;font-weight:800}
.msg{margin:8px 0 0;font-size:14px}.msg.err{color:var(--warn)}
a{color:var(--acc)}
.fade{animation:fi .4s ease both}@keyframes fi{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.sel{margin:10px 0 0;padding:0;list-style:none}.sel li{padding:7px 0;border-top:1px solid var(--line)}.sel li:first-child{border-top:0}.sel b{display:inline-block;min-width:92px}
canvas#cf{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50}
.tag{display:inline-block;font-size:12px;padding:1px 7px;border-radius:99px;background:var(--okbg);color:var(--ok);margin-left:6px}
</style></head><body><main id="app"><p class="sub">불러오는 중…</p></main>
<script>
var CFG=${cfg};
var DOW=['일','월','화','수','목','금','토'];
var S=null, role=null, mine={}, email='', pick='', busy=false, msg='', msgErr=false, resetAsk=false, noMatch=false, view='edit', boom=false;
var LK='sch.'+CFG.token.slice(-24);
try{ var sv=JSON.parse(localStorage.getItem(LK)||'{}'); role=sv.role||null; email=sv.email||''; }catch(e){}
function save(){ try{ localStorage.setItem(LK,JSON.stringify({role:role,email:email})); }catch(e){} }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
function other(r){ return r==='mentor'?'mentee':'mentor'; }
function rname(r){ return r==='mentor'?'멘토':'멘티'; }
function dlabel(d){ var p=d.split('-').map(Number); var w=new Date(p[0],p[1]-1,p[2]).getDay(); return p[1]+'/'+p[2]+' ('+DOW[w]+')'; }
function pad(n){ return (n<10?'0':'')+n; }
function slotLabel(s){ var d=s.slice(0,10), h=Number(s.slice(11,13)); return dlabel(d)+' '+pad(h)+':00~'+pad(h+1)+':00'; }
function call(method,body){
  var o={method:method,headers:{'content-type':'application/json'}}; if(body) o.body=JSON.stringify(body);
  return fetch('/api/sched/'+CFG.token,o).then(function(r){ return r.json().catch(function(){return {};}).then(function(j){ if(!r.ok) throw new Error(j.message||('오류 '+r.status)); return j; }); });
}
function setMine(){ mine={}; if(S&&role) S.avail[role].forEach(function(s){ mine[s]=1; }); }
function load(first){
  return call('GET').then(function(j){
    var changed=JSON.stringify(j)!==JSON.stringify(S); S=j;
    if(first){ setMine(); }
    if(first||changed) render();
  }).catch(function(e){ if(first){ document.getElementById('app').innerHTML='<p class="msg err">'+esc(e.message)+'</p>'; } });
}
function post(body){
  busy=true; msg=''; render();
  body.role=role; body.email=email;
  return call('POST',body).then(function(j){ S=j; busy=false; return j; }).catch(function(e){ busy=false; msg=e.message; msgErr=true; render(); throw e; });
}
function dayBlock(d,fn){
  var p=d.split('-').map(Number), w=new Date(p[0],p[1]-1,p[2]).getDay();
  var chips=''; for(var h=S.h0;h<=S.h1;h++){ chips+=fn(d+'T'+pad(h)+':00',h); }
  return '<div class="day'+((w===0||w===6)?' we':'')+'"><b>'+dlabel(d)+'</b><div class="chips">'+chips+'</div></div>';
}
function nowKey(){ var d=new Date(Date.now()+9*3600000); return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+'T'+pad(d.getUTCHours())+':00'; }
function confetti(){
  try{
    if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var c=document.createElement('canvas'); c.id='cf'; document.body.appendChild(c);
    var W=c.width=window.innerWidth, H=c.height=window.innerHeight, x=c.getContext('2d');
    var cols=['#0b6b5d','#4fc1ae','#f2b134','#e5603b','#5b7cfa','#e85d9b'], ps=[];
    for(var i=0;i<140;i++){ var side=i%2?1:-1; ps.push({x:W/2+side*20,y:H*0.35,vx:side*(2+Math.random()*7)+(Math.random()-0.5)*3,vy:-(6+Math.random()*9),w:6+Math.random()*6,h:4+Math.random()*5,r:Math.random()*6,vr:(Math.random()-0.5)*0.4,c:cols[i%cols.length]}); }
    var t0=Date.now();
    (function f(){ var t=Date.now()-t0; x.clearRect(0,0,W,H);
      for(var k=0;k<ps.length;k++){ var p=ps[k]; p.vy+=0.28; p.vx*=0.99; p.x+=p.vx; p.y+=p.vy; p.r+=p.vr; x.save(); x.globalAlpha=Math.max(0,1-t/2800); x.translate(p.x,p.y); x.rotate(p.r); x.fillStyle=p.c; x.fillRect(-p.w/2,-p.h/2,p.w,p.h); x.restore(); }
      if(t<2800) requestAnimationFrame(f); else c.remove();
    })();
  }catch(e){}
}
function mineList(){
  var ks=Object.keys(mine).sort(), by={}, order=[];
  ks.forEach(function(s){ var d=s.slice(0,10); if(!by[d]){ by[d]=[]; order.push(d); } by[d].push(s.slice(11,13)+':00'); });
  return '<ul class="sel">'+order.map(function(d){ return '<li><b>'+dlabel(d)+'</b> '+by[d].join(', ')+'</li>'; }).join('')+'</ul>';
}
function savedScreen(){
  var o=other(role), n=Object.keys(mine).length;
  var h='<h1>멘토링 일정 조율</h1><p class="sub">'+esc(S.mentor.name)+(S.mentor.custom?'':(S.mentor.org?' · '+esc(S.mentor.org):'')+' 멘토링')+'</p>';
  h+='<div class="ok fade"><div class="t">일정이 저장되었습니다</div><p style="margin:8px 0 2px">내가 선택한 시간 ('+n+'개) · 한국 시간</p>'+mineList()+'<p style="margin:12px 0 0;font-weight:700">'+(email?'일정이 확정되면 메일로 안내드립니다.':'일정이 확정되면 메일로 안내드립니다. 아래에 이메일을 남겨 주세요.')+'</p><p class="msg" style="margin:4px 0 0">'+rname(o)+'님이 이 중에서 시간을 고르면 확정됩니다.</p></div>';
  if(!email) h+='<div class="card fade"><h2>확정 안내를 받을 이메일</h2><input type="email" id="em2" placeholder="name@example.com" autocomplete="email"><div class="row"><button class="btn p" id="em2s">이메일 저장</button></div></div>';
  h+='<div class="row"><button class="btn" id="edit">시간 수정하기</button></div>';
  if(msg) h+='<p class="msg '+(msgErr?'err':'')+'">'+esc(msg)+'</p>';
  return h;
}
function render(){
  var a=document.getElementById('app'); if(!S){ return; }
  var h='<h1>멘토링 일정 조율</h1><p class="sub">'+esc(S.mentor.name)+(S.mentor.custom?'':(S.mentor.org?' · '+esc(S.mentor.org):'')+' 멘토링')+' · 시간은 모두 한국 시간입니다</p>';
  if(!S.confirmed&&view==='saved'&&role&&Object.keys(mine).length){ a.innerHTML=savedScreen(); if(boom){ boom=false; confetti(); } window.scrollTo(0,0); return; }
  if(S.confirmed){
    var c=S.confirmed;
    h+='<div class="ok fade"><div class="t">일정이 확정되었습니다</div><div style="margin-top:6px;font-size:18px">'+esc(slotLabel(c.slot))+'</div>'
      +'<div class="row"><a class="btn" href="'+esc(calUrl(c.slot))+'" target="_blank" rel="noopener">구글 캘린더에 추가</a></div>'
      +(S.mail?'<p class="msg">'+(S.mail.ok?'두 분께 확정 메일을 보냈습니다.':'확정 메일은 보내지 못했습니다. 담당자가 따로 안내드립니다.')+'</p>':'')+'</div>';
    h+='<div class="card"><h2>일정이 바뀌었나요?</h2>'+(resetAsk?'<p class="hint">확정이 취소되고 다시 시간을 고르게 됩니다.</p><div class="row"><button class="btn p" id="rsGo">네, 다시 잡을게요</button><button class="btn" id="rsNo">아니요</button></div>':'<div class="row"><button class="btn" id="rsAsk">일정 다시 잡기</button></div>')+(msg?'<p class="msg err">'+esc(msg)+'</p>':'')+'</div>';
    a.innerHTML=h; if(boom){ boom=false; confetti(); } return;
  }
  h+='<div class="card"><h2>1. 누구신가요?</h2><div class="roles"><button class="big" data-role="mentor" aria-pressed="'+(role==='mentor')+'">멘토입니다</button><button class="big" data-role="mentee" aria-pressed="'+(role==='mentee')+'">멘티입니다</button></div>'
    +'<p class="hint" style="margin-top:12px">확정되면 메일로 알려 드립니다. 받으실 이메일(선택)</p><input type="email" id="em" placeholder="name@example.com" autocomplete="email" value="'+esc(email)+'"></div>';
  if(!role){ a.innerHTML=h; return; }
  var o=other(role), theirs=S.avail[o], now=nowKey();
  theirs=theirs.filter(function(s){ return s>now; });
  if(theirs.length){
    var byDay={}; theirs.forEach(function(s){ (byDay[s.slice(0,10)]=byDay[s.slice(0,10)]||[]).push(s); });
    h+='<div class="card"><h2>2. '+rname(o)+'님이 가능하다고 한 시간</h2><p class="hint">하나를 누르고 「확정하기」를 눌러 주세요.'+(Object.keys(mine).length?' 초록 테두리는 내가 표시한 시간과도 겹치는 시간입니다.':'')+'</p>';
    Object.keys(byDay).sort().forEach(function(d){
      var p=d.split('-').map(Number), w=new Date(p[0],p[1]-1,p[2]).getDay();
      h+='<div class="day'+((w===0||w===6)?' we':'')+'"><b>'+dlabel(d)+'</b><div class="chips">'+byDay[d].map(function(s){ return '<button class="chip'+(mine[s]?' both':'')+'" data-pick="'+s+'" aria-pressed="'+(pick===s)+'">'+s.slice(11,16)+'</button>'; }).join('')+'</div></div>';
    });
    h+='<div class="row"><button class="btn p" id="cf" '+(pick&&!busy?'':'disabled')+'>'+(pick?esc(slotLabel(pick))+' 확정하기':'시간을 먼저 눌러 주세요')+'</button><button class="btn" id="nm">이 중에 가능한 시간이 없어요</button></div></div>';
  } else {
    h+='<div class="card"><p class="hint" style="margin:0">'+rname(o)+'님은 아직 가능한 시간을 알려 주지 않았습니다. 먼저 제가 가능한 시간을 모두 눌러 주세요. '+rname(o)+'님이 그중에서 고르면 확정됩니다.</p></div>';
  }
  if(theirs.length&&!noMatch&&!Object.keys(mine).length){ if(msg) h+='<p class="msg '+(msgErr?'err':'')+'">'+esc(msg)+'</p>'; a.innerHTML=h; return; }
  h+='<div class="card" id="mine"><h2>'+(theirs.length?'3. ':'2. ')+'내가 가능한 시간</h2><p class="hint">'+(theirs.length?'위 시간이 어렵다면, 가능한 시간을 모두 눌러 주세요. '+rname(o)+'님이 그중에서 고르면 확정됩니다. ':'가능한 시간을 모두 눌러 주세요. ')+'오늘부터 '+S.daysN+'일 안에서 고를 수 있습니다.</p>';
  S.days.forEach(function(d){ h+=dayBlock(d,function(s){ return '<button class="chip" data-t="'+s+'" aria-pressed="'+(!!mine[s])+'" '+(s<=now?'disabled':'')+'>'+s.slice(11,16)+'</button>'; }); });
  h+='<div class="row"><button class="btn p" id="sv" '+(busy?'disabled':'')+'>내 가능 시간 저장 ('+Object.keys(mine).length+'개)</button></div></div>';
  if(msg) h+='<p class="msg '+(msgErr?'err':'')+'">'+esc(msg)+'</p>';
  a.innerHTML=h;
}
function calUrl(slot){
  var d=slot.split('T')[0].split('-').map(Number), hh=Number(slot.slice(11,13));
  function z(x){ return new Date(Date.UTC(d[0],d[1]-1,d[2],x-9)).toISOString().replace(/[-:]/g,'').replace(/\\.\\d{3}/,''); }
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent('멘토링 ('+S.mentor.name+')')+'&dates='+z(hh)+'/'+z(hh+1);
}
document.getElementById('app').addEventListener('click',function(e){
  var t=e.target.closest('button'); if(!t) return;
  if(t.dataset.role){ view='edit'; role=t.dataset.role; save(); setMine(); pick=''; msg=''; noMatch=false; render(); return; }
  if(t.id==='nm'){ noMatch=true; pick=''; render(); var m=document.getElementById('mine'); if(m&&m.scrollIntoView) m.scrollIntoView({behavior:'smooth',block:'start'}); return; }
  if(t.dataset.t){ var k=t.dataset.t; if(mine[k]) delete mine[k]; else mine[k]=1; msg=''; render(); return; }
  if(t.dataset.pick){ pick=t.dataset.pick; render(); return; }
  if(t.id==='sv'){ post({action:'avail',slots:Object.keys(mine)}).then(function(){ msg=''; msgErr=false; setMine(); if(Object.keys(mine).length){ view='saved'; boom=true; } render(); }).catch(function(){}); return; }
  if(t.id==='cf'){ post({action:'confirm',slot:pick}).then(function(){ pick=''; msg=''; boom=true; render(); }).catch(function(){}); return; }
  if(t.id==='edit'){ view='edit'; noMatch=true; render(); return; }
  if(t.id==='em2s'){ var v=document.getElementById('em2').value.trim(); if(!v){ return; } email=v; save(); post({action:'avail',slots:Object.keys(mine)}).then(function(){ setMine(); render(); }).catch(function(){}); return; }
  if(t.id==='rsAsk'){ resetAsk=true; render(); return; }
  if(t.id==='rsNo'){ resetAsk=false; render(); return; }
  if(t.id==='rsGo'){ resetAsk=false; post({action:'reset'}).then(function(){ setMine(); render(); }).catch(function(){}); return; }
});
document.getElementById('app').addEventListener('input',function(e){ if(e.target.id==='em'){ email=e.target.value.trim(); save(); } });
load(true);
setInterval(function(){ if(!busy&&!document.hidden) load(false); },30000);
</script></body></html>`;
}
