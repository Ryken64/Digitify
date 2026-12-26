import { useId, type CSSProperties } from "react";
import { PAD_ART } from "../../lib/inputArt";

/** The controllers that are drawn: Xbox's (and any other standard one), and PlayStation 5's and 4's. */
type Model = "xbox" | "dualsense" | "dualshock";
const modelOf = (id: string): Model => (/0ce6|0df2|dualsense/i.test(id) ? "dualsense" : /054c|playstation|dualshock|wireless controller|\bps[345]\b/i.test(id) ? "dualshock" : "xbox");

type Point = readonly [number, number];
const MIDDLE = 320;
const flip = ([x, y]: Point): Point => [MIDDLE * 2 - x, y];
const at = ([x, y]: Point) => `${x} ${y}`;
/** A shape that is the same on both sides, from the curves of its left half (each one: two handles and an end). */
function whole(start: Point, curves: readonly (readonly [Point, Point, Point])[]) {
  let back = "";
  let from = start;
  const there = curves.map(([one, two, end]) => {
    back = `C${at(flip(two))} ${at(flip(one))} ${at(flip(from))}${back}`;
    from = end;
    return `C${at(one)} ${at(two)} ${at(end)}`;
  });
  return `M${at(start)}${there.join("")}L${at(flip(from))}${back}Z`;
}
/** Their real proportions: the shell reaches well past the outer buttons, and no part comes closer than a few points to another. */
const BODIES: Record<Model, string> = {
  xbox: whole([320, 58], [[[286, 58], [252, 58], [231, 58]], [[213, 45], [160, 43], [135, 78]], [[117, 99], [106, 128], [92, 165]], [[76, 208], [65, 248], [58, 274]], [[45, 318], [42, 352], [50, 379]], [[60, 413], [83, 432], [102, 424]], [[126, 413], [154, 377], [176, 347]], [[192, 327], [206, 318], [227, 318]]]),
  dualsense: whole([320, 65], [[[274, 65], [229, 70], [193, 73]], [[176, 59], [140, 55], [116, 74]], [[94, 99], [74, 153], [61, 204]], [[50, 252], [43, 305], [48, 345]], [[51, 393], [69, 426], [103, 425]], [[128, 424], [136, 400], [152, 361]], [[166, 326], [175, 296], [208, 296]], [[227, 297], [240, 299], [257, 299]]]),
  dualshock: whole([320, 76], [[[274, 76], [240, 76], [227, 78]], [[213, 81], [195, 81], [187, 71]], [[167, 57], [133, 57], [115, 74]], [[93, 101], [81, 142], [68, 190]], [[56, 238], [46, 282], [46, 328]], [[46, 377], [69, 404], [106, 402]], [[140, 400], [151, 370], [167, 339]], [[179, 311], [181, 280], [196, 279]], [[217, 303], [252, 298], [272, 279]]]),
};
/** The white shell of the DualSense over its dark middle; the body cuts its outer side. */
const WING = "M224 26L12 26L12 448L122 448C144 408 158 351 171 311C179 283 175 261 185 231C196 201 220 201 232 179C237 163 227 111 224 26Z";
const MIRRORED = `matrix(-1 0 0 1 ${MIDDLE * 2} 0)`;
const PLACES: Record<Model, { sticks: readonly [Point, Point]; pad: Point; faces: Point; view: Point; start: Point; reach: number }> = {
  xbox: { sticks: [[189, 145], [394, 247]], pad: [246, 247], faces: [451, 148], view: [285, 148], start: [355, 148], reach: 35 },
  dualsense: { sticks: [[240, 242], [400, 242]], pad: [156, 172], faces: [484, 172], view: [209, 106], start: [431, 106], reach: 34 },
  dualshock: { sticks: [[232, 240], [408, 240]], pad: [156, 170], faces: [484, 170], view: [219, 110], start: [421, 110], reach: 34 },
};
const ARMS = [[12, 0], [13, 180], [14, -90], [15, 90]] as const;
/** Where the four stand round their middle: down, right, left, up. */
const SIDES: readonly Point[] = [[0, 1], [1, 0], [-1, 0], [0, -1]];

/**
 * The controller as it is this moment (D-413), as in The RYKEN Collection: every button, stick and trigger moves
 * and lights up as it's used. With none connected, an Xbox one, faded.
 */
export function ControllerPad({ pad, name }: { pad: Gamepad | null; name: string }) {
  const id = useId();
  const model = modelOf(pad?.id ?? "");
  const sony = model !== "xbox";
  const place = PLACES[model];
  const fill = (part: string) => `url(#${id}${part})`;
  /** How far a button is down, and whether that lights it. */
  const state = (index: number) => {
    const button = pad?.buttons[index];
    const value = Math.max(button?.value ?? 0, button?.pressed ? 1 : 0);
    return { "data-on": value > 0.15 || undefined, style: { "--push": value } as CSSProperties };
  };
  /** What's printed on a button, from the same drawings as the hints. */
  const mark = (index: number, [x, y]: Point, scale: number) => (
    <path className="pad-mark" d={PAD_ART[sony ? "playstation" : "xbox"][index].mark} fillRule="evenodd" transform={`translate(${x - 32 * scale} ${y - 32 * scale}) scale(${scale})`} />
  );
  return (
    <svg className="controller-pad" viewBox="36 0 568 438" data-model={model} data-family={sony ? "playstation" : "xbox"} data-connected={!!pad} role="img" aria-label={name}>
      <defs>
        <linearGradient id={`${id}light`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#e6edf3" /><stop offset="1" stopColor="#b9c8d4" /></linearGradient>
        <linearGradient id={`${id}dark`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a5461" /><stop offset=".5" stopColor="#2b323c" /><stop offset="1" stopColor="#171c23" /></linearGradient>
        <linearGradient id={`${id}pad`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5a6573" /><stop offset="1" stopColor="#262d36" /></linearGradient>
        <radialGradient id={`${id}well`}><stop offset=".6" stopColor="#0c1015" /><stop offset="1" stopColor="#3b444f" /></radialGradient>
        <radialGradient id={`${id}cap`} cx=".5" cy=".62" r=".62"><stop offset="0" stopColor="#566170" /><stop offset=".62" stopColor="#333b46" /><stop offset="1" stopColor="#1a1f26" /></radialGradient>
        <radialGradient id={`${id}key`} cx=".4" cy=".28" r=".85"><stop offset="0" stopColor="#4d5764" /><stop offset=".55" stopColor="#2a313a" /><stop offset="1" stopColor="#14181e" /></radialGradient>
        <clipPath id={`${id}body`}><path d={BODIES[model]} /></clipPath>
      </defs>
      {[false, true].map((right) => (
        <g key={String(right)} transform={right ? MIRRORED : undefined}>
          <g {...state(right ? 7 : 6)} className="pad-trigger">
            <path d={sony ? "M118 84L128 42Q132 20 152 18Q162 17 173 18Q191 20 196 40L202 84Z" : "M136 76L145 34Q151 11 174 8Q188 6.500 202 8Q220 11 224 30L228 66Z"} fill={fill("dark")} />
          </g>
          <g {...state(right ? 5 : 4)} className="pad-bumper">
            <path d={sony ? "M98 124L114 68Q122 43 146 39.500Q162 37.500 179 39.500Q203 43 209 64L214 100Z" : "M114 116L131 72Q145 36 178 30Q198 27.500 218 29Q242 31 250 52L256 92Z"} fill={fill(sony ? "dark" : "light")} />
          </g>
        </g>
      ))}
      <path className="pad-body" d={BODIES[model]} fill={fill(sony ? "dark" : "light")} />
      {model === "dualsense" && (
        <g clipPath={fill("body")}>
          <path className="pad-wing" d={WING} fill={fill("light")} />
          <path className="pad-wing" d={WING} fill={fill("light")} transform={MIRRORED} />
        </g>
      )}
      {/* Light along the top edge, and the shade of the grips. */}
      <g clipPath={fill("body")}><path className="pad-shine" d={BODIES[model]} /></g>
      {model === "dualsense" && (
        <>
          <path {...state(17)} className="pad-touch" d="M248 74C280 70 360 70 392 74C403 76 406 82 404 92L393 156C390 170 383 176 370 176L270 176C257 176 250 170 247 156L236 92C234 82 237 76 248 74Z" fill={fill("light")} />
          <path className="pad-lamp" d="M230 92L242 160M410 92L398 160" />
          <rect x="308" y="262" width="24" height="7" rx="3.500" className="pad-small" />
        </>
      )}
      {model === "dualshock" && (
        <>
          <rect {...state(17)} className="pad-touch" x="250" y="86" width="140" height="92" rx="12" fill={fill("pad")} />
          <rect x="262" y="80" width="116" height="5" rx="2.500" className="pad-lamp" />
        </>
      )}
      <circle {...state(16)} className="pad-guide" cx="320" cy={sony ? 234 : 98} r={sony ? 15 : 21} />
      {!sony && <rect className="pad-small" x="309" y="170" width="22" height="11" rx="5.500" />}
      {([[8, place.view], [9, place.start]] as const).map(([index, point]) => (
        <g key={index} {...state(index)} className="pad-key">
          {sony ? (
            <rect x={point[0] - 6} y={point[1] - 13} width="12" height="26" rx="6" transform={model === "dualsense" ? `rotate(${index === 8 ? -12 : 12} ${at(point)})` : undefined} fill={fill("key")} />
          ) : (
            <>
              <circle cx={point[0]} cy={point[1]} r="14" fill={fill("key")} />
              {mark(index, point, 0.58)}
            </>
          )}
        </g>
      ))}
      {sony && [place.pad, place.faces].map((point) => <circle key={point[0]} className="pad-dip" cx={point[0]} cy={point[1]} r="57" />)}
      <g transform={`translate(${at(place.pad)})`}>
        {!sony && <circle r="42" fill={fill("well")} className="pad-rim" />}
        {ARMS.map(([index, turn]) => (
          <g key={index} {...state(index)} className="pad-key pad-arm" transform={`rotate(${turn})`}>
            <path d={sony ? "M-13-42Q-13-46-9-46H9Q13-46 13-42V-22L0-8L-13-22Z" : "M-13-34Q-13-39-8-39H8Q13-39 13-34V-13L0 0L-13-13Z"} fill={fill("pad")} />
            <path className="pad-mark" d={sony ? "M0-39L6-30H-6Z" : "M0-33L5-26H-5Z"} />
          </g>
        ))}
      </g>
      {SIDES.map((side, index) => {
        const point: Point = [place.faces[0] + side[0] * place.reach, place.faces[1] + side[1] * place.reach];
        return (
          <g key={index}>
            <circle className="pad-socket" cx={point[0]} cy={point[1]} r="21.500" />
            <g {...state(index)} data-face={index} className="pad-key">
              <circle cx={point[0]} cy={point[1]} r="19" fill={fill("key")} />
              <ellipse className="pad-gloss" cx={point[0]} cy={point[1] - 9} rx="13" ry="7" />
              {mark(index, point, 0.8)}
            </g>
          </g>
        );
      })}
      {place.sticks.map((point, index) => (
        <g key={index} transform={`translate(${at(point)})`}>
          <circle r="42" fill={fill("well")} className="pad-rim" />
          <g transform={`translate(${(pad?.axes[index * 2] ?? 0) * 10} ${(pad?.axes[index * 2 + 1] ?? 0) * 10})`}>
            <g {...state(index + 10)} className="pad-stick">
              <circle r="31" fill={fill("cap")} />
              <circle r="29" className="pad-grip" />
              <circle r="21" className="pad-dish" />
            </g>
          </g>
        </g>
      ))}
      <g className="pad-names">
        {[false, true].map((right) => (
          <g key={String(right)}>
            <text x={right ? 640 - (sony ? 160 : 187) : sony ? 160 : 187} y={sony ? 34 : 24}>{sony ? (right ? "R2" : "L2") : right ? "RT" : "LT"}</text>
            <text data-dark={!sony || undefined} x={right ? 640 - (sony ? 160 : 196) : sony ? 160 : 196} y={sony ? 55 : 44}>{sony ? (right ? "R1" : "L1") : right ? "RB" : "LB"}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}
