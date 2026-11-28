// Registered via --import so the resolve hook in ts-resolve.mjs
// applies before the fixture's own imports are resolved.
import { register } from "node:module";
register("./ts-resolve.mjs", import.meta.url);
