// Regenerate the vendored loader with node mobile/english/prepare-voice.mjs <vosk-browser/dist/vosk.js>.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const source = readFileSync(process.argv[2], "utf8");
assert.equal(createHash("sha256").update(source).digest("hex"),
  "29504515526e974f4cb053cf08811c4de5fb2a74007c0a5a957db50eaa8d5d0c");
const worker = Buffer.from(source.match(/createBase64WorkerFactory\('([^']+)'/)[1], "base64").toString();
let code = worker.split("var LoadVosk = voskWasm.exports;")[0]
  .replace("var worker_code =", "self.loadVosk =") + "return voskWasm.exports;\n})({});\n";

// The bundled Emscripten version builds JS functions from strings. Implement its
// three embind adapters with closures so Android WebView can keep eval disabled.
/* global makeLegalFunctionName, throwBindingError, runDestructors, __emval_lookupTypes, __emval_addMethodCaller */
function createNamedFunction(name, body) {
  return Object.defineProperty(function (...args) {
    return body.apply(this, args);
  }, "name", {value: makeLegalFunctionName(name)});
}
function craftInvokerFunction(humanName, argTypes, classType, cppInvokerFunc, cppTargetFunc) {
  const method = argTypes[1] !== null && classType !== null;
  const types = argTypes.slice(method ? 1 : 2);
  const stack = types.some(type => type.destructorFunction === undefined);
  return createNamedFunction(humanName, function (...args) {
    if (args.length !== argTypes.length - 2) throwBindingError(humanName + ": invalid argument count");
    const destructors = stack ? [] : null;
    const values = method ? [this, ...args] : args;
    const wired = types.map((type, i) => type.toWireType(destructors, values[i]));
    const result = cppInvokerFunc(cppTargetFunc, ...wired);
    if (stack) runDestructors(destructors);
    else types.forEach((type, i) => { if (type.destructorFunction) type.destructorFunction(wired[i]); });
    if (argTypes[0].name !== "void") return argTypes[0].fromWireType(result);
  });
}
function __emval_get_method_caller(argCount, argTypes) {
  const [ret, ...types] = __emval_lookupTypes(argCount, argTypes);
  return __emval_addMethodCaller(function (handle, name, destructors, pointer) {
    const args = types.map(type => {
      const value = type.readValueFromPointer(pointer);
      pointer += type.argPackAdvance;
      return value;
    });
    const value = handle[name](...args);
    types.forEach((type, i) => { if (type.deleteObject) type.deleteObject(args[i]); });
    if (!ret.isVoid) return ret.toWireType(destructors, value);
  });
}
for (const [fn, next] of [[createNamedFunction, "var emval_free_list="],
  [craftInvokerFunction, "function heap32VectorToArray("],
  [__emval_get_method_caller, "function __emval_incref("]]) {
  const start = code.indexOf("function " + fn.name + "(");
  const end = code.indexOf(next, start);
  assert(start > 0 && end > start);
  code = code.slice(0, start) + fn.toString() + "\n" + code.slice(end);
}
assert.doesNotMatch(code, /new Function\(|new_\(Function,/);
writeFileSync("public/english/speech/vosk.js",
  "/* eslint-disable */\n/* Vosk WASM from vosk-browser 0.0.8, Apache-2.0, see LICENSE.txt. Modified for static JS bindings and engine.js by prepare-voice.mjs. */\n" + code);
