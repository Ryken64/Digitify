import { KEY_ART, MOUSE_ART, PAD_ART, STICK_ART, type InputArt } from "../lib/inputArt";
import { buttonName } from "../lib/gamepad";
import { comboLabel } from "../lib/shortcuts";

export type PadFamily = "xbox" | "playstation";

/** A button, a key or the mouse, drawn as it looks (D-413): Kenney's drawings in Digitify's colours. */
function Glyph({ art, kind, name, tone }: { art: InputArt; kind: "pad" | "key" | "mouse"; name: string; tone?: string }) {
  const shape = (className: string) => (art.plate ? <path className={className} d={art.plate} /> : <circle className={className} cx="32" cy="32" r="24" />);
  return (
    <svg className={`input-glyph ${kind}`} viewBox="4 4 56 56" data-tone={tone} role="img" aria-label={name}>
      {kind !== "mouse" && (
        <>
          {shape("input-edge")}
          {shape("input-plate")}
        </>
      )}
      {/* Create's and Options' little bars stand on a round plate of their own. */}
      <path className="input-mark" d={art.mark} fillRule="evenodd" transform={tone === "p8" || tone === "p9" ? "translate(9.6 8.2) scale(.7)" : undefined} />
      {art.lit && <path className="input-lit" d={art.lit} />}
    </svg>
  );
}

/** What has no drawing: its name on a key. */
const Named = ({ name }: { name: string }) => <b className="input-named">{name}</b>;

/** A button of the controller, by its number, as on an Xbox or a PlayStation one. */
export function PadGlyph({ index, family }: { index: number | undefined; family: PadFamily }) {
  const name = buttonName(index, family);
  const art = index == null ? undefined : PAD_ART[family][index];
  return art ? <Glyph art={art} kind="pad" name={name} tone={`${family === "xbox" ? "x" : "p"}${index}`} /> : <Named name={name} />;
}

/** A stick, to be moved. */
export function StickGlyph({ stick }: { stick: "ls" | "rs" }) {
  return <Glyph art={STICK_ART[stick]} kind="pad" name={stick === "ls" ? "Left stick" : "Right stick"} />;
}

/** The keys of a shortcut, side by side: "Shift+N". */
export function KeyGlyph({ combo }: { combo: string }) {
  return (
    <span className="input-keys">
      {combo.split(/\+(?!$)/).map((key) => (KEY_ART[key] ? <Glyph key={key} art={KEY_ART[key]} kind="key" name={comboLabel(key)} /> : <Named key={key} name={comboLabel(key)} />))}
    </span>
  );
}

/** The mouse: its left button, or moved. */
export function MouseGlyph({ of }: { of: "left" | "move" }) {
  return <Glyph art={MOUSE_ART[of]} kind="mouse" name={of === "left" ? "Click" : "The mouse"} />;
}
