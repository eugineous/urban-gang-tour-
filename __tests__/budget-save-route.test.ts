import {beforeEach,describe,expect,it,vi} from "vitest";
const f=vi.hoisted(()=>({authorized:true,permitted:true,query:vi.fn(),connect:vi.fn(),release:vi.fn(),end:vi.fn(),schema:vi.fn(),audit:vi.fn(),db:vi.fn()}));
vi.mock("@/lib/server/db",()=>({db:f.db,q:vi.fn(),hasDb:()=>true,qSchema:vi.fn()}));
vi.mock("@/lib/server/session",()=>({verifyAdminSession:async()=>f.authorized,isAdmin:()=>f.authorized,isSuperAdmin:()=>false,hasPerm:()=>f.permitted,adminActor:()=>"fixture"}));
vi.mock("@/lib/server/origin",()=>({requireOrigin:()=>true}));
vi.mock("@/lib/server/ops",()=>({ensureOpsSchema:f.schema,opsAudit:f.audit,createNumberedDocument:vi.fn(),LEAD_STAGES:[],DEFAULT_CHECKLIST_TEMPLATE:[]}));
import {POST} from "@/app/api/admin/ops/route";
const data={eventId:7,expectedVersion:3,expectedEventRevision:"100.000000",data:{eventName:"Event",school:"School"}};
const request=(d:any)=>new Request("https://urbangangtour.co.ke/api/admin/ops",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"budget.save",data:d})});
beforeEach(()=>{
 vi.clearAllMocks();f.authorized=true;f.permitted=true;
 f.connect.mockResolvedValue({query:f.query,release:f.release});f.db.mockReturnValue({connect:f.connect,end:f.end});f.end.mockResolvedValue(undefined);
 f.query.mockImplementation(async(sql:string,args:any[])=>{
  if(sql.includes("FOR UPDATE"))return {rows:[{budget_revision:"100.000000"}]};
  if(sql.startsWith("SELECT COALESCE(MAX"))return {rows:[{version:3}]};
  if(sql.startsWith("UPDATE ops_events"))return {rows:[{budget_revision:"101.000000"}]};
  if(sql.startsWith("INSERT INTO ops_budgets"))return {rows:[{id:8,version:args[1],created_at:"2027-01-01"}]};
  return {rows:[]};
 });
});
describe("actual budget save POST",()=>{
 it("rejects unauthenticated and unpermitted saves before any read or mutation",async()=>{
  f.authorized=false;expect((await POST(request(data))).status).toBe(401);
  f.authorized=true;f.permitted=false;expect((await POST(request(data))).status).toBe(403);
  expect(f.schema).not.toHaveBeenCalled();expect(f.db).not.toHaveBeenCalled();expect(f.query).not.toHaveBeenCalled()
 });
 it.each([undefined,null,"","0","3",false,-1,1.5])("rejects invalid version %s before schema or DB",async(version)=>{
  expect((await POST(request({...data,expectedVersion:version}))).status).toBe(428);
  expect(f.schema).not.toHaveBeenCalled();expect(f.db).not.toHaveBeenCalled();expect(f.query).not.toHaveBeenCalled()
 });
 it("commits valid save in transaction and returns exact revision",async()=>{
  const r=await POST(request(data));expect(r.status).toBe(200);expect(await r.json()).toMatchObject({ok:true,eventId:7,row:{version:4},eventRevision:"101.000000"});
  expect(f.query.mock.calls.map(x=>x[0].split(" ")[0])).toEqual(["BEGIN","SELECT","SELECT","UPDATE","INSERT","COMMIT"]);
  expect(f.audit).toHaveBeenCalledTimes(1)
 });
 it("stale latest version returns conflict and rolls back without mutations",async()=>{
  const r=await POST(request({...data,expectedVersion:2}));expect(r.status).toBe(409);
  expect(f.query.mock.calls.map(x=>x[0].split(" ")[0])).toEqual(["BEGIN","SELECT","SELECT","ROLLBACK"]);
  expect(f.audit).not.toHaveBeenCalled();
 });
});
