"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import Mascot from "@/components/Mascot";
import { createClient } from "@/lib/supabase/client";
import { ALLOWED_DOMAINS, isAllowedEmail } from "@/lib/domain";

function Form() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get("error") === "domain" ? `${ALLOWED_DOMAINS.map((d) => "@" + d).join(", ")} 계정만 사용할 수 있습니다.` : "");
  const [info, setInfo] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setInfo("");
    if (!isAllowedEmail(email)) {
      setError(`${ALLOWED_DOMAINS.map((d) => "@" + d).join(", ")} 이메일만 사용할 수 있습니다.`);
      return;
    }
    setBusy(true);
    const supabase = createClient();
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setError(error.message === "Invalid login credentials" ? "이메일 또는 비밀번호가 올바르지 않습니다." : error.message);
      router.replace("/"); router.refresh();
    } else {
      if (password.length < 8) { setBusy(false); return setError("비밀번호는 8자 이상이어야 합니다."); }
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { name }, emailRedirectTo: `${location.origin}/auth/callback` },
      });
      setBusy(false);
      if (error) return setError(error.message);
      if (data.session) { router.replace("/"); router.refresh(); }
      else setInfo("인증 메일을 보냈습니다. 메일의 링크를 누르면 가입이 완료됩니다.");
    }
  }

  return (
    <main className="auth">
      <div className="card auth-card">
        <div className="auth-head">
          <Mascot />
          <h1>멘토정산</h1>
          <div className="muted">멘토 서류 수집 · 섭외비 정산 관리</div>
        </div>
        <div className="tabs" role="tablist">
          <button type="button" className={mode === "in" ? "on" : ""} onClick={() => setMode("in")}>로그인</button>
          <button type="button" className={mode === "up" ? "on" : ""} onClick={() => setMode("up")}>회원가입</button>
        </div>
        <form className="stack" onSubmit={submit}>
          {mode === "up" && (
            <div><label htmlFor="name">이름</label><input id="name" value={name} onChange={(e) => setName(e.target.value)} required /></div>
          )}
          <div><label htmlFor="email">회사 이메일</label>
            <input id="email" type="email" autoComplete="email" placeholder="name@roailab.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <div><label htmlFor="pw">비밀번호</label>
            <input id="pw" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          {error && <div className="err" role="alert">{error}</div>}
          {info && <div className="ok">{info}</div>}
          <button disabled={busy}>{busy ? "처리 중…" : mode === "in" ? "로그인" : "가입하기"}</button>
          {mode === "in" && <Link href="/forgot-password" className="muted" style={{ textAlign: "center" }}>비밀번호를 잊으셨나요?</Link>}
        </form>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><Form /></Suspense>;
}
