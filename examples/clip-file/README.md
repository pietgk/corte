# Clip file

A model plays a clip that lives in another glTF or GLB file. The clip file has no mesh: it holds
the animation, and its tracks bind to the model's nodes by name.

- `assets/actor.glb` is the model: one node, `Arm`, with a square mesh.
- `assets/performance.glb` is the clip file: one clip, `Hop`, that moves a node named `Arm` up by
  1.5 units and back in one second.
- `Hop.ts` is the film. It declares both files with `Assets.model` and `Assets.clip`, then plays
  `Hop` on the model with `from: performance`, at the film's time.
- `make-assets.ts` writes the two `.glb` files. They are already in `assets/`, so you only need it
  to change them.

Run the example from the repository root:

```sh
bun run corte strip examples/clip-file/Hop.ts --samples 6 --output out/clip-file-strip.png
```

The square rises to its peak at 0.5 seconds and lands back where it started at 1 second, then the clip loops.

To play any other clip file on a model, its node names must match the model's. A node the clip moves
but the model lacks is an error that names it, not a silent skip. The full rules are under "Playing a
clip from another file" in `apps/docs/src/content/pixels-and-3d.md`.
