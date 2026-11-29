import {env} from './env.mjs';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
const root='.local/refinement-2026-11-29',dir=root+'/fixtures';mkdirSync(dir,{recursive:true});
const languages={en:'English',ps:'Pashto',ru:'Russian',pl:'Polish',hi:'Hindi','fa-AF':'Dari / Afghan Persian',ml:'Malayalam'};
const sentences=[
 'Please increase the logo by fifteen percent. The blue colour is approved.',
 'Do not approve the blue packaging yet. We still need three samples.',
 'Sara will send twelve samples on December fourth.',
 'The revised price is forty-seven dollars and fifty cents per unit.',
 'Reduce the quantity from two hundred to one hundred and eighty boxes.',
 'Ahmed has not approved the purchase order. Please wait until Monday.',
 'The GTI product code is A seventeen. Keep that code unchanged.',
 'Our meeting begins at nine thirty in the morning, Dubai time.',
 'The shipment was delayed by two days, not two weeks.',
 'Please change only the label. Do not change the bottle size.',
 'We need six red samples and four green samples before Friday.',
 'The design is acceptable, but the final cost is still uncertain.',
 'Can Natalia confirm whether the material is available in Moscow?',
 'The next review is on December twelfth at three in the afternoon.',
 'The order includes fifteen cartons, each containing twenty-four units.',
 'Please make the product name larger and leave the warning clearly visible.',
 'If the test fails, stop production and notify the quality manager.',
 'We have received the invoice, but we have not made the payment.',
 'The delivery address is in Dubai. The billing address is in Kabul.',
 'Thank you. We agree on the quantity, but we have not agreed on the deadline.'
];
const headers={Authorization:`Bearer ${env.OPENAI_API_KEY}`,...(env.OPENAI_PROJECT_ID?{'OpenAI-Project':env.OPENAI_PROJECT_ID}:{}),'Content-Type':'application/json'};
function wav(pcm){const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(36+pcm.length,4);h.write('WAVE',8);h.write('fmt ',12);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(24000,24);h.writeUInt32LE(48000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm]);}
const output=root+'/fixtures.json',manifest=existsSync(output)?JSON.parse(readFileSync(output)): {at:new Date().toISOString(),scope:'Synthetic speech and machine-translated source texts, not native-speaker or physical microphone validation. Same fixed corpus retained before and after.',references:sentences,samples:[]};
for(const code of (process.env.TEST_LANGUAGES||'ps,ru,en,pl,hi,fa-AF,ml').split(',')){
 const count=Number(process.env.TEST_SAMPLE_COUNT||(['ps','ru'].includes(code)?20:5)),language=languages[code],textPath=dir+'/'+code+'-texts.json';let texts;
 if(existsSync(textPath))texts=JSON.parse(readFileSync(textPath));else if(code==='en'){texts=sentences;writeFileSync(textPath,JSON.stringify(texts,null,2));}else{const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers,body:JSON.stringify({model:'gpt-6.2-sol',reasoning:{effort:'low'},store:false,instructions:`Translate each string into ${language} for an international business speech evaluation. Preserve all names, numbers, dates, approvals, negations and uncertainty exactly. Use natural spoken wording in the target script. Return only a JSON array of twenty strings in the same order.`,input:JSON.stringify(sentences)}),signal:AbortSignal.timeout(60000)});const d=await r.json();if(!r.ok)throw new Error('Fixture text HTTP '+r.status+' '+d.error?.code);texts=JSON.parse(d.output.flatMap(o=>o.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('').replace(/^```(?:json)?\s*|\s*```$/g,''));if(texts.length!==sentences.length)throw Error('Fixture text count');writeFileSync(textPath,JSON.stringify(texts,null,2));}
 const jobs=Array.from({length:count},(_,i)=>i);const work=async()=>{while(jobs.length){const index=jobs.shift(),id=`${code}-${String(index).padStart(2,'0')}`,file=dir+'/'+id+'.wav',pace=index%4===3?'fast':'normal',speed=pace==='fast'?1.2:1;
 let pcm;if(existsSync(file))pcm=readFileSync(file).subarray(44);else{const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers,body:JSON.stringify({model:'gpt-4o-mini-tts',voice:index%2?'cedar':'coral',input:texts[index],instructions:`Read the supplied words exactly in ${language}. ${pace==='fast'?'Speak quickly and naturally.':'Speak at a normal conversational pace.'} Do not translate, explain or add words.`,speed,response_format:'pcm'}),signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Fixture speech HTTP '+r.status+' '+id);pcm=Buffer.from(await r.arrayBuffer());writeFileSync(file,wav(pcm));}
 const row={id,code,index,language,text:texts[index],reference:sentences[index],pace,file,durationMs:pcm.length/48};manifest.samples=manifest.samples.filter(x=>x.id!==id);manifest.samples.push(row);writeFileSync(output,JSON.stringify(manifest,null,2));console.log('FIXTURE '+id+' '+Math.round(row.durationMs)+'ms');}};await Promise.all([work(),work(),work()]);
}
