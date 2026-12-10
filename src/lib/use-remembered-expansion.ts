"use client";
import { useEffect, useState } from "react";
export default function useRememberedExpansion(uid: string, section: string): [boolean, (next: boolean) => void] {
  const key = uid ? `dcflow.ticket.expansion.v1:${uid}:${section}` : "";
  const [preference, setPreference] = useState<{key:string;value:boolean}>({key:"",value:false});
  useEffect(() => { let value=false; try { if(key) value=localStorage.getItem(key)==="true"; } catch {} setPreference({key,value}); }, [key]);
  function setExpanded(next:boolean) { setPreference({key,value:next}); try { if(key) localStorage.setItem(key,String(next)); } catch {} }
  return [preference.key===key ? preference.value : false,setExpanded];
}
