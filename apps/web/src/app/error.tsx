"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
	return (
		<main className="page">
			<h1>Algo falló de nuestro lado</h1>
			<p>Tu viaje no se perdió: sigue en la dirección de esta página.</p>
			<button type="button" className="quiet" onClick={reset}>
				Intentar de nuevo
			</button>
		</main>
	);
}
