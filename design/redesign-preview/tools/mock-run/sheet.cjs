const sharp=require('c:/Users/sadiq/Desktop/Website/codesapp/backend/node_modules/sharp');
const fs=require('fs');const dir=process.argv[2];const out=process.argv[3];const names=process.argv.slice(4);
(async()=>{const W=330,H=1100;const parts=[];for(const n of names){const b=await sharp(dir+'/'+n+'.png').resize({width:W}).extract({left:0,top:0,width:W,height:Math.min(H,Math.round((await sharp(dir+'/'+n+'.png').metadata()).height*W/(await sharp(dir+'/'+n+'.png').metadata()).width))}).toBuffer();parts.push(b)}
await sharp({create:{width:(W+8)*parts.length,height:H,channels:3,background:'#888'}}).composite(parts.map((b,i)=>({input:b,left:i*(W+8),top:0}))).png().toFile(out);console.log('ok',out)})();
