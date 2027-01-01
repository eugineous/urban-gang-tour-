"use client";

// Private commercial workspace for real merchandise sourcing. Supplier names,
// contacts and quotes never leave /api/admin/ops?view=merch, which requires
// ops_merch. Gross guidance is intentionally not called "profit": delivery,
// tax, payment fees and unsaved costs may still change the final result.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {parseProcurement,parseProcurementKey,procurementDigest,procurementSame,quoteSnapshot,orderSnapshot,orderStates,type ProcurementInput,type ProcurementKey} from "@/lib/merch-procurement-contract";
import {
  OC,
  card,
  btn,
  btnDark,
  btnMagenta,
  btnSmall,
  inp,
  label,
  h3,
  td,
  th,
  Chip,
  fmtDate,
  fmtKES,
  opsGet,
  opsPost,
  SearchBox,
  Toast,
  useSearch,
  useToast,
} from "./ui";

type Product = {
  id: string;
  name: string;
  price: number;
  active: boolean;
  inventory_tracked: boolean;
  made_to_order: boolean;
  reorder_point: number | null;
  inventory_move_count: number;
  inventory_on_hand: number;
};
type Supplier = {
  id: number;
  name: string;
  service: string;
  contact_name: string;
  phone: string;
  email: string;
  location: string;
  lead_days: number | null;
  minimum_order: number | null;
  notes: string;
  status: string;
};
type Quote = {
  id: number;
  supplier_id: number | null;
  product_id: string | null;
  supplier_name: string;
  product_name: string;
  retail_price: number | null;
  production_method: string;
  minimum_quantity: number | null;
  unit_cost: number | null;
  setup_cost: number | null;
  valid_until: string | null;
  note: string;
  purchase_order_count: number;
};
type InventoryMove = {
  id: number;
  product_id: string;
  product_name: string;
  variant_id: number | null;
  variant_label: string | null;
  quantity: number;
  move_type: string;
  note: string;
  reference: string;
  created_at: string;
};
type Fulfillment = {
  requested_handoff?: string;
  delivery_fee?: number;
  delivery_address?: {line1:string;city:string;postalCode?:string}|null;
  order_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  items: unknown;
  total: number;
  order_status: string;
  order_created_at: string;
  status: string;
  assignee: string;
  handoff_method: string;
  reference: string;
  note: string;
  updated_at: string | null;
  fulfillment_revision: string | null;
};
type Variant = {
  id: number;
  updated_at?:string|null;
  product_id: string;
  product_name: string;
  label: string;
  sku: string;
  price_adjustment: number;
  active: boolean;
  inventory_move_count: number;
  inventory_on_hand: number;
};
type PurchaseOrder = {
  id: number;
  supplier_id: number | null;
  quote_id: number | null;
  product_id: string | null;
  supplier_name: string;
  product_name: string;
  production_method: string;
  status: string;
  quantity: number | null;
  reference: string;
  note: string;
  updated_at: string;
};

const EMPTY_SUPPLIER = {
  id: null as number | null,
  name: "",
  service: "",
  contactName: "",
  phone: "",
  email: "",
  location: "",
  leadDays: null as number | null,
  minimumOrder: null as number | null,
  notes: "",
  status: "prospect",
};
const EMPTY_QUOTE = {
  id: null as number | null,
  supplierId: null as number | null,
  productId: "",
  productionMethod: "",
  minimumQuantity: null as number | null,
  unitCost: null as number | null,
  setupCost: null as number | null,
  validUntil: "",
  note: "",
};
const EMPTY_STOCK = {
  productId: "",
  variantId: null as number | null,
  moveType: "received",
  quantity: null as number | null,
  reorderPoint: null as number | null,
  note: "",
  reference: "",
};
const EMPTY_FULFILLMENT = {
  orderId: "",
  reportedOn:"",
  expected:{orderStatus:"",status:"",assignee:"",handoffMethod:"",reference:"",note:"",updatedAt:null as string|null},
  status: "new",
  assignee: "",
  handoffMethod: "",
  reference: "",
  note: "",
};
const EMPTY_VARIANT = {
  id: null as string | null,
  expectedFingerprint:null as string|null,
  productId: "",
  label: "",
  sku: "",
  priceAdjustment: 0,
  active: true,
};
const EMPTY_PURCHASE_ORDER = {
  expected: null as ReturnType<typeof orderSnapshot> | null,
  id: null as number | null,
  supplierId: null as number | null,
  quoteId: null as number | null,
  productId: "",
  status: "draft",
  quantity: null as number | null,
  reference: "",
  note: "",
};

function optionalNumber(value: string): number | null {
  return value === "" ? null : Math.max(0, Math.round(Number(value) || 0));
}

export default function MerchDesk() {
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [inventoryMoves, setInventoryMoves] = useState<InventoryMove[]>([]);
  const [fulfillments, setFulfillments] = useState<Fulfillment[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [supplierEdit, setSupplierEdit] = useState<
    typeof EMPTY_SUPPLIER | null
  >(null);
  const [quoteEdit, setQuoteEdit] = useState<typeof EMPTY_QUOTE | null>(null);
  const [stockEdit, setStockEdit] = useState<typeof EMPTY_STOCK | null>(null);
  const [fulfillmentEdit, setFulfillmentEdit] = useState<
    typeof EMPTY_FULFILLMENT | null
  >(null);
  const [variantEdit, setVariantEdit] = useState<typeof EMPTY_VARIANT | null>(
    null,
  );
  const [purchaseOrderEdit, setPurchaseOrderEdit] = useState<
    typeof EMPTY_PURCHASE_ORDER | null
  >(null);
  const [tab, setTab] = useState<
    | "overview"
    | "variants"
    | "production"
    | "fulfilment"
    | "stock"
    | "suppliers"
    | "quotes"
  >("overview");
  const [qy, setQy] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, say] = useToast();
  const [readState, setReadState] = useState<"loading" | "ready" | "error">("loading");
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [readError, setReadError] = useState("");
  const readSequence = useRef(0);
  const mutation = useRef(false);
  const readReady = useRef(false);
  type VariantKey={requestId:string;productId:string;digest:string};
  const variantMarker='ugt.merch.variant.pending.v1';
  const [variantPending,setVariantPending]=useState<VariantKey|null>(null);
  const [variantStorageReady,setVariantStorageReady]=useState(false);
  const variantMounted=useRef(false);
  const parseVariantMarker=(raw:string|null):VariantKey|null=>{if(raw===null)return null;const k=JSON.parse(raw);if(typeof k?.requestId!=="string"||!(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(k.requestId))||typeof k.productId!=="string"||!k.productId||typeof k.digest!=="string"||!(/^[\da-f]{64}$/.test(k.digest)))throw Error("Recovery key invalid");return {requestId:k.requestId,productId:k.productId,digest:k.digest}};
  const readVariantMarker=()=>parseVariantMarker(localStorage.getItem(variantMarker));
  const sameVariantMarker=(a:VariantKey|null,b:VariantKey|null)=>JSON.stringify(a)===JSON.stringify(b);
  const digestVariant=async(input:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),n=>n.toString(16).padStart(2,'0')).join('');
  useEffect(()=>{variantMounted.current=true;try{setVariantPending(readVariantMarker());setVariantStorageReady(true)}catch{setVariantStorageReady(false)}return()=>{variantMounted.current=false}},[]);
  const finishVariant=async(data:any,k:VariantKey,input?:{id:string|null;productId:string;label:string;sku:string;priceAdjustment:number;active:boolean})=>{
   if(!variantMounted.current)return;
   const row=data?.row;
   if(data?.ok!==true||data.variantOperationVersion!==1||data.requestId!==k.requestId||data.digest!==k.digest||!(data.result==="recorded"&&row?.productId===k.productId&&typeof row.id==="string"&&await digestVariant(row)===data.rowFingerprint&&(!input||(input.id===null||input.id===row.id)&&row.label===input.label&&row.sku===input.sku&&row.priceAdjustment===input.priceAdjustment&&row.active===input.active)||data.result==="rejected"&&typeof data.reason==="string"))return say("Variant outcome unconfirmed. Reconcile or retry only the exact draft.");
   try{if(!sameVariantMarker(readVariantMarker(),k))throw Error("Recovery key changed");localStorage.removeItem(variantMarker);setVariantPending(null)}catch{setVariantStorageReady(false);return say("Variant recovery storage unavailable; keep operation for review.")}
   say(data.result==="recorded"?"Variant history confirmed":"Variant rejected: "+data.reason);setVariantEdit(null);await reload();
  };
  const reconcileVariantRecord=async()=>{
   if(!variantPending||!variantStorageReady||mutation.current)return;mutation.current=true;setBusy(true);
   try{const key=readVariantMarker();if(!key||!sameVariantMarker(key,variantPending))throw Error("Recovery key changed");const {status,data}=await opsPost('merchVariant.reconcile',key);if(status===200)await finishVariant(data,key);else say("Variant outcome unconfirmed. Retry only the exact original draft.");}
   catch{say("Variant outcome unconfirmed. No automatic retry.");}finally{mutation.current=false;setBusy(false)}
  };
  type FulfillmentKey={requestId:string;orderId:string;digest:string};
  const fulfillmentMarker='ugt.merch.fulfillment.pending.v1';
  const [fulfillmentPending,setFulfillmentPending]=useState<FulfillmentKey|null>(null);
  const [fulfillmentStorageReady,setFulfillmentStorageReady]=useState(false);
  const fulfillmentMounted=useRef(false);
  const parseFulfillmentMarker=(raw:string|null):FulfillmentKey|null=>{if(raw===null)return null;const k=JSON.parse(raw);if(typeof k?.requestId!=="string"||!(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(k.requestId))||typeof k.orderId!=="string"||!k.orderId||typeof k.digest!=="string"||!(/^[\da-f]{64}$/.test(k.digest)))throw Error("Recovery key invalid");return {requestId:k.requestId,orderId:k.orderId,digest:k.digest}};
  const readFulfillmentMarker=()=>parseFulfillmentMarker(localStorage.getItem(fulfillmentMarker));
  const sameFulfillmentMarker=(a:FulfillmentKey|null,b:FulfillmentKey|null)=>JSON.stringify(a)===JSON.stringify(b);
  const digestFulfillment=async(input:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),n=>n.toString(16).padStart(2,'0')).join('');
  useEffect(()=>{fulfillmentMounted.current=true;try{setFulfillmentPending(readFulfillmentMarker());setFulfillmentStorageReady(true)}catch{setFulfillmentStorageReady(false)}return()=>{fulfillmentMounted.current=false}},[]);
  const finishFulfillment=async(data:any,k:FulfillmentKey,requestedStatus?:string)=>{
   if(!fulfillmentMounted.current)return;
   if(data?.ok!==true||data.fulfillmentOperationVersion!==1||data.requestId!==k.requestId||data.digest!==k.digest||!(data.result==="recorded"&&typeof data.eventId==="string"&&typeof data.status==="string"&&(!requestedStatus||requestedStatus===data.status)||data.result==="rejected"&&typeof data.reason==="string"))return say("Fulfilment outcome unconfirmed. Reconcile or retry only the exact draft.");
   try{if(!sameFulfillmentMarker(readFulfillmentMarker(),k))throw Error("Recovery key changed");localStorage.removeItem(fulfillmentMarker);setFulfillmentPending(null)}catch{setFulfillmentStorageReady(false);return say("Recovery storage unavailable; keep this operation for review.")}
   say(data.result==="recorded"?"Fulfilment history confirmed":"Fulfilment operation rejected: "+data.reason);setFulfillmentEdit(null);await reload();
  };
  const reconcileFulfillmentRecord=async()=>{
   if(!fulfillmentPending||!fulfillmentStorageReady||mutation.current)return;
   mutation.current=true;setBusy(true);
   try{const key=readFulfillmentMarker();if(!key||!sameFulfillmentMarker(key,fulfillmentPending))throw Error("Recovery key changed");const {status,data}=await opsPost('merchFulfillment.reconcile',key);if(status===200)await finishFulfillment(data,key);else say("Fulfilment outcome not confirmed. Retry only the exact original draft.")}
   catch{say("Fulfilment outcome not confirmed. No automatic retry.")}
   finally{mutation.current=false;setBusy(false)}
  };
  type StockKey={requestId:string;productId:string;digest:string};
  const [stockPending,setStockPending]=useState<StockKey|null>(null);
  const [stockStorageReady,setStockStorageReady]=useState(false);
  const procurementMarker='ugt.merch.procurement.pending.v1';
  const [procurementPending,setProcurementPending]=useState<ProcurementKey|null>(null);
  const [procurementStorageReady,setProcurementStorageReady]=useState(false);
  const procurementMounted=useRef(false);
  const getProcurementMarker=()=>{const raw=sessionStorage.getItem(procurementMarker);return raw===null?null:parseProcurementKey(JSON.parse(raw));};
  useEffect(()=>{procurementMounted.current=true;try{setProcurementPending(getProcurementMarker());setProcurementStorageReady(true)}catch{setProcurementStorageReady(false)}return()=>{procurementMounted.current=false}},[]);
  const clearProcurement=(key:ProcurementKey)=>{
    if(!procurementMounted.current)return false;
    try{if(!procurementSame(getProcurementMarker(),key))throw Error("Recovery key changed");sessionStorage.removeItem(procurementMarker);setProcurementPending(null);return true}catch{setProcurementStorageReady(false);say("Unable to verify procurement recovery storage.");return false}
  };
  const checkProcurement=async(data:any,key:ProcurementKey,input?:ProcurementInput)=>{
    if(data?.ok!==true||data.procurementVersion!==1||data.requestId!==key.requestId||data.digest!==key.digest||data.kind!==key.kind)return false;
    if(data.result==='rejected')return data.row===null&&typeof data.reason==='string';
    if(data.result!=='recorded'||data.row?.id==null||typeof data.rowRevision!=='string'||await procurementDigest(data.row)!==data.rowRevision)return false;
    if(!input)return true;
    const {id,updatedAt,...reported}=data.row;
    if(input.kind==='merchQuote.save')return procurementSame(reported,input.quote);
    if(input.kind==='merchPurchaseOrder.save')return (input.id===null||String(id)===input.id)&&procurementSame(reported,input.order);
    const {id:expectedId,updatedAt:oldTime,...expected}=input.expected;
    return String(id)===expectedId&&procurementSame(reported,{...expected,status:'cancelled'});
  };
  const finishProcurement=async(data:any,key:ProcurementKey,success?:()=>void,input?:ProcurementInput)=>{
    if(!procurementMounted.current)return;
    if(!await checkProcurement(data,key,input)||!procurementMounted.current||!clearProcurement(key)){say("Outcome unconfirmed. Reconcile or retry only the exact original draft.");return;}
    if(data.result==='recorded'){say("Procurement record confirmed.");if(success)success();else{setQuoteEdit(null);setPurchaseOrderEdit(null)}}
    else say("Procurement request rejected: "+data.reason+". Review before creating a new operation.");
    await reload();
  };
  const reconcileProcurementRecord=async()=>{
    if(!procurementPending||!procurementStorageReady||mutation.current)return;
    mutation.current=true;setBusy(true);
    try{const key=getProcurementMarker();if(!key||!procurementSame(key,procurementPending))throw Error("Recovery key changed");const {status,data}=await opsPost('merchProcurement.reconcile',key);if(status===200)await finishProcurement(data,key);else say("Procurement outcome unconfirmed. Retry only the exact original request.")}
    catch{say("Procurement outcome unconfirmed. No new request sent.")}
    finally{mutation.current=false;setBusy(false)}
  };
  const mutateProcurement=async(kind:string,draft:object,success:()=>void)=>{
    if(readState!=='ready'||!readReady.current||mutation.current)return;
    if(!procurementStorageReady)return say("Procurement recovery storage unavailable; no request sent.");
    mutation.current=true;setBusy(true);
    try{
      const previous=getProcurementMarker();
      if(procurementPending&&!procurementSame(previous,procurementPending))throw Error("Recovery key changed");
      const raw={...draft,requestId:previous?.requestId??crypto.randomUUID()};
      const canonical=parseProcurement(kind,raw);
      const digest=await procurementDigest(canonical);
      if(!procurementMounted.current)return;
      const key=parseProcurementKey({requestId:raw.requestId,digest,kind});
      if(previous&&!procurementSame(previous,key))return say("An earlier request is unconfirmed. Restore its exact draft or reconcile it first.");
      if(!procurementSame(getProcurementMarker(),previous))throw Error("Recovery key changed");
      sessionStorage.setItem(procurementMarker,JSON.stringify(key));setProcurementPending(key);
      if(!procurementSame(getProcurementMarker(),key)||!procurementMounted.current)throw Error("Recovery key changed");
      const {status,data}=await opsPost(kind,raw);
      if(status===200)await finishProcurement(data,key,success,canonical);
      else say("Procurement outcome unconfirmed: "+(data.error||status)+". Reconcile or retry exact original draft.");
    }catch(error){say(error instanceof Error?error.message:"Procurement request not confirmed.")}
    finally{mutation.current=false;setBusy(false)}
  };
  const stockLockKey='ugt.merch.stock.pending.v1';
  const parseKey=(raw:string|null):StockKey|null=>{
    if(raw===null)return null;
    const k=JSON.parse(raw);
    if(typeof k?.requestId!=="string"||!(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(k.requestId))||typeof k.productId!=="string"||!k.productId||typeof k.digest!=="string"||!(/^[\da-f]{64}$/.test(k.digest)))throw Error("Invalid recovery key");
    return {requestId:k.requestId,productId:k.productId,digest:k.digest};
  };
  useEffect(()=>{try{setStockPending(parseKey(localStorage.getItem(stockLockKey)));setStockStorageReady(true);}catch{setStockStorageReady(false);}},[]);
  const clearConfirmedStock=(key:StockKey)=>{
    try{const stored=parseKey(localStorage.getItem(stockLockKey));if(!stored||stored.requestId!==key.requestId||stored.digest!==key.digest||stored.productId!==key.productId)throw Error("Recovery key changed");localStorage.removeItem(stockLockKey);setStockPending(null);return true;}catch{setStockStorageReady(false);say("Unable to verify and clear recovery storage.");return false;}
  };
  const confirmedResult=(data:any,key:StockKey)=>data?.ok===true&&data.stockOperationVersion===1&&data.requestId===key.requestId&&data.digest===key.digest&&((data.result==="recorded"&&data.row?.id!=null&&data.row.product_id===key.productId)||(data.result==="rejected"&&data.row===null&&typeof data.reason==="string"));
  const reconcilePendingStock=async()=>{
    if(!stockPending||mutation.current||!stockStorageReady)return;
    mutation.current=true;setBusy(true);
    try{
      const {status,data}=await opsPost("merchInventory.reconcile",stockPending);
      if(status===200&&confirmedResult(data,stockPending)&&clearConfirmedStock(stockPending)){
        say(data.result==="recorded"?"Existing stock movement confirmed":"Stock operation durably rejected: "+data.reason);setStockEdit(null);await reload();
      }else say("Outcome still unconfirmed. Re-enter the exact original draft to retry the same operation, or reconcile again.");
    }catch{say("Outcome still unconfirmed. No new movement submitted.");}
    finally{mutation.current=false;setBusy(false);}
  };


  const reload = useCallback(async () => {
    const seq = ++readSequence.current;
    readReady.current = false;
    setReadState("loading");
    setReadError("");
    const { status, data } = await opsGet("merch");
    if (seq !== readSequence.current) return;
    const keys = ["products", "suppliers", "quotes", "inventoryMoves", "fulfillments", "variants", "purchaseOrders"];
    if (status !== 200 || data.error || !keys.every(key => Array.isArray(data[key]) && data[key].every((row: unknown) => row && typeof row === "object" && !Array.isArray(row)))) {
      const message = data.error || "Merchandise records could not be verified.";
      setReadState("error"); setReadError(message); say("Load failed: " + message); return;
    }
    setProducts(
      data.products.map((p: any) => ({ ...p, price: Number(p.price) })),
    );
    setSuppliers(data.suppliers);
    setQuotes(
      data.quotes.map((q: any) => ({
        ...q,
        retail_price: q.retail_price === null ? null : Number(q.retail_price),
        unit_cost: q.unit_cost === null ? null : Number(q.unit_cost),
        setup_cost: q.setup_cost === null ? null : Number(q.setup_cost),
      })),
    );
    setInventoryMoves(
      data.inventoryMoves.map((m: any) => ({
        ...m,
        quantity: Number(m.quantity),
      })),
    );
    setFulfillments(
      data.fulfillments.map((f: any) => ({
        ...f,
        total: Number(f.total),
      })),
    );
    setVariants(
      data.variants.map((v: any) => ({
        ...v,
        price_adjustment: Number(v.price_adjustment),
      })),
    );
    setPurchaseOrders(data.purchaseOrders);
    setHasSnapshot(true); readReady.current = true; setReadState("ready");
  }, [say]);
  useEffect(() => {
    reload();
  }, [reload]);

  const visibleQuotes = useSearch(quotes, qy);
  const visibleFulfillments = useSearch(fulfillments, qy);
  const activeSuppliers = suppliers.filter((s) => s.status === "active").length;
  const quotedProducts = new Set(
    quotes
      .filter((q) => q.unit_cost !== null && q.product_id)
      .map((q) => q.product_id),
  ).size;
  const bestByProduct = useMemo(() => {
    const map = new Map<string, Quote>();
    for (const quote of quotes) {
      if (!quote.product_id || quote.unit_cost === null) continue;
      const current = map.get(quote.product_id);
      if (!current || quote.unit_cost < (current.unit_cost ?? Infinity))
        map.set(quote.product_id, quote);
    }
    return map;
  }, [quotes]);

  const readNotice = (
    <div role={readState === "error" ? "alert" : "status"} style={{ ...card, marginBottom: 8 }}>
      {readState === "ready" ? "Merchandise records verified." : hasSnapshot ? "Last verified merchandise data is stale. Saving is disabled until refreshed." : "Merchandise records are not verified yet."}
      {readState === "loading" ? " Loading…" : readState === "error" ? " " + readError : ""}
      <button style={btnSmall} disabled={busy || readState === "loading"} onClick={reload}>Refresh merchandise</button>
      {!procurementStorageReady&&<div role="alert">Procurement recovery storage unavailable; quote and production mutations are disabled.</div>}
      {procurementPending&&<div role="alert">Procurement request not confirmed: {procurementPending.requestId}. Reconcile or retry the exact original draft only. <button style={btnSmall} disabled={busy||!procurementStorageReady} onClick={reconcileProcurementRecord}>Reconcile procurement</button></div>}
      {!variantStorageReady&&<div role="alert">Variant recovery storage unavailable; variant changes disabled.</div>}
      {variantPending&&<div role="alert">Variant operation unconfirmed: {variantPending.requestId}. <button style={btnSmall} disabled={busy||!variantStorageReady} onClick={reconcileVariantRecord}>Reconcile variant</button></div>}
      {!fulfillmentStorageReady&&<div role="alert">Fulfilment recovery storage unavailable; recording is disabled.</div>}
      {fulfillmentPending&&<div role="alert">Fulfilment operation unconfirmed: {fulfillmentPending.requestId}. Reconcile or retry exact original draft only. <button style={btnSmall} disabled={busy||!fulfillmentStorageReady} onClick={reconcileFulfillmentRecord}>Reconcile fulfilment</button></div>}
      {!stockStorageReady&&<div role="alert">Stock recovery storage is unavailable; new movements are disabled.</div>}
      {stockPending&&<div role="alert">Stock operation not confirmed: {stockPending.requestId}. Only reconcile or retry the exact original movement, never create a new operation. <button style={btnSmall} disabled={busy||!stockStorageReady} onClick={reconcilePendingStock}>Reconcile stock operation</button></div>}
    </div>
  );
  const mutate = async (kind: string, payload: object, success: () => void) => {
    if (readState !== "ready" || !readReady.current || mutation.current) return;
    mutation.current = true; setBusy(true);
    try {
      const { status, data } = await opsPost(kind, payload);
      if (status !== 200 || data.error) say("Change not confirmed: " + (data.error || status));
      else success();
      await reload();
    } finally { mutation.current = false; setBusy(false); }
  };
  const saveSupplier = async () => {
    if (readState !== "ready" || !readReady.current || mutation.current) return;
    if (!supplierEdit?.name.trim()) {
      say("Supplier name is required");
      return;
    }
    await mutate("merchSupplier.save", supplierEdit, () => { say("Supplier saved"); setSupplierEdit(null); });
  };

  const saveQuote = async () => {
    if (readState !== "ready" || !readReady.current || mutation.current) return;
    if (!quoteEdit?.supplierId || !quoteEdit.productId) {
      say("Choose a supplier and product");
      return;
    }
    await mutateProcurement("merchQuote.save", quoteEdit, () => { setQuoteEdit(null); });
  };

  const openVariant=async(v:Variant)=>{
    if(readState!=="ready"||!readReady.current||mutation.current)return;
    mutation.current=true;setBusy(true);const seq=readSequence.current;
    try{
      const {status,data}=await opsGet("merchVariantSnapshot",{id:String(v.id)});
      const row=data?.row;
      if(status!==200||data?.ok!==true||data.variantSnapshotVersion!==1||!row||await digestVariant(row)!==data.fingerprint||!variantMounted.current||seq!==readSequence.current||!readReady.current)return say("Variant revision unavailable. Refresh before editing.");
      if(row.id!==String(v.id)||row.productId!==v.product_id||row.label!==v.label||row.sku!==(v.sku??'')||row.priceAdjustment!==v.price_adjustment||row.active!==v.active||!v.updated_at||new Date(row.revision).toISOString()!==new Date(v.updated_at).toISOString())return say("Variant changed since the list loaded. Refresh before editing.");
      setVariantEdit({id:row.id,productId:row.productId,label:row.label,sku:row.sku,priceAdjustment:row.priceAdjustment,active:row.active,expectedFingerprint:data.fingerprint});
    }catch{say("Variant revision unavailable. Refresh before editing.");}finally{mutation.current=false;setBusy(false)}
  };
  const saveVariant=async(kind:"merchVariant.save"|"merchVariant.delete"="merchVariant.save")=>{
    if(readState!=="ready"||!readReady.current||mutation.current||!variantStorageReady||!variantEdit)return;
    const {id,productId,label,sku,priceAdjustment,expectedFingerprint}=variantEdit,active=kind==="merchVariant.delete"?false:variantEdit.active;
    if(!productId||!label.trim()||label!==label.trim()||[productId,label,sku].some((v,i)=>v.length>[60,100,100][i]||/[\u0000-\u001f\u007f]/.test(v))||!Number.isSafeInteger(priceAdjustment)||Math.abs(priceAdjustment)>1000000||id!==null&&!expectedFingerprint)return say("Review verified variant fields.");
    mutation.current=true;setBusy(true);
    try{const previous=readVariantMarker();if(variantPending&&!sameVariantMarker(previous,variantPending))throw Error("Recovery key changed");
      const requestId=previous?.requestId??crypto.randomUUID(),input={kind,requestId,id,productId,label,sku,priceAdjustment,active,expectedFingerprint};
      const key={requestId,productId,digest:await digestVariant(input)};
      if(!variantMounted.current)return;
      if(previous&&!sameVariantMarker(previous,key))return say("An earlier variant request is unconfirmed. Reconcile or restore the exact original draft.");
      if(!window.confirm(previous?"Retry the exact existing variant operation?":kind==="merchVariant.delete"?"Archive this option? Historical stock and order identity stay unchanged.":"Save this option? Product and label are immutable after creation."))return;
      if(!sameVariantMarker(readVariantMarker(),previous))throw Error("Recovery key changed");
      localStorage.setItem(variantMarker,JSON.stringify(key));if(!sameVariantMarker(readVariantMarker(),key))throw Error("Recovery key not retained");setVariantPending(key);
      const result=await opsPost(kind,input);if(result.status===200)await finishVariant(result.data,key,input);else say("Variant outcome unconfirmed. Reconcile or retry the exact draft.");
    }catch{say("Variant outcome unconfirmed. No automatic retry.");}finally{mutation.current=false;setBusy(false)}
  };

  const savePurchaseOrder = async () => {
    if (readState !== "ready" || !readReady.current || mutation.current) return;
    if (
      !purchaseOrderEdit?.supplierId ||
      !purchaseOrderEdit.quoteId ||
      !purchaseOrderEdit.productId ||
      !purchaseOrderEdit.quantity ||
      purchaseOrderEdit.quantity < 1
    ) {
      say("Choose the verified supplier quote and quantity");
      return;
    }
    try{const quote=quotes.find(q=>Number(q.id)===purchaseOrderEdit.quoteId);if(!quote)return say("Refresh and choose the verified quote.");await mutateProcurement("merchPurchaseOrder.save",{...purchaseOrderEdit,quote:quoteSnapshot(quote)},()=>setPurchaseOrderEdit(null));}catch{say("Quote history could not be verified. No request sent.");}
  };

  if (!hasSnapshot) return <div style={card}><Toast msg={toast} /><h3 style={h3}>MERCHANDISE</h3>{readNotice}</div>;

  if (variantEdit)
    return (
      <div style={card}>
        <Toast msg={toast} />
        {readNotice}
        <h3 style={h3}>VARIANT</h3>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 210px), 1fr))",
          }}
        >
          <div>
            <span style={label}>Product *</span>
            <select
              style={inp}
              value={variantEdit.productId}
              disabled={variantEdit.id!==null}
              onChange={(e) =>
                setVariantEdit({ ...variantEdit, productId: e.target.value })
              }
            >
              <option value="">Choose product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {variantEdit.id!==null?<div><span style={label}>Option label (immutable)</span><input style={inp} value={variantEdit.label} readOnly /></div>:<Field
            title="Option label *"
            value={variantEdit.label}
            set={(label) => {if(variantEdit.id===null)setVariantEdit({...variantEdit,label});}}
            placeholder="Verified size, colour or edition"
          />}
          <Field
            title="SKU"
            value={variantEdit.sku}
            set={(sku) => setVariantEdit({ ...variantEdit, sku })}
            placeholder="Optional internal SKU"
          />
          <div>
            <span style={label}>Price adjustment, KES</span>
            <input
              style={inp}
              type="number"
              value={variantEdit.priceAdjustment}
              onChange={(e) =>
                setVariantEdit({
                  ...variantEdit,
                  priceAdjustment: Math.round(Number(e.target.value) || 0),
                })
              }
            />
          </div>
        </div>
        <Actions
          busy={busy || readState !== "ready" || !variantStorageReady}
          save={()=>saveVariant()}
          cancel={() => setVariantEdit(null)}
        />
        {variantEdit.id!==null&&variantEdit.active&&<button style={btnSmall} disabled={busy||readState!=="ready"||!variantStorageReady} onClick={()=>saveVariant("merchVariant.delete")}>Archive variant</button>}
        {variantEdit.id!==null&&!variantEdit.active&&<label style={{display:"block",marginTop:12}}><input type="checkbox" checked={variantEdit.active} onChange={e=>setVariantEdit({...variantEdit,active:e.target.checked})}/> Reactivate same option</label>}
      </div>
    );

  if (purchaseOrderEdit) {
    const productionLocked =
      purchaseOrderEdit.id !== null;
    const compatibleQuotes = quotes.filter(
      (q) =>
        q.supplier_id === purchaseOrderEdit.supplierId &&
        q.product_id === purchaseOrderEdit.productId,
    );
    return (
      <div style={card}>
        <Toast msg={toast} />
        {readNotice}
        <h3 style={h3}>PRODUCTION ORDER</h3>
        <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
          Link one verified supplier quote to a production instruction. This
          does not approve payment, delivery or stock. Record received units as
          a separate verified stock movement. To close an order as received,
          use the same unique audited receipt reference and exact quantity. New orders begin as drafts and advance one production stage at a time. Existing linked fields and recorded notes are preserved.
        </p>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 210px), 1fr))",
          }}
        >
          <div>
            <span style={label}>Supplier *</span>
            <select
              style={inp}
              value={purchaseOrderEdit.supplierId ?? ""}
              disabled={productionLocked}
              onChange={(e) =>
                setPurchaseOrderEdit({
                  ...purchaseOrderEdit,
                  supplierId: optionalNumber(e.target.value),
                  quoteId: null,
                })
              }
            >
              <option value="">Choose active supplier</option>
              {suppliers
                .filter(
                  (s) =>
                    s.status === "active" ||
                    s.id === purchaseOrderEdit.supplierId,
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <span style={label}>Product *</span>
            <select
              style={inp}
              value={purchaseOrderEdit.productId}
              disabled={productionLocked}
              onChange={(e) =>
                setPurchaseOrderEdit({
                  ...purchaseOrderEdit,
                  productId: e.target.value,
                  quoteId: null,
                })
              }
            >
              <option value="">Choose product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span style={label}>Verified quote *</span>
            <select
              style={inp}
              value={purchaseOrderEdit.quoteId ?? ""}
              disabled={productionLocked}
              onChange={(e) =>
                setPurchaseOrderEdit({
                  ...purchaseOrderEdit,
                  quoteId: optionalNumber(e.target.value),
                })
              }
            >
              <option value="">Choose matching quote</option>
              {compatibleQuotes.map((q) => (
                <option key={q.id} value={q.id}>
                  #{q.id} {q.production_method || "Production method not set"}
                </option>
              ))}
            </select>
          </div>
          <NumberField
            title="Verified quantity *"
            exact
            value={purchaseOrderEdit.quantity}
            set={(quantity) =>
              setPurchaseOrderEdit({ ...purchaseOrderEdit, quantity })
            }
            disabled={productionLocked}
          />
          <div>
            <span style={label}>Production state</span>
            <select
              style={inp}
              value={purchaseOrderEdit.status}
              onChange={(e) =>
                setPurchaseOrderEdit({
                  ...purchaseOrderEdit,
                  status: e.target.value,
                })
              }
            >
              {[
                ["draft", "Draft"],
                ["approved", "Approved"],
                ["sent", "Sent to supplier"],
                ["in_production", "In production"],
                ["received", "Received"],
                ["cancelled", "Cancelled"],
              ].filter(([value])=>!purchaseOrderEdit.expected?value==="draft":value===purchaseOrderEdit.expected.status||!["received","cancelled"].includes(purchaseOrderEdit.expected.status)&&(value==="cancelled"||orderStates.indexOf(value as any)===orderStates.indexOf(purchaseOrderEdit.expected.status as any)+1)).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </div>
          <Field
            title="Supplier reference"
            value={purchaseOrderEdit.reference}
            set={(reference) =>
              setPurchaseOrderEdit({ ...purchaseOrderEdit, reference })
            }
            placeholder="Verified reference, if any"
          />
        </div>
        <div style={{ marginTop: 10 }}>
          <Field
            title="Internal note"
            value={purchaseOrderEdit.note}
            set={(note) => setPurchaseOrderEdit({ ...purchaseOrderEdit, note })}
            placeholder="Scope, proof or handover note"
          />
        </div>
        <Actions
          busy={busy || readState !== "ready" || !procurementStorageReady || !!purchaseOrderEdit.expected&&["received","cancelled"].includes(purchaseOrderEdit.expected.status)}
          save={savePurchaseOrder}
          cancel={() => setPurchaseOrderEdit(null)}
        />
      </div>
    );
  }

  const saveStock = async () => {
    if (readState !== "ready" || !readReady.current || mutation.current) return;
    if (
      !stockEdit?.productId ||
      !stockEdit.quantity ||
      stockEdit.quantity < 1
    ) {
      say("Choose a product and enter the verified quantity");
      return;
    }
    if(!stockStorageReady)return say("Stock recovery storage is unavailable.");
    const p=products.find(p=>p.id===stockEdit.productId),v=stockEdit.variantId===null?null:variants.find(v=>Number(v.id)===stockEdit.variantId&&v.product_id===stockEdit.productId);
    if(!p||stockEdit.variantId!==null&&!v)return say("Refresh the stock record and choose the product again.");
    const expected={tracked:p.inventory_tracked,madeToOrder:p.made_to_order,active:p.active,reorderPoint:p.reorder_point,count:Number(p.inventory_move_count),balance:Number(p.inventory_on_hand),variant:v?{active:v.active,count:Number(v.inventory_move_count),balance:Number(v.inventory_on_hand)}:null};
    if(!Number.isSafeInteger(stockEdit.quantity)||stockEdit.quantity>100000||stockEdit.productId.length>60||stockEdit.reference.length>120||stockEdit.note.length>1000||/[\u0000-\u001f\u007f]/.test(stockEdit.reference)||/[\u0000-\u001f\u007f]/.test(stockEdit.note)||stockEdit.reorderPoint!==null&&(!Number.isSafeInteger(stockEdit.reorderPoint)||stockEdit.reorderPoint<0||stockEdit.reorderPoint>100000))return say("Review movement quantity, reorder point and text fields.");
    if(typeof expected.tracked!=="boolean"||typeof expected.madeToOrder!=="boolean"||typeof expected.active!=="boolean"||expected.reorderPoint!==null&&(!Number.isSafeInteger(expected.reorderPoint)||expected.reorderPoint<0)||!Number.isSafeInteger(expected.count)||expected.count<0||!Number.isSafeInteger(expected.balance)||expected.variant&&(typeof expected.variant.active!=="boolean"||!Number.isSafeInteger(expected.variant.count)||expected.variant.count<0||!Number.isSafeInteger(expected.variant.balance)))return say("Stock source is not verified; refresh before recording.");
    let key:StockKey,payload:any;
    mutation.current=true;setBusy(true);
    try{
      const pending=parseKey(localStorage.getItem(stockLockKey));
      if(stockPending&&(!pending||pending.requestId!==stockPending.requestId||pending.digest!==stockPending.digest))throw Error("Recovery key changed");
      const requestId=pending?.requestId??crypto.randomUUID();
      payload={requestId,productId:stockEdit.productId,variantId:stockEdit.variantId,moveType:stockEdit.moveType,quantity:stockEdit.quantity,reorderPoint:stockEdit.reorderPoint,note:stockEdit.note,reference:stockEdit.reference,expected};
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)))),n=>n.toString(16).padStart(2,'0')).join('');
      key={requestId,productId:payload.productId,digest};
      if(pending&&(pending.digest!==digest||pending.productId!==key.productId)){setStockPending(pending);return say("Draft does not exactly match the pending operation. Reconcile it; no new write submitted.");}
      if(!window.confirm((pending?"Retry the exact existing stock operation? ":"Record this verified physical movement? ")+"Current stock: "+expected.balance+". Quantity: "+stockEdit.quantity+"."))return;
      localStorage.setItem(stockLockKey,JSON.stringify(key));
      const witness=parseKey(localStorage.getItem(stockLockKey));
      if(!witness||witness.requestId!==key.requestId||witness.digest!==key.digest)throw Error("Recovery key not retained");
      setStockPending(key);
      const {status,data}=await opsPost("merchInventory.record",payload);
      if(status===200&&confirmedResult(data,key)&&(data.result==="rejected"||String(data.row.variant_id)===String(payload.variantId)&&Number(data.row.quantity)===(["event_sale","damage"].includes(payload.moveType)?-payload.quantity:payload.quantity)&&data.row.move_type===payload.moveType&&data.row.note===payload.note&&data.row.reference===payload.reference)&&clearConfirmedStock(key)){
        say(data.result==="recorded"?"Stock movement recorded and confirmed":"Stock operation durably rejected: "+data.reason);setStockEdit(null);await reload();
      }else say("Stock outcome unconfirmed. Reconcile or explicitly retry the exact operation.");
    }catch{say("Stock outcome or recovery storage unconfirmed. No automatic retry.");}
    finally{mutation.current=false;setBusy(false);}
  };

  const openFulfillment = async (f:Fulfillment) => {
    if(readState!=="ready"||!readReady.current||mutation.current)return;
    mutation.current=true;setBusy(true);
    const legacySequence=readSequence.current;
    try{
      const result=await opsGet("merchFulfillmentSnapshot",{orderId:f.order_id});
      const d=result.data,observed=d?.snapshot;
      if(result.status!==200||d?.ok!==true||d.fulfillmentSnapshotVersion!==1||d.orderId!==f.order_id||!observed||await digestFulfillment(observed)!==d.fingerprint||!fulfillmentMounted.current||legacySequence!==readSequence.current||!readReady.current)return say("Fulfilment revision unavailable. Refresh merchandise records before editing.");
      const legacyTime=f.updated_at===null?null:new Date(f.updated_at).toISOString();
      const freshTime=observed.updatedAt===null?null:new Date(observed.updatedAt).toISOString();
      const expected={orderStatus:f.order_status,status:f.status,assignee:f.assignee,handoffMethod:f.handoff_method,reference:f.reference,note:f.note,updatedAt:observed.updatedAt};
      if(freshTime!==legacyTime||await digestFulfillment(expected)!==d.fingerprint)return say("Fulfilment changed since the list was loaded. Refresh merchandise records before editing.");
      setFulfillmentEdit({orderId:f.order_id,reportedOn:"",expected,status:f.status,assignee:f.assignee,handoffMethod:f.handoff_method,reference:f.reference,note:f.note});
    }catch{say("Fulfilment revision unavailable. Refresh merchandise records before editing.")}
    finally{mutation.current=false;setBusy(false)}
  };
  const saveFulfillment = async () => {
    if (readState !== "ready" || !readReady.current || mutation.current) return;
    if (!fulfillmentEdit?.orderId) return;
    if(!fulfillmentStorageReady)return say("Fulfilment recovery storage unavailable.");
    const {orderId,status,assignee,handoffMethod,reference,note,reportedOn,expected}=fulfillmentEdit;
    if(expected.updatedAt===undefined||(!expected.orderStatus||!expected.status))return say("Fulfilment revision is unavailable; refresh the source before recording.");
    const needsEvidence=["dispatched","delivered","collected","cancelled"].includes(status);
    if(needsEvidence&&(!assignee.trim()||!reference.trim()||!reportedOn||status==="cancelled"&&!note.trim()))return say("Enter actual reported date, staff and handover or exception evidence.");
    if(status==="collected"&&handoffMethod!=="collection"||["dispatched","delivered"].includes(status)&&!["delivery","courier","other"].includes(handoffMethod))return say("Choose the actual handover method.");
    if([orderId,assignee,reference,note].some((v,i)=>typeof v!=="string"||v.length>[60,120,160,2000][i]||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)))return say("Review fulfilment fields.");
    mutation.current=true;setBusy(true);
    try{
      const previous=readFulfillmentMarker();
      if(fulfillmentPending&&!sameFulfillmentMarker(previous,fulfillmentPending))throw Error("Recovery key changed");
      const requestId=previous?.requestId??crypto.randomUUID();
      const payload={requestId,orderId,status,assignee,handoffMethod,reference,note,reportedOn:needsEvidence?reportedOn:null,expectedFingerprint:await digestFulfillment(expected)};
      const key={requestId,orderId,digest:await digestFulfillment(payload)};
      if(!fulfillmentMounted.current)return;
      if(previous&&!sameFulfillmentMarker(previous,key))return say("An earlier request is unconfirmed. Reconcile or restore its exact draft.");
      if(!window.confirm(previous?"Retry exactly this existing operation?":"Record this staff-reported fulfilment state? No refund, provider action or customer email will be sent."))return;
      if(!sameFulfillmentMarker(readFulfillmentMarker(),previous))throw Error("Recovery key changed");
      localStorage.setItem(fulfillmentMarker,JSON.stringify(key));
      if(!sameFulfillmentMarker(readFulfillmentMarker(),key))throw Error("Recovery key not retained");
      setFulfillmentPending(key);
      const result=await opsPost("merchFulfillment.save",payload);
      if(result.status===200)await finishFulfillment(result.data,key,status);else say("Fulfilment outcome unconfirmed. Reconcile or retry the exact draft only.");
    }catch{say("Fulfilment outcome unconfirmed. No automatic retry.")}
    finally{mutation.current=false;setBusy(false)}
  };

  if (fulfillmentEdit)
    return (
      <div style={card}>
        <Toast msg={toast} />
        {readNotice}
        <h3 style={h3}>FULFILMENT WORK ITEM</h3>
        <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
          Order {fulfillmentEdit.orderId}. Use only confirmed collection or
          dispatch details. Only confirmed delivered or collected merchandise-only orders are completed; dispatch is not delivery. Cancellation does not refund a payment. Terminal work items are immutable.
        </p>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 210px), 1fr))",
          }}
        >
          <div>
            <span style={label}>Work state</span>
            <select
              style={inp}
              value={fulfillmentEdit.status}
              onChange={(e) =>
                setFulfillmentEdit({
                  ...fulfillmentEdit,
                  status: e.target.value,
                })
              }
            >
              {[
                ["new", "New"],
                ["in_production", "In production"],
                ["picking", "Picking"],
                ["packed", "Packed"],
                ["dispatch_ready", "Dispatch ready"],
                ["dispatched", "Dispatched"],
                ["delivered", "Delivered"],
                ["collected", "Collected"],
                ["cancelled", "Cancelled"],
              ].map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </div>
          <Field
            title="Assigned to"
            value={fulfillmentEdit.assignee}
            set={(assignee) =>
              setFulfillmentEdit({ ...fulfillmentEdit, assignee })
            }
            placeholder="Staff member"
          />
          <div>
            <span style={label}>Handover method</span>
            <select
              style={inp}
              value={fulfillmentEdit.handoffMethod}
              onChange={(e) =>
                setFulfillmentEdit({
                  ...fulfillmentEdit,
                  handoffMethod: e.target.value,
                })
              }
            >
              <option value="">Not set</option>
              <option value="collection">Collection</option>
              <option value="delivery">Delivery</option>
              <option value="courier">Courier</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div><span style={label}>Actual handover / exception date</span><input style={inp} type="date" value={fulfillmentEdit.reportedOn} onChange={e=>setFulfillmentEdit({...fulfillmentEdit,reportedOn:e.target.value})}/></div>
          <Field
            title="Reference"
            value={fulfillmentEdit.reference}
            set={(reference) =>
              setFulfillmentEdit({ ...fulfillmentEdit, reference })
            }
            placeholder="Verified handover or tracking reference"
          />
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Internal note</span>
          <textarea
            style={{ ...inp, minHeight: 75 }}
            value={fulfillmentEdit.note}
            onChange={(e) =>
              setFulfillmentEdit({ ...fulfillmentEdit, note: e.target.value })
            }
            placeholder="Packing, collection, dispatch or exception details."
          />
        </div>
        <Actions
          busy={busy || readState !== "ready" || !fulfillmentStorageReady || ["delivered","collected","cancelled"].includes(fulfillmentEdit.expected.status) || fulfillmentEdit.expected.orderStatus==="fulfilled"}
          save={saveFulfillment}
          cancel={() => setFulfillmentEdit(null)}
        />
      </div>
    );

  if (stockEdit)
    return (
      <div style={card}>
        <Toast msg={toast} />
        {readNotice}
        <h3 style={h3}>RECORD VERIFIED STOCK MOVEMENT</h3>
        <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
          The first saved movement turns tracking on for this product. Do not
          enter a guess: this is the operational stock record used after paid
          online orders.
        </p>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 210px), 1fr))",
          }}
        >
          <div>
            <span style={label}>Product *</span>
            <select
              style={inp}
              value={stockEdit.productId}
              onChange={(e) =>
                setStockEdit({
                  ...stockEdit,
                  productId: e.target.value,
                  variantId: null,
                })
              }
            >
              <option value="">Choose product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span style={label}>Variant</span>
            <select
              style={inp}
              value={stockEdit.variantId ?? ""}
              onChange={(e) =>
                setStockEdit({
                  ...stockEdit,
                  variantId: optionalNumber(e.target.value),
                })
              }
              disabled={!stockEdit.productId}
            >
              <option value="">All variants / product-wide</option>
              {variants
                .filter((v) => v.product_id === stockEdit.productId)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <span style={label}>Movement *</span>
            <select
              style={inp}
              value={stockEdit.moveType}
              onChange={(e) =>
                setStockEdit({ ...stockEdit, moveType: e.target.value })
              }
            >
              <option value="opening">Opening count (+)</option>
              <option value="received">Received delivery (+)</option>
              <option value="return">Return (+)</option>
              <option value="event_sale">Event or offline sale (-)</option>
              <option value="damage">Damage or loss (-)</option>
            </select>
          </div>
          <NumberField
            title="Verified quantity *"
            value={stockEdit.quantity}
            set={(quantity) => setStockEdit({ ...stockEdit, quantity })}
          />
          <NumberField
            title="Reorder point"
            value={stockEdit.reorderPoint}
            set={(reorderPoint) => setStockEdit({ ...stockEdit, reorderPoint })}
          />
          <Field
            title="Reference"
            value={stockEdit.reference}
            set={(reference) => setStockEdit({ ...stockEdit, reference })}
            placeholder="GRN, event name, delivery note..."
          />
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Notes</span>
          <textarea
            style={{ ...inp, minHeight: 75 }}
            value={stockEdit.note}
            onChange={(e) =>
              setStockEdit({ ...stockEdit, note: e.target.value })
            }
            placeholder="Verified count, condition, location, or reason."
          />
        </div>
        <Actions
          busy={busy || readState !== "ready" || !stockStorageReady}
          save={saveStock}
          cancel={() => setStockEdit(null)}
        />
      </div>
    );

  if (supplierEdit)
    return (
      <div style={card}>
        <Toast msg={toast} />
        {readNotice}
        <h3 style={h3}>{supplierEdit.id ? "EDIT SUPPLIER" : "NEW SUPPLIER"}</h3>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 210px), 1fr))",
          }}
        >
          <Field
            title="Business name *"
            value={supplierEdit.name}
            set={(name) => setSupplierEdit({ ...supplierEdit, name })}
          />
          <Field
            title="Service"
            value={supplierEdit.service}
            set={(service) => setSupplierEdit({ ...supplierEdit, service })}
            placeholder="Screen print, embroidery, blanks..."
          />
          <Field
            title="Contact name"
            value={supplierEdit.contactName}
            set={(contactName) =>
              setSupplierEdit({ ...supplierEdit, contactName })
            }
          />
          <Field
            title="Phone"
            value={supplierEdit.phone}
            set={(phone) => setSupplierEdit({ ...supplierEdit, phone })}
          />
          <Field
            title="Email"
            value={supplierEdit.email}
            set={(email) => setSupplierEdit({ ...supplierEdit, email })}
          />
          <Field
            title="Location"
            value={supplierEdit.location}
            set={(location) => setSupplierEdit({ ...supplierEdit, location })}
            placeholder="Town / delivery area"
          />
          <NumberField
            title="Lead time, days"
            value={supplierEdit.leadDays}
            set={(leadDays) => setSupplierEdit({ ...supplierEdit, leadDays })}
          />
          <NumberField
            title="Minimum order"
            value={supplierEdit.minimumOrder}
            set={(minimumOrder) =>
              setSupplierEdit({ ...supplierEdit, minimumOrder })
            }
          />
          <div>
            <span style={label}>Status</span>
            <select
              style={inp}
              value={supplierEdit.status}
              onChange={(e) =>
                setSupplierEdit({ ...supplierEdit, status: e.target.value })
              }
            >
              {["prospect", "active", "paused", "archived"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Notes</span>
          <textarea
            style={{ ...inp, minHeight: 75 }}
            value={supplierEdit.notes}
            onChange={(e) =>
              setSupplierEdit({ ...supplierEdit, notes: e.target.value })
            }
            placeholder="Quote source, artwork constraints, delivery terms. Enter verified facts only."
          />
        </div>
        <Actions
          busy={busy || readState !== "ready"}
          save={saveSupplier}
          cancel={() => setSupplierEdit(null)}
        />
      </div>
    );

  if (quoteEdit)
    return (
      <div style={card}>
        <Toast msg={toast} />
        {readNotice}
        <h3 style={h3}>
          NEW SUPPLIER QUOTE
        </h3>
        <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
          Record a real written or verbal quote, including its actual source in the note. Existing quotes are retained unchanged. Blank cost fields stay unknown,
          not zero.
        </p>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 210px), 1fr))",
          }}
        >
          <div>
            <span style={label}>Supplier *</span>
            <select
              style={inp}
              value={quoteEdit.supplierId ?? ""}
              onChange={(e) =>
                setQuoteEdit({
                  ...quoteEdit,
                  supplierId: e.target.value ? Number(e.target.value) : null,
                })
              }
            >
              <option value="">Choose supplier</option>
              {suppliers
                .filter((s) => s.status !== "archived")
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <span style={label}>Product *</span>
            <select
              style={inp}
              value={quoteEdit.productId}
              onChange={(e) =>
                setQuoteEdit({ ...quoteEdit, productId: e.target.value })
              }
            >
              <option value="">Choose product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <Field
            title="Production method"
            value={quoteEdit.productionMethod}
            set={(productionMethod) =>
              setQuoteEdit({ ...quoteEdit, productionMethod })
            }
            placeholder="Embroidery, DTF, screen print..."
          />
          <NumberField
            title="Minimum quantity"
            exact
            value={quoteEdit.minimumQuantity}
            set={(minimumQuantity) =>
              setQuoteEdit({ ...quoteEdit, minimumQuantity })
            }
          />
          <NumberField
            title="Unit cost, KES"
            exact
            value={quoteEdit.unitCost}
            set={(unitCost) => setQuoteEdit({ ...quoteEdit, unitCost })}
          />
          <NumberField
            title="One-off setup cost, KES"
            exact
            value={quoteEdit.setupCost}
            set={(setupCost) => setQuoteEdit({ ...quoteEdit, setupCost })}
          />
          <div>
            <span style={label}>Valid until</span>
            <input
              style={inp}
              type="date"
              value={quoteEdit.validUntil}
              onChange={(e) =>
                setQuoteEdit({ ...quoteEdit, validUntil: e.target.value })
              }
            />
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Quote notes</span>
          <textarea
            style={{ ...inp, minHeight: 75 }}
            value={quoteEdit.note}
            onChange={(e) =>
              setQuoteEdit({ ...quoteEdit, note: e.target.value })
            }
            placeholder="What is included, sample status, artwork conditions, delivery."
          />
        </div>
        <Actions
          busy={busy || readState !== "ready" || !procurementStorageReady}
          save={saveQuote}
          cancel={() => setQuoteEdit(null)}
        />
      </div>
    );

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toast msg={toast} />
        {readNotice}
      <div style={card}>
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <h3 style={{ ...h3, marginBottom: 0 }}>MERCH DESK</h3>
          <div style={{ flex: 1 }} />
          <button
            style={btn}
            onClick={() => setSupplierEdit({ ...EMPTY_SUPPLIER })}
          >
            + Supplier
          </button>
          <button
            style={btnMagenta}
            onClick={() => setQuoteEdit({ ...EMPTY_QUOTE })}
          >
            + Quote
          </button>
          <button
            style={btnDark}
            onClick={() => setStockEdit({ ...EMPTY_STOCK })}
          >
            + Stock move
          </button>
        </div>
        <div style={{ fontSize: 12, color: "#666", marginTop: 8 }}>
          Private sourcing and cost workspace. It never changes checkout pricing
          by itself. Set the public retail price in Products only after
          reviewing real quotes.
        </div>
        <div
          style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}
        >
          {(
            [
              "overview",
              "variants",
              "production",
              "fulfilment",
              "stock",
              "suppliers",
              "quotes",
            ] as const
          ).map((t) => (
            <button
              key={t}
              style={{
                ...btnSmall,
                background: tab === t ? OC.magenta : "#fff",
                color: tab === t ? "#fff" : "#111",
                textTransform: "capitalize",
              }}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {tab === "overview" && (
        <>
          <div
            style={{
              display: "grid",
              gap: 14,
              gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 180px), 1fr))",
            }}
          >
            <Metric
              value={String(products.filter((p) => p.active).length)}
              label="Active products"
            />
            <Metric value={String(activeSuppliers)} label="Active suppliers" />
            <Metric
              value={`${quotedProducts} / ${products.length}`}
              label="Products with a unit quote"
            />
            <Metric
              value={String(products.filter((p) => p.inventory_tracked).length)}
              label="Products being tracked"
            />
            <Metric
              value={String(
                fulfillments.filter(
                  (f) =>
                    !["delivered", "collected", "cancelled"].includes(
                      f.status,
                    ),
                ).length,
              )}
              label="Open fulfilment work"
            />
          </div>
          <div style={card}>
            <h3 style={h3}>PRICE READINESS</h3>
            <div style={{ fontSize: 12, color: "#666", marginBottom: 8 }}>
              Best recorded unit quote versus live retail. This is gross
              guidance only, not final profit.
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    {[
                      "product",
                      "retail",
                      "best recorded quote",
                      "gross before other costs",
                      "supplier",
                    ].map((c) => (
                      <th key={c} style={th}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => {
                    const quote = bestByProduct.get(p.id);
                    const gross =
                      quote?.unit_cost !== null &&
                      quote?.unit_cost !== undefined
                        ? p.price - quote.unit_cost
                        : null;
                    return (
                      <tr key={p.id}>
                        <td style={td}>
                          <b>{p.name}</b>
                        </td>
                        <td style={td}>{fmtKES(p.price)}</td>
                        <td style={td}>
                          {quote ? (
                            fmtKES(quote.unit_cost)
                          ) : (
                            <Chip
                              text="quote needed"
                              bg="#FDF2D9"
                              color={OC.orange}
                            />
                          )}
                        </td>
                        <td
                          style={{
                            ...td,
                            color:
                              gross !== null && gross < 0 ? OC.red : OC.green,
                            fontWeight: 800,
                          }}
                        >
                          {gross === null ? "Unknown" : fmtKES(gross)}
                        </td>
                        <td style={td}>{quote?.supplier_name || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      {tab === "variants" && (
        <div style={card}>
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <h3 style={{ ...h3, marginBottom: 0 }}>
              PRODUCT VARIANTS ({variants.length})
            </h3>
            <div style={{ flex: 1 }} />
            <button
              style={btnMagenta}
              onClick={() => setVariantEdit({ ...EMPTY_VARIANT })}
            >
              + Variant
            </button>
          </div>
          <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
            Enter verified size, colour or edition options. Customer pricing is
            server-verified. Product and option label are permanent because paid order records reference them. Archive an option instead of moving or renaming it.
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  {[
                    "product",
                    "option",
                    "SKU",
                    "price adjustment",
                    "variant stock",
                    "state",
                    "",
                  ].map((c) => (
                    <th key={c} style={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {variants.map((v) => (
                  <tr key={v.id}>
                    <td style={td}>{v.product_name}</td>
                    <td style={td}>
                      <b>{v.label}</b>
                    </td>
                    <td style={td}>{v.sku || "—"}</td>
                    <td style={td}>
                      {v.price_adjustment
                        ? `${v.price_adjustment > 0 ? "+" : ""}${fmtKES(v.price_adjustment)}`
                        : "Base price"}
                    </td>
                    <td style={td}>
                      {v.inventory_move_count
                        ? v.inventory_on_hand
                        : "Not tracked"}
                    </td>
                    <td style={td}>
                      <Chip text={v.active ? "active" : "retired"} />
                    </td>
                    <td style={td}>
                      <button
                        style={btnSmall}
                        disabled={busy||readState!=="ready"}
                        onClick={()=>openVariant(v)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {!variants.length && (
                  <tr>
                    <td style={td} colSpan={7}>
                      No variants yet. Add a verified option when the physical
                      product has one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {tab === "production" && (
        <div style={card}>
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
              marginBottom: 10,
            }}
          >
            <h3 style={{ ...h3, marginBottom: 0 }}>
              PRODUCTION ORDERS ({purchaseOrders.length})
            </h3>
            <div style={{ flex: 1 }} />
            <button
              style={btnMagenta}
              onClick={() => setPurchaseOrderEdit({ ...EMPTY_PURCHASE_ORDER })}
            >
              + Production order
            </button>
          </div>
          <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
            An auditable production handover, tied to an existing supplier
            quote. It does not create a payment or increase stock automatically.
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  {["product", "supplier", "quote method", "quantity", "state", "reference", "updated", ""].map(
                    (c) => (
                      <th key={c} style={th}>
                        {c}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {purchaseOrders.map((po) => (
                  <tr key={po.id}>
                    <td style={td}><b>{po.product_name || "Retained product"}</b></td>
                    <td style={td}>{po.supplier_name || "Retained supplier"}</td>
                    <td style={td}>{po.production_method || "—"}</td>
                    <td style={td}>{po.quantity ?? "—"}</td>
                    <td style={td}><Chip text={po.status.replaceAll("_", " ")} /></td>
                    <td style={td}>{po.reference || "—"}</td>
                    <td style={td}>{fmtDate(po.updated_at)}</td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: 5 }}>
                        <button
                          style={btnSmall}
                          onClick={()=>{
                            try{setPurchaseOrderEdit({
                              id: po.id,
                              expected: orderSnapshot(po),
                              supplierId: po.supplier_id,
                              quoteId: po.quote_id,
                              productId: po.product_id || "",
                              status: po.status,
                              quantity: po.quantity,
                              reference: po.reference,
                              note: po.note,
                            })}catch{say("Production order history is incomplete; no mutation is available.")}
                          }}
                        >
                          Open
                        </button>
                        {po.status !== "received" && po.status !== "cancelled" && (
                          <button
                            style={{ ...btnSmall, background: "#111", color: "#fff" }}
                            disabled={busy || readState !== "ready"}
                            onClick={async () => {
                              if (readState !== "ready" || !readReady.current || mutation.current) return;
                              if (!confirm("Cancel this production order?")) return;
                              try{await mutateProcurement("merchPurchaseOrder.cancel", {expected:orderSnapshot(po)}, () => {});}catch{say("Production order could not be verified.");}
                            }}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!purchaseOrders.length && (
                  <tr>
                    <td style={td} colSpan={8}>
                      No production orders yet. Add one only after recording a verified supplier quote.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {tab === "fulfilment" && (
        <div style={card}>
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
              marginBottom: 10,
            }}
          >
            <h3 style={{ ...h3, marginBottom: 0 }}>
              FULFILMENT QUEUE ({fulfillments.length})
            </h3>
            <div style={{ flex: 1 }} />
            <SearchBox
              value={qy}
              onChange={setQy}
              placeholder="Search order or customer..."
            />
          </div>
          <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
            Paid merchandise orders only. This is an internal work queue, not a
            promise of a courier, collection time, or tracking number.
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  {[
                    "order",
                    "customer",
                    "items",
                    "work state",
                    "handover",
                    "assignee",
                    "",
                  ].map((c) => (
                    <th key={c} style={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleFulfillments.map((f) => {
                  const items =
                    typeof f.items === "string"
                      ? JSON.parse(f.items || "[]")
                      : Array.isArray(f.items)
                        ? f.items
                        : [];
                  return (
                    <tr key={f.order_id}>
                      <td style={td}>
                        <b>{f.order_id}</b>
                        <div style={{ fontSize: 11, color: "#777" }}>
                          {fmtDate(f.order_created_at)}
                        </div>
                      </td>
                      <td style={td}>
                        {f.customer_name || "—"}
                        <div style={{ fontSize: 11, color: "#777" }}>
                          {f.customer_phone || f.customer_email || "No contact"}
                        </div>
                      </td>
                      <td style={td}>
                        {items
                          .map((i: any) => `${i.name || i.id} × ${i.qty}`)
                          .join(", ") || "—"}
                      </td>
                      <td style={td}>
                        <Chip text={f.status.replace("_", " ")} />
                      </td>
                      <td style={td}>
                        {f.handoff_method || f.requested_handoff || "Not set"}
                        {f.delivery_address&&<div style={{fontSize:12,marginTop:6}}><strong>Delivery address</strong><br/>{f.delivery_address.line1}<br/>{f.delivery_address.city} {f.delivery_address.postalCode||""}<br/>Fee: KES {Number(f.delivery_fee||0).toLocaleString()}</div>}
                        <div style={{ fontSize: 11, color: "#777" }}>
                          {f.reference || ""}
                        </div>
                      </td>
                      <td style={td}>{f.assignee || "Unassigned"}</td>
                      <td style={td}>
                        <button
                          style={btnSmall}
                          disabled={busy||readState!=="ready"}
                          onClick={()=>openFulfillment(f)}
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!visibleFulfillments.length && (
                  <tr>
                    <td style={td} colSpan={7}>
                      {fulfillments.length
                        ? "No work items match your search."
                        : "No paid merchandise orders are waiting for fulfilment."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {tab === "stock" && (
        <>
          <div style={card}>
            <h3 style={h3}>STOCK READINESS</h3>
            <div style={{ fontSize: 12, color: "#666", marginBottom: 8 }}>
              Untracked means no verified opening or delivery count has been
              recorded. It is not the same as zero stock. Made-to-order products
              are manufactured after purchase and never deduct ready stock.
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    {[
                      "product / variant",
                      "on hand",
                      "reorder point",
                      "state",
                      "history",
                    ].map((c) => (
                      <th key={c} style={th}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => {
                    const needsReorder =
                      p.inventory_tracked &&
                      p.reorder_point !== null &&
                      p.inventory_on_hand <= p.reorder_point;
                    return (
                      <tr key={p.id}>
                        <td style={td}>
                          <b>{p.name}</b>
                        </td>
                        <td style={{ ...td, fontWeight: 800 }}>
                          {p.made_to_order?"Made to order":p.inventory_tracked
                            ? p.inventory_on_hand
                            : "Not tracking"}
                        </td>
                        <td style={td}>
                          {p.inventory_tracked
                            ? (p.reorder_point ?? "Not set")
                            : "—"}
                        </td>
                        <td style={td}>
                          {p.inventory_tracked ? (
                            <Chip
                              text={needsReorder ? "reorder review" : "tracked"}
                              bg={needsReorder ? "#FDF2D9" : "#E7F7ED"}
                              color={needsReorder ? OC.orange : OC.green}
                            />
                          ) : (
                            <Chip text={p.made_to_order?"made to order":"not tracking"} />
                          )}
                        </td>
                        <td style={td}>
                          {p.inventory_move_count} movement
                          {p.inventory_move_count === 1 ? "" : "s"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div style={card}>
            <h3 style={h3}>RECENT STOCK ACTIVITY</h3>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    {[
                      "date",
                      "product",
                      "movement",
                      "quantity",
                      "reference",
                      "notes",
                    ].map((c) => (
                      <th key={c} style={th}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {inventoryMoves.map((m) => (
                    <tr key={m.id}>
                      <td style={td}>{fmtDate(m.created_at)}</td>
                      <td style={td}>
                        {m.product_name}
                        {m.variant_label ? `, ${m.variant_label}` : ""}
                      </td>
                      <td style={td}>
                        <Chip text={m.move_type.replace("_", " ")} />
                      </td>
                      <td
                        style={{
                          ...td,
                          fontWeight: 800,
                          color: m.quantity < 0 ? OC.red : OC.green,
                        }}
                      >
                        {m.quantity > 0 ? "+" : ""}
                        {m.quantity}
                      </td>
                      <td style={td}>{m.reference || "—"}</td>
                      <td style={td}>{m.note || "—"}</td>
                    </tr>
                  ))}
                  {!inventoryMoves.length && (
                    <tr>
                      <td style={td} colSpan={6}>
                        No movements yet. Record a verified opening count or
                        delivery when stock is physically confirmed.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      {tab === "suppliers" && (
        <div style={card}>
          <h3 style={h3}>SUPPLIERS ({suppliers.length})</h3>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  {[
                    "supplier",
                    "service",
                    "contact",
                    "lead / minimum",
                    "status",
                    "",
                  ].map((c) => (
                    <th key={c} style={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td style={td}>
                      <b>{s.name}</b>
                      <div style={{ fontSize: 11, color: "#777" }}>
                        {s.location}
                      </div>
                    </td>
                    <td style={td}>{s.service}</td>
                    <td style={td}>
                      {s.contact_name}
                      <div>{s.phone}</div>
                      <div>{s.email}</div>
                    </td>
                    <td style={td}>
                      {s.lead_days ?? "TBD"} days / {s.minimum_order ?? "TBD"}{" "}
                      units
                    </td>
                    <td style={td}>
                      <Chip text={s.status} />
                    </td>
                    <td style={td}>
                      <button
                        style={btnSmall}
                        onClick={() =>
                          setSupplierEdit({
                            id: s.id,
                            name: s.name,
                            service: s.service,
                            contactName: s.contact_name,
                            phone: s.phone,
                            email: s.email,
                            location: s.location,
                            leadDays: s.lead_days,
                            minimumOrder: s.minimum_order,
                            notes: s.notes,
                            status: s.status,
                          })
                        }
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {!suppliers.length && (
                  <tr>
                    <td style={td} colSpan={6}>
                      No suppliers yet. Add verified printer, embroidery and
                      blanks contacts.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {tab === "quotes" && (
        <div style={card}>
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <h3 style={{ ...h3, marginBottom: 0 }}>QUOTES ({quotes.length})</h3>
            <div style={{ flex: 1 }} />
            <SearchBox
              value={qy}
              onChange={setQy}
              placeholder="Search quotes..."
            />
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  {[
                    "product",
                    "supplier",
                    "method",
                    "minimum",
                    "unit cost",
                    "setup",
                    "valid",
                    "",
                  ].map((c) => (
                    <th key={c} style={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleQuotes.map((q) => (
                  <tr key={q.id}>
                    <td style={td}>{q.product_name || "Retained record"}</td>
                    <td style={td}>{q.supplier_name || "Archived supplier"}</td>
                    <td style={td}>{q.production_method}</td>
                    <td style={td}>{q.minimum_quantity ?? "TBD"}</td>
                    <td style={td}>{fmtKES(q.unit_cost)}</td>
                    <td style={td}>{fmtKES(q.setup_cost)}</td>
                    <td style={td}>{fmtDate(q.valid_until)}</td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: 5 }}>
                        <Chip text={Number(q.purchase_order_count||0)>0?"used in production, retained":"historical quote, retained"} />
                        <button style={btnSmall} disabled={busy||readState!=="ready"} onClick={()=>setQuoteEdit({id:null,supplierId:q.supplier_id,productId:q.product_id||"",productionMethod:q.production_method,minimumQuantity:q.minimum_quantity,unitCost:q.unit_cost,setupCost:q.setup_cost,validUntil:"",note:""})}>Record replacement</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!visibleQuotes.length && (
                  <tr>
                    <td style={td} colSpan={8}>
                      {quotes.length
                        ? "No quotes match your search."
                        : "No quotes yet. Add a real supplier quote to compare it safely."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({
  title,
  value,
  set,
  placeholder,
}: {
  title: string;
  value: string;
  set: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <span style={label}>{title}</span>
      <input
        style={inp}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}
function NumberField({
  title,
  value,
  set,
  disabled,
  exact,
}: {
  title: string;
  value: number | null;
  set: (value: number | null) => void;
  disabled?: boolean;
  exact?: boolean;
}) {
  return (
    <div>
      <span style={label}>{title}</span>
      <input
        style={inp}
        type="number"
        min={0}
        disabled={disabled}
        value={value ?? ""}
        onChange={(e) => set(exact?(e.target.value===""?null:Number(e.target.value)):optionalNumber(e.target.value))}
        placeholder="TBD"
      />
    </div>
  );
}
function Actions({
  busy,
  save,
  cancel,
}: {
  busy: boolean;
  save: () => void;
  cancel: () => void;
}) {
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
      <button style={btnMagenta} disabled={busy} onClick={save}>
        Save
      </button>
      <button style={btnDark} onClick={cancel}>
        Cancel
      </button>
    </div>
  );
}
function Metric({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ ...card, textAlign: "center" }}>
      <div style={{ fontFamily: 'inherit', fontSize: 25, color: OC.magenta }}>
        {value}
      </div>
      <div
        style={{
          fontSize: 11,
          color: "#666",
          fontWeight: 800,
          textTransform: "uppercase",
        }}
      >
        {label}
      </div>
    </div>
  );
}
