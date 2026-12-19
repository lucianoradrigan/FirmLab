// Unpacks a GLB that gltfpack packed (EXT_meshopt_compression, KHR_mesh_quantization) into a plain
// one Blender's importer reads: float positions and normals, no compression. Node names, the node
// tree, transforms, extras and the asset copyright are kept as they are.
// With --stash, each node also carries its own name and extras as JSON text in extras.fm (a string
// survives Blender's import and export untouched; scripts/restaurar.py puts them back after).
//   node desempacar.mjs <in.glb> <out.glb> [--stash]
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";

const [input, output, flag] = process.argv.slice(2);
if (!input || !output) throw new Error("usage: desempacar.mjs <in.glb> <out.glb>");

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(input);
await doc.transform(dequantize());
for (const ext of doc.getRoot().listExtensionsUsed()) {
  if (ext.extensionName === EXTMeshoptCompression.EXTENSION_NAME || ext.extensionName === KHRMeshQuantization.EXTENSION_NAME) ext.dispose();
}
if (flag === "--stash")
  for (const node of doc.getRoot().listNodes()) {
    const extras = node.getExtras();
    node.setExtras({ fm: JSON.stringify({ name: node.getName(), extras }) });
  }
await io.write(output, doc);
console.log(`${input} → ${output}: ${doc.getRoot().listNodes().length} nodes, ${doc.getRoot().listMeshes().length} meshes`);
