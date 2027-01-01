import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  q: vi.fn(),
  session: true,
  perm: true,
  owner: true,
  origin: true,
  limit: true,
}));
vi.mock("@/lib/server/db", () => ({ q: state.q, hasDb: () => true }));
vi.mock("@/lib/server/session", () => ({
  verifyAdminSession: async () => state.session,
  hasPerm: () => state.perm,
  isSuperAdmin: () => state.owner,
  adminActor: () => "fixture-editor",
}));
vi.mock("@/lib/server/origin", () => ({ requireOrigin: () => state.origin }));
vi.mock("@/lib/server/ratelimit", () => ({
  rateLimit: () => state.limit,
  clientIp: () => "fixture",
}));
vi.mock("@/lib/server/media-library", () => ({
  ensureMediaLibrarySchema: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { GET, POST } from "@/app/api/admin/media-library/route";
const req = (data: unknown) =>
  new Request("https://urbangangtour.co.ke/api/admin/media-library", {
    method: "POST",
    headers: {
      origin: "https://urbangangtour.co.ke",
      "content-type": "application/json",
    },
    body: JSON.stringify(data),
  });
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    session: true,
    perm: true,
    owner: true,
    origin: true,
    limit: true,
  });
  state.q.mockResolvedValue([
    { id: 1, version: 3, url: "/media/gallery/fixture.png" },
  ]);
});
it("guards all gallery operations server-side and keeps replies private", async () => {
  for (const [key, status] of [
    ["session", 401],
    ["perm", 403],
    ["origin", 403],
    ["limit", 429],
  ] as const) {
    state[key] = false;
    const response = await POST(req({}));
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toContain("no-store");
    state[key] = true;
  }
  expect(state.q).not.toHaveBeenCalled();
});
it("returns explicit photo and folder fields, not contacts or storage secrets", async () => {
  await GET(new Request("https://x.test/api"));
  expect(state.q.mock.calls[0][0]).not.toContain("SELECT *");
  expect(state.q.mock.calls[1][0]).toBe(
    "SELECT id,name,version FROM gallery_folders ORDER BY lower(name),id LIMIT $1",
  );
});
it.each(["photo.publish", "photo.unpublish", "photo.trash", "photo.restore"])(
  "requires owner approval for %s",
  async (action) => {
    state.owner = false;
    expect((await POST(req({ action, id: 1, version: 2 }))).status).toBe(403);
    expect(state.q).not.toHaveBeenCalled();
  },
);
it("uses guarded, audited metadata updates and protects published records from crew", async () => {
  state.owner = false;
  expect(
    (
      await POST(
        req({
          action: "photo.save",
          id: 1,
          version: 2,
          caption: "Original",
          category: "School",
          altText: "Visible scene",
        }),
      )
    ).status,
  ).toBe(200);
  const [sql, args] = state.q.mock.calls[0];
  expect(sql).toContain("version=$2");
  expect(sql).toContain("OR NOT published");
  expect(sql).toContain("INSERT INTO audit_log");
  expect(args.slice(0, 6)).toEqual([
    1,
    2,
    false,
    "Original",
    "School",
    "Visible scene",
  ]);
});
it("removes recoverably without deleting records or original bytes", async () => {
  expect(
    (await POST(req({ action: "photo.trash", id: 1, version: 2 }))).status,
  ).toBe(200);
  expect(state.q.mock.calls[0][0]).toContain(
    "published=false,removed_at=now()",
  );
  expect(state.q.mock.calls[0][0]).not.toMatch(/DELETE|mediaDel/);
  state.q.mockClear();
  await POST(req({ action: "photo.restore", id: 1, version: 2 }));
  expect(state.q.mock.calls[0][0]).toContain("published=false,removed_at=NULL");
});
it("rejects stale mutations and invalid payloads without erasing saved metadata", async () => {
  state.q.mockResolvedValue([]);
  expect(
    (
      await POST(
        req({
          action: "photo.save",
          id: 1,
          version: 2,
          caption: "Edited",
          category: "School",
          altText: "Scene",
        }),
      )
    ).status,
  ).toBe(409);
  state.q.mockClear();
  expect(
    (
      await POST(
        req({
          action: "photo.save",
          id: 1,
          version: 2,
          caption: "Edited",
          category: "School",
          altText: "Scene",
          published: true,
        }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        req({ action: "photo.move", id: 1, version: 2, folderId: "forged" }),
      )
    ).status,
  ).toBe(400);
  expect(state.q).not.toHaveBeenCalled();
});
it("creates a stable folder without altering photo publication", async () => {
  await POST(req({ action: "folder.create", name: "Tour archive" }));
  const [sql, args] = state.q.mock.calls[0];
  expect(args[0]).toMatch(/^[a-f0-9-]{36}$/);
  expect(args[1]).toBe("Tour archive");
  expect(sql).not.toContain("UPDATE gallery_photos");
});

const windowReq=(query='')=>new Request('https://urbangangtour.co.ke/api/admin/media-library?window=1'+query);
it('requires actual owner/crew authorization before any paged reads',async()=>{
 state.session=false;expect((await GET(windowReq())).status).toBe(401);state.session=true;state.perm=false;
 expect((await GET(windowReq())).status).toBe(403);expect(state.q).not.toHaveBeenCalled();
});
it('rejects invalid cursor, search, view and folder before querying',async()=>{
 for(const qs of ['&after=broken','&after=0:0','&after=2147483648:1','&view=legacy','&folder=unknown','&q='+('x'.repeat(101))]){
  expect((await GET(windowReq(qs))).status).toBe(400)
 }
 expect(state.q).not.toHaveBeenCalled();
});
it('returns exact bounded cursor windows and preserved database collection order for 10k synthetic records',async()=>{
 // Fake q reproduces SQL contract, not a real planner/throughput measurement.
 const input=Array.from({length:10000},(_,i)=>({id:i+1,sort_order:i===9999?null:Math.floor(i/4)-100,caption:'Fixture',published:i%2===0}));
 state.q.mockImplementation(async(sql:string,args:any[])=>{
  if(sql.includes('gallery_folders')){expect(args).toEqual([501]);return []}
  expect(sql).toContain('ORDER BY (sort_order IS NULL),coalesce(sort_order,0),id LIMIT $8');
  expect(args[7]).toBe(41);
  const [hasCursor,isNull,sort,id]=args;
  return input.filter(r=>!hasCursor||(isNull?r.sort_order===null&&r.id>id:r.sort_order===null||r.sort_order>sort||r.sort_order===sort&&r.id>id)).slice(0,41);
 });
 const ids:number[]=[];let next:string|null=null, pages=0;
 do{
  const res=await GET(windowReq(next===null?'':'&after='+encodeURIComponent(next)));expect(res.status).toBe(200);
  const data=await res.json();expect(data.window).toBe(1);expect(data.rows.length).toBeLessThanOrEqual(40);
  ids.push(...data.rows.map((x:any)=>x.id));next=data.next;pages++;
 }while(next!==null&&pages<252);
 expect(ids).toEqual(input.map(x=>x.id));expect(new Set(ids).size).toBe(10000);expect(pages).toBe(250);
});
it('binds global search/view/folder to the SQL window without widening scope',async()=>{
 state.owner=false;state.q.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
 const folder='123e4567-e89b-42d3-a456-426614174000';
 const res=await GET(windowReq('&view=private&folder='+folder+'&q=School&after=n:3'));expect(res.status).toBe(200);
 const [sql,args]=state.q.mock.calls[0];expect(sql).toContain('removed_at IS NULL');expect(sql).toContain('folder_id::text=$6');expect(sql).toContain('strpos(lower(concat_ws');
 expect(args).toEqual([true,true,0,3,'private',folder,'School',41]);expect((await res.json()).canPublish).toBe(false);
});
it('fails closed if legacy client would silently truncate or folder catalogue exceeds limit',async()=>{
 state.q.mockResolvedValueOnce(Array.from({length:41},(_,i)=>({id:i+1,sort_order:0})));
 expect((await GET(new Request('https://urbangangtour.co.ke/api/admin/media-library'))).status).toBe(409);
 state.q.mockResolvedValueOnce([]).mockResolvedValueOnce(Array.from({length:501},()=>({id:'fixture'})));
 expect((await GET(windowReq())).status).toBe(503);
});
