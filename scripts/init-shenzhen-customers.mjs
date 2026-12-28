import { provision, productionDirectory } from "../lib/customers/shenzhen-db.mjs"

if (process.argv[2] !== "--create-empty" || process.argv.length !== 3 || process.platform !== "linux" ||
    !process.getuid() || Number(process.versions.node.split(".")[0]) < 24) {
  throw Error("Run once on Node 24+ as the SEN service user with --create-empty.")
}
provision(productionDirectory)
console.log("Empty Shenzhen customer register initialized.")
