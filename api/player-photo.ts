import { adminClient, allowRequest, json, PHOTO_BUCKET, PRIVATE_PHOTO_PREFIX } from './_lib/server.js'

export async function GET(request: Request) {
    try {
        if (!(await allowRequest(request, 'photo', 240, 60))) return json(429, { error: 'Too many requests.' })
        const slug = new URL(request.url).searchParams.get('slug') ?? ''
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return json(404, { error: 'Not found.' })
        const supabase = adminClient()
        const { data: player } = await supabase.from('players').select('avatar_path, is_published').eq('slug', slug).maybeSingle()
        const path = player?.avatar_path
        if (!player?.is_published || typeof path !== 'string' || !path.startsWith(PRIVATE_PHOTO_PREFIX)) return json(404, { error: 'Not found.' })
        const { data: file, error } = await supabase.storage.from(PHOTO_BUCKET).download(path)
        if (error || !file) return json(404, { error: 'Not found.' })
        return new Response(await file.arrayBuffer(), { status: 200, headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=120', 'x-content-type-options': 'nosniff' } })
    } catch {
        return json(500, { error: 'Photo unavailable.' })
    }
}
