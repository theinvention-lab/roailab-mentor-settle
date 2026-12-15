"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Mascot from "@/components/Mascot";
import { createClient } from "@/lib/supabase/client";

export default function ResetPage() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setErr("비밀번호는 8자 이상이어야 합니다.");
    const { error } = await createClient().auth.updateUser({ password: pw });
    if (error) return setErr(error.message);
    router.replace("/");
  }
  return (
    <main className="auth">
      <div className="card auth-card">
        <div className="auth-head"><Mascot /><h1>새 비밀번호 설정</h1></div>
        <form className="stack" onSubmit={submit}>
          <div><label htmlFor="p">새 비밀번호</label><input id="p" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
          {err && <div className="err">{err}</div>}
          <button>변경하기</button>
        </form>
      </div>
    </main>
  );
}
