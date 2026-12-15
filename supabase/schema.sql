-- 로그인 도메인 제한. Supabase > SQL Editor(대상: Database)에 붙여넣고 실행하세요.
-- @roailab.com 이메일만 가입 허용 (서버 측 강제). 여러 번 실행해도 안전합니다.
create or replace function public.enforce_email_domain() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if lower(split_part(new.email, '@', 2)) <> 'roailab.com' then
    raise exception '허용되지 않은 이메일 도메인입니다.';
  end if;
  return new;
end $$;

drop trigger if exists enforce_email_domain on auth.users;
create trigger enforce_email_domain before insert or update of email on auth.users
  for each row execute function public.enforce_email_domain();
