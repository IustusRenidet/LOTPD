const XLSX = require("xlsx");
const { attach, startTransaction, trQuery, commit, rollback } = require("./firebird");
const SQL = require("./sql");

function must(v, name) {
  if (v === undefined || v === null || String(v).trim() === "") throw new Error(`Falta ${name}`);
  return v;
}

function toNumber(v, name) {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} invalido`);
  return n;
}

function toDate(v, name) {
  if (v instanceof Date) return v;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new Error(`${name} invalida`);
  return d;
}

async function importFromExcel({ dbCfg, companyNum, excelPath, sheetName, mapping, mode, duplicatePolicy }) {
  if (mode && mode !== "link_existing") {
    return { ok: false, error: "Modo no permitido. Usa vincular a movimientos existentes." };
  }

  // duplicatePolicy: "update" | "reject" (default: reject)
  const dup = duplicatePolicy ?? "reject";

  const wb = XLSX.readFile(excelPath, { cellDates: true });
  const ws = wb.Sheets[sheetName];
  if (!ws) return { ok: false, error: `No existe la hoja: ${sheetName}` };

  const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });

  const report = {
    inserted: 0,
    updated: 0,
    linked: 0,
    skipped: 0,
    errors: []
  };

  let db;
  try {
    db = await attach(dbCfg);

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rowNum = i + 2;
      let tr;

      try {
        tr = await startTransaction(db);

        const CVE_ART = String(must(r[mapping.cve_art], "CVE_ART")).trim();
        const CVE_ALM = toNumber(must(r[mapping.cve_alm], "CVE_ALM"), "CVE_ALM");
        const PEDIMENTO = String(must(r[mapping.pedimento], "PEDIMENTO")).trim();

        const pedSatRaw = mapping.pedimento_sat ? String(r[mapping.pedimento_sat]).trim() : "";
        const PEDIMENTOSAT = pedSatRaw ? pedSatRaw : PEDIMENTO;

        const CANTIDAD = toNumber(must(r[mapping.cantidad], "CANTIDAD"), "CANTIDAD");
        if (CANTIDAD <= 0) throw new Error("CANTIDAD debe ser > 0");

        const FCHADUANA = toDate(must(r[mapping.fch_aduana], "FCHADUANA"), "FCHADUANA");

        let rowInserted = 0;
        let rowUpdated = 0;
        let rowLinked = 0;

        // Paso A: resolver/crear LTPD
        const found = await trQuery(tr, SQL.findLtpdByKey(companyNum), [CVE_ART, CVE_ALM, PEDIMENTOSAT]);
        let REG_LTPD = null;

        if (found?.length) {
          REG_LTPD = found[0].REG_LTPD;
          if (dup === "reject") {
            throw new Error("Duplicado LTPD (policy=reject)");
          }
          if (dup === "update") {
            await trQuery(tr, SQL.updateLtpdQtyAndDate(companyNum), [CANTIDAD, FCHADUANA, REG_LTPD]);
            rowUpdated = 1;
          } else if (dup !== "reject") {
            throw new Error(`duplicatePolicy invalida: ${dup}`);
          }
        } else {
          const next = await trQuery(tr, SQL.nextRegLtpd(companyNum));
          REG_LTPD = next[0].NEXT_ID;

          await trQuery(tr, SQL.insertLtpd(companyNum), [
            CVE_ART,
            PEDIMENTO,
            CVE_ALM,
            FCHADUANA,
            CANTIDAD,
            REG_LTPD,
            PEDIMENTOSAT
          ]);
          rowInserted = 1;
        }

        // Paso B: encontrar movimiento MINVE (NUM_MOV preferido)
        let mov = null;
        let usedNumMov = false;
        let NUM_MOV = null;

        if (mapping?.num_mov) {
          const rawNumMov = r[mapping.num_mov];
          if (rawNumMov !== undefined && rawNumMov !== null && String(rawNumMov).trim() !== "") {
            NUM_MOV = toNumber(rawNumMov, "NUM_MOV");
            usedNumMov = true;
            mov = await trQuery(tr, SQL.findMinveByNumMov(companyNum), [NUM_MOV]);
          }
        }

        if (usedNumMov) {
          if (!mov?.length) {
            throw new Error(`No se encontro MINVE${SQL.suf(companyNum)} para NUM_MOV=${NUM_MOV}`);
          }
        } else {
          const REFER = String(must(r[mapping.refer], "REFER")).trim();
          const CVE_CPTO = toNumber(must(r[mapping.cve_cpto], "CVE_CPTO"), "CVE_CPTO");
          mov = await trQuery(tr, SQL.findMinveByKey(companyNum), [CVE_ART, CVE_CPTO, REFER]);
          if (!mov?.length) {
            throw new Error(
              `No se encontro MINVE${SQL.suf(companyNum)} para CVE_ART=${CVE_ART}, CVE_CPTO=${CVE_CPTO}, REFER=${REFER}`
            );
          }
        }

        // Paso C: asegurar E_LTPD en MINVE
        let E_LTPD = mov[0].E_LTPD;

        if (!E_LTPD || Number(E_LTPD) === 0) {
          const nx = await trQuery(tr, SQL.nextELtpdFromMinve(companyNum));
          E_LTPD = nx[0].NEXT_E;
          await trQuery(tr, SQL.setMinveELtpd(companyNum), [E_LTPD, mov[0].NUM_MOV]);
        }

        // Paso D: insertar enlace evitando duplicados
        const linkFound = await trQuery(tr, SQL.findEnlaceLtpd(companyNum), [E_LTPD, REG_LTPD]);
        if (linkFound?.length) {
          throw new Error(`Enlace ya existe para E_LTPD=${E_LTPD}, REG_LTPD=${REG_LTPD}`);
        }

        await trQuery(tr, SQL.insertEnlaceLtpd(companyNum), [E_LTPD, REG_LTPD, CANTIDAD, 0]);
        rowLinked = 1;

        await commit(tr);

        report.inserted += rowInserted;
        report.updated += rowUpdated;
        report.linked += rowLinked;
      } catch (rowErr) {
        if (tr) await rollback(tr);
        report.skipped++;
        report.errors.push({ row: rowNum, error: String(rowErr?.message ?? rowErr) });
      }
    }

    return { ok: true, report };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e), report };
  } finally {
    if (db) db.detach();
  }
}

module.exports = { importFromExcel };
