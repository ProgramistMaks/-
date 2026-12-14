"""Repeat real WebKit transitions, size changes and editor input without reloading."""
from look import URL, seed, sync_playwright

MEASURE = """()=>{
  const length=q=>document.querySelectorAll(q).length;
  return {page:length('.page'),lenses:length('.tabs .lens'),selected:length('.tabs .on .lens'),
    finite:document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).length,
    layers:length('.leaving,.check-burst,.fleck,.sheet,.shade'),all:length('*'),
    clocks:length('.dots-clock'),tasks:length('.bubble'),home:length('.home-head')};
}"""
CYCLE = """async n=>{
  for(let i=0;i<n;i++){
    const id=['tasks','grades','lessons','home'][i%4];
    const tab=document.querySelector('[data-action="tab:'+id+'"]');
    tab.click();
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
}"""
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    p=browser.new_page(viewport={"width":466,"height":678},has_touch=True,is_mobile=True,
                       device_scale_factor=3,locale="ru-RU",timezone_id="Europe/Moscow",
                       reduced_motion="no-preference")
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.clock.set_fixed_time("2026-12-10T07:33:34Z")
    p.goto(URL)
    p.evaluate(seed)
    p.reload()
    p.wait_for_selector(".home-head")
    p.evaluate("window.taktGeometry({w:466,h:678,side:1,safe:[0,84,0,0],bar:[164,0],type:100})")
    p.wait_for_timeout(1450)
    initial=p.evaluate(MEASURE)
    saved=p.evaluate("localStorage.getItem('takt.v1')")
    for _ in range(3):
        p.evaluate(CYCLE,80)
        p.wait_for_timeout(1130)
        after=p.evaluate(MEASURE)
        print("WebKit after 80 more animated tab changes",after,flush=True)
        for k in ("page","lenses","selected","clocks","home"):
            assert after[k]==1,(k,initial,after)
        if after["finite"]:
            print("Finite animation details",p.evaluate("""()=>document.getAnimations()
               .filter(a=>a.effect.getTiming().iterations!==Infinity)
               .map(a=>[a.effect.target?.tagName,a.effect.target?.getAttribute("class"),a.playState,
                   a.currentTime,a.effect.getComputedTiming().endTime,a.transitionProperty||a.animationName||"WAAPI"])"""),flush=True)
        assert not after["finite"] and not after["layers"], after
        assert after["tasks"]==initial["tasks"] and after["all"]<=initial["all"]+2,(initial,after)
        assert p.evaluate("localStorage.getItem('takt.v1')")==saved
    def click(action):
        p.locator('[data-action="'+action+'"]:visible').first.tap()
    click("add")
    click("new:tasks")
    field=p.locator('#editForm textarea')
    draft="Выписать окончания, \u00a7 14. На пятницу — № 316, 318."
    field.fill(draft)
    field.evaluate("e=>{window.initialTextField=e;e.focus();e.setSelectionRange(9,18)}")
    p.wait_for_timeout(670)
    sizes=[
        (951,669,1,[0,84,0,0],[456,0,39,669]),
        (951,669,-1,[0,0,0,84],[0,0,0,0]),
        (669,951,0,[34,4,22,4],[0,456,669,39]),
        (466,678,1,[0,84,0,0],[0,0,0,0])]
    for i in range(40):
        w,h,side,safe,fold=sizes[i%len(sizes)]
        p.set_viewport_size({"width":w,"height":h})
        p.evaluate("g=>window.taktGeometry(g)",dict(w=w,h=h,fold=fold,side=side,safe=safe,
                   bar=[164 if side else 0,0],type=100,scale100=300))
        p.wait_for_timeout(70)
        actual=field.evaluate("e=>[e===initialTextField,document.activeElement===e,e.value,e.selectionStart,e.selectionEnd]")
        assert actual==[True,True,draft,9,18],(i,actual)
    assert not errors,errors
    print("PASS · 240 interrupted tab transitions, 40 viewport/edge/fold changes, text selection and focus intact")
    browser.close()
