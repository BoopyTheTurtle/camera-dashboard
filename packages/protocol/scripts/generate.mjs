// Regenerates TypeScript and Python types from schemas/v1/*.json.
// Run from anywhere: `npm run generate -w packages/protocol`. CI fails if the output differs
// from what is committed, so always commit generated files together with schema changes.
import { spawnSync } from "node:child_process";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { compileFromFile } from "json-schema-to-typescript";

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const schemaDir = join(pkgDir, "schemas", "v1");
const tsOut = join(pkgDir, "src", "generated", "v1");
const pyOut = join(pkgDir, "python", "camdash_protocol", "generated", "v1");

const schemas = (await readdir(schemaDir)).filter((f) => f.endsWith(".json")).sort();

await rm(tsOut, { recursive: true, force: true });
await rm(pyOut, { recursive: true, force: true });
await mkdir(tsOut, { recursive: true });
await mkdir(pyOut, { recursive: true });

const pyInit = join(pyOut, "..", "__init__.py");
await writeFile(pyInit, '"""Generated protocol models. Do not edit; run the generator."""\n');
await writeFile(join(pyOut, "__init__.py"), '"""Protocol version 1 models."""\n');

for (const file of schemas) {
  const stem = basename(file, ".json");
  const source = relative(pkgDir, join(schemaDir, file)).replaceAll("\\", "/");
  const header = `Generated from ${source} by scripts/generate.mjs. Do not edit.`;

  const ts = await compileFromFile(join(schemaDir, file), {
    cwd: schemaDir,
    bannerComment: `/* ${header} */`,
    additionalProperties: false,
    strictIndexSignatures: true,
    style: { singleQuote: false, printWidth: 100 },
  });
  await writeFile(join(tsOut, `${stem}.ts`), ts);

  const result = spawnSync(
    "uv",
    [
      "run",
      "datamodel-codegen",
      "--input", join(schemaDir, file),
      "--input-file-type", "jsonschema",
      "--output", join(pyOut, `${stem.replaceAll("-", "_")}.py`),
      "--output-model-type", "pydantic_v2.BaseModel",
      "--target-python-version", "3.12",
      "--use-standard-collections",
      "--use-union-operator",
      "--field-constraints",
      "--collapse-root-models",
      "--use-schema-description",
      "--use-field-description",
      "--use-double-quotes",
      "--disable-timestamp",
      "--formatters", "ruff-format", "ruff-check",
      "--custom-file-header", `# ${header}`,
    ],
    { stdio: "inherit", cwd: pkgDir },
  );
  if (result.status !== 0) {
    throw new Error(`datamodel-codegen failed for ${file} (exit ${result.status ?? result.error})`);
  }
}

console.log(`Generated ${schemas.length} schema(s) to TypeScript and Python.`);
