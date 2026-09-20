import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('public/gestures/wasm',{recursive:true});
for(const name of ['vision_wasm_module_internal.js','vision_wasm_module_internal.wasm'])await copyFile(`node_modules/@mediapipe/tasks-vision/wasm/${name}`,`public/gestures/wasm/${name}`);
