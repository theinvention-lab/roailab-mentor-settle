import { cookies } from "next/headers";

export const TOKEN_COOKIE = "notion_token";
export const STATE_COOKIE = "notion_state";

// 노션 연결 설정에 등록한 리디렉션 URI와 글자까지 같아야 한다.
export const APP_ORIGIN = process.env.APP_URL?.trim() || "https://roailab-mentor-settle-ppsz.vercel.app";
export function redirectUri(_origin?: string) {
  return process.env.NOTION_REDIRECT_URI?.trim() || `${APP_ORIGIN}/api/notion/callback`;
}

/** 로그인한 사람이 노션에서 허락해 준 키(쿠키). 없으면 서버 공용 NOTION_TOKEN. */
export function notionToken(): string | undefined {
  return cookies().get(TOKEN_COOKIE)?.value || process.env.NOTION_TOKEN || undefined;
}

export function notionConnected(): boolean {
  return !!notionToken();
}
