'use client';
import {useCallback,useEffect,useState} from 'react';
import {academyRequest} from './client';
import {PARTICIPANT_ROLES} from '../../src/lib/academy/core';
export function useAcademyEnrollment(uid:string|undefined,role:string|undefined){
 const [state,setState]=useState<{uid:string;role:string;enrolled:boolean;error:string}|null>(null);
 const [revision,setRevision]=useState(0);
 const reload=useCallback(()=>setRevision(n=>n+1),[]);
 const eligible=Boolean(uid&&role&&PARTICIPANT_ROLES.includes(role));
 useEffect(()=>{if(!eligible||!uid||!role)return;let live=true;const check=()=>{academyRequest<{enrolled:boolean}>('access').then(r=>{if(live)setState({uid,role,enrolled:r.enrolled===true,error:''});}).catch(()=>{if(live)setState({uid,role,enrolled:false,error:'Could not verify Academy enrollment. Try again.'});});};check();window.addEventListener('focus',check);window.addEventListener('academy-enrollment-changed',check);return()=>{live=false;window.removeEventListener('focus',check);window.removeEventListener('academy-enrollment-changed',check);};},[eligible,uid,role,revision]);
 const current=state?.uid===uid&&state?.role===role?state:null;
 return {enrolled:eligible&&current?.enrolled===true,loading:eligible&&!current,error:current?.error||'',reload};
}
