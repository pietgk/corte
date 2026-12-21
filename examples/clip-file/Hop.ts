import { Effect } from "effect"
import { Assets, Film, Space, Video } from "corte-video"

// Hop: a model plays a clip that lives in another file. The clip file, performance.glb, has a clip
// named Hop that moves a node named Arm; the model's own Arm is the square in actor.glb. The clip
// binds to the model's Arm by name, so any model with a node called Arm can play it. Nothing about
// the model changes to take the clip.

const video = { width: 640, height: 360, fps: 24 }

const actor = Assets.model(new URL("./assets/actor.glb", import.meta.url))
const performance = Assets.clip(new URL("./assets/performance.glb", import.meta.url))

const camera: Space.Camera = {
  position: [0, 0.6, 6],
  target: [0, 0.6, 0],
  projection: { kind: "orthographic", height: 4 },
}

const Stage = Space.view({
  name: "ClipStage",
  reads: { time: Video.Time },
  view: (h) =>
    h.world
      .camera(camera)
      .children(h.mesh(actor).animation({ clip: "Hop", from: performance, time: h.reads.time.age })),
})

const Shot = Video.view({ name: "Hop", view: (h) => h.space(Stage(h, {})) })

export default Film.entry(Film.make({ video, timeline: () => Film.shot(Shot, Effect.sleep("2 seconds")) }))
