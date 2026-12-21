import { Document, WebIO } from "@gltf-transform/core"
import { Effect, FileSystem, Path } from "effect"
import { BunRuntime, BunServices } from "@effect/platform-bun"

// Writes the two files the Hop film reads: a model with one node, "Arm", and a clip file with a
// clip, "Hop", that moves a node of that name. The clip file has no mesh, so it can drive any model
// whose node is named Arm. Run it once with `bun examples/clip-file/make-assets.ts`.

const square = (document: Document, buffer: ReturnType<Document["createBuffer"]>) => {
  const accessor = (type: "VEC3" | "SCALAR", array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) =>
    document.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  return document
    .createPrimitive()
    .setAttribute("POSITION", accessor("VEC3", new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0])))
    .setAttribute("NORMAL", accessor("VEC3", new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])))
    .setIndices(accessor("SCALAR", new Uint16Array([0, 1, 2, 0, 2, 3])))
}

const actor = () => {
  const document = new Document()
  const buffer = document.createBuffer()
  const mesh = document.createMesh().addPrimitive(square(document, buffer))
  const arm = document.createNode("Arm").setMesh(mesh).setScale([0.6, 0.6, 1])
  document.createScene().addChild(arm)
  return document
}

const performance = () => {
  const document = new Document()
  const buffer = document.createBuffer()
  const data = (type: "SCALAR" | "VEC3", values: ReadonlyArray<number>) =>
    document.createAccessor().setType(type).setArray(Float32Array.from(values)).setBuffer(buffer)
  // Up for half a second and back down, a hop of 1.5 units, LINEAR between the keys.
  const times = data("SCALAR", [0, 0.5, 1])
  const heights = data("VEC3", [0, 0, 0, 0, 1.5, 0, 0, 0, 0])
  const sampler = document.createAnimationSampler().setInput(times).setOutput(heights).setInterpolation("LINEAR")
  const arm = document.createNode("Arm")
  document.createScene().addChild(arm)
  document
    .createAnimation("Hop")
    .addSampler(sampler)
    .addChannel(document.createAnimationChannel().setTargetNode(arm).setTargetPath("translation").setSampler(sampler))
  return document
}

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const directory = path.join(import.meta.dirname, "assets")
  const io = new WebIO()
  yield* fs.writeFile(path.join(directory, "actor.glb"), yield* Effect.promise(() => io.writeBinary(actor())))
  yield* fs.writeFile(
    path.join(directory, "performance.glb"),
    yield* Effect.promise(() => io.writeBinary(performance())),
  )
}).pipe(Effect.provide(BunServices.layer))

BunRuntime.runMain(main)
