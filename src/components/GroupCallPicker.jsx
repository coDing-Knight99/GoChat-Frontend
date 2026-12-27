import { useEffect, useState } from "react";
import axios from "axios";

const baseUrl = import.meta.env.VITE_API_BASE_URL;

export default function GroupCallPicker({ initial = [], excluded = [], inviting = false, onClose, onSubmit }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const value = query.trim();
    if (!value) return undefined;
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await axios.post(`${baseUrl}/users/search`, { username: value });
        if (current) {
          setResults(Array.isArray(data) ? data : data.users || []);
          setError("");
        }
      } catch {
        if (current) setError("Could not search for contacts.");
      }
    }, 350);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query]);

  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const unavailable = new Set([...excluded, localStorage.getItem("gochat-current-user")]);
  const names = results.map((user) => user.username || user.name || user.user_id)
    .filter((name) => name && !unavailable.has(name) && !selected.includes(name));

  function add(name) {
    if (selected.length >= 19) { setError("A call can have up to 20 people."); return; }
    setSelected((prev) => [...prev, name]);
    setQuery("");
    setResults([]);
    setError("");
  }

  async function submit(video) {
    if (!selected.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const ok = await onSubmit(selected, video);
      if (ok !== false) onClose();
      else setError("Could not invite participants. Please try again.");
    } catch {
      setError("Could not invite participants. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog" aria-modal="true" aria-label={inviting ? "Invite participants" : "Start a group call"}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <section className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <header className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{inviting ? "Invite participants" : "Start a group call"}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-800">×</button>
        </header>
        <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setResults([]); setError(""); }}
          placeholder="Search usernames" className="mt-4 w-full rounded-lg bg-slate-800 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-400" />
        <div className="mt-2 max-h-36 overflow-y-auto">
          {query.trim() && names.map((name, index) => (
            <button type="button" key={name + index} onClick={() => add(name)}
              className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-800">{name} <span className="float-right text-emerald-300">+</span></button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {selected.map((name) => (
            <button type="button" key={name} onClick={() => setSelected((prev) => prev.filter((item) => item !== name))}
              className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs text-emerald-300">{name} ×</button>
          ))}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
        <footer className="mt-5 flex gap-2">
          {inviting ? (
            <button type="button" disabled={!selected.length || busy} onClick={() => submit(false)}
              className="flex-1 rounded-lg bg-emerald-400 px-3 py-2 font-semibold text-slate-950 disabled:opacity-40">Invite</button>
          ) : [false, true].map((video) => (
            <button type="button" key={String(video)} disabled={!selected.length || busy} onClick={() => submit(video)}
              className="flex-1 rounded-lg bg-emerald-400 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-40">
              {video ? "Video call" : "Audio call"}
            </button>
          ))}
        </footer>
      </section>
    </div>
  );
}

