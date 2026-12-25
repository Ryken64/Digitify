import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowBigUp, Delete, Eraser, Search, Space } from "lucide-react";
import { photoContext } from "../../lib/routes";
import { api } from "../../lib/api";
import { usePad } from "../../lib/gamepad";
import { matchingGames } from "../arcade/shared";
import { gameThing, GameTile, ItemTile, useItemThing } from "./library";
import { Grid, Page, spanOf, useSection } from "./kit";
import { bpSound } from "./sounds";
import { Pane } from "./Stage";

const KEY_ROWS = ["1234567890", "qwertyuiop", "asdfghjkl'", "zxcvbnm-.,"];

/** The keyboard on the screen: every key is one to choose with the controller; X deletes, Y types a space. */
function Keyboard({ onChange }: { onChange: (change: (value: string) => string) => void }) {
  const [shift, setShift] = useState(false);
  const type = (key: string) => {
    bpSound("key", { at: Math.random() * 0.6 - 0.3 });
    onChange((value) => value + (shift ? key.toUpperCase() : key));
  };
  const erase = () => {
    bpSound("erase");
    onChange((value) => value.slice(0, -1));
  };
  usePad((action) => {
    if (action === "x") erase();
    else if (action === "y") type(" ");
    else return;
    return true;
  });
  return (
    <div className="bp-keyboard" role="group" aria-label="On-screen keyboard">
      {KEY_ROWS.map((row, r) => (
        <div key={row} className="bp-keyrow">
          {[...row].map((key, k) => (
            <button key={key} type="button" className="bp-cap" data-bp-focus data-bp-quiet data-bp-autofocus={(r === 1 && k === 0) || undefined} onClick={() => type(key)}>
              <Pane radius={15} full={0.2} thick={24} />
              <span>{shift ? key.toUpperCase() : key}</span>
            </button>
          ))}
        </div>
      ))}
      <div className="bp-keyrow">
        <button type="button" className="bp-cap" data-bp-focus data-bp-quiet aria-pressed={shift} aria-label="Shift" onClick={() => { bpSound(shift ? "off" : "on"); setShift(!shift); }}>
          <Pane radius={15} full={0.2} thick={24} on={shift} />
          <ArrowBigUp />
        </button>
        <button type="button" className="bp-cap" data-bp-focus data-bp-quiet aria-label="Space" onClick={() => type(" ")}>
          <Pane radius={15} full={0.2} thick={24} />
          <Space />
        </button>
        <button type="button" className="bp-cap" data-bp-focus data-bp-quiet aria-label="Delete" onClick={erase}>
          <Pane radius={15} full={0.2} thick={24} />
          <Delete />
        </button>
        <button type="button" className="bp-cap" data-bp-focus data-bp-quiet aria-label="Clear" onClick={() => { bpSound("erase"); onChange(() => ""); }}>
          <Pane radius={15} full={0.2} thick={24} />
          <Eraser />
        </button>
      </div>
    </div>
  );
}

/** Big Picture's search (D-390): the keyboard on the left, what's found on the right as it's typed. */
export function SearchSection() {
  useSection("search");
  const [text, setText] = useState(last);
  const [query, setQuery] = useState(last.trim());
  useEffect(() => {
    last = text;
    const timer = window.setTimeout(() => setQuery(text.trim()), 260);
    return () => window.clearTimeout(timer);
  }, [text]);
  // A keyboard types here whatever's chosen.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key.length === 1) setText((value) => value + event.key);
      else if (event.key === "Backspace") setText((value) => value.slice(0, -1));
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const results = useQuery({ queryKey: ["bp-search", query], queryFn: () => api.query({ search: query, offset: 0, limit: 60 }), enabled: !!query, placeholderData: (before) => before });
  photoContext.params = query ? { search: query } : null;
  // Arcade's games are found too (D-105), after the media, as the search screen shows them (D-114).
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const found = useMemo(() => (query ? matchingGames(games.data, query) : []), [games.data, query]);
  const items = query ? (results.data?.items ?? []) : [];
  const thing = useItemThing();
  return (
    <div className="bp-search">
      <div className="bp-search-side">
        <label className="bp-search-box">
          <Pane radius={20} full={0.1} thick={14} quiet />
          <Search aria-hidden />
          <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Search your collection" aria-label="Search" spellCheck={false} />
        </label>
        <Keyboard onChange={setText} />
      </div>
      <Page className="bp-search-found">
        <Grid of={[...items, ...found]} span={(one) => spanOf("handler" in one ? thing(one) : gameThing(one))} height={208}>
          {(one, _, height) => ("handler" in one ? <ItemTile key={one.id} item={one} height={height} /> : <GameTile key={`game:${one.id}`} game={one} height={height} />)}
        </Grid>
        {!query && <p className="bp-search-note">Titles, artists, authors and series, and Arcade's games.</p>}
        {query && results.isSuccess && !results.isPlaceholderData && items.length === 0 && found.length === 0 && <p className="bp-search-note">No matches for “{query}”.</p>}
      </Page>
    </div>
  );
}

/** What was typed last, still there when one comes back from something found. */
let last = "";
/** A search started anew, from the cube or with Y. */
export const forgetSearch = () => void (last = "");
