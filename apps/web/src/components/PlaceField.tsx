"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Place } from "transmilenio";
import { Icon } from "./Icon";

export interface End {
	text: string;
	/** Place id, once the rider picks a suggestion. Typing clears it. */
	id: string;
}

interface Props {
	label: string;
	name: "de" | "a";
	idName: "o" | "d";
	placeholder: string;
	value: End;
	onChange: (value: End) => void;
	action?: ReactNode;
}

export function PlaceField({ label, name, idName, placeholder, value, onChange, action }: Props) {
	const uid = useId();
	const [places, setPlaces] = useState<Place[]>([]);
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(-1);
	const [typed, setTyped] = useState("");
	const list = useRef<HTMLUListElement>(null);

	useEffect(() => {
		const q = typed.trim();
		if (q.length < 2) return;
		const abort = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const res = await fetch(`/api/v1/places?${new URLSearchParams({ q })}`, { signal: abort.signal });
				if (!res.ok) return;
				setPlaces(((await res.json()) as { places: Place[] }).places);
				setActive(-1);
			} catch {
				// Suggestions are a help: without them the text still plans the trip.
			}
		}, 160);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	}, [typed]);

	const shown = open && typed.trim().length >= 2 ? places : [];
	const pick = (p: Place) => {
		onChange({ text: p.name, id: p.id });
		setTyped("");
		setPlaces([]);
		setOpen(false);
	};
	const move = (to: number) => {
		const i = (to + shown.length) % shown.length;
		setActive(i);
		list.current?.children[i]?.scrollIntoView({ block: "nearest" });
	};

	return (
		<div className="field">
			<div className="field-head">
				<label htmlFor={`${uid}-in`}>{label}</label>
				{action}
			</div>
			<input
				id={`${uid}-in`}
				name={name}
				value={value.text}
				placeholder={placeholder}
				required
				minLength={2}
				maxLength={120}
				autoComplete="off"
				autoCorrect="off"
				spellCheck={false}
				enterKeyHint="search"
				role="combobox"
				aria-autocomplete="list"
				aria-expanded={shown.length > 0}
				aria-controls={`${uid}-list`}
				aria-activedescendant={shown[active] ? `${uid}-${active}` : undefined}
				onChange={(e) => {
					onChange({ text: e.target.value, id: "" });
					setTyped(e.target.value);
					setOpen(true);
				}}
				onFocus={(e) => e.target.select()}
				onBlur={() => setOpen(false)}
				onKeyDown={(e) => {
					if (!shown.length) return;
					if (e.key === "ArrowDown") move(active + 1);
					else if (e.key === "ArrowUp") move(active < 0 ? shown.length - 1 : active - 1);
					else if (e.key === "Enter" && shown[active]) pick(shown[active]);
					else if (e.key === "Escape") setOpen(false);
					else return;
					e.preventDefault();
				}}
			/>
			{value.id && <input type="hidden" name={idName} value={value.id} />}
			<ul id={`${uid}-list`} ref={list} role="listbox" aria-label={`Sugerencias: ${label}`} className="options" hidden={!shown.length}>
				{shown.map((p, i) => (
					<li
						key={p.id}
						id={`${uid}-${i}`}
						role="option"
						aria-selected={i === active}
						// Keeps the focus in the input, so blur does not close the list before the click.
						onMouseDown={(e) => e.preventDefault()}
						onClick={() => pick(p)}
					>
						<Icon name={p.kind} />
						<span>
							<strong>{p.name}</strong>
							<small>{p.detail}</small>
						</span>
					</li>
				))}
			</ul>
			<span className="sr" role="status">
				{shown.length ? `${shown.length} ${shown.length === 1 ? "sugerencia" : "sugerencias"}. Usa las flechas para elegir.` : ""}
			</span>
		</div>
	);
}
