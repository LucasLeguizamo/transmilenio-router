"use client";

import { useState } from "react";

export function Copy({ text, what }: { text: string; what: string }) {
	const [done, setDone] = useState(false);
	return (
		<div className="code">
			<code>{text}</code>
			<button
				type="button"
				className="js"
				aria-label={`Copiar ${what}`}
				onClick={async () => {
					await navigator.clipboard.writeText(text);
					setDone(true);
					setTimeout(() => setDone(false), 2_000);
				}}
			>
				<span aria-live="polite">{done ? "Copiado" : "Copiar"}</span>
			</button>
		</div>
	);
}
