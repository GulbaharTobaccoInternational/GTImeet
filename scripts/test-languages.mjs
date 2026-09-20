import {readFileSync,writeFileSync} from 'node:fs';
import WebSocket from 'ws';
import {env as e} from './env.mjs';
const samples=[
['en','English','Please increase the logo by fifteen percent. The blue colour is approved.'],
['pl','Polish','Proszę powiększyć logo o piętnaście procent. Niebieski kolor jest zatwierdzony.'],
['ru','Russian','Пожалуйста, увеличьте логотип на пятнадцать процентов. Синий цвет утверждён.'],
['hi','Hindi','कृपया लोगो का आकार पंद्रह प्रतिशत बढ़ाएँ। नीले रंग को मंज़ूरी दी गई है।'],
['ml','Malayalam','ലോഗോയുടെ വലുപ്പം പതിനഞ്ച് ശതമാനം കൂട്ടണം. നീല നിറം അംഗീകരിച്ചു.'],
['ps','Pashto','مهرباني وکړئ د لوګو اندازه پنځلس سلنه زیاته کړئ. آبي رنګ منظور شوی دی.'],
['fa-AF','Dari','لطفاً اندازهٔ لوگو را پانزده فیصد بزرگ‌تر کنید. رنگ آبی تأیید شده است.'],
['uz','Uzbek','Iltimos, logotipni o‘n besh foizga kattalashtiring. Ko‘k rang tasdiqlandi.'],
['kk','Kazakh','Логотиптің өлшемін он бес пайызға үлкейтіңіз. Көк түс мақұлданды.'],
['fr','French','Veuillez agrandir le logo de quinze pour cent. La couleur bleue est approuvée.'],
['ar','Arabic','يرجى تكبير الشعار بنسبة خمسة عشر بالمئة. تمت الموافقة على اللون الأزرق.']];
const {a}=JSON.parse(readFileSync('.local/smoke-session.json','utf8'));const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:5173';
async function textTranslate(text,target){const r=await fetch(`${origin}/api/meetings/${a.meeting.id}/translate`,{method:'POST',headers:{Authorization:`Bearer ${a.token}`,'Content-Type':'application/json'},body:JSON.stringify({text,target,final:true})});const data=await r.json();if(!r.ok)throw new Error(`Translation HTTP ${r.status}`);return data;}
async function speech(text,language){const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:`Bearer ${e.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'coral',input:text,instructions:`Read this exact sentence naturally in ${language}. Do not translate it.`,response_format:'pcm'})});if(!r.ok)throw new Error(`Speech fixture HTTP ${r.status}`);return Buffer.from(await r.arrayBuffer());}
async function transcribe(pcm){return new Promise((resolve,reject)=>{let transcript='',firstDelta=null,started=0;const ws=new WebSocket('wss://api.openai.com/v1/realtime?intent=transcription',{headers:{Authorization:`Bearer ${e.OPENAI_API_KEY}`}});const timer=setTimeout(()=>{ws.close();reject(new Error('Transcription timed out'))},45000);let sent=false;
 ws.on('open',()=>ws.send(JSON.stringify({type:'session.update',session:{type:'transcription',audio:{input:{format:{type:'audio/pcm',rate:24000},transcription:{model:'gpt-live-transcribe',delay:'low'},turn_detection:null}}}})));
 ws.on('error',err=>{clearTimeout(timer);reject(new Error('WebSocket connection failed'))});
 ws.on('message',async raw=>{const event=JSON.parse(raw.toString());if(event.type==='session.updated'&&!sent){sent=true;started=Date.now();for(let i=0;i<pcm.length;i+=4800){if(ws.readyState!==WebSocket.OPEN)return;ws.send(JSON.stringify({type:'input_audio_buffer.append',audio:pcm.subarray(i,i+4800).toString('base64')}));await new Promise(r=>setTimeout(r,100));}ws.send(JSON.stringify({type:'input_audio_buffer.commit'}));}if(event.type==='conversation.item.input_audio_transcription.delta'){if(firstDelta===null)firstDelta=Date.now()-started;transcript+=event.delta||'';}if(event.type==='conversation.item.input_audio_transcription.completed'){clearTimeout(timer);ws.close();resolve({transcript:event.transcript||transcript,firstDeltaMs:firstDelta,elapsedMs:Date.now()-started});}if(event.type==='error'){clearTimeout(timer);ws.close();reject(new Error(`Realtime ${event.error?.code||'error'}: ${event.error?.message||''}`));}});
});}
const results=[];for(const [code,language,input] of samples){try{const [outbound,inbound]=await Promise.all([textTranslate(samples[0][2],code),textTranslate(input,'en')]);const pcm=await speech(input,language);const recognized=await transcribe(pcm);const translatedSpeech=await textTranslate(recognized.transcript,'en');results.push({code,language,input,outbound,inbound,...recognized,translatedSpeech,technicalPass:!!outbound.text&&!!inbound.text&&!!recognized.transcript,nativeSpeakerValidated:false});console.log(`PASS ${language}: text both directions; real streaming speech; first partial ${recognized.firstDeltaMs} ms`);}catch(err){results.push({code,language,technicalPass:false,error:err.message,nativeSpeakerValidated:false});console.log(`FAIL ${language}: ${err.message}`);}writeFileSync('.local/language-report.json',JSON.stringify({note:'Synthetic speech fixtures. Transport/script tests only; native-speaker semantic quality is not validated. First-partial timing is transcription only, not end-to-end translated caption latency.',at:new Date().toISOString(),results},null,2));}
if(results.some(x=>!x.technicalPass))process.exitCode=1;
