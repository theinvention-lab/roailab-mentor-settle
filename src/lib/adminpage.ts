// 관리자 화면(/admin). 백틱·템플릿 보간을 쓰지 않는 바닐라 JS.
export const ADMIN_HTML = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>멘토정산 관리자</title>
<style>
:root{--bg:#f6f9fa;--surface:#fff;--ink:#12202a;--muted:#566874;--line:#d5dfe4;--accent:#0b6e75;--accent-soft:#dff0f1;--ok:#1d6b3a;--ok-soft:#dcf1e3;--warn:#8a5a00;--warn-soft:#fdf0d9;--crit:#b3261e;--crit-soft:#fbe2df}
@media (prefers-color-scheme:dark){:root{--bg:#0f1a20;--surface:#17252d;--ink:#e8eff1;--muted:#9db0ba;--line:#2a3d48;--accent:#5cc3c9;--accent-soft:#16373b;--ok:#7fd69b;--ok-soft:#173a25;--warn:#f0c46e;--warn-soft:#3a2d12;--crit:#ff9a92;--crit-soft:#401c19}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Pretendard","Noto Sans KR",sans-serif}
header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid var(--line);background:var(--surface)}
header h1{font-size:1.1rem;margin:0;flex:1}a{color:var(--accent)}
main{max-width:1100px;margin:0 auto;padding:20px 16px 60px}
.tabs{display:flex;gap:6px;margin-bottom:16px;flex-wrap:wrap}
.tab{border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:6px 14px;cursor:pointer;font:inherit}
.tab.on{background:var(--accent);color:#fff;border-color:var(--accent)}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:14px}
.card h2{font-size:1.05rem;margin:0 0 10px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-weight:600;white-space:nowrap}
.wrap{overflow-x:auto}
.pill{display:inline-block;border-radius:999px;padding:1px 9px;font-size:13px;background:var(--accent-soft);color:var(--accent)}
.pill.ok{background:var(--ok-soft);color:var(--ok)}.pill.warn{background:var(--warn-soft);color:var(--warn)}.pill.crit{background:var(--crit-soft);color:var(--crit)}
.btn{border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:8px;padding:5px 12px;cursor:pointer;font:inherit;font-size:14px}
.btn.primary{background:var(--accent);color:#fff;border-color:var(--accent)}.btn.danger{color:var(--crit);border-color:var(--crit)}.btn:disabled{opacity:.5;cursor:default}
.hint{color:var(--muted);font-size:13.5px}.mono{font-variant-numeric:tabular-nums}
input.inp{width:100%;border:1px solid var(--line);border-radius:8px;padding:7px 10px;font:inherit;background:var(--bg);color:var(--ink)}
.grid{display:grid;gap:10px}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.ck{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.msg{padding:10px 12px;border-radius:8px;background:var(--warn-soft);color:var(--warn);margin-bottom:12px}
.url{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:bottom}
</style></head><body>
<header><h1>멘토정산 관리자</h1><span class="hint" id="me"></span><a href="/">← 앱으로 돌아가기</a></header>
<main>
<div class="tabs" id="tabs"></div>
<div id="msg"></div>
<div id="view"><p class="hint">불러오는 중…</p></div>
</main>
<script>
var TAB='members', D=null, EDIT=null, DEL=null, CHK={};
var TABS=[['members','회원 현황'],['programs','프로그램 관리'],['conn','연결 상태']];
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function ymd(s){if(!s)return '-';var d=new Date(s);if(isNaN(d))return '-';var k=new Date(d.getTime()+9*3600000).toISOString();return k.slice(0,10)+' '+k.slice(11,16);}
function ago(s){if(!s)return '';var m=Math.round((Date.now()-new Date(s).getTime())/60000);if(m<1)return '방금';if(m<60)return m+'분 전';var h=Math.round(m/60);if(h<48)return h+'시간 전';return Math.round(h/24)+'일 전';}
function say(t,ok){document.getElementById('msg').innerHTML=t?'<div class="msg"'+(ok?' style="background:var(--ok-soft);color:var(--ok)"':'')+'>'+esc(t)+'</div>':'';}
function tabs(){document.getElementById('tabs').innerHTML=TABS.map(function(t){return '<button class="tab'+(t[0]===TAB?' on':'')+'" data-tab="'+t[0]+'">'+t[1]+'</button>';}).join('');}
function link(u,label){return u?'<a class="url" href="'+esc(u)+'" target="_blank" rel="noopener" title="'+esc(u)+'">'+esc(label||u)+'</a>':'<span class="hint">-</span>';}
function members(){
  var m=D.members;
  if(!m.configured) return '<div class="card"><h2>회원 현황</h2><p class="hint">Supabase 서버 키가 등록되어 있지 않아 회원 목록을 읽을 수 없습니다. Vercel 환경변수 <b>SUPABASE_SERVICE_ROLE_KEY</b>를 등록하고 다시 배포하면 이 화면에 가입자가 나옵니다. (키는 채팅이나 코드에 적지 마세요.)</p></div>';
  var rows=m.members.map(function(u){return '<tr><td>'+esc(u.email)+(D.admins.indexOf(u.email.toLowerCase())>=0?' <span class="pill">관리자</span>':'')+'</td><td class="mono">'+ymd(u.createdAt)+'</td><td class="mono">'+ymd(u.lastSignInAt)+' <span class="hint">'+ago(u.lastSignInAt)+'</span></td><td>'+(u.banned?'<span class="pill crit">정지</span>':u.confirmed?'<span class="pill ok">확인됨</span>':'<span class="pill warn">메일 미확인</span>')+(u.allowedDomain?'':' <span class="pill crit">허용 도메인 아님</span>')+'</td></tr>';}).join('');
  var active=m.members.filter(function(u){return u.lastSignInAt&&Date.now()-new Date(u.lastSignInAt).getTime()<30*86400000}).length;
  return '<div class="card"><h2>회원 현황 <span class="hint">전체 '+m.members.length+'명 · 최근 30일 접속 '+active+'명</span></h2>'+(m.error?'<div class="msg">'+esc(m.error)+'</div>':'')+'<div class="wrap"><table><thead><tr><th>이메일</th><th>가입</th><th>최근 로그인</th><th>상태</th></tr></thead><tbody>'+(rows||'<tr><td colspan="4" class="hint">가입자가 없습니다.</td></tr>')+'</tbody></table></div></div>';
}
function programs(){
  var b=D.builtin.map(function(p){
    var ed=EDIT===p.id;
    var main='<tr><td><b>'+esc(p.name)+'</b> <span class="pill">기본</span>'+(p.changed?' <span class="pill warn">링크 변경됨</span>':'')+'</td><td>'+link(p.notionUrl,'노션 예산시트')+'</td><td class="hint" colspan="2">삭제는 할 수 없고, 노션 예산시트 연결은 수정할 수 있습니다.</td><td><div class="row"><button class="btn" data-chk="'+p.id+'">연결 점검</button><button class="btn" data-edit="'+p.id+'">'+(ed?'닫기':'수정')+'</button></div></td></tr>';
    var form=ed?'<tr><td colspan="5"><div class="grid"><label>노션 예산시트 링크<input class="inp" id="e_n" value="'+esc(p.notionUrl)+'"></label><div class="row"><button class="btn primary" data-save="'+p.id+'">저장</button>'+(p.changed?'<button class="btn" data-reset="'+p.id+'">기본값으로 되돌리기</button>':'')+'<span class="hint">저장하면 노션 DB를 확인한 뒤 바로 적용됩니다. (노션 연결 필요)</span></div></div></td></tr>':'';
    return main+form+chkRow(p.id);}).join('');
  var c=D.programs.map(function(p){
    var ed=EDIT===p.id;
    var main='<tr><td><b>'+esc(p.name)+'</b><div class="hint">'+esc(p.createdBy)+' · '+ymd(p.createdAt).slice(0,10)+'</div></td><td>'+link(p.notionUrl,'노션 예산시트')+'</td><td>'+link(p.driveUrl,'아카이브 폴더')+'<div class="hint">'+esc(p.archivePath)+'</div></td><td>'+link(p.sheetUrl,'집계 시트')+'</td><td><div class="row"><button class="btn" data-chk="'+p.id+'">연결 점검</button><button class="btn" data-edit="'+p.id+'">'+(ed?'닫기':'수정')+'</button><button class="btn danger" data-del="'+p.id+'">'+(DEL===p.id?'정말 삭제':'삭제')+'</button></div></td></tr>';
    var form=ed?'<tr><td colspan="5"><div class="grid"><label>노션 예산시트 링크<input class="inp" id="e_n" value="'+esc(p.notionUrl)+'"></label><label>아카이브 드라이브 폴더 링크<input class="inp" id="e_d" value="'+esc(p.driveUrl)+'"></label><label>멘토링 횟수 집계 시트 링크<input class="inp" id="e_s" value="'+esc(p.sheetUrl)+'"></label><div class="row"><button class="btn primary" data-save="'+p.id+'">저장</button><span class="hint">바꾼 링크만 다시 확인해서 저장합니다. 이름은 각 사용자 브라우저의 설정과 묶여 있어 바꾸지 않습니다.</span></div></div></td></tr>':'';
    return main+form+chkRow(p.id);
  }).join('');
  return '<div class="card"><h2>프로그램 관리</h2><div class="wrap"><table><thead><tr><th>프로그램</th><th>노션</th><th>드라이브</th><th>집계 시트</th><th></th></tr></thead><tbody>'+b+c+(D.programs.length?'':'<tr><td colspan="5" class="hint">화면에서 추가한 프로그램이 없습니다.</td></tr>')+'</tbody></table></div></div>';
}
function chkRow(id){
  var c=CHK[id]; if(!c) return '';
  var ico={ok:'✓',warn:'!',fail:'✕',info:'i'},cls={ok:'ok',warn:'warn',fail:'crit',info:''};
  var body=c.busy?'<span class="hint">확인하는 중… (최대 20초)</span>':c.err?'<span class="hint">'+esc(c.err)+'</span>':'<ul class="ck">'+c.items.map(function(x){return '<li><span class="pill '+cls[x.level]+'">'+ico[x.level]+'</span> <b>'+esc(x.label)+'</b> <span class="hint">'+esc(x.detail)+'</span>'+(x.fix?'<div class="hint">→ '+esc(x.fix)+'</div>':'')+'</li>';}).join('')+'</ul>';
  return '<tr><td colspan="5">'+body+'</td></tr>';
}
function conn(){
  var c=D.connections;
  function r(label,ok,okt,badt){return '<tr><td>'+label+'</td><td><span class="pill '+(ok?'ok':'warn')+'">'+(ok?okt:badt)+'</span></td></tr>';}
  return '<div class="card"><h2>연결 상태</h2><div class="wrap"><table><tbody>'+
    r('노션 (내 계정 연결)',c.notion,'연결됨','연결 안 됨 — 앱 오른쪽 아래 「노션 연결」')+
    r('구글 드라이브 (서비스 계정)',c.drive,'설정됨','설정 안 됨')+
    r('Gmail 바로 보내기 (GOOGLE_OAUTH_CLIENT_ID/SECRET)',c.gmailOAuth,'설정됨','없음 — 작성창 열기 방식만 가능')+
    r('회원 목록 키 (SUPABASE_SERVICE_ROLE_KEY)',c.supabaseAdminKey,'등록됨','없음 — 회원 현황을 볼 수 없음')+
    '</tbody></table></div><p class="hint">서비스 계정: '+esc(c.serviceAccount||'-')+' (드라이브 폴더를 이 계정에 공유해야 앱이 읽습니다)</p><p class="hint">관리자: '+esc(D.admins.join(', '))+' · 추가하려면 Vercel 환경변수 ADMIN_EMAILS에 쉼표로 적습니다.</p></div>'+
    '<div class="card"><h2>사용 현황</h2><p class="hint">사용 기록(누가 언제 어떤 화면을 썼는지)은 아직 남기지 않고 있습니다. 다음 단계에서 기록을 시작한 뒤 이곳에 보여 드립니다.</p></div>';
}
function render(){
  tabs();
  if(!D){return;}
  document.getElementById('me').textContent=D.me;
  document.getElementById('view').innerHTML=TAB==='members'?members():TAB==='programs'?programs():conn();
}
async function load(){
  try{var r=await fetch('/api/admin/overview',{credentials:'same-origin'});var j=await r.json().catch(function(){return {};});
    if(r.status===401||r.status===403){location.href='/';return;}
    if(!r.ok)throw new Error(j.message||('불러오지 못했습니다 ('+r.status+')'));D=j;say('');}
  catch(e){say(String(e.message||e));}
  render();
}
async function call(method,url,body){
  var r=await fetch(url,{method:method,credentials:'same-origin',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  var j=await r.json().catch(function(){return {};});
  if(!r.ok)throw new Error(j.message||('요청 실패 ('+r.status+')'));return j;
}
document.addEventListener('click',async function(e){
  var t=e.target.closest('[data-tab],[data-chk],[data-edit],[data-del],[data-save],[data-reset]'); if(!t)return;
  if(t.dataset.reset){var rid=t.dataset.reset;t.disabled=true;try{await call('PATCH','/api/admin/programs',{id:rid,reset:true});say('기본값으로 되돌렸습니다.',true);EDIT=null;await load();}catch(err){say(String(err.message||err));t.disabled=false;}return;}
  if(t.dataset.tab){TAB=t.dataset.tab;render();return;}
  if(t.dataset.edit){EDIT=EDIT===t.dataset.edit?null:t.dataset.edit;render();return;}
  if(t.dataset.del){var id=t.dataset.del;if(DEL!==id){DEL=id;render();return;}DEL=null;
    try{await call('DELETE','/api/admin/programs?id='+encodeURIComponent(id));say('프로그램을 삭제했습니다.',true);await load();}catch(err){say(String(err.message||err));}return;}
  if(t.dataset.save){var pid=t.dataset.save;t.disabled=true;
    try{var j=await call('PATCH','/api/admin/programs',{id:pid,notionUrl:document.getElementById('e_n').value,driveUrl:(document.getElementById('e_d')||{}).value,sheetUrl:(document.getElementById('e_s')||{}).value});
      say(j.changed?'수정했습니다.':'바뀐 링크가 없습니다.',true);EDIT=null;await load();}catch(err){say(String(err.message||err));t.disabled=false;}return;}
  if(t.dataset.chk){var k=t.dataset.chk;CHK[k]={busy:true};render();
    try{var c=await call('POST','/api/programs/check',{id:k});CHK[k]={items:c.items||[]};}catch(err){CHK[k]={err:String(err.message||err)};}render();}
});
tabs();load();
</script></body></html>`;
