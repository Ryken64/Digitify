import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Delete, Search, Space } from "lucide-react";
import { photoContext } from "../../lib/routes";
import { api } from "../../lib/api";
import { usePad } from "../../lib/gamepad";
import { ArcadeTile } from "../arcade/ArcadeScreen";
import { matchingGames } from "../arcade/shared";
import { Tile } from "./BpTiles";
import { useOpenGame } from "./BpHome";

export const KEY_ROWS = ["1234567890", "qwertyuiop", "asdfghjkl'", "zxcvbnm-.,"];

/** The on-screen keyboard: every key is selectable with the controller (X deletes, Y types a space). */
export function OnScreenKeyboard({ onChange }: { onChange: (change: (value: string) => string) => void }) {
  const [shift, setShift] = useState(false);
  usePad((action) => {
    if (action === "x") {
      onChange((value) => value.slice(0, -1));
      return true;
    }
    if (action === "y") {
      onChange((value) => `${value} `);
      return true;
    }
  });
  return (
    <div className="bp-keyboard" role="group" aria-label="On-screen keyboard">
      {KEY_ROWS.map((row, r) => (
        <div key={row} className="bp-keyrow">
          {[...row].map((key, k) => (
            <button
              key={key}
              type="button"
              className="bp-key"
              data-bp-focus
              data-bp-autofocus={r === 1 && k === 0 ? true : undefined}
              onClick={() => onChange((value) => value + (shift ? key.toUpperCase() : key))}
            >
              {shift ? key.toUpperCase() : key}
            </button>
          ))}
        </div>
      ))}
      <div className="bp-keyrow">
        <button type="button" className="bp-key wide" data-bp-focus aria-pressed={shift} onClick={() => setShift(!shift)}>
          Shift
        </button>
        <button type="button" className="bp-key wider" data-bp-focus onClick={() => onChange((value) => `${value} `)}>
          <Space size={22} /> Space
        </button>
        <button type="button" className="bp-key wide" data-bp-focus onClick={() => onChange((value) => value.slice(0, -1))}>
          <Delete size={22} />
        </button>
        <button type="button" className="bp-key wide" data-bp-focus onClick={() => onChange(() => "")}>
          Clear
        </button>
      </div>
    </div>
  );
}

export function SearchScreen() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [text]);
  const results = useQuery({ queryKey: ["bp-search", query], queryFn: () => api.query({ search: query, offset: 0, limit: 60 }), enabled: !!query });
  photoContext.params = query ? { search: query } : null;
  // Arcade's games are found too (D-105), after the media.
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const found = useMemo(() => matchingGames(games.data, query), [games.data, query]);
  const open = useOpenGame();
  return (
    <div className="bp-search">
      <div className="bp-search-box">
        <Search size={30} />
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Search your collection" aria-label="Search" />
      </div>
      <OnScreenKeyboard onChange={setText} />
      <div className="bp-grid">
        {/* The library's media, then Arcade's games, as the search screen shows them (D-114). */}
        {results.data?.items.map((item) => <Tile key={item.id} item={item} height={270} />)}
        {found.map((game) => (
          <ArcadeTile key={`game:${game.id}`} game={game} autofocus={false} onPlay={() => open(game)} />
        ))}
      </div>
      {query && results.data?.total === 0 && found.length === 0 && <p className="bp-empty">No matches for “{query}”.</p>}
    </div>
  );
}
