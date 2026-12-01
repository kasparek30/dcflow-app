import { NextResponse } from 'next/server';
import { adminDb } from '../../admin-db';
import { requireBillingUser, RouteError } from '../_billing-shared';
import { handleTPS } from '../_tps-server';
export const runtime='nodejs';
export async function POST(req:Request) {
  try {
    const db=adminDb(), actor=await requireBillingUser(req,db);
    const body=await req.json().catch(()=>null);
    return NextResponse.json(await handleTPS(db,actor,body),{headers:{'Cache-Control':'no-store'}});
  } catch(e:unknown) {
    if(e instanceof RouteError) return NextResponse.json({ok:false,error:e.message},{status:e.status,headers:{'Cache-Control':'no-store'}});
    console.error('[tps] request failed:',(e as {code?:unknown}|null)?.code??'unknown');
    return NextResponse.json({ok:false,error:'TPS request failed. Check the server log and retry.'},{status:500,headers:{'Cache-Control':'no-store'}});
  }
}
