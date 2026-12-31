import Link from "next/link";

export default function NotFound() {
	return (
		<main className="page">
			<h1>Esa parada o ruta no existe</h1>
			<p>Puede que haya cambiado de código. Búscala por su nombre.</p>
			<p>
				<Link href="/">Buscar un viaje</Link>
			</p>
		</main>
	);
}
