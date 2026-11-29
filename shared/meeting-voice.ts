/** Priority outputs exercised with the current Realtime synthesis model; native pronunciation validation remains pending. */
export const meetingVoiceLanguages=new Set(['en','ps','fa-AF','ru','pl','hi','ml']);
export function voiceLanguageAvailable(code:string){return meetingVoiceLanguages.has(code);}
export function voiceLanguageNotice(code:string){return code==='fa-AF'?'AI voice preview. Dari pronunciation needs listener validation.':['ps','ml'].includes(code)?'AI voice preview. Pronunciation needs native-listener validation.':voiceLanguageAvailable(code)?'AI-generated voice. Headphones help prevent echo.':'Translated voice is not verified for this output language. Captions remain available.';}

export type VoiceStreamClientEvent={type:'speak';id:string;text:string;language:string}|{type:'cancel';id:string};
export type VoiceStreamServerEvent={type:'ready';model:string}|{type:'audio';id:string;delta:string}|{type:'done';id:string}|{type:'error';id?:string;message:string};
