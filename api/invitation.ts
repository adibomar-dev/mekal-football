import { getBuildConfig } from '../src/config/playerBuild.js'
import { allowRequest, isTokenShape, json, openInvitation } from './_lib/server.js'

export async function GET(request: Request) {
    const token = new URL(request.url).searchParams.get('token')
    if (!isTokenShape(token)) return json(200, { status: 'invalid', expiresAt: null })
    try {
        if (!(await allowRequest(request, 'invitation', 30, 600))) return json(429, { error: 'Too many attempts. Try again in a few minutes.' })
        return json(200, await openInvitation(token, getBuildConfig().invitationDurationHours))
    } catch {
        return json(500, { error: 'We could not check this invitation. Try again shortly.' })
    }
}
