// 뜻은 Meta 권한 문서에서 확인했다(2027-01-01, https://developers.facebook.com/docs/permissions).
const labels: Record<string, string> = {
  threads_basic: "프로필과 글 보기",
  threads_content_publish: "글 올리기",
  threads_manage_insights: "인사이트 보기",
  threads_read_replies: "답글 읽기",
  threads_manage_replies: "답글 관리",
  threads_manage_mentions: "멘션 보기",
  threads_keyword_search: "키워드 검색",
  threads_share_to_instagram: "인스타그램에 공유",
  instagram_basic: "프로필과 게시물 보기",
  instagram_content_publish: "게시물 올리기",
  instagram_manage_insights: "인사이트 보기",
  instagram_manage_comments: "댓글 관리",
  instagram_manage_messages: "메시지 읽기와 답장",
  pages_show_list: "Facebook 페이지 목록 보기",
  pages_read_engagement: "Facebook 페이지 정보 보기",
  business_management: "비즈니스 자산 관리",
  "https://www.googleapis.com/auth/analytics.readonly": "애널리틱스 보기",
  "https://www.googleapis.com/auth/webmasters.readonly": "Search Console 보기",
};
/** 권한 이름을 쉬운 말로 바꾼다. 모르는 이름은 그대로 두지 않고 개수만 알린다. */
export function scopeText(scopes: string[]) {
  const known = [...new Set(scopes.flatMap((s) => labels[s] ?? []))];
  const other = scopes.filter((s) => !labels[s]).length;
  return [...known, ...(other ? ["그 밖의 권한 " + other + "개"] : [])].join(", ");
}
