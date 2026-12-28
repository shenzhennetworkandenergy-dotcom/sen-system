"use client";

import { useId, useRef, useState } from "react";
import { matchingLocation, searchLocations } from "@/lib/attara/delivery";

export const inputStyle = "mt-1.5 w-full rounded-lg border border-[#bdcac4] bg-white px-3 py-2.5 text-base font-normal text-[#153c31] focus:outline-2 focus:outline-[#28604e] disabled:bg-[#f5f6f4]";

export function LocationField({ label, name, value, options, onChange }: {
  label: string; name: string; value: string; options: readonly string[]; onChange: (value: string) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const match = matchingLocation(options, value);
  const [filter, setFilter] = useState(false);
  const choices = filter ? searchLocations(options, value) : options;
  const disabled = !options.length;

  function highlight(index: number) {
    setActive(index);
    requestAnimationFrame(() => list.current?.children[index]?.scrollIntoView({ block: "nearest" }));
  }
  function show() {
    setFilter(false);
    setOpen(true);
    highlight(match ? options.indexOf(match) : 0);
  }
  function choose(option: string) {
    onChange(option);
    setOpen(false);
  }
  return <div className="relative min-w-0">
    <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
    <div className="relative">
      <input ref={input} id={id} name={name} role="combobox" aria-autocomplete="list" autoComplete="off"
        aria-expanded={open} aria-controls={id + "-list"}
        aria-activedescendant={open && choices[active] ? id + "-" + active : undefined}
        placeholder={disabled ? "Select district first" : "Type or select"} required disabled={disabled}
        className={inputStyle + " pr-10"} value={value} onFocus={event => { event.target.select(); show(); }}
        onClick={() => { if (!open) show(); }}
        onBlur={() => { setOpen(false); if (match && match !== value) onChange(match); }}
        onChange={event => { onChange(event.target.value); setFilter(true); setOpen(true); highlight(0); }}
        onKeyDown={event => {
          if (event.key === "Escape" && open) { event.preventDefault(); setOpen(false); }
          if (event.key === "Enter" && open) {
            event.preventDefault();
            const selected = choices[active];
            if (selected) choose(selected);
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) show();
            else if (choices.length) highlight((active + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length);
          }
        }} />
      <button type="button" aria-label={"Show " + label.toLowerCase() + " options"} tabIndex={-1}
        disabled={disabled} className="absolute inset-y-1 right-0 mt-1 w-10 cursor-pointer text-lg disabled:opacity-40"
        onMouseDown={event => event.preventDefault()}
        onClick={() => { if (open) setOpen(false); else { input.current?.focus(); show(); } }}>⌄</button>
    </div>
    <div ref={list} id={id + "-list"} role="listbox" aria-label={label} hidden={!open}
      className="absolute z-20 mt-1 max-h-48 w-full overflow-auto overscroll-contain rounded-lg border border-[#bdcac4] bg-white py-1 shadow-lg">
      {open && choices.map((option, i) => <div key={option} id={id + "-" + i} role="option" aria-selected={active === i}
        className={"cursor-pointer px-3 py-2 text-sm hover:bg-[#edf4ef] " + (active === i ? "bg-[#deece4]" : "")}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>{option}</div>)}
      {open && !choices.length && <div role="status" className="p-3 text-sm">No matches</div>}
    </div>
    {!open && value && !match && <span className="text-xs text-red-800">Choose a {label.toLowerCase()} from the list.</span>}
  </div>;
}
