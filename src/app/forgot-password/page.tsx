"use client";
import { useState } from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import { createClient } from "@/lib/supabase/client";
import { isAllowedEmail } from "@/lib/domain";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ t: "ok" | "err"; s: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAllowedEmail(email)) return setMsg({ t: "err", s: "허용된 회사 이메일이 아닙니다." });
    setBusy(true);
    const { error } = await createClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    setMsg(error ? { t: "err", s: error.message } : { t: "ok", s: "재설정 메일을 보냈습니다. 메일함을 확인해 주세요." });
  }

  return (
    <main className="auth">
      <div className="card auth-card">
        <div className="auth-head"><Mascot /><h1>비밀번호 찾기</h1></div>
        <form className="stack" onSubmit={submit}>
          <div><label htmlFor="e">회사 이메일</label><input id="e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          {msg && <div className={msg.t === "ok" ? "ok" : "err"}>{msg.s}</div>}
          <button disabled={busy}>재설정 메일 보내기</button>
          <Link href="/login" className="muted" style={{ textAlign: "center" }}>로그인으로 돌아가기</Link>
        </form>
      </div>
    </main>
  );
}
