// Small 2D vector helpers. Every function is pure and allocates a new vector.

export interface Vec {
    x: number
    y: number
}

export const vec = (x: number, y: number): Vec => ({ x, y })
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s })
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y
export const length = (a: Vec) => Math.hypot(a.x, a.y)
export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)
export const lerpVec = (a: Vec, b: Vec, s: number): Vec => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s })
export const fromAngle = (angle: number, size = 1): Vec => ({ x: Math.cos(angle) * size, y: Math.sin(angle) * size })
export const angleOf = (a: Vec) => Math.atan2(a.y, a.x)
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export const normalize = (a: Vec): Vec => {
    const size = length(a)
    return size > 1e-9 ? { x: a.x / size, y: a.y / size } : { x: 0, y: 0 }
}

// Signed smallest difference between two angles, in (-π, π].
export const angleDiff = (from: number, to: number) => {
    let diff = (to - from) % (Math.PI * 2)
    if (diff > Math.PI) diff -= Math.PI * 2
    if (diff <= -Math.PI) diff += Math.PI * 2
    return diff
}

// Turns `from` towards `to` by at most `maxStep` radians.
export const turnTowards = (from: number, to: number, maxStep: number) => {
    const diff = angleDiff(from, to)
    return Math.abs(diff) <= maxStep ? to : from + Math.sign(diff) * maxStep
}

// Closest point on segment a→b to p. `s` is the segment parameter in [0, 1].
export const closestOnSegment = (p: Vec, a: Vec, b: Vec) => {
    const ab = sub(b, a)
    const lengthSquared = dot(ab, ab)
    const s = lengthSquared > 1e-12 ? clamp(dot(sub(p, a), ab) / lengthSquared, 0, 1) : 0
    const point = add(a, scale(ab, s))
    return { s, point, distance: distance(p, point) }
}
