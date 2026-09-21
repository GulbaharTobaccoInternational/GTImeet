/** Send the first token immediately; coalesce subsequent writes without changing their text. */
export function deltaBatcher(write:(delta:string,first:boolean)=>void,windowMs=40){
 let pending='',first=true,timer:ReturnType<typeof setTimeout>|undefined;
 const flush=()=>{clearTimeout(timer);timer=undefined;if(!pending)return;const value=pending;pending='';write(value,first);first=false;};
 return {push(delta:string){if(!delta)return;pending+=delta;if(first)flush();else timer??=setTimeout(flush,windowMs);},flush,cancel(){clearTimeout(timer);timer=undefined;pending='';}};
}
