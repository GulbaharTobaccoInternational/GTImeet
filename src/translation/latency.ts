/** Opt-in timing events never include speech text. */
export function latency(stage:string,key:string,values:Record<string,unknown>={}){if(typeof window!=='undefined'&&sessionStorage.getItem('gti.measureLatency')==='1')window.dispatchEvent(new CustomEvent('gti:latency',{detail:{stage,key,at:Date.now(),...values}}));}
