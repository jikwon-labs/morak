import "server-only";
import { db } from "./db";

/**
 * 어디에서도 쓰지 않는 것을 확인한 지 일주일이 지난 이미지를 지운다.
 * 이미지 번호가 프로젝트 자료, 작성 중인 글, 공개 미리보기 중 한 곳에라도 적혀 있으면 쓰는 이미지로 본다.
 */
export async function cleanAssets(brand: string) {
  await db().begin(async (sql) => {
    // 글을 저장하는 쪽도 같은 줄을 잠그므로, 확인하는 사이에 다시 쓴 이미지를 지우지 않는다.
    await sql`select 1 from public.brand where id=${brand} for update`;
    await sql`with docs as materialized (
        select state::text as doc from private.studio where brand=${brand}
        union all select draft::text from private.personal where brand=${brand}
        union all select media::text from private.preview where brand=${brand}
      ), seen as (
        select id, exists(select 1 from docs where strpos(doc,asset.id::text)>0) as used from private.asset where brand=${brand}
      )
      update private.asset a set unused=case when seen.used then null else now() end
      from seen where a.id=seen.id and seen.used=(a.unused is not null)`;
    await sql`delete from private.asset where brand=${brand} and unused<now()-interval '7 days'`;
  });
}
