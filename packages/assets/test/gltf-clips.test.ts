import { expect, it } from "@effect/vitest"
import { Document, Format, WebIO } from "@gltf-transform/core"
import { Effect, FileSystem, Path } from "effect"
import { Assets, Space } from "corte-video"
import { services } from "../../../tests/support.ts"
import { bytesOf, performance, readClips } from "../../../tests/fixtures/clip-files.ts"
import { glbClips, gltfClips } from "../src/gltf.ts"

it.effect("reads a clip file on its own: node names, clips, tracks and interpolation", () =>
  Effect.gen(function* () {
    const clips = yield* bytesOf(performance().document).pipe(Effect.flatMap((bytes) => glbClips(bytes)))
    expect(clips.nodes).toEqual(["Arm", "Face"])
    expect(Object.keys(clips.clips)).toEqual(["Walk", "Step", "Talk"])
    const walk = clips.clips["Walk"]
    expect(walk?.duration).toBe(1)
    expect(walk?.tracks.map(({ path, interpolation }) => [path, interpolation])).toEqual([
      ["translation", "LINEAR"],
      ["rotation", "LINEAR"],
      ["weights", "LINEAR"],
    ])
    expect(walk?.tracks[0]).toMatchObject({ node: 0, times: Float32Array.of(0, 1) })
    expect(Array.from(walk?.tracks[0]?.values ?? [])).toEqual([0, 0, 0, 2, 0, 0])
    expect(walk?.tracks[2]).toMatchObject({ node: 1 })
    expect(Array.from(walk?.tracks[2]?.values ?? [])).toEqual([0, 1, 1, 0])
    expect(clips.clips["Step"]?.tracks[0]?.interpolation).toBe("STEP")
    expect(clips.clips["Talk"]?.tracks[0]).toMatchObject({ node: 1, interpolation: "CUBICSPLINE" })
    expect(Array.from(clips.clips["Talk"]?.tracks[0]?.values ?? [])).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0])
  }),
)

it.effect("reads a clip file from disk, and a .gltf with its buffer beside it", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const directory = yield* fs.makeTempDirectoryScoped()
    const { document } = performance()
    yield* fs.writeFile(path.join(directory, "performance.glb"), yield* bytesOf(document))
    const fromGlb = yield* Space.readClip(Assets.clip(path.join(directory, "performance.glb")))
    expect(Object.keys(fromGlb.clips)).toEqual(["Walk", "Step", "Talk"])

    const written = yield* Effect.promise(() =>
      new WebIO().writeJSON(document, { basename: "performance", format: Format.GLTF }),
    )
    for (const [name, bytes] of Object.entries(written.resources)) {
      yield* fs.writeFile(path.join(directory, name), bytes)
    }
    yield* fs.writeFileString(path.join(directory, "performance.gltf"), JSON.stringify(written.json))
    const fromGltf = yield* Space.readClip(Assets.clip(path.join(directory, "performance.gltf")))
    expect(Object.keys(fromGltf.clips)).toEqual(["Walk", "Step", "Talk"])
    expect(fromGltf.nodes).toEqual(["Arm", "Face"])
  }).pipe(Effect.scoped, Effect.provide(services)),
)

it.effect("says when a clip file has no clips or its morph weights don't fit its keys", () =>
  Effect.gen(function* () {
    const empty = new Document()
    empty.createScene().addChild(empty.createNode("Arm"))
    const none = yield* Effect.flip(bytesOf(empty).pipe(Effect.flatMap((bytes) => glbClips(bytes))))
    expect(none).toMatchObject({ _tag: "InvalidGltfError", issue: "The glTF has no animation clips to play" })

    const document = new Document()
    const buffer = document.createBuffer()
    const accessor = (type: "SCALAR", values: ReadonlyArray<number>) =>
      document.createAccessor().setBuffer(buffer).setType(type).setArray(Float32Array.from(values))
    const node = document.createNode("Face")
    document.createScene().addChild(node)
    const sampler = document
      .createAnimationSampler()
      .setInput(accessor("SCALAR", [0, 1]))
      .setOutput(accessor("SCALAR", [0, 1, 0]))
    document
      .createAnimation("Bad")
      .addSampler(sampler)
      .addChannel(document.createAnimationChannel().setTargetNode(node).setTargetPath("weights").setSampler(sampler))
    const bad = yield* Effect.flip(bytesOf(document).pipe(Effect.flatMap((bytes) => glbClips(bytes))))
    expect(bad).toMatchObject({ _tag: "InvalidGltfError" })
    expect(bad.message).toContain("whole targets")
  }),
)

it.effect("reads a .gltf clip file's JSON with its buffer embedded", () =>
  Effect.gen(function* () {
    const times = new Float32Array([0, 1])
    const moves = new Float32Array([0, 0, 0, 2, 0, 0])
    const binary = new Uint8Array(times.byteLength + moves.byteLength)
    binary.set(new Uint8Array(times.buffer), 0)
    binary.set(new Uint8Array(moves.buffer), times.byteLength)
    let encoded = ""
    for (const byte of binary) encoded += String.fromCharCode(byte)
    const document = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "Arm" }],
      animations: [
        {
          name: "Move",
          samplers: [{ input: 0, output: 1 }],
          channels: [{ sampler: 0, target: { node: 0, path: "translation" } }],
        },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 2, type: "SCALAR" },
        { bufferView: 1, componentType: 5126, count: 2, type: "VEC3" },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: times.byteLength },
        { buffer: 0, byteOffset: times.byteLength, byteLength: moves.byteLength },
      ],
      buffers: [{ byteLength: binary.byteLength, uri: `data:application/octet-stream;base64,${btoa(encoded)}` }],
    }
    const clips = yield* gltfClips(JSON.stringify(document))
    expect(clips.nodes).toEqual(["Arm"])
    expect(clips.clips["Move"]?.tracks[0]?.values).toEqual(moves)
  }),
)

// A reviewer's case: unnamed nodes whose child is listed before its root. The model reader numbers
// the root first, so the clip file must too, or "node 0" would name two different nodes.
it.effect("names unnamed nodes in the order a model numbers them, not in document order", () =>
  Effect.gen(function* () {
    const document = new Document()
    const buffer = document.createBuffer()
    const child = document.createNode("")
    const root = document.createNode("")
    root.addChild(child)
    document.createScene().addChild(root)
    const times = document.createAccessor().setBuffer(buffer).setType("SCALAR").setArray(Float32Array.of(0, 1))
    const values = document
      .createAccessor()
      .setBuffer(buffer)
      .setType("VEC3")
      .setArray(Float32Array.of(0, 0, 0, 1, 0, 0))
    const sampler = document.createAnimationSampler().setInput(times).setOutput(values)
    document
      .createAnimation("Move")
      .addSampler(sampler)
      .addChannel(
        document.createAnimationChannel().setTargetNode(child).setTargetPath("translation").setSampler(sampler),
      )
    const clips = yield* bytesOf(document).pipe(Effect.flatMap((bytes) => glbClips(bytes)))
    expect(clips.nodes).toEqual(["node 0", "node 1"])
    expect(clips.clips["Move"]?.tracks[0]?.node).toBe(1)
  }),
)

it.effect("keeps a scene node's name and numbers an off-scene node that shares it by its own position", () =>
  Effect.gen(function* () {
    // The off-scene Arm comes first in the document, but the scene's nodes are numbered first, so
    // the scene's Arm keeps its name and the off-scene Arm is numbered by its place, 1, among all nodes.
    const document = new Document()
    const offScene = document.createNode("Arm")
    const sceneArm = document.createNode("Arm")
    document.createScene().addChild(sceneArm)
    document.createScene("Other").addChild(offScene)
    const buffer = document.createBuffer()
    const times = document.createAccessor().setBuffer(buffer).setType("SCALAR").setArray(Float32Array.of(0, 1))
    const values = document
      .createAccessor()
      .setBuffer(buffer)
      .setType("VEC3")
      .setArray(Float32Array.of(0, 0, 0, 1, 0, 0))
    const sampler = document.createAnimationSampler().setInput(times).setOutput(values)
    document
      .createAnimation("Move")
      .addSampler(sampler)
      .addChannel(
        document.createAnimationChannel().setTargetNode(offScene).setTargetPath("translation").setSampler(sampler),
      )
    const clips = yield* readClips(document)
    expect(clips.nodes).toEqual(["Arm", "Arm [1]"])
    expect(clips.clips["Move"]?.tracks[0]?.node).toBe(1)
  }),
)

it.effect("refuses a translation track whose values don't fit its keys, instead of inventing motion", () =>
  Effect.gen(function* () {
    const document = new Document()
    const buffer = document.createBuffer()
    const accessor = (type: "SCALAR" | "VEC3", values: ReadonlyArray<number>) =>
      document.createAccessor().setBuffer(buffer).setType(type).setArray(Float32Array.from(values))
    const node = document.createNode("Arm")
    document.createScene().addChild(node)
    // Two keys need two VEC3 values; this one holds a single VEC3 and a lone number.
    const sampler = document
      .createAnimationSampler()
      .setInput(accessor("SCALAR", [0, 1]))
      .setOutput(accessor("VEC3", [0, 0, 0, 1]))
    document
      .createAnimation("Short")
      .addSampler(sampler)
      .addChannel(
        document.createAnimationChannel().setTargetNode(node).setTargetPath("translation").setSampler(sampler),
      )
    const bad = yield* Effect.flip(bytesOf(document).pipe(Effect.flatMap((bytes) => glbClips(bytes))))
    expect(bad).toMatchObject({ _tag: "InvalidGltfError" })
    expect(bad.message).toContain("translation values for its 2 keys")
  }),
)
