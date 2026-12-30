import {chromium} from 'playwright'
import assert from 'node:assert/strict'

// Run in isolation so other browser checks do not compete for frames.
const b=await chromium.launch({channel:'chrome'})
try{
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    console.log(viewport)
    const p=await b.newPage({viewport,reducedMotion:'no-preference'})
    const errors=[]
    const c=await p.context().newCDPSession(p)
    await c.send('Performance.enable')
    const metrics=async()=>Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
    p.on('pageerror',e=>errors.push(e.message))
    await p.goto('http://127.0.0.1:4545/')
    await p.waitForSelector('.card')
    await p.waitForTimeout(2000)
    await p.evaluate(()=>document.fonts.ready)
    assert(await p.evaluate(()=>Boolean(window.gsap && window.ScrollTrigger?.getAll().length)))
    for(const stage of ['home','arch','back','collection','panel']){
      const start=await metrics()
      const x=await p.evaluate(stage=>new Promise(resolve=>{
        const times=[]
        let t0,last
        const h=document.querySelector('#journey').offsetHeight-document.querySelector('#top').offsetHeight
        if(stage==='home')document.querySelector('.pager [data-act=next]').click()
        if(stage==='panel')document.querySelector('.card .photo').click()
        function tick(t){
          if(!t0)t0=t
          if(last)times.push(t-last)
          last=t
          const k=Math.min(1,(t-t0)/(stage==='home'||stage==='panel'?1200:2400))
          if(stage==='arch'||stage==='back'||stage==='collection')scrollTo({top:stage==='arch'?h*k:stage==='back'?h*(1-k):(h+innerHeight+innerHeight*2*k),behavior:'instant'})
          if(k<1)requestAnimationFrame(tick)
          else resolve(times)
        }requestAnimationFrame(tick)
      }),stage)
      const end=await metrics()
      const l=x.sort((a,b)=>a-b)
      console.log(stage,JSON.stringify({frames:l.length,p95:Math.round(l[Math.floor(l.length*.95)]),max:Math.round(l.at(-1)),over32:l.filter(v=>v>32).length,layouts:end.LayoutCount-start.LayoutCount,style:end.RecalcStyleCount-start.RecalcStyleCount,taskMs:Math.round((end.TaskDuration-start.TaskDuration)*1000)}))
      if(stage==='arch'||stage==='back')assert(end.LayoutCount-start.LayoutCount<12,'Layout work during the doorway transition')
      await p.waitForTimeout(450)
      if(stage==='arch'||stage==='back'){
        const state=await p.evaluate(()=>({
          inside:Number(getComputedStyle(document.querySelector('.interior')).opacity),
          cover:Number(getComputedStyle(document.querySelector('.coverBottom')).opacity)
        }))
        assert.equal(state.inside,stage==='arch'?1:0)
        assert.equal(state.cover,stage==='back'?1:0)
      }
      if(stage==='panel'){
        assert(await p.locator('#sheet[open] #overview').isVisible())
        assert.equal(await p.locator('#sheet .stage img').getAttribute('src'),'/media/9.webp')
      }
    }
    await p.keyboard.press('Escape')
    await p.waitForTimeout(400)
    await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
    await p.waitForTimeout(500)
    for(let i=0;i<7;i++)await p.keyboard.press('ArrowRight')
    await p.waitForTimeout(1100)
    assert.equal(await p.locator('#cover img').count(),1)
    assert.equal(await p.locator('#cover img').getAttribute('src'),'/media/9.webp')
    assert.equal(await p.locator('#homeName').textContent(),'The Banyan House')
    assert.deepEqual(errors,[])
    await p.close()
  }
}finally{await b.close()}
