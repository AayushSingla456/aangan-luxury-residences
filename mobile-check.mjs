// Record the full interaction from before touch-down to the settled panel.
// Chrome mobile emulation does not reproduce a physical phone's GPU.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
  for(const scale of [1,2]){
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,
      hasTouch:true,deviceScaleFactor:scale,reducedMotion:'no-preference'})
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto('http://127.0.0.1:4545/')
    await page.locator('.card').first().waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(1000)
    for(const index of [-1,0,1,2,3]){
      const opener=index<0?page.locator('.actions [data-act=open]'):page.locator('.card .photo').nth(index)
      if(index>=0)await opener.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
      await page.waitForTimeout(380)
      const label=index<0?await page.locator('#homeName').innerText():await page.locator('.card h3').nth(index).innerText()
      await page.evaluate(()=>new Promise(ready=>{
        window.intervals=[]
        let last
        window.sampler=requestAnimationFrame(function measure(t){
          if(last!==undefined)intervals.push(t-last)
          last=t
          window.sampler=requestAnimationFrame(measure)
          ready()
        })
      }))
      await opener.tap()
      await page.waitForTimeout(700)
      const result=await page.evaluate(()=>{
        cancelAnimationFrame(window.sampler)
        const values=intervals.slice().sort((a,b)=>a-b)
        return {frames:values.length,p95:Math.round(values[Math.floor(.95*values.length)]),
          peak:Math.round(values.at(-1)),over32:values.filter(v=>v>32).length}
      })
      assert.equal(await page.locator('#sheet[open] #overview h2').innerText(),label)
      assert(await page.locator('#sheet .stage img').evaluate(im=>im.complete&&im.naturalWidth>0))
      console.log({scale,index,...result})
      if(index===0){
        await page.locator('iframe').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
        await page.locator('#sheet.plan-ready').waitFor()
        assert.equal(await page.locator('iframe').evaluate(el=>getComputedStyle(el).opacity),'1')
      }
      await page.locator('#sheet .close').tap()
      await page.waitForTimeout(400)
      assert.equal(await page.locator('dialog[open]').count(),0)
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
