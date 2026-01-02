const fs = require("fs");
const path = require("path");

/**
 * Detecta empresas por estructura:
 *   <base>\EmpresaNN\Datos\SAE90EMPRENN.FDB
 *
 * Por defecto busca en:
 *   C:\Program Files (x86)\Common Files\Aspel\Sistemas Aspel\SAE9.00
 * y si no existe, intenta localizar "SAE9.00" bajo:
 *   C:\Program Files (x86)\Common Files\Aspel\Sistemas Aspel\
 */
function detectSae9CompaniesFromLocalPath() {
  const candidates = [];

  const basePrimary = "C:\\Program Files (x86)\\Common Files\\Aspel\\Sistemas Aspel\\SAE9.00";
  const baseRoot = "C:\\Program Files (x86)\\Common Files\\Aspel\\Sistemas Aspel";

  const bases = [];
  if (fs.existsSync(basePrimary)) {
    bases.push(basePrimary);
  } else if (fs.existsSync(baseRoot)) {
    // intenta encontrar SAE9.00 como subcarpeta
    const maybe = path.join(baseRoot, "SAE9.00");
    if (fs.existsSync(maybe)) bases.push(maybe);
  }

  for (const base of bases) {
    let entries = [];
    try {
      entries = fs.readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const name = e.name; // Empresa01, Empresa02...
      const m = /^Empresa(\d{2})$/i.exec(name);
      if (!m) continue;

      const nn = m[1];
      const fdb = path.join(base, name, "Datos", `SAE90EMPRE${nn}.FDB`);
      if (fs.existsSync(fdb)) {
        candidates.push({
          num_emp: Number(nn),
          empresa_folder: name,
          database: fdb,
          label: `${name} — ${fdb}`
        });
      }
    }
  }

  // Ordena por num_emp
  candidates.sort((a, b) => a.num_emp - b.num_emp);

  return {
    ok: true,
    basePaths: bases,
    companies: candidates
  };
}

module.exports = { detectSae9CompaniesFromLocalPath };
