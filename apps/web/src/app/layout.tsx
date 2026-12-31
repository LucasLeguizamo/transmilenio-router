import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const sans = localFont({ src: "./fonts/Geist-Variable.woff2", weight: "100 900", variable: "--sans", display: "swap" });
const mono = localFont({ src: "./fonts/GeistMono-Variable.woff2", weight: "100 900", variable: "--mono", display: "swap", preload: false });
/** Only for live times. */
const pixel = localFont({ src: "./fonts/GeistPixel-Square.woff2", variable: "--live-face", display: "swap", preload: false });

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
		{ media: "(prefers-color-scheme: light)", color: "#ffffff" },
		{ media: "(prefers-color-scheme: dark)", color: "#000000" },
	],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
	return (
		<html lang="es-CO" className={`${sans.variable} ${mono.variable} ${pixel.variable}`}>
			<body>
				{children}
				<noscript>
					<style>{".map,.handle,.js,.locate,.swap{display:none!important}.panel{margin:0 auto!important}"}</style>
				</noscript>
			</body>
		</html>
	);
}
