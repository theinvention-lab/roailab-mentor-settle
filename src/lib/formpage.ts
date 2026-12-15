import { BANKS } from "@/lib/docs";
import type { Item } from "@/lib/formlink";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

// 멘토가 여는 서류 제출 폼. 서버가 그린 정적 HTML + 인라인 스크립트(업로드 진행 표시).
export function formPage(token: string, form: { title: string; lead: string; items: Item[] }): string {
  const items = form.items;
  const files = items.filter((x) => x.type === "file");
  const fieldCfg = {
    rrn: items.some((x) => x.type === "rrn"), rrnReq: !!items.find((x) => x.type === "rrn")?.required,
    account: items.some((x) => x.type === "account"), accountReq: !!items.find((x) => x.type === "account")?.required,
  };
  const cfg = JSON.stringify({
    token,
    docs: files.map((x) => x.prop),
    fileReq: files.map((x) => x.required),
    fields: fieldCfg,
    qs: items.filter((x) => x.type === "text" || x.type === "long" || x.type === "choice").map((x) => ({ id: x.id, type: x.type, label: x.label, required: x.required })),
  }).replace(/</g, "\\u003c");
  const req = (x: Item) => (x.required ? ' <span class="req">필수</span>' : ' <span class="opt">선택</span>');
  const head = (x: Item, forId: string) => `<label for="${forId}">${esc(x.label)}${req(x)}</label>${x.note ? `<p class="n">${esc(x.note)}</p>` : ""}`;
  let fileIdx = 0;
  const rows = items
    .map((x) => {
      switch (x.type) {
        case "name":
          return `<div class="f">${head(x, "name")}<input id="name" type="text" autocomplete="name"></div>`;
        case "rrn":
          return `<div class="f">${head(x, "rrn")}<input id="rrn" type="tel" inputmode="numeric" maxlength="14" placeholder="000000-0000000" autocomplete="off"></div>`;
        case "account":
          return `<div class="f">${head(x, "bank")}<div class="row"><input id="bank" type="text" list="banks" placeholder="은행명" autocomplete="off"><input id="acct" type="tel" inputmode="numeric" placeholder="계좌번호 (하이픈 가능)" autocomplete="off"></div><datalist id="banks">${BANKS.map((b) => `<option value="${esc(b)}">`).join("")}</datalist></div>`;
        case "file": {
          const i = fileIdx++;
          return `<div class="f">${head(x, `doc${i}`)}<input id="doc${i}" data-doc="${i}" type="file" multiple><div class="sel" id="sel${i}"></div></div>`;
        }
        case "text":
          return `<div class="f">${head(x, `q_${x.id}`)}<input id="q_${x.id}" data-q="${x.id}" type="text" maxlength="300" autocomplete="off"></div>`;
        case "long":
          return `<div class="f">${head(x, `q_${x.id}`)}<textarea id="q_${x.id}" data-q="${x.id}" rows="4" maxlength="2000"></textarea></div>`;
        default:
          return `<div class="f">${head(x, `q_${x.id}`)}<select id="q_${x.id}" data-q="${x.id}"><option value="">선택해 주세요</option>${(x.options ?? []).map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}</select></div>`;
      }
    })
    .join("\n");
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(form.title)}</title>
<style>
:root{color-scheme:light}*{box-sizing:border-box}
body{margin:0;background:#fff;color:#0a0f14;font:18px/1.55 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
main{max-width:560px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:1.35rem;margin:8px 0 4px}.lead{color:#3b4a55;margin:0 0 20px;font-size:.95rem}
.card{background:#fff;border:1px solid #dde4e9;border-radius:14px;padding:20px;margin-bottom:16px}
.card h2{font-size:1rem;margin:0 0 14px}
.f{margin-bottom:16px}.f:last-child{margin-bottom:0}
label{display:block;font-weight:600;font-size:.95rem;margin-bottom:4px}
.req{font-size:.75rem;color:#b3261e;font-weight:600;margin-left:4px}.opt{font-size:.75rem;color:#566874;font-weight:600;margin-left:4px}
.n{margin:0 0 6px;color:#3b4a55;font-size:.85rem}
input[type=text],input[type=tel],textarea,select{width:100%;font:inherit;padding:11px 12px;border:1px solid #c5d0d7;border-radius:10px;background:#fff}
input[type=text]:focus,input[type=tel]:focus,textarea:focus,select:focus{outline:2px solid #3b6ef6;border-color:#3b6ef6}
input[type=file]{width:100%;font:inherit;font-size:.9rem}
.row{display:grid;grid-template-columns:1fr 1.6fr;gap:10px}
.sel{font-size:.85rem;color:#3b4a55;margin-top:4px}
.chk{display:flex;gap:10px;align-items:flex-start;font-size:.9rem;font-weight:400}
.chk input{width:20px;height:20px;margin-top:2px;flex:none}
button{width:100%;font:inherit;font-weight:700;padding:14px;border:0;border-radius:12px;background:#3b6ef6;color:#fff;cursor:pointer}
button:disabled{background:#9fb3d9;cursor:default}
.msg{border-radius:10px;padding:12px 14px;margin-bottom:12px;font-size:.92rem}
.err{background:#fdeceb;color:#8c1d18}.ok{background:#e3f4e8;color:#14532d}.info{background:#e8eefc;color:#1e3a8a}
.bar{height:8px;border-radius:99px;background:#e1e8ee;overflow:hidden;margin-top:8px}.bar i{display:block;height:100%;width:0;background:#3b6ef6;transition:width .2s}
.done{text-align:center;padding:36px 20px}.done h2{font-size:1.2rem;margin:0 0 8px}
[hidden]{display:none!important}
</style></head><body><main>
<h1>${esc(form.title)}</h1><p class="lead">${esc(form.lead)}</p>
<form id="form" novalidate>
<div class="card">
${rows}${files.length ? `<p class="n" style="margin-top:12px">파일은 한 개당 20MB까지 올릴 수 있습니다.</p>` : ""}
</div>
<div class="card"><label class="chk"><input id="consent" type="checkbox"><span>정산 처리를 위해 입력한 개인정보와 제출한 서류를 수집·이용하는 데 동의합니다.</span></label></div>
<div id="alert" class="msg err" hidden></div>
<div id="prog" hidden><div class="msg info" id="progtxt"></div><div class="bar"><i id="progbar"></i></div></div>
<button id="go" type="submit">제출하기</button>
</form>
<div id="done" class="card done" hidden><h2>제출이 완료되었습니다</h2><p class="lead" style="margin:0">서류가 안전하게 접수되었습니다. 이 창은 닫으셔도 됩니다.</p></div>
</main>
<script>
var CFG=${cfg};var CH=3*1024*1024;
function $(s){return document.querySelector(s)}
var form=$('#form'),alertBox=$('#alert');
function showErr(t){alertBox.textContent=t;alertBox.hidden=false;alertBox.scrollIntoView({block:'center',behavior:'smooth'})}
function fmt(n){return n>=1048576?(n/1048576).toFixed(1)+'MB':Math.max(1,Math.round(n/1024))+'KB'}
if($('#rrn'))$('#rrn').addEventListener('input',function(e){var v=e.target.value.replace(/\\D/g,'').slice(0,13);e.target.value=v.length>6?v.slice(0,6)+'-'+v.slice(6):v});
CFG.docs.forEach(function(d,i){$('#doc'+i).addEventListener('change',function(e){var l=[].map.call(e.target.files,function(f){return f.name+' ('+fmt(f.size)+')'});$('#sel'+i).textContent=l.join(', ')})});
function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
function post(url,body){return fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json().catch(function(){return null}).then(function(j){if(!r.ok){var e=new Error(j&&j.message||'오류가 발생했습니다 ('+r.status+')');e.code=j&&j.code;throw e}return j})})}
async function sendFile(u,file,onBytes){
  var off=0,id=null;
  while(off<file.size){
    var end=Math.min(off+CH,file.size),ok=false,last=null;
    for(var t=0;t<3&&!ok;t++){
      try{
        var r=await fetch('/api/submit/chunk',{method:'POST',headers:{'x-file-token':u.token,'x-start':String(off),'x-total':String(file.size),'content-type':'application/octet-stream'},body:file.slice(off,end)});
        var j=await r.json().catch(function(){return null});
        if(!r.ok)throw new Error(j&&j.message||'업로드 실패');
        if(j.done)id=j.id;ok=true
      }catch(e){last=e;await sleep(800*(t+1))}
    }
    if(!ok)throw last||new Error('업로드 실패');
    onBytes(end-off);off=end
  }
  if(!id)throw new Error('업로드가 완료되지 않았습니다');
  return id
}
form.addEventListener('submit',async function(e){
  e.preventDefault();alertBox.hidden=true;
  var name=$('#name').value.trim(),rrn=CFG.fields.rrn?$('#rrn').value.trim():'',bank=CFG.fields.account?$('#bank').value.trim():'',acct=CFG.fields.account?$('#acct').value.trim():'';
  if(!name)return showErr('이름을 입력해 주세요');
  if(CFG.fields.rrn&&(CFG.fields.rrnReq||rrn)&&!/^\\d{6}-?\\d{7}$/.test(rrn))return showErr('주민등록번호 13자리를 입력해 주세요');
  if(CFG.fields.account&&(CFG.fields.accountReq||bank||acct)&&(!bank||!/^[0-9-]{6,25}$/.test(acct)))return showErr('은행명과 계좌번호를 확인해 주세요');
  var answers={};
  for(var qi=0;qi<CFG.qs.length;qi++){
    var q=CFG.qs[qi],v=($('#q_'+q.id).value||'').trim();
    if(!v&&q.required)return showErr('「'+q.label+'」을(를) 입력해 주세요');
    if(v)answers[q.id]=v
  }
  var picks=[];
  for(var i=0;i<CFG.docs.length;i++){
    var fs=$('#doc'+i).files;
    if(!fs.length){if(CFG.fileReq[i])return showErr('「'+CFG.docs[i]+'」 파일을 올려 주세요');continue}
    for(var k=0;k<fs.length;k++){if(fs[k].size>20971520)return showErr('「'+fs[k].name+'」 파일이 20MB를 넘습니다');picks.push({prop:CFG.docs[i],file:fs[k]})}
  }
  if(!$('#consent').checked)return showErr('개인정보 수집·이용에 동의해 주세요');
  var go=$('#go');go.disabled=true;$('#prog').hidden=false;$('#progtxt').textContent='접수 준비 중…';$('#progbar').style.width='0';
  window.onbeforeunload=function(){return '제출이 진행 중입니다'};
  try{
    var st=await post('/api/submit/start',{token:CFG.token,name:name,rrn:rrn,bank:bank,account:acct,answers:answers,consent:true,files:picks.map(function(p){return{prop:p.prop,name:p.file.name,size:p.file.size,type:p.file.type}})});
    var total=picks.reduce(function(a,p){return a+p.file.size},0),sent=0,ids=[];
    for(var j=0;j<picks.length;j++){
      $('#progtxt').textContent='업로드 중 ('+(j+1)+'/'+picks.length+') '+picks[j].file.name;
      var id=await sendFile(st.uploads[j],picks[j].file,function(n){sent+=n;$('#progbar').style.width=Math.round(sent/total*100)+'%'});
      ids.push({prop:st.uploads[j].prop,name:st.uploads[j].name,id:id})
    }
    $('#progtxt').textContent='접수 기록 중…';
    await post('/api/submit/finish',{sub:st.sub,rrn:rrn,bank:bank,account:acct,answers:answers,files:ids});
    window.onbeforeunload=null;form.hidden=true;$('#done').hidden=false;window.scrollTo(0,0)
  }catch(err){
    window.onbeforeunload=null;$('#prog').hidden=true;go.disabled=false;
    if(err.code==='record_failed'){form.hidden=true;$('#done').hidden=false;$('#done h2').textContent='서류가 저장되었습니다';$('#done p').textContent=err.message}
    else showErr(err.message||'제출하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  }
});
</script></body></html>`;
}
