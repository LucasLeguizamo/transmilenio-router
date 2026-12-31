"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { slug } from "@/lib/format";
import { Plate } from "./signs";

export interface RouteChoice {
	route: string;
	name: string;
	color: string;
}

const SHOWN = 8;
/** By code first ("b1" finds B1, B10, B11), then by where it goes ("suba"). */
export function findRoutes(routes: RouteChoice[], typed: string): RouteChoice[] {
	const q = slug(typed);
	if (!q) return [];
	const byCode = routes.filter((r) => slug(r.route).startsWith(q));
	const byName = q.length < 3 ? [] : routes.filter((r) => !byCode.includes(r) && slug(r.name).includes(q));
	return [...byCode, ...byName].slice(0, SHOWN);
}

interface Props {
	routes: RouteChoice[];
	input: RefObject<HTMLInputElement | null>;
	/** Returns what is wrong with the choice, or nothing. */
	onAdd: (code: string) => string | undefined;
}

/** A text field with suggestions, by keyboard, touch or screen reader. */
export function RoutePicker({ routes, input, onAdd }: Props) {
	const uid = useId();
	const [typed, setTyped] = useState("");
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(-1);
	const [wrong, setWrong] = useState("");
	const list = useRef<HTMLUListElement>(null);
	const shown = open ? findRoutes(routes, typed) : [];

	function add(code: string) {
		const problem = onAdd(code);
		setWrong(problem ?? "");
		setOpen(false);
		setActive(-1);
		if (!problem) setTyped("");
	}
	const move = (to: number) => {
		const i = (to + shown.length) % shown.length;
		setActive(i);
		list.current?.children[i]?.scrollIntoView({ block: "nearest" });
	};

	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				const text = typed.trim();
				if (!text) return void input.current?.focus();
				const exact = routes.find((r) => r.route.toLowerCase() === text.toLowerCase());
				if (exact) add(exact.route);
				else setWrong(`No encontramos la ruta «${text}». Escribe su código, como B11 o 291.`);
			}}
		>
			<label htmlFor={`${uid}-in`}>Código o destino de la ruta</label>
			<div className="picker-field">
				<input
					ref={input}
					id={`${uid}-in`}
					value={typed}
					placeholder="B11, 291…"
					maxLength={40}
					autoComplete="off"
					autoCorrect="off"
					spellCheck={false}
					enterKeyHint="done"
					role="combobox"
					aria-autocomplete="list"
					aria-expanded={shown.length > 0}
					aria-controls={`${uid}-list`}
					aria-activedescendant={shown[active] ? `${uid}-${active}` : undefined}
					aria-invalid={wrong ? true : undefined}
					aria-describedby={wrong ? `${uid}-wrong` : undefined}
					onChange={(e) => {
						setTyped(e.target.value);
						setOpen(true);
						setActive(-1);
						setWrong("");
					}}
					onBlur={() => setOpen(false)}
					onKeyDown={(e) => {
						if (e.key === "ArrowDown" && !open) return setOpen(true);
						if (!shown.length) return;
						if (e.key === "ArrowDown") move(active + 1);
						else if (e.key === "ArrowUp") move(active < 0 ? shown.length - 1 : active - 1);
						else if (e.key === "Enter" && shown[active]) add(shown[active].route);
						else if (e.key === "Escape") setOpen(false);
						else return;
						e.preventDefault();
					}}
				/>
				<button type="submit" className="quiet">
					Agregar
				</button>
				<ul id={`${uid}-list`} ref={list} role="listbox" aria-label="Rutas sugeridas" className="options" hidden={!shown.length}>
					{shown.map((r, i) => (
						<li
							key={r.route}
							id={`${uid}-${i}`}
							role="option"
							aria-selected={i === active}
							// Keeps the focus in the input, so blur does not close the list before the click.
							onMouseDown={(e) => e.preventDefault()}
							onClick={() => add(r.route)}
						>
							<Plate code={r.route} color={r.color} />
							<span>{r.name}</span>
						</li>
					))}
				</ul>
			</div>
			<p id={`${uid}-wrong`} role="alert" className="wrong">
				{wrong}
			</p>
			<span className="sr" role="status">
				{shown.length ? `${shown.length} ${shown.length === 1 ? "sugerencia" : "sugerencias"}. Usa las flechas para elegir.` : ""}
			</span>
		</form>
	);
}
