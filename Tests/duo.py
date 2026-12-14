from look import *
import json
with sync_playwright() as pw:
 b=pw.webkit.launch()
 p=b.new_page(viewport={"width":466,"height":678},has_touch=True,is_mobile=True,locale="ru-RU",timezone_id="Europe/Moscow",reduced_motion="reduce")
 errors=[]
 p.on("pageerror",lambda e: errors.append(str(e)))
 p.clock.set_fixed_time("2026-12-10T07:33:34Z")
 p.set_default_timeout(6000)
 p.goto(URL)
 def geometry(w,h,side=0,safe=(0,0,0,0),fold=(0,0,0,0),bar=(0,0),text=100,opaque=False):
    p.set_viewport_size({"width":w,"height":h})
    g=dict(w=w,h=h,side=side,safe=safe,fold=fold,bar=bar,type=text,opaque=opaque)
    p.evaluate("g=>{window.taktGeometry(g);Takt.layout.arrange(true)}",g)
    p.wait_for_timeout(120)
 def shot(k):
    if not os.environ.get('NO_CAPTURE'):p.screenshot(path=str(OUT/(k+".png")))
 def click(a):p.locator('[data-action="'+a+'"]').first.evaluate("b=>b.click()");p.wait_for_timeout(90)
 def audit(name):
    res=p.evaluate("""()=>[...document.querySelectorAll('.pane, .page, .sheet-content,#main,#nav')].filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+3).map(n=>n.className+' '+n.clientWidth+' vs '+n.scrollWidth)""")
    if res: errors.append(name+": "+str(res))
    more=p.evaluate("""()=>{const doc=document.documentElement,nav=document.querySelector('#nav');
        if(!nav||!nav.clientWidth||!document.querySelector('.page'))return [];
        const box=n=>n.getBoundingClientRect(),edge=doc.dataset.edge,r=box(nav);
        const boundary=val=>parseInt(getComputedStyle(doc).getPropertyValue('--'+val))||0;
        const issues=[];
        if(edge){
          // A conventional landscape phone keeps the whole right inset free.
          // Duo can share a vertical system strip below the camera and status area.
          const space=edge==="right"?innerWidth-r.right:r.left;
          const inset=boundary(edge==="right"?"nr":"nl");
          if(doc.classList.contains("shared-edge")){
            if(space<3||space>17)issues.push("misplaced shared rail");
          }else if(Math.abs(space-inset)>1)issues.push("unsafe landscape inset "+space+" vs "+inset);
          if(Math.abs(r.width-boundary("navwidth"))>1)issues.push("incorrect rail width");
        }
        const lens=nav.querySelector('.lens'),btn=nav.querySelector('.on');
        if(lens&&btn&&Math.abs(box(lens).x-box(btn).x)>2)issues.push('selection drifted');
        const collides=(r,b)=>Math.min(r.right,b.right)-Math.max(r.left,b.left)>2&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>2;
        if(edge){
          for(let n of document.querySelectorAll('.page>section.pane,.page header,.page .clock-card,.week-graph')){
            if(collides(r,box(n)))issues.push("nav intersects "+n.className);
          }
          if(doc.classList.contains("shared-edge")){
            const card=document.querySelector(".page.home .clock-card");
            if(card&&innerWidth===466&&box(card).width<340)issues.push("reserved a second side strip");
            const status=boundary("rail-top")>boundary("rail-bottom")?{top:0,bottom:154}:{top:innerHeight-154,bottom:innerHeight};
            if(innerHeight>=660&&Math.min(status.bottom,r.bottom)>Math.max(status.top,r.top))issues.push("status clearance");
          }
          if(r.y<boundary("rail-top")||r.bottom>innerHeight-boundary("rail-bottom"))issues.push("camera clearance");
        }
        if(doc.classList.contains("folded")){
          const [a,b]=Array.from(document.querySelectorAll(".pane"),box);
          const sheet=document.querySelector(".sheet");
          if(collides(a,b))issues.push("panes intersect");
          if(sheet&&collides(a,box(sheet))&&collides(b,box(sheet)))issues.push("sheet crosses active divider");
        }
        return issues;
    }""")
    if more:errors.append(name+": "+str(more))
 cases={
    # Portrait insets observed on the two iOS 27.2 simulators. Horizontal
    # layouts below are fixtures to catch clipped editing controls on rotation.
    "pro":(402,874,0,[62,0,34,0]),
    "pro-horizontal":(874,402,0,[0,62,21,62]),
    "duo-outer":(466,678,1,[0,84,34,0],[0,0,0,0],[174,34]),
    "duo-side":(678,466,1,[0,84,21,0],[0,0,0,0],[105,21]),
    "outer":(466,678,1,[8,5,14,4],[0,0,0,0],[104,10]),
    "outer-reserved":(466,678,1,[0,84,0,0],[0,0,0,0],[151,0]),
    "outer-mirrored":(466,678,-1,[0,0,0,84],[0,0,0,0],[0,151]),
    "inner-portrait":(669,951,0,[34,4,22,4]),
    "inner-landscape":(951,669,1,[0,84,0,0],[0,0,0,0],[146,0]),
    "inner-book":(951,669,1,[0,84,0,0],[456,0,39,669],[150,0]),
    "inner-seated":(669,951,0,[32,4,24,4],[0,456,669,39]),
    "half-inner":(476,669,-1,[0,0,0,84],[0,0,0,0],[158,0]),
    "open":(890,626,1,[8,6,14,5],[0,0,0,0],[90,8]),
    "portrait":(626,890,0,[34,4,22,4]),
    "book":(890,626,-1,[8,5,16,5],[426,0,38,626],[108,0]),
    "seated":(626,890,0,[28,4,20,4],[0,425,626,40]),
    "side":(678,466,-1,[6,8,12,8],[0,0,0,0],[116,6]),
    "split":(355,626,0,[30,0,20,0]),
    "se":(320,568,0,[20,0,0,0]),
    "iphone":(393,852,0,[59,0,34,0])
 }
 for k in ["open","seated"]:
    geometry(*cases[k]);shot("start-"+k);audit("start-"+k)
 p.evaluate(seed);p.reload();p.wait_for_selector(".home-head")
 for name,params in cases.items():
    geometry(*params)
    click('tab:home')
    audit(name);shot(name)
    for tab in ['tasks','grades','lessons']:
        click('tab:'+tab);audit(name+'-'+tab)
        if name in ['book','seated','portrait','open']:shot(name+'-'+tab)
 click("add");click("new:tasks")
 p.fill("input[name=subject]","Английский язык")
 p.fill("textarea[name=text]","Повторить глаголы на завтра")
 for name,params in cases.items():
    geometry(*params)
    audit(name+"-editor")
    assert p.input_value("textarea[name=text]")=="Повторить глаголы на завтра"
    assert p.input_value("input[name=subject]")=="Английский язык"
    if name in ["book","seated","open","duo-outer","duo-side","pro","pro-horizontal"]:shot(name+"-editor")
    close=p.locator('.sheet-head [data-action=dismiss]').first
    rect=close.bounding_box()
    if not rect or min(rect['x'],rect['y']) < -1 or rect['x']+rect['width'] > params[0]+1 or rect['y']+rect['height'] > params[1]+1:
        errors.append(name+": editor close button outside screen "+str(rect))
 # A hinge or camera can move without a viewport resize or an orientation event.
 geometry(*cases["open"])
 p.locator("textarea[name=text]").focus()
 for fold,off in [([426,0,38,626],105),([413,0,64,626],74),([0,0,0,0],90)]:
    g=dict(w=890,h=626,side=1,safe=[8,6,14,5],bar=[off,8],fold=fold)
    p.evaluate("g=>window.taktGeometry(g)",g)
    wait_until(p,"""g=>{
      const root=document.documentElement, s=getComputedStyle(root);
      return root.classList.contains('folded')===!!g.fold[2] &&
        (!g.fold[2]||parseFloat(s.getPropertyValue('--mx'))>=g.fold[0]+g.fold[2]) &&
        parseFloat(s.getPropertyValue('--rail-top'))===g.bar[0];
    }""",arg=g)
    assert p.evaluate("document.activeElement.name==='text'")
    assert p.input_value("textarea[name=text]")=="Повторить глаголы на завтра"
    audit("active-divider-"+str(off))
 print("PASS · fold and camera update at fixed viewport without losing draft or focus",flush=True)
 p.locator('.sheet-head [data-action=dismiss]').first.evaluate("b=>b.click()")
 for name in ["se","book","seated","outer","iphone"]:
    geometry(*cases[name],text=170,opaque=True)
    for tab in ["tasks","grades","lessons"]:
        click("tab:"+tab);audit(name+"-large-"+tab)
        if tab=="tasks":
            assert p.evaluate("parseFloat(getComputedStyle(document.querySelector('.task-body b')).fontSize)")>=24
            if name in ["book","se"]:shot(name+"-reading")
        if tab=="lessons" and name=="se": shot("se-large-lessons")
    click("settings");audit(name+"-large-settings")
    click("widget");audit(name+"-large-widget")
    assert p.evaluate("document.documentElement.classList.contains('opaque')")
    p.locator('.sheet-head [data-action=dismiss]').first.evaluate("b=>b.click()")
    click("add");click("new:lessons");audit(name+"-large-editor")
    p.locator('.sheet-head [data-action=dismiss]').first.evaluate("b=>b.click()")
 geometry(*cases["iphone"])
 click("tab:home")
 for scale in [200,300,200]:
    p.evaluate("s=>window.taktGeometry({w:393,h:852,safe:[59,0,34,0],scale100:s})",scale)
    wait_until(p,"s=>{const c=document.querySelector('.dots-clock');return Math.abs(c.width-c.clientWidth*s/100)<1.1}",arg=scale)
    audit("scale-"+str(scale))
 print("Duo results",len(cases),"viewports",errors,flush=True)
 b.close()
 assert not errors,errors
