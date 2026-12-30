import {chromium} from 'playwright'
import assert from 'node:assert/strict'

// Measure from the actual click event through the end of each panel entrance.
// No other tabs are being exercised by this script during sampling.
const browser=await chromium.launch({channel:'chrome'})
try {
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:width===1440?900:844},reducedMotion:'no-preference'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto('http://127.0.0.1:4545/')
    await page.locator('.card').first().waitFor()
    await page.waitForTimeout(1400)
    await page.evaluate(()=>{
      document.addEventListener('click',e=>{
        if(!e.target.closest('[data-act=open]'))return
        window.sample=new Promise(resolve=>{
          let last
          const intervals=[]
          const start=performance.now()
          requestAnimationFrame(function sampleFrame(t){
            if(last!==undefined)intervals.push(t-last)
            last=t
            if(t-start<650)requestAnimationFrame(sampleFrame)
            else resolve(intervals)
          })
        })
      },true)
    })
    const results=[]
    for(let n=0;n<8;n++){
      const opener=n<4?page.locator('.actions [data-act=open]'):page.locator('.card .photo').nth(n-4)
      if(n>0&&n<4){
        await page.keyboard.press('ArrowRight')
        await page.waitForTimeout(700)
      }
      if(n>=4){
        await opener.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
        await page.waitForTimeout(600)
      }
      const expected=n<4?await page.locator('#homeName').textContent():await page.locator('.card h3').nth(n-4).textContent()
      await opener.click()
      const times=await page.evaluate(()=>window.sample)
      assert.equal(await page.locator('#sheet[open] #overview h2').textContent(),expected)
      assert(await page.locator('#sheet .stage img').evaluate(im=>im.complete&&im.naturalWidth>0))
      results.push({home:expected,source:n<4?'hero':'card',peak:Math.round(Math.max(...times)),over32:times.filter(t=>t>32).length})
      await page.keyboard.press('Escape')
      await page.waitForTimeout(340)
      assert.equal(await page.locator('dialog[open]').count(),0)
    }
    assert.deepEqual(errors,[])
    console.log(width,results)
    await page.close()
  }
} finally {await browser.close()}
