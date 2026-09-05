const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) =>
    module._compile(
      ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      }).outputText,
      filename,
    );
}
const originalLoad = Module._load;
const jar = new Map();
Module._load = function (name, parent, main) {
  if (name === 'next/headers')
    return {
      cookies: async () => ({
        get: key => jar.get(key),
        set: (key, value, options) => jar.set(key, { value, options }),
        delete: key => jar.delete(key),
      }),
    };
  if (name.startsWith('@/')) name = path.join(__dirname, '..', name.slice(2));
  return originalLoad.call(this, name, parent, main);
};
module.exports = { jar };
