import {spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import './copy-pdf-assets.mjs';
mkdirSync('dist',{recursive:true});
const processes=[spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--port','8787'],{stdio:'inherit'}),spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1'],{stdio:'inherit'})];
function stop(){for(const p of processes)p.kill('SIGTERM');}
process.on('SIGINT',stop);process.on('SIGTERM',stop);for(const p of processes)p.on('exit',code=>{stop();process.exitCode=code||0});
