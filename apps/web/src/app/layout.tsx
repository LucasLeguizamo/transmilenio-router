import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const overpass = localFont({ src: "./fonts/overpass-latin-wght-normal.woff2", weight: "100 900", variable: "--sans", display: "swap",
	// Overpass kerns the space away after "·": the system font draws that one.
	declarations: [{ prop: "unicode-range", value: "U+0-B6, U+B8-FFFF" }] });
const doto = localFont({ src: "./fonts/doto-latin-wght-normal.woff2", weight: "100 900", variable: "--led-face", display: "swap", preload: false });

export async function generateMetadata(): Promise<Metadata> {
	const title = "¿Qué bus me sirve? TransMilenio y SITP en vivo";
	const description = "Escribe de dónde sales y a dónde vas en Bogotá: qué TransMilenio o SITP tomar, en qué vagón y puerta, y por dónde viene el bus ahora.";
	return {
		metadataBase: new URL(await siteUrl()),
		title: { default: title, template: "%s | ¿Qué bus me sirve?" },
		description,
		openGraph: { title, description, locale: "es_CO", type: "website", siteName: "¿Qué bus me sirve?" },
		twitter: { card: "summary_large_image" },
	};
}

export const viewport: Viewport = {
	viewportFit: "cover",
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#0a4a9c" },
		{ media: "(prefers-color-scheme: dark)", color: "#0b1f3d" },
	],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
	return (
		<html lang="es-CO" className={`${overpass.variable} ${doto.variable}`}>
			<body>
				{children}
				<noscript>
					<style>{".map,.handle,.js,.locate,.swap{display:none!important}.panel{margin:0 auto!important}"}</style>
				</noscript>
			</body>
		</html>
	);
}
