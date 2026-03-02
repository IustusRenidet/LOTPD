const fs = require("fs");
const path = require("path");

/**
 * Detecta empresas por estructura:
 *   <base>\SAE{x}.00\Empresa{NN}\Datos\*.FDB
 * 
 * Busca en:
 *   C:\Program Files (x86)\Common Files\Aspel\Sistemas Aspel\
 * 
 * Donde SAE{x}.00 puede ser SAE8.00, SAE9.00, SAE10.00, etc.
 * Empresa{NN} puede ser Empresa01, Empresa02, ..., Empresa99
 * El archivo FDB puede tener cualquier nombre (usualmente SAE90EMPRE{NN}.FDB)
 */
function detectSae9CompaniesFromLocalPath() {
  const candidates = [];
  const baseRoot = "C:\\Program Files (x86)\\Common Files\\Aspel\\Sistemas Aspel";
  const foundBases = [];

  if (!fs.existsSync(baseRoot)) {
    return {
      ok: true,
      basePaths: [],
      companies: [],
      message: "No se encontró la carpeta de Aspel"
    };
  }

  try {
    // Buscar todas las carpetas SAE*.00
    const sistemasAspel = fs.readdirSync(baseRoot, { withFileTypes: true });
    
    for (const saeFolder of sistemasAspel) {
      if (!saeFolder.isDirectory()) continue;
      
      // Buscar carpetas que coincidan con SAE*.00 (SAE8.00, SAE9.00, SAE10.00, etc.)
      const saeMatch = /^SAE(\d+)\.00$/i.exec(saeFolder.name);
      if (!saeMatch) continue;

      const saePath = path.join(baseRoot, saeFolder.name);
      foundBases.push(saePath);

      // Buscar carpetas Empresa* dentro de cada SAE*.00
      let empresas = [];
      try {
        empresas = fs.readdirSync(saePath, { withFileTypes: true });
      } catch (err) {
        console.error(`Error leyendo ${saePath}:`, err);
        continue;
      }

      for (const empresa of empresas) {
        if (!empresa.isDirectory()) continue;
        
        // Buscar carpetas EmpresaNN (01-99)
        const empresaMatch = /^Empresa(\d{1,2})$/i.exec(empresa.name);
        if (!empresaMatch) continue;

        const numEmp = empresaMatch[1].padStart(2, '0'); // Asegura dos dígitos
        const datosPath = path.join(saePath, empresa.name, "Datos");
        
        if (!fs.existsSync(datosPath)) continue;

        // Buscar cualquier archivo .FDB en la carpeta Datos
        let fdbFiles = [];
        try {
          fdbFiles = fs.readdirSync(datosPath)
            .filter(f => f.toUpperCase().endsWith('.FDB'));
        } catch (err) {
          console.error(`Error leyendo ${datosPath}:`, err);
          continue;
        }

        // Preferir SAE90EMPRE{NN}.FDB, pero aceptar cualquier .FDB
        let selectedFdb = null;
        const expectedName = `SAE90EMPRE${numEmp}.FDB`;
        
        if (fdbFiles.find(f => f.toUpperCase() === expectedName.toUpperCase())) {
          selectedFdb = expectedName;
        } else if (fdbFiles.length > 0) {
          selectedFdb = fdbFiles[0]; // Tomar el primero disponible
        }

        if (selectedFdb) {
          const fdbPath = path.join(datosPath, selectedFdb);
          candidates.push({
            num_emp: Number(numEmp),
            empresa_folder: empresa.name,
            sae_version: saeFolder.name,
            database: fdbPath,
            label: `${empresa.name} (${saeFolder.name}) — ${fdbPath}`
          });
        }
      }
    }
  } catch (err) {
    console.error("Error en detección de empresas SAE:", err);
    return {
      ok: false,
      error: String(err.message),
      basePaths: [],
      companies: []
    };
  }

  // Ordena por num_emp
  candidates.sort((a, b) => a.num_emp - b.num_emp);

  return {
    ok: true,
    basePaths: foundBases,
    companies: candidates
  };
}

module.exports = { detectSae9CompaniesFromLocalPath };
