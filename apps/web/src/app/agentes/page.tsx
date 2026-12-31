import type { Metadata } from "next";
import Link from "next/link";
import { Copy } from "@/components/Copy";
import { McpDemo } from "@/components/McpDemo";
import { Footer } from "@/components/Planner";
import { siteUrl } from "@/lib/site";

const title = "Para agentes: MCP, terminal y API de TransMilenio y SITP";
const description = "Conecta Claude, ChatGPT, Cursor o VS Code para que tu asistente te diga qué bus tomar en Bogotá, con buses en vivo y sin llave de API.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/agentes" }, openGraph: { title, description } };

export default async function Agents() {
	const site = await siteUrl();
	const url = `${site}/api/mcp`;
	const cursor = `cursor://anysphere.cursor-deeplink/mcp/install?name=transmilenio&config=${encodeURIComponent(btoa(JSON.stringify({ url })))}`;
	const vscode = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "transmilenio", type: "http", url }))}`;
	return (
		<>
			<header className="sign agents-top">
				<Link className="back" href="/">
					Buscar un viaje
				</Link>
				<h1>Pregúntale a tu asistente qué bus te sirve</h1>
				<p>Las mismas respuestas de esta página, dentro de Claude, ChatGPT, Cursor, VS Code o tu terminal. Gratis y sin llave de API.</p>
			</header>
			<main className="agents">
				<section>
					<h2>Conéctalo</h2>
					<p>Esta es la dirección del servidor MCP. Sirve en cualquier aplicación que acepte servidores remotos.</p>
					<Copy text={url} what="la dirección del servidor" />
					<ul className="clients">
						<li>
							<h3>Claude</h3>
							<p>Copia la dirección, abre los conectores, elige «Agregar conector personalizado» y pégala.</p>
							<a className="install" href="https://claude.ai/settings/connectors" rel="noreferrer">
								Abrir conectores de Claude
							</a>
							<p>En Claude Code, una línea:</p>
							<Copy text={`claude mcp add --transport http transmilenio ${url}`} what="el comando de Claude Code" />
						</li>
						<li>
							<h3>ChatGPT</h3>
							<p>Copia la dirección, toca el botón «+», elige «Add custom MCP server» y pégala.</p>
							<a className="install" href="https://chatgpt.com/plugins" rel="noreferrer">
								Abrir plugins de ChatGPT
							</a>
						</li>
						<li>
							<h3>Cursor</h3>
							<a className="install" href={cursor}>
								Instalar en Cursor
							</a>
						</li>
						<li>
							<h3>VS Code</h3>
							<a className="install" href={vscode}>
								Instalar en VS Code
							</a>
						</li>
					</ul>
				</section>
				<section>
					<h2>Así responde</h2>
					<p>No es una imagen: es la vista que recibe tu asistente, con los buses de ahora.</p>
					<p className="asked">Estoy en San Felipe, ¿cómo llego al centro comercial Santa Fe?</p>
					<McpDemo />
				</section>
				<section>
					<h2>En la terminal</h2>
					<p>Necesitas Node.js 22 o más nuevo.</p>
					<Copy text='npx transmilenio trip "San Felipe" "Centro Comercial Santa Fe"' what="el comando" />
				</section>
				<section>
					<h2>API JSON</h2>
					<p>
						Abierta y sin llave. La descripción completa está en <a href="/api/v1/openapi.json">OpenAPI</a>.
					</p>
					<Copy text={`curl "${site}/api/v1/trips?origin=San+Felipe&destination=Centro+Comercial+Santa+Fe"`} what="el ejemplo" />
					<dl>
						<div>
							<dt>Los lugares ambiguos traen alternativas</dt>
							<dd>Muéstralas: «Santa Fe» es un barrio del centro y también un centro comercial del norte.</dd>
						</div>
						<div>
							<dt>Un horario no es un bus en vivo</dt>
							<dd>Cada llegada dice si es en vivo (live) o programada (scheduled), y la respuesta trae la hora del dato.</dd>
						</div>
					</dl>
				</section>
			</main>
			<div className="agents">
				<Footer />
			</div>
		</>
	);
}
