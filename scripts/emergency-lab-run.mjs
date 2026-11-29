import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const directory='.local/emergency-2026-11-29';mkdirSync(directory,{recursive:true});
const configuration=process.argv[2]?JSON.parse(readFileSync(process.argv[2])):[{fixtureId:'ru-native-02',sourceLanguage:'ru',adapter:'baseline',voice:false,prompt:'current',noiseReduction:'near_field',gain:1}];
const cases=Array.isArray(configuration)?configuration:[configuration],browser=await chromium.launch(),reports=[];
try{for(const [index,config]of cases.entries()){
 const context=await browser.newContext({viewport:{width:1200,height:1000},permissions:['microphone']});const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(process.env.LAB_ORIGIN||'http://127.0.0.1:8791');await page.waitForFunction(()=>window.emergencyLab?.fixtures().length>0);
 await page.evaluate(config=>{document.getElementById('start').onclick=()=>{window.labPromise=window.emergencyLab.run(config);};},config);
 await page.getByRole('button',{name:'Start input',exact:true}).click();const result=await page.evaluate(()=>window.labPromise);result.browserErrors=errors;reports.push(result);
 const name=config.name||`${config.fixtureId||'microphone'}-${config.adapter||'baseline'}-${config.noiseReduction||'near_field'}-${config.gain||1}-${index}`;writeFileSync(`${directory}/${name}.json`,JSON.stringify(result,null,2));await page.screenshot({path:`${directory}/${name}.png`,fullPage:true});
 if(config.voice){const samples=await page.evaluate(()=>window.emergencyLab.audioSamples()),buffer=Buffer.alloc(44+samples.length*2);buffer.write('RIFF');buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);buffer.writeUInt32LE(24000,24);buffer.writeUInt32LE(48000,28);buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(buffer.length-44,40);samples.forEach((v,i)=>buffer.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(v*32768))),44+i*2));writeFileSync(`${directory}/${name}.wav`,buffer);}
 console.log(JSON.stringify({name,status:result.status,metrics:result.metrics,errors}));await context.close();
}writeFileSync(directory+'/latest-matrix.json',JSON.stringify(reports,null,2));}finally{await browser.close();}
