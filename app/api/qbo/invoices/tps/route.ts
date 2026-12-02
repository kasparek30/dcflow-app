import { NextResponse } from 'next/server';
import { adminDb } from '../../admin-db';
import { requireBillingUser, RouteError } from '../_billing-shared';
import { refreshTPSAfterBilling } from '../_tps-automation';
import { handleTPS } from '../_tps-server';
export const runtime='nodejs';
export async function POST(req:Request) {
  try {
    const db=adminDb(), actor=await requireBillingUser(req,db);
    const body=await req.json().catch(()=>null);
    const result=await handleTPS(db,actor,body);
    if(body?.action==='confirm_targets'||body?.action==='save_material_cost') await refreshTPSAfterBilling(db,actor,body.ticketId,false);
    return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}});
  } catch(e:unknown) {
    if(e instanceof RouteError) return NextResponse.json({ok:false,error:e.message},{status:e.status,headers:{'Cache-Control':'no-store'}});
    console.error('[tps] request failed:',(e as {code?:unknown}|null)?.code??'unknown');
    return NextResponse.json({ok:false,error:'TPS request failed. Check the server log and retry.'},{status:500,headers:{'Cache-Control':'no-store'}});
  }
}
