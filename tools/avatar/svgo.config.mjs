// svgo for the avatar: everything the preset does, except what would touch the groups the CSS
// animates (their ids, their nesting) or move attributes between groups and paths. No global
// floatPrecision: forcing 0 decimals changed the render (compare.mjs caught it).
export default {
  multipass: true,
  plugins: [
    {
      name: "preset-default",
      params: {
        overrides: {
          cleanupIds: false,
          collapseGroups: false,
          moveGroupAttrsToElems: false,
          moveElemsAttrsToGroup: false,
          mergePaths: false,
          convertShapeToPath: false,
        },
      },
    },
  ],
};
