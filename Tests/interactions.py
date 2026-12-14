"""Interaction-level WebKit checks with motion enabled, including interruptions."""
from look import *
import json
with sync_playwright() as pw:
    b=pw.webkit.launch()
    p=b.new_page(viewport={"width":393,"height":852},has_touch=True,is_mobile=True,locale="ru-RU",timezone_id="Europe/Moscow",reduced_motion="no-preference")
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.set_default_timeout(10000)
    p.clock.set_fixed_time("2026-12-10T07:33:34Z")
    p.add_init_script("""
      window.metrics={frames:0, paints:0, transitions:[]};
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>raf(t=>{if(cb.name==='tick')metrics.frames++;cb(t)});
      const clear=CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect=function(...a){
        if(this.canvas.classList.contains('dots-clock'))metrics.paints++;
        return clear.apply(this,a);
      };
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(frames,o){
        metrics.transitions.push({node:this.getAttribute('class'),duration:o?.duration});
        return animate.call(this,frames,o)
      };
    """)
    p.goto(URL);p.evaluate(seed);p.reload();p.wait_for_selector(".home-head")
    def click(a):p.locator('[data-action="'+a+'"]:visible').first.tap()
    def report(s):print("PASS · "+s,flush=True)
    def count(prop):return p.evaluate("window.metrics."+prop)
    def delay(n=650):p.wait_for_timeout(n)
    def shot(name):
        if not os.environ.get("NO_CAPTURE"):p.screenshot(path=str(OUT/("action-"+name+".png")))
    def coords(sel):
        r=p.locator(sel).first.bounding_box()
        assert r
        return r["x"]+r["width"]/2,r["y"]+r["height"]/2
    def drag(sel,dx,dy):
        x,y=coords(sel)
        p.mouse.move(x,y);p.mouse.down()
        p.mouse.move(x+dx,y+dy,steps=6)
        p.mouse.up()
    def verify_balls():
        return p.evaluate("""()=>{
          const rect=n=>n.getBoundingClientRect();
          const field=rect(document.getElementById('bubbles')),balls=[...document.querySelectorAll('.bubble')].map(rect);
          return balls.length===5&&balls.every((a,i)=>a.x>=field.x-1&&a.y>=field.y-1&&a.right<=field.right+1&&a.bottom<=field.bottom+1
             &&balls.slice(i+1).every(b=>Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2)>=(a.width+b.width)/2-1));
        }""")
    try:
        delay(1160)
        assert count("paints")>=3 and count("frames")>3, p.evaluate("window.metrics")
        assert verify_balls()
        pre=count("paints"); delay(195); assert count("paints")==pre
        p.clock.set_fixed_time("2026-12-10T07:34:00Z")
        p.wait_for_function("document.querySelector('.dots-clock').getAttribute('aria-label')==='10:34'")
        delay(560);assert count("paints")>pre+2
        report("dot clock paints changed digits and then rests")
        drag(".bubble.b0",157,17)
        delay(950)
        assert not p.locator(".held,.sheet").count()
        assert verify_balls()
        report("drag does not trigger a tap; collisions keep every droplet in bounds")
        p.mouse.click(*coords(".bubble.b0"))
        p.wait_for_selector(".sheet-detail");delay()
        pre=count("frames");delay(300);assert count("frames")==pre, (pre,count('frames'))
        y=coords(".grip")[1]
        drag(".grip",0,16);delay()
        assert abs(coords(".grip")[1]-y)<1.5
        drag(".grip",0,148);p.wait_for_selector(".sheet",state="detached")
        report("overlay pauses background; drag springs back or dismisses")
        click("tab:tasks");delay(550)
        p.locator(".check-btn").first.tap();delay(620)
        assert p.locator(".check-burst,.fleck").count()==0
        assert p.evaluate("metrics.transitions.filter(t=>t.node==='fleck').length")>=8
        click("undo");delay(540)
        assert p.locator(".task").count()==5
        report("completion burst and undo dispose of transient layers")
        p.evaluate("""async()=>{for(const t of ['grades','lessons','home','tasks','lessons','home','grades']){
          document.querySelector('[data-action="tab:'+t+'"]').click();
          await Promise.resolve();await Promise.resolve();
        }}""")
        delay(690);assert p.locator(".page.grades").count()==1
        assert p.evaluate("metrics.transitions.some(t=>t.node==='lens'&&t.duration>300)")
        assert p.evaluate("document.querySelectorAll('.tabs .lens').length") == 1
        assert p.locator(".on .lens").first.is_visible()
        assert p.evaluate("document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).length")==0
        report("seven interrupted tab transitions settle at the selected tab")
        click("tab:lessons");delay(550)
        day=lambda: p.locator(".day-row .on").get_attribute("data-action")
        assert day()=="jump:2026-12-10"
        drag(".lesson", -19, 2);delay(430)
        assert not p.locator(".sheet").count() and day()=="jump:2026-12-10"
        drag(".lesson",-125,9);delay(490)
        assert day()=="jump:2026-12-11" and not p.locator(".sheet").count()
        drag(".day-row",115,-3);delay(510)
        assert day()=="jump:2026-12-04"
        click("today");delay(400)
        p.locator(".lesson").first.tap();p.wait_for_selector(".sheet-lesson")
        p.locator(".sheet-head [data-action=dismiss]").tap();delay(320)
        report("calendar swipe respects day versus week and springs back without stray taps")
        click("tab:home");delay(900)
        p.evaluate("window.taktResume(true)");delay(850)
        pre=count("frames");delay(275)
        assert count("frames")==pre,(pre,count("frames"))
        assert p.evaluate("document.body.classList.contains('low-power')")
        p.evaluate("window.taktResume(false)");delay(250)
        assert count("frames")>pre
        report("Low Power Mode suspends idle physics and can be reversed")
        p.emulate_media(reduced_motion="reduce");delay(240)
        assert not p.evaluate("Takt.motion.moving()")
        pre=count("transitions.length")
        click("tab:tasks");click("tab:lessons");click("settings");click("style")
        assert count("transitions.length")==pre
        assert p.evaluate("document.getAnimations().filter(a=>a.playState==='running').length") == 0
        report("Reduce Motion cancels live animation and suppresses new transitions")
        assert not errors,errors
    except Exception:
        shot("failure");print(errors)
        print(p.evaluate("({n:metrics.frames,paints:metrics.paints,events:metrics.transitions.slice(-10),size:metrics.transitions.length})"))
        raise
    finally:
        b.close()
