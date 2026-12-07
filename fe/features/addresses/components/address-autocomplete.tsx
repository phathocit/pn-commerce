"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, LoaderCircle, Search } from "lucide-react";

export type AddressOption = { id: string; name: string };

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/gi, "d").toLocaleLowerCase("vi").trim();
}

export function AddressAutocomplete({
  label,
  value,
  choices,
  placeholder,
  disabled = false,
  loading = false,
  error = "",
  onBlur,
  onSelect,
}: {
  label: string;
  value: string;
  choices: AddressOption[];
  placeholder: string;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  onBlur?: () => void;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = `address-options-${label.replace(/[^a-z0-9]/gi, "-").toLowerCase()}`;
  const selected = choices.find((choice) => choice.id === value);
  const inputValue = open ? query : selected?.name ?? query;
  const filtered = useMemo(() => {
    const normalized = normalize(query);
    if (!normalized || selected?.name === query) return choices;
    return choices.filter((choice) => normalize(choice.name).includes(normalized));
  }, [choices, query, selected?.name]);

  useEffect(() => {
    function closeOnOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, []);

  function choose(choice: AddressOption) {
    onSelect(choice.id);
    setQuery(choice.name);
    setOpen(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && open && filtered[activeIndex]) {
      event.preventDefault();
      choose(filtered[activeIndex]);
    }
  }

  return (
    <div ref={rootRef} className="relative text-sm font-semibold text-slate-700">
      <label htmlFor={listId} className="block">{label}</label>
      <div className="relative mt-1.5">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          id={listId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-invalid={Boolean(error)}
          aria-controls={`${listId}-listbox`}
          aria-activedescendant={open && filtered[activeIndex] ? `${listId}-option-${filtered[activeIndex].id}` : undefined}
          autoComplete="off"
          disabled={disabled}
          required
          value={inputValue}
          placeholder={placeholder}
          onFocus={() => { setQuery(selected?.name ?? ""); setOpen(true); }}
          onBlur={onBlur}
          onKeyDown={handleKeyDown}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setOpen(true);
            if (value) onSelect("");
          }}
          className={`h-11 w-full rounded border bg-white pl-9 pr-9 font-normal outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-100 ${error ? "border-red-400 focus:border-red-500 focus:ring-red-100" : "border-slate-300 focus:border-vnx-primary focus:ring-[#dce8ce]"}`}
        />
        {loading ? <LoaderCircle className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" aria-label="Đang tải" /> : <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />}
      </div>
      <ul
        id={`${listId}-listbox`}
        role="listbox"
        aria-hidden={!open || disabled}
        inert={!open || disabled}
        data-open={open && !disabled}
        className={`dropdown-curtain absolute z-30 mt-1 max-h-60 w-full origin-top overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg ${open && !disabled ? "" : "pointer-events-none"}`}
      >
          {open && !disabled ? (loading ? <li className="px-3 py-2 font-normal text-slate-500">Đang tải danh sách...</li> : filtered.length ? filtered.map((choice, index) => (
            <li
              id={`${listId}-option-${choice.id}`}
              key={choice.id}
              role="option"
              aria-selected={choice.id === value}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(choice)}
              className={`cursor-pointer px-3 py-2 font-normal ${index === activeIndex ? "bg-blue-50 text-vnx-primary" : "text-slate-700"}`}
            >{choice.name}</li>
          )) : <li className="px-3 py-2 font-normal text-slate-500">Không tìm thấy kết quả phù hợp.</li>) : null}
      </ul>
      {error ? <p role="alert" className="mt-1 text-xs font-normal text-red-700">{error}</p> : null}
    </div>
  );
}
