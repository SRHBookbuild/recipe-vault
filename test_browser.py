"""Browser smoke tests using a mocked Supabase client (no emails or live user data)."""
import json
import os
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parent
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
catalogue=[{"id":"base-1","title":"Saved Recipe","ingredients":["lemon"],"url":"https://example.com/recipe"}]
mock=r"""
window.supabase={createClient:()=>({
  auth:{
    getUser:async()=>({data:{user:{id:'acct',email:'test@example.com'}}}),
    onAuthStateChange:cb=>{window.authEvent=cb;setTimeout(()=>cb('INITIAL_SESSION',null),0);},
    signInWithOtp:async()=>({error:null}),
    signOut:async()=>{authEvent('SIGNED_OUT',null);return {error:null}}
  },
  from:()=>({
    upsert:async()=>({error:null}),
    select:()=>({eq:()=>({maybeSingle:async()=>({data:JSON.parse(JSON.stringify(window.row)),error:null})})}),
    update:payload=>({eq:()=>({eq:(_,revision)=>({select:()=>({maybeSingle:async()=>{
      if(window.row.revision!==revision)return {data:null,error:null};
      window.row={...payload};return {data:JSON.parse(JSON.stringify(window.row)),error:null};
    }})})})})
  })
})};
window.row={custom_recipes:[],grocery:[],titles:{},revision:0};
window.mockLogin=()=>authEvent('SIGNED_IN',{user:{id:'acct',email:'test@example.com'}});
"""
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    page=browser.new_page()
    page.on('dialog',lambda d:d.accept())
    errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('https://cdn.jsdelivr.net/**',lambda route:route.fulfill(status=200,content_type='application/javascript',body=mock))
    page.route('**/recipes.json',lambda route:route.fulfill(status=200,content_type='application/json',body=json.dumps(catalogue)))
    page.goto(url+'#vault')
    page.locator('#loginForm').wait_for(state='visible')
    assert page.locator('#privateApp').is_hidden()
    assert page.locator('#grid article').count()==0
    page.evaluate("localStorage.setItem('rv_cust_v1',JSON.stringify([{id:'legacy',title:'Legacy local recipe',ingredients:[]}]))")
    page.evaluate('mockLogin()')
    page.locator('#grid article').wait_for()
    assert page.locator('#grid').get_by_text('Legacy local recipe').count()==0
    page.locator('#legacyImport').click()
    page.locator('#grid').get_by_text('Legacy local recipe').wait_for()
    page.get_by_role('button',name='+ Add Recipe').click()
    page.locator('#rTit').fill('Cloud recipe')
    page.locator('#rIng').fill('chicken')
    page.locator('#mAdd button[type=submit]').click()
    page.locator('#grid').get_by_text('Cloud recipe').wait_for()
    assert page.evaluate("row.custom_recipes.some(x=>x.title==='Cloud recipe')")
    card=page.locator('article').filter(has_text='Cloud recipe')
    card.get_by_role('button',name='+ Grocery').click()
    page.wait_for_function("row.grocery.includes('chicken')")
    page.locator('article').filter(has_text='Saved Recipe').get_by_role('button',name='View').click()
    page.locator('#titleInput').fill('Lemon recipe')
    page.get_by_role('button',name='Save title').click()
    page.wait_for_function("Object.values(row.titles).includes('Lemon recipe')")
    page.locator('#mView').get_by_role('button',name='Close').click()
    # Simulate concurrent server revision; stale edit must fail and reload.
    page.evaluate("row.revision++; row.custom_recipes.push({id:'other',title:'Other device recipe',ingredients:[]})")
    page.get_by_role('button',name='+ Add Recipe').click()
    page.locator('#rTit').fill('Conflict recipe')
    page.locator('#mAdd button[type=submit]').click()
    page.locator('#grid').get_by_text('Other device recipe').wait_for()
    assert not page.evaluate("row.custom_recipes.some(x=>x.title==='Conflict recipe')")
    page.locator('#mAdd').get_by_role('button',name='Close').click()
    page.locator('#logout').click()
    page.locator('#authPanel').wait_for()
    assert page.locator('#privateApp').is_hidden()
    assert page.locator('#grid article').count()==0
    assert not errors,errors
    browser.close()
server.shutdown()
print('PASS: signed-out protection, explicit legacy import, recipe save, grocery sync, title sync, conflict handling, logout.')
