import {useContext,useEffect,useRef,useState} from 'react';
import {UNSAFE_NavigationContext} from 'react-router-dom';
// Keep the editor mounted: a browser Back/hash change cannot destroy its draft.
export default function useConfigurationGuard(dirty,active){
 const routing=useContext(UNSAFE_NavigationContext),[pending,setPending]=useState(null);
 const current=useRef({dirty,active});current.current={dirty,active};
 useEffect(()=>{
  const nav=routing?.navigator;if(!nav)return;
  const push=nav.push,replace=nav.replace;
  const intercept=original=>(...args)=>{if(current.current.dirty&&current.current.active)setPending(()=>()=>original.apply(nav,args));else original.apply(nav,args);};
  nav.push=intercept(push);nav.replace=intercept(replace);
  return()=>{nav.push=push;nav.replace=replace;};
 },[routing]);
 useEffect(()=>{
  let previous=window.location.hash;
  const pop=()=>{const next=window.location.hash;
   if(current.current.dirty&&previous.includes('/operation-settings')&&!next.includes('/operation-settings')){
    window.history.replaceState(null,'',previous);window.dispatchEvent(new PopStateEvent('popstate'));
    setPending(()=>()=>{window.location.hash=next;});
   }else previous=next;
  };
  const unload=e=>{if(current.current.dirty){e.preventDefault();e.returnValue='';}};
  window.addEventListener('hashchange',pop);window.addEventListener('beforeunload',unload);
  return()=>{window.removeEventListener('hashchange',pop);window.removeEventListener('beforeunload',unload);};
 },[]);
 return {pending,cancel:()=>setPending(null),leave:()=>{const action=pending;setPending(null);current.current.dirty=false;action?.();}};
}
