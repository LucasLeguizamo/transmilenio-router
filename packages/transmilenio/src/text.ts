/** Lowercase, no accents, single spaces. */
export const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const ABBREVIATIONS: Record<string, string> = {
	av: "avenida", avda: "avenida", ak: "avenida carrera", ac: "avenida calle", cl: "calle", cll: "calle", clle: "calle",
	k: "carrera", kr: "carrera", kra: "carrera", cra: "carrera", cr: "carrera", crr: "carrera", dg: "diagonal", diag: "diagonal",
	tv: "transversal", tr: "transversal", transv: "transversal", br: "barrio", hsp: "hospital", hosp: "hospital", pq: "parque",
	est: "estacion", u: "universidad", univ: "universidad", cc: "centro comercial", ccial: "comercial", urb: "urbanizacion",
	eldorado: "el dorado", aut: "autopista", auto: "autopista", bogota: "bogota",
};

/** Comparable form of a place name: "Av. Jiménez" = "Avenida Jimenez", "C.C. Santafé" = "Centro Comercial Santa Fe". */
export const canon = (text: string) =>
	fold(text)
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
		.replace(/\bc c\b/g, "cc")
		.replace(/\b(ak|ac|av|cl|cll|kr|cra|k|dg|tv)(\d)/g, "$1 $2")
		.split(" ")
		.map((w) => ABBREVIATIONS[w] ?? w)
		.join(" ")
		.replace(/\bsantafe\b/g, "santa fe")
		.replace(/\bportal (de la|de las|de los|del|de) /g, "portal ")
		.trim();
