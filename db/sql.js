function suf(companyNum) {
  return String(companyNum).padStart(2, "0");
}

function tbl(base, companyNum) {
  return `${base}${suf(companyNum)}`;
}

module.exports = {
  suf,
  tbl,

  nextRegLtpd: (companyNum) => `SELECT COALESCE(MAX(REG_LTPD), 0) + 1 AS NEXT_ID FROM ${tbl("LTPD", companyNum)}`,

  // búsqueda por (CVE_ART, CVE_ALM, PEDIMENTOSAT) para evitar duplicado lógico
  findLtpdByKey: (companyNum) => `
    SELECT REG_LTPD
    FROM ${tbl("LTPD", companyNum)}
    WHERE CVE_ART = ?
      AND CVE_ALM = ?
      AND PEDIMENTOSAT = ?
  `,

  insertLtpd: (companyNum) => `
    INSERT INTO ${tbl("LTPD", companyNum)}
      (CVE_ART, PEDIMENTO, CVE_ALM, FCHADUANA, CANTIDAD, REG_LTPD, STATUS, PEDIMENTOSAT)
    VALUES
      (?, ?, ?, ?, ?, ?, 'A', ?)
  `,

  updateLtpdQtyAndDate: (companyNum) => `
    UPDATE ${tbl("LTPD", companyNum)}
    SET CANTIDAD = ?, FCHADUANA = ?
    WHERE REG_LTPD = ?
  `,

  // ENLACE_LTPDxx
  insertEnlaceLtpd: (companyNum) => `
    INSERT INTO ${tbl("ENLACE_LTPD", companyNum)} (E_LTPD, REG_LTPD, CANTIDAD, PXRS)
    VALUES (?, ?, ?, ?)
  `,

  findEnlaceLtpd: (companyNum) => `
    SELECT FIRST 1 E_LTPD
    FROM ${tbl("ENLACE_LTPD", companyNum)}
    WHERE E_LTPD = ?
      AND REG_LTPD = ?
  `,

  findMinveByNumMov: (companyNum) => `
    SELECT NUM_MOV, E_LTPD
    FROM ${tbl("MINVE", companyNum)}
    WHERE NUM_MOV = ?
  `,

  // MINVExx: localizar movimiento existente por llave configurable (mínimo: CVE_ART + CVE_CPTO + REFER)
  findMinveByKey: (companyNum) => `
    SELECT FIRST 1 NUM_MOV, E_LTPD
    FROM ${tbl("MINVE", companyNum)}
    WHERE CVE_ART = ?
      AND CVE_CPTO = ?
      AND REFER = ?
    ORDER BY NUM_MOV DESC
  `,

  nextELtpdFromMinve: (companyNum) => `
    SELECT COALESCE(MAX(E_LTPD), 0) + 1 AS NEXT_E
    FROM ${tbl("MINVE", companyNum)}
  `,

  setMinveELtpd: (companyNum) => `
    UPDATE ${tbl("MINVE", companyNum)}
    SET E_LTPD = ?
    WHERE NUM_MOV = ?
  `
};
