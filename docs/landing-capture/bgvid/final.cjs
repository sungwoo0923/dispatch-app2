const { chromium } = require('playwright'); const fs=require('fs'); const { execFileSync } = require('child_process');
const OUT=require('path').resolve(__dirname,'../../../landing-site/video');
(async () => { const b = await chromium.launch(); const [W,H,FPS]=[1920,1080,24];
 for (const [page,m,name] of process.argv.slice(2).map(a=>a.split(':'))) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.goto(`file://${__dirname}/${page}?m=${m}&w=${W}&h=${H}`); await p.waitForFunction(()=>window.ready,{timeout:30000});
  const dir=`F_${m}`; fs.rmSync(dir,{recursive:true,force:true}); fs.mkdirSync(dir);
  const T = await p.evaluate(()=>window.T);
  for (let i=0;i<T*FPS;i++){ await p.evaluate((t)=>draw(t), i/FPS); await p.screenshot({path:`${dir}/${String(i).padStart(4,'0')}.jpg`, type:'jpeg', quality:92}); }
  execFileSync('ffmpeg',['-y','-loglevel','error','-framerate',String(FPS),'-i',`${dir}/%04d.jpg`,'-c:v','libx264','-preset','slow','-profile:v','high','-pix_fmt','yuv420p','-crf',process.env.CRF||'26','-an','-movflags','+faststart',`${OUT}/${name}.mp4`]);
  execFileSync('ffmpeg',['-y','-loglevel','error','-i',`${dir}/0000.jpg`,'-q:v','5',`${OUT}/${name}.jpg`]);
  console.log(name, (fs.statSync(`${OUT}/${name}.mp4`).size/1e6).toFixed(2)+'MB'); await p.close(); }
 await b.close(); })();
