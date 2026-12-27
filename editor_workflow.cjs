const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1290,height:840}});
 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 page.setDefaultTimeout(16000);
 const snap=name=>page.screenshot({path:'../private/stand/'+name+'.png'});
 try {
  await page.goto('http://127.0.0.1:8878/');
  await page.waitForSelector('#start');
  await snap('hybrid-start');
  await page.click('#tryExample');
  await page.click('#items');
  await page.click('[data-tool=chair]');
  async function point(x,y) {
    return page.locator('#scene').evaluate((el,p)=>{
      const t=new DOMPoint(...p).matrixTransform(el.getScreenCTM());
      return [t.x,t.y];
    },[x,y]);
  }
  await page.mouse.click(...await point(422,255));
  const pos=()=>page.locator('#furniture g[data-kind=item]').last().getAttribute('transform');
  assert.match(await pos(),/^translate\(427 /);
  await page.click('#magnet');
  await page.mouse.move(...await point(427,255));
  await page.mouse.down();await page.mouse.move(...await point(422,255),{steps:5});await page.mouse.up();
  assert.doesNotMatch(await pos(),/^translate\(427 /);
  await page.click('#magnet');
  await page.mouse.move(...await point(422,255));
  await page.mouse.down();await page.mouse.move(...await point(424,260),{steps:5});await page.mouse.up();
  assert.match(await pos(),/^translate\(427 /);
  await snap('hybrid-magnet');
  page.on('dialog',dialog=>dialog.accept());
  const before=await pos();
  await page.mouse.move(...await point(427,260));
  await page.mouse.down();await page.mouse.move(...await point(390,230),{steps:4});
  assert.notEqual(await pos(),before);
  await page.keyboard.press('Escape');await page.mouse.up();
  assert.equal(await pos(),before);
  await page.setInputFiles('#file',{name:'broken.png',mimeType:'image/png',buffer:Buffer.from('bad')});
  await page.waitForSelector('#file:enabled',{state:'attached'});
  assert.equal(await pos(),before);
  await page.click('#undo');await page.click('#undo');await page.click('#undo');
  await page.click('#toStart');
  await page.setInputFiles('#file',path.resolve('../Показ/PT-002.png'));
  await page.waitForSelector('#openEditor');
  await snap('hybrid-result');
  await page.click('#openEditor');
  assert.equal(await page.locator('#partitions line').count(),15);
  await page.click('#toResult');await page.click('#toEditor');
  await snap('hybrid-editor');
  const [download]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('Control+s')]);
  const project=JSON.parse(await require('node:fs/promises').readFile(await download.path(),'utf8'));
  assert.equal(project.plan.walls.length,15);
  assert.equal(download.suggestedFilename(),'plantrace.json');
  for(const w of [735,390]){
    await page.setViewportSize({width:w,height:820});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await snap('hybrid-'+w);
  }
  await page.setViewportSize({width:1290,height:840});
  await page.setInputFiles('#file',path.resolve('../Показ/PT-014.png'));
  await page.waitForSelector('#result:not([hidden])');
  assert(await page.isDisabled('#toEditor'));
  await page.route('**/save',r=>r.abort());
  await page.goto('http://127.0.0.1:'+Number(process.env.PT_REVIEW_PORT||8885)+'/');
  await page.waitForSelector('#eye:enabled');
  assert.equal(await page.inputValue('#filter'),'train');
  await snap('review-train');
  assert.deepEqual(errors,[]);
  console.log('OK: magnet, switch, upload, review, 15 lines, retake, mobile, train');
 }finally{console.log(errors);await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
