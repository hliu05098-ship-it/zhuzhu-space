 const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }
 
 function json(data, status = 200) {
   return new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
 }
 
 export async function onRequest(context) {
   const { request, env } = context
   const url = new URL(request.url)
   const method = request.method
   if (method === 'OPTIONS') return json({})
 
   try {
     const body = method === 'POST' ? await request.json() : {}
 
     // Postcards
     if (url.pathname === '/api/postcards' || url.pathname === '/api/postcards/') {
       if (method === 'GET') return json(await env.KV.get('postcards', 'json') || [])
       if (method === 'POST') { await env.KV.put('postcards', JSON.stringify(body)); return json({ ok: true }) }
       return json({ error: 'not allowed' }, 405)
     }
 
     // Gallery list
     if (url.pathname === '/api/gallery' || url.pathname === '/api/gallery/') {
       if (method === 'GET') {
         let data = await env.KV.get('gallery', 'json') || []
         const cat = url.searchParams.get('categoryId')
         if (cat) data = data.filter(i => i.categoryId === Number(cat))
         return json(data)
       }
       return json({ error: 'not allowed' }, 405)
     }
 
     // Upload (store in KV as base64)
     if (url.pathname === '/api/gallery/upload' || url.pathname === '/api/gallery/upload/') {
       if (method === 'POST') {
         const { name, type, data: b64, categoryId } = body
         if (!name || !b64) return json({ error: 'missing fields' }, 400)
         const ext = (name.split('.').pop() || 'jpg').toLowerCase()
         const id = Math.random().toString(36).substring(2, 10) + Date.now().toString(36)
         const key = 'uploads/' + id + '.' + ext
         const isVideo = type && type.startsWith('video/')
         const clean = b64.replace(/^data:[^;]+;base64,/, '')
         const ct = isVideo ? 'video/mp4' : 'image/jpeg'
         await env.KV.put('file:' + key, clean, { metadata: { ct } })
         const item = { id, title: name.replace(/\.[^/.]+$/, ''), type: isVideo ? 'video' : 'photo', file: '/api/uploads/' + key, category: isVideo ? '\u89c6\u9891' : '\u7167\u7247', categoryId: categoryId || 0, createdAt: Date.now() }
         const g = await env.KV.get('gallery', 'json') || []
         g.unshift(item)
         await env.KV.put('gallery', JSON.stringify(g))
         return json(item)
       }
       return json({ error: 'not allowed' }, 405)
     }
 
     // Delete
     const m = url.pathname.match(/^\/api\/gallery\/([^/]+)$/)
     if (m && method === 'DELETE') {
       const g = await env.KV.get('gallery', 'json') || []
       const i = g.findIndex(x => x.id === m[1])
       if (i === -1) return json({ error: 'not found' }, 404)
       const fk = g[i].file.replace('/api/uploads/', '')
       await env.KV.delete('file:' + fk).catch(() => {})
       g.splice(i, 1)
       await env.KV.put('gallery', JSON.stringify(g))
       return json({ ok: true })
     }
 
     // Serve uploaded files from KV (base64)
     const u = url.pathname.match(/^\/api\/uploads\/(.+)$/)
     if (u && method === 'GET') {
       const b64 = await env.KV.get('file:' + u[1])
       if (!b64) return json({ error: 'not found' }, 404)
       const meta = await env.KV.getWithMetadata('file:' + u[1])
       const ct = meta.metadata?.ct || 'image/jpeg'
       const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
       return new Response(raw, { headers: { ...CORS, 'Content-Type': ct, 'Cache-Control': 'public,max-age=86400' } })
     }
 
     return json({ error: 'not found' }, 404)
   } catch (e) {
     return json({ error: e.message }, 500)
   }
 }
