// 보드 화면은 Claude 안에서만 쓰는 window.claude.use('mcp') 를 호출한다.
// 같은 호출 모양을 유지한 채 이 앱의 /api/mcp 로 보내는 어댑터.
export const SHIM = `<script>
window.claude={use:async function(name){
  if(name==='mcp') return {callTool:async function(server,tool,input,opts){
    let r;
    try{ r=await fetch('/api/mcp',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({server:server,tool:tool,input:input}),signal:opts&&opts.signal}); }
    catch(e){ throw {code:'server_unavailable',message:'서버에 연결하지 못했습니다',retryable:true}; }
    let j=null; try{ j=await r.json(); }catch(e){}
    if(r.status===401){ location.href='/login'; throw {code:'tool_error',message:'로그인이 필요합니다'}; }
    if(!r.ok) throw {code:(j&&j.code)||'tool_error',message:(j&&j.message)||('오류 '+r.status),retryable:!!(j&&j.retryable)};
    return j;
  }};
  if(name==='permissions') return {request:async function(){}};
  return null;
}};
</script>`;
