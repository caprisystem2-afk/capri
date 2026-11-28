// ESM resolve hook for the pure-node fixtures: the app's lib files
// import each other without extensions ("./money"), which Node's
// ESM loader will not resolve on its own. This appends ".ts" when
// the extensionless path exists as a .ts file. Type stripping is
// Node 24's built-in behaviour; this hook only fixes resolution.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const parentPath = fileURLToPath(context.parentURL);
    const base = path.resolve(path.dirname(parentPath), specifier);
    if (!path.extname(base) && existsSync(base + ".ts")) {
      return { url: "file://" + base + ".ts", shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}
