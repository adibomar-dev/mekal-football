// Presentation tuning for the 2D match view. Nothing here changes football outcomes: it only decides how engine
// positions and events are drawn. Units: metres, seconds, screen pixels.

export const PRESENTATION = {
    locomotion: {
        /** Below this rendered speed a player shows the idle (or keeper-ready) pose. m/s */
        idleSpeed: 0.45,
        /** At or above this speed the run cycle is used instead of the walk cycle. m/s */
        runSpeed: 3.4,
        /**
         * Distance covered by one full walk or run cycle. Leg frames advance with distance travelled, not with time,
         * so a faster player covers visibly more ground per stride instead of just moving the legs faster. m
         */
        walkStride: 1.5,
        runStride: 3.3,
        /** Rendered velocity is measured over ±this window of playback time (used for facing and gait). s */
        velocityWindow: 0.15
    },
    camera: {
        /** Follow zoom = pitch-fit zoom × this, clamped to [followMin, followMax]. Lower shows more context. */
        followFactor: 2.1,
        followMin: 1,
        followMax: 2.1,
        /** Zoom for goal and celebration focus, relative to the follow zoom. */
        focusFactor: 1.3,
        focusMax: 2.6,
        /**
         * The camera centre glides after the interpolated ball (exponential easing in real seconds, independent of
         * frame rate). It trails a sprint by about speed × timeConstant, so runners visibly move across the screen
         * without the camera ever stopping and starting. See highlights/cameraFollow.ts.
         */
        follow: { timeConstant: 0.32, snapDistance: 20 },
        /** Milliseconds for zoom changes between camera modes. */
        zoomMs: 650
    },
    traitBadges: {
        /** How long a trait indicator stays above the player at 1× playback. s */
        seconds: 1.8,
        fadeIn: 0.18,
        fadeOut: 0.4,
        /** At most this many indicators at once; newer and higher-priority effects win. */
        maxVisible: 3,
        /** Indicator size on screen, independent of camera zoom. px */
        size: 22,
        /** Gap between the player's head and the indicator. px (world, before zoom) */
        offset: 56
    }
}

export type PresentationConfig = typeof PRESENTATION
