const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const api=require('../assets/js/textbook-labs.js');
const math=require('../assets/js/textbook-math.js');
const extraction=require('../assets/js/ch05-extraction-lab.js');
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'assets/js/textbook-data.js'),'utf8'),sandbox);
const data=sandbox.window.IAC_TEXTBOOK_DATA;
const params=m=>Object.fromEntries(m.controls.map(c=>[c.key,c.value]));
test('all 18 chapters and every numbered section have a registered activity',()=>{
 let main=0,sub=0;
 for(let n=1;n<=18;n++){
  const content=fs.readFileSync(path.join(root,'docs','ch'+String(n).padStart(2,'0')+'.md'),'utf8');
  for(const m of content.matchAll(/^(#{2,3}) (\d+\.\d+(?:\.\d+)?) .+$/gm)){
   const id=m[2];assert.ok(data[id],'missing data '+id);
   const attr=m[1]==='##'?'data-textbook-lab':'data-textbook-recall';
   assert.ok(content.includes(attr+'="'+id+'"'),'missing markup '+id);
   if(m[1]==='##'){main++;assert.ok(api.models[data[id].mode]);assert.ok(data[id].answer.length>10);}
   else{sub++;assert.ok(data[id].guide.length>40);}
  }
  assert.ok(content.includes('经典来源与近年研究更新'));
  assert.ok(content.includes('本轮新增的可点击参考文献'));
  assert.ok(!content.includes('本节围绕“'));
  assert.ok(!/具体限定了|实现时遵循|本书用/.test(content),'placeholder prose remains in chapter '+n);
 }
 assert.ok(main>=137);assert.ok(sub>=577);assert.equal(Object.keys(data).length,main+sub);
});
test('specific questions cover the stable data and chemometrics chapters',()=>{
 const q=JSON.parse(fs.readFileSync(path.join(root,'resources/editorial/questions-core-20261206.json'),'utf8'));
 assert.equal(Object.keys(q).length,78);for(const item of Object.values(q)){assert.ok(item.question.length>20);assert.ok(item.answer.length>30);}
});
test('numbered subsections do not share recycled long prose paragraphs',()=>{
 const seen=new Map();
 for(let n=1;n<=18;n++){
  const content=fs.readFileSync(path.join(root,'docs','ch'+String(n).padStart(2,'0')+'.md'),'utf8');
  for(const block of content.split(/(?=^#{1,3} )/m)){
   const heading=block.match(/^### (\d+\.\d+\.\d+) [^\n]+\n/);if(!heading)continue;
   const body=block.slice(heading[0].length).split('<section class="textbook-recall"')[0];
   for(const p of body.split(/\n\s*\n/).map(x=>x.trim()).filter(x=>x.length>100&&!/^(<|\$|\||```)/.test(x))){
    assert.ok(!seen.has(p),'same paragraph recycled in '+seen.get(p)+' and '+heading[1]);seen.set(p,heading[1]);
   }
  }
 }
});
test('all numerical models evaluate at defaults and control endpoints',()=>{
 for(const [name,m]of Object.entries(api.models)){
  const initial=params(m);const cases=[initial];for(const c of m.controls){cases.push({...initial,[c.key]:c.min},{...initial,[c.key]:c.max});}
  for(const p of cases){let r=m.run(p);assert.ok(r.note.length>30,name);assert.ok(r.metrics.length,name);if(r.series)for(const s of r.series)for(const point of s.points)assert.ok(point.every(Number.isFinite),name+' has non-finite plot');for(const [label,v]of r.metrics)if(typeof v==='number'&&!Number.isFinite(v))assert.ok(name==='matrix'&&p.delta===0,label);}
 }
});
test('matrix inverse is disabled at singularity and perturbation is amplified',()=>{
 let singular=api.models.matrix.run({delta:0,error:0.01});assert.equal(singular.metrics[1][1],1);assert.ok(Number.isNaN(singular.metrics[2][1]));
 let a=api.models.matrix.run({delta:0.2,error:0.01}),b=api.models.matrix.run({delta:0.01,error:0.01});assert.ok(Math.abs(b.metrics[2][1]-1)>Math.abs(a.metrics[2][1]-1));
});
test('factor interaction changes the simple slope',()=>{
 const m=api.models.design;assert.equal(m.run({interaction:2,b:-1}).metrics[0][1],-0.8);assert.equal(m.run({interaction:2,b:1}).metrics[0][1],3.2);
});
test('Bayes calculation uses prior and false positives',()=>{
 const r=api.models.bayes.run({base:1,sensitivity:95,specificity:95});assert.ok(Math.abs(r.metrics[1][1]-0.0095/(0.0095+0.0495))<1e-10);
});
test('response-surface stationary points can be maxima, minima or saddles',()=>{
 const m=api.models.response;assert.equal(m.run({qa:-1,qb:-1}).metrics[1][1],'局部最大值');assert.equal(m.run({qa:1,qb:1}).metrics[1][1],'局部最小值');assert.equal(m.run({qa:1,qb:-1}).metrics[1][1],'鞍点');
});
test('math preserves TeX and skips inline and fenced code',()=>{
 const seen=[];const renderer={renderToString:(s,o)=>{seen.push([s,o.displayMode]);return '<math>'+s+'</math>';}};
 const input='公式 $x_1\\in\\{0,1\\}$\n\n$$X=CS^{\\mathrm T}$$\n\n`$raw$`\n\n```python\nprice="$not_math$"\n```';
 const result=math.renderMath(input,renderer);assert.deepEqual(seen,[['x_1\\in\\{0,1\\}',false],['X=CS^{\\mathrm T}',true]]);assert.ok(result.includes('`$raw$`'));assert.ok(result.includes('price="$not_math$"'));
});
test('correlated repeats and redundant modalities do not create independent evidence',()=>{
 const r=api.models.sampling.run({samples:8,rho:0.7});assert.ok(r.metrics[1][1]<80);
 const f=api.models.fusion.run({rho:1,sigma:1});assert.equal(f.metrics[1][1],1);
});
test('no stray light yields ideal absorbance and threshold extremes are meaningful',()=>{
 const r=api.models.spectra.run({stray:0,a:2});assert.ok(Math.abs(r.metrics[1][1]-2)<1e-10);
 const m=api.models.classification;assert.equal(m.run({threshold:0,prevalence:0.2}).metrics[3][1],1);assert.equal(m.run({threshold:1,prevalence:0.2}).metrics[3][1],0);
});
test('world-model error vanishes for the correct dynamics',()=>{
 const r=api.models.world.run({a:0.96,horizon:30});assert.equal(r.metrics[0][1],0);assert.equal(r.metrics[1][1],0);
});
test('existing Python workbook and all legacy labs are retained',()=>{
 const c=fs.readFileSync(path.join(root,'docs/ch02.md'),'utf8');assert.ok(c.includes('assets/labs/python-basics/index.html?embedded=1'));assert.ok(c.includes('ch02-quality-console'));
 assert.ok(fs.existsSync(path.join(root,'assets/labs/python-basics/index.html')));
});
test('ch05 extraction factorial and center repeats reproduce the reported effects',()=>{
 const e=extraction.fitSimplified();
 assert.equal(e.tempAtShort,12);assert.equal(e.tempAtLong,-14);assert.equal(e.averageTemp,-1);
 assert.equal(e.timeAtLow,30);assert.equal(e.timeAtHigh,4);assert.equal(e.averageTime,17);
 assert.equal(e.interaction,-6.5);assert.equal(e.betaA,-0.5);assert.equal(e.betaB,8.5);
 assert.equal(e.cornerMean,59.5);assert.equal(e.centerMean,69);assert.equal(e.centerGap,9.5);assert.equal(e.centerSd,1);
 assert.equal(e.initialRank,5);assert.equal(e.cornersOnlyRank,4);
 // 四角点模型在四角与数据一致，在中心预测 59.5。
 const plane=[e.cornerMean,e.betaA,e.betaB,e.interaction];
 extraction.OBSERVATIONS.filter(o=>o.role==='角点').forEach(o=>assert.ok(Math.abs(extraction.predict(plane,o.temperature,o.time)-o.recovery)<1e-10));
 assert.ok(Math.abs(extraction.predict(plane,55,20)-59.5)<1e-10);
});
test('ch05 extraction axial augmentation identifies the full quadratic and constrained optimum',()=>{
 const f=extraction.fitFull(),target=[69,-0.5,8.5,-6.5,-6,-3.5];
 assert.equal(f.rank,6);assert.equal(f.beta.length,6);
 f.beta.forEach((b,i)=>assert.ok(Math.abs(b-target[i])<1e-9,'beta '+i));
 assert.ok(Math.abs(f.sse-2)<1e-9);
 const s=extraction.stationary(f.beta);assert.ok(s.temperature<40&&s.time>30);assert.equal(s.inside,false);
 const best=extraction.constrainedMaximum(f.beta);
 assert.ok(Math.abs(best.temperature-46.25)<1e-9);assert.ok(Math.abs(best.time-30)<1e-9);assert.ok(Math.abs(best.predicted-76.0416666667)<1e-8);
 const transfer=extraction.transfer(f.beta,65);const byId=Object.fromEntries(transfer.map(x=>[x.id,x]));
 assert.equal(byId['balanced-short'].meets,true);assert.equal(byId['balanced-short'].time,16);assert.ok(byId['balanced-short'].predicted-65<0.1);
 assert.equal(byId['cool-short'].meets,false);assert.equal(byId['hot-short'].meets,false);assert.equal(byId['cool-long'].meets,true);
});
test('ch05 original extraction lab and knowledge SVG are wired into the textbook',()=>{
 const c=fs.readFileSync(path.join(root,'docs/ch05.md'),'utf8');
 assert.ok(c.includes('data-lab="ch05-extraction-design"'));
 assert.ok(c.includes('assets/graphs/ch05-extraction-ccd.svg'));
 assert.ok(c.includes('05_extraction_design.py'));
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');assert.ok(html.includes('assets/js/ch05-extraction-lab.js'));
 const mount=fs.readFileSync(path.join(root,'assets/js/interactive-chapters.js'),'utf8');assert.ok(mount.includes("root.getAttribute('data-lab') === 'ch05-extraction-design'"));assert.ok(mount.includes('window.IAC_CH05.render(root)'));
 const css=fs.readFileSync(path.join(root,'assets/theme.css'),'utf8');assert.ok(css.includes('.extract-svg'));
 ['assets/graphs/ch05-extraction-ccd.svg','code/ch05_exercises/05_extraction_design.py','code/ch05_exercises/extraction_factorial.csv'].forEach(rel=>assert.ok(fs.existsSync(path.join(root,rel)),rel));
});

test('ch05 CSV and interactive observations agree on the 11 runs and 9 conditions',()=>{
 const file=path.join(root,'code/ch05_exercises/extraction_factorial.csv');
 const csv=fs.readFileSync(file,'utf8').trim().split(/\r?\n/).slice(1).map(line=>{
   const [temperature,time,recovery,stage,role]=line.split(',');
   return [+temperature,+time,+recovery,stage,role];
 });
 const roles={'角点':'corner','中心重复':'center','温度轴点':'axial','时间轴点':'axial'};
 assert.deepEqual(extraction.OBSERVATIONS.map(o=>[o.temperature,o.time,o.recovery,o.stage,roles[o.role]]),csv);
 assert.equal(csv.length,11);
 assert.equal(new Set(csv.map(([T,t])=>T+','+t)).size,9);
 const offline=fs.readFileSync(path.join(root,'code/ch05_exercises/extraction_lab.html'),'utf8');
 assert.ok(offline.includes('../../assets/js/ch05-extraction-lab.js'));
 assert.ok(offline.includes('window.IAC_CH05.render'));
 assert.doesNotMatch(offline,/(?:src|href)=["']https?:/i);
});

test('ch05 selection uses the fitted recovery and handles stricter targets',()=>{
 const beta=extraction.fitFull().beta;
 assert.equal(extraction.fastest(beta,65).time,16);
 assert.equal(extraction.fastest(beta,66).time,30);
 assert.equal(extraction.fastest(beta,80),null);
 const shifted=beta.slice(); shifted[0]-=1;
 assert.equal(extraction.fastest(shifted,65).time,30);
});

test('ch05 contour captures both crossings at high temperature',()=>{
 const beta=extraction.fitFull().beta;
 const times=extraction.timesAtTarget(beta,67.5,65);
 assert.equal(times.length,2);
 assert.notEqual(times[0],times[1]);
 times.forEach(t=>{
   assert.ok(t>=10&&t<=30);
   assert.ok(Math.abs(extraction.predict(beta,67.5,t)-65)<1e-9);
 });
 assert.deepEqual(extraction.timesAtTarget(beta,70,65),[]);
});
