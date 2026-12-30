import {chromium} from 'playwright'
import assert from 'node:assert/strict'

// Real wheel bursts, including reversal. Measure rendered compositor work
// separately from the distance moved between animation callbacks.
const browser=await chromium.launch({channel:'chrome'})
try {
 for (const [width,height] of [[774,686],[1440,900]]) {
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'no-preference'})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  await page.goto('http://127.0.0.1:4545/')
  await page.locator('.card').first().waitFor()
  await page.waitForTimeout(1400)
  const c=await page.context().newCDPSession(page)
  let events=[]
  c.on('Tracing.dataCollected',({value})=>events.push(...value))
  async function measure(name,act){
   events=[]
   await c.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline.frame,benchmark',transferMode:'ReportEvents'})
   await page.evaluate(()=>{
    window.samples=[]
    window.anim=requestAnimationFrame(function frame(t){
     samples.push([t,scrollY])
     window.anim=requestAnimationFrame(frame)
    })
   })
   await act()
   const samples=await page.evaluate(()=>{cancelAnimationFrame(window.anim);return window.samples})
   const end=new Promise(r=>c.once('Tracing.tracingComplete',r))
   await c.send('Tracing.end')
   await end
   const gaps=seq=>seq.slice(1).map((v,i)=>Math.abs(v-seq[i]))
   const steps=gaps(samples.map(x=>x[1])).filter(Boolean)
   const draws=events.filter(x=>x.name==='DrawFrame').map(x=>x.ts/1000).sort((a,b)=>a-b)
   const timings=gaps(draws)
   if(process.env.TRACE_DETAIL){
    console.log(events.filter(x=>x.dur>5000&&x.ph==='X').sort((a,b)=>b.dur-a.dur).slice(0,15).map(x=>[x.name,Math.round(x.dur/1000)]))
   }
   const dropped=events.filter(x=>x.name==='DroppedFrame').length
   console.log(width,name,{end:samples.at(-1)[1],movingFrames:steps.length,maxStep:Math.max(0,...steps),draws:draws.length,dropped,drawGapsOver32:timings.filter(t=>t>32).length,maxCallback:Math.round(Math.max(...gaps(samples.map(x=>x[0]))))})
   return samples
  }
  const count=Math.ceil(height*1.45/120)
  for(const dir of process.env.PANEL_ONLY?[]:[1,-1]){
   const frames=await measure(dir>0?'enter':'return',async()=>{
    for(let n=0;n<count;n++){
     await page.mouse.wheel(0,dir*120)
     await page.waitForTimeout(92)
    }
    await page.waitForTimeout(650)
   })
   assert(Math.abs(frames.at(-1)[1]-(dir===1?count*120:0))<=1)
   assert(frames.filter((f,i)=>i&&f[1]!==frames[i-1][1]).length>count*3,'Discrete wheel steps should travel over multiple frames')
   assert(frames.every((f,i)=>!i||dir*(f[1]-frames[i-1][1])>=0),'No reverse bounce')
   assert.equal(await page.locator('.interior').evaluate(el=>Number(getComputedStyle(el).opacity)),dir===1?1:0)
  }
  await measure('first opening',async()=>{
   await page.locator('.actions [data-act=open]').click()
   await page.waitForTimeout(650)
  })
  await page.locator('#sheet[open] #overview').waitFor()
  await page.mouse.wheel(0,120)
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(()=>scrollY),0,'Background locked during viewing')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await page.mouse.wheel(0,360)
  await page.waitForTimeout(70)
  await page.mouse.wheel(0,-360)
  await page.waitForTimeout(650)
  assert.equal(await page.evaluate(()=>scrollY),0,'Wheel reverses without drifting')
  await page.locator('#motion').click()
  await page.mouse.wheel(0,120)
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(()=>scrollY),120,'Reduced motion stays native')
  assert.deepEqual(errors,[])
  await page.close()
 }
}finally{await browser.close()}
