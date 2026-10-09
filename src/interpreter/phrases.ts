/** Speech cannot be revised after playback. Release complete clauses or the provider-finalized turn. */
export function phraseBoundary(text:string,final:boolean,_ageMs:number){
 if(final)return text.length;
 const complete=[...text.matchAll(/[.!?۔؟।。](?=\s|$)/gu)].filter(m=>!(m[0]==='.'&&/\d/.test(text[(m.index||0)-1]||'')));
 return complete.length?complete.at(-1)!.index!+1:0;
}
